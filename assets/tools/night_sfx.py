"""白猫的夜行记后四站的原创合成音效。运行 python3 assets/tools/night_sfx.py。"""
from math import exp, pi, sin
from random import seed
from sfx_synth import SR, bell, env, lowpass, mix, noise, paper, taiko, thump, whoosh, write


def level(track, gain):
    return [x * gain for x in track]


def chimes(notes, step=0.15, length=1.4):
    return mix(*[(bell(f, length, ((1, 1), (2.02, 0.2), (3.96, 0.055)), decay=4 / length), i * step)
                 for i, f in enumerate(notes)])


def chirp(lo, hi, dur):
    n = int(SR * dur)
    phase = 0
    result = []
    for i in range(n):
        u = i / n
        phase += 2 * pi * (lo + (hi - lo) * u + 65 * sin(8 * u)) / SR
        result.append(sin(pi * u) ** 2 * (sin(phase) + 0.15 * sin(2 * phase)))
    return result


def air(pitch, speed, duration=12):
    n = int(SR * duration)
    wind = lowpass(noise(n), 0.038)
    return [(x * (0.6 + 0.23 * sin(i / SR * speed)) + 0.04 * sin(2 * pi * pitch * i / SR)
             + 0.02 * sin(2 * pi * pitch * 1.504 * i / SR)) * env(i, n, 0.55, 0.55)
            for i, x in enumerate(wind)]


def clap():
    n = int(SR * 0.15)
    return [x * exp(-42 * i / SR) for i, x in enumerate(lowpass(noise(n), 0.58))]


def main():
    seed(20261214)
    birds = mix((chirp(2150, 3390, 0.125), 0), (chirp(3280, 1890, 0.11), 0.15),
                (chirp(2310, 2830, 0.14), 0.49))
    dawn = mix((birds, 0.1), (chirp(1740, 2360, 0.22), 0.97), (birds, 1.55))
    write("amb-seoul-night", mix((air(147, 1.6), 0), (level(birds, 0.08), 5.2)), 0.23)
    fire = [(level(paper(0.22), 0.36), t) for t in (0.75, 1.03, 3.2, 4.1, 4.2, 6.95, 8.1, 10)]
    write("amb-ny-midnight", mix((air(110, 2.6), 0), *fire), 0.21)
    write("amb-london-dawn", mix((air(196, 0.8), 0), (level(chimes([392, 587], 0.68, 3), 0.045), 6)), 0.18)
    write("amb-edo-sunrise", mix((air(220, 1.4), 0), (level(dawn, 0.11), 2.6)), 0.22)
    write("sparrows-chatter", birds, 0.18)
    write("dawn-birds", dawn, 0.21)
    write("wings-flutter", mix(*[(whoosh(0.125, False), i * 0.095) for i in range(6)]), 0.32)
    write("sparrow-hop", mix((thump(310, 0.12), 0), (thump(350, 0.10), 0.096)), 0.25)
    write("feather-fall", mix((whoosh(1, False), 0), (level(chimes([1760, 1319]), 0.18), 0.39)), 0.21)
    write("charm-hang", mix((paper(0.28), 0), (chimes([880, 1319], 0.07), 0.045)), 0.26)
    write("thread-pull", mix((whoosh(0.46), 0), (level(chirp(370, 820, 0.34), 0.12), 0.08)), 0.31)
    write("scissors-snip", mix((paper(0.11), 0), (paper(0.09), 0.11), (level(bell(1350, 0.23, decay=26), 0.23), 0.12)), 0.43)
    write("bronze-hum", bell(220, 3.1, ((1, 1), (1.013, 0.55), (2.71, 0.28)), decay=1.5), 0.22)
    write("glass-chime", chimes([1175, 1760, 2349], 0.083), 0.25)
    write("sunrise-swell", mix((level(whoosh(2.4), 0.22), 0), (chimes([293.66, 440, 587], 0.36, 3), 0.31)), 0.22)
    write("charms-jingle", chimes([988, 1319, 880, 1175, 1760], 0.085, 0.8), 0.24)
    write("frames-chime", chimes([587, 659, 880, 988], 0.21), 0.26)
    # 领拍用短鼓点，随后是三组三拍和收尾的一拍。
    write("call-iyo", mix((taiko(), 0), (taiko(), 0.4)), 0.34)
    write("tejime-ippon", mix(*[(clap(), group * 1.25 + i * 0.27)
                                for group, count in enumerate((3, 3, 3, 1)) for i in range(count)]), 0.4)
    write("outro", chimes([587, 494, 440, 294], 0.37, 2.8), 0.25)
    for station, note in zip(("edo", "seoul", "newyork", "london", "home"), (440, 494, 587, 659, 880)):
        write("stamp-" + station, mix((thump(125), 0), (paper(0.12), 0),
                                     (level(chimes([note, note * 1.5], 0.095, 0.76), 0.5), 0.058)), 0.36)


if __name__ == "__main__":
    main()
