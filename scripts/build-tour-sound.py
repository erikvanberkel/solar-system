"""Makes the sound of a guided tour, `voyager1` or `discovery`: sounds/<tour>-tour.mp3, and
sounds/<tour>-tour.json, which says what is spoken when (a test compares it with the captions).

    python -m venv env
    env/Scripts/python -m pip install kokoro-onnx soundfile
    env/Scripts/python scripts/build-tour-sound.py <folder> <tour>

The folder keeps the voice model and NASA's recordings; what is missing there is
downloaded (about 360 MB). The narrator is a blend of two voices of Kokoro-82M, a free
text-to-speech model that runs on this computer. The launch is NASA's recording
of a space shuttle and of an Atlas V; the swell under it is made here. Needs Node.js too,
for the captions (scripts/tour-lines.mjs). Run it again whenever a caption changes.
"""
import json
import subprocess
import sys
import urllib.request
from pathlib import Path

import numpy as np
import soundfile as sf
from kokoro_onnx import Kokoro

ROOT = Path(__file__).resolve().parent.parent
MODEL = 'https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/'
NASA = 'https://www.nasa.gov/wp-content/uploads/2015/01/'
SOURCES = {
    'kokoro.onnx': MODEL + 'kokoro-v1.0.onnx',
    'voices.bin': MODEL + 'voices-v1.0.bin',
    'shuttle.mp3': NASA + '590189main_ringtone_131_launchNats.mp3',
    'atlas.mp3': NASA + '590329main_ringtone_SDO_launchNats.mp3',
}
# A calm older man, as in a nature film: slow, warm and close by.
VOICES = {'bm_george': 0.5, 'bm_lewis': 0.5}  # how much of each
LANGUAGE = 'en-gb'
SPEED = 0.82
PITCH = 0.98
REST = 0.45  # the silence at a … in a line
AFTER_CAPTION = 0.3  # the voice starts this long after its caption shows
PAUSE = 0.15  # and is done at least this long before the next caption, or the shot's end

# Written one way and spoken another.
SPOKEN = {
    'Voyager 1': 'Voyager One', '’': "'", '1977': 'nineteen seventy-seven', '2012': 'twenty twelve',
    '1990': 'nineteen ninety', '1993': 'nineteen ninety-three',
    'about once in 175 years': 'about once in a hundred and seventy-five years',
    '13 to 24 km a second': 'thirteen to twenty-four kilometres a second',
}
# Names it would say wrong, as it writes their sound: what it makes of them, and how they are said.
SOUNDS = {'kˈanɐvəɹəl': 'kɐnˈavəɹəl', 'ˈiːəʊ': 'ˈaɪəʊ', 'lˈaɪvz ˌɒn': 'lˈɪvz ˌɒn'}

R = 44100
AFTER_LAUNCH = 7.6  # seconds the swell goes on once the engines are out of hearing
SOUND_TAKES = 0.4  # seconds from the rocket to the camera, for the 140 m or so between them


def fetch(folder):
    folder.mkdir(parents=True, exist_ok=True)
    for name, url in SOURCES.items():
        if (folder / name).exists():
            continue
        print('downloading', url)
        request = urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0'})
        with urllib.request.urlopen(request) as response:
            (folder / name).write_bytes(response.read())


def ramp(t, a, b):
    x = np.clip((t - a) / (b - a), 0, 1)
    return x * x * (3 - 2 * x)


def low_pass(x, hz):
    f = np.fft.rfftfreq(len(x), 1 / R)
    return np.fft.irfft(np.fft.rfft(x, axis=0) * (1 / (1 + (f / hz) ** 8))[:, None], len(x), axis=0)


def level(x):
    """How loud a voice is where it speaks."""
    return np.sqrt((x[np.abs(x) > 0.02] ** 2).mean())


def recording(path, seconds, start=0.3, fade=1.5):
    """A recording at a loudness of 1, run on under its own end if it is too short."""
    x, rate = sf.read(path, always_2d=True)
    assert rate == R, f'{path}: {rate} Hz'
    x = x[int(start * R):] / np.sqrt((x ** 2).mean())
    k, n, y = int(fade * R), int(seconds * R), x
    w = np.linspace(0, 1, k)[:, None]
    while len(y) < n:
        y = np.concatenate([y[:-k], y[-k:] * np.sqrt(1 - w) + x[:k] * np.sqrt(w), x[k:]])
    return y[:n]


