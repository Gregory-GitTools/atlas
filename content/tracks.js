// Мои треки (Грегори, 2026-10-30: «Sports Tracker и WOO Sports… ни одна программа не позволяет
// редактировать трек; записать маршрут на телефон и потом его оформить»). Трек пишет любая программа
// на телефоне (в фоне, чего сайт не может), сюда он приходит файлом GPX или KML — выбором файла в
// столбике кнопки или перетаскиванием на карту — и хранится только на этом устройстве.
// Шаг 1: открыть и посмотреть — линия на карте, длина, время в пути, скорость, набор и сброс высоты,
// график высоты и скорости (водишь по нему — по треку бегает точка), сохранить файлом GPX, удалить.
// Шаг 2 (Грегори, 2026-10-30: «забыл остановить и уехал на машине»): края на графике выбирают кусок —
// оставить только его или вырезать, «Назад»; наибольшая скорость и высота, вид занятия, отрезки по км.
// Шаг 3: убрать выбросы GPS, разрезать в точке графика, склеить с другим треком, дорисовать по карте.
// Запись трека — в приложении Android (раздел «запись трека» ниже), и при погасшем экране.
// Дальше (ROADMAP): оформить — название, цвет, заметка, альбом, снимки на треке по времени
// Треки из альбомов (Грегори 2026-11-08: «сканировать папку с фото на наличие .GPX и хранить их с
// фотографиями»): GPX в папке со снимками остаётся там — «Мои альбомы» находят его при обходе и сообщают
// «album-tracks», здесь — только ссылка (раздел «Из альбомов», стрелка назад — в альбом). Правка пишется в
// сам файл, исходник — в «[Originals]» рядом (только при первой правке), «Вернуть трек как в файле» — из него
import { register } from "../core/modules.js";
import { sortButton, trackIcon, PLUS_D, GLOBE_D } from "../core/icons.js";
import { createPanel, isOpen, homeList } from "../core/panel.js";
import { emit, on } from "../core/events.js";
import { setSearchMode, searchMode } from "../core/search.js";
import { cacheGet, cacheSet, cacheDelete } from "../core/storage.js";
import { claimLayers, captureClicks, track as keepPopup } from "../core/popups.js";
import * as settings from "../core/settings.js";
import { openGalleryWith } from "../core/photo-strip.js";
import { countryAt } from "../core/borders.js";
import { flagUrl } from "../core/flags.js";
import { dirName } from "../core/forecast.js";
import { saveFile } from "../core/save-file.js";
import { COLOR, COLORS, clock, day, dec, hm, kindFromFile, km, meters, parseFile, stats } from "./track-file.js";
import { skiStats, splits, laps, mmss, chart, fmt, num, unit, nextUnit, resetUnits, unitChanged } from "./track-chart.js";
import { recSetup, recInit, recPoll, recRows, recDebug } from "./track-rec.js";
import { syncUp, syncDown, setToken, NeedToken, TOKEN_PAGE } from "./track-sync.js";

const svg = (d, size = 24) => `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="currentColor"><path d="${d}"/></svg>`;
// линия трека между двумя точками
const TRACK_D = "M6 3a3 3 0 0 0-1 5.83V12a4 4 0 0 0 4 4h6a2 2 0 0 1 2 2v.17A3 3 0 1 0 19 18a4 4 0 0 0-4-4H9a2 2 0 0 1-2-2V8.83A3 3 0 0 0 6 3zm0 2a1 1 0 1 1 0 2 1 1 0 0 1 0-2zm12 12a1 1 0 1 1 0 2 1 1 0 0 1 0-2z";
const ICON = trackIcon();
const ICON_SMALL = trackIcon(18);
const OPEN_ICON = svg(PLUS_D);
const BACK = svg("M20 11H7.83l5.59-5.59L12 4l-8 8 8 8 1.41-1.41L7.83 13H20v-2z", 20);
const SAVE = svg("M19 9h-4V3H9v6H5l7 7 7-7zM5 18v2h14v-2H5z", 20);
const UNDO = svg("M12.5 8c-2.65 0-5.05.99-6.9 2.6L2 7v9h9l-3.62-3.62A7.95 7.95 0 0 1 12.5 10c3.54 0 6.55 2.31 7.6 5.5l2.37-.78C21.08 10.53 17.15 8 12.5 8z", 20);
const OPEN = svg("M20 6h-8l-2-2H4c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V8c0-1.1-.9-2-2-2zm0 12H4V8h16v10z", 18);
// альбом — стопка снимков, как у «Моих альбомов»
const COPY = svg("M16 1H4c-1.1 0-2 .9-2 2v14h2V3h12V1zm3 4H8c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h11c1.1 0 2-.9 2-2V7c0-1.1-.9-2-2-2zm0 16H8V7h11v14z", 18);
const ALBUM_D = "M22 16V4c0-1.1-.9-2-2-2H8c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2zm-11-4 2.03 2.71L16 11l4 5H8l3-4zM2 6v14c0 1.1.9 2 2 2h14v-2H4V6H2z";
const DELETE = svg("M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z", 20);
// правка трека: линия с краями; оранжевое — выбранное, серое пунктиром — то, что уберётся
const toolIcon = (inner) => `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke-linecap="round">${inner}</svg>`;
const TRIM = toolIcon('<path d="M1.5 12h3M19.5 12h3" stroke="#9aa0a6" stroke-width="2" stroke-dasharray="1.5 2.5"/><path d="M6 12h12" stroke="#ff6d00" stroke-width="3"/><path d="M6 6v12M18 6v12" stroke="currentColor" stroke-width="2"/>');
const CUT = toolIcon('<path d="M1.5 12H6M18 12h4.5" stroke="#3949ab" stroke-width="3"/><path d="M6 6v12M18 6v12" stroke="currentColor" stroke-width="2"/><path d="M9.5 9.5l5 5M14.5 9.5l-5 5" stroke="#ff6d00" stroke-width="2.2"/>');
const ZOOM = toolIcon('<circle cx="10" cy="10" r="6" stroke="currentColor" stroke-width="2"/><path d="M14.5 14.5L20 20M7.5 10h5M10 7.5v5" stroke="currentColor" stroke-width="2"/>');
const WHOLE = toolIcon('<path d="M2 12h20M5 9l-3 3 3 3M19 9l3 3-3 3" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>');
const SPIKES = toolIcon('<path d="M2 16l5-2 3-11 3 13 4-2 5 1" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><circle cx="10" cy="4" r="2.6" fill="#e53935"/>');
const SPLIT = toolIcon('<path d="M2 12h7M15 12h7" stroke="#3949ab" stroke-width="3"/><path d="M12 4v16" stroke="#ff6d00" stroke-width="2" stroke-dasharray="2 2.5"/>');
const MERGE = toolIcon('<path d="M2 8h6l4 4M2 16h6l4-4h10" stroke="#3949ab" stroke-width="2.5" stroke-linejoin="round"/>');
const DRAW = toolIcon('<path d="M3 21l3.5-1 11-11-2.5-2.5-11 11L3 21z" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M14 5.5l2.5-2.5 2.5 2.5L16.5 8" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>');
const SEL_COLOR = "#ff6d00"; // выбранный кусок
// цвет — у вида активности (Грегори 2026-12-29: «выбранный цвет для активности должен передаваться всем активностям
// этого типа»): выбрали цвет у трека с видом — он у всех треков этого вида, и у новых; без вида — свой у трека
const kindColor = (kind) => (kind && settings.get("tracks.kindColors")?.[kind]) || null;
const colorOf = (t) => kindColor(t?.kind) || t?.color || COLOR;
export { parseFile };

// ---------- хранение: только на устройстве ----------
let index = []; // [{ id, name, date, dist }] — список без точек
const tracks = new Map(); // id → трек с точками (прочитанные)
let ctx = null, loading = null;
const saveIndex = () => cacheSet("tracks/index", index).catch(() => {});
async function getTrack(id) {
  if (!tracks.has(id)) {
    const e = fromAlbum(id);
    const t = e ? await readAlbumTrack(e).catch(() => null) : await cacheGet(`tracks/${id}`).catch(() => null);
    if (t) tracks.set(id, t);
  }
  return tracks.get(id) || null;
}

// ---------- треки из альбомов ----------
let albumIndex = []; // [{ key, name, file, handle, dir, root, albumId, albumTitle }] — от «Моих альбомов»
let albumsAsked = false;
const ORIGINALS = "[Originals]";
const fromAlbum = (id) => albumIndex.find((e) => e.key === id);
const backupOf = async (e) => { try { return await (await (await e.dir.getDirectoryHandle(ORIGINALS)).getFileHandle(e.file)).getFile(); } catch { return null; } };
async function readAlbumTrack(e) {
  const t = Object.assign(parseFile(e.file, await (await e.handle.getFile()).text()), { id: e.key, album: e });
  const b = await backupOf(e);
  if (b) try { t.orig = parseFile(e.file, await b.text()).segs; } catch { /* исходник не читается — без «Вернуть» */ }
  return t;
}
async function canWrite(e) {
  const mode = { mode: "readwrite" };
  if (await e.root.queryPermission(mode) !== "granted" && await e.root.requestPermission(mode) !== "granted") throw new Error("нет разрешения на запись в папку");
}
// правка — в файл: после затишья, по одной записи за раз; исходник — в «[Originals]» перед первой
let writes = Promise.resolve();
const later = new Map();
function writeLater(t) {
  clearTimeout(later.get(t.id));
  later.set(t.id, setTimeout(() => { later.delete(t.id); writes = writes.then(() => writeAlbum(t)); }, 400));
}
async function writeAlbum(t) {
  const e = t.album;
  try {
    await canWrite(e);
    if (!(await backupOf(e))) {
      const src = await e.handle.getFile();
      const w = await (await (await e.dir.getDirectoryHandle(ORIGINALS, { create: true })).getFileHandle(e.file, { create: true })).createWritable();
      await w.write(src);
      await w.close();
    }
    const w = await e.handle.createWritable();
    await w.write(toGpx(t));
    await w.close();
  } catch (err) { ctx?.status(`Трек не записан в папку: ${err.message}`); }
}
// «Вернуть трек как в файле» — исходник из «[Originals]» на место, копия убрана
async function restoreAlbum(t) {
  const e = t.album;
  clearTimeout(later.get(t.id));
  later.delete(t.id);
  await writes;
  const b = await backupOf(e);
  if (!b) return;
  try {
    await canWrite(e);
    const w = await e.handle.createWritable();
    await w.write(b);
    await w.close();
    await (await e.dir.getDirectoryHandle(ORIGINALS)).removeEntry(e.file);
  } catch (err) { ctx?.status(`Трек не вернулся: ${err.message}`); return; }
  tracks.delete(t.id);
  history.delete(t.id);
}
// «Мои альбомы» нашли треки в папках (обошли заново — ссылки свежие, прочитанное остаётся)
on("album-tracks", (list) => {
  albumIndex = list;
  for (const e of list) { const t = tracks.get(e.key); if (t) t.album = e; }
  if (!shown) return;
  showOnMap(true).then(() => { if (isOpen("tracks") && !openId) renderList(); });
});
// альбом: «Трек «…»» — этот трек (стрелка в нём — ко всем трекам, как всегда)
on("track-open", async ({ key, ctx: c }) => {
  ctx = c;
  wire();
  await load();
  panel.open();
  setSearchMode(MODE);
  emit("module", { id: "content/tracks", on: true });
  await showOnMap(true);
  openTrack(key);
}, { replay: false });
// альбом — его папки или снимка на треке (стрелка в нём — к своему списку, как всегда)
const toAlbum = (id, title) => emit("album-open", { id, title, ctx });
const load = () => (loading ??= cacheGet("tracks/index").then((x) => { index = x || []; }).catch(() => {}));

async function addFiles(files) {
  await load();
  const added = [];
  for (const f of files) {
    if (!/\.(gpx|kml)$/i.test(f.name)) { ctx?.status(`«${f.name}» — не трек (нужен файл GPX или KML)`); continue; }
    try {
      const t = parseFile(f.name, await f.text());
      tracks.set(t.id, t);
      await cacheSet(`tracks/${t.id}`, t);
      index.push({ id: t.id, name: t.name, date: t.date, ...brief(t), kind: t.kind, note: t.note || "" });
      added.push(t);
    } catch (err) { ctx?.status(`«${f.name}»: ${err.message}`); }
  }
  if (!added.length) return;
  saveIndex();
  showOnMap(true);
  openTrack(added[added.length - 1].id);
  setTimeout(() => ctx?.status(""), 4000);
}

// страна трека — по первой точке (core/borders.js), узнаётся один раз: свои — в списке, из альбомов — до перезапуска
const albumCountry = new Map();
let locating = false;
async function locateTracks() {
  if (locating) return;
  locating = true;
  let found = false;
  try {
    for (const x of [...index.filter((x) => x.country === undefined), ...albumIndex.filter((e) => !albumCountry.has(e.key))]) {
      const own = "id" in x, t = await getTrack(own ? x.id : x.key), p = t?.segs.flat()[0];
      const c = p ? await countryAt([p[0], p[1]]) : null;
      if (c === undefined) break; // границы не загрузились — в другой раз
      if (own) x.country = c; else albumCountry.set(x.key, c);
      found = true;
    }
  } finally { locating = false; }
  if (found) { saveIndex(); if (isOpen("tracks") && !openId && grouped) renderList(); }
}
async function removeTrack(id) {
  index = index.filter((x) => x.id !== id);
  tracks.delete(id);
  saveIndex();
  await cacheDelete(`tracks/${id}`).catch(() => {});
  openId = null;
  draw();
  renderList();
}

// вид — словом, которое понимают и другие программы (и kindFromFile), цвет — в своём расширении
const KIND_WORD = { walk: "walking", hike: "hiking", run: "running", bike: "cycling", kite: "kitesurfing", surf: "surfing", xc: "cross country skiing",
  ski: "skiing", boat: "boating", car: "driving" };
