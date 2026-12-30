// «Инструкция» (Грегори 2026-12-30: «внутри программы, с озвучкой голосом»; «кнопку в виде книжки в левом нижнем
// углу между 2D и i»): книжка в ряду компаса, окно слева — список глав, глава — абзацы и плеер. Читает выбранный в
// настройках голос (core/speech.js, и свой — без сети); звучащий абзац подсвечен, глава кончилась — следующая.
// Нажатие на абзац — читать с него; абзац про кнопку — она подсвечена на экране, пока он звучит. Тексты —
// core/manual-chapters.js, грузятся по первому нажатию на книжку
import { createPanel, isOpen } from "./panel.js";
import { on, emit } from "./events.js";
import { speakText, stopSpeech, canSpeak } from "./speech.js";
import { PLAYER } from "./player.js";

const book = (size) => `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="currentColor"><path d="M21 5c-1.11-.35-2.33-.5-3.5-.5-1.95 0-4.05.4-5.5 1.5-1.45-1.1-3.55-1.5-5.5-1.5S2.45 4.9 1 6v14.65c0 .25.25.5.5.5.1 0 .15-.05.25-.05C3.1 20.45 5.05 20 6.5 20c1.95 0 4.05.4 5.5 1.5 1.35-.85 3.8-1.5 5.5-1.5 1.65 0 3.35.3 4.75 1.05.1.05.15.05.25.05.25 0 .5-.25.5-.5V6c-.6-.45-1.25-.75-2-1zm0 13.5c-1.1-.35-2.3-.5-3.5-.5-1.7 0-4.15.65-5.5 1.5V8c1.35-.85 3.8-1.5 5.5-1.5 1.2 0 2.4.15 3.5.5v11.5z"/></svg>`;
const BACK = '<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor"><path d="M20 11H7.83l5.59-5.59L12 4l-8 8 8 8 1.41-1.41L7.83 13H20v-2z"/></svg>';
const h = (tag, cls, text) => Object.assign(document.createElement(tag), { className: cls || "", textContent: text || "" });
const btn = (icon, title, fn) => { const b = h("button", "pb-btn"); b.type = "button"; b.innerHTML = icon; b.title = title; b.addEventListener("click", fn); return b; };

const panel = createPanel({ id: "manual", title: "Инструкция", icon: book(18), side: "left" });
let chapter = null; // открытая глава (номер) или null — список глав
let play = null; // { ch, i, paused } — что читается
let playBtn = null;
let CHAPTERS = [];
const say = (x) => (typeof x === "string" ? x : x.t);

function stop() {
  play = null;
  stopSpeech();
  paint();
}
// кнопки, о которых звучащий абзац (видимые)
function spot() {
  const par = play && !play.paused && CHAPTERS[play.ch]?.text[play.i], sel = par?.show;
  const want = new Set(sel ? [...document.querySelectorAll(sel)].filter((e) => e.getClientRects().length) : []);
  document.querySelectorAll(".manual-spot").forEach((e) => want.has(e) || e.classList.remove("manual-spot"));
  want.forEach((e) => e.classList.add("manual-spot"));
}
// подсветка звучащего абзаца и значок плеера
function paint() {
  panel.body.querySelectorAll(".manual-par").forEach((p, i) => p.classList.toggle("speaking", !!play && play.ch === chapter && play.i === i));
  spot();
  if (playBtn) {
    const on = play && !play.paused;
    playBtn.innerHTML = on ? PLAYER.pause : PLAYER.play;
    playBtn.title = on ? "Пауза" : play ? "Читать дальше" : chapter === null ? "Слушать инструкцию с начала" : "Слушать главу";
  }
}
async function read(ch, i) {
  stopSpeech();
  const p = play = { ch, i, paused: false };
  while (play === p && !p.paused) {
    if (p.i >= CHAPTERS[p.ch].text.length) {
      if (p.ch + 1 >= CHAPTERS.length) { stop(); return; }
      p.ch++; p.i = -1; // -1 — сначала название главы
    }
    if (chapter !== p.ch) openChapter(p.ch, true);
    paint();
    const el = panel.body.querySelectorAll(".manual-par")[p.i];
    el?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    await speakText(p.i < 0 ? CHAPTERS[p.ch].title : say(CHAPTERS[p.ch].text[p.i]));
    if (play !== p || p.paused) return;
    p.i++;
  }
}
function toggle() {
  if (!play) read(chapter ?? 0, chapter === null ? -1 : 0);
  else if (play.paused) read(play.ch, play.i);
  else { play.paused = true; stopSpeech(); paint(); }
}
function bar(back) {
  const b = h("div", "pb-bar"), left = h("div", "tr-bar-left");
  if (back) left.append(btn(BACK, "Все главы", () => { stop(); openList(); }));
  playBtn = canSpeak() ? btn(PLAYER.play, "", toggle) : null;
  if (playBtn) left.append(playBtn, btn(PLAYER.stop, "Стоп", stop));
  b.append(left);
  return b;
}

