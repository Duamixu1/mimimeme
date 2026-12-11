#!/usr/bin/env bash
# 模拟器上把五站走一遍：盯着日志里的「等待：…（节拍 id）」，用调试广播代替观众做手势 / 挂吉祥物，
# 每次等待前后各截一张图。不依赖具体节拍 id，剧本换版也能用。
# 用法：tools/walkthrough.sh [截图目录]   （先装好 debug 包、开着 PICO 模拟器）
#   VIEW=1.4  截图时把整站往后推 1.4 m（模拟器相机固定在原点，近处布景拍不全）；真机不用
#   IDLE=1    什么都不做，看提示 / 替做能不能把展线走完
set -euo pipefail
export LC_ALL=en_US.UTF-8 # grep 要按字符而不是字节匹配中文
OUT=${1:-docs/screenshots}
VIEW=${VIEW:-1.4}
IDLE=${IDLE:-0}
mkdir -p "$OUT"
cmd() { adb shell am broadcast -a com.huozhan.kumade.DEBUG --es cmd "$1" ${2:+--es arg "$2"} >/dev/null; }
shot() { adb exec-out screencap -p > "$OUT/$1.png"; echo "截图 $1"; }
log() { adb logcat -d -s Kumade 2>/dev/null; }
waitlog() {
  local t=0
  until [[ "$(log)" == *"$1"* ]]; do
    sleep 1; t=$((t+1))
    if [ $t -ge ${2:-60} ]; then echo "等不到：$1"; return 1; fi
  done
  return 0
}

adb shell pm grant com.huozhan.kumade com.picovr.permission.HAND_TRACKING || true
adb shell am force-stop com.huozhan.kumade
adb logcat -G 16M >/dev/null 2>&1 || true
adb logcat -b all -c
adb shell am start -n com.huozhan.kumade/.platform.LaunchActivity >/dev/null
sleep 5
shot 00-label-window
cmd start
waitlog "摆放 edo" 30; cmd debug on; sleep 2; shot 01-debug-panel; cmd debug off
cmd view "$VIEW"; cmd hide

handled=0
n=0
start=$(date +%s)
while :; do
  L=$(log)
  [[ "$L" == *"展线结束"* ]] && break
  if [ $(( $(date +%s) - start )) -gt 1500 ]; then echo "超过 25 分钟没走完，停在："; echo "$L" | tail -5; exit 1; fi
  waits=$(echo "$L" | grep -o '等待：[^（]*（[^）]*）' || true)
  count=$(echo -n "$waits" | grep -c '等待' || true)
  if [ "$count" -gt "$handled" ]; then
    line=$(echo "$waits" | sed -n "$((handled+1))p")
    handled=$((handled+1))
    what=${line#等待：}; what=${what%%（*}
    beat=${line##*（}; beat=${beat%）}
    n=$((n+1)); tag=$(printf "%02d" $((n+1)))
    sleep 2.5
    case "$what" in 伸手|摊开手掌|沿路径描|双手按玻璃|拍手) item=0 ;; *) item=1 ;; esac
    if [ "$item" = 1 ]; then
      # 吉祥物：先把两个窗口亮出来拍一张（熊手窗里的「挂上」）
      cmd show; sleep 2; shot "$tag-$beat-wait-windows"; cmd hide; sleep 1
    else
      shot "$tag-$beat-wait"
    fi
    if [ "$IDLE" = 1 ]; then continue; fi
    case "$what" in
      伸手) cmd gesture reach ;;
      摊开手掌) cmd gesture palm-up ;;
      沿路径描) cmd gesture trace ;;
      双手按玻璃) cmd gesture press-glass ;;
      拍手) cmd tejime ;;
      *) cmd hang "$what" ;; # 吉祥物 id
    esac
    sleep 2.5; shot "$tag-$beat-done"
  fi
  sleep 1
done
sleep 1; cmd show; sleep 2; shot 99-finished-windows
cmd view 0
log > "$OUT/walkthrough-log.txt"
echo "完成，用时 $(( $(date +%s) - start )) 秒；崩溃 / 无响应（ANR）检查："
adb logcat -d -b main,system,crash,events | grep -E "FATAL|AndroidRuntime: |am_anr|ANR in" || echo "  无"
grep -c "（提示）" "$OUT/walkthrough-log.txt" | sed 's/^/提示节拍次数：/'
grep -c "（超时·替做）" "$OUT/walkthrough-log.txt" | sed 's/^/替做次数：/'
