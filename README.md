# Tiktok Videos

AI-coded vertical TikTok videos + offline Urdu/English voice stack.

## Videos

| File | Topic | Specs |
|---|---|---|
| `bitcoin-crash.mp4` | Bitcoin crash explainer (early Dec 2026: BTC ~$58.9K → ~$40.8K in 3 days, quantum-encryption advisory, ETF outflows, leverage flush) | 1080x1920, 30fps, 49.7s, AI neural voiceover + captions + synthesized music/SFX, generated 100% from code |

## Offline voice models (installed 2026-12-16)

Piper (VITS) voices, each ~60 MB ONNX, running **fully offline** on musl/Alpine with no Python:
via `espeak-ng` IPA phonemization + `onnxruntime-web` (WASM) inference.

| Voice | Language | Size | Sample |
|---|---|---|---|
| `urdu-fasih` (male) | Urdu (ur_PK) | 61.8 MB | `voice/samples/piper_ur_fasih.wav` |
| `urdu-aegis` (female) | Urdu (ur_PK) | 60.6 MB | `voice/samples/piper_ur_aegis.wav` |
| `english-ryan` (male) | English (en_US) | 60.3 MB | `voice/samples/piper_en_short.wav` |

Mixed Urdu/English code-switched text works in one pass: `voice/samples/piper_ur_fasih_mixed.wav`.
Cloud neural samples (for comparison, msedge-tts): `voice/samples/urdu_male.mp3`, `urdu_female.mp3`, `english_male.mp3`, `mixed_urdu_en.mp3`.

See [`voice/README.md`](voice/README.md) for setup and usage.

## Docs

- [`docs/topics-2026-12-16.md`](docs/topics-2026-12-16.md) — trending TikTok/news topics researched Dec 16, 2026
- [`docs/status-2026-12-16.md`](docs/status-2026-12-16.md) — storage report + work status log

## Storage snapshot (2026-12-16 11:45 UTC)

- Disk `/`: 19.7 GB total · 9.7 GB used · **9.9 GB free (49%)**
- `/tmp/opencode` workspace: 588 MB (node 194 MB, piper runtime 51 MB, voice + ORT 302 MB, repo clone 40 MB)