function toGpx(t) {
  const esc = (s) => String(s).replace(/[<>&"]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;" }[c]));
  const pt = ([lon, lat, ele, time]) => `<trkpt lat="${lat}" lon="${lon}">${ele != null ? `<ele>${ele}</ele>` : ""}${time ? `<time>${new Date(time).toISOString()}</time>` : ""}</trkpt>`;
  return `<?xml version="1.0" encoding="UTF-8"?>\n<gpx xmlns="http://www.topografix.com/GPX/1/1" xmlns:atlas="https://gregory-gittools.github.io/atlas" version="1.1" creator="Atlas">`
    + `<metadata><name>${esc(t.name)}</name>${colorOf(t) !== COLOR ? `<extensions><atlas:color>${colorOf(t)}</atlas:color></extensions>` : ""}</metadata>`
    + `<trk><name>${esc(t.name)}</name>${t.note ? `<desc>${esc(t.note)}</desc>` : ""}${KIND_WORD[t.kind] ? `<type>${KIND_WORD[t.kind]}</type>` : ""}`
    + t.segs.map((s) => `<trkseg>${s.map(pt).join("")}</trkseg>`).join("") + "</trk></gpx>\n";
}
let lastExport = ""; // для проверки
async function exportAll() {
  const all = (await Promise.all([...index.map((x) => x.id), ...albumIndex.map((e) => e.key)].map((id) => getTrack(id)))).filter(Boolean);
  if (!all.length) return;
  const trk = all.map((t) => toGpx(t).match(/<trk>[\s\S]*<\/trk>/)[0]).join("\n");
  lastExport = `<?xml version="1.0" encoding="UTF-8"?>\n<gpx xmlns="http://www.topografix.com/GPX/1/1" version="1.1" creator="Atlas"><metadata><name>Atlas — Мои треки</name></metadata>\n${trk}\n</gpx>\n`;
  saveFile("Atlas — Мои треки.gpx", lastExport, "application/gpx+xml");
}
function download(t) {
  saveFile(`${t.name.replace(/[\\/:*?"<>|]+/g, "_")}.gpx`, toGpx(t), "application/gpx+xml");
}

// выбор файла: на телефоне — системное окно файлов (туда Sports Tracker сохраняет выгрузку)
const input = Object.assign(document.createElement("input"), { type: "file", multiple: true, accept: ".gpx,.kml,application/gpx+xml,application/vnd.google-earth.kml+xml", hidden: true });
input.addEventListener("change", () => { const files = [...input.files]; input.value = ""; addFiles(files); });
document.body.append(input);
// перетаскивание файла на карту
addEventListener("dragover", (e) => { if ([...(e.dataTransfer?.items || [])].some((i) => i.kind === "file")) e.preventDefault(); });
addEventListener("drop", (e) => {
  const files = [...(e.dataTransfer?.files || [])].filter((f) => /\.(gpx|kml)$/i.test(f.name));
  if (!files.length) return;
  e.preventDefault();
  if (!isOpen("tracks")) { panel.open(); setSearchMode(MODE); emit("module", { id: "content/tracks", on: true }); }
  addFiles(files);
});

// ---------- карта: все треки тонко, открытый — толще, начало и конец ----------
let shown = false, openId = null, hoverPt = null;
const showPt = (pt) => { hoverPt = pt; draw(); };
let selPiece = null; // выбранный на графике кусок открытого трека — на карте ярче
let spikePts = []; // выбросы GPS открытого трека — красные точки
let liftPieces = null; // подъёмники открытого трека (горные лыжи) — серым пунктиром
let trackPhotos = []; // фото на открытом треке: { id, pt: [lon, lat], d (м от начала), t, open, thumb }
let photoPick = null; // выбранный в ленте снимок (второе нажатие — галерея)
const fc = (features) => ({ type: "FeatureCollection", features });
const line = (t, open) => ({ type: "Feature", geometry: { type: "MultiLineString", coordinates: t.segs.map((s) => s.map((p) => [p[0], p[1]])) },
  properties: { id: t.id, open: open ? 1 : 0, color: colorOf(t) } });
function lineData() {
  return fc([...index.map((x) => x.id), ...albumIndex.map((e) => e.key)].map((id) => tracks.get(id)).filter(Boolean).map((t) => line(t, t.id === openId)));
}
function endsData() {
  const t = openId && tracks.get(openId);
  if (!t) return fc([]);
  const all = t.segs.flat();
  const f = (p, kind) => ({ type: "Feature", geometry: { type: "Point", coordinates: [p[0], p[1]] }, properties: { kind } });
  return fc([f(all[0], "start"), f(all[all.length - 1], "end"), ...spikePts.map((p) => f(p, "spike")), ...(hoverPt ? [f(hoverPt, "here")] : [])]);
}
const selData = () => fc(selPiece ? [{ type: "Feature", geometry: { type: "MultiLineString", coordinates: selPiece.map((s) => s.map((p) => [p[0], p[1]])) }, properties: {} }] : []);
const liftData = () => fc(liftPieces ? [{ type: "Feature", geometry: { type: "MultiLineString", coordinates: liftPieces.map((s) => s.map((p) => [p[0], p[1]])) }, properties: {} }] : []);
const photoData = () => fc(trackPhotos.map((x) => ({ type: "Feature", geometry: { type: "Point", coordinates: x.pt },
  properties: { id: x.id, on: x.id === photoPick ? 1 : 0, img: thumbImgs.get(x.id)?.name || "" } })));
const LAYERS = ["tracks-casing", "tracks-line", "tracks-lift", "tracks-sel", "tracks-photos", "tracks-ends", "tracks-photo-thumbs"];
// крупно (от 14) — миниатюры снимков в белой рамке, как в «Моих альбомах» (Грегори 2026-11-27: «И фотки на карту поставим»)
const THUMB_ZOOM = 14, MAP_THUMB = 88;
const thumbImgs = new Map(); // id снимка → { name, data } (null — делается или не вышла)
let thumbN = 0; // имена картинок по порядку (Грегори 2026-12-27: по размеру thumbImgs у всех одновременных было одно имя — одна картинка на всех)
async function mapThumb(x) {
  if (thumbImgs.has(x.id)) return;
  thumbImgs.set(x.id, null);
  try {
    const u = await x.thumb();
    if (!u) return;
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.src = u;
    await img.decode();
    const side = Math.min(img.naturalWidth, img.naturalHeight), sx = (img.naturalWidth - side) / 2, sy = (img.naturalHeight - side) / 2, b = 3;
    const m = Object.assign(document.createElement("canvas"), { width: MAP_THUMB, height: MAP_THUMB }).getContext("2d");
    m.beginPath(); m.roundRect(0, 0, MAP_THUMB, MAP_THUMB, 12); m.fillStyle = "#fff"; m.fill();
    m.beginPath(); m.roundRect(b, b, MAP_THUMB - 2 * b, MAP_THUMB - 2 * b, 12 - b); m.clip();
    m.drawImage(img, sx, sy, side, side, b, b, MAP_THUMB - 2 * b, MAP_THUMB - 2 * b);
    thumbImgs.set(x.id, { name: `tk-photo-${++thumbN}`, data: m.getImageData(0, 0, MAP_THUMB, MAP_THUMB) });
    addThumbs();
    draw();
  } catch { /* картинка не читается (чужой адрес) — остаётся кружок */ }
}
function addThumbs() {
  if (!shown || !ctx) return;
  for (const v of thumbImgs.values()) if (v && !ctx.map.hasImage(v.name)) try { ctx.map.addImage(v.name, v.data, { pixelRatio: 2 }); } catch { /* стиль меняется */ }
}
function addLayers() {
  const map = ctx.map;
  if (!map.getSource("tracks")) map.addSource("tracks", { type: "geojson", data: lineData() });
  if (!map.getSource("tracks-ends")) map.addSource("tracks-ends", { type: "geojson", data: endsData() });
  if (!map.getSource("tracks-sel")) map.addSource("tracks-sel", { type: "geojson", data: selData() });
  if (!map.getSource("tracks-lift")) map.addSource("tracks-lift", { type: "geojson", data: liftData() });
  if (!map.getSource("tracks-photos")) map.addSource("tracks-photos", { type: "geojson", data: photoData() });
  if (!map.getLayer("tracks-casing")) map.addLayer({ id: "tracks-casing", type: "line", source: "tracks", filter: ["==", ["get", "open"], 1],
    layout: { "line-join": "round", "line-cap": "round" }, paint: { "line-color": "#fff", "line-width": 7 } });
  if (!map.getLayer("tracks-line")) map.addLayer({ id: "tracks-line", type: "line", source: "tracks",
    layout: { "line-join": "round", "line-cap": "round" },
    paint: { "line-color": ["get", "color"], "line-width": ["case", ["==", ["get", "open"], 1], 4, 2.5], "line-opacity": ["case", ["==", ["get", "open"], 1], 1, 0.55] } });
  if (!map.getLayer("tracks-lift")) map.addLayer({ id: "tracks-lift", type: "line", source: "tracks-lift",
    paint: { "line-color": "#fff", "line-width": 2.5, "line-dasharray": [2, 2] } });
  if (!map.getLayer("tracks-sel")) map.addLayer({ id: "tracks-sel", type: "line", source: "tracks-sel",
    layout: { "line-join": "round", "line-cap": "round" }, paint: { "line-color": SEL_COLOR, "line-width": 5 } });
  // фото на треке — белые кружки в фиолетовой кайме (цвет «Моих альбомов»), выбранный крупнее
  if (!map.getLayer("tracks-photos")) map.addLayer({ id: "tracks-photos", type: "circle", source: "tracks-photos",
    paint: { "circle-radius": ["case", ["==", ["get", "on"], 1], 8, 5.5], "circle-color": "#fff", "circle-stroke-color": "#7c4dff", "circle-stroke-width": ["case", ["==", ["get", "on"], 1], 4, 3] } });
  // начало — зелёная точка, конец — красная, точка с графика — белая в цвет трека
  addThumbs();
  if (!map.getLayer("tracks-photo-thumbs")) map.addLayer({ id: "tracks-photo-thumbs", type: "symbol", source: "tracks-photos", minzoom: THUMB_ZOOM, filter: ["!=", ["get", "img"], ""],
    layout: { "icon-image": ["get", "img"], "icon-padding": 2, "icon-allow-overlap": true, "symbol-sort-key": ["get", "on"] } });
  if (!map.getLayer("tracks-ends")) map.addLayer({ id: "tracks-ends", type: "circle", source: "tracks-ends",
    paint: { "circle-radius": ["match", ["get", "kind"], "here", 7, "spike", 5, 6],
      "circle-color": ["match", ["get", "kind"], "start", "#43a047", "end", "#e53935", "spike", "#e53935", "#fff"],
      "circle-stroke-color": ["match", ["get", "kind"], "here", COLOR, "#fff"], "circle-stroke-width": ["match", ["get", "kind"], "here", 3, 2] } });
  claimLayers("tracks-line", "tracks-photos", "tracks-photo-thumbs");
}
function draw() {
  if (!shown || !ctx) return;
  ctx.map.getSource("tracks")?.setData(lineData());
  ctx.map.getSource("tracks-ends")?.setData(endsData());
  ctx.map.getSource("tracks-sel")?.setData(selData());
  ctx.map.getSource("tracks-lift")?.setData(liftData());
  ctx.map.getSource("tracks-photos")?.setData(photoData());
}
async function showOnMap(on) {
  if (!ctx) return;
  if (on) {
    await load();
    await Promise.all([...index.map((x) => x.id), ...albumIndex.map((e) => e.key)].map((id) => getTrack(id)));
    shown = true;
    addLayers();
    draw();
    return;
  }
  shown = false;
  for (const id of [...LAYERS].reverse()) if (ctx.map.getLayer(id)) ctx.map.removeLayer(id);
  for (const id of ["tracks", "tracks-ends", "tracks-sel", "tracks-lift", "tracks-photos"]) if (ctx.map.getSource(id)) ctx.map.removeSource(id);
}
// открыли трек — он весь на экране; короткий — не ближе шкалы «50 м» (Грегори 2026-11-22). Навигация включена —
// карта за мной не уходит (nav-look), иначе она сразу возвращалась ко мне и приближения не было видно
function fit(t) {
  const all = t.segs.flat(), lng = all.map((p) => p[0]), lat = all.map((p) => p[1]);
  const phone = innerWidth <= 600;
  emit("nav-look");
  ctx.map.fitBounds([[Math.min(...lng), Math.min(...lat)], [Math.max(...lng), Math.max(...lat)]],
    { padding: phone ? { top: innerHeight * 0.6, bottom: 110, left: 30, right: 30 } : { top: 80, bottom: 110, left: 440, right: 90 }, maxZoom: 18, pitch: 0, duration: 1500 });
}

