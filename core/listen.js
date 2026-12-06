// Распознавание речи (ROADMAP «Перевод» → «Разговор вживую»): сказанное — текстом. В браузере — Web Speech API
// (Chrome: распознаёт сервер Google, нужен интернет); в приложении Android в окне WebView его нет — там слушает
// распознавание телефона (AtlasListen оболочки, Listen.java: без сети — если в телефоне скачан язык).
// listen(язык, onPart) → { done: промис с текстом ("" — ничего не услышал), stop() — договорил, cancel() }
const Rec = window.SpeechRecognition || window.webkitSpeechRecognition;
const phone = window.AtlasListen;
export const canListen = () => !!(phone || Rec);

let seq = 0;
const waiting = new Map(); // номер → { part, end, fail } для ответов оболочки
window.atlasListen = (id, kind, text) => {
  const w = waiting.get(String(id));
  if (!w) return;
  if (kind === "part") return w.part(text);
  waiting.delete(String(id));
  if (kind === "done") w.end(text);
  else w.fail(new Error(text));
};

export function listen(lang, onPart = () => {}) {
  if (phone) {
    const id = String(++seq);
    const done = new Promise((end, fail) => waiting.set(id, { part: onPart, end, fail }));
    phone.start(id, lang);
    return { done, stop: () => phone.stop(), cancel: () => { waiting.delete(id); phone.cancel(); } };
  }
  if (!Rec) return { done: Promise.reject(new Error("распознавание речи в этом браузере не работает")), stop() {}, cancel() {} };
  const r = new Rec();
  r.lang = lang;
  r.interimResults = true;
  r.continuous = false;
  let text = "", cancelled = false;
  const done = new Promise((end, fail) => {
    r.onresult = (e) => { text = [...e.results].map((x) => x[0].transcript).join(" ").trim(); onPart(text); };
    r.onerror = (e) => { if (e.error !== "no-speech" && e.error !== "aborted") fail(new Error(WHY[e.error] || e.error)); };
    r.onend = () => end(cancelled ? "" : text);
  });
  r.start();
  return { done, stop: () => r.stop(), cancel: () => { cancelled = true; r.abort(); } };
}

const WHY = {
  "not-allowed": "нет доступа к микрофону",
  "service-not-allowed": "нет доступа к микрофону",
  "audio-capture": "микрофон не найден",
  network: "нужен интернет",
  "language-not-supported": "этот язык не распознаётся",
};