def launch(folder, t, cues, seconds):
    """The engines: a roar on the ground, that thins to a rumble as the air does, and is gone in space. `cues`: when, in the tour's seconds (see scripts/tour-lines.mjs)."""
    n = len(t)
    heard, climb, boosters_gone, space = cues['lit'] + SOUND_TAKES, cues['climb'], cues['boostersGone'], cues['space']
    lit = cues.get('engines', heard)  # a shuttle's own engines start some seconds before its boosters
    roar = np.zeros((n, 2))
    first = int(lit * R)
    roar[first:] = recording(folder / 'shuttle.mp3', seconds)[:n - first]
    deep = recording(folder / 'atlas.mp3', seconds)[:n]
    strike = ramp(t, heard, heard + 0.12) * (0.55 + 0.45 * ramp(t, heard, heard + 1.6))
    if lit < heard:
        strike = np.maximum(strike, 0.3 * ramp(t, lit + 0.3, lit + 2.5))
    on_ground = strike * (1 - ramp(t, climb - 0.6, climb + 0.5))
    high_up = ramp(t, climb - 0.6, climb + 0.4) * (1 - ramp(t, boosters_gone - 0.5, boosters_gone + 3.4))
    rumble = ramp(t, heard, heard + 2.04) * (1 - ramp(t, boosters_gone, space - 0.4))
    return 0.16 * roar * on_ground[:, None] + 0.13 * low_pass(roar, 260) * high_up[:, None] + 0.10 * low_pass(deep, 110) * rumble[:, None]


def fall(folder, t, cues):
    """Coming home: a deep rumble as the air glows, that thins to the wind round a glider."""
    air, glide, landed = cues['air'], cues['glide'], cues['landed']
    deep = low_pass(recording(folder / 'atlas.mp3', len(t) / R), 130)
    noise = np.random.default_rng(1990).standard_normal((len(t), 2))
    wind = low_pass(noise, 700) - low_pass(noise, 160)
    wind /= np.sqrt((wind ** 2).mean())
    gusts = 1 + 0.25 * np.sin(2 * np.pi * 0.23 * t) + 0.15 * np.sin(2 * np.pi * 0.61 * t + 1)
    burning = ramp(t, air, air + 3) * (1 - 0.75 * ramp(t, glide - 0.6, glide + 0.8)) * (1 - ramp(t, landed - 1.5, landed - 0.1))
    gliding = ramp(t, glide - 0.4, glide + 0.8) * (1 - ramp(t, landed - 1.5, landed - 0.1))
    return 0.11 * deep * burning[:, None] + 0.013 * wind * (gusts * gliding)[:, None]


# The swell's notes: Hz, when each comes in (from, to) and goes (from, to), loudness, brightness; for a launch of LAUNCH_SECONDS.
# Open fifths on D, that become a major chord as the sky goes black.
LAUNCH_SECONDS = 24.6
NOTES = [
    (36.71, 0, 3, 14, 20, 1, 0.6), (55, 0, 3.5, 14, 20, 0.7, 0.6), (73.42, 0.5, 5, 15, 21, 0.7, 0.7),
    (110, 2, 6, 16, 22, 0.5, 0.8), (146.83, 3, 7.5, 17, 23, 0.42, 0.8), (220, 5, 9, 18, 23.5, 0.28, 0.7),
    (293.66, 8, 11.5, 18.5, 24, 0.22, 0.6), (369.99, 10.5, 14, 19, 24.3, 0.2, 0.5), (440, 12, 16, 20, 24.4, 0.13, 0.4),
]


def swell(t, rng):
    n = len(t)
    slow = n / R / LAUNCH_SECONDS  # the longer the launch, the slower
    dry = np.zeros((n, 2))
    for hz, in0, in1, out0, out1, loud, bright in NOTES:
        note = np.zeros((n, 2))
        for side in (0, 1):
            for detune in (-0.0025, 0, 0.0028):  # three players, not quite in tune
                start = rng.uniform(0, 2 * np.pi)
                waver = 0.0012 * np.sin(2 * np.pi * (0.13 + 0.05 * side) * t + start)
                phase = 2 * np.pi * np.cumsum(hz * (1 + detune + waver)) / R + start
                for h in range(1, 9):
                    note[:, side] += np.sin(h * phase) / h ** (2.4 - bright) / 3
        dry += note * (loud * ramp(t, slow * in0, slow * in1) * (1 - ramp(t, slow * out0, slow * out1)))[:, None]
    # A large hall round it.
    m = int(3.2 * R)
    echo = rng.standard_normal((m, 2)) * np.exp(-2.1 * np.arange(m) / R)[:, None]
    echo /= np.sqrt((echo ** 2).sum(0))
    size = 1 << (n + m).bit_length()
    hall = np.fft.irfft(np.fft.rfft(dry, size, axis=0) * np.fft.rfft(echo, size, axis=0), size, axis=0)[:n]
    wet = 0.6 * dry + 0.5 * hall
    return wet * 0.085 / np.sqrt((wet[4 * R:14 * R] ** 2).mean())


def warm(x):
    """A voice close to the microphone, in a small quiet room."""
    n = 2 * len(x) + R
    f = np.fft.rfftfreq(n, 1 / R)
    m = R // 2
    room = np.random.default_rng(3).standard_normal(m) * np.exp(-9 * np.arange(m) / R)
    room *= 0.05 / np.sqrt((room ** 2).sum())
    room[0] += 1
    return np.fft.irfft(np.fft.rfft(x, n) * np.fft.rfft(room, n) * (1 + 0.45 / (1 + (f / 230) ** 4)), n)[:len(x)]


