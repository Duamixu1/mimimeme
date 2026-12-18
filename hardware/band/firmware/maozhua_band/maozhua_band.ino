// 猫爪手环固件 · 《跟着咪去看展》· 白猫的夜行记
// BLE 外设：收到文字命令，播一段振动波形。
// 板子：M5 Atom Lite / Matrix（ESP32）或 AtomS3 / AtomS3 Lite（ESP32-S3），自动按芯片选引脚。
// 命令格式见 ../../README.md。协议用 Nordic UART Service（NUS），手机串口类 BLE App 可直接用。

#include <BLEDevice.h>
#include <BLEServer.h>
#include <BLEUtils.h>
#include <BLE2902.h>

// ---------- 引脚（接线不同就改这里） ----------
#if CONFIG_IDF_TARGET_ESP32S3
  // AtomS3 / AtomS3 Lite：底部排母 G7
  #define MOTOR_PIN 7
  #define LED_PIN   35   // AtomS3 Lite 的 RGB 灯；AtomS3（带屏）没有这颗灯，写了也无害
#else
  // Atom Lite / Atom Matrix：底部排母 G22
  #define MOTOR_PIN 22
  #define LED_PIN   27
#endif

// ---------- 马达手感参数 ----------
const uint32_t PWM_FREQ  = 10000;  // 10 kHz，听不到 PWM 啸叫
const uint8_t  PWM_BITS  = 8;
const uint8_t  MIN_DUTY  = 90;     // 硬币马达低于这个占空比转不起来（0–255）
const uint8_t  MAX_DUTY  = 255;
const uint16_t KICK_MS   = 12;     // 从静止起转时先满功率踢一下

// ---------- BLE：Nordic UART Service ----------
#define NUS_SERVICE "6E400001-B5A3-F393-E0A9-E50E24DCCA9E"
#define NUS_RX      "6E400002-B5A3-F393-E0A9-E50E24DCCA9E"  // 手机/头显 → 手环（写）
#define NUS_TX      "6E400003-B5A3-F393-E0A9-E50E24DCCA9E"  // 手环 → 手机/头显（通知）

BLECharacteristic *txChar = nullptr;
volatile bool connected = false;
bool wasConnected = false;

// ---------- 波形 ----------
// 一段波形 = 若干「步」，每步在 ms 毫秒内从 from 线性变到 to（强度 0–100）。
struct Step { uint8_t from, to; uint16_t ms; };

// 蹭：两下短促 + 一下拖长变弱，像猫脸蹭过手背
const Step RUB[] = {
  {90, 90, 110}, {0, 0, 90},
  {100, 100, 120}, {0, 0, 90},
  {85, 25, 260},
};

// 拍手节奏：一本締め「シャンシャンシャン・」×3 +「シャン」
// 一拍 BEAT ms，每拍前 CLAP_ON ms 震，第 4 拍空着。
const uint16_t BEAT = 330, CLAP_ON = 80;
Step CLAP[24];
int clapLen = 0;

// 单拍：头显识别到一次拍手时跟一下
const Step TAP[] = { {100, 100, 70} };

enum Mode { IDLE, SEQ, PURR };
Mode mode = IDLE;
const Step *seq = nullptr;
int seqLen = 0, seqIdx = 0;
uint32_t stepStart = 0;
uint32_t purrStart = 0, purrDur = 0;   // purrDur = 0 表示一直呼噜到 stop
String curName = "";

uint8_t level = 100;          // 总强度 0–100，命令 level 调
uint8_t lastDuty = 0;
uint32_t kickUntil = 0;

void buildClap() {
  clapLen = 0;
  for (int group = 0; group < 3; group++) {
    for (int i = 0; i < 3; i++) {
      CLAP[clapLen++] = {100, 100, CLAP_ON};
      CLAP[clapLen++] = {0, 0, (uint16_t)(BEAT - CLAP_ON)};
    }
    CLAP[clapLen++] = {0, 0, BEAT};      // 第 4 拍休止
  }
  CLAP[clapLen++] = {100, 100, (uint16_t)(CLAP_ON + 40)};  // 最后一下「シャン」稍长
}

