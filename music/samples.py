"""Fetch only the CC0 one-shots used in these mixes, into an external cache."""

from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.parse import quote
import subprocess

CACHE = Path.home() / ".cache" / "ink-and-beat"
VCSL = "VCSL/c1ea7bcc3c7309650ab0da9d15c9cd1fbc4a4c7e"
VSCO = "VSCO-2-CE/440300901dfe9275fd84e0b7763af1f8443ae62e"
ZITHER = VCSL + "/Chordophones/Zithers/"
METAL = VCSL + "/Idiophones/Struck Idiophones/"
DRUM = VCSL + "/Membranophones/Struck Membranophones/"


def sources():
    for note in "C1 F#1 A1 C2 E2 G#2 C3 D3 E3 F#3 G#3 A#3 C4 D4 E4 F#4 G#4 A#4 C5 D#5 F#5".split():
        yield "piano" + note, ZITHER + f"Grand Piano, Kawai/Sustains/GPiano_sus_{note}_v2_rr1_Player"
    for note in "B1 C#2 D#2 F#2 G#2 B2 C#3 D#3 F#3 G#3 B3 C#4 D#4 F#4 G#4 B4".split():
        yield "tranh" + note, ZITHER + f"Dan Tranh/Normal/{note}_f_1"
    for note in "C3 E3 A3 C4 E4 A4 C5".split():
        yield "flute" + note, VSCO + f"/Woodwinds/Flute/susvib/LDFlute_susvib_{note}_v1_1"
    for note in "G2 B2 D3 F#3 A3 C4 E4 G4 B4".split():
        yield "strings" + note, VSCO + f"/Strings/Violin Section/susVib/VlnEns_susVib_{note}_v1"
    for note in "C1 E1 G1 B1 D2 F2 A2 C3 E3".split():
        yield "cello" + note, VSCO + f"/Strings/Cello Section/susvib/susvib_{note}_v1_1"
    yield "crash", METAL + "Suspended Cymbal 1/susCymb1_hit_stick_f1"
    yield "wood", METAL + "Woodblock/wood_click_mp"
    yield "brush", DRUM + "Snare Drum, Modern 1/Snare2_stick_v1_rr1_Mid"
    for rr in (1, 2):
        yield f"clap{rr}", METAL + f"Claps/Clap_rr{rr}"
        yield f"hat{rr}", METAL + f"Hi-Hat Cymbal/HiHat_HitC_v2_rr{rr}_Mid"
        yield f"open{rr}", METAL + f"Hi-Hat Cymbal/HiHat_HitO_rr{rr}_Mid"
        yield f"shaker{rr}", METAL + f"Shaker, Small/Mid_ShakerHighFaster_Down_rr{rr}"
        yield f"frame{rr}", DRUM + f"Frame Drum/HDrumL_Hit_v3_rr{rr}_Sum"
        yield f"snare{rr}", DRUM + f"Snare Drum, Modern 1/Snare2_HitSN_v7_rr{rr}_Mid"
        yield f"tom{rr}", DRUM + f"Tom 1/Stick/TomH_HitS_v3_rr{rr}_Mid"


def fetch(item):
    name, path = item
    dest = CACHE / (name + ".wav")
    if dest.exists():
        return
    url = "https://raw.githubusercontent.com/sgossner/" + quote(path) + ".wav"
    temp = dest.with_suffix(".tmp")
    subprocess.run(["curl", "-fsSL", "--retry", "3", url, "-o", temp], check=True)
    temp.replace(dest)


if __name__ == "__main__":
    CACHE.mkdir(parents=True, exist_ok=True)
    with ThreadPoolExecutor(6) as pool:
        list(pool.map(fetch, sources()))