function openList() {
  chapter = null;
  panel.setTitle("Инструкция");
  const list = h("div", "home-list");
  CHAPTERS.forEach((c, i) => {
    const r = h("button", "tr-row home-row manual-row");
    r.type = "button";
    r.innerHTML = '<span class="tr-row-text"><span class="tr-row-title"></span></span><i class="manual-num"></i>';
    r.querySelector(".tr-row-title").textContent = c.title;
    r.querySelector(".manual-num").textContent = i + 1;
    r.addEventListener("click", () => openChapter(i));
    list.append(r);
  });
  panel.body.replaceChildren(bar(false), list);
  panel.body.scrollTop = 0;
  paint();
}
// reading — глава открылась сама, чтением подряд: плеер не останавливать
function openChapter(i, reading = false) {
  if (!reading && play && play.ch !== i) stop();
  chapter = i;
  const c = CHAPTERS[i];
  panel.setTitle(c.title);
  const box = h("div", "manual-text");
  c.text.forEach((t, n) => {
    const p = h("p", "pb-idea manual-par", say(t));
    if (canSpeak()) p.addEventListener("click", () => read(i, n));
    box.append(p);
  });
  // стрелки к соседним главам — внизу, под текстом
  const nav = h("div", "manual-nav");
  const prev = btn(PLAYER.prev, i ? `Назад: ${CHAPTERS[i - 1].title}` : "", () => openChapter(i - 1));
  const next = btn(PLAYER.next, CHAPTERS[i + 1] ? `Дальше: ${CHAPTERS[i + 1].title}` : "", () => openChapter(i + 1));
  prev.disabled = !i;
  next.disabled = !CHAPTERS[i + 1];
  nav.append(prev, h("span", "manual-page", `${i + 1} из ${CHAPTERS.length}`), next);
  panel.body.replaceChildren(bar(true), box, nav);
  panel.body.scrollTop = 0;
  paint();
}
panel.onClose(stop);

// книжка — в ряду компаса, между ним и ⓘ (место — core/style-layers.css)
export function addManual(map) {
  const b = Object.assign(document.createElement("button"), { type: "button", className: "maplibregl-ctrl manual-btn", title: "Инструкция", innerHTML: book(20) });
  // окно слева живёт под строкой поиска: она спрятана (так при запуске) — окно не видно, поэтому сначала показать её
  b.addEventListener("click", () => {
    if (!isOpen("manual")) {
      if (!CHAPTERS.length) return import("./manual-chapters.js").then((m) => { CHAPTERS = m.CHAPTERS; b.click(); });
      if (chapter === null) openList();
      emit("search-show");
    }
    panel.toggle();
  });
  map.addControl({ onAdd: () => b, onRemove() {} }, "bottom-left");
  on("panel", () => b.classList.toggle("on", isOpen("manual")), { replay: false }); // окно открыто — кружок темнее
}

// для проверки (tools/test.mjs)
export const manualState = () => ({ chapter, play: play && { ...play }, chapters: CHAPTERS.length });
