// Offline Piper TTS on musl/Alpine (no Python, no glibc needed):
//   espeak-ng CLI (from rhasspy/piper release) -> IPA phonemes -> phoneme IDs
//   -> VITS ONNX inference via onnxruntime-web (WASM) -> 22.05 kHz 16-bit WAV.
//
// Env overrides:
//   PIPER_DIR     dir containing piper release binaries + espeak-ng-data (default /tmp/opencode/tools/piper)
//   MODELS_DIR    dir containing downloaded .onnx + .onnx.json voices  (default /tmp/opencode/voice/models)
//   ORT_WASM_DIR  dir with onnxruntime-web dist/*.wasm                 (default <pkg>/node_modules/onnxruntime-web/dist)
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import * as ort from "onnxruntime-web";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PIPER_DIR = process.env.PIPER_DIR || "/tmp/opencode/tools/piper";
const MODELS_DIR = process.env.MODELS_DIR || "/tmp/opencode/voice/models";
const ORT_WASM_DIR =
  process.env.ORT_WASM_DIR ||
  [
    path.join(HERE, "node_modules/onnxruntime-web/dist"),
    path.join(HERE, "..", "node_modules/onnxruntime-web/dist"),
    "/tmp/opencode/voice/node_modules/onnxruntime-web/dist",
  ].find((p) => fs.existsSync(p));

export const MODELS = {
  "urdu-fasih": path.join(MODELS_DIR, "ur/ur_PK/fasih/medium/ur_PK-fasih-medium.onnx"),
  "urdu-aegis": path.join(MODELS_DIR, "ur/ur_PK/aegis_female/medium/ur_PK-aegis_female-medium.onnx"),
  "english-ryan": path.join(MODELS_DIR, "en/en_US/ryan/medium/en_US-ryan-medium.onnx"),
};

ort.env.wasm.numThreads = 1; // musl Node has no SharedArrayBuffer threads here
ort.env.wasm.wasmPaths = ORT_WASM_DIR + path.sep;
ort.env.logLevel = "error";

function espeakPhonemize(text, voice) {
  const res = spawnSync(
    path.join(PIPER_DIR, "espeak-ng"),
    ["--path=" + path.join(PIPER_DIR, "espeak-ng-data"), "-v", voice, "--ipa", "-q"],
    {
      input: text,
      encoding: "utf8",
      env: { ...process.env, LD_LIBRARY_PATH: PIPER_DIR + ":" + (process.env.LD_LIBRARY_PATH || "") },
      maxBuffer: 16 * 1024 * 1024,
    }
  );
  if (res.status !== 0) throw new Error("espeak-ng failed: " + (res.stderr || res.error));
  // Strip espeak language-switch markers like (en) / (ur) produced on code-switched text
  const clean = res.stdout.replace(/\((?:en|ur|hi|ar|fa|pa|sd)(?:-[a-z]+)?\)/g, "");
  return clean
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !/^[\s.,!?;:]*$/.test(l));
}

function tokenizePhonemes(line, idMap) {
  const cps = Array.from(line);
  const out = [];
  for (let i = 0; i < cps.length; i++) {
    const two = cps[i] + (cps[i + 1] ?? "");
    if (cps[i + 1] !== undefined && Object.prototype.hasOwnProperty.call(idMap, two)) {
      out.push(two);
      i++;
    } else if (Object.prototype.hasOwnProperty.call(idMap, cps[i])) {
      out.push(cps[i]);
    }
  }
  return out;
}

function phonemesToIds(phonemes, idMap) {
  const padId = idMap["_"]?.[0] ?? 0;
  const bos = idMap["^"]?.[0] ?? 1;
  const eos = idMap["$"]?.[0] ?? 2;
  const ids = [bos, padId];
  for (const ph of phonemes) {
    for (const id of idMap[ph]) ids.push(id);
    ids.push(padId);
  }
  ids.push(eos);
  return ids;
}

