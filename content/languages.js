// Языки — разговорники (перенос из travel-earth, Грегори 2026-10-29: «добавляем кнопки в барабан:
// Языки, Экскурсии, Мои альбомы»). Файлы папки «Языки» репозитория travel-earth, на язык — до трёх:
// разговорник, словарь, общие фразы. В барабане — кнопка «Языки», в её столбике — языки с флагами;
// нажатие открывает панель слева: вкладки (разговорник / словарь / общие фразы), «О языке», разделы
// (открыты первый и первый с фразами, остальные — по щелчку), источники. Щелчок по фразе — её читает
// голос языка страны; плеер «все подряд» — название раздела, фраза по-русски, затем на языке страны,
// карточка подсвечена и в кадре; щелчок по фразе во время чтения — продолжить с неё.
// Формат файла (как в travel-earth, промт — «Языки/_Промт — как написать разговорник.md»):
//   # Название · Язык: it-IT · Страны: Италия, Ватикан · Источники: + список · текст шапки — о языке
//   ## Раздел · ### Подзаголовок (диалог) · - по-русски — на языке — произношение (ударная ЗАГЛАВНАЯ)
//   «Вы: …», «Портье: …» в начале фразы — кто говорит; «- Bonjour. / Здравствуйте.» (формат ChatGPT)
//   тоже понимается; прочий текст — пояснения
import { register } from "../core/modules.js";
import { createPanel, isOpen, homeList } from "../core/panel.js";
import { repoFiles, repoText } from "../core/repo.js";
import { speakText, stopSpeech, langVoice } from "../core/speech.js";
import { langFlag } from "../core/flags.js";
import { emit, on } from "../core/events.js";
import { PLAYER } from "../core/player.js";
import { setSearchMode, searchMode } from "../core/search.js";
import { SRC } from "../core/credits.js";
import { translatorReady, canTranslate, translate } from "../core/translate.js";
import { canListen, listen } from "../core/listen.js";
import { canRead, readPhoto } from "../core/read-photo.js";
import * as settings from "../core/settings.js";

const BACK = '<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor"><path d="M20 11H7.83l5.59-5.59L12 4l-8 8 8 8 1.41-1.41L7.83 13H20v-2z"/></svg>';
const ICON = '<svg viewBox="0 0 24 24" width="24" height="24" fill="currentColor"><path d="m12.87 15.07-2.54-2.51.03-.03A17.52 17.52 0 0 0 14.07 6H17V4h-7V2H8v2H1v2h11.17C11.5 7.92 10.44 9.75 9 11.35 8.07 10.32 7.3 9.19 6.69 8h-2c.73 1.63 1.73 3.17 2.98 4.56l-5.09 5.02L4 19l5-5 3.11 3.11.76-2.04zM18.5 10h-2L12 22h2l1.12-3h4.75L21 22h2l-4.5-12zm-2.62 7 1.62-4.33L19.12 17h-3.24z"/></svg>';
const KINDS = [[/разговорник/i, "Разговорник"], [/словарь/i, "Словарь"], [/фразы/i, "Общие фразы"]];
const kindOf = (pb) => KINDS.find(([re]) => re.test(pb.title))?.[1] || "Фразы";
const kindRank = (pb) => { const i = KINDS.findIndex(([re]) => re.test(pb.title)); return i < 0 ? KINDS.length : i; };
// «Венгерский от ChatGPT — Разговорник» → «Венгерский»: пометка источника и вид — не в названии языка
const languageName = (pb) => pb.title.replace(/\s*(от\s+)?ChatGPT/gi, "").replace(/\s*[—–-]?\s*(разговорник|словарь|общие фразы|фразы)\s*$/i, "")
  .replace(/\s*[—–-]\s*$/, "").trim();