// ---------- панель ----------
const panel = createPanel({ id: "tracks", title: "Мои треки", icon: trackIcon(18), side: "left" });
const h = (tag, cls, text) => Object.assign(document.createElement(tag), { className: cls || "", textContent: text || "" });
const btn = (icon, title, fn) => { const b = h("button", "pb-btn"); b.innerHTML = icon; b.title = title; b.addEventListener("click", fn); return b; };
let searchText = "";
// шапка списка — как у «Куда» (Грегори 2026-11-22): группировка по странам, импорт, экспорт; свернуть и закрыть —
// у окна. В открытом треке их нет: там слева — его вид активности (долгое нажатие — сменить)
const IMPORT_D = "M9 16h6v-6h4l-7-7-7 7h4v6zm-4 2h14v2H5v-2z";
const EXPORT_D = "M19 9h-4V3H9v6H5l7 7 7-7zM5 18v2h14v-2H5z";
const CLEAR_X = '<svg viewBox="0 0 24 24" width="22" height="22"><path d="M6 6l12 12M18 6 6 18" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>';
let grouped = settings.get("tracks.grouped") === true, inCountry = null;
const groupBtn = panel.addButton(svg(GLOBE_D), "Сгруппировать по странам", () => { grouped = !grouped; settings.set("tracks.grouped", grouped || null); inCountry = null; renderList(); });
// порядок по дате — рядом с группировкой (Грегори 2026-11-26: «сортировка от последней даты и наоборот»)
let oldFirst = settings.get("tracks.oldFirst") === true;
const sortBtn = panel.addButton("", "", () => { oldFirst = !oldFirst; settings.set("tracks.oldFirst", oldFirst || null); sortButton(sortBtn, oldFirst); renderList(); });
sortButton(sortBtn, oldFirst);
// без даты — всегда в конце
const byDate = (a, b) => (oldFirst ? (a || Infinity) - (b || Infinity) : (b || 0) - (a || 0));
const importBtn = panel.addButton(svg(IMPORT_D), "Импорт (GPX, KML)", () => input.click());
const exportBtn = panel.addButton(svg(EXPORT_D), "Экспорт всех треков (GPX)", () => exportAll());
// перенос на другое устройство — через свой закрытый GitHub (content/track-sync.js): строками в конце списка
// (в шапке им места нет — на телефоне название окна сжималось в ноль)
const CLOUD = "M19.35 10.04A7.49 7.49 0 0 0 12 4C9.11 4 6.6 5.64 5.35 8.04A5.994 5.994 0 0 0 0 14c0 3.31 2.69 6 6 6h13c2.76 0 5-2.24 5-5 0-2.64-2.05-4.78-4.65-4.96z";
const say = (t) => { ctx?.status(t); if (!/…$/.test(t)) setTimeout(() => ctx?.status(""), 5000); };
let syncing = false;
const sync = (job) => async () => {
  if (syncing) return;
  syncing = true;
  try { await load(); await job(); }
  catch (e) { if (e instanceof NeedToken) tokenForm(job, e.message === "again"); else throw e; }
  finally { syncing = false; }
};
// ключ GitHub — полем в конце списка, на месте строк «Сохранить», «Скачать»; сохранили — то же действие сразу
function tokenForm(job, again) {
  const box = panel.body.querySelector(".tk-sync");
  if (!box) return;
  const form = h("div", "tk-token");
  form.append(h("div", "pb-sub", again ? "GitHub не принял ключ — нужен новый" : "Ключ GitHub — один раз на этом устройстве"));
  const page = Object.assign(h("a", "tk-token-page", "1. Открыть страницу ключа на GitHub"), { href: TOKEN_PAGE, target: "_blank", rel: "noopener" });
  const steps = Object.assign(h("ol", "tk-token-steps"), { start: 2 });
  for (const t of ["Token name — Atlas и имя устройства", "Expiration — No expiration", "Repository access — Only select repositories → atlas-tracks",
    "Permissions → Contents → Read and write", "Generate token, скопировать ключ (github_pat_…) и вставить ниже"]) steps.append(h("li", "", t));
  const input = Object.assign(h("input", "tk-name tk-token-input"), { type: "password", placeholder: "Вставьте ключ сюда", autocomplete: "off", spellcheck: false });
  const row = h("div", "tk-token-row");
  const cancel = Object.assign(h("button", "tk-token-btn", "Отмена"), { type: "button" });
  const ok = Object.assign(h("button", "tk-token-btn tk-token-ok", "Сохранить ключ"), { type: "button" });
  row.append(cancel, ok);
  form.append(page, steps, input, row);
  box.replaceChildren(form);
  const done = async () => {
    if (!input.value.trim()) { input.focus(); return; }
    await setToken(input.value);
    box.replaceChildren(syncRows());
    sync(job)();
  };
  ok.addEventListener("click", done);
  input.addEventListener("keydown", (e) => { if (e.key === "Enter") done(); });
  cancel.addEventListener("click", () => box.replaceChildren(syncRows()));
  form.scrollIntoView({ block: "nearest" });
}
const syncUpNow = sync(async () => {
  const own = (await Promise.all(index.map(async (entry) => ({ entry, track: await getTrack(entry.id) })))).filter((x) => x.track && !x.track.album);
  // своих треков нет — и ключ не нужен (Грегори 2026-12-29: на пустом устройстве «поле для ключа не вижу» — был ключ,
  // и мелькнуло «на GitHub уже всё есть»); треки с другого устройства — «Скачать с GitHub»
  if (!own.length) { say("На этом устройстве своих треков нет — сохранять нечего. Треки с другого устройства — «Скачать с GitHub»"); return; }
  await syncUp(own, say);
});
const syncDownNow = sync(async () => {
  const n = await syncDown((id) => index.some((x) => x.id === id), async ({ entry, track }, isNew) => {
    tracks.set(track.id, track);
    history.delete(track.id);
    await cacheSet(`tracks/${track.id}`, track);
    const x = { ...entry, id: track.id };
    if (isNew) index.push(x); else Object.assign(index.find((y) => y.id === track.id), x);
  }, say);
  if (!n) return;
  saveIndex();
  if (shown) draw();
  if (isOpen("tracks") && !openId) renderList();
});
const syncBox = () => { const b = h("div", "tk-sync"); b.append(syncRows()); return b; };
const syncRows = () => homeList([
  { id: "up", title: "Сохранить на GitHub", icon: svg(`${CLOUD}M14 13v4h-4v-4H7l5-5 5 5h-3z`, 20), hint: "Свои треки этого устройства — в ваш закрытый репозиторий atlas-tracks" },
  { id: "down", title: "Скачать с GitHub", icon: svg(`${CLOUD}M17 13l-5 5-5-5h3V9h4v4h3z`, 20), hint: "Треки с других устройств — сюда; здесь ничего не удаляется" },
], (id) => (id === "up" ? syncUpNow : syncDownNow)());
const listButtons = (on) => {
  for (const b of [groupBtn, sortBtn, importBtn, exportBtn]) b.hidden = !on;
  groupBtn.classList.toggle("on", grouped);
  groupBtn.title = grouped ? "Разгруппировать" : "Сгруппировать по странам";
};

// ---------- запись трека (только приложение Android) — content/track-rec.js ----------
// первой строкой — «+ Открыть трек…», такой же строкой, как «+ Добавить папку» у альбомов
const openButton = () => homeList([{ id: "open", title: "Открыть трек…", icon: OPEN_ICON,
  hint: "GPX или KML — выгрузка из Sports Tracker, Strava, часов. Можно просто перетащить файл на карту" }], () => input.click());

// строка списка (Грегори 2026-12-26): «дата время вид, место» — без тире; ниже — длительность чч:мм, расстояние,
// наибольшая скорость
function listTitle(name, kind) {
  const p = nameParts(name), k = kindOf(p.kind || kind)?.[1].toLowerCase();
  return [p.date, [k, p.place].filter(Boolean).join(", ")].filter(Boolean).join(" ");
}
const hhmm = (ms) => `${Math.floor(ms / 3600000)}:${String(Math.floor(ms / 60000) % 60).padStart(2, "0")}`;
// и погода (Грегори 2026-12-27): «27 °C, СЗ 4,9 м/с, —» — без осадков прочерк
const listSub = (x) => [x.total && hhmm(x.total), x.dist != null && km(x.dist), x.max && `${dec(x.max, 1)} км/ч`,
  x.weather && `${deg(x.weather.temp)}, ${dirName(x.weather.dir)} ${dec(x.weather.wind, 1)} м/с, ${x.weather.rain >= 0.05 ? `${dec(x.weather.rain, 1)} мм` : "—"}`].filter(Boolean);

// список — по годам и месяцам всегда (Грегори 2026-12-29: «в любом случае, даже если группируется по странам»):
// год — строкой, под ним месяцы; по порядку списка (новые или старые сверху), без даты — в конце. Год и месяц
// сворачиваются (стрелка, число треков; «чуть подсвети»), сверху — «Свернуть все» / «Развернуть все»; свёрнутое
// помнится (tracks.shut: «2026», «2026-11», у «Из альбомов» — с «a:»)
const MONTHS = ["Январь", "Февраль", "Март", "Апрель", "Май", "Июнь", "Июль", "Август", "Сентябрь", "Октябрь", "Ноябрь", "Декабрь"];
const CHEVRON = svg("M8.59 16.59 13.17 12 8.59 7.41 10 6l6 6-6 6z", 20);
let shut = new Set(settings.get("tracks.shut") || []);
const saveShut = () => settings.set("tracks.shut", shut.size ? [...shut] : null);
const ymKeys = (date, pre) => {
  const d = date ? new Date(date) : null;
  return d ? [`${pre}${d.getFullYear()}`, `${pre}${d.getFullYear()}-${d.getMonth() + 1}`] : [`${pre}none`, null];
};
// шапки годов и месяцев в nodes; вернёт для трека — свёрнут ли он
function monthHeads(nodes, dates, pre = "") {
  const n = new Map();
  for (const d of dates) for (const k of ymKeys(d, pre)) if (k) n.set(k, (n.get(k) || 0) + 1);
  let year, month;
  const head = (cls, key, label) => {
    const b = h("button", `tk-group ${cls}${shut.has(key) ? " shut" : ""}`);
    b.type = "button";
    b.dataset.key = key;
    b.innerHTML = `<span></span><span class="tk-group-n"></span>${CHEVRON}`;
    b.firstChild.textContent = label;
    b.children[1].textContent = String(n.get(key));
    b.title = shut.has(key) ? "Развернуть" : "Свернуть";
    b.addEventListener("click", () => { if (shut.has(key)) shut.delete(key); else shut.add(key); saveShut(); renderList(); });
    nodes.push(b);
  };
  return (date) => {
    const d = date ? new Date(date) : null, [yk, mk] = ymKeys(date, pre);
    if (yk !== year) { year = yk; month = undefined; head("tk-year", yk, d ? String(d.getFullYear()) : "Без даты"); }
    if (shut.has(yk)) return true;
    if (mk && mk !== month) { month = mk; head("tk-month", mk, MONTHS[d.getMonth()]); }
    return !!mk && shut.has(mk);
  };
}
// «Свернуть все» — все годы; «Развернуть все» — всё
function shutAllButton(keys) {
  const all = keys.length && keys.every((k) => shut.has(k));
  const b = h("button", "text-btn tk-shut-all", all ? "Развернуть все" : "Свернуть все");
  b.type = "button";
  b.addEventListener("click", () => { shut = all ? new Set() : new Set([...shut, ...keys]); saveShut(); renderList(); });
  return b;
}

function renderList(query = searchText) {
  stopDrawing();
  trackPhotos = []; photoPick = null;
  spikePts = [];
  liftPieces = null;
  openId = null;
  hoverPt = null;
  selPiece = null;
  searchText = query;
  draw();
  const q = query.toLowerCase();
  let list = index.filter((x) => !q || [x.name, day(x.date), x.note].join(" ").toLowerCase().includes(q)).sort((a, b) => byDate(a.date, b.date));
  panel.setTitle(q ? "Найденные треки" : "Мои треки");
  panel.setIcon();
  listButtons(true);
  // «Открыть трек…» убрана (Грегори 2026-11-09: «убираем… с меню треков указания на папку», «закомментируй»):
  // треки — из папок со снимками; файл можно и перетащить на карту
  const nodes = [/* openButton() */ ...recRows()];
  let inAlbums = albumIndex.filter((e) => !q || [e.name, e.albumTitle, tracks.get(e.key)?.note].join(" ").toLowerCase().includes(q))
    .sort((a, b) => byDate(tracks.get(a.key)?.date, tracks.get(b.key)?.date));
  // по странам: сначала страны с флажками и числом треков, в стране — её треки; набирают текст — без стран
  if (grouped && !q && (list.length || inAlbums.length)) {
    locateTracks();
    const by = new Map();
    for (const c of [...list.map((x) => x.country), ...inAlbums.map((e) => albumCountry.get(e.key))]) {
      const name = c?.name || "Без страны";
      by.set(name, { n: (by.get(name)?.n || 0) + 1, iso: by.get(name)?.iso || c?.iso || "" });
    }
    if (inCountry && !by.has(inCountry)) inCountry = null;
    if (!inCountry) {
      for (const [name, { n, iso }] of [...by].sort((x, y) => (y[0] === "Без страны") - (x[0] === "Без страны") || x[0].localeCompare(y[0], "ru"))) {
        const r = h("button", "tr-row tk-country");
        const icon = h("span", "tr-icon");
        icon.innerHTML = iso ? `<img class="history-flag" alt="" src="${flagUrl(iso)}">` : svg(GLOBE_D, 20);
        const text = h("span", "tr-row-text");
        text.append(h("span", "tr-row-title", `${name} (${n})`));
        r.append(icon, text);
        r.addEventListener("click", () => { inCountry = name; renderList(); });
        nodes.push(r);
      }
      panel.body.replaceChildren(...nodes, syncBox());
      return;
    }
    const back = h("button", "tr-row tk-country-back");
    back.innerHTML = `<span class="tr-icon">${BACK}</span>`;
    back.append(h("span", "tr-row-title", inCountry));
    back.title = "Все страны";
    back.addEventListener("click", () => { inCountry = null; renderList(); });
    nodes.push(back);
    list = list.filter((x) => (x.country?.name || "Без страны") === inCountry);
    inAlbums = inAlbums.filter((e) => (albumCountry.get(e.key)?.name || "Без страны") === inCountry);
  }
  if (!index.length && !albumIndex.length) nodes.push(h("p", "pb-hint", "Треков пока нет. Выгрузите трек из программы на телефоне (Sports Tracker: тренировка → ⋯ → «Экспорт GPX») и перетащите файл на карту или положите его в папку со снимками. Треки хранятся только на этом устройстве."));
  else if (q && !list.length && !inAlbums.length) nodes.push(h("p", "pb-hint", "Ничего не нашлось"));
  // у треков, сохранённых до длительности в списке, — досчитать
  let more = false;
  for (const x of list) if (x.total === undefined && tracks.get(x.id)) { Object.assign(x, brief(tracks.get(x.id))); more = true; }
  for (const x of list) if (!x.weather && tracks.get(x.id)?.weather) { x.weather = wxBrief(tracks.get(x.id).weather); more = true; }
  if (more) saveIndex();
  fillWeather();
  const years = [...new Set([...list.map((x) => ymKeys(x.date, "")[0]), ...inAlbums.map((e) => ymKeys(tracks.get(e.key)?.date, "a:")[0])])];
  if (years.length) nodes.push(shutAllButton(years));
  const months = monthHeads(nodes, list.map((x) => x.date));
  for (const x of list) {
    if (months(x.date)) continue;
    const r = h("button", "tr-row");
    const icon = h("span", "tr-icon tk-icon");
    if (colorOf(x) !== COLOR) icon.style.background = colorOf(x);
    icon.innerHTML = kindOf(x.kind) ? mdi(kindOf(x.kind)[2]) : trackIcon(18);
    const text = h("span", "tr-row-text");
    text.append(h("span", "tr-row-title", listTitle(x.name, x.kind)), h("span", "tr-row-sub", listSub(x).join(" · ")));
    r.append(icon, text);
    r.addEventListener("click", () => openTrack(x.id));
    // крестик — удалить трек (Грегори 2026-11-22), как строки истории
    const line = h("div", "home-line");
    const del = h("button", "search-delete");
    Object.assign(del, { type: "button", title: "Удалить трек с этого устройства", innerHTML: CLEAR_X });
    del.addEventListener("click", (e) => { e.stopPropagation(); if (confirm(`Удалить трек «${x.name}» с этого устройства?`)) removeTrack(x.id); });
    line.append(r, del);
    nodes.push(line);
  }
  // из альбомов — под своими, с названием альбома
  if (inAlbums.length) nodes.push(h("div", "pb-sub tk-section", "Из альбомов"));
  const albumMonths = monthHeads(nodes, inAlbums.map((e) => tracks.get(e.key)?.date), "a:");
  for (const e of inAlbums) {
    const t = tracks.get(e.key), r = h("button", "tr-row tk-album-row");
    if (albumMonths(t?.date)) continue;
    const icon = h("span", "tr-icon tk-icon");
    if (colorOf(t) !== COLOR) icon.style.background = colorOf(t);
    icon.innerHTML = kindOf(t?.kind) ? mdi(kindOf(t.kind)[2]) : trackIcon(18);
    const text = h("span", "tr-row-text");
    text.append(h("span", "tr-row-title", listTitle(t?.name || e.name, t?.kind)), h("span", "tr-row-sub", [e.albumTitle, ...(t ? listSub({ ...brief(t), weather: t.weather }) : [])].join(" · ")));
    r.append(icon, text);
    r.title = `Трек из альбома «${e.albumTitle}»`;
    r.addEventListener("click", () => openTrack(e.key));
    nodes.push(r);
  }
  panel.body.replaceChildren(...nodes, ...(q || inCountry ? [] : [syncBox()]));
}

