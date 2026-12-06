// Переводчик без сети (ROADMAP «Переводчик»): движок Bergamot и модели Mozilla — те же, что переводят в Firefox.
// Работает на устройстве: на компьютере, на телефоне и в приложении Android, в любом браузере, знает эстонский
// (встроенный переводчик Chrome — нет, и на телефоне его нет). Пары — через английский: ru → en → et.
// Файлы — с сайта моделей (TRANSLATE_HOST, собирает tools/translate-models.mjs; сайт Mozilla отдаёт их только
// Firefox), хранятся через model() (core/storage.js) — видны и удаляются в настройках. Пара — около 25 МБ.
// Сайта моделей нет — translatorReady() даёт null, кнопки перевода не показываются
import { model, models } from "./storage.js";
import * as settings from "./settings.js";

const TRANSLATE_HOST = "https://gregory-gittools.github.io/atlas-translate/";
const host = () => settings.get("translate.host") || TRANSLATE_HOST;
const PIVOT = "en";
// черногорский (cnr-ME в разговорнике) — боснийскими моделями: у Mozilla его нет, а боснийский — тот же язык и латиница
const ALIAS = { cnr: "bs" };
const code = (lang) => { const c = String(lang || "").toLowerCase().split(/[-_]/)[0]; return ALIAS[c] || c; };
const langName = (lang) => { try { return new Intl.DisplayNames(["ru"], { type: "language" }).of(code(lang)) || lang; } catch { return lang; } };

let index = null, asked = null;
// список пар с сайта моделей (кэш браузера — без сети тоже, если уже открывался)
export const translatorReady = () => (asked ??= fetch(`${host()}index.json`)
  .then((r) => (r.ok ? r.json() : null))
  .then((j) => (index = j?.pairs && j?.engine ? j : null))
  .catch(() => null));

// цепочка пар: ["ru-en"], ["ru-en", "en-et"] или null — так не перевести
export function route(from, to) {
  const a = code(from), b = code(to);
  if (!index || !a || !b || a === b) return null;
  if (index.pairs[`${a}-${b}`]) return [`${a}-${b}`];
  if (index.pairs[`${a}-${PIVOT}`] && index.pairs[`${PIVOT}-${b}`]) return [`${a}-${PIVOT}`, `${PIVOT}-${b}`];
  return null;
}
export const canTranslate = (from, to) => !!route(from, to);

const fileOf = (key) => ({ url: host() + index.pairs[key].file, title: `Переводчик — ${key.split("-").map(langName).join(" → ")}` });
const ENGINE_ID = "translate-engine";
const engineFile = () => ({ url: host() + index.engine.file, title: "Переводчик — движок" });

// сколько ещё скачать для перевода from → to (байты), 0 — всё уже на устройстве
export function missingBytes(from, to) {
  const keys = route(from, to);
  if (!keys) return 0;
  const have = models();
  return (have[ENGINE_ID] ? 0 : index.engine.size) + keys.reduce((s, k) => s + (have[`translate-${k}`] ? 0 : index.pairs[k].size), 0);
}

// всё для перевода from → to — на устройство; onProgress(доля 0…1, что качается)
async function files(from, to, onProgress) {
  await translatorReady();
  const keys = route(from, to);
  if (!keys) throw new Error(`перевода ${langName(from)} → ${langName(to)} нет`);
  const engine = await model(ENGINE_ID, engineFile(), (f) => onProgress?.(f, "движок перевода"));
  const pairs = [];
  for (const k of keys) pairs.push([k, await model(`translate-${k}`, fileOf(k), (f) => onProgress?.(f, fileOf(k).title.replace("Переводчик — ", "")))]);
  return { keys, engine, pairs };
}

// скачать заранее, без перевода (пакет «поездка», core/offline.js)
export const download = (from, to, onProgress) => files(from, to, onProgress).then(() => true);

let worker = null, seq = 0, started = null;
const waiting = new Map();
function ask(msg, transfer = []) {
  if (!worker) {
    worker = new Worker(new URL("../core/translate-worker.js", import.meta.url));
    worker.onmessage = ({ data }) => {
      const w = waiting.get(data.id);
      waiting.delete(data.id);
      data.err ? w?.reject(new Error(data.err)) : w?.resolve(data.out);
      // движок упал (Aborted, память) — дальше он только ошибки отдаёт: следующий перевод — с новым
      if (data.err && /abort|^\d+$|остановился/i.test(data.err)) restart();
    };
  }
  const id = ++seq;
  return new Promise((resolve, reject) => { waiting.set(id, { resolve, reject }); worker.postMessage({ ...msg, id }, transfer); });
}

function restart() {
  worker?.terminate();
  worker = null;
  started = null;
  for (const w of waiting.values()) w.reject(new Error("движок перевода перезапускается"));
  waiting.clear();
}

// тексты (массив строк) с языка from на to; абзацы переводятся отдельно, пустые строки остаются
export async function translate(texts, from, to, onProgress) {
  try { return await translateOnce(texts, from, to, onProgress); } catch (e) {
    if (worker) throw e;
    return translateOnce(texts, from, to, onProgress); // движок упал и перезапущен — ещё раз, с чистой памятью
  }
}

async function translateOnce(texts, from, to, onProgress) {
  const { keys, engine, pairs } = await files(from, to, onProgress);
  started ??= engine.arrayBuffer().then((wasm) => ask({ what: "start", wasm }, [wasm])).catch((e) => { started = null; throw e; });
  await started;
  for (const [key, blob] of pairs) {
    if (await ask({ what: "has", key })) continue;
    const gz = await blob.arrayBuffer();
    await ask({ what: "load", key, gz }, [gz]);
  }
  const list = Array.isArray(texts) ? texts : [texts];
  const paras = list.map((t) => String(t ?? "").split("\n"));
  const flat = paras.flat().filter((p) => p.trim());
  const out = flat.length ? await ask({ what: "translate", keys, texts: flat }) : [];
  let i = 0;
  const res = paras.map((ps) => ps.map((p) => (p.trim() ? out[i++] : p)).join("\n"));
  return Array.isArray(texts) ? res : res[0];
}

export { langName };
// сайт моделей ответил (после translatorReady)
export const hasTranslator = () => !!index;
