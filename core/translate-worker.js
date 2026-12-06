// Воркер переводчика (core/translate.js): движок Bergamot (core/bergamot-translator.js, Firefox ESR 140, MPL-2.0)
// считает перевод в своём потоке — страница не замирает. Классический воркер: движок — обычный скрипт с
// loadBergamot(Module), как в translations-engine.worker.js Firefox. Файлы приходят со страницы готовыми
// (скачивает и хранит их model() — core/storage.js): движок — bergamot.wasm, пара языков — <из>-<в>.bin.gz
importScripts("../core/bergamot-translator.js"); // путь с core/ — его находит обход файлов программы (core/offline.js)

const ALIGN = { model: 256, lex: 64, vocab: 64, srcvocab: 64, trgvocab: 64 };
let engine = null, service = null;
// «ru-en» → { model, mem }; в памяти — не больше MAX_PAIRS (пара ~40 МБ, память движка не бесконечна: на
// одиннадцатой паре он падал) — давно не нужная выгружается
const pairs = new Map();
const MAX_PAIRS = 4;

// настройки модели — как у Firefox (translations-engine.worker.js)
const config = (modelName) => "\n" + Object.entries({
  "beam-size": "1", normalize: "1.0", "word-penalty": "0", "max-length-break": "128", "mini-batch-words": "1024",
  workspace: "128", "max-length-factor": "2.0", "skip-cost": "true", "cpu-threads": "0", quiet: "true",
  "quiet-translation": "true", "gemm-precision": modelName.endsWith("intgemm8.bin") ? "int8shiftAll" : "int8shiftAlphaAll",
  alignment: "soft",
}).map(([k, v]) => `            ${k}: ${v}\n`).join("") + "            ";

function start(wasm) {
  return new Promise((resolve, reject) => {
    const m = loadBergamot({
      INITIAL_MEMORY: 234291200,
      print: () => {},
      printErr: () => {},
      onAbort: (why) => reject(new Error(`движок перевода остановился: ${why}`)),
      onRuntimeInitialized: async () => { await Promise.resolve(); resolve(m); },
      wasmBinary: new Uint8Array(wasm),
    });
  });
}

// <из>-<в>.bin.gz: gzip(4 байта длины шапки, шапка JSON, файлы подряд) — tools/translate-models.mjs
async function load(key, gz) {
  const raw = new Uint8Array(await new Response(new Blob([gz]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer());
  const len = new DataView(raw.buffer).getUint32(0, true);
  const head = JSON.parse(new TextDecoder().decode(raw.subarray(4, 4 + len)));
  const mem = {};
  let at = 4 + len, modelName = "";
  for (const f of head.files) {
    const a = new engine.AlignedMemory(f.size, ALIGN[f.type] || 64);
    a.getByteArrayView().set(raw.subarray(at, at + f.size));
    at += f.size;
    mem[f.type] = a;
    if (f.type === "model") modelName = f.name;
  }
  const vocabs = new engine.AlignedMemoryList();
  if (mem.vocab) vocabs.push_back(mem.vocab);
  else { vocabs.push_back(mem.srcvocab); vocabs.push_back(mem.trgvocab); }
  while (pairs.size >= MAX_PAIRS) unload(pairs.keys().next().value);
  pairs.set(key, { model: new engine.TranslationModel(head.from, head.to, config(modelName), mem.model, mem.lex ?? null, vocabs, null), mem: [...Object.values(mem), vocabs] });
}

function unload(key) {
  const p = pairs.get(key);
  pairs.delete(key);
  for (const x of [p.model, ...p.mem]) try { x.delete(); } catch { /* уже отдана модели */ }
}

// нужная пара — в конец очереди (выгружаются те, что в начале)
function touch(key) { const p = pairs.get(key); pairs.delete(key); pairs.set(key, p); return p.model; }

function translate(keys, texts) {
  const msgs = new engine.VectorString(), opts = new engine.VectorResponseOptions();
  for (const t of texts) { msgs.push_back(t); opts.push_back({ qualityScores: false, alignment: false, html: false }); }
  const [a, b] = keys.map(touch);
  const r = b ? service.translateViaPivoting(a, b, msgs, opts) : service.translate(a, msgs, opts);
  const out = [];
  for (let i = 0; i < r.size(); i++) out.push(r.get(i).getTranslatedText());
  msgs.delete(); opts.delete(); r.delete();
  return out;
}

onmessage = async ({ data: { id, what, wasm, key, gz, keys, texts } }) => {
  try {
    let out = true;
    if (what === "start") { engine ??= await start(wasm); service ??= new engine.BlockingService({ cacheSize: 0 }); }
    else if (what === "load") { if (!pairs.has(key)) await load(key, gz); }
    else if (what === "has") out = pairs.has(key);
    else if (what === "translate") out = translate(keys, texts);
    postMessage({ id, out });
  } catch (e) {
    postMessage({ id, err: String(e?.message || e) });
  }
};