def say(kokoro, style, text):
    """One phrase, at rate R, without the silence round it."""
    sound = kokoro.tokenizer.phonemize(text, LANGUAGE)
    for wrong, right in SOUNDS.items():
        sound = sound.replace(wrong, right)
    if '--sounds' in sys.argv:
        print(sound)
    x, rate = kokoro.create(sound, voice=style, speed=SPEED / PITCH, is_phonemes=True)
    loud = np.flatnonzero(np.abs(x) > 1e-3)
    x = x[loud[0]:loud[-1] + 1]
    step = PITCH * rate / R
    return np.interp(np.arange(int(len(x) / step)) * step, np.arange(len(x)), x)


def narrate(folder, script):
    """The spoken lines laid in time, and when each starts and ends."""
    kokoro = Kokoro(str(folder / 'kokoro.onnx'), str(folder / 'voices.bin'))
    style = sum(kokoro.get_voice_style(name) * share for name, share in VOICES.items())
    speech = np.zeros(int(script['seconds'] * R))
    spoken, late = [], []
    for line in script['lines']:
        text = line['text']
        for written, said in SPOKEN.items():
            text = text.replace(written, said)
        x = np.zeros(0)
        for phrase in text.split('…'):
            x = np.concatenate([x, np.zeros(int(REST * R) if len(x) else 0), say(kokoro, style, phrase.strip())])
        x *= 0.11 / level(x)
        start = line['at'] + AFTER_CAPTION
        end = start + len(x) / R
        if end > line['until'] - PAUSE:
            late.append(f'{end - line["until"] + PAUSE:.2f} s too long: {line["text"]}')
        first = int(start * R)
        speech[first:first + len(x)] += x[:len(speech) - first]
        spoken.append({'text': line['text'], 'at': round(line['at'], 2), 'from': round(start, 2), 'to': round(end, 2)})
    if late:
        sys.exit('\n'.join(late))
    return speech, spoken


def talking(speech):
    """Where a line is spoken, 0 to 1, with a soft edge."""
    width = int(0.5 * R)
    heard = np.concatenate([[0], np.cumsum(np.pad((np.abs(speech) > 0.01).astype(float), (width // 2, width - width // 2)))])
    return np.clip(1.6 * (heard[width:] - heard[:-width])[:len(speech)] / width, 0, 1)[:, None]


def main():
    folder, tour = Path(sys.argv[1]), sys.argv[2]
    fetch(folder)
    script = json.loads(subprocess.run(['node', str(ROOT / 'scripts/tour-lines.mjs'), tour], capture_output=True, check=True, encoding='utf-8').stdout)
    speech, spoken = narrate(folder, script)
    speech = warm(speech)
    speech *= 0.11 / level(speech)

    cues = script['cues']
    seconds = cues['space'] + AFTER_LAUNCH
    n = int(seconds * R)
    t = np.arange(n) / R
    engines = launch(folder, t, cues, seconds)
    talk = talking(speech)
    # While a line is spoken the engines step back, most of all where speech lies; their depth stays.
    deep = low_pass(engines, 220)
    bed = engines * (1 - talk[:n]) + (0.5 * deep + 0.16 * (engines - deep)) * talk[:n]
    bed += swell(t, np.random.default_rng(1977)) * (1 - 0.5 * talk[:n])
    bed *= (1 - ramp(t, seconds - 0.5, seconds))[:, None]

    mix = np.repeat(1.45 * speech[:, None], 2, axis=1)
    mix[:n] += bed
    if 'air' in cues:
        first, last = int(cues['air'] * R), int(cues['landed'] * R)
        mix[first:last] += fall(folder, np.arange(first, last) / R, cues) * (1 - 0.45 * talk[first:last])
    mix = np.tanh(1.05 * mix) / 1.02  # rounds off the highest peaks
    out = ROOT / 'sounds'
    out.mkdir(exist_ok=True)
    with sf.SoundFile(out / f'{tour}-tour.mp3', 'w', R, 2, format='MP3', subtype='MPEG_LAYER_III', compression_level=0.6, bitrate_mode='VARIABLE') as f:
        f.write(mix)
    (out / f'{tour}-tour.json').write_text(json.dumps({'seconds': script['seconds'], 'lines': spoken}, ensure_ascii=False, indent=1) + '\n', encoding='utf-8', newline='\n')
    print(f'{len(spoken)} lines, {sum(s["to"] - s["from"] for s in spoken):.0f} s spoken, peak {np.abs(mix).max():.2f}, {(out / f"{tour}-tour.mp3").stat().st_size / 1e6:.1f} MB')


if __name__ == '__main__':
    main()
