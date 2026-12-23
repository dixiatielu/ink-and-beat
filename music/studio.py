"""Small offline stereo sampler, synthesizer and mixer for Ink & Beat."""

from functools import lru_cache
from pathlib import Path
import json
import numpy as np
import pyloudnorm as pyln
import soundfile as sf
from scipy import signal, ndimage
from samples import CACHE

ROOT = Path(__file__).parent.parent
SCORES = json.loads((ROOT / "music/scores.json").read_text())
SR = 44100
TAU = 2 * np.pi


def midi(note):
    if not isinstance(note, str):
        return note
    return 12 * (1 + int(note[-1])) + "C D EF G A B".index(note[0]) + note.count("#") - note.count("b")


def filt(x, hz, mode="lowpass", order=2):
    return signal.sosfilt(signal.butter(order, hz, mode, fs=SR, output="sos"), x, axis=0)


def ramp(t, length):
    return np.clip(t / length, 0, 1)


def normalized(x):
    # Reference the loudest 60 ms to keep different articulations comparable.
    rms = ndimage.uniform_filter1d(x**2, int(SR * 0.06), axis=0).max() ** 0.5
    return x * (0.12 / rms)


@lru_cache(None)
def sample(name):
    x, rate = sf.read(CACHE / (name + ".wav"), always_2d=True, frames=SR * 5)
    if rate != SR:
        x = signal.resample_poly(x, SR, rate, axis=0)
    if x.shape[1] == 2:
        x = 0.75 * x + 0.25 * x[:, ::-1]
    peak = abs(x).max()
    start = max(0, np.argmax(abs(x).max(axis=1) > peak * 0.065) - 110)
    return normalized(filt(x[start:], 35, "highpass"))


@lru_cache(None)
def patches(inst):
    # Both libraries name middle C as C3.
    return {midi(p.stem[len(inst) :]) + 12: p.stem for p in CACHE.glob(inst + "*.wav")}


def sampled(inst, pitch, t, bend):
    bank = patches(inst)
    k = min(sorted(bank), key=lambda n: abs(n - pitch))
    x = sample(bank[k])
    tuning = {"tranhC#3": -0.39, "tranhB4": 0.10, "tranhF#3": 0.07}.get(bank[k], 0)
    idx = SR * t * 2 ** ((pitch - k + tuning) / 12)
    if bend:
        idx = np.cumsum(2 ** ((pitch - k + tuning + bend * np.exp(-t / 0.033)) / 12))
    return np.stack([np.interp(idx, np.arange(len(ch)), ch, right=0) for ch in x.T], axis=1)


def synth(inst, pitch, t, bend):
    freq = 440 * 2 ** ((pitch - 69) / 12)
    phase = TAU * freq * (t + bend * 0.0022 * (1 - np.exp(-t / 0.04)))
    if inst == "bass":
        x = np.sin(phase) + 0.37 * np.sin(2 * phase) + 0.17 * np.sin(3 * phase)
        x += np.exp(-t * 16) * (0.34 * np.sin(4 * phase) + 0.2 * np.sin(7 * phase))
        x = np.tanh(1.45 * x) * (0.6 + 0.4 * np.exp(-t * 4))
    elif inst == "bell":
        x = np.sin(phase + 1.7 * np.exp(-t * 14) * np.sin(phase * 2.005))
        x = (x + 0.3 * np.sin(phase * 2.003)) * np.exp(-t * 3.9)
    elif inst == "lead":
        phase += 0.63 * np.sin(TAU * 5.6 * t) * ramp(t - 0.1, 0.22)
        # Rounded pulse with a short bright attack and two detuned sides.
        x = np.sin(phase) + 0.28 * np.sin(2 * phase) + 0.24 * np.sin(3 * phase)
        x += 0.25 * np.sin(5 * phase) * np.exp(-18 * t)
        x = x[:, None] + 0.37 * np.sin(phase[:, None] * [0.994, 1.006])
        x *= 0.57 + 0.43 * np.exp(-9 * t[:, None])
    else:
        # Wide, low-passed saw stack. Only add partials below Nyquist.
        x = np.zeros((len(t), 2))
        for d in (-0.009, -0.003, 0.006, 0.012):
            p = phase[:, None] * (1 + np.array([d, -d])) + d * 52
            for h in range(1, min(13, int(21000 / freq))):
                x += np.sin(p * h) / h
        x = filt(x, 2100, order=3)
        x *= 0.57 + 0.43 * np.exp(-t[:, None] * 11)
    return normalized(x.reshape(len(t), -1))


def melody(line):
    steps = line.split()
    unit = 4 / len(steps)
    for i, token in enumerate(steps):
        if token in (".", "-"):
            continue
        j = i + 1
        while j < len(steps) and steps[j] == "-":
            j += 1
        yield i * unit, midi(token), (j - i) * unit


