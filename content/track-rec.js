// Запись трека в приложении Android (служба TrackService, window.AtlasTrack) для «Моих треков» (content/tracks.js):
// кнопка над «Навигацией», цифры внизу слева, первая строка списка, окна остановки и итога, линия записи на карте.
// Что нужно от «Моих треков» — recSetup(T): ctx, index, openId (меняются — геттерами), tracks, panel, MODE, load,
// wire, renderList, openTrack, showOnMap, showPt, KINDS, kindOf, kindPicker, factTiles
import { isOpen } from "../core/panel.js";
import { emit, current } from "../core/events.js";
import { setSearchMode } from "../core/search.js";
import { cacheSet } from "../core/storage.js";
import * as settings from "../core/settings.js";
import { addMapButton } from "../core/controls.js";
import { COLOR, km, stats } from "./track-file.js";
import { skiStats, chart } from "./track-chart.js";

let T = null;
export const recSetup = (host) => { T = host; };
const h = (tag, cls, text) => Object.assign(document.createElement(tag), { className: cls || "", textContent: text || "" });
const svg = (d, size = 24) => `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="currentColor"><path d="${d}"/></svg>`;
const mdi = (d, size = 18) => svg(d, size);
const btn = (icon, title, fn) => { const b = h("button", "pb-btn"); b.innerHTML = icon; b.title = title; b.addEventListener("click", fn); return b; };
const fc = (features) => ({ type: "FeatureCollection", features });

// Грегори 2026-11-19: «если приложение не работает в фоновом режиме с выключенным экраном, в этой функции
// нет смысла… научить программу писать полноценный трек». Пишет служба приложения (TrackService) — и при
// погасшем экране, в шторке «Пауза» и «Стоп»; здесь через window.AtlasTrack: кнопка над «Навигацией»
// (Грегори: «продублируй над кнопкой Навигация на главном экране и сообщением на подтверждение») и первая
// строка «Моих треков». Остановили (здесь или в шторке) — трек сам переходит в «Мои треки»
const rec = () => window.AtlasTrack;
const REC_D = "M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10zm0-5a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm0 18a8 8 0 1 1 0-16 8 8 0 0 1 0 16z";
const PAUSE_D = "M6 19h4V5H6v14zm8-14v14h4V5h-4z";
const PLAY_D = "M8 5v14l11-7z";
const STOP_D = "M6 6h12v12H6z";
let recState = null, recPts = [], recTimer = 0, recTick = 0, recBtn = null, recHud = null, recFinishing = false;
const recWhen = (s) => { const ms = Math.max(0, (s.pausedAt || Date.now()) - s.start - s.pausedTotal), sec = Math.floor(ms / 1000);
  return `${Math.floor(sec / 3600)}:${String(Math.floor(sec / 60) % 60).padStart(2, "0")}:${String(sec % 60).padStart(2, "0")}`; };