export function writeWav(file, samples, sampleRate) {
  const n = samples.length;
  const buf = Buffer.alloc(44 + n * 2);
  buf.write("RIFF", 0, "ascii");
  buf.writeUInt32LE(36 + n * 2, 4);
  buf.write("WAVEfmt ", 8, "ascii");
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write("data", 36, "ascii");
  buf.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) buf.writeInt16LE(samples[i], 44 + i * 2);
  fs.writeFileSync(file, buf);
}

export async function loadModel(modelArg) {
  const onnxPath = MODELS[modelArg] ?? modelArg;
  const cfg = JSON.parse(fs.readFileSync(onnxPath + ".json", "utf8"));
  const session = await ort.InferenceSession.create(onnxPath, {
    executionProviders: ["wasm"],
    graphOptimizationLevel: "disabled",
  });
  return {
    onnxPath,
    cfg,
    session,
    inputNames: session.inputNames,
    outputNames: session.outputNames,
    espeakVoice: cfg.espeak?.voice ?? "en-us",
    sampleRate: cfg.audio?.sample_rate ?? 22050,
    idMap: cfg.phoneme_id_map,
    inference: cfg.inference ?? { noise_scale: 0.667, length_scale: 1.0, noise_w: 0.8 },
  };
}

export async function synthesize(model, text, opts = {}) {
  const noiseScale = opts.noiseScale ?? model.inference.noise_scale ?? 0.667;
  const lengthScale = opts.lengthScale ?? model.inference.length_scale ?? 1.0;
  const noiseW = opts.noiseW ?? model.inference.noise_w ?? 0.8;
  const sentenceSilence = opts.sentenceSilence ?? 0.2;
  const speakerId = BigInt(opts.speakerId ?? 0);

  const sentences = espeakPhonemize(text, model.espeakVoice);
  const chunks = [];
  for (const line of sentences) {
    const phonemes = tokenizePhonemes(line, model.idMap);
    if (!phonemes.length) continue;
    const ids = phonemesToIds(phonemes, model.idMap);
    const feeds = {
      input: new ort.Tensor("int64", BigInt64Array.from(ids.map((v) => BigInt(v))), [1, ids.length]),
      input_lengths: new ort.Tensor("int64", BigInt64Array.from([BigInt(ids.length)]), [1]),
      scales: new ort.Tensor("float32", Float32Array.from([noiseScale, lengthScale, noiseW]), [3]),
    };
    if (model.inputNames.includes("sid")) {
      feeds.sid = new ort.Tensor("int64", BigInt64Array.from([speakerId]), [1]);
    }
    const out = await model.session.run(feeds);
    const outKey = model.outputNames.includes("output") ? "output" : model.outputNames[0];
    const audio = out[outKey].data;
    let maxAbs = 0.01;
    for (let i = 0; i < audio.length; i++) maxAbs = Math.max(maxAbs, Math.abs(audio[i]));
    const scale = 32767 / maxAbs;
    const pcm = new Int16Array(audio.length);
    for (let i = 0; i < audio.length; i++) {
      pcm[i] = Math.max(-32768, Math.min(32767, Math.round(audio[i] * scale)));
    }
    chunks.push(pcm);
  }
  const silence = new Int16Array(Math.round(sentenceSilence * model.sampleRate));
  let total = 0;
  for (const c of chunks) total += c.length + silence.length;
  const all = new Int16Array(total);
  let off = 0;
  for (const c of chunks) {
    all.set(c, off);
    off += c.length + silence.length;
  }
  return { samples: all, sampleRate: model.sampleRate, phonemeSentences: sentences };
}

export async function synthToWav(modelArg, text, outPath, opts = {}) {
  const model = await loadModel(modelArg);
  const { samples, sampleRate, phonemeSentences } = await synthesize(model, text, opts);
  writeWav(outPath, samples, sampleRate);
  return { samples: samples.length, sampleRate, duration: samples.length / sampleRate, phonemeSentences };
}