// ---------- правка: выбранный кусок, обрезать, вырезать, «Назад» ----------
// кусок — номера точек a..b по порядку записи (как в profile). Правка меняет segs; прежний вид — в истории
// («Назад», пока открыта страница), исходный трек из файла — в t.orig навсегда («Вернуть как в файле»)
const history = new Map(); // id → [{ segs, revert }, …] — revert: что ещё вернуть (разрезали — убрать второй трек)
// для строки списка: расстояние, длительность, наибольшая скорость
const brief = (t) => { const s = stats(t); return { dist: s.dist, total: s.total, max: s.maxSpeed }; };
function persist(t) {
  t.date = t.segs[0]?.[0]?.[3] || t.date;
  if (t.album) { writeLater(t); return; } // трек из альбома — в свой файл
  cacheSet(`tracks/${t.id}`, t).catch(() => {});
  const x = index.find((x) => x.id === t.id);
  if (x) Object.assign(x, { name: t.name, date: t.date, ...brief(t), kind: t.kind || null, color: t.color || null, note: t.note || "" });
  saveIndex();
}
function edit(t, segs, revert = null) {
  if (!segs.length) return;
  if (!history.has(t.id)) history.set(t.id, []);
  history.get(t.id).push({ segs: t.segs, revert });
  t.orig ||= t.segs;
  t.segs = segs;
  persist(t);
}
// оставить точки, для которых keep(номер) — да; где точки убраны, трек распадается на куски записи
// (без прямой линии через вырезанное)
function pieces(t, keep) {
  let g = 0;
  const out = [];
  for (const s of t.segs) {
    let cur = [];
    for (const p of s) {
      if (keep(g++)) cur.push(p);
      else if (cur.length) { out.push(cur); cur = []; }
    }
    if (cur.length) out.push(cur);
  }
  return out.filter((s) => s.length > 1);
}

// выбросы GPS: точка отскочила в сторону и вернулась — крюк через неё намного длиннее прямой, и
// «скорость» до неё вдвое выше обычной быстрой скорости этого трека (на кайте и велосипеде крутые
// повороты — не выбросы: там скорость обычная)
function spikes(t) {
  const sp = [];
  for (const s of t.segs) for (let i = 1; i < s.length; i++) { const dt = (s[i][3] - s[i - 1][3]) / 1000; if (dt > 0) sp.push(meters(s[i - 1], s[i]) / dt); }
  sp.sort((a, b) => a - b);
  const fast = Math.max(5, sp[Math.floor(sp.length * 0.95)] || 0);
  const out = new Set();
  let g = 0;
  for (const s of t.segs) {
    s.forEach((p, i) => {
      const n = g++;
      if (!i || i === s.length - 1) return;
      const a = s[i - 1], b = s[i + 1], ap = meters(a, p), pb = meters(p, b), ab = meters(a, b);
      const dt = a[3] && p[3] ? (p[3] - a[3]) / 1000 : 0, v = dt > 0 ? ap / dt : null;
      if (ap + pb - ab > Math.max(30, 2 * ab) && Math.min(ap, pb) > 20 && (v == null ? Math.min(ap, pb) > 200 : v > 2 * fast)) out.add(n);
    });
  }
  return out;
}
// убрать отдельные точки, не разрывая трек
function without(t, drop) {
  let g = 0;
  return t.segs.map((s) => s.filter(() => !drop.has(g++))).filter((s) => s.length > 1);
}
// новый трек на устройство (разрезали) и обратно (склеили, «Назад»)
async function store(t) {
  tracks.set(t.id, t);
  await cacheSet(`tracks/${t.id}`, t).catch(() => {});
  if (!index.some((x) => x.id === t.id)) index.push({ id: t.id, name: t.name, date: t.date, ...brief(t), kind: t.kind || null });
  saveIndex();
}
function forget(id) {
  index = index.filter((x) => x.id !== id);
  tracks.delete(id);
  history.delete(id);
  saveIndex();
  cacheDelete(`tracks/${id}`).catch(() => {});
}
const newId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

// рисование по карте: щелчок — новая точка, прямой линией от ближнего к первому щелчку конца трека
let drawing = null; // { id, end: "start" | "end" }
function stopDrawing() {
  if (!drawing) return;
  drawing = null;
  captureClicks(null);
  if (ctx) ctx.map.getCanvas().style.cursor = "";
}
async function drawClick(e) {
  if (!drawing) return;
  const t = await getTrack(drawing.id);
  if (!t) return stopDrawing();
  const p = [e.lngLat.lng, e.lngLat.lat, null, null];
  const all = t.segs.flat();
  drawing.end ||= meters(p, all[0]) < meters(p, all[all.length - 1]) ? "start" : "end";
  const segs = t.segs.map((x) => [...x]);
  if (drawing.end === "end") segs[segs.length - 1].push(p); else segs[0].unshift(p);
  edit(t, segs);
  openTrack(t.id, true);
}

// вид активности: из файла (если программа его пишет) или выбрать самому. Значки — чёрно-белые
// (Грегори, 2026-11-02: «цветные — размазня»), Pictogrammers MDI (Apache 2.0)
const mdi = (d, size = 18) => `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="currentColor"><path d="${d}"/></svg>`;
const KINDS = [
  ["walk", "Прогулка", "M14.12,10H19V8.2H15.38L13.38,4.87C13.08,4.37 12.54,4.03 11.92,4.03C11.74,4.03 11.58,4.06 11.42,4.11L6,5.8V11H7.8V7.33L9.91,6.67L6,22H7.8L10.67,13.89L13,17V22H14.8V15.59L12.31,11.05L13.04,8.18M14,3.8C15,3.8 15.8,3 15.8,2C15.8,1 15,0.2 14,0.2C13,0.2 12.2,1 12.2,2C12.2,3 13,3.8 14,3.8Z"],
  ["hike", "Поход", "M17.47 8.67H19V23H17.47V12.6C16.67 12.44 15.92 12.14 15.21 11.71S13.9 10.78 13.39 10.2L12.77 13.27L15 15.47V23H13V17L10.76 14.8L8.89 23H6.73C6.73 23 9.86 7.22 9.89 7.09C10 6.61 10.22 6.24 10.59 6C10.96 5.73 11.33 5.6 11.71 5.6C12.1 5.6 12.46 5.69 12.79 5.87C13.13 6.04 13.39 6.29 13.58 6.61L14.64 8.24C14.93 8.78 15.32 9.25 15.81 9.63S16.86 10.3 17.47 10.5V8.67M8.55 5.89L7.4 5.65C6.83 5.5 6.31 5.62 5.84 5.94C5.38 6.26 5.1 6.7 5 7.28L4.19 11.26C4.16 11.55 4.22 11.81 4.38 12.05C4.54 12.29 4.75 12.42 5 12.46L7.21 12.89L8.55 5.89M13 1C11.9 1 11 1.9 11 3S11.9 5 13 5 15 4.11 15 3 14.11 1 13 1Z"],
  ["run", "Бег", "M13.5,5.5C14.59,5.5 15.5,4.58 15.5,3.5C15.5,2.38 14.59,1.5 13.5,1.5C12.39,1.5 11.5,2.38 11.5,3.5C11.5,4.58 12.39,5.5 13.5,5.5M9.89,19.38L10.89,15L13,17V23H15V15.5L12.89,13.5L13.5,10.5C14.79,12 16.79,13 19,13V11C17.09,11 15.5,10 14.69,8.58L13.69,7C13.29,6.38 12.69,6 12,6C11.69,6 11.5,6.08 11.19,6.08L6,8.28V13H8V9.58L9.79,8.88L8.19,17L3.29,16L2.89,18L9.89,19.38Z"],
  ["bike", "Велосипед", "M5,20.5A3.5,3.5 0 0,1 1.5,17A3.5,3.5 0 0,1 5,13.5A3.5,3.5 0 0,1 8.5,17A3.5,3.5 0 0,1 5,20.5M5,12A5,5 0 0,0 0,17A5,5 0 0,0 5,22A5,5 0 0,0 10,17A5,5 0 0,0 5,12M14.8,10H19V8.2H15.8L13.86,4.93C13.57,4.43 13,4.1 12.4,4.1C11.93,4.1 11.5,4.29 11.2,4.6L7.5,8.29C7.19,8.6 7,9 7,9.5C7,10.13 7.33,10.66 7.85,10.97L11.2,13V18H13V11.5L10.75,9.85L13.07,7.5M19,20.5A3.5,3.5 0 0,1 15.5,17A3.5,3.5 0 0,1 19,13.5A3.5,3.5 0 0,1 22.5,17A3.5,3.5 0 0,1 19,20.5M19,12A5,5 0 0,0 14,17A5,5 0 0,0 19,22A5,5 0 0,0 24,17A5,5 0 0,0 19,12M16,4.8C17,4.8 17.8,4 17.8,3C17.8,2 17,1.2 16,1.2C15,1.2 14.2,2 14.2,3C14.2,4 15,4.8 16,4.8Z"],
  ["kite", "Кайтсёрфинг", "M16.5 4.5L15.5 3.43L17.92 1H20L16.5 4.5M20.96 23C19.9 23 18.9 22.75 17.96 22.25C16.12 23.25 13.81 23.25 11.97 22.25C10.13 23.25 7.82 23.25 6 22.25C4.77 22.94 3.36 23.05 2 23V21C3.41 21.05 4.77 20.9 6 20C7.74 21.25 10.21 21.25 11.97 20C13.74 21.25 16.2 21.25 17.96 20C19.17 20.9 20.54 21.05 21.94 21V23H20.96M20.35 12.26C18.3 11.5 16.14 12.61 14.08 13.36L12.39 11.5H9.58V8C11.89 8.19 14.29 7.67 15.9 5.96L14.5 4.56C13.6 5.46 12.3 6 11 6H8C6.89 6 5.95 6.92 6 8C6.07 9.35 5.67 12.73 6.45 13.87L8 16.82C7.43 17.23 6.93 17.62 6.5 18C8.09 19.5 10.65 19.17 11.97 17.5C12.91 18.59 14.45 19.3 15.9 18.83C17.45 17.77 22.74 14 20.35 12.26M11.43 14.65C11 14.89 10.16 15.37 9.82 15.61L8.97 13.59L11.46 13.5L12.16 14.25L11.43 14.65M8 1C6.9 1 6 1.9 6 3S6.9 5 8 5 10 4.11 10 3 9.11 1 8 1Z"],
  ["surf", "Виндсёрфинг, сёрфинг, SUP", "M22 23V21C20.59 21.05 19.22 20.9 18 20C16.24 21.25 13.77 21.25 12 20C10.23 21.25 7.76 21.25 6 20C4.78 20.9 3.41 21.05 2 21V23C3.37 23.05 4.78 22.94 6 22.25C7.84 23.25 10.15 23.25 12 22.25C13.85 23.25 16.16 23.25 18 22.25C19.22 22.94 20.63 23.05 22 23M20.5 11.97V9.95C18.74 9.96 17 9 16.18 7.41L15.29 5.86C15 5.4 14.55 5.11 14.07 4.97L8.5 3.94L5 6.38L6.13 8L8.95 6.1L10.97 6.43L8.81 7.88C8.21 8.29 7.88 9 8 9.71L8.53 12.81C7.12 12.26 3.21 11 3 13.23C3.36 15.67 6.07 17.32 8.06 18.82C9.5 19.29 11.06 18.58 12 17.46C13.32 19.16 15.89 19.46 17.5 18C17.03 17.58 16.5 17.15 16 16.8V12.95L12.19 9.95L14.44 8.44C15.62 10.59 18 12 20.5 11.97M14 14V15.47C14 15.43 11.66 14.16 11.81 14.24L10.73 13.7L10.31 11.08L14 14M19 3.5C19 4.61 18.11 5.5 17 5.5S15 4.61 15 3.5 15.9 1.5 17 1.5 19 2.4 19 3.5Z"],
  ["xc", "Лыжи беговые", "M19 14H17.6V22H19V14M6.44 22H5L7 14H8.44L6.44 22M8.76 9.54V13H7V8.32L11.61 6.31C12.04 6.14 12.5 6.13 12.96 6.27S13.79 6.69 14.06 7.1L15 8.58C15.37 9.25 15.9 9.95 16.62 10.37C17.33 10.79 18.13 11 19 11V12.83C18 12.83 17 12.62 16.13 12.2S14.5 11.06 13.88 10.37L13.31 13.16L15.28 15V22H13.4V16.5L11.5 14.55L9.77 22H7.8L10.43 8.89L8.76 9.54M16 4C16 5.11 15.11 6 14 6S12 5.11 12 4 12.9 2 14 2 16 2.9 16 4Z"],
  ["ski", "Лыжи горные", "M17.92 13.32C17.67 13.28 16.71 13 16.46 12.89L14.39 19.37L11.3 18.24L13.5 12.47L10.45 9L13 7.54C13.45 8.67 14.17 9.62 15.12 10.4S17.16 11.67 18.38 11.86L19.5 8.43L18.06 7.96L17.54 9.56C16.88 9.28 16.3 8.86 15.8 8.32C15.3 7.77 14.94 7.13 14.72 6.41L14.39 5.33C14.27 4.93 14.04 4.61 13.71 4.37C13.38 4.14 13 4 12.63 3.97C12.24 3.94 11.86 4 11.5 4.21L8 6.23C7.63 6.44 7.36 6.74 7.19 7.12C7 7.5 6.96 7.88 7 8.29S7.26 9.06 7.54 9.37L11.11 13.08L9.42 17.54L2.47 15.05L2 16.46L16.04 21.58C16.82 21.86 17.65 22 18.53 22C19.15 22 19.76 21.92 20.36 21.77C20.95 21.61 21.5 21.39 22 21.11L20.87 20C20.12 20.33 19.34 20.5 18.53 20.5C17.87 20.5 17.21 20.39 16.55 20.17L15.8 19.89L17.92 13.32M19 3C19 4.11 18.11 5 17 5S15 4.11 15 3 15.9 1 17 1 19 1.9 19 3Z"],
  ["boat", "Лодка", "M3 13.5L11 2.03V13.5H3M12.5 13.5C13.85 9.75 13.67 4.71 12.5 1C17.26 2.54 20.9 8.4 20.96 13.5H12.5M21.1 17.08C20.69 17.72 20.21 18.27 19.65 18.74C19 18.45 18.42 18 17.96 17.5C16.47 19.43 13.46 19.43 11.97 17.5C10.5 19.43 7.47 19.43 6 17.5C5.5 18 4.95 18.45 4.3 18.74C3.16 17.8 2.3 16.46 2 15H21.94C21.78 15.75 21.5 16.44 21.1 17.08M20.96 23C19.9 23 18.9 22.75 17.96 22.25C16.12 23.25 13.81 23.25 11.97 22.25C10.13 23.25 7.82 23.25 6 22.25C4.77 22.94 3.36 23.05 2 23V21C3.41 21.05 4.77 20.9 6 20C7.74 21.25 10.21 21.25 11.97 20C13.74 21.25 16.2 21.25 17.96 20C19.17 20.9 20.54 21.05 21.94 21V23H20.96Z"],
  ["car", "Машина", "M5,11L6.5,6.5H17.5L19,11M17.5,16A1.5,1.5 0 0,1 16,14.5A1.5,1.5 0 0,1 17.5,13A1.5,1.5 0 0,1 19,14.5A1.5,1.5 0 0,1 17.5,16M6.5,16A1.5,1.5 0 0,1 5,14.5A1.5,1.5 0 0,1 6.5,13A1.5,1.5 0 0,1 8,14.5A1.5,1.5 0 0,1 6.5,16M18.92,6C18.72,5.42 18.16,5 17.5,5H6.5C5.84,5 5.28,5.42 5.08,6L3,12V20A1,1 0 0,0 4,21H5A1,1 0 0,0 6,20V19H18V20A1,1 0 0,0 19,21H20A1,1 0 0,0 21,20V12L18.92,6Z"],
  ["other", "Другое", "M12,11.5A2.5,2.5 0 0,1 9.5,9A2.5,2.5 0 0,1 12,6.5A2.5,2.5 0 0,1 14.5,9A2.5,2.5 0 0,1 12,11.5M12,2A7,7 0 0,0 5,9C5,14.25 12,22 12,22C12,22 19,14.25 19,9A7,7 0 0,0 12,2Z"],
];
const kindOf = (id) => KINDS.find((k) => k[0] === id);

