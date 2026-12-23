"""Arrangements. Each voicing has bass, left hand, then four right-hand notes."""

import sys
from studio import Studio, SCORES, melody, midi

CHORDS = {
    "Bb": "Bb2 F3 A3 D4 F4 C5",
    "C": "C3 G3 C4 E4 G4 D5",
    "Am": "A2 E3 G3 C4 E4 A4",
    "Dm": "D3 A3 D4 F4 A4 E5",
    "F/A": "A2 F3 A3 C4 F4 G4",
    "Gm": "G2 D3 Bb3 D4 F4 A4",
    "A7": "A2 E3 G3 C#4 E4 A4",
    "Cmaj": "C3 G3 B3 E4 G4 D5",
    "D": "D3 A3 D4 F#4 A4 E5",
    "G/B": "B2 G3 B3 D4 G4 A4",
    "Em": "E2 B2 G3 B3 E4 G4",
    "G": "G2 D3 G3 B3 D4 A4",
    "B7": "B2 F#3 A3 B3 D#4 F#4",
    "Bm": "B2 F#3 A3 D4 F#4 B4",
    "Cm": "C3 G3 C4 Eb4 G4 A4",
    "Am7": "A2 E3 G3 C4 E4 A4",
    "G/D": "D3 G3 B3 D4 G4 B4",
    "Ds": "D3 A3 C4 D4 G4 A4",
    "Dmaj": "D3 A3 C#4 E4 F#4 A4",
    "E": "E2 B2 G#3 B3 E4 F#4",
    "C#7": "C#3 G#3 B3 C#4 E#4 G#4",
    "F#m": "F#2 C#3 A3 C#4 E4 G#4",
    "Bm7": "B2 F#3 A3 D4 F#4 A4",
    "Amaj": "A2 E3 G#3 B3 C#4 E4",
}


def chord(s, inst, b, notes, length, vol, spread=0.014, room=0.21):
    for j, note in enumerate(notes):
        s.play(
            inst,
            b + j * spread,
            note,
            length,
            vol * (1 - j * 0.05),
            (j / (len(notes) - 1) - 0.5) * 0.72,
            room,
        )


def drums(s, b, kicks, power, fast=False):
    for off in kicks:
        s.hit("kick", b + off, power * (0.86 if off % 1 else 1))
    for off in [1, 3]:
        s.hit("snare", b + off, 1.26 * power, 0, 1.14 if fast else 0.93)
        s.hit("clap", b + off + 0.023, 0.61 * power, 0.16, 1.18, 0.29)
    for i in range(8):
        opened = i in ([3, 7] if fast else [7])
        s.hit("open" if opened else "hat", b + i / 2, (0.24 if i % 2 else 0.15) * power, -0.28, 1.1)
        if fast and i in [2, 4, 7]:
            s.hit("hat", b + i / 2 + 0.25, 0.11 * power, 0.26, 1.24)


