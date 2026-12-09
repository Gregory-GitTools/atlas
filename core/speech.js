// Голос для чтения (перенос из travel-earth): голоса браузера и системы (speechSynthesis). По-русски —
// лучший из найденных: «естественные» онлайн-голоса (Edge: Svetlana/Dmitry Online), потом «Google
// русский» (Chrome), потом простые голоса Windows. Фраза на языке страны — голосом этого языка, сначала
// того же региона (it-IT), потом любой it-*. Текст читается по предложениям: Chrome обрывает длинную
// фразу онлайн-голоса через ~15 с. **Свой голос** (Piper, core/piper.js; выбор — в настройках, «voice.piper»)
// читает русский текст сам: следующее предложение считается, пока звучит текущее; голос не загрузился или
// сломался — читает голос браузера. **В приложении Android** (окно WebView) speechSynthesis нет — там читает
// голос телефона, выбранный в его настройках (AtlasSpeech оболочки; Грегори 2026-11-29: «на Samsung перестал
// слышать озвучку»). Выбран свой голос — **фразы на языке страны** тоже читает Piper, голосом этого языка
// (COUNTRY в core/piper.js): ещё не скачан — сейчас читает голос браузера, а голос языка качается в фоне
import * as settings from "./settings.js";
import { models } from "./storage.js";

const phone = !("speechSynthesis" in window) && window.AtlasSpeech;
export const canSpeak = () => "speechSynthesis" in window || !!phone;
export const piperVoice = () => settings.get("voice.piper") || null;
const voiceRank = (v) => (/natural|neural|online/i.test(v.name) ? 0 : /google/i.test(v.name) ? 1 : 2);
const norm = (l) => l.toLowerCase().replace("_", "-");

export function langVoice(lang = "ru-RU") {
  if (phone) { try { return phone.has(lang) === "no" ? null : { lang }; } catch { return null; } }
  if (!canSpeak()) return null;
  const base = norm(lang).split("-")[0];
  const exact = (v) => (norm(v.lang) === norm(lang) ? 0 : 1);
  return speechSynthesis.getVoices().filter((v) => norm(v.lang).split("-")[0] === base)
    .sort((a, b) => exact(a) - exact(b) || voiceRank(a) - voiceRank(b))[0] || null;
}

// остановить речь — только если она идёт: на Android Chrome cancel() вплотную перед speak() глотает
// новую фразу (опыт travel-earth)
export function stopSpeech() {
  stopPiper();
  if (phone) { phoneDone?.(); try { phone.stop(); } catch { /* старая оболочка */ } return; }
  if (canSpeak() && (speechSynthesis.speaking || speechSynthesis.pending)) speechSynthesis.cancel();
}

// прочитать текст (lang — язык фразы, по умолчанию русский); промис — когда дочитано или прервано
export function speakText(text, lang = "ru-RU") {
  const id = piperVoice();
  if (id && text && norm(lang).split("-")[0] === "ru") return speakPiper(text, id).catch(() => { status("Свой голос не загрузился — читает голос браузера"); return browserSpeak(text, lang); });
  if (id && text) return speakCountry(text, lang);
  return browserSpeak(text, lang);
}

// фраза на языке страны: голос языка на устройстве — читает он, нет — голос браузера, а голос языка качается
let fetching = null;
async function speakCountry(text, lang) {
  piper ??= import("./piper.js");
  const P = await piper;
  const v = P.countryVoice(lang);
  if (!v) return browserSpeak(text, lang);
  const m = models();
  if (m[`piper-${v.id}`] && m["piper-ort"] && m["piper-espeak"]) return speakPiper(text, v.id).catch(() => browserSpeak(text, lang));
  if (!fetching) {
    fetching = P.download(v.id, (f, what) => status(`Свой голос: скачивается ${what} — ${Math.round(f * 100)} %`))
      .then(() => status(`Голос «${v.name}» скачан — дальше фразы читает он`), () => status(`Голос «${v.name}» не скачался — читает голос браузера`))
      .finally(() => { fetching = null; });
  }
  return browserSpeak(text, lang);
}

