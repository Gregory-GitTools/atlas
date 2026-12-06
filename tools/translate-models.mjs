// Модели переводчика (core/translate.js): node tools/translate-models.mjs <папка> [языки через запятую]
// Собирает в папку то, что Atlas скачивает для перевода без сети, — содержимое сайта моделей (GitHub Pages,
// TRANSLATE_HOST в core/translate.js): движок Bergamot (bergamot.wasm, Firefox ESR 140) и пары языков через
// английский (ru-en, en-ru, en-et, et-en…). Источник — коллекции Remote Settings Mozilla, те же, что у Firefox;
// модели — MPL-2.0. Пара — один файл <из>-<в>.bin.gz: 4 байта длины шапки, шапка JSON (файлы: model, lex,
// vocab), сами файлы подряд, всё сжато gzip (−30 %). Рядом index.json — список пар с размерами.
// Без списка языков — языки разговорников travel-earth (черногорский — боснийскими моделями, core/translate.js;
// китайского у Mozilla нет); так сайт меньше 1 ГБ — мягкого предела GitHub Pages. Уже собранные пары не качаются заново.
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";

const OUT = path.resolve(process.argv[2] || "");
if (!process.argv[2]) { console.error("Укажите папку: node tools/translate-models.mjs ../atlas-translate"); process.exit(2); }
const LANGS = (process.argv[3] || "ar,bs,el,es,et,fr,hr,hu,it,ja,pt,vi").split(",").map((s) => s.trim()).filter(Boolean);
const SETTINGS = "https://firefox.settings.services.mozilla.com/v1/buckets/main/collections";
const CDN = "https://firefox-settings-attachments.cdn.mozilla.net/";
// движок и модели — как у Firefox ESR 140 (BERGAMOT_MAJOR_VERSION 2, модели 1.x–2.x): с его движком из
// core/bergamot-translator.js (v0.5.0) работают именно они
const ENGINE = "2.0";
const MODEL_MAJOR = /^[12]\.\d+$/;

const get = async (url) => { const r = await fetch(url); if (!r.ok) throw new Error(`${url}: ${r.status}`); return r; };
fs.mkdirSync(OUT, { recursive: true });
const records = (await (await get(`${SETTINGS}/translations-models/records`)).json()).data;
const wasm = (await (await get(`${SETTINGS}/translations-wasm/records`)).json()).data.find((r) => r.name === "bergamot-translator" && r.version === ENGINE);

const indexFile = path.join(OUT, "index.json");
const index = fs.existsSync(indexFile) ? JSON.parse(fs.readFileSync(indexFile, "utf8")) : { pairs: {} };
const engineFile = path.join(OUT, "bergamot.wasm");
if (!fs.existsSync(engineFile) || fs.statSync(engineFile).size !== wasm.attachment.size) {
  fs.writeFileSync(engineFile, Buffer.from(await (await get(CDN + wasm.attachment.location)).arrayBuffer()));
}
index.engine = { file: "bergamot.wasm", size: wasm.attachment.size, version: ENGINE };

// старшая выпущенная версия пары (без «a1» — пробных)
function pick(from, to) {
  const rs = records.filter((r) => r.fromLang === from && r.toLang === to && MODEL_MAJOR.test(r.version));
  const v = [...new Set(rs.map((r) => r.version))].sort((a, b) => parseFloat(b) - parseFloat(a))[0];
  return v ? { v, files: rs.filter((r) => r.version === v) } : null;
}
const pairs = [...new Set(["ru-en", "en-ru", ...LANGS.flatMap((l) => [`${l}-en`, `en-${l}`])])];
for (const key of pairs) {
  const [from, to] = key.split("-");
  const p = pick(from, to);
  if (!p) { console.log(`${key}: нет у Mozilla`); continue; }
  const file = `${key}.bin.gz`;
  if (index.pairs[key]?.version === p.v && fs.existsSync(path.join(OUT, file))) { console.log(`${key}: уже есть`); continue; }
  const parts = [];
  for (const r of p.files) parts.push({ type: r.fileType, name: r.name, buf: Buffer.from(await (await get(CDN + r.attachment.location)).arrayBuffer()) });
  const head = Buffer.from(JSON.stringify({ from, to, version: p.v, files: parts.map(({ type, name, buf }) => ({ type, name, size: buf.length })) }));
  const len = Buffer.alloc(4);
  len.writeUInt32LE(head.length);
  const raw = Buffer.concat([len, head, ...parts.map((x) => x.buf)]);
  const gz = zlib.gzipSync(raw, { level: 9 });
  fs.writeFileSync(path.join(OUT, file), gz);
  index.pairs[key] = { file, size: gz.length, bytes: raw.length, version: p.v };
  console.log(`${key}: ${p.v}, ${Math.round(gz.length / 1e6)} МБ`);
}
index.made = new Date().toISOString().slice(0, 10);
fs.writeFileSync(indexFile, JSON.stringify(index, null, 1));
fs.writeFileSync(path.join(OUT, "README.md"), `# Модели переводчика Atlas

Перевод без сети в [Atlas](https://gregory-gittools.github.io/atlas/): движок [Bergamot](https://github.com/mozilla/translations)
и модели перевода Mozilla (те же, что у переводчика Firefox), лицензия MPL-2.0. Пара языков — один файл
\`<из>-<в>.bin.gz\`, список — \`index.json\`. Собирается \`node tools/translate-models.mjs\` из репозитория Atlas.
`);