def moren(s, i, b, c, line):
    hook = 13 <= i <= 20
    root = c[0] - 12
    # Expose the plucked motif before the flute answers it.
    for off, n, d in melody(line):
        t = b + off
        accent = 1 if d >= 1 or off % 2 == 0 else 0.81
        if i <= 4 or i >= 21:
            s.play("tranh", t, n, d + 0.28, accent, 0.08, 0.36, -0.85 if d >= 1.5 else 0, 0.17)
            s.play("piano", t, n, d + 0.4, 0.64 * accent, -0.1, 0.34)
        else:
            s.play(
                "flute",
                t - 0.032,
                n,
                d * 0.93,
                accent * (1.13 if hook else 0.96),
                0.06,
                0.34,
                -0.67 if d >= 1.4 else 0,
                0.12,
            )
            s.play("tranh", t, n, d, 0.61 * accent, -0.15, 0.24)
            if hook:
                s.play("piano", t, n - 12, d, 0.64 * accent, 0.19, 0.2)
    s.play("piano", b, c[0], 3.85, 0.73, -0.16, 0.24)
    if i == 24:
        chord(s, "piano", b, [root, c[1], c[2], c[3], c[4], 74], 4, 0.62, 0.047, 0.42)
        s.hit("frame", b, 0.92, 0, 0.64, 0.38)
        return
    if hook or 9 <= i <= 11:
        for start, dur in [(0, 1.24), (1.5, 0.72), (2.5, 1.14)]:
            chord(s, "piano", b + start, c[1:5], dur, 0.37 if hook else 0.27)
        for k, j in enumerate([2, 4, 3, 5, 4, 3, 2, 3]):
            s.play("tranh", b + k / 2, c[j], 0.58, 0.29 if k % 2 else 0.2, 0.52, 0.18)
    else:
        for k, j in enumerate([1, 2, 3, 4, 2, 3, 4, 3]):
            s.play("piano", b + k / 2, c[j], 1.7, 0.36 if k % 2 else 0.43, -0.32, 0.28)
    if i in (3, 4, 7, 8, 9, 10, 11, 12, 21, 22) or hook:
        s.play("cello", b - 0.13, c[0], 3.94, 0.49, -0.36, 0.3)
        chord(s, "strings", b - 0.16, c[2:5], 3.9, 0.31 if hook else 0.225, 0, 0.31)
    if hook:
        for off, pitch, d in [
            (0, root, 1.38),
            (1.5, root + 12, 0.42),
            (2, root, 0.4),
            (2.5, root, 0.93),
            (3.5, root + 12, 0.34),
        ]:
            s.play("bass", b + off, pitch, d, 1.14, room=0)
        drums(s, b, [0, 1.5, 2, 2.5] if i % 2 else [0, 1.5, 2.5, 3.5], 0.94)
        s.hit("frame", b, 1.02, -0.12, 0.72)
    elif 5 <= i <= 11 or i == 21:
        s.play("bass", b, root, 2.29, 0.95, room=0)
        s.play("bass", b + 2.5, root, 1.26, 0.89, room=0)
        drums(s, b, [0, 2.5] if i % 2 else [0, 1.75, 2.5], 0.43 if i <= 8 else 0.62)
    elif i <= 4 or i == 22:
        s.hit("frame", b, 0.96, -0.12, 0.67, 0.3)
        s.hit("wood", b + 2, 0.32, 0.24, 0.81, 0.24)
        if i % 2 == 0:
            s.hit("frame", b + 3.5, 0.52, 0.06, 0.86)
    if i in (12, 20):
        for j in range(8 if i == 12 else 5):
            s.hit("tom", b + j * 0.5, 0.59 + j * 0.105, 0.34 - j * 0.09, 1.16 - j * 0.068, 0.28)
    if i in (4, 12):
        s.swell(b + 4, 1.85, 0.091)
        for j, n in enumerate([57, 60, 62, 65, 67, 69, 72, 74, 77]):
            s.play("tranh", b + 3.24 + j * 0.08, n, 0.49, 0.16 + j * 0.024, -0.63 + j * 0.13, 0.39)
    if i in (5, 13, 17, 21):
        s.hit("crash", b, 0.4, 0.37, 1.04, 0.29)
    if hook:
        # Moving line above the held inner strings.
        for j, n in enumerate(
            [[65, 69], [67, 64], [64, 67], [65, 69], [74, 69], [72, 67], [69, 67], [65, 64]][i - 13]
        ):
            s.play("strings", b + 2 * j - 0.14, n, 2, 0.39, 0.38, 0.33)


