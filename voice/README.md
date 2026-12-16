# Offline Urdu + English voice stack (Piper, ~60 MB per voice)

Runs on **Alpine 3.20 / musl, 2 CPU, 2 GB RAM, no Python, no GPU**.

## Why this setup

- Official Piper release binary is glibc; `piper` starts via `gcompat`, but `libonnxruntime.so`
  from the release fails under musl (`Ort::Exception: No error information`).
- So we keep only the glibc-independent pieces from the Piper release:
  `espeak-ng` + `espeak-ng-data` + shared libs (for IPA phonemization) and run the VITS ONNX
  model with **onnxruntime-web (WASM)** in Node.js (musl build).
- Result: identical pipeline to Piper (phonemize → phoneme IDs with BOS/EOS + interspersed PAD →
  VITS `input/input_lengths/scales/sid` → peak-normalized 22.05 kHz 16-bit mono WAV).

## Installed models

| Alias | Piper voice | Lang | ONNX size | MD5 | Sample rate |
|---|---|---|---|---|---|
| `urdu-fasih` | `ur_PK-fasih-medium` (male) | ur_PK | 64,832,023 B (61.8 MB) | `f32ec2c6ebcc6bd1752cab0b932859c7` | 22050 Hz |
| `urdu-aegis` | `ur_PK-aegis_female-medium` (female) | ur_PK | 63,515,589 B (60.6 MB) | `81f9f9772025785f548e1aa0de3361b7` | 22050 Hz |
| `english-ryan` | `en_US-ryan-medium` (male) | en_US | 63,221,984 B (60.3 MB) | `6431a4a167687c60044d9768a47befa3` | 22050 Hz |

Download base: `https://huggingface.co/rhasspy/piper-voices/resolve/main/<voice_path>.onnx`
(+ `.onnx.json` config next to it). Paths:
`ur/ur_PK/fasih/medium/ur_PK-fasih-medium`, `ur/ur_PK/aegis_female/medium/ur_PK-aegis_female-medium`,
`en/en_US/ryan/medium/en_US-ryan-medium`.

## Files

```
voice/
  lib/piper.mjs      engine: espeak-ng phonemizer + ORT WASM VITS inference + WAV writer
  piper-say.mjs      CLI
  package.json       dependency: onnxruntime-web
  samples/           generated test clips (Piper wav + Edge mp3 for comparison)
  node_modules/      NOT committed - run `npm install` in voice/ first
```

## Setup (from scratch)

```bash
export PATH=/tmp/opencode/tools/node/bin:$PATH   # musl Node v22.14.0
mkdir -p /tmp/opencode/tools/piper
cd /tmp/opencode/tools/piper
curl -sfL https://github.com/rhasspy/piper/releases/download/2023.11.14-2/piper_linux_x86_64.tar.gz \
  | tar -xz --strip-components=1
chmod +x espeak-ng piper piper_phonemize

# models -> /tmp/opencode/voice/models/<...>.onnx(+.json)   (see table above)

cd /tmp/opencode/voice && npm init -y && npm install onnxruntime-web@1.19.2
```

## Usage

```bash
cd /tmp/opencode/voice
node piper-say.mjs --voice urdu-fasih --out out.wav \
  --text "بٹ کوائن کی قیمت صرف تین دن میں تیس فیصد گر گئی۔" --length-scale 0.95
echo "Bitcoin just had its worst week ever." | node piper-say.mjs --voice english-ryan --out en.wav
```

Options: `--length-scale` (<1 faster, >1 slower; default 1.0), `--noise` (default 0.667),
`--noise-w` (default 0.8). Mixed Urdu/English text works directly (espeak switches voices;
language tags `(en)`/`(ur)` are stripped before mapping phonemes to IDs).

## Performance / status

- Load model: ~2 s. Synthesis: roughly 2–5 s for a 5 s sentence on 1 WASM thread (2-core box).
- Urdu phonemization example: `بٹ کوائن کی قیمت...` → `bˈʌʈ kaʋˈaɪn ki qimˈat ...`
- These are **pretrained** Piper voices, not fine-tuned here (no GPU / training data / Python in
  this environment). Quality is clear and natural for a 60 MB model; the cloud Edge neural voices
  (`msedge-tts`, samples `*.mp3`) remain available if maximum naturalness is needed for a video.