void ledColor(uint8_t r, uint8_t g, uint8_t b) {
#if defined(LED_PIN) && LED_PIN >= 0
  rgbLedWrite(LED_PIN, r, g, b);
#endif
}

// 强度 0–100 → PWM 占空比
void motor(float strength) {
  strength = constrain(strength, 0, 100) * level / 100.0f;
  uint8_t duty = 0;
  if (strength > 0.5f) duty = MIN_DUTY + (uint8_t)((MAX_DUTY - MIN_DUTY) * strength / 100.0f);
  uint32_t now = millis();
  if (duty > 0 && lastDuty == 0) kickUntil = now + KICK_MS;
  lastDuty = duty;
  ledcWrite(MOTOR_PIN, (duty > 0 && now < kickUntil) ? MAX_DUTY : duty);
}

void reply(const String &msg) {
  Serial.println(msg);
  if (connected && txChar) {
    txChar->setValue((uint8_t *)msg.c_str(), msg.length());
    txChar->notify();
  }
}

void stopAll(bool announce) {
  if (announce && mode != IDLE) reply("done " + curName);
  mode = IDLE;
  curName = "";
  motor(0);
}

void playSeq(const char *name, const Step *s, int n) {
  seq = s; seqLen = n; seqIdx = 0; stepStart = millis();
  mode = SEQ; curName = name;
  reply(String("ok ") + name);
}

void playPurr(uint32_t ms) {
  purrStart = millis(); purrDur = ms;
  mode = PURR; curName = "purr";
  reply("ok purr");
}

// 呼噜：一呼一吸的大起伏（约 2.2 秒一轮），上面叠 ~25 Hz 的颗粒感
float purrStrength(uint32_t t) {
  const float breath = 2200.0f;
  float ph = fmodf(t, breath) / breath;                 // 0–1
  // 吸气 45%（渐强）、呼气 55%（渐弱），两头不归零，保持「一直在呼噜」
  float env = ph < 0.45f ? ph / 0.45f : 1.0f - (ph - 0.45f) / 0.55f;
  env = 35 + 50 * env * env * (3 - 2 * env);            // 平滑后落在 35–85
  bool grain = (t % 40) < 26;                           // 40 ms 一粒
  float s = grain ? env : env * 0.45f;
  // 开头 300 ms 淡入、结尾 400 ms 淡出
  if (t < 300) s *= t / 300.0f;
  if (purrDur > 0 && t + 400 > purrDur) s *= (purrDur - t) / 400.0f;
  return s;
}

void update() {
  uint32_t now = millis();
  if (mode == SEQ) {
    while (seqIdx < seqLen && now - stepStart >= seq[seqIdx].ms) {
      stepStart += seq[seqIdx].ms;
      seqIdx++;
    }
    if (seqIdx >= seqLen) { stopAll(true); return; }
    const Step &st = seq[seqIdx];
    float k = st.ms ? (float)(now - stepStart) / st.ms : 1;
    motor(st.from + (st.to - st.from) * k);
  } else if (mode == PURR) {
    uint32_t t = now - purrStart;
    if (purrDur > 0 && t >= purrDur) { stopAll(true); return; }
    motor(purrStrength(t));
  } else {
    // 空闲时更新 kick 状态，避免残留
    if (lastDuty) motor(0);
  }
}

