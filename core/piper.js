// Свой голос — Piper в браузере (ROADMAP «Голос»): хороший голос на любом устройстве и без сети, после одной
// загрузки. Голос — модель ONNX (rhasspy/piper-voices на Hugging Face, ~63 МБ), считает её onnxruntime-web
// (WebAssembly, 11 МБ); буквы в звуки переводит espeak-ng (piper-wasm, словари всех языков — 18 МБ). Всё
// большое — через model() (core/storage.js): видно и удаляется в настройках. Голоса Piper 1.5 (Денис, Дмитрий)
// считают звуки по своему словарю со слитными гласными («aɪ») — поэтому номера звуков считаются здесь, по
// словарю голоса (как piper1-gpl, phoneme_ids.py), а не внутри piper-wasm
import { model, cacheGet, cacheSet } from "./storage.js";

const HF = "https://huggingface.co/rhasspy/piper-voices/resolve/main/";
const ORT = "https://cdn.jsdelivr.net/npm/onnxruntime-web@1.22.0/dist/";
const PHON = "https://cdn.jsdelivr.net/npm/@diffusionstudio/piper-wasm@1.0.0/build/piper_phonemize";
// та же программа piper-wasm, собранная модулем ES (у самой piper-wasm — только для <script>)
const PHON_JS = "https://cdn.jsdelivr.net/npm/@mintplex-labs/piper-tts-web@1.0.5/dist/piper-o91UDS6e.js";

// русские голоса: лицензия — из карточки модели (MODEL_CARD); канал Грегори не монетизируется — некоммерческие можно
export const VOICES = [
  { id: "ru_RU-irina-medium", name: "Ирина", male: false, license: "набор RHVoice, лицензия не указана" },
  { id: "ru_RU-denis-medium", name: "Денис", male: true, license: "CC0" },
  { id: "ru_RU-dmitri-medium", name: "Дмитрий", male: true, license: "CC0" },
  { id: "ru_RU-ruslan-medium", name: "Руслан", male: true, license: "CC BY-NC-SA 4.0 — только некоммерческое" },
];
// голоса языков стран — для фраз разговорников (ROADMAP «Голос»): по одному на язык, medium, лицензии свободные.
// Нет у Piper: хорватского, боснийского, черногорского (sr_RS у него — лужицкие дикторы), японского (свой разбор
// текста, не espeak), арабского (без огласовок espeak читает неверно) — их читает голос браузера
export const COUNTRY = {
  el: { id: "el_GR-rapunzelina-medium", license: "CC0" },
  es: { id: "es_ES-davefx-medium", license: "CC0" },
  et: { id: "et_EE-news-medium", speaker: "Mari", license: "CC BY" },
  fr: { id: "fr_FR-siwis-medium", license: "CC BY 4.0" },
  hu: { id: "hu_HU-anna-medium", license: "CC0" },
  it: { id: "it_IT-paola-medium", license: "CC0" },
  pt: { id: "pt_PT-tugão-medium", license: "CC0" },
  vi: { id: "vi_VN-vais1000-medium", license: "CC BY 4.0" },
};
const langName = (c) => { try { return new Intl.DisplayNames(["ru"], { type: "language" }).of(c); } catch { return c; } };
// голос Piper для языка фразы (et-EE → эстонский) или null
export function countryVoice(lang) {
  const c = String(lang || "").toLowerCase().split(/[-_]/)[0];
  return COUNTRY[c] ? { ...COUNTRY[c], name: langName(c) } : null;
}
const countryOf = (id) => Object.keys(COUNTRY).find((c) => COUNTRY[c].id === id);
const nameOf = (id) => VOICES.find((v) => v.id === id)?.name || (countryOf(id) ? langName(countryOf(id)) : id);
const speakerOf = (id, config) => config.speaker_id_map?.[COUNTRY[countryOf(id)]?.speaker] ?? 0;
export const VOICE_MB = 63, ENGINE_MB = 30; // голос и общая часть (движок и произношение) — для подписи до загрузки
const pathOf = (id) => { const [lang, name, q] = id.split("-"); return `${HF}${lang.split("_")[0]}/${lang}/${name}/${q}/${id}.onnx`; };

let ort = null, ortLoading = null, phon = null;
const voices = new Map(); // id → { session, config }

// движок и произношение — один раз на страницу; onProgress(доля 0…1, что качается)
function engine(onProgress) {
  ortLoading ??= (async () => {
    const [mod, ortWasm, phWasm, phData, phJs] = await Promise.all([
      import(`${ORT}ort.wasm.bundle.min.mjs`),
      model("piper-ort", { url: `${ORT}ort-wasm-simd-threaded.wasm`, title: "Свой голос — движок" }, (f) => onProgress?.(f, "движок")),
      model("piper-phonemize", { url: `${PHON}.wasm`, title: "Свой голос — произношение, программа" }),
      model("piper-espeak", { url: `${PHON}.data`, title: "Свой голос — произношение, словари" }, (f) => onProgress?.(f, "словари произношения")),
      import(PHON_JS),
    ]);
    ort = mod.default || mod;
    ort.env.wasm.wasmBinary = await ortWasm.arrayBuffer();
    // несколько потоков — только на странице с изоляцией (GitHub Pages её не даёт)
    ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 1) : 1;
    phon = { create: phJs.createPiperPhonemize, wasm: await phWasm.arrayBuffer(), data: await phData.arrayBuffer() };
  })().catch((e) => { ortLoading = null; throw e; });
  return ortLoading;
}