// название в окне — без даты в начале и без вида активности (они в шапке, Грегори 2026-12-21): «2026.12.20 16:23:27 —
// бег, Пирита» → «Пирита»; в списке треков и в файле — полностью. Сменили вид — слово в названии тоже
const STAMP = /^\d{4}[.\-]\d\d[.\-]\d\d[ _T]\d\d[:._]\d\d(?:[:._]\d\d)?\s*(?:—\s*)?/;
function nameParts(name = "") {
  const m = STAMP.exec(name), date = m ? m[0].replace(/[\s—]+$/, "") : "";
  let place = m ? name.slice(m[0].length) : name;
  const k = KINDS.find(([, n]) => place.toLowerCase().startsWith(n.toLowerCase()) && /^(,|$)/.test(place.slice(n.length)));
  if (k) place = place.slice(k[1].length).replace(/^,\s*/, "");
  return { date, kind: k?.[0] || null, place };
}
const joinName = ({ date, kind, place }) => [date, [kindOf(kind)?.[1].toLowerCase(), place].filter(Boolean).join(", ")].filter(Boolean).join(" — ");
// дата и время начала — в шапке окна: дд/мм/гггг и ниже чч:мм:сс (Грегори 2026-12-26: в две строки)
function stampOf(t) {
  const at = t.segs.flat().find((p) => p[3])?.[3] || t.date;
  if (!at) return t.name;
  const d = new Date(at), z = (n) => String(n).padStart(2, "0");
  return `${z(d.getDate())}/${z(d.getMonth() + 1)}/${d.getFullYear()}\n${z(d.getHours())}:${z(d.getMinutes())}:${z(d.getSeconds())}`;
}

// погода во время трека (Грегори 2026-12-26): средняя температура, осадки, ветер — Open-Meteo по середине трека и
// часам от начала до конца; давние — из архива. Узнаётся один раз, хранится в треке (до правки времени трека).
// Строки — сразу, с «…», чтобы окно не прыгало, когда погода придёт
const WEATHER = ["temperature_2m", "precipitation", "wind_speed_10m", "wind_gusts_10m", "wind_direction_10m"];
const deg = (v) => `${v > -0.5 && v < 0 ? "0" : Math.round(v)} °C`;
const wxBrief = (w) => ({ temp: w.temp, rain: w.rain, wind: w.wind, dir: w.dir });
async function trackWeather(t) {
  const pts = t.segs.flat().filter((p) => p[3]);
  if (pts.length < 2) return null;
  const from = pts[0][3], to = pts[pts.length - 1][3];
  if (t.weather?.from === from && t.weather?.to === to) return t.weather;
  const mid = pts[Math.floor(pts.length / 2)], ymd = (ms) => new Date(ms).toISOString().slice(0, 10);
  const params = new URLSearchParams({ latitude: mid[1].toFixed(3), longitude: mid[0].toFixed(3), start_date: ymd(from), end_date: ymd(to),
    hourly: WEATHER.join(","), wind_speed_unit: "ms", timeformat: "unixtime", timezone: "GMT" });
  const api = Date.now() - to > 80 * 86400000 ? "https://archive-api.open-meteo.com/v1/archive" : "https://api.open-meteo.com/v1/forecast";
  const res = await fetch(`${api}?${params}`);
  if (!res.ok) throw new Error(`Open-Meteo: ${res.status}`);
  const hr = (await res.json()).hourly;
  // часы трека; короткий трек внутри одного часа — ближайший час
  let ks = hr.time.map((_, k) => k).filter((k) => hr.time[k] * 1000 >= from - 1800000 && hr.time[k] * 1000 <= to + 1800000 && hr.temperature_2m[k] != null);
  if (!ks.length) return null;
  const avg = (key) => ks.reduce((a, k) => a + hr[key][k], 0) / ks.length;
  const rad = Math.PI / 180, sx = ks.reduce((a, k) => a + Math.sin(hr.wind_direction_10m[k] * rad), 0), cx = ks.reduce((a, k) => a + Math.cos(hr.wind_direction_10m[k] * rad), 0);
  t.weather = { from, to, temp: avg("temperature_2m"), rain: ks.reduce((a, k) => a + (hr.precipitation[k] || 0), 0), wind: avg("wind_speed_10m"),
    gust: Math.max(...ks.map((k) => hr.wind_gusts_10m[k] || 0)), dir: (Math.atan2(sx, cx) / rad + 360) % 360 };
  if (!t.album) cacheSet(`tracks/${t.id}`, t).catch(() => {});
  const x = index.find((x) => x.id === t.id);
  if (x) { x.weather = wxBrief(t.weather); saveIndex(); }
  return t.weather;
}
// для списка — погода и у ещё не открытых треков: по одному, в фоне; нет связи — до следующего запуска
const wxTried = new Set();
let wxBusy = false, wxOff = false;
async function fillWeather() {
  if (wxBusy || wxOff) return;
  wxBusy = true;
  let got = false;
  for (const id of [...index.filter((x) => !x.weather).map((x) => x.id), ...albumIndex.map((e) => e.key)]) {
    const t = tracks.get(id);
    if (!t || t.weather || wxTried.has(id)) continue;
    wxTried.add(id);
    try { if (await trackWeather(t)) got = true; } catch { wxOff = true; break; }
  }
  wxBusy = false;
  if (got && isOpen("tracks") && !openId) renderList();
}
function weatherRows(t, facts) {
  if (t.segs.flat().filter((p) => p[3]).length < 2) return;
  const row = (label) => { const f = h("div", "tk-fact tk-weather"), b = h("b", "", "…"); f.append(b, h("span", "", label)); facts.append(f); return b; };
  const temp = row("средняя температура"), rain = row("осадки"), wind = row("ветер");
  trackWeather(t).then((w) => {
    temp.textContent = w ? deg(w.temp) : "—";
    rain.textContent = w ? (w.rain >= 0.05 ? `${dec(w.rain, 1)} мм` : "нет") : "—";
    wind.textContent = w ? `${dirName(w.dir)} ${dec(w.wind, 1)} м/с, порывы ${dec(w.gust, 1)}` : "—";
  }).catch(() => { for (const b of [temp, rain, wind]) b.textContent = "нет связи"; });
}

// цифры трека — плитки; у горных лыж — спуски и подъёмы, скорость только на спусках
// (таблицей в два столбика: название и значение, Грегори 2026-12-21)
function factTiles(s, ski, when = "") {
  const facts = h("div", "tk-facts");
  // value — строка или [род, число] (тогда единицы меняются нажатием — во всём отчёте)
  const fact = (label, ...value) => {
    if (!value[0]) return;
    const f = h("div", "tk-fact"), b = h("b");
    f.append(b, h("span", "", label));
    const kinds = value.filter(Array.isArray).map(([k]) => k);
    b.textContent = value.map((v) => (Array.isArray(v) ? fmt(...v) : v)).join(" · ");
    if (kinds.length) {
      f.classList.add("tk-fact-units");
      f.classList.toggle("tk-units-on", kinds.some(unitChanged));
      f.addEventListener("click", () => switchUnits(kinds));
    }
    facts.append(f);
  };
  const speed = (d, ms) => d / 1000 / (ms / 3600000);
  fact("расстояние", ["dist", s.dist]);
  fact("время", when);
  if (ski) {
    fact("спусков", String(ski.runs.length));
    fact("подъёмов", String(ski.lifts.length));
    fact("на спусках", ["dist", ski.dist]);
    fact("время на спусках", ski.time && ["dur", ski.time]);
    fact("средняя скорость на спусках", ski.time && ["speed", speed(ski.dist, ski.time)]);
    fact("максимальная скорость на спусках", ski.max && ["speed", ski.max]);
    fact("перепад на спусках", ["ele", ski.vert]);
    fact("на подъёмниках", ski.liftTime && ["dur", ski.liftTime], ["ele", ski.liftUp]);
    fact("полное время", s.total && ["dur", s.total]);
  } else {
    fact("в пути", s.moving && ["dur", s.moving]);
    // полное время — только если были стоянки, иначе оно равно времени в пути
    fact("полное время", s.total - s.moving > 60000 && ["dur", s.total]);
    fact("средняя скорость", s.moving && ["speed", speed(s.dist, s.moving)]);
    fact("максимальная скорость", s.maxSpeed && ["speed", s.maxSpeed]);
    fact("набор высоты", s.maxEle != null && ["ele", s.up]);
    fact("сброс высоты", s.maxEle != null && ["ele", s.down]);
  }
  fact("максимальная высота", s.maxEle != null && ["ele", s.maxEle]);
  fact("минимальная высота", s.maxEle != null && ["ele", s.minEle]);
  return facts;
}

