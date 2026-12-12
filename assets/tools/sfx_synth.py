#!/usr/bin/env python3
"""
程序合成的占位音效（只用 Python 标准库，不花积分、没有版权问题）。

    python3 assets/tools/sfx_synth.py            # 写到 assets/sfx/<id>.wav

头显构建时会把 assets/sfx/ 拷进 APK（见 pico/app/build.gradle.kts），AudioCues 按 id 播放。
以后有正式录音或配乐，直接用同名文件覆盖即可。全部 22.05 kHz 单声道 16 bit，
空间音频由头显端按发声位置做（单声道才能被空间化）。
"""
import math
import os
import random
import struct
import wave

SR = 22050
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "sfx")
random.seed(7)


def write(name, samples, gain=0.9):
    peak = max(1e-6, max(abs(s) for s in samples))
    k = gain / peak
    os.makedirs(OUT, exist_ok=True)
    path = os.path.join(OUT, name + ".wav")
    with wave.open(path, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(b"".join(struct.pack("<h", int(max(-1, min(1, s * k)) * 32767)) for s in samples))
    print(f"{path}  {len(samples) / SR:.2f}s")


def env(i, n, attack=0.01, release=0.2):
    t = i / SR
    dur = n / SR
    a = min(1.0, t / attack) if attack > 0 else 1.0
    r = min(1.0, (dur - t) / release) if release > 0 else 1.0
    return max(0.0, a * r)


def lowpass(xs, alpha):
    y, out = 0.0, []
    for x in xs:
        y += alpha * (x - y)
        out.append(y)
    return out


def noise(n):
    return [random.uniform(-1, 1) for _ in range(n)]


def bell(freq, dur, partials=((1, 1.0), (2.76, 0.45), (5.4, 0.25), (8.93, 0.12)), decay=2.5):
    n = int(SR * dur)
    return [
        sum(a * math.sin(2 * math.pi * freq * m * i / SR) * math.exp(-decay * m ** 0.5 * i / SR) for m, a in partials)
        * min(1.0, i / (0.004 * SR))
        for i in range(n)
    ]


def mix(*tracks):
    n = max(len(t) for t, _ in tracks)
    out = [0.0] * n
    for t, off in tracks:
        o = int(off * SR)
        for i, s in enumerate(t):
            if o + i < n:
                out[o + i] += s
            else:
                out.append(s)
    return out


def purr(dur=2.6):
    """呼噜：低通噪声，被 ~26 Hz 的脉冲调制，吸气呼气交替。"""
    n = int(SR * dur)
    base = lowpass(noise(n), 0.05)
    out = []
    for i in range(n):
        t = i / SR
        breath = 0.55 + 0.45 * math.sin(2 * math.pi * t / 1.3) ** 2
        pulse = max(0.0, math.sin(2 * math.pi * 26 * t)) ** 3
        out.append(base[i] * (0.25 + pulse) * breath * env(i, n, 0.15, 0.4))
    return out


def whoosh(dur=0.9, rise=True):
    """穿过画框：带通扫频噪声。"""
    n = int(SR * dur)
    xs = noise(n)
    out, lp, hp = [], 0.0, 0.0
    for i, x in enumerate(xs):
        k = i / n
        a = 0.02 + 0.25 * (k if rise else 1 - k)
        lp += a * (x - lp)
        hp = lp - hp * 0.0
        shape = math.sin(math.pi * k) ** 1.5
        out.append(hp * shape)
    return out


def paper(dur=0.35):
    """纸面翻动 / 落地：短促的高频噪声颗粒。"""
    n = int(SR * dur)
    xs = noise(n)
    out = []
    for i, x in enumerate(xs):
        grain = 1.0 if random.random() < 0.08 else 0.25
        out.append(x * grain * math.exp(-9 * i / n))
    return out


def thump(freq=90, dur=0.25):
    n = int(SR * dur)
    return [math.sin(2 * math.pi * freq * (1 - 0.4 * i / n) * i / SR) * math.exp(-14 * i / n) for i in range(n)]


def ink_splash(dur=0.8):
    """墨点溅出：几十个水滴般的短促正弦，频率下滑。"""
    tracks = []
    for _ in range(26):
        f = random.uniform(900, 2600)
        d = random.uniform(0.03, 0.08)
        n = int(SR * d)
        drop = [math.sin(2 * math.pi * f * (1 - 0.5 * i / n) * i / SR) * math.exp(-6 * i / n) * 0.5 for i in range(n)]
        tracks.append((drop, random.uniform(0, dur * 0.7) ** 1.6))
    return mix((paper(0.3), 0.0), *tracks)


def taiko(dur=0.5):
    n = int(SR * dur)
    body = [math.sin(2 * math.pi * 62 * (1 + 0.6 * math.exp(-30 * i / SR)) * i / SR) * math.exp(-7 * i / SR) for i in range(n)]
    skin = lowpass(noise(n), 0.3)
    return [b + 0.3 * s * math.exp(-40 * i / SR) for i, (b, s) in enumerate(zip(body, skin))]


def crowd(dur=8.0):
    """远处的集市：嗡嗡的人声底噪 + 偶尔的太鼓和铃，循环播放用（首尾淡入淡出很短）。"""
    n = int(SR * dur)
    murmur = lowpass(noise(n), 0.03)
    mod = [0.6 + 0.4 * math.sin(2 * math.pi * i / SR * 0.37) * math.sin(2 * math.pi * i / SR * 1.13) for i in range(n)]
    base = [m * k * 0.6 for m, k in zip(murmur, mod)]
    hits = [(taiko(), t) for t in (0.4, 0.9, 2.6, 3.1, 4.9, 5.4, 6.9)]
    bells = [([s * 0.18 for s in bell(f, 1.4, decay=3.5)], t) for f, t in ((1320, 1.7), (1760, 4.2), (1480, 6.3))]
    out = mix((base, 0.0), *[([s * 0.5 for s in h], t) for h, t in hits], *bells)[:n]
    return [s * env(i, n, 0.3, 0.3) for i, s in enumerate(out)]


def chime_up():
    """画框打开：上行三音风铃。"""
    return mix((bell(988, 2.2), 0.0), (bell(1319, 2.0), 0.14), (bell(1976, 1.8), 0.28))


def sparkle():
    """熊手出现：一串细碎的高音。"""
    return mix(*[(bell(random.choice((2093, 2349, 2637, 3136)), 0.8, decay=6) , i * 0.07) for i in range(8)])


def ding():
    """手势做对了：短促的两音铃（五度上行），不抢台词。"""
    return mix((bell(1568, 0.7, decay=5), 0.0), (bell(2349, 0.8, decay=5), 0.09))


if __name__ == "__main__":
    write("purr", purr(), 0.8)
    write("frame-open", chime_up(), 0.7)
    write("frame-pass", mix((whoosh(0.9), 0.0), (bell(1568, 1.2, decay=4), 0.55)), 0.8)
    write("cat-land", mix((thump(110, 0.2), 0.0), (paper(0.25), 0.01)), 0.6)
    write("ink-splash", ink_splash(), 0.7)
    write("kumade-appear", sparkle(), 0.6)
    write("crowd-distant", crowd(), 0.6)
    write("amb-edo-dusk", crowd(12.0), 0.5)
    write("gesture-ok", ding(), 0.55)