class Studio:
    def __init__(self, song):
        self.song = song
        self.score = SCORES[song]
        self.beat = 60 / self.score["bpm"]
        self.rng = np.random.default_rng(self.score["bpm"])
        self.band = np.zeros((round(SR * self.score["durationMs"] / 1000), 2))
        self.drums = np.zeros_like(self.band)
        self.send = np.zeros_like(self.band)
        self.duck = np.ones(len(self.band))
        self.rr = {}

    def mix(self, beat, x, vol, pan, room, drums=False):
        assert -1 <= pan <= 1
        start = round(beat * self.beat * SR)
        y = x[max(0, -start) : len(self.band) - start] * vol * np.sqrt([1 - pan, 1 + pan])
        start = max(0, start)
        bus = self.drums if drums else self.band
        bus[start : start + len(y)] += y
        self.send[start : start + len(y)] += room * y

    def play(self, inst, beat, note, length, vol, pan=0, room=0.2, bend=0, echo=0):
        duration = length * self.beat
        attack, release = {
            "bass": (0.006, 0.035),
            "lead": (0.006, 0.066),
            "saw": (0.018, 0.08),
            "bell": (0.003, 0.34),
            "piano": (0.002, 0.28),
            "tranh": (0.001, 0.25),
            "strings": (0.16, 0.38),
            "cello": (0.095, 0.27),
            "flute": (0.018, 0.09),
        }[inst]
        t = np.arange(round((duration + release) * SR)) / SR
        pitch = midi(note)
        if inst in ("bass", "lead", "bell", "saw"):
            x = synth(inst, pitch, t, bend)
        else:
            x = sampled(inst, pitch, t, bend)
        x *= (ramp(t, attack) * ramp(duration + release - t, release) ** 2)[:, None]
        self.mix(beat, x, vol, pan, room)
        if echo:
            delayed = filt(x, 3200)
            for j in (1, 2):
                self.mix(beat + j * 0.75, delayed, vol * echo * (0.46 ** (j - 1)), (-1) ** j * 0.6, 0.28)

    def hit(self, inst, beat, vol, pan=0, speed=1, room=0.12):
        if inst == "kick":
            t = np.arange(0, 0.41, 1 / SR)
            phase = TAU * (51 * t + 1.78 * (1 - np.exp(-t * 48)) + 0.53 * (1 - np.exp(-t * 490)))
            x = np.sin(phase) * np.exp(-t * 10.6) + 0.28 * np.sin(phase * 2) * np.exp(-t * 30)
            x = 0.55 * np.tanh(1.6 * x) * ramp(0.41 - t, 0.1)
            self.mix(beat, x[:, None], vol, 0, 0, True)
            amount = {"moren": 0.32, "chixia": 0.15, "saibo": 0.68}[self.song]
            start = round(beat * self.beat * SR)
            self.duck[start : start + len(t)] *= 1 - amount * ramp(t, 0.006) * np.exp(-t * 12)
            return
        self.rr[inst] = 1 - self.rr.get(inst, 0)
        name = inst if inst in ("wood", "brush", "crash") else inst + str(self.rr[inst] + 1)
        y = sample(name)
        if inst in ("open", "hat", "brush", "clap", "snare", "tom", "frame"):
            decay = {"open": 8, "hat": 19, "brush": 12, "clap": 9, "snare": 7, "tom": 5, "frame": 4}[inst]
            n = min(len(y), round(SR * 6 / decay))
            y = y[:n] * np.exp(-np.arange(n) * decay / SR)[:, None]
        if speed != 1:
            y = np.column_stack(
                [np.interp(np.arange(0, len(ch), speed), np.arange(len(ch)), ch) for ch in y.T]
            )
        self.mix(beat, y, vol, pan, room, True)

    def swell(self, end, length, vol):
        n = round(length * self.beat * SR)
        t = np.arange(n) / n
        x = filt(self.rng.normal(size=(n, 2)), [600, 9500], "bandpass")
        x *= (t**3 * ramp(1 - t, 0.04))[:, None]
        self.mix(end - length, x, vol, 0, 0.45, True)

    def export(self):
        # High-passed stereo hall with 24 ms pre-delay.
        t = np.arange(0, 2.5, 1 / SR)
        hall = self.rng.normal(size=(len(t), 2))
        hall *= (np.exp(-t * 3.35) * ramp(t - 0.024, 0.035))[:, None]
        hall /= np.sqrt((hall**2).sum(axis=0))
        wet = signal.fftconvolve(self.send.mean(axis=1)[:, None], hall, axes=0)[: len(self.band)]
        wet = filt(wet, [230, 6900], "bandpass")
        mix = self.drums + (self.band + wet) * self.duck[:, None]
        mix = filt(mix, 29, "highpass")
        fade = round(0.95 * SR)
        mix[-fade:] *= np.linspace(1, 0, fade)[:, None] ** 1.6
        meter = pyln.Meter(SR)
        mix *= 10 ** ((-13.4 - meter.integrated_loudness(mix)) / 20)
        # Linked peak control with a short look-ahead, then soft saturation.
        peak = ndimage.maximum_filter1d(abs(mix).max(axis=1), round(0.08 * SR))
        gain = ndimage.uniform_filter1d(np.minimum(1, 0.93 / peak.clip(0.01)), round(0.07 * SR))
        mix = 0.91 * np.tanh(mix * gain[:, None] * 1.17)
        out = ROOT / "public/music"
        out.mkdir(exist_ok=True)
        dest = out / (self.song + ".mp3")
        sf.write(dest, mix, SR, compression_level=0.12)
        check, rate = sf.read(dest)
        assert len(check) == len(mix) and rate == SR
        print(self.song, round(meter.integrated_loudness(check), 2), "LUFS, peak", round(abs(check).max(), 3))