// настройки голоса (5 КБ) — первыми: нет такого голоса — ошибка сразу, без загрузки движка
async function configOf(id) {
  let config = await cacheGet(`piper/${id}`).catch(() => null);
  if (!config) {
    const r = await fetch(`${pathOf(id)}.json`);
    if (!r.ok) throw new Error(`настройки голоса не скачались (${r.status})`);
    config = await r.json();
    await cacheSet(`piper/${id}`, config).catch(() => {});
  }
  return config;
}

// всё для голоса — на устройство: настройки, движок, произношение, сам голос; вернуть файл голоса
async function fetchAll(id, onProgress) {
  const config = await configOf(id);
  await engine(onProgress);
  const name = nameOf(id);
  const blob = await model(`piper-${id}`, { url: pathOf(id), title: `Свой голос — ${name}` }, (f) => onProgress?.(f, `голос «${name}»`));
  return { config, blob };
}

// скачать заранее, без чтения (пакет «поездка», core/offline.js)
export const download = (id, onProgress) => fetchAll(id, onProgress).then(() => true);

async function voice(id, onProgress) {
  if (voices.has(id)) return voices.get(id);
  const { config, blob } = await fetchAll(id, onProgress);
  const session = await ort.InferenceSession.create(new Uint8Array(await blob.arrayBuffer()), { executionProviders: ["wasm"] });
  const v = { session, config };
  voices.set(id, v);
  return v;
}

// текст → звуки espeak-ng (по предложениям — как piper1-gpl: одно предложение — один проход модели)
function phonemes(text, lang) {
  return new Promise((resolve, reject) => {
    let out = null;
    phon.create({
      wasmBinary: phon.wasm,
      getPreloadedPackage: () => phon.data.slice(0),
      print: (line) => { try { out = JSON.parse(line); } catch { /* не строка ответа */ } },
      printErr: () => {},
      locateFile: (f) => f,
    }).then((m) => {
      m.callMain(["-l", lang, "--input", JSON.stringify([{ text }]), "--espeak_data", "/espeak-ng-data"]);
      out ? resolve(out) : reject(new Error("произношение не посчиталось"));
    }, reject);
  });
}

// звуки → номера по словарю голоса: ^ _ звук _ звук _ … $; слитные гласные голоса — одним звуком
function ids(list, config) {
  const map = config.phoneme_id_map, clusters = (config.vowel_clusters || []).map((c) => c.join(""));
  let ph = list.join("").normalize("NFD");
  const out = [...map["^"], ...map["_"]];
  for (let i = 0; i < ph.length;) {
    const c = clusters.find((k) => ph.startsWith(k, i));
    const p = c || ph[i];
    i += p.length;
    if (!map[p]) continue;
    out.push(...map[p], ...map["_"]);
  }
  out.push(...map["$"]);
  return out;
}

// предложение → звук (Float32Array) и частота; громкость выровнена, как у piper1-gpl
export async function synth(text, id, onProgress) {
  const { session, config } = await voice(id, onProgress);
  const r = await phonemes(text, config.espeak?.voice || "ru");
  const list = Array.isArray(r.phonemes) ? r.phonemes.flat() : [];
  const seq = list.length ? ids(list, config) : r.phoneme_ids;
  const inf = config.inference || {};
  const feeds = {
    input: new ort.Tensor("int64", BigInt64Array.from(seq.map(BigInt)), [1, seq.length]),
    input_lengths: new ort.Tensor("int64", BigInt64Array.from([BigInt(seq.length)]), [1]),
    scales: new ort.Tensor("float32", Float32Array.from([inf.noise_scale ?? 0.667, inf.length_scale ?? 1, inf.noise_w ?? 0.8]), [3]),
  };
  if (session.inputNames.includes("sid")) feeds.sid = new ort.Tensor("int64", BigInt64Array.from([BigInt(speakerOf(id, config))]), [1]);
  const res = await session.run(feeds);
  const pcm = Float32Array.from(res[session.outputNames[0]].data);
  let max = 0;
  for (const x of pcm) max = Math.max(max, Math.abs(x));
  if (max > 1e-8) for (let i = 0; i < pcm.length; i++) pcm[i] /= max;
  return { pcm, rate: config.audio?.sample_rate || 22050 };
}

// звук → WAV (16 бит, моно) для <audio>
export function wav({ pcm, rate }) {
  const v = new DataView(new ArrayBuffer(44 + pcm.length * 2));
  const str = (o, s) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  str(0, "RIFF"); v.setUint32(4, 36 + pcm.length * 2, true); str(8, "WAVE"); str(12, "fmt ");
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, rate, true);
  v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); str(36, "data"); v.setUint32(40, pcm.length * 2, true);
  for (let i = 0; i < pcm.length; i++) v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, pcm[i])) * 32767, true);
  return new Blob([v.buffer], { type: "audio/wav" });
}