const recSpeed = (s) => `${Math.round(s.max * 3.6)} км/ч макс`; // значение первым (Грегори 2026-11-24: «40 км/ч max»)
const recSegs = (pts) => { // null в записи — пауза: новый кусок
  const segs = [[]];
  for (const p of pts) if (p) segs.at(-1).push(p); else if (segs.at(-1).length) segs.push([]);
  return segs.filter((s) => s.length > 1);
};
// вид активности записи (Грегори 2026-11-21): путь проложен — его способ (пешком, велосипед, машина), иначе —
// окно выбора: выбрали — это и есть «начать»; вид — у сохранённого трека
const WAY_KIND = { foot: "walk", bike: "bike", car: "car" };
function recStart() {
  const way = current("route")?.route?.way;
  // путь проложен — сразу, без вопроса (Грегори 2026-11-22: «Зачем спрашивать? В первом случае не спрашивает»)
  if (way && WAY_KIND[way]) {
    recGo(WAY_KIND[way]);
    return;
  }
  recAsk();
}
// окно посреди экрана (выбор вида, остановка, итог записи) — одно на всех
function recCard(extra = "") {
  document.querySelector(".rec-kinds")?.remove();
  const box = h("div", `rec-kinds ${extra}`.trim()), card = h("div", "rec-kinds-card");
  box.append(card);
  document.body.append(box);
  return [box, card];
}
function recAsk() {
  const [box, card] = recCard();
  const list = h("div", "rec-kinds-list");
  for (const [id, name, d] of T.KINDS) {
    const b = h("button", "rec-kind");
    Object.assign(b, { type: "button", innerHTML: mdi(d, 28) });
    b.dataset.kind = id;
    b.append(h("span", "", name));
    b.addEventListener("click", () => { box.remove(); recGo(id); });
    list.append(b);
  }
  const cancel = h("button", "text-btn rec-kinds-cancel", "Отмена");
  cancel.type = "button";
  cancel.addEventListener("click", () => box.remove());
  box.addEventListener("click", (e) => { if (e.target === box) box.remove(); });
  card.append(h("div", "rec-kinds-title", "Что записываем?"), h("div", "rec-kinds-sub", "Запись идёт и при погасшем экране; пауза и стоп — здесь и в шторке уведомлений"), list, cancel);
}
function recGo(kind) {
  if (rec().start() === "ask") { T.ctx?.status("Разрешите программе точное местоположение и нажмите «Записать» ещё раз"); return; }
  settings.set("tracks.rec.kind", kind);
  settings.set("tracks.rec.place", null);
  // запись включает навигацию (Грегори 2026-11-21: «запись трека без навигации — исправить») и выключает её в
  // конце в любом случае (Грегори 2026-11-22: «Выключаем навигацию в любом случае. Движение остановлено»)
  emit("nav-switch", { on: true, zoomM: 100 });
  recPts = [];
  setTimeout(recPoll, 300);
}
// остановка (Грегори 2026-11-22: «Трек: гггг.мм.дд чч:мм:сс — бег, Tondraba. Отмена, Пауза, Остановить. Если
// остановить — окно трека с графиками, возможность поменять активность и дальше Назад, Выйти не сохраняя,
// Сохранить»): своё окно вместо вопроса браузера; «Остановить» ставит запись на паузу, пока не решили
const pad2 = (n) => String(n).padStart(2, "0");
const stamp = (t) => { const d = new Date(t); return `${d.getFullYear()}.${pad2(d.getMonth() + 1)}.${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`; };
const recName = (start, kind) => [stamp(start), [T.kindOf(kind)?.[1].toLowerCase(), settings.get("tracks.rec.place")].filter(Boolean).join(", ")].filter(Boolean).join(" — ");
// кнопки окон записи — значками, название — подсказкой (Грегори 2026-11-22: «в записи трека переходим на
// кнопки иконки вместо текста»)
const CLOSE_D = "M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z";
const BACK_D = "M20 11H7.83l5.59-5.59L12 4l-8 8 8 8 1.41-1.41L7.83 13H20v-2z";
const SAVE_D = "M19 9h-4V3H9v6H5l7 7 7-7zM5 18v2h14v-2H5z";
const DELETE_D = "M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z";
function recButtons(box, list) {
  const row = h("div", "rec-kinds-btns");
  for (const [act, text, fn, d] of list) {
    const b = h("button", "rec-icon-btn");
    Object.assign(b, { type: "button", title: text, innerHTML: svg(d, 26) });
    b.setAttribute("aria-label", text);
    b.dataset.act = act;
    // без действия — видна, но неактивна (Грегори 2026-11-24: «на втором где записать?» — при пустой записи)
    if (fn) b.addEventListener("click", () => { box.remove(); fn(); }); else b.disabled = true;
    row.append(b);
  }
  return row;
}
function recStop() {
  const paused = recState.pausedAt > 0;
  const [box, card] = recCard("rec-stop");
  box.addEventListener("click", (e) => { if (e.target === box) box.remove(); });
  card.append(h("div", "rec-kinds-title", `Трек: ${recName(recState.start, settings.get("tracks.rec.kind"))}`),
    h("div", "rec-kinds-sub", [recWhen(recState), km(recState.dist), recState.max != null && recSpeed(recState)].filter(Boolean).join(" · ")),
    // «‹» — окно закрыть, запись идёт (Грегори 2026-11-24: «крестик это что? Назад <»)
    recButtons(box, [["cancel", "Назад", () => {}, BACK_D],
      ["pause", paused ? "Продолжить" : "Пауза", () => { if (paused) rec().resume(); else rec().pause(); setTimeout(recPoll, 300); }, paused ? PLAY_D : PAUSE_D],
      ["stop", "Остановить", () => { if (!paused) rec().pause(); recReview(!paused); }, STOP_D]]));
}
// итог записи: вид, цифры и графики, как у трека; «Назад» — запись дальше (была на паузе — так и остаётся),
// остановили в шторке — «Назад» нет
let recReviewing = false;
function recReview(resume, stopped = false) {
  recReviewing = true;
  let segs = [];
  try { segs = recSegs(JSON.parse(rec().read(0))); } catch { /* */ }
  const t = { id: "rec", name: "", date: segs[0]?.[0]?.[3] || recState?.start || Date.now(), kind: settings.get("tracks.rec.kind") || null, segs };
  const start = recState?.start || t.date;
  const [box, card] = recCard("rec-review");
  const render = () => {
    const nodes = [h("div", "rec-kinds-title", `Трек: ${recName(start, t.kind)}`), T.kindPicker(t, render, () => settings.set("tracks.rec.kind", t.kind))];
    if (segs.length) {
      const s = stats(t), ski = t.kind === "ski" ? skiStats(s) : null, last = s.profile.length - 1;
      s.lifts = ski?.lifts || [];
      nodes.push(T.factTiles(s, ski));
      const c = chart(s, { a: 0, b: last, v0: 0, v1: last, pin: null }, () => {}, T.showPt);
      if (c) nodes.push(c);
    } else nodes.push(h("div", "rec-kinds-sub", "Не записано ни одной точки: GPS не дал ни одного точного замера (точнее 40 м) — в помещении так бывает. Сохранять нечего"));
    const acts = [];
    if (!stopped) acts.push(["back", "Назад", () => { recReviewing = false; if (resume) { rec().resume(); setTimeout(recPoll, 300); } }, BACK_D]);
    acts.push(["discard", segs.length ? "Выйти не сохраняя" : "Закрыть", () => recEnd(null), segs.length ? DELETE_D : CLOSE_D]);
    acts.push(segs.length ? ["save", "Сохранить", () => { t.name = recName(start, t.kind); recEnd(t); }, SAVE_D] : ["save", "Сохранить — нет ни одной точки", null, SAVE_D]);
    card.replaceChildren(...nodes, recButtons(box, acts));
  };
  render();
}
// состояние раз в секунду (часы), новые точки — раз в 3 с; пока окно не видно — не спрашиваем
export function recPoll() {
  clearTimeout(recTimer);
  if (!rec() || document.hidden) return;
  try { recState = JSON.parse(rec().state()); } catch { return; }
  if (recState.on) {
    if (recTick++ % 3 === 0) { try { recPts.push(...JSON.parse(rec().read(recPts.length))); } catch { /* */ } recDraw(); recSlopes(); recPlace(); }
    recTimer = setTimeout(recPoll, 1000);
  // остановили (и в шторке) — итог; запись без единой точки — тоже: окно скажет, а навигацию выключит «Закрыть»
  // (Грегори 2026-11-22: «после выключения трека навигация не выключается… записанные треки не появляются» —
  // пустая запись раньше пропадала молча)
  // в шторке «✕» — не сохранять (Грегори 2026-11-23): трек уже стёрт — убрать запись с карты и выключить навигацию
  } else if (recState.dropped && !recFinishing) recEnd(null);
  else if ((recState.saved || settings.get("tracks.rec.kind")) && !recReviewing && !recFinishing) recReview(false, true);
  else if (recPts.length) { recPts = []; recDraw(); }
  recShow();
}
document.addEventListener("visibilitychange", () => { if (!document.hidden) recPoll(); });
// «вне трассы» (Грегори 2026-11-20, горные лыжи): приложение само (и при погасшем экране, без сети) следит,
// не уехал ли лыжник с трасс, — звук, вибрация и «до трассы N м, на север». Трассы и подъёмники ему даём
// отсюда: вокруг места записи (первые точки) и снова, когда отъехали от прошлого места дальше 5 км (с устройства,
// если «Спуски» тут уже смотрели, иначе из сети). Старое приложение (без setSlopes) — без предупреждения
let slopesAt = null, slopesBusy = false;
async function recSlopes() {
  const last = recPts.findLast((p) => p);
  if (!rec()?.setSlopes || !last || slopesBusy || (slopesAt && Math.hypot((last[0] - slopesAt[0]) * Math.cos((last[1] * Math.PI) / 180), last[1] - slopesAt[1]) * 111320 < 5000)) return;
  slopesBusy = true;
  try {
    const { slopesNear } = await import("../layers/trails.js");
    const d = await slopesNear(last[0], last[1]);
    rec().setSlopes(JSON.stringify({ lines: d.lines, areas: d.areas }));
    if (!d.failed) slopesAt = last; // часть квадратов не скачалась — попробуем ещё раз со следующими точками
  } catch { /* без сети и без сохранённых трасс — спросим со следующими точками */ } finally { slopesBusy = false; }
}
// место записи — в название (район или посёлок у первой точки); без сети — без места
let placeBusy = false;
async function recPlace() {
  const p = recPts.find((x) => x);
  if (!p || placeBusy || settings.get("tracks.rec.place") != null) return;
  placeBusy = true;
  try {
    const j = await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=14&accept-language=ru&lat=${p[1].toFixed(4)}&lon=${p[0].toFixed(4)}`).then((r) => r.json());
    const a = j.address || {};
    settings.set("tracks.rec.place", a.quarter || a.neighbourhood || a.suburb || a.village || a.hamlet || a.town || a.city || a.municipality || "");
  } catch { /* */ } finally { placeBusy = false; }
}
// конец записи: t — сохранить в «Мои треки», null — выйти не сохраняя. Навигацию выключаем в обоих случаях;
// файл приложения стирается, только когда трек уже сохранён здесь
async function recEnd(t) {
  if (recFinishing) return;
  recFinishing = true;
  document.querySelector(".rec-kinds")?.remove();
  try {
    rec().stop();
    for (let i = 0; i < 50 && JSON.parse(rec().state()).on; i++) await new Promise((r) => setTimeout(r, 100));
    settings.set("tracks.rec.kind", null);
    settings.set("tracks.rec.place", null);
    emit("nav-switch", { on: false });
    recPts = [];
    slopesAt = null;
    recDraw();
    if (!t) { rec().clear(); return; }
    await T.load();
    Object.assign(t, { id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, file: "" });
    T.tracks.set(t.id, t);
    await cacheSet(`tracks/${t.id}`, t);
    T.index.push({ id: t.id, name: t.name, date: t.date, dist: stats(t).dist, kind: t.kind, note: "" });
    await cacheSet("tracks/index", T.index);
    rec().clear();
    if (!T.ctx) return;
    T.wire();
    if (!isOpen("tracks")) { T.panel.open(); setSearchMode(T.MODE); emit("module", { id: "content/tracks", on: true }); }
    await T.showOnMap(true);
    T.openTrack(t.id);
  } catch (err) { T.ctx?.status(`Трек не сохранён: ${err.message}`); } finally { recFinishing = false; recReviewing = false; recPoll(); }
}
// идущая запись на карте — линией цвета треков, видна и при закрытых «Моих треках»
function recDraw() {
  const map = T.ctx?.map;
  if (!map) return;
  const data = fc(recPts.length ? [{ type: "Feature", geometry: { type: "MultiLineString", coordinates: recSegs(recPts).map((s) => s.map((p) => [p[0], p[1]])) }, properties: {} }] : []);
  if (map.getSource("tracks-rec")) { map.getSource("tracks-rec").setData(data); return; }
  if (!recPts.length) return;
  // isStyleLoaded() ложно, пока догружаются плитки (после перелёта к 100 м при начале записи — долго), — но слои
  // добавлять уже можно; стиль ещё не пришёл совсем — линию поставит style.load
  try {
    map.addSource("tracks-rec", { type: "geojson", data });
    map.addLayer({ id: "tracks-rec-casing", type: "line", source: "tracks-rec", layout: { "line-join": "round", "line-cap": "round" }, paint: { "line-color": "#fff", "line-width": 7 } });
    map.addLayer({ id: "tracks-rec-line", type: "line", source: "tracks-rec", layout: { "line-join": "round", "line-cap": "round" }, paint: { "line-color": COLOR, "line-width": 4 } });
  } catch { /* стиль ещё не загружен */ }
}
// кнопка над «Навигацией»: не пишет — запись по подтверждению; пишет — светится, красная точка и время
function recShow() {
  if (recBtn) {
    const on = !!recState?.on, paused = on && recState.pausedAt > 0;
    recBtn.classList.toggle("on", on);
    recBtn.classList.toggle("paused", paused);
    recBtn.title = !on ? "Записать трек" : paused ? "Запись трека — пауза. Щелчок — продолжить или остановить" : "Идёт запись трека. Щелчок — пауза или остановить";
    recBtn.classList.toggle("off-piste", on && !paused && recState.off > 0);
    // время, км и наибольшая скорость в три строки (Грегори 2026-11-20) — внизу слева крупно, без подложки
    // (2026-11-24: «большие прозрачные цифры… при записи левее»; была белая плашка у кнопки)
    recHud.classList.toggle("off-piste", on && !paused && recState.off > 0);
    recHud.replaceChildren(...(on ? [h("b", "", recWhen(recState)), h("span", "", km(recState.dist)), ...(recState.max != null ? [h("span", "", recSpeed(recState))] : [])] : []));
  }
  if (isOpen("tracks") && !T.openId && T.panel.body.querySelector(".tk-rec")) T.panel.body.querySelector(".tk-rec").replaceWith(...recRows());
}
export function recInit(c) {
  if (recBtn || !rec() || !c?.map) return;
  T.ctx ||= c;
  recBtn = addMapButton(c.map, { title: "Записать трек", className: "rec-btn", html: mdi(REC_D, 32) });
  recHud = document.body.appendChild(h("div", "hud hud-rec"));
  recBtn.addEventListener("click", () => (recState?.on ? recStop() : recStart()));
  c.map.on("style.load", () => { if (c.map.getSource("tracks-rec")) return; const pts = recPts; recPts = []; recDraw(); recPts = pts; recDraw(); });
  if (isOpen("tracks") && !T.openId) T.renderList(); // список уже открыт — первой строкой запись
  recPoll();
}
// первая строка «Моих треков»: «Записать трек» или идущая запись с паузой и стопом
export function recRows() {
  if (!rec()) return [];
  const on = !!recState?.on, paused = on && recState.pausedAt > 0;
  const r = h(on ? "div" : "button", "tr-row tk-rec");
  const icon = h("span", "tr-icon tk-rec-icon");
  icon.innerHTML = mdi(REC_D);
  const text = h("span", "tr-row-text");
  text.append(h("span", "tr-row-title", !on ? "Записать трек" : paused ? "Запись — пауза" : "Идёт запись"),
    h("span", "tr-row-sub", on ? `${recWhen(recState)} · ${km(recState.dist)}${recState.max != null ? ` · ${recSpeed(recState)}` : ""}${!paused && recState.off > 0 ? ` · вне трассы, до трассы ${Math.round(recState.off)} м` : ""}` : "Пишется и при погасшем экране"));
  r.append(icon, text);
  if (!on) { r.addEventListener("click", recStart); return [r]; }
  const right = h("span", "tk-rec-btns");
  right.append(btn(mdi(paused ? PLAY_D : PAUSE_D, 20), paused ? "Продолжить запись" : "Пауза", () => { if (paused) rec().resume(); else rec().pause(); setTimeout(recPoll, 300); }),
    btn(mdi(STOP_D, 20), "Остановить запись", recStop));
  r.append(right);
  return [r];
}

// для проверки (tools/test.mjs подставляет свой AtlasTrack)
export const recDebug = () => ({ btn: !!recBtn, on: recBtn?.classList.contains("on"), time: recHud?.querySelector("b")?.textContent || "", pill: recHud?.innerText, pts: recPts.length,
  line: !!T.ctx?.map.getLayer("tracks-rec-line"), finishing: recFinishing, review: document.querySelector(".rec-review .rec-kinds-title")?.textContent || "", slopesAt, offPiste: recBtn?.classList.contains("off-piste"),
  sub: T.panel.body.querySelector(".tk-rec .tr-row-sub")?.textContent });