// оформление: название, цвет, заметка — сохраняются сразу, на этом устройстве (и в файле GPX: название и заметка)
function looks(t) {
  const wrap = h("div", "tk-looks");
  const name = Object.assign(h("input", "tk-name"), { value: nameParts(t.name).place, placeholder: "Название трека", title: "Название трека — можно поменять" });
  name.addEventListener("keydown", (e) => e.key === "Enter" && name.blur());
  name.addEventListener("change", () => {
    const p = nameParts(t.name), v = name.value.trim();
    if (v) t.name = joinName({ ...p, place: v });
    name.value = nameParts(t.name).place;
    persist(t);
  });
  const note = Object.assign(h("textarea", "tk-note"), { value: t.note || "", rows: 2, placeholder: "Заметка:", title: "Заметка к треку — её находит и поиск" });
  let timer = null;
  note.addEventListener("input", () => { clearTimeout(timer); timer = setTimeout(() => { t.note = note.value.trim(); persist(t); }, 500); });
  note.addEventListener("change", () => { clearTimeout(timer); t.note = note.value.trim(); persist(t); });
  // высота — по тексту
  const fitNote = () => { note.style.height = "auto"; note.style.height = `${note.scrollHeight + 2}px`; };
  note.addEventListener("input", fitNote);
  requestAnimationFrame(fitNote);
  wrap.append(name, note);
  return wrap;
}
function colorRow(t, picked) {
  const colors = h("div", "tk-colors");
  for (const c of COLORS) {
    const b = h("button", "tk-color" + (colorOf(t) === c ? " on" : ""));
    b.style.background = c;
    b.title = kindOf(t.kind) ? `Цвет: ${kindOf(t.kind)[1].toLowerCase()} — все треки` : "Цвет трека на карте";
    b.addEventListener("click", () => {
      t.color = c === COLOR ? undefined : c;
      if (t.kind) settings.set("tracks.kindColors", { ...settings.get("tracks.kindColors"), [t.kind]: c });
      persist(t);
      draw();
      for (const x of colors.children) x.classList.toggle("on", x === b);
      picked();
    });
    colors.append(b);
  }
  return colors;
}

// вид активности открытого трека — значком в кружке цвета трека в шапке окна; нажатие — список видов и цвета
// (Грегори 2026-12-21; раньше — долгое нажатие на заголовок)
let headTrack = null;
function headKind(t) {
  headTrack = t;
  const k = kindOf(t.kind);
  panel.setIcon(`<i class="tk-head-dot" style="background:${colorOf(t)}">${k ? mdi(k[2], 20) : trackIcon(18)}</i>`);
  const title = panel.el.querySelector(".panel-title");
  title.title = `${k ? k[1] : "Вид активности"} — нажмите на значок, чтобы сменить вид и цвет`;
  if (title.dataset.kindHold) return;
  title.dataset.kindHold = "1";
  const open = () => {
    const t = headTrack;
    if (!t || !openId) return;
    panel.el.querySelector(".tk-kind-head")?.remove();
    const was = t.kind, done = () => { wrap.remove(); openTrack(openId, true); };
    const wrap = kindPicker(t, done, (t) => { const p = nameParts(t.name); if (p.kind && p.kind === was) t.name = joinName({ ...p, kind: t.kind }); persist(t); });
    wrap.classList.add("tk-kind-head");
    wrap.querySelector(".tk-kind-btn").hidden = true;
    const list = wrap.querySelector(".tk-kind-list");
    list.hidden = false;
    list.prepend(colorRow(t, () => { draw(); done(); }));
    panel.body.prepend(wrap);
    // не ниже окна — прокручивается
    list.style.maxHeight = `${panel.body.getBoundingClientRect().bottom - list.getBoundingClientRect().top - 8}px`;
    // щелчок мимо списка — закрыть; щелчок по заголовку (палец отпустили после долгого нажатия) — не считается
    const off = (e) => { if (e.target.closest(".panel-title")) return; wrap.remove(); document.removeEventListener("click", off); };
    setTimeout(() => document.addEventListener("click", off));
  };
  // повторное нажатие на значок — закрыть (Грегори 2026-12-21)
  title.addEventListener("click", (e) => {
    if (!openId || !e.target.closest(".tk-head-dot")) return;
    const shown = panel.el.querySelector(".tk-kind-head");
    if (shown) shown.remove(); else open();
  });
}

// выбор вида активности: список со значками (в обычном списке браузера значки не нарисовать)
function kindPicker(t, done, save = persist) {
  const wrap = h("div", "tk-kind");
  const b = h("button", "text-btn tk-kind-btn");
  const k = kindOf(t.kind);
  b.innerHTML = k ? mdi(k[2]) : ICON_SMALL;
  b.append(h("span", "", k ? k[1] : "Вид активности — выбрать…"));
  b.title = "Вид активности";
  const list = h("div", "tk-kind-list");
  list.hidden = true;
  for (const [id, name, d] of KINDS) {
    const o = h("button", "tk-kind-item" + (t.kind === id ? " on" : ""));
    o.innerHTML = mdi(d);
    o.append(name);
    o.addEventListener("click", () => { t.kind = id; save(t); done(); });
    list.append(o);
  }
  b.addEventListener("click", (e) => {
    e.stopPropagation();
    list.hidden = !list.hidden;
    if (!list.hidden) document.addEventListener("click", () => { list.hidden = true; }, { once: true });
  });
  wrap.append(b, list);
  return wrap;
}

let sel = null; // { a, b, v0, v1 } — выбранный кусок и видимая часть графика открытого трека
let splitSize = settings.get("tracks.split", 1000);

// ---------- фото на треке по времени (план «Треки: фото на треке по времени») ----------
// снимки — от «Моих альбомов» (событие track-photos-wanted): у снимка время «как на часах камеры»; часовой
// пояс берётся из снимка (EXIF), иначе подбирается по снимкам с местом — сдвиг (шаг 15 мин), при котором
// они ближе всего к треку; снимков с местом нет — пояс этого компьютера. На треке — снимки за время записи
// (±2 мин), место — между точками трека по времени
// В приложении — ещё и снимки галереи телефона (Грегори 2026-11-20: «делаем фото из галереи»): их даёт
// AtlasPhotos (app-android, Photos.java) сразу, не дожидаясь альбомов; время у них настоящее (UTC)
const photoAsk = new Map(), photoRaw = new Map(); // id трека → обещание списка снимков / готовый список
// трек без времени (нарисован в Mapy.cz и т. п.; Грегори 2026-11-23: «фото в 2026.10.24 Jägala Jõesuu_mapy нет»):
// день — из названия (2026.10.24, 2026-10-24, 20261024) или даты трека, снимки встают на трек по месту
const timed = (t) => t.segs.flat().some((p) => p[3]);
const photoPts = (t) => (timed(t) ? t.segs.flat().filter((p) => p[3]) : t.segs.flat());
function photoSpan(t) {
  const all = t.segs.flat().filter((p) => p[3]);
  if (all.length) return [all[0][3], all[all.length - 1][3]];
  const m = /(20\d\d)[.\-_ ]?(\d\d)[.\-_ ]?(\d\d)/.exec(t.name || "");
  const d = m ? new Date(+m[1], m[2] - 1, +m[3]) : t.date ? new Date(t.date) : null;
  if (!d || isNaN(d)) return null;
  d.setHours(0, 0, 0, 0);
  return [+d, +d + 864e5 - 1];
}
const askPhotos = (t) => {
  if (!photoAsk.has(t.id)) {
    const span = photoSpan(t);
    const phone = span ? phonePhotos(...span) : [];
    if (phone.length) photoRaw.set(t.id, phone);
    photoAsk.set(t.id, (!span ? Promise.resolve([]) : new Promise((reply) => {
      emit("track-photos-wanted", { albumId: t.album?.albumId || null, from: span[0], to: span[1], ctx, reply });
      setTimeout(() => reply([]), 60000); // альбомов нет — никто не ответит
    })).then((r) => {
      // тот же снимок и в альбоме, и в галерее телефона — один раз
      const names = new Set(phone.map((x) => x.name)), access = r.access;
      r = [...phone, ...r.filter((x) => !names.has(x.name))];
      if (access) { r.access = access; photoAsk.delete(t.id); } // доступ дадут — спросить заново
      photoRaw.set(t.id, r);
      return r;
    }));
  }
  return photoAsk.get(t.id);
};

const PHONE = "https://phone.invalid/", PHONE_DIR = "Camera";
const phoneAccess = () => { try { return window.AtlasPhotos?.access() || ""; } catch { return ""; } };
// только снимки камеры (Грегори 2026-12-21: «фото в трекере только с папки Camera» — без скриншотов, Viber и
// скачанного); папку знает AtlasPhotos.all (приложение 1.9), в старом приложении — все снимки
const cameraIds = () => { try { return new Set(JSON.parse(AtlasPhotos.all()).filter((x) => x.folder === PHONE_DIR).map((x) => x.id)); } catch { return null; } };
function phonePhotos(from, to) {
  if (!["all", "some"].includes(phoneAccess())) return [];
  let list = [];
  try { list = JSON.parse(AtlasPhotos.list(from - 120000, to + 120000)); } catch { return []; }
  const cam = list.length ? cameraIds() : null;
  if (cam) list = list.filter((x) => cam.has(x.id));
  const item = (x) => {
    const p = x.id.split(":");
    return { id: `phone:${x.id}`, thumb: `${PHONE}thumb/${p[0]}/${p[1]}`, full: `${PHONE}full/${p[0]}/${p[1]}`, title: "Галерея телефона",
      credit: [new Date(x.at).toLocaleString("ru", { dateStyle: "long", timeStyle: "short" }), x.name].join(" · "), video: x.video };
  };
  const items = new Map(list.map((x) => [`phone:${x.id}`, item(x)]));
  return list.map((x) => ({ id: `phone:${x.id}`, name: x.name, video: x.video, at: x.at, wall: x.at - new Date(x.at).getTimezoneOffset() * 60000,
    lat: x.lat ?? null, lon: x.lon ?? null, mine: true, // место — из EXIF (приложение 1.7): по нему снимок встаёт на трек без времени
    thumb: () => Promise.resolve(items.get(`phone:${x.id}`).thumb),
    open: (ids) => openGalleryWith(ids.filter((id) => items.has(id)).map((id) => items.get(id)), `phone:${x.id}`) }));
}
// разрешение дали (или выбрали другие снимки) — снимки трека заново
window.atlasPhotosChanged = () => {
  photoAsk.clear();
  photoRaw.clear();
  if (openId) openTrack(openId, true);
  window.dispatchEvent(new Event("atlas-photos-changed")); // и «Моим альбомам» — папки галереи
};
export function placePhotos(t, raw) {
  if (!timed(t)) return placeByPlace(t, raw);
  const pts = t.segs.flat().filter((p) => p[3]);
  if (pts.length < 2 || !raw.length) return [];
  const T0 = pts[0][3], T1 = pts[pts.length - 1][3], GAP = 120000;
  const at = (T) => {
    if (!(T >= T0 - GAP && T <= T1 + GAP)) return null;
    if (T <= T0) return [pts[0][0], pts[0][1], 0];
    if (T >= T1) return [pts[pts.length - 1][0], pts[pts.length - 1][1], pts.length - 1];
    let lo = 0, hi = pts.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (pts[m][3] <= T) lo = m; else hi = m; }
    const a = pts[lo], b = pts[hi], k = (T - a[3]) / (b[3] - a[3] || 1);
    return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, k < 0.5 ? lo : hi];
  };
  // пояс для снимков без своего: по снимкам с местом, иначе пояс компьютера
  const here = -new Date(T0).getTimezoneOffset();
  const guess = raw.filter((x) => x.at == null && Number.isFinite(x.lat));
  let zone = here;
  if (guess.length) {
    let best = Infinity;
    for (let z = -720; z <= 840; z += 15) {
      let score = 0;
      for (const x of guess) { const p = at(x.wall - z * 60000); score += p ? Math.min(5000, meters(p, [x.lon, x.lat])) : 5000; }
      if (score < best - 1 || (Math.abs(score - best) <= 1 && Math.abs(z - here) < Math.abs(zone - here))) { best = Math.min(best, score); zone = z; }
    }
  }
  const list = [];
  for (const x of raw) {
    const T = x.at ?? x.wall - zone * 60000, p = at(T);
    if (p) list.push({ ...x, t: T, pt: [p[0], p[1]], i: p[2] });
  }
  return list.sort((a, b) => a.t - b.t);
}
// трек без времени: снимок с местом не дальше 300 м от трека — на ближайшую точку; без места поставить некуда
function placeByPlace(t, raw) {
  const pts = t.segs.flat(), list = [];
  if (pts.length < 2) return list;
  for (const x of raw) {
    if (!Number.isFinite(x.lat) || !Number.isFinite(x.lon)) continue;
    let best = Infinity, bi = -1;
    pts.forEach((p, i) => { const d = meters(p, [x.lon, x.lat]); if (d < best) { best = d; bi = i; } });
    if (best <= 300) list.push({ ...x, t: x.at ?? x.wall, pt: [pts[bi][0], pts[bi][1]], i: bi });
  }
  return list.sort((a, b) => a.i - b.i || a.t - b.t);
}

// другие единицы — отчёт открытого трека заново, с ними
const switchUnits = (kinds) => { nextUnit(kinds); if (openId) openTrack(openId, true); };