def chixia(s, i, b, c, line):
    # A slow two over a rolling 12/8 piano figure. Exchange the melody at bar 5.
    chorus = 13 <= i <= 20
    for off, n, d in melody(line):
        t = b + off
        accent = 1 if d > 1 else (0.84 if d >= 1 else 0.68)
        if i <= 4 or i >= 21:
            s.play("piano", t, n, d + 0.6, 1.0 * accent, 0.1, 0.39)
            s.play("bell", t, n + 12, d, 0.158 * accent, 0.31, 0.4, echo=0.14)
            if off == 0 and i <= 4:
                s.play("tranh", t + 0.04, n - 12, 2, 0.31, -0.35, 0.39)
        elif i <= 8 or i >= 17:
            s.play("flute", t - 0.042, n, d * 0.94, accent * 1.02, 0.08, 0.4, -0.95 if off == 0 else 0, 0.09)
            s.play("piano", t, n, d + 0.21, 0.6 * accent, -0.14, 0.29)
            if chorus:
                s.play("strings", t - 0.17, n - 12, d, 0.47, -0.23, 0.3)
        else:
            s.play("tranh", t, n, d + 0.23, 0.60 * accent, 0.1, 0.42, -1.1 if d > 1 else 0, 0.11)
            s.play("piano", t, n, d + 0.31, 0.93 * accent, -0.18, 0.31)
            if d >= 1:
                s.play("strings", t - 0.15, n, d, 0.78, 0.23, 0.34)
    s.play("piano", b, c[0], 3.96, 0.74, -0.18, 0.34)
    if i == 24:
        chord(s, "piano", b, [31, 43, 50, 59, 62, 67, 74], 4.6, 0.47, 0.082, 0.49)
        s.play("tranh", b + 0.6, 79, 2.6, 0.24, 0.4, 0.52)
        return
    # Pedalled arpeggios; keep the last three triplets open for each pickup.
    pattern = [1, 2, 3, 4, 3, 2, 1, 3, 4, 5, 4, 3] if i % 2 else [1, 2, 4, 3, 2, 1, 2, 3, 4]
    for j, k in enumerate(pattern):
        if i in (1, 2, 3, 4, 21, 22, 23) and j in (3, 4, 5, 9, 10, 11):
            continue
        amp = [0.36, 0.23, 0.26, 0.33, 0.21, 0.18][j % 6]
        s.play("piano", b + j / 3 + 0.016, c[k], min(4 - j / 3, 1.91), amp, -0.38, 0.38)
    if i >= 3:
        s.play("cello", b - 0.18, c[0], 4, 0.57 if chorus else 0.44, -0.18, 0.38)
        if i < 21:
            chord(s, "strings", b - 0.23, c[2:5], 4, 0.285 if chorus else 0.19, 0.025, 0.38)
        if i in (3, 4, 7, 8, 15, 16, 21, 22):
            s.play("cello", b + 1.8, c[2], 2, 0.47, 0.23, 0.37)
    if 5 <= i <= 20:
        s.play("bass", b, c[0] if c[0] < 40 else c[0] - 12, 3.85, 0.62 if chorus else 0.44, 0, 0.04)
        if i not in (12, 16):
            s.hit("kick", b, 0.47 if chorus else 0.35)
            s.hit("brush", b + 2, 0.32, 0.1, 0.88, 0.32)
            s.hit("wood", b + 2, 0.15, -0.14, 0.72, 0.36)
            if i % 2:
                s.hit("frame", b + 3 + 2 / 3, 0.5, -0.16, 0.77, 0.34)
            for tick in [0, 2, 3, 5, 6, 8, 9, 11]:
                s.hit("shaker", b + tick / 3, 0.057 if tick % 3 else 0.104, -0.36, 0.84)
        if chorus:
            s.hit("frame", b, 0.95, -0.06, 0.68, 0.38)
            s.hit("frame", b + 1 + 2 / 3, 0.49, 0.18, 0.94, 0.32)
            if i != 16:
                s.hit("snare", b + 2, 0.62, 0.03, 0.86, 0.35)
                s.hit("kick", b + 2 + 2 / 3, 0.36)
            for j, k in enumerate([2, 3, 4, 5, 4, 3]):
                s.play("tranh", b + 2 + j / 3, c[k], 0.8, 0.22 if j % 3 else 0.32, 0.47, 0.41)
    if i in (4, 8, 12, 16):
        s.swell(b + 4, 2.5, 0.034)
        if i in (12, 16):
            for j in range(6):
                s.hit("frame", b + 2 + j / 3, 0.26 + 0.098 * j, 0.22 - j * 0.07, 1.18 - 0.078 * j, 0.41)
    if i in (13, 17, 21):
        s.hit("crash", b, 0.22, 0.39, 0.86, 0.39)
    if i in (5, 9, 17, 19):
        s.play("tranh", b - 0.14, melody_start(line) - 2, 0.14, 0.36, 0.19, 0.4)
    if i in (13, 14, 15, 16):
        # Flute response in the gaps between zither phrases.
        for off, n, d in [
            [(0, 74, 1.9)],
            [(1, 67, 1), (2, 64, 1.6)],
            [(0, 72, 2.4), (3, 69, 0.8)],
            [(0, 69, 2.1)],
        ][i - 13]:
            s.play("flute", b + off, n, d, 0.43, 0.32, 0.44, -0.47)


def melody_start(line):
    return midi(line.split()[0])


