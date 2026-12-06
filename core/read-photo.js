// Текст со снимка (ROADMAP «Перевод» → «Камера»: вывески и меню): Tesseract.js (Apache-2.0) в своём воркере.
// Программа (воркер и движок WebAssembly, ~3 МБ) — с jsDelivr с номером версии, служебный работник хранит её
// как библиотеку; словарь языка (1–3 МБ, tessdata best_int) — тоже с jsDelivr, Tesseract кладёт его в IndexedDB:
// второй раз — без сети. readPhoto(файл, язык, onProgress) → { url, w, h, lines: [{ text, box: [x0, y0, x1, y1] }] }
const LIB = "https://cdn.jsdelivr.net/npm/tesseract.js@7.0.0/dist/";
const CORE = "https://cdn.jsdelivr.net/npm/tesseract.js-core@7.0.0";
const DATA = (code) => `https://cdn.jsdelivr.net/npm/@tesseract.js-data/${code}@1.0.0/4.0.0_best_int`;
// языки разговорников → словари Tesseract; черногорский — боснийским, как у переводчика
const CODES = { ar: "ara", bs: "bos", cnr: "bos", el: "ell", es: "spa", et: "est", fr: "fra", hr: "hrv", hu: "hun", it: "ita", ja: "jpn", pt: "por", vi: "vie", en: "eng", ru: "rus" };
const code = (lang) => CODES[String(lang).toLowerCase().split("-")[0]] || null;
export const canRead = (lang) => !!code(lang);

let lib = null;
let worker = null, workerLang = null;

async function workerFor(c, onProgress) {
  if (worker && workerLang === c) return worker;
  if (worker) { worker.terminate(); worker = null; }
  lib ??= import(`${LIB}tesseract.esm.min.js`);
  const T = (await lib).default;
  worker = await T.createWorker(c, 1, {
    workerPath: `${LIB}worker.min.js`, corePath: CORE, langPath: DATA(c),
    logger: (m) => { if (m.status === "loading language traineddata" && m.progress < 1) onProgress?.(m.progress, "словарь языка"); },
  });
  workerLang = c;
  return worker;
}

// большие снимки телефона уменьшаются до 2000 точек по длинной стороне: распознаётся быстрее, буквы те же
async function shrink(file) {
  const bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
  const k = Math.min(1, 2000 / Math.max(bmp.width, bmp.height));
  const c = document.createElement("canvas");
  c.width = Math.round(bmp.width * k);
  c.height = Math.round(bmp.height * k);
  c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close();
  return c;
}

// строки — по одной (меню: строка — блюдо); строка без точки в конце, а следующая — со строчной буквы — одна фраза
function join(lines) {
  const out = [];
  for (const l of lines) {
    const prev = out[out.length - 1];
    if (prev && !/[.!?:;…]$/.test(prev.text) && /^\p{Ll}/u.test(l.text) && l.box[1] - prev.box[3] < (prev.box[3] - prev.box[1])) {
      prev.text += " " + l.text;
      prev.box = [Math.min(prev.box[0], l.box[0]), prev.box[1], Math.max(prev.box[2], l.box[2]), l.box[3]];
    } else out.push({ ...l });
  }
  return out;
}

export async function readPhoto(file, lang, onProgress) {
  const c = code(lang);
  if (!c) throw new Error("этот язык со снимка не читается");
  const canvas = await shrink(file);
  const w = await workerFor(c, onProgress);
  onProgress?.(1, "");
  const { data } = await w.recognize(canvas, {}, { blocks: true });
  const lines = [];
  for (const b of data.blocks || []) for (const p of b.paragraphs) {
    const got = p.lines
      .map((l) => ({ text: l.text.replace(/\s+/g, " ").trim(), conf: l.confidence, box: [l.bbox.x0, l.bbox.y0, l.bbox.x1, l.bbox.y1] }))
      // мусор — узоры, тени: мало букв или распознано неуверенно
      .filter((l) => l.conf >= 45 && (l.text.match(/\p{L}/gu) || []).length >= 2)
      .map(({ text, box }) => ({ text, box }));
    lines.push(...join(got));
  }
  return { url: canvas.toDataURL("image/jpeg", 0.85), w: canvas.width, h: canvas.height, lines };
}