// ---------- свой голос ----------
const sentences = (text) => text.match(/[^.!?…]+[.!?…]*\s*/g)?.map((x) => x.trim()).filter(Boolean) || [text];
const status = (t) => { const el = document.getElementById("status"); if (el) el.textContent = t; };
let piperRun = 0, audio = null, piperDone = null, piper = null;
function stopPiper() {
  piperRun++;
  if (audio) { audio.pause(); URL.revokeObjectURL(audio.src); audio = null; }
  piperDone?.();
  piperDone = null;
}
// первое предложение — с загрузкой голоса (один раз, ход — в строке состояния); промис — когда дочитано или
// прервано; ошибка до первого звука — наружу (тогда читает голос браузера)
async function speakPiper(text, id) {
  stopPiper();
  const run = piperRun;
  piper ??= import("./piper.js");
  const P = await piper;
  const parts = sentences(text);
  let loading = false;
  const progress = (f, what) => { loading = true; status(`Свой голос: скачивается ${what} — ${Math.round(f * 100)} %`); };
  const make = (i) => (i < parts.length ? P.synth(parts[i], id, progress).then((s) => P.wav(s)) : null);
  let next = make(0);
  let first = await next;
  if (loading) status("");
  for (let i = 0; first && run === piperRun; i++) {
    const blob = first;
    next = make(i + 1);
    next?.catch(() => {});
    await new Promise((resolve) => {
      piperDone = resolve;
      audio = new Audio(URL.createObjectURL(blob));
      const end = () => { if (audio) URL.revokeObjectURL(audio.src); audio = null; piperDone = null; resolve(); };
      audio.onended = end;
      audio.onerror = end;
      audio.play().catch(end);
    });
    first = run === piperRun ? await next?.catch(() => null) : null;
  }
}
// послушать голос в настройках: фраза-образец; onProgress(доля, что качается) — пока голос скачивается
export async function tryVoice(id, onProgress) {
  piper ??= import("./piper.js");
  const P = await piper;
  await P.synth("Да.", id, onProgress);
  stopSpeech();
  return speakPiper("Здравствуйте! Я буду читать экскурсии и разговорники. Так звучит мой голос.", id);
}

// голос телефона в приложении: фраза целиком (делит на части оболочка); дочитано или прервано —
// atlasSpeechDone(номер) от оболочки
let phoneId = 0, phoneDone = null;
window.atlasSpeechDone = (id) => { if (id === String(phoneId)) { const d = phoneDone; phoneDone = null; d?.(); } };
function phoneSpeak(text, lang) {
  phoneDone?.();
  return new Promise((resolve) => {
    phoneDone = resolve;
    try { phone.speak(String(++phoneId), text, lang); } catch { phoneDone = null; resolve(); }
  });
}

function browserSpeak(text, lang) {
  if (phone && text) return phoneSpeak(text, lang);
  return new Promise((resolve) => {
    if (!canSpeak() || !text) { resolve(); return; }
    speechSynthesis.resume(); // Chrome иногда держит синтезатор на паузе
    const voice = langVoice(lang);
    const parts = sentences(text);
    parts.forEach((part, i) => {
      const u = new SpeechSynthesisUtterance(part);
      u.lang = voice?.lang || lang;
      if (voice) u.voice = voice;
      if (i === parts.length - 1) u.onend = () => resolve();
      u.onerror = () => resolve();
      speechSynthesis.speak(u);
    });
    // Chrome иногда не присылает onend — тогда «дочитано», когда синтезатор замолчал
    const poll = setInterval(() => {
      if (!speechSynthesis.speaking && !speechSynthesis.pending) { clearInterval(poll); resolve(); }
    }, 700);
  });
}

// Android Chrome: речь, начатая не прямо в обработчике касания, может молчать — при первом касании
// страницы синтезатор «разблокируется» беззвучной фразой
let unlocked = false;
function unlock() {
  if (unlocked || !("speechSynthesis" in window)) return;
  unlocked = true;
  const u = new SpeechSynthesisUtterance(" ");
  u.volume = 0;
  speechSynthesis.speak(u);
}
for (const ev of ["pointerdown", "touchend", "keydown"]) addEventListener(ev, unlock, { capture: true, once: true });
// список голосов приходит не сразу
if ("speechSynthesis" in window) speechSynthesis.getVoices();
else try { phone?.has("ru-RU"); } catch { /* синтезатор телефона просыпается заранее */ }