// ---------- 命令解析 ----------
// 一条命令一行文字，大小写都行：purr [毫秒] | rub | clap | tap | stop | level 0-100 | ping
void handle(String cmd) {
  cmd.trim();
  cmd.toLowerCase();
  if (cmd.length() == 0) return;
  int sp = cmd.indexOf(' ');
  String name = sp < 0 ? cmd : cmd.substring(0, sp);
  String arg  = sp < 0 ? "" : cmd.substring(sp + 1);
  arg.trim();

  if (name == "purr") {
    long ms = arg.length() ? arg.toInt() : 3000;
    if (ms < 0) ms = 0;
    if (ms > 60000) ms = 60000;
    playPurr(ms);
  } else if (name == "rub") {
    playSeq("rub", RUB, sizeof(RUB) / sizeof(RUB[0]));
  } else if (name == "clap") {
    playSeq("clap", CLAP, clapLen);
  } else if (name == "tap") {
    playSeq("tap", TAP, 1);
  } else if (name == "stop") {
    stopAll(true);
    reply("ok stop");
  } else if (name == "level") {
    if (arg.length()) level = constrain(arg.toInt(), 0, 100);
    reply("level " + String(level));
  } else if (name == "ping") {
    reply("pong maozhua v1");
  } else {
    reply("err unknown: " + name);
  }
}

// BLE 回调里只排队，真正处理放 loop，避免在 BLE 任务里调 notify
String pending = "";
portMUX_TYPE mux = portMUX_INITIALIZER_UNLOCKED;

class RxCallbacks : public BLECharacteristicCallbacks {
  void onWrite(BLECharacteristic *c) override {
    String v = c->getValue();
    portENTER_CRITICAL(&mux);
    pending += v;
    if (!v.endsWith("\n")) pending += "\n";
    portEXIT_CRITICAL(&mux);
  }
};

class ServerCallbacks : public BLEServerCallbacks {
  void onConnect(BLEServer *) override { connected = true; }
  void onDisconnect(BLEServer *) override { connected = false; }
};

String deviceName() {
  uint64_t mac = ESP.getEfuseMac();
  char buf[20];
  snprintf(buf, sizeof(buf), "MaoZhua-%02X%02X", (uint8_t)(mac >> 32), (uint8_t)(mac >> 40));
  return String(buf);
}

void setup() {
  Serial.begin(115200);
  ledcAttach(MOTOR_PIN, PWM_FREQ, PWM_BITS);
  motor(0);
  buildClap();

  String nm = deviceName();
  BLEDevice::init(nm.c_str());
  BLEServer *server = BLEDevice::createServer();
  server->setCallbacks(new ServerCallbacks());
  BLEService *svc = server->createService(NUS_SERVICE);

  txChar = svc->createCharacteristic(NUS_TX, BLECharacteristic::PROPERTY_NOTIFY);
  txChar->addDescriptor(new BLE2902());

  BLECharacteristic *rx = svc->createCharacteristic(
      NUS_RX, BLECharacteristic::PROPERTY_WRITE | BLECharacteristic::PROPERTY_WRITE_NR);
  rx->setCallbacks(new RxCallbacks());

  svc->start();
  BLEAdvertising *adv = BLEDevice::getAdvertising();
  adv->addServiceUUID(NUS_SERVICE);
  adv->setScanResponse(true);
  BLEDevice::startAdvertising();

  ledColor(0, 0, 20);   // 蓝：等连接
  Serial.println(nm + " ready");
}

void loop() {
  // 串口也能发命令，方便不连手机时调手感
  static String serialBuf = "";
  while (Serial.available()) {
    char ch = Serial.read();
    if (ch == '\n' || ch == '\r') { handle(serialBuf); serialBuf = ""; }
    else serialBuf += ch;
  }

  String batch = "";
  portENTER_CRITICAL(&mux);
  if (pending.length()) { batch = pending; pending = ""; }
  portEXIT_CRITICAL(&mux);
  int start = 0;
  while (start < (int)batch.length()) {
    int nl = batch.indexOf('\n', start);
    if (nl < 0) nl = batch.length();
    handle(batch.substring(start, nl));
    start = nl + 1;
  }

  if (connected && !wasConnected) {
    wasConnected = true;
    ledColor(0, 20, 0);   // 绿：已连接
    playSeq("tap", TAP, 1); // 连上时轻震一下
  }
  if (!connected && wasConnected) {
    wasConnected = false;
    stopAll(false);       // 断线就停，不会一直震
    ledColor(0, 0, 20);
    delay(200);
    BLEDevice::startAdvertising();
  }

  update();
  delay(2);
}
