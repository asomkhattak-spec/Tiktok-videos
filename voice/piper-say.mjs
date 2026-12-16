#!/usr/bin/env node
// CLI: offline Urdu/English TTS using Piper voices on musl/Alpine.
// Usage:
//   node piper-say.mjs --voice urdu-fasih --out out.wav --text "اردو متن"
//   echo "English text" | node piper-say.mjs --voice english-ryan --out out.wav
//   options: --length-scale 0.95 (speaking speed: lower = faster), --noise 0.667, --noise-w 0.8
import fs from "node:fs";
import { synthToWav } from "./lib/piper.mjs";

const args = process.argv.slice(2);
const opt = {};
for (let i = 0; i < args.length; i++) {
  if (args[i].startsWith("--")) {
    const k = args[i].slice(2);
    const v = args[i + 1];
    if (v !== undefined && !v.startsWith("--")) { opt[k] = v; i++; } else opt[k] = true;
  }
}
if (opt.help || !opt.voice || !opt.out) {
  console.error("usage: piper-say.mjs --voice <urdu-fasih|urdu-aegis|english-ryan|/path/model.onnx> --out out.wav [--text TEXT] [--length-scale 1.0] [--noise 0.667] [--noise-w 0.8]");
  process.exit(opt.help ? 0 : 2);
}
const text = opt.text ?? fs.readFileSync(0, "utf8");
if (!text.trim()) { console.error("empty text"); process.exit(2); }
const t0 = Date.now();
const r = await synthToWav(opt.voice, text, opt.out, {
  lengthScale: opt["length-scale"] !== undefined ? Number(opt["length-scale"]) : undefined,
  noiseScale: opt.noise !== undefined ? Number(opt.noise) : undefined,
  noiseW: opt["noise-w"] !== undefined ? Number(opt["noise-w"]) : undefined,
});
console.log(`${opt.out}: ${r.duration.toFixed(2)}s @ ${r.sampleRate}Hz, ${r.phonemeSentences.length} sentence(s), ${((Date.now() - t0) / 1000).toFixed(1)}s wall`);