function parse(text, name) {
  const pb = { title: name.replace(/\.\w+$/, ""), lang: "", countries: [], idea: [], sources: [], sections: [] };
  let sec = null, inSources = false;
  for (const raw of text.replace(/^﻿/, "").split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) { inSources = false; continue; }
    let m;
    if ((m = line.match(/^#\s+(.+)/))) { pb.title = m[1].trim(); continue; }
    if ((m = line.match(/^##\s+(.+)/))) { sec = { title: m[1].trim(), items: [] }; pb.sections.push(sec); inSources = false; continue; }
    if (sec && (m = line.match(/^###\s+(.+)/))) { sec.items.push({ sub: m[1].trim() }); continue; }
    if (!sec && (m = line.match(/^(язык|страны|источники):\s*(.*)$/i))) {
      const key = m[1].toLowerCase();
      if (key === "язык") pb.lang = m[2].trim();
      else if (key === "страны") pb.countries = m[2].split(",").map((c) => c.trim()).filter(Boolean);
      else { inSources = true; if (m[2]) pb.sources.push(m[2]); }
      continue;
    }
    if (!sec && inSources && line.startsWith("- ")) { pb.sources.push(line.slice(2)); continue; }
    if (!sec) { pb.idea.push(line); continue; }
    let parts = line.startsWith("- ") ? line.slice(2).split(/\s+—\s+/) : null;
    // «- Bonjour. / Здравствуйте.» — на языке / по-русски, делит первая « / », за которой кириллица
    const slash = parts?.length === 1 && parts[0].match(/^(.+?)\s+\/\s+(?=[^/]*[А-Яа-яЁё])(.+)$/);
    if (slash) parts = [slash[2], slash[1]];
    if (parts?.length >= 2) {
      const who = parts[0].match(/^([^:]{1,20}):\s+(.+)$/);
      sec.items.push({ who: who?.[1] || "", ru: who?.[2] || parts[0], foreign: parts[1], say: parts.slice(2).join(" — ") });
    } else sec.items.push({ note: line.replace(/^-\s+/, "") });
  }
  return pb;
}

// источник «Название — https://…»
const source = (line) => {
  const m = line.match(/^(.*?)\s*[—–-]?\s*(https?:\/\/\S+)\s*$/);
  return m ? { text: m[1] || m[2], url: m[2] } : { text: line };
};

const languages = new Map(); // ключ (код языка) → { key, name, flag, books: [pb] }
let loading = null, current = null, kind = null;

function load() {
  loading ??= (async () => {
    const ready = translatorReady(); // есть ли переводчик — до первого показа, чтобы «Свои фразы» не появлялись потом
    const files = (await repoFiles("Языки")).filter((f) => /\.(md|txt)$/i.test(f.name));
    languages.clear();
    await Promise.all(files.map(async (f) => {
      const text = await repoText(f).catch(() => "");
      if (!text) return;
      const pb = { id: f.path, ...parse(text, f.name) };
      const key = pb.lang || languageName(pb);
      if (!languages.has(key)) languages.set(key, { key, name: languageName(pb), flag: "", books: [] });
      const lg = languages.get(key);
      lg.books.push(pb);
      lg.books.sort((a, b) => kindRank(a) - kindRank(b) || a.title.localeCompare(b.title, "ru"));
      // название и флаг — по разговорнику (у него обычно указаны страны)
      lg.name = languageName(lg.books[0]);
      const withCountry = lg.books.find((b) => b.countries.length) || lg.books[0];
      lg.flag = langFlag(withCountry.countries, withCountry.lang);
    }));
    await ready;
  })();
  return loading;
}

// ---------- панель ----------
const panel = createPanel({ id: "languages", title: "Языки", icon: ICON.replace('width="24" height="24"', 'width="18" height="18"'), side: "left" });
const h = (tag, cls, text) => Object.assign(document.createElement(tag), { className: cls || "", textContent: text || "" });
const btn = (icon, title, fn) => { const b = h("button", "pb-btn"); b.innerHTML = icon; b.title = title; b.addEventListener("click", fn); return b; };

let play = null; // { list: [{ it, b, box, sec }], lang, i, paused, run }
let list = [], foldAllBtn = null, playerBar = null, playerLabel = null;

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
function stopPlay() {
  play = null;
  stopSpeech();
  for (const b of panel.body.querySelectorAll(".speaking")) b.classList.remove("speaking");
  renderPlayer();
}
async function step() {
  const p = play;
  if (!p) return;
  const run = p.run = {};
  const alive = () => play === p && p.run === run && !p.paused;
  renderPlayer();
  const { it, b, box, sec } = p.list[p.i];
  for (const x of panel.body.querySelectorAll(".speaking")) x.classList.remove("speaking");
  box.classList.remove("shut");
  updateFoldAll();
  b.classList.add("speaking");
  b.scrollIntoView({ block: "center", behavior: "smooth" });
  // новый раздел — сначала его название
  if (p.list[p.i - 1]?.sec !== sec) {
    await speakText(sec);
    if (!alive()) return;
    await wait(500);
  }
  if (!alive()) return;
  await speakText(it.ru);
  if (!alive()) return;
  await wait(400);
  if (!alive()) return;
  await speakText(it.foreign, p.lang);
  if (!alive()) return;
  await wait(1200);
  if (!alive()) return;
  b.classList.remove("speaking");
  if (p.i + 1 >= p.list.length) { stopPlay(); return; }
  p.i++;
  step();
}
function startPlay(from) {
  if (!list.length) return;
  stopSpeech();
  const first = list.findIndex((x) => !x.box.classList.contains("shut"));
  play = { list, lang: current.books.find((b) => b.id === kind)?.lang || "", i: from ?? Math.max(0, first), paused: false };
  step();
}
const go = (d) => { if (!play) return; play.i = Math.max(0, Math.min(play.list.length - 1, play.i + d)); play.paused = false; stopSpeech(); step(); };
const pause = () => {
  if (!play) { startPlay(); return; }
  play.paused = !play.paused;
  if (play.paused) { play.run = null; stopSpeech(); renderPlayer(); } else step();
};

function renderPlayer() {
  if (!playerBar) return;
  const main = btn(play && !play.paused ? PLAYER.pause : PLAYER.play,
    !play ? "Читать все фразы подряд — с первого раскрытого раздела" : play.paused ? "Продолжить" : "Пауза", pause);
  main.classList.toggle("on", !!play && !play.paused);
  const off = (b) => { b.disabled = !play; return b; };
  playerBar.replaceChildren(off(btn(PLAYER.prev, "Назад", () => go(-1))), main, off(btn(PLAYER.next, "Дальше", () => go(1))),
    off(btn(PLAYER.stop, "Стоп", stopPlay)), playerLabel);
  const cur = play?.list[play.i];
  playerLabel.textContent = cur ? `${play.i + 1} / ${play.list.length} · ${cur.sec}` : "";
}

function updateFoldAll() {
  if (!foldAllBtn) return;
  const open = [...panel.body.querySelectorAll(".pb-section")].some((x) => !x.classList.contains("shut"));
  foldAllBtn.innerHTML = open ? PLAYER.fold : PLAYER.unfold;
  foldAllBtn.title = open ? "Свернуть все разделы" : "Развернуть все разделы";
}

// раздел, который сворачивается щелчком по заголовку
function section(title, shut) {
  const box = h("section", `pb-section${shut ? " shut" : ""}`);
  const head = h("button", "pb-sec-title", title);
  head.addEventListener("click", () => { box.classList.toggle("shut"); updateFoldAll(); });
  const body = h("div", "pb-sec-body");
  box.append(head, body);
  return { box, body };
}

// фраза — кнопка: щелчок читает её голосом языка; в разделе (box) — она и в плеере «все подряд»
function phrase(it, lang, box = null, sec = "") {
  const b = h("button", "pb-phrase");
  b.title = "Послушать";
  const ru = h("div", "pb-ru");
  if (it.who) ru.append(h("b", "", `${it.who}: `));
  ru.append(it.ru);
  b.append(ru, h("div", "pb-foreign", it.foreign));
  if (it.say) b.append(h("div", "pb-say", it.say));
  const idx = box ? list.push({ it, b, box, sec }) - 1 : -1;
  b.addEventListener("click", () => {
    if (play && idx >= 0) { play.i = idx; play.paused = false; stopSpeech(); step(); return; }
    // повторный щелчок по звучащей — стоп
    const was = b.classList.contains("speaking");
    stopPlay();
    if (was) return;
    b.classList.add("speaking");
    speakText(it.foreign, lang).then(() => b.classList.remove("speaking"));
  });
  return b;
}

// свои фразы (ROADMAP «Переводчик»): написать по-русски — перевод на язык страны без сети (core/translate.js),
// послушать, сохранить. Сохранённые — у языка (во всех вкладках), их читает и плеер «все подряд»
const ownKey = (lang) => `phrases.own.${lang}`;
const ownList = (lang) => settings.get(ownKey(lang), []);
const CROSS = '<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor"><path d="M19 6.41 17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z"/></svg>';
// список изменился — нарисовать заново там же, где был
const redraw = () => { const top = panel.body.scrollTop; render(); panel.body.scrollTop = top; };
let ownOpen = null; // раздел раскрыли или свернули сами — так и остаётся (до другого языка); иначе раскрыт, если есть свои

function ownSection(pb) {
  const saved = ownList(pb.lang);
  const { box, body } = section("Свои фразы", !(ownOpen ?? saved.length > 0));
  box.querySelector(".pb-sec-title").addEventListener("click", () => { ownOpen = !box.classList.contains("shut"); });
  const row = h("div", "pb-own");
  const input = Object.assign(document.createElement("input"), { type: "text", className: "pb-own-input", placeholder: "По-русски" });
  const go = h("button", "text-btn", "Перевести");
  const out = h("div", "pb-own-out");
  const run = async () => {
    const ru = input.value.trim();
    if (!ru || go.disabled) return;
    go.disabled = true;
    const status = h("p", "pb-hint", "Перевожу…");
    out.replaceChildren(status);
    try {
      const foreign = await translate(ru, "ru", pb.lang, (f, what) => { status.textContent = `Скачивается ${what} — ${Math.round(f * 100)} %`; });
      const it = { ru, foreign };
      const keep = h("button", "text-btn", "Сохранить");
      keep.addEventListener("click", () => { settings.set(ownKey(pb.lang), [...ownList(pb.lang), it]); redraw(); });
      out.replaceChildren(phrase(it, pb.lang), keep);
    } catch (e) {
      out.replaceChildren(h("p", "pb-hint", `Не перевелось: ${e.message}`));
    } finally { go.disabled = false; }
  };
  go.addEventListener("click", run);
  input.addEventListener("keydown", (e) => { if (e.key === "Enter") run(); });
  row.append(input, go);
  body.append(row, out);
  saved.forEach((it, i) => {
    const item = h("div", "pb-own-item");
    const del = btn(CROSS, "Удалить фразу", () => { settings.set(ownKey(pb.lang), ownList(pb.lang).filter((_, j) => j !== i)); redraw(); });
    item.append(phrase(it, pb.lang, box, "Свои фразы"), del);
    body.append(item);
  });
  return box;
}

// разговор вживую (ROADMAP «Перевод»): «Я» — сказал по-русски, перевод звучит голосом страны; «Собеседник» —
// он говорит на своём, перевод читается по-русски. Услышанное — распознавание (core/listen.js), перевод — без сети
// (core/translate.js). Реплики — строками, новая сверху; щелчок по строке — перевод ещё раз
const MIC = '<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor"><path d="M12 14a3 3 0 0 0 3-3V5a3 3 0 0 0-6 0v6a3 3 0 0 0 3 3zm5-3a5 5 0 0 1-10 0H5a7 7 0 0 0 6 6.92V21h2v-3.08A7 7 0 0 0 19 11h-2z"/></svg>';
let talk = []; // реплики с этим языком (до другого языка): { src, dst, lang } — lang — язык перевода
let hearing = null; // идёт слушание: { stop, cancel, b }

function talkLine(t) {
  const b = h("button", "pb-phrase");
  b.title = "Послушать";
  b.append(h("div", "pb-ru", t.src), h("div", "pb-foreign", t.dst));
  b.addEventListener("click", () => {
    const was = b.classList.contains("speaking");
    stopPlay();
    if (was) return;
    b.classList.add("speaking");
    speakText(t.dst, t.lang).then(() => b.classList.remove("speaking"));
  });
  return b;
}

function talkSection(pb) {
  const { box, body } = section("Разговор", false);
  const row = h("div", "pb-talk");
  const out = h("div", "pb-own-out");
  const lines = h("div", "pb-talk-lines");
  lines.append(...talk.map(talkLine));
  const who = (label, from, to) => {
    const b = h("button", "text-btn pb-talk-btn");
    b.innerHTML = MIC;
    b.append(label);
    b.addEventListener("click", async () => {
      if (hearing?.b === b) { hearing.stop(); return; } // второй щелчок — договорил
      hearing?.cancel();
      stopPlay();
      for (const x of row.children) x.classList.remove("on");
      b.classList.add("on");
      const live = h("p", "pb-hint", "Слушаю…");
      out.replaceChildren(live);
      const me = hearing = { b, ...listen(from, (t) => { live.textContent = t; }) };
      try {
        const src = (await me.done).trim();
        if (hearing !== me) return;
        hearing = null;
        b.classList.remove("on");
        if (!src) { out.replaceChildren(); return; }
        live.textContent = `${src} — перевожу…`;
        const dst = await translate(src, from, to, (f, what) => { live.textContent = `Скачивается ${what} — ${Math.round(f * 100)} %`; });
        const t = { src, dst, lang: to };
        talk.unshift(t);
        out.replaceChildren();
        const line = talkLine(t);
        lines.prepend(line);
        line.click();
      } catch (e) {
        if (hearing === me) { hearing = null; b.classList.remove("on"); }
        out.replaceChildren(h("p", "pb-hint", `Не получилось: ${e.message}`));
      }
    });
    return b;
  };
  row.append(who("Я", "ru-RU", pb.lang), who("Собеседник", pb.lang, "ru"));
  body.append(row, out, lines);
  return box;
}

// камера (ROADMAP «Перевод»): снял вывеску или меню — строки текста рамками на снимке и списком с переводом;
// щелчок по строке — подсветить её на снимке и прочитать перевод, по рамке — найти строку в списке
const CAM = '<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor"><path d="M9 3 7.17 5H4a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-3.17L15 3H9zm3 15a5 5 0 1 1 0-10 5 5 0 0 1 0 10zm0-2a3 3 0 1 0 0-6 3 3 0 0 0 0 6z"/></svg>';
let shot = null; // последний снимок с этим языком (до другого языка): { url, w, h, lines: [{ text, box, ru }] }

function cameraSection(pb) {
  const { box, body } = section("Камера", !shot);
  const file = Object.assign(document.createElement("input"), { type: "file", accept: "image/*", hidden: true });
  file.setAttribute("capture", "environment");
  const take = h("button", "text-btn pb-talk-btn");
  take.innerHTML = CAM;
  take.append("Снять вывеску или меню");
  take.addEventListener("click", () => { file.value = ""; file.click(); });
  const out = h("div", "pb-own-out");
  const view = h("div", "pb-cam");
  const show = () => {
    view.replaceChildren();
    if (!shot) return;
    const pic = h("div", "pb-cam-pic");
    const img = Object.assign(document.createElement("img"), { src: shot.url, alt: "" });
    pic.append(img);
    const rows = h("div", "pb-talk-lines");
    const pick = (i, from) => {
      for (const x of view.querySelectorAll(".on")) x.classList.remove("on");
      marks[i].classList.add("on");
      items[i].classList.add("on");
      if (from === "mark") items[i].scrollIntoView({ block: "nearest", behavior: "smooth" });
    };
    const marks = shot.lines.map((l, i) => {
      const m = h("button", "pb-cam-mark");
      m.title = l.ru || l.text;
      const [x0, y0, x1, y1] = l.box;
      Object.assign(m.style, { left: `${(x0 / shot.w) * 100}%`, top: `${(y0 / shot.h) * 100}%`, width: `${((x1 - x0) / shot.w) * 100}%`, height: `${((y1 - y0) / shot.h) * 100}%` });
      m.addEventListener("click", () => pick(i, "mark"));
      return m;
    });
    pic.append(...marks);
    const items = shot.lines.map((l, i) => {
      const b = talkLine({ src: l.text, dst: l.ru, lang: "ru-RU" });
      b.addEventListener("click", () => pick(i, "row"));
      return b;
    });
    rows.append(...items);
    view.append(pic, shot.lines.length ? rows : h("p", "pb-hint", "Текста на снимке не нашлось"));
  };
  file.addEventListener("change", async () => {
    const f = file.files[0];
    if (!f) return;
    take.disabled = true;
    const status = h("p", "pb-hint", "Читаю снимок…");
    out.replaceChildren(status);
    try {
      const got = await readPhoto(f, pb.lang, (p, what) => { status.textContent = what ? `Скачивается ${what} — ${Math.round(p * 100)} %` : "Читаю снимок…"; });
      if (got.lines.length) {
        status.textContent = "Перевожу…";
        const ru = await translate(got.lines.map((l) => l.text), pb.lang, "ru", (p, what) => { status.textContent = `Скачивается ${what} — ${Math.round(p * 100)} %`; });
        got.lines.forEach((l, i) => { l.ru = ru[i]; });
      }
      shot = got;
      out.replaceChildren();
      show();
    } catch (e) {
      out.replaceChildren(h("p", "pb-hint", `Не получилось: ${e.message}`));
    } finally { take.disabled = false; }
  });
  body.append(take, file, out, view);
  show();
  return box;
}

function render() {
  stopPlay();
  if (hearing) { hearing.cancel(); hearing = null; }
  const lg = current;
  const pb = lg.books.find((b) => b.id === kind) || lg.books[0];
  kind = pb.id;
  panel.setTitle(lg.name);
  const nodes = [];
  // вкладки: разговорник / словарь / общие фразы
  if (lg.books.length > 1) {
    const tabs = h("div", "pb-tabs");
    for (const b of lg.books) {
      const t = h("button", `pb-tab${b === pb ? " on" : ""}`, kindOf(b));
      t.addEventListener("click", () => { kind = b.id; render(); const q = document.querySelector(".search-box input")?.value.trim(); if (q) filter(q); });
      tabs.append(t);
    }
    nodes.push(tabs);
  }
  // плеер «все подряд» и «свернуть все»
  playerBar = h("div", "pb-player");
  playerLabel = h("span", "pb-player-label");
  foldAllBtn = btn("", "", () => {
    const secs = [...panel.body.querySelectorAll(".pb-section")];
    const open = secs.some((x) => !x.classList.contains("shut"));
    for (const x of secs) x.classList.toggle("shut", open);
    updateFoldAll();
  });
  // стрелка назад (Грегори 2026-11-03: «в разговорнике нет стрелки назад») — к списку языков
  // или к экскурсии, из которой открыли
  const bar = h("div", "pb-bar");
  const back = backTo;
  const left = h("div", "tr-bar-left"); // как у экскурсии: стрелка и плеер слева, «свернуть все» справа
  left.append(btn(BACK, back?.title || "Все языки", () => { backTo = null; if (back) { stopPlay(); back.go(); } else openList(); }), playerBar);
  bar.append(left, foldAllBtn);
  nodes.push(bar);

  const about = section("О языке", false);
  for (const line of pb.idea) about.body.append(h("p", "pb-idea", line));
  about.body.append(h("p", "pb-hint", langVoice(pb.lang)
    ? "Нажмите на фразу — её прочитает голос на языке страны. Ударная гласная в подсказке — заглавная: грАцие."
    : "Нажмите на фразу, чтобы послушать. Голоса этого языка на устройстве не нашлось — фраза может прозвучать с акцентом или не прозвучать. В Windows голос добавляется так: Параметры → Время и язык → Речь → Добавить голоса."));
  nodes.push(about.box);

  list = [];
  // открыты первый раздел и первый с фразами (в «Произношении» одни правила — Грегори не нашёл «Buongiorno»)
  const firstPhrases = pb.sections.findIndex((sec) => sec.items.some((it) => it.foreign));
  if (canListen() && canTranslate("ru", pb.lang) && canTranslate(pb.lang, "ru")) nodes.push(talkSection(pb));
  if (canRead(pb.lang) && canTranslate(pb.lang, "ru")) nodes.push(cameraSection(pb));
  if (canTranslate("ru", pb.lang)) nodes.push(ownSection(pb));
  pb.sections.forEach((sec, i) => {
    const { box, body } = section(sec.title, i && i !== firstPhrases);
    for (const it of sec.items) {
      if (it.sub) { body.append(h("div", "pb-sub", it.sub)); continue; }
      if (it.note) { body.append(h("p", "pb-note", it.note)); continue; }
      body.append(phrase(it, pb.lang, box, sec.title));
    }
    nodes.push(box);
  });
  if (pb.sources.length) {
    const src = section("Источники", true);
    for (const line of pb.sources) {
      const s = source(line);
      const div = h("div", "pb-source");
      if (s.url) div.append(Object.assign(document.createElement("a"), { href: s.url, target: "_blank", rel: "noopener", textContent: s.text }));
      else div.textContent = s.text;
      src.body.append(div);
    }
    nodes.push(src.box);
  }
  panel.body.replaceChildren(...nodes);
  panel.body.scrollTop = 0;
  renderPlayer();
  updateFoldAll();
}

// поиск фразы в открытом разговорнике — из строки поиска (по-русски, на языке, произношение);
// разделы без находок прячутся, с находками раскрываются; пустая строка — всё как было
function filter(text) {
  const q = text.toLowerCase();
  for (const sec of panel.body.querySelectorAll(".pb-section")) {
    if (!q) { sec.hidden = false; for (const x of sec.querySelectorAll(".pb-phrase, .pb-sub, .pb-note")) x.hidden = false; continue; }
    let found = 0;
    for (const x of sec.querySelectorAll(".pb-sub, .pb-note")) x.hidden = true;
    for (const b of sec.querySelectorAll(".pb-phrase")) {
      const hit = b.textContent.toLowerCase().includes(q);
      b.hidden = !hit;
      found += hit;
    }
    sec.hidden = !found;
    if (found) sec.classList.remove("shut");
  }
  updateFoldAll();
}
const MODE = { icon: ICON.replace('width="24" height="24"', 'width="20" height="20"'), title: "Языки", placeholder: "Найти фразу", tone: "lang",
  filter, exit: () => panel.close() };
// список языков (кнопка раздела на барабане): строка поиска ищет язык, на кнопке справа вверху — значок раздела
const LIST_MODE = { ...MODE, placeholder: "Найти язык",
  filter: (text) => { const q = text.toLowerCase(); for (const b of panel.body.querySelectorAll(".home-row")) b.hidden = !b.textContent.toLowerCase().includes(q); } };

const languageItems = () => [...languages.values()].sort((a, b) => a.name.localeCompare(b.name, "ru"))
  .map((lg) => ({ id: lg.key, title: lg.name, thumb: lg.flag, selected: current === lg && isOpen("languages") }));

function openList() {
  current = null;
  panel.setTitle("Языки");
  panel.body.replaceChildren(homeList(languageItems(), openLanguage));
  panel.body.scrollTop = 0;
  panel.open();
  setSearchMode(LIST_MODE);
}

let backTo = null; // { title, go } — откуда открыли разговорник, если не из списка языков
function openLanguage(key, back = null) {
  backTo = back;
  if (current !== languages.get(key)) { talk = []; shot = null; }
  current = languages.get(key);
  if (!current) return;
  kind = null;
  ownOpen = null;
  render();
  panel.open();
  setSearchMode(MODE);
  emit("module", { id: "content/languages", on: true });
}

// другим разделам (экскурсиям) — список языков и их стран; открыть разговорник по просьбе
const list4others = () => [...languages.values()].map((lg) => ({ key: lg.key, name: lg.name,
  countries: [...new Set(lg.books.flatMap((b) => b.countries))] }));
on("languages-wanted", () => load().then(() => emit("languages", list4others())), { replay: false });
// своя папка сменилась (core/repo.js) — разговорники заново; открыт список — он же, уже новый
on("repo-changed", () => {
  if (!loading) return;
  loading = null;
  load().then(() => { emit("languages", list4others()); if (isOpen("languages") && !current) openList(); }).catch(() => {});
}, { replay: false });
on("language-open", ({ key, back }) => load().then(() => openLanguage(key, back)), { replay: false });

panel.onClose(() => {
  stopPlay();
  current = null;
  if (searchMode() === MODE || searchMode() === LIST_MODE) setSearchMode(null);
  emit("module", { id: "content/languages", on: false });
});

register({
  id: "content/languages",
  kind: "content",
  title: "Языки",
  tone: "lang",
  hint: "Разговорники: фразы для поездки с произношением, их можно послушать",
  icon: ICON,
  needs: ["network"],
  sends: "чтение разговорников (GitHub, сайт travel-earth), флаги (flagcdn)",
  credits: [SRC.travel, SRC.flags, SRC.translate, SRC.ocr],
  column: {
    // кнопка раздела — панель со списком языков (пока грузится — «Загрузка…»)
    home: () => { openList(); return load().then(() => isOpen("languages") && !current && openList()); },
    load,
    // языки по алфавиту; открытый — выделен
    items: languageItems,
    choose: openLanguage,
    isOpen: () => isOpen("languages"),
    close: () => panel.close(),
  },
  // для проверки
  stats: () => ({ languages: languages.size, books: [...languages.values()].reduce((n, l) => n + l.books.length, 0),
    open: current?.name || null, phrases: list.length, playing: !!play }),
});