async function openTrack(id, keep = false) {
  const t = await getTrack(id);
  if (!t) return;
  const again = keep && openId === id;
  if (!again) resetUnits();
  if (drawing && drawing.id !== id) stopDrawing();
  openId = id;
  hoverPt = null;
  selPiece = null;
  if (!shown) await showOnMap(true);
  const s = stats(t), last = s.profile.length - 1;
  // фото на треке: список уже есть — сразу; нет — спросить у альбомов и перерисовать, когда придёт
  if (!photoAsk.has(id)) askPhotos(t).then((r) => { if (openId === id && placePhotos(t, r).length) openTrack(id, true); });
  const raw = photoRaw.get(id);
  if (!again) photoPick = null;
  trackPhotos = raw ? placePhotos(t, raw) : [];
  for (const x of trackPhotos) mapThumb(x);
  if (!again) { photoPopup?.remove(); photoPopup = null; }
  { const flat = photoPts(t); s.photoMarks = trackPhotos.map((x) => s.profile.find((r) => r[3] === flat[x.i])?.[0]).filter((d) => d != null); }
  if (!again || !sel || sel.b > last) sel = { a: 0, b: last, v0: 0, v1: last, pin: null };
  if (sel.pin > last) sel.pin = null;
  const bad = spikes(t);
  { let g = 0; spikePts = t.segs.flat().filter(() => bad.has(g++)); }
  draw();
  if (!again) fit(t);
  panel.setTitle(stampOf(t));
  listButtons(false);
  headKind(t);
  const bar = h("div", "pb-bar");
  const left = h("div", "tr-bar-left");
  const e = t.album;
  left.append(btn(BACK, "Ко всем трекам", () => renderList()));
  if (e) left.append(btn(svg(ALBUM_D, 20), `Альбом «${e.albumTitle}»`, () => toAlbum(e.albumId, e.albumTitle)));
  const right = h("div", "tr-bar-left");
  const undo = btn(UNDO, "Назад — отменить последнюю правку", async () => {
    const step = history.get(id).pop();
    t.segs = step.segs;
    persist(t);
    await step.revert?.();
    sel = null;
    openTrack(id, true);
  });
  undo.disabled = !history.get(id)?.length;
  right.append(undo, btn(SAVE, "Сохранить файлом GPX", () => download(t)));
  // трек из альбома — файл в папке со снимками, отсюда не удаляется
  if (!e) right.append(btn(DELETE, "Удалить трек с этого устройства", () => { if (confirm(`Удалить трек «${t.name}» с этого устройства?`)) removeTrack(id); }));
  bar.append(left, right);
  const all = t.segs.flat();
  const when = all[0][3] ? `${clock(all[0][3])}–${clock(all[all.length - 1][3])}` : "";
  // у горных лыж — спуски и подъёмы, подъёмники на графике и карте серые
  const ski = t.kind === "ski" ? skiStats(s) : null;
  s.lifts = ski?.lifts || [];
  liftPieces = ski?.lifts.length ? pieces(t, (g) => ski.lifts.some(([a, b]) => g >= a && g <= b)) : null;
  // порядок (Грегори 2026-12-21): кнопки, название, цвет, заметка, цифры, отрезки и круги, фото, график и правка
  const facts = factTiles(s, ski, when);
  weatherRows(t, facts);
  const nodes = [bar, looks(t), trackPath(t), facts];
  const splitNodes = [], photoNodes = [], chartNodes = [];

  // выбранный кусок: его цифры и правка
  const whole = () => sel.a === 0 && sel.b === last;
  const selInfo = h("div", "tk-sel-info");
  const tools = h("div", "tk-edit");
  const tool = (icon, text, title, fn) => {
    const b = h("button", "text-btn");
    b.innerHTML = icon;
    b.append(text);
    b.title = title;
    b.addEventListener("click", fn);
    tools.append(b);
    return b;
  };
  const bTrim = tool(TRIM, "Обрезать", "Оставить только выбранное: всё за краями убирается",
    () => { const { a, b } = sel; edit(t, pieces(t, (g) => g >= a && g <= b)); sel = null; openTrack(id, true); });
  const bCut = tool(CUT, "Вырезать", "Убрать выбранный кусок из трека",
    () => { const { a, b } = sel; edit(t, pieces(t, (g) => g <= a || g >= b)); sel = null; openTrack(id, true); });
  const bZoom = tool(ZOOM, "Крупнее", "График — только по выбранному, чтобы поставить края точнее",
    () => { Object.assign(sel, { v0: sel.a, v1: sel.b }); openTrack(id, true); });
  const bAll = tool(WHOLE, "Весь трек", "Снять выбор, график по всему треку",
    () => { sel = { a: 0, b: last, v0: 0, v1: last }; openTrack(id, true); });
  let markSplit = null, updateSplit = null;
  const showSel = (final) => {
    const w = whole();
    bTrim.disabled = bCut.disabled = w;
    bZoom.disabled = w || (sel.v0 === sel.a && sel.v1 === sel.b);
    bAll.disabled = w && sel.v0 === 0 && sel.v1 === last;
    if (w) selInfo.textContent = "Потяните оранжевые края графика, чтобы выбрать кусок трека — его можно обрезать или вырезать";
    else {
      const p = s.profile, x = stats({ segs: pieces(t, (g) => g >= sel.a && g <= sel.b) });
      selInfo.textContent = `Выбрано ${fmt("dist", p[sel.a][0])} – ${fmt("dist", p[sel.b][0])}: ` + [fmt("dist", x.dist), x.moving && fmt("dur", x.moving),
        x.moving && fmt("speed", x.dist / (x.moving / 3600000) / 1000), p[sel.a][3][3] && `${clock(p[sel.a][3][3])}–${clock(p[sel.b][3][3])}`].filter(Boolean).join(" · ");
    }
    selPiece = w ? null : pieces(t, (g) => g >= sel.a && g <= sel.b);
    updateSplit?.();
    draw();
    if (final) markSplit?.();
  };
  const c = chart(s, sel, showSel, showPt);
  if (c) chartNodes.push(c, selInfo, tools);
  if (trackPhotos.length) photoNodes.push(...photoStrip(t));
  else if (t.segs.flat().some((p) => p[3])) { const r = phoneAskRow(); if (r) photoNodes.push(r); }
  photoNodes.push(...albumLinks(t));
  const access = photoRaw.get(t.id)?.access;
  if (access) photoNodes.push(albumAskRow(access));

  // ещё правка: выбросы, разрезать в отмеченной точке, склеить, дорисовать
  const more = h("div", "tk-edit");
  const tool2 = (icon, text, title, fn) => { const b = tool(icon, text, title, fn); more.append(b); return b; };
  const bSpikes = tool2(SPIKES, bad.size ? `Убрать выбросы GPS (${bad.size})` : "Выбросов GPS нет",
    "Точки, которые GPS отбросил в сторону, — на карте красные", () => { edit(t, without(t, bad)); openTrack(id, true); });
  bSpikes.disabled = !bad.size;
  const bSplit = tool2(SPLIT, "Разрезать", "Разрезать трек на два в отмеченной точке — сначала нажмите на график", async () => {
    const at = sel.pin;
    const second = { id: newId(), name: `${t.name} (2)`, file: t.file, kind: t.kind || null, color: t.color, note: t.note, segs: pieces(t, (g) => g >= at) };
    if (!second.segs.length) return;
    second.date = second.segs[0][0][3] || t.date;
    await store(second);
    edit(t, pieces(t, (g) => g <= at), () => forget(second.id));
    ctx?.status(`Вторая часть — отдельный трек «${second.name}»${e ? " в «Моих треках»" : ""}`);
    setTimeout(() => ctx?.status(""), 4000);
    sel = null;
    openTrack(id, true);
  });
  updateSplit = () => { bSplit.disabled = !c || sel.pin == null || sel.pin <= 0 || sel.pin >= last; };
  // склеить: другой трек добавляется по времени (раньше — в начало, позже — в конец) отдельным куском
  // записи, без прямой между ними; тот трек убирается из списка («Назад» вернёт)
  const others = index.filter((x) => x.id !== id).sort((a, b) => (b.date || 0) - (a.date || 0));
  const merge = h("select", "tk-merge");
  merge.title = "Добавить к этому треку другой — например, если запись прерывалась";
  merge.append(Object.assign(h("option", "", others.length ? "Склеить с треком…" : "Склеить — других треков нет"), { value: "" }),
    ...others.map((x) => Object.assign(h("option", "", [x.name, day(x.date), km(x.dist)].filter(Boolean).join(" · ")), { value: x.id })));
  merge.disabled = !others.length;
  merge.addEventListener("change", async () => {
    const o = merge.value && await getTrack(merge.value);
    if (!o) return;
    const before = (o.segs[0][0][3] || Infinity) < (t.segs[0][0][3] || Infinity);
    edit(t, before ? [...o.segs, ...t.segs] : [...t.segs, ...o.segs], () => store(o));
    forget(o.id);
    sel = null;
    openTrack(id, true);
  });
  const mergeWrap = h("label", "text-btn tk-merge-wrap");
  mergeWrap.innerHTML = MERGE;
  mergeWrap.append(merge);
  mergeWrap.classList.toggle("off", !others.length);
  more.append(mergeWrap);
  const bDraw = tool2(DRAW, drawing?.id === id ? "Готово" : "Дорисовать",
    "Щёлкайте по карте — трек продолжится прямыми от ближнего конца", () => {
      if (drawing?.id === id) { stopDrawing(); openTrack(id, true); return; }
      drawing = { id, end: null };
      captureClicks("tracks");
      ctx.map.getCanvas().style.cursor = "crosshair";
      openTrack(id, true);
    });
  bDraw.classList.toggle("on", drawing?.id === id);
  chartNodes.push(more);
  if (drawing?.id === id) chartNodes.push(h("div", "tk-sel-info tk-draw-hint", "Щёлкайте по карте — каждая точка продолжает трек прямой линией. «Назад» убирает последнюю, «Готово» — закончить"));

  // по отрезкам: 1, 2, 5, 10 км, или по кругам (есть круги — кнопка «Круги»); нажатие — отрезок (круг) выбран
  // на графике и на карте
  const lapRows = s.total ? laps(s) : [];
  if (s.total && (s.dist > 1000 || lapRows.length)) {
    const byLaps = splitSize === "laps" && lapRows.length > 0, size = typeof splitSize === "number" ? splitSize : 1000;
    const head = h("div", "tk-split-head");
    const word = (n) => (n % 10 === 1 && n % 100 !== 11 ? "круг" : [2, 3, 4].includes(n % 10) && ![12, 13, 14].includes(n % 100) ? "круга" : "кругов");
    // по отрезкам или по кругам — нажатием на надпись (Грегори 2026-12-26)
    const mode = h(lapRows.length ? "button" : "span", lapRows.length ? "tk-split-mode" : "", byLaps ? `По кругам · ${lapRows.length} ${word(lapRows.length)}` : "По отрезкам");
    if (lapRows.length) {
      mode.type = "button";
      mode.title = byLaps ? "Показать по отрезкам" : "Показать по кругам";
      mode.addEventListener("click", () => { splitSize = byLaps ? size : "laps"; settings.set("tracks.split", splitSize); openTrack(id, true); });
    }
    head.append(mode);
    const chip = (value, text) => {
      const b = h("button", "tk-chip" + (value === (byLaps ? "laps" : size) ? " on" : ""), text);
      b.addEventListener("click", () => { splitSize = value; settings.set("tracks.split", value); openTrack(id, true); });
      head.append(b);
    };
    if (s.dist > 1000 && !byLaps) for (const v of [1000, 2000, 5000, 10000]) chip(v, `${v / 1000} км`);
    // отрезок (круг) — столбец, цифры — строки (Грегори 2026-12-21: «поменять местами строки и столбцы»); столбцы
    // прокручиваются вбок внутри таблицы, окно не расползается
    const list = byLaps ? lapRows : splits(s, size);
    // отрезок «от–до» в км: 0–1, 1–2… последний неполный — с десятыми
    const kmv = (v) => { const r = Math.round(v * 10) / 10; return dec(r, Number.isInteger(r) ? 0 : 1); };
    // строка — [подпись, значения, род единиц]: нажатие на подпись — другие единицы, как и у цифр трека
    const named = (label, kind) => (unit(kind) ? `${label}, ${unit(kind)}` : label);
    const lines = [
      [byLaps ? "круг" : "км", list.map((r, i) => (byLaps ? String(i + 1) : `${kmv(s.profile[r.from][0] / 1000)}–${kmv(s.profile[r.to][0] / 1000)}`))],
      ...(byLaps ? [[named("дистанция", "dist"), list.map((r) => num("dist", r.dist)), "dist"]] : []),
      [named(byLaps ? "время круга" : "время", "dur"), list.map((r) => (r.time ? num("dur", r.time) : "")), "dur"],
      [named("средняя", "speed"), list.map((r) => (r.time ? num("speed", r.dist / (r.time / 3600000) / 1000) : "")), "speed"],
      [named("макс.", "speed"), list.map((r) => (r.maxV != null ? num("speed", r.maxV) : "")), "speed"],
      [named("набор", "ele"), list.map((r) => num("ele", r.up)), "ele"],
      [named("сброс", "ele"), list.map((r) => num("ele", r.down)), "ele"],
      [named("высота", "ele"), list.map((r) => (r.minE != null ? `${num("ele", r.minE)}–${num("ele", r.maxE)}` : "")), "ele"],
    ];
    const cols = list.map(() => []);
    const table = h("table", "tk-splits"), thead = h("thead"), body = h("tbody");
    lines.forEach(([label, values, kind], k) => {
      const tr = h("tr"), name = h("th", "", label);
      if (kind) { name.classList.add("tk-units"); tr.classList.toggle("tk-units-on", unitChanged(kind)); name.addEventListener("click", () => switchUnits([kind])); }
      tr.append(name);
      values.forEach((v, j) => {
        const cell = h(k ? "td" : "th", "", v);
        cell.title = byLaps ? "Выбрать этот круг" : "Выбрать этот отрезок";
        cell.addEventListener("click", () => {
          const r = list[j];
          Object.assign(sel, { a: r.from, b: r.to });
          if (sel.a < sel.v0 || sel.b > sel.v1) { sel.v0 = 0; sel.v1 = last; openTrack(id, true); return; }
          c?.place();
          showSel(true);
        });
        cols[j].push(cell);
        tr.append(cell);
      });
      (k ? body : thead).append(tr);
    });
    markSplit = () => list.forEach((r, j) => cols[j].forEach((x) => x.classList.toggle("on", r.from === sel.a && r.to === sel.b)));
    table.append(thead, body);
    const wrap = h("div", "tk-splits-wrap");
    wrap.append(table);
    splitNodes.push(head, wrap);
  }
  nodes.push(...splitNodes, ...photoNodes, ...chartNodes);

  nodes.push(h("p", "pb-hint", `Точек: ${s.points}${t.segs.length > 1 ? `, кусков записи: ${t.segs.length}` : ""}${t.file ? ` · файл «${t.file}»` : ""}`
    + (e ? ` в папке альбома «${e.albumTitle}» — правка записывается в него, исходник — в «${ORIGINALS}»` : "")));
  if (t.orig) {
    const r = h("button", "text-btn tk-restore", "Вернуть трек как в файле");
    r.title = "Отменить все правки";
    r.addEventListener("click", async () => {
      if (!confirm("Отменить все правки и вернуть трек как в файле?")) return;
      if (e) { await restoreAlbum(t); sel = null; await getTrack(id); draw(); openTrack(id, true); return; }
      const orig = t.orig;
      edit(t, orig);
      delete t.orig;
      persist(t);
      sel = null;
      openTrack(id, true);
    });
    nodes.push(r);
  }
  panel.body.replaceChildren(...nodes);
  if (c) showSel(true);
  if (!again) panel.body.scrollTop = 0;
}