def saibo(s, i, b, c, line):
    drop = 9 <= i <= 12 or 17 <= i <= 20
    build = 5 <= i <= 8 or i in (15, 16)
    low = c[0] - 12 if c[0] >= 45 else c[0]
    # Split the hook between an FM bell, a bent lead and octave replies.
    prev = None
    for off, n, d in melody(line):
        t = b + off
        if drop or build:
            glide = (prev - n) * 0.28 if prev and off % 1 != 0 else -0.42
            s.play("lead", t, n, d * 0.9, 1.12 if drop else 0.93, 0, 0.24, glide, 0.185)
            s.play("bell", t, n, d, 0.46, 0.09, 0.18)
            if drop:
                s.play("saw", t, n - 12, d * 0.83, 0.69, -0.11, 0.15, glide)
        else:
            s.play("bell", t, n, d + 0.64, 0.82, -0.06, 0.36, -0.32, 0.2)
            s.play("piano", t, n, d + 0.25, 0.72, 0.14, 0.28)
            if i in (13, 14, 23):
                s.play("tranh", t, n, d, 0.42, -0.24, 0.4)
        prev = n
    if i == 24:
        chord(s, "piano", b, [30, 42, 49, 57, 61, 66, 73], 4, 0.54, 0.032, 0.4)
        s.play("bell", b, 78, 3, 0.48, 0.29, 0.53, echo=0.26)
        s.hit("kick", b, 0.68)
        return
    if drop:
        kicks = [0, 0.75, 2.5] if i % 2 else [0, 1.75, 2.5, 3.5]
        drums(s, b, kicks, 0.97, True)
        for off, d in [(0, 0.65), (0.75, 0.59), (1.5, 0.85), (2.5, 0.46), (3.25, 0.54)]:
            s.play("bass", b + off, low + (12 if off == 0.75 else 0), d, 1.29, room=0)
            s.play("saw", b + off, low + 12, d * 0.81, 0.52, room=0.06)
        s.hit("snare", b + 1.75, 0.35, 0.2, 1.37)
        for off, d in [(0, 1.26), (1.5, 0.7), (2.5, 0.43), (3.25, 0.51)]:
            chord(s, "saw", b + off, c[2:], d, 0.46, 0, 0.15)
            chord(s, "piano", b + off, c[2:], d, 0.31, 0.004)
        if i >= 17:
            for j, k in enumerate([2, 3, 4, 5, 3, 4, 5, 4]):
                s.play("bell", b + j / 2, c[k] + 12, 0.32, 0.35, (-1) ** j * 0.52, 0.17)
    elif build:
        chord(s, "piano", b, c[1:5], 2.49, 0.46)
        for j, k in enumerate([2, 3, 4, 5, 3, 4, 2, 3]):
            if i in (8, 16) and j == 7:
                break
            s.play("bell", b + j / 2, c[k] + 12, 0.29, 0.32, (-1) ** j * 0.44, 0.22)
            s.play("bass", b + j / 2, low + (12 if j in (3, 7) else 0), 0.37, 0.96, room=0)
        if i not in (8, 16):
            drums(s, b, [0, 1.5, 2.5], 0.73)
        else:
            for j in range(7):
                s.hit("snare", b + j / 2, 0.36 + 0.098 * j, 0, 1.0 + 0.035 * j)
                if j >= 4:
                    s.hit("snare", b + j / 2 + 0.25, 0.46, 0.27, 1.23)
            s.hit("kick", b, 0.85)
            s.hit("kick", b + 3, 0.91)
            s.swell(b + 3.46, 3.45, 0.107)
    else:
        s.play("piano", b, c[0], 3.9, 0.76, -0.19, 0.33)
        chord(s, "piano", b, c[2:], 3.37, 0.36, 0.03, 0.36)
        if i in (13, 14, 23):
            chord(s, "strings", b, c[2:5], 3.75, 0.22, 0.05, 0.38)
        else:
            s.play("bass", b, low, 1.38, 1.04, room=0)
            s.play("bass", b + 1.5, low, 1.96, 0.94, room=0)
            s.hit("kick", b, 0.74)
            s.hit("kick", b + 1.5, 0.59)
            s.hit("clap", b + 2, 0.72, 0.16, 1.06, 0.39)
            s.hit("snare", b + 2, 0.64, -0.07, 1.07, 0.38)
            for j in range(4):
                s.hit("hat", b + j + 0.5, 0.16, -0.28, 1.14)
    if i in (4, 12, 20):
        for j in range(4):
            s.hit("tom", b + 3 + j * 0.25, 0.45 + j * 0.11, 0.37 - 0.22 * j, 1.39 - j * 0.14)
        s.swell(b + 4, 1.38, 0.063)
    if i in (5, 9, 13, 17, 21):
        s.hit("crash", b, 0.33, 0.24, 1.28, 0.34)


if __name__ == "__main__":
    for name in sys.argv[1:] or SCORES:
        song = Studio(name)
        for i, (symbol, line) in enumerate(song.score["bars"], 1):
            voicing = [midi(n) for n in CHORDS[symbol].split()]
            {"moren": moren, "chixia": chixia, "saibo": saibo}[name](song, i, (i - 1) * 4, voicing, line)
        song.export()