// лента «Фото на треке»: щелчок — снимок на карте (кружок крупнее, белая точка на графике), второй щелчок
// или двойной — галерея всех снимков трека с этого
function photoStrip(t) {
  const head = h("div", "pb-sub tk-section", `Фото на треке · ${trackPhotos.length}`);
  const row = h("div", "tk-photos");
  const ids = trackPhotos.map((x) => x.id);
  for (const x of trackPhotos) {
    const cell = h("button", "tk-photo");
    cell.type = "button";
    cell.title = `${clock(x.t)} · ${x.name}${x.video ? " (ролик)" : ""} — щелчок: где снято, ещё раз — смотреть`;
    cell.dataset.id = x.id;
    cell.classList.toggle("on", x.id === photoPick);
    const img = h("img", "");
    img.alt = "";
    x.thumb().then((u) => { if (u) img.src = u; }).catch(() => {});
    cell.append(img, h("span", "tk-photo-time", clock(x.t)));
    cell.addEventListener("click", () => {
      if (photoPick === x.id) { x.open(ids); return; }
      pickPhoto(x);
      if (!ctx.map.getBounds().contains(x.pt)) ctx.map.easeTo({ center: x.pt, duration: 600 });
    });
    cell.addEventListener("dblclick", () => x.open(ids));
    row.append(cell);
  }
  return [head, row];
}

// снимок выбран — в ленте рамкой (лента прокручена к нему), на треке — белая точка; с карты — и окно снимка с его
// альбомом (Грегори 2026-11-27: «С треками все классно, но не понятно к какому альбому»)
let photoPopup = null;
function pickPhoto(x, popup = false) {
  photoPick = x.id;
  hoverPt = [...x.pt];
  for (const b of panel.body.querySelectorAll(".tk-photo")) {
    b.classList.toggle("on", b.dataset.id === x.id);
    if (b.dataset.id === x.id && popup) b.scrollIntoView({ block: "nearest", inline: "center", behavior: "smooth" });
  }
  draw();
  photoPopup?.remove();
  photoPopup = null;
  if (!popup) return;
  const t = tracks.get(openId), ids = trackPhotos.map((p) => p.id);
  const box = h("div", "");
  const img = Object.assign(h("img", "popup-photo"), { alt: "" });
  Object.assign(img.style, { height: "160px", objectFit: "cover", cursor: "zoom-in" });
  img.title = "Смотреть снимки трека с этого";
  img.addEventListener("click", () => x.open(ids));
  x.thumb().then((u) => { if (u) img.src = u; }).catch(() => {});
  box.append(img);
  if (x.albumId) {
    const a = h("button", "text-btn tk-photo-album");
    a.type = "button";
    a.innerHTML = svg(ALBUM_D, 18);
    a.append(`Альбом «${x.albumTitle}»`);
    a.title = "Открыть альбом снимка";
    a.addEventListener("click", () => toAlbum(x.albumId, x.albumTitle));
    box.append(a);
  } else box.append(h("div", "popup-row", "Галерея телефона"));
  box.append(h("div", "popup-sub", [clock(x.t), x.name].filter(Boolean).join(" · ")));
  photoPopup = keepPopup(new ctx.maplibregl.Popup({ offset: ctx.map.getZoom() >= THUMB_ZOOM && thumbImgs.get(x.id) ? 26 : 10, maxWidth: "280px" }))
    .setLngLat(x.pt).setDOMContent(box).addTo(ctx.map);
}

// альбомы трека: альбом его папки и альбомы снимков на треке — строками, щелчок — альбом.
// Раньше был только значок в шапке и только у трека из папки альбома (Грегори 2026-11-27: «Не понятно когда
// появляется значек в треках открыть альбом»)
function albumLinks(t) {
  const by = new Map();
  if (t.album) by.set(t.album.albumId, { id: t.album.albumId, title: t.album.albumTitle, n: 0, own: true });
  for (const x of trackPhotos) {
    if (!x.albumId) continue;
    if (!by.has(x.albumId)) by.set(x.albumId, { id: x.albumId, title: x.albumTitle, n: 0 });
    by.get(x.albumId).n++;
  }
  if (!by.size) return [];
  const list = h("div", "tk-albums");
  for (const a of by.values()) {
    const b = h("button", "text-btn tk-album-link");
    b.type = "button";
    b.innerHTML = svg(ALBUM_D, 20);
    b.append(a.title);
    if (a.n || a.own) b.append(h("span", "tk-album-n", [a.own ? "папка трека" : "", a.n ? `фото на треке: ${a.n}` : ""].filter(Boolean).join(", ")));
    b.title = `Открыть альбом «${a.title}» в «Моих альбомах»`;
    b.addEventListener("click", () => toAlbum(a.id, a.title));
    list.append(b);
  }
  return [h("div", "pb-sub tk-section", by.size > 1 ? `Альбомы · ${by.size}` : "Альбом"), list];
}

// где лежит трек: файл в папке альбома — путь целиком и «Скопировать»; свой — на этом устройстве
function trackPath(t) {
  const row = h("div", "al-path");
  const e = t.album;
  const text = h("span", "al-path-text", e?.where ? e.where() : `На этом устройстве${t.file ? ` · из файла «${t.file}»` : ""}`);
  text.title = text.textContent;
  row.append(text);
  // открыт через start.bat (core/local.js) — файл трека выделенным в Проводнике
  if (e?.open) row.append(btn(OPEN, "Показать файл трека в Проводнике", async () => { await e.open(); text.textContent = e.where(); }));
  if (e?.copy) {
    const b = btn(COPY, "Скопировать полный путь к папке — вставьте его в адресную строку Проводника", async () => { await e.copy(); text.textContent = e.where(); });
    row.append(b);
  }
  return row;
}

// в приложении снимков галереи на треке нет, потому что не дали разрешения (или дали только на выбранные) —
// кнопка: Android спросит, ответ придёт в window.atlasPhotosChanged
function phoneAskRow() {
  const access = phoneAccess();
  if (access !== "none" && access !== "some") return null;
  const row = h("div", "tk-edit");
  const b = h("button", "text-btn");
  b.type = "button";
  b.innerHTML = svg(ALBUM_D, 20);
  b.append(access === "none" ? "Фото из галереи телефона" : "Выбрать ещё фото из галереи");
  b.title = "Показать на треке снимки и ролики, снятые телефоном за время записи";
  b.addEventListener("click", () => AtlasPhotos.ask());
  row.append(b);
  return row;
}

// папки альбомов есть, но после перезапуска браузер даёт к ним доступ только по нажатию — снимков альбомов на
// треке не видно (Грегори 2026-11-22: «пропали фотки в треках»)
function albumAskRow(access) {
  const row = h("div", "tk-edit");
  const b = h("button", "text-btn");
  b.type = "button";
  b.innerHTML = svg(ALBUM_D, 20);
  b.append(access.title);
  b.title = "Показать на треке снимки из альбомов за время трека";
  b.addEventListener("click", async () => {
    await access.ask();
    photoAsk.clear();
    photoRaw.clear();
    if (openId) openTrack(openId, true);
  });
  row.append(b);
  return row;
}

// ---------- режим в строке поиска ----------
const MODE = { icon: trackIcon(20), title: "Мои треки", placeholder: "Найти трек", tone: "track",
  filter: (text) => renderList(text), exit: () => panel.close() };

async function openPanel() {
  await load();
  // треки из папок со снимками — «Мои альбомы» обходят папки (один раз; дальше сообщают сами)
  if (!albumsAsked) { albumsAsked = true; emit("album-tracks-wanted", { ctx }); }
  renderList("");
  panel.open();
  setSearchMode(MODE);
  showOnMap(true).then(() => { if (isOpen("tracks") && !openId) renderList(); });
  emit("module", { id: "content/tracks", on: true });
}

panel.onClose(() => {
  stopDrawing();
  photoPopup?.remove();
  photoPopup = null;
  spikePts = [];
  liftPieces = null;
  openId = null;
  hoverPt = null;
  selPiece = null;
  searchText = "";
  showOnMap(false);
  if (searchMode() === MODE) setSearchMode(null);
  emit("module", { id: "content/tracks", on: false });
});

let wired = false;
function wire() {
  if (wired || !ctx) return;
  wired = true;
  ctx.map.on("style.load", () => { if (shown) { addLayers(); draw(); } });
  // щелчок по линии — открыть этот трек
  ctx.map.on("click", "tracks-line", (e) => { const id = e.features[0]?.properties.id; if (!drawing && id && id !== openId) openTrack(id); });
  // снимок на треке — выбран (в ленте, окно с его альбомом), ещё раз — галерея снимков трека с него
  for (const layer of ["tracks-photos", "tracks-photo-thumbs"]) {
    ctx.map.on("click", layer, (e) => {
      const x = trackPhotos.find((p) => p.id === e.features[0]?.properties.id);
      if (!x || drawing || e.defaultPrevented) return;
      e.preventDefault();
      if (photoPick === x.id) x.open(trackPhotos.map((p) => p.id)); else pickPhoto(x, true);
    });
    ctx.map.on("mouseenter", layer, () => { ctx.map.getCanvas().style.cursor = "pointer"; });
    ctx.map.on("mouseleave", layer, () => { ctx.map.getCanvas().style.cursor = ""; });
  }
  ctx.map.on("click", drawClick);
  ctx.map.on("mouseenter", "tracks-line", () => { ctx.map.getCanvas().style.cursor = "pointer"; });
  ctx.map.on("mouseleave", "tracks-line", () => { ctx.map.getCanvas().style.cursor = ""; });
}

register({
  id: "content/tracks",
  kind: "content",
  title: "Мои треки",
  tone: "track",
  sends: "место и часы трека — погода во время трека (Open-Meteo); свои треки — в ваш закрытый репозиторий GitHub, только по кнопке «Сохранить на GitHub»",
  hint: "Свои треки из Sports Tracker и других программ: на карте, расстояние, время, высота",
  icon: ICON,
  column: {
    // список треков — сама панель раздела, «+ Открыть трек…» в ней первой строкой
    home: (c) => { ctx = c; wire(); return load().then(openPanel); },
    load: (c) => { ctx = c; wire(); return load(); },
    // первой строкой — «Открыть файл…», потом треки, новые сверху
    items: () => [/* { id: "", title: "Открыть трек…", icon: OPEN_ICON, hint: "GPX или KML" }, */
      { id: "*", title: `Все треки (${index.length + albumIndex.length})`, icon: ICON, selected: isOpen("tracks") }],
    choose: (id, c) => {
      ctx = c;
      wire();
      if (!id) { input.click(); return; } // выбор файла — прямо по нажатию (иначе браузер не откроет окно)
      openPanel();
    },
    isOpen: () => isOpen("tracks"),
    close: () => panel.close(),
  },
  // для проверки
  stats: () => ({ tracks: index.length, albumTracks: albumIndex.length, shown, open: openId ? tracks.get(openId)?.name : null }),
  addText: (name, text) => addFiles([new File([text], name)]),
  exportAll: () => exportAll().then(() => lastExport),
  headKind: () => { panel.el.querySelector(".tk-head-dot")?.click(); return !!panel.el.querySelector(".tk-kind-head .tk-kind-list:not([hidden])"); },
  // выбрать кусок a..b (доли трека 0…1), как ручками на графике
  select: (a, b) => {
    const t = tracks.get(openId), n = stats(t).profile.length - 1;
    Object.assign(sel, { a: Math.round(a * n), b: Math.round(b * n) });
    return openTrack(openId, true);
  },
  // отметить точку на графике (доля трека 0…1), как нажатием
  pinAt: (f) => {
    const t = tracks.get(openId), n = stats(t).profile.length - 1;
    sel.pin = Math.round(f * n);
    return openTrack(openId, true);
  },
  drawAt: (lng, lat) => drawClick({ lngLat: { lng, lat } }),
  reopen: () => openTrack(openId),
  mapThumbs: (xs) => Promise.all(xs.map(mapThumb)).then(() => xs.map((x) => thumbImgs.get(x.id)?.name)),
  statsOf: (text) => { const s = stats(parseFile("x.gpx", text)); delete s.profile; return s; },
  nameParts, joinName,
  lapsOf: (text) => laps(stats(parseFile("x.gpx", text))).map((r) => ({ dist: Math.round(r.dist), time: r.time })),
  // запись трека: проверка подставляет свой AtlasTrack и зовёт это
  recInit: () => recInit(window.atlas?.ctx),
  recPoll: () => recPoll(),
  recKind: () => index.at(-1)?.kind || null,
  recState: () => recDebug(),
});
// запись трека — content/track-rec.js; кнопка записи — сразу при запуске (приложение Android), над «Навигацией»
recSetup({ get ctx() { return ctx; }, set ctx(c) { ctx = c; }, get index() { return index; }, get openId() { return openId; },
  tracks, panel, MODE, load, wire, renderList, openTrack, showOnMap, showPt, KINDS, kindOf, kindPicker, factTiles });
recInit(window.atlas?.ctx);
