// Куда идти (Грегори, 2026-11-03: «не навигация — только ориентация заранее выбранных точек»).
// Это основа: точка-цель (помнится), на карте — красная метка и пунктир от меня до неё (по дуге
// большого круга), расстояние и сторона света — без сети, где я — от навигации (событие «me»).
// «Проложить путь» — пешком, на велосипеде, на машине: одна линия по дорогам и тропам с длиной и
// временем (сервер маршрутов OpenStreetMap, routing.openstreetmap.de, без ключа). Без подсказок
// на поворотах. По нажатию — и заново, если ушёл с пути (дальше 50 м 10 с): туда уходят начало и конец пути.
// Окно — раздел «Навигация» (content/navigation.js, Грегори 2026-11-04: «окно маршрута — в окно
// поиска»): он шлёт route-target / route-way, отсюда — событие route с тем, что показать.
// В каждом окне на карте при навигации — ряд кнопок (Грегори 2026-11-09): стрелка «Сюда» (точка — цель,
// открывается окно навигации, route-open), «Добавить» (остановка по пути — перед финишем), «Поделиться»,
// «Отметить» (флажок на карте, помнится); вверху окна «⋯» — «Сохранить маршрут» (в список «Куда»),
// «Поделиться маршрутом» (ссылка Google Карт), «Сохранить трек» (файл GPX).
// Маршрут с остановками — запись в списке «Куда» (Грегори 2026-11-10: «добавить точку в любой момент —
// маршрут сразу переписывается с точками и сохраняется в истории как маршрут»): каждая правка (добавили,
// убрали, переставили остановку, сменили способ) — событие route-edit, навигация обновляет запись
import { register, modules, allowed } from "./modules.js";
import { on, emit } from "./events.js";
import { decoratePopups, closeAll, track } from "./popups.js";
import * as settings from "./settings.js";
import { saveFile } from "./save-file.js";
import { boundsOf } from "./util.js";
import { SRC } from "./credits.js";

register({
  id: "core/route",
  kind: "service",
  title: "Путь к точке",
  sends: "начало и конец пути — только по кнопке «Проложить путь» (сервер маршрутов OpenStreetMap)",
  credits: [SRC.osrm],
});
const self = () => modules("service").find((m) => m.id === "core/route");

const OSRM = "https://routing.openstreetmap.de";
const ROUTE_COLOR = "#0a5cff"; // ярко-синий: красный терялся среди дорог (Грегори 2026-11-04)
// цель на карте — синий флажок финиша, цвета навигации (Грегори 2026-11-05: «не мельчи со значком»);
// древко внизу слева — ровно в точке
const FLAG = `<svg viewBox="0 0 44 52" width="44" height="52"><defs><pattern id="go-chk" width="12" height="12" patternUnits="userSpaceOnUse" x="7" y="3">
<rect width="12" height="12" fill="#fff"/><rect width="6" height="6" fill="${"#0a5cff"}"/><rect x="6" y="6" width="6" height="6" fill="${"#0a5cff"}"/></pattern></defs>
<path d="M7 4 Q19 0 25 4 T42 4 V26 Q36 30 25 26 T7 26 Z" fill="url(#go-chk)" stroke="#0a3fb0" stroke-width="2" stroke-linejoin="round"/>
<rect x="3" y="2" width="5" height="49" rx="2.5" fill="#0a3fb0" stroke="#fff" stroke-width="1.5"/></svg>`;
const flagMarker = (ml) => {
  const el = document.createElement("div");
  el.className = "go-flag";
  el.innerHTML = FLAG;
  return new ml.Marker({ element: el, anchor: "bottom-left", offset: [-5, 0] });
};
// свободная часть экрана: открытый барабан справа — путь левее (Грегори 2026-11-10: «с учётом открытого
// барабана, чуть левей»)
const viewPad = (pad = { top: 60, bottom: 60, left: 60, right: 60 }) => {
  const wheel = [...document.querySelectorAll(".wheel:not(.closed)")].map((w) => w.getBoundingClientRect()).find((r) => r.width > 0);
  return wheel && innerWidth > 600 ? { ...pad, right: Math.max(pad.right, Math.round(innerWidth - wheel.left) + 30) } : pad;
};
// показать весь путь: я, точка и линия по дорогам (Грегори 2026-11-05: «при первом „Сюда“ покажи весь путь»)
// поля — под открытую карточку пути; open = false — карточки нет («Позиция: весь путь»)
export const fitPath = (map, pts, open = true) => {
  pts = pts.filter(Boolean);
  if (!map || !pts.length) return;
  const pad = viewPad(innerWidth <= 600 ? { top: open ? Math.round(innerHeight * 0.45) : 90, bottom: 90, left: 40, right: 40 } : { top: 110, bottom: 110, left: open ? 440 : 90, right: 90 });
  if (pts.length < 2) { map.flyTo({ center: pts[0], zoom: Math.max(map.getZoom(), 14), duration: 1500 }, { navFollow: true }); return; }
  map.fitBounds(boundsOf(pts), { padding: pad, maxZoom: 16, duration: 1500 }, { navFollow: true });
};
const svg = (d) => `<svg viewBox="0 0 24 24" width="20" height="20"><path fill="currentColor" d="${d}"/></svg>`;
// значки — те же, что у видов активности треков (Pictogrammers MDI)
export const WAYS = [
  { id: "foot", title: "Пешком", icon: svg("M14.12,10H19V8.2H15.38L13.38,4.87C13.08,4.37 12.54,4.03 11.92,4.03C11.74,4.03 11.58,4.06 11.42,4.11L6,5.8V11H7.8V7.33L9.91,6.67L6,22H7.8L10.67,13.89L13,17V22H14.8V15.59L12.31,11.05L13.04,8.18M14,3.8C15,3.8 15.8,3 15.8,2C15.8,1 15,0.2 14,0.2C13,0.2 12.2,1 12.2,2C12.2,3 13,3.8 14,3.8Z") },
  { id: "bike", title: "На велосипеде", icon: svg("M5,20.5A3.5,3.5 0 0,1 1.5,17A3.5,3.5 0 0,1 5,13.5A3.5,3.5 0 0,1 8.5,17A3.5,3.5 0 0,1 5,20.5M5,12A5,5 0 0,0 0,17A5,5 0 0,0 5,22A5,5 0 0,0 10,17A5,5 0 0,0 5,12M14.8,10H19V8.2H15.8L13.86,4.93C13.57,4.43 13,4.1 12.4,4.1C11.93,4.1 11.5,4.29 11.2,4.6L7.5,8.29C7.19,8.6 7,9 7,9.5C7,10.13 7.33,10.66 7.85,10.97L11.2,13V18H13V11.5L10.75,9.85L13.07,7.5M19,20.5A3.5,3.5 0 0,1 15.5,17A3.5,3.5 0 0,1 19,13.5A3.5,3.5 0 0,1 22.5,17A3.5,3.5 0 0,1 19,20.5M19,12A5,5 0 0,0 14,17A5,5 0 0,0 19,22A5,5 0 0,0 24,17A5,5 0 0,0 19,12M16,4.8C17,4.8 17.8,4 17.8,3C17.8,2 17,1.2 16,1.2C15,1.2 14.2,2 14.2,3C14.2,4 15,4.8 16,4.8Z") },
  { id: "car", title: "На машине", icon: svg("M5,11L6.5,6.5H17.5L19,11M17.5,16A1.5,1.5 0 0,1 16,14.5A1.5,1.5 0 0,1 17.5,13A1.5,1.5 0 0,1 19,14.5A1.5,1.5 0 0,1 17.5,16M6.5,16A1.5,1.5 0 0,1 5,14.5A1.5,1.5 0 0,1 6.5,13A1.5,1.5 0 0,1 8,14.5A1.5,1.5 0 0,1 6.5,16M18.92,6C18.72,5.42 18.16,5 17.5,5H6.5C5.84,5 5.28,5.42 5.08,6L3,12V20A1,1 0 0,0 4,21H5A1,1 0 0,0 6,20V19H18V20A1,1 0 0,0 19,21H20A1,1 0 0,0 21,20V12L18.92,6Z") },
];
const icon = (d, size = 26) => `<svg viewBox="0 0 24 24" width="${size}" height="${size}"><path fill="currentColor" d="${d}"/></svg>`;
export const NAV_ARROW = icon("M12 2 4.5 20.29l.71.71L12 18l6.79 3 .71-.71z");
export const ADD_ICON = icon("M12,20C7.59,20 4,16.41 4,12C4,7.59 7.59,4 12,4C16.41,4 20,7.59 20,12C20,16.41 16.41,20 12,20M12,2A10,10 0 0,0 2,12A10,10 0 0,0 12,22A10,10 0 0,0 22,12A10,10 0 0,0 12,2M13,7H11V11H7V13H11V17H13V13H17V11H13V7Z");
export const SHARE_ICON = icon("M18,16.08C17.24,16.08 16.56,16.38 16.04,16.85L8.91,12.7C8.96,12.47 9,12.24 9,12C9,11.76 8.96,11.53 8.91,11.3L15.96,7.19C16.5,7.69 17.21,8 18,8A3,3 0 0,0 21,5A3,3 0 0,0 18,2A3,3 0 0,0 15,5C15,5.24 15.04,5.47 15.09,5.7L8.04,9.81C7.5,9.31 6.79,9 6,9A3,3 0 0,0 3,12A3,3 0 0,0 6,15C6.79,15 7.5,14.69 8.04,14.19L15.16,18.34C15.11,18.55 15.08,18.77 15.08,19C15.08,20.61 16.39,21.91 18,21.91C19.61,21.91 20.92,20.61 20.92,19A2.92,2.92 0 0,0 18,16.08Z");
export const MARK_ICON = icon("M12.36,6L12.76,8H18V14H14.64L14.24,12H7V6H12.36M14,4H5V21H7V14H12.6L13,16H20V6H14.4");
export const MARKED_ICON = icon("M14.4,6L14,4H5V21H7V14H12.6L13,16H20V6H14.4Z");
// «⋯» — мельче, вровень с лупой поиска и крестиками (Грегори 2026-11-13)
const MORE_ICON = `<svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor"><circle cx="6" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="18" cy="12" r="1.6"/></svg>`;
export const ARROW = `<svg viewBox="0 0 24 24" width="22" height="22"><path d="M12 2l7 19-7-4-7 4z" fill="currentColor"/></svg>`;
const SIDES = ["на север", "на северо-восток", "на восток", "на юго-восток", "на юг", "на юго-запад", "на запад", "на северо-запад"];

const k = Math.PI / 180;
const distance = (a, b) => {
  const s = Math.sin(((b[1] - a[1]) * k) / 2) ** 2 + Math.cos(a[1] * k) * Math.cos(b[1] * k) * Math.sin(((b[0] - a[0]) * k) / 2) ** 2;
  return 2 * 6371008.8 * Math.asin(Math.min(1, Math.sqrt(s)));
};
const bearing = (a, b) => {
  const la1 = a[1] * k, la2 = b[1] * k, dl = (b[0] - a[0]) * k;
  return (Math.atan2(Math.sin(dl) * Math.cos(la2), Math.cos(la1) * Math.sin(la2) - Math.sin(la1) * Math.cos(la2) * Math.cos(dl)) / k + 360) % 360;
};
// дуга большого круга — издалека прямая на глобусе не ложится на поверхность
function arc(a, b) {
  const v = ([lon, lat]) => [Math.cos(lat * k) * Math.cos(lon * k), Math.cos(lat * k) * Math.sin(lon * k), Math.sin(lat * k)];
  const [p, q] = [v(a), v(b)], w = Math.acos(Math.min(1, p[0] * q[0] + p[1] * q[1] + p[2] * q[2]));
  if (w < 1e-6) return [a, b];
  const n = Math.max(2, Math.ceil(w / (Math.PI / 180))), out = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, s1 = Math.sin((1 - t) * w) / Math.sin(w), s2 = Math.sin(t * w) / Math.sin(w);
    const x = s1 * p[0] + s2 * q[0], y = s1 * p[1] + s2 * q[1], z = s1 * p[2] + s2 * q[2];
    out.push([Math.atan2(y, x) / k, Math.atan2(z, Math.hypot(x, y)) / k]);
  }
  // через линию смены дат — без скачка на 360°
  for (let i = 1; i < out.length; i++) while (out[i][0] - out[i - 1][0] > 180) out[i][0] -= 360;
  for (let i = 1; i < out.length; i++) while (out[i][0] - out[i - 1][0] < -180) out[i][0] += 360;
  return out;
}
export const km = (m) => (m < 1000 ? `${Math.round(m / 10) * 10} м` : `${(m / 1000).toLocaleString("ru", { maximumFractionDigits: m < 10000 ? 1 : 0 })} км`);
export const time = (s) => { const m = Math.max(1, Math.round(s / 60)); return m < 60 ? `${m} мин` : `${Math.floor(m / 60)} ч ${String(m % 60).padStart(2, "0")} мин`; };
const h = (tag, cls, text = "") => Object.assign(document.createElement(tag), { className: cls, textContent: text });
const line = (coords) => ({ type: "FeatureCollection", features: coords ? [{ type: "Feature", geometry: { type: "LineString", coordinates: coords }, properties: {} }] : [] });

// маршрут для планирования дома (Грегори 2026-11-13: «сижу дома, планирую маршрут в Альпах»): Старт → точки → Финиш,
// старт и финиш — по желанию. Первая точка — просто метка; «+» вписывает точку перед финишем; новый Старт заменяет
// прежний, новый Финиш — прежний становится предпоследней точкой (Грегори 2026-11-13); путь пересчитывается. «Моё место» в маршрут не пишется: путь от меня — только если навигация
// включена, и только по нажатию способа (пешком, вело, авто) — программа сама ничего не начинает и не спрашивает.
// «Сюда» при готовом маршруте — новый маршрут: эта точка, затем заготовленный (сам заготовленный не трогается).
// Пройденные точки гаснут только в этой поездке, запись маршрута остаётся целой.
const START = `<svg viewBox="0 0 30 30" width="30" height="30"><circle cx="15" cy="15" r="13" fill="#2e9d43" stroke="#fff" stroke-width="2.5"/><path d="M12 9.5v11l9-5.5z" fill="#fff"/></svg>`;
// «Старт» — слово START в круге (Грегори 2026-11-14)
export const START_ICON = `<svg viewBox="0 0 24 24" width="26" height="26"><circle cx="12" cy="12" r="10.5" fill="none" stroke="currentColor" stroke-width="2"/>`
  + `<text x="12" y="14.4" text-anchor="middle" font-family="Arial, sans-serif" font-size="6.8" font-weight="700" textLength="16" lengthAdjust="spacingAndGlyphs" fill="currentColor">START</text></svg>`;
export const FINISH_ICON = icon("M14.4,6H20V16H13L12.6,14H7V21H5V4H14L14.4,6M14,14H16V12H18V10H16V8H14V10L13,8V6H11V8H9V6H7V8H9V10H7V12H9V10H11V12H13V10L14,12V14M11,10V8H13V10H11M14,10H16V12H14V10Z");

export function initRoute({ map, maplibregl, status }) {
  let target = settings.get("route.target"); // финиш: { lngLat, title }
  let start = null; // старт: { lngLat, title }
  // остановки по пути — между стартом и финишем, по порядку («Добавить» в окне места)
  let stops = [], stopMarkers = [], startMarker = null;
  let done = 0; // пройдено точек с начала — только в этой поездке
  let savedId = null; // запись маршрута в списке «Куда», к которой привязан текущий путь
  let savedName = null, lastGpx = ""; // её своё название (переименовали) — для файла и ссылки
  const all = () => [start, ...stops, target].filter(Boolean);
  const last = () => target || stops[stops.length - 1] || start || null;
  const ahead = () => all().slice(done);
  const next = () => ahead()[0]?.lngLat;
  const same = (a, b) => !!a && !!b && Math.abs(a.lngLat[0] - b.lngLat[0]) < 1e-5 && Math.abs(a.lngLat[1] - b.lngLat[1]) < 1e-5;
  const pt = (p) => ({ lngLat: p.lngLat, title: p.title, address: p.address || "" });
  let me = null, marker = null, route = null, asked = 0; // route: { way, coords, distance, duration, fromMe }

  // что показать окну навигации: точка, где я, расстояние, сторона, стрелка относительно экрана, путь
  let busy = null; // способ, для которого ищем путь
  // кнопки окна места — только при навигации (Грегори 2026-11-14: «без навигации — перебор»): горит её
  // раздел (включена или открыта строка «Куда» — маршрут составляют и дома) или маршрут уже собирается; без
  // неё — одна кнопка «Навигация» (как в барабане) в шапке, на месте «⋯»
  let navLit = false;
  const navUi = () => {
    document.body.classList.toggle("go-nav-off", !navLit && !all().length);
    for (const b of document.querySelectorAll(".go-navon")) { const lit = !document.body.classList.contains("go-nav-off"); b.classList.toggle("on", lit); b.title = lit ? "Выключить навигацию" : "Навигация — маршрут сюда"; }
  };
  on("module", ({ id, on: v }) => { if (id === "content/navigation") { navLit = !!v; navUi(); } });
  const show = () => {
    navUi();
    const nx = me && next(), d = nx ? distance(me, nx) : null, b = nx ? bearing(me, nx) : null;
    const way = route && WAYS.find((w) => w.id === route.way);
    const pts = all();
    // осталось (крупные цифры внизу справа, Грегори 2026-11-24): по пути — от меня до его непройденной части и
    // её длина, время — та же доля от времени пути; без пути — прямыми через оставшиеся точки
    let restM = null, restS = null;
    const rp = me && restPath();
    if (rp?.length) {
      restM = rp[0] === me ? 0 : distance(me, rp[0]);
      for (let i = 1; i < rp.length; i++) restM += distance(rp[i - 1], rp[i]);
      restS = route.distance ? route.duration * Math.min(1, restM / route.distance) : null;
    } else if (me && ahead().length) {
      const chain = [me, ...ahead().map((p) => p.lngLat)];
      restM = 0;
      for (let i = 1; i < chain.length; i++) restM += distance(chain[i - 1], chain[i]);
    }
    emit("route", {
      // прибытие — часы, когда буду на месте (ROADMAP: «осталось — время, расстояние, прибытие»)
      rest: restM === null ? null : { m: restM, s: restS, text: km(restM), time: restS === null ? "" : time(restS),
        arrive: restS === null ? "" : new Date(Date.now() + restS * 1000).toLocaleTimeString("ru", { hour: "2-digit", minute: "2-digit" }) },
      target: last(), start, finish: target, saved: savedId, me: !!me, busy, stops: stops.map((s) => s.title),
      points: pts.map((p, i) => ({ title: p.title, address: p.address || "", role: p === start ? "start" : p === target ? "finish" : "stop", n: stops.indexOf(p) + 1, done: i < done })),
      canRoute: allowed(self()) && (pts.length > 1 || (!!me && pts.length > 0)),
      distance: d, side: b === null ? "" : SIDES[Math.round(b / 45) % 8], arrow: b === null ? 0 : b - map.getBearing(),
      main: d === null ? "" : `${km(d)} ${SIDES[Math.round(b / 45) % 8]}`,
      route: route && { way: route.way, title: way.title, distance: route.distance, duration: route.duration, text: `${way.title}: ${km(route.distance)} · ${time(route.duration)}`, points: route.coords.length },
      // линия маршрута для «Скачать вдоль маршрута» (core/offline.js): проложенный путь, иначе прямые между точками
      line: route ? route.coords : pts.map((p) => p.lngLat),
    });
  };

  // пройденное стирается: путь — от меня (Грегори 2026-11-06: «показывать только оставшийся путь»; 2026-12-05:
  // «маршрут должен заканчиваться на стрелке навигации» — раньше путь шёл от ближайшей вершины, а она могла
  // остаться позади: от меня назад к ней и снова вперёд, длинный хвост зигзагом). Где я на пути — ближайший
  // отрезок, ищем вперёд от прежнего (назад по пути не прыгает) и не дальше 1,5 км (туда и обратно по той же
  // дороге — не на обратный); passed — номер отрезка, на котором я
  let passed = 0;
  const onPath = (p) => {
    const c = route.coords, ky = 6371008.8 * k, kx = ky * Math.cos(p[1] * k);
    let best = null, ahead = 0;
    for (let i = Math.min(passed, c.length - 2); i < c.length - 1; i++) {
      const ax = (c[i][0] - p[0]) * kx, ay = (c[i][1] - p[1]) * ky, dx = (c[i + 1][0] - p[0]) * kx - ax, dy = (c[i + 1][1] - p[1]) * ky - ay;
      const len = dx * dx + dy * dy, t = len ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len)) : 0, d = Math.hypot(ax + t * dx, ay + t * dy);
      if (!best || d < best.d) best = { i, d, at: [c[i][0] + t * (c[i + 1][0] - c[i][0]), c[i][1] + t * (c[i + 1][1] - c[i][1])] };
      ahead += Math.sqrt(len);
      if (ahead > 1500 && best.d < 60) break;
    }
    return best;
  };
  // оставшийся путь: от меня — прямо к следующей точке пути (рядом с ним) или через ближайшую точку пути (в
  // стороне); дальше 60 м — к прежнему месту на пути
  const restPath = () => {
    if (!route) return null;
    if (!me || !route.fromMe) return route.coords;
    if (route.coords.length < 2) return [me, ...route.coords];
    const b = onPath(me);
    if (b.d >= 60) return [me, ...route.coords.slice(passed)];
    passed = b.i;
    return [me, ...(b.d > 15 ? [b.at] : []), ...route.coords.slice(passed + 1)];
  };
  // на машине стрелка — на пути (core/controls.js спрашивает): ближайшая точка пути и его направление там
  on("nav-snap", (req) => {
    if (!route?.fromMe || route.coords.length < 2) return;
    const b = onPath(req.at);
    if (b.d <= req.max) req.out = { at: b.at, bearing: bearing(route.coords[b.i], route.coords[b.i + 1]) };
  }, { replay: false });
  // ушёл с пути (ROADMAP: «путь заново, если ушёл с него — дальше 50 м 10 с»): тем же способом от меня, карта при этом
  // не прыгает; расстояние — до ближайшего отрезка оставшейся линии, раз в секунду; заново — не чаще раза в 30 с
  const OFF_M = 50, OFF_MS = 10000, AGAIN_MS = 30000;
  let offSince = 0, offChecked = 0, rerouted = 0, offTimer = 0;
  const fromPath = (p) => {
    const c = route.coords, ky = 6371008.8 * k, kx = ky * Math.cos(p[1] * k);
    let best = Infinity;
    for (let i = Math.max(1, passed); i < c.length; i++) {
      const ax = (c[i - 1][0] - p[0]) * kx, ay = (c[i - 1][1] - p[1]) * ky, dx = (c[i][0] - p[0]) * kx - ax, dy = (c[i][1] - p[1]) * ky - ay;
      const len = dx * dx + dy * dy, t = len ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len)) : 0;
      best = Math.min(best, Math.hypot(ax + t * dx, ay + t * dy));
    }
    return best;
  };
  const offPath = () => {
    if (!me || !route?.fromMe || busy) { offSince = 0; return; }
    const now = Date.now();
    if (now - offChecked < 1000) return;
    offChecked = now;
    if (fromPath(me) <= OFF_M) { offSince = 0; return; }
    offSince ||= now;
    // стою — новых замеров нет: проверить ещё раз, когда выйдет срок
    clearTimeout(offTimer);
    offTimer = setTimeout(offPath, Math.max(OFF_MS - (now - offSince), AGAIN_MS - (now - rerouted), 0) + 1100);
    if (now - offSince < OFF_MS || now - rerouted < AGAIN_MS || !navigator.onLine || !allowed(self())) return;
    rerouted = now; offSince = 0;
    ask(WAYS.find((w) => w.id === route.way), true, true);
  };
  // пунктир: от меня через оставшиеся точки (навигация включена) или просто по точкам маршрута
  const draw = () => {
    const pts = me ? [me, ...ahead().map((p) => p.lngLat)] : all().map((p) => p.lngLat);
    map.getSource("go-line")?.setData(line(pts.length > 1 ? pts.slice(1).flatMap((p, i) => arc(pts[i], p)) : null));
    map.getSource("go-route")?.setData(line(restPath()));
  };
  const addLayers = () => {
    if (map.getSource("go-line")) return;
    map.addSource("go-line", { type: "geojson", data: line(null) });
    map.addSource("go-route", { type: "geojson", data: line(null) });
    map.addLayer({ id: "go-route-casing", type: "line", source: "go-route", layout: { "line-join": "round", "line-cap": "round" },
      paint: { "line-color": "#fff", "line-width": 10 } });
    map.addLayer({ id: "go-route", type: "line", source: "go-route", layout: { "line-join": "round", "line-cap": "round" },
      paint: { "line-color": ROUTE_COLOR, "line-width": 6 } });
    map.addLayer({ id: "go-line", type: "line", source: "go-line", layout: { "line-cap": "round" },
      paint: { "line-color": "#e53935", "line-width": 2.5, "line-dasharray": [2, 2] } });
    draw();
  };
  // линии пути — поверх всех слоёв (модули добавляют свои позже, и путь уходил под дороги —
  // Грегори 2026-11-04: «проложенный маршрут не видно»)
  const LAYERS = ["go-route-casing", "go-route", "go-line"];
  const raise = () => {
    const ids = map.getLayersOrder(); // не getStyle(): он копирует весь стиль на каждое styledata
    if (ids.slice(-LAYERS.length).join() !== LAYERS.join()) for (const id of LAYERS) if (map.getLayer(id)) map.moveLayer(id);
  };
  map.on("styledata", () => { if (map.getLayer("go-line")) raise(); });
  map.on("style.load", addLayers);
  if (map.isStyleLoaded()) addLayers();

  // окно отметки или точки маршрута (Грегори 2026-11-10): то же окно места с кнопками; крестик окна —
  // удалить (отметку, остановку, финиш), оставить — щелчок мимо или Esc
  const itemPopup = (p, role, remove, removeTitle) => {
    closeAll();
    const box = document.createElement("div");
    box.append(h("div", "popup-title", p.title), ...(p.address ? [h("div", "popup-sub", p.address)] : []), h("div", "popup-role", role));
    const popup = new maplibregl.Popup({ offset: 26, maxWidth: "280px" }).setLngLat(p.lngLat).setDOMContent(box);
    popup.atlasRemove = { fn: remove, title: removeTitle };
    track(popup).addTo(map);
    return popup;
  };
  const pointEl = (el, open) => {
    el.addEventListener("click", (e) => { e.stopPropagation(); open(); });
    return el;
  };
  // точки на карте: старт — зелёный кружок, остановки — синие с номером, финиш — флажок; пройденные — бледнее
  const drawPoints = () => {
    const passed_ = new Set(all().slice(0, done));
    stopMarkers.forEach((m) => m.remove());
    stopMarkers = stops.map((s, i) => {
      const el = pointEl(h("div", "go-stop", String(i + 1)), () => {
        const k = stops.indexOf(s);
        if (k >= 0) itemPopup(s, `Остановка ${k + 1}`, () => { const j = stops.indexOf(s); if (j >= 0) removeStop(j); }, "Убрать остановку");
      });
      el.title = s.title;
      el.classList.toggle("go-passed", passed_.has(s));
      return new maplibregl.Marker({ element: el }).setLngLat(s.lngLat).addTo(map);
    });
    startMarker?.remove();
    startMarker = null;
    if (start) {
      const el = pointEl(h("div", "go-start"), () => start && itemPopup(start, "Старт", removeStart, "Убрать старт"));
      el.innerHTML = START;
      el.title = start.title;
      el.classList.toggle("go-passed", passed_.has(start));
      startMarker = new maplibregl.Marker({ element: el }).setLngLat(start.lngLat).addTo(map);
    }
    marker?.remove();
    marker = target ? flagMarker(maplibregl).setLngLat(target.lngLat).addTo(map) : null;
    if (marker) pointEl(marker.getElement(), () => target && itemPopup(target, "Финиш", removeFinish, "Убрать финиш"));
  };
  // любая правка точек: запись в «Куда», точки, пунктир; путь уже проложен — заново тем же способом
  const changed = () => {
    const w = route && WAYS.find((x) => x.id === route.way);
    route = null;
    done = Math.min(done, Math.max(0, all().length - 1));
    passed = 0;
    edited();
    drawPoints();
    draw();
    show();
    if (w) ask(w, true);
  };
  // финиш убрали: остановки остались — последняя становится финишем; нет — остаётся старт; нет и его — пусто
  const removeFinish = () => {
    if (!target) return;
    if (!stops.length && !start) { emit("route-target", null); return; }
    const l = stops.pop();
    target = l ? pt(l) : null;
    changed();
  };
  const removeStart = () => {
    if (!start) return;
    if (!stops.length && !target) { emit("route-target", null); return; }
    start = null;
    changed();
  };
  // точка или запись маршрута из списка «Куда» (null — убрать всё); путь сам не прокладывается
  const setTarget = (t) => {
    start = t?.start ? pt(t.start) : null;
    stops = t?.stops ? t.stops.map(pt) : [];
    savedId = t?.saved || null;
    savedName = t?.name || null;
    target = t && { lngLat: t.lngLat, title: t.title, address: t.address };
    route = null;
    busy = null;
    asked++;
    done = 0;
    settings.set("route.target", t);
    drawPoints();
    passed = 0;
    draw();
    show();
  };
  // правка маршрута — в его запись в списке «Куда» (записи ещё нет — появляется). Одна точка — ещё метка, не
  // маршрут (force — «Сохранить маршрут», «Точки маршрута»)
  const edited = (force = false) => {
    const pts = all();
    if (!pts.length || (pts.length < 2 && !force)) return;
    savedId ||= `r${Date.now()}`;
    const fin = target || (stops.length ? stops[stops.length - 1] : start);
    const mid = target ? stops : stops.slice(0, -1);
    emit("route-edit", { saved: savedId, ...(start && fin !== start ? { start: pt(start) } : {}), lngLat: fin.lngLat, title: fin.title, address: fin.address || "",
      stops: mid.map(pt), way: route?.way || busy || null });
  };
  // «Старт» — прежний становится второй точкой, «Финиш» — прежний предпоследней (Грегори 2026-11-14: правка
  // того же маршрута, его запись в «Куда»); «+» — перед финишем (нет финиша — в конец)
  const setStart = (p) => {
    if (same(p, start)) return;
    stops = stops.filter((s) => !same(s, p));
    if (start) stops.unshift(start);
    start = pt(p);
    changed();
  };
  const setFinish = (p) => {
    if (same(p, target)) return;
    stops = stops.filter((s) => !same(s, p));
    if (target) stops.push(target);
    target = pt(p);
    changed();
  };
  const addStop = (p) => {
    if (all().some((x) => same(x, p))) return;
    stops.push(pt(p));
    changed();
  };
  const removeStop = (i) => {
    stops.splice(i, 1);
    if (!all().length) { emit("route-target", null); return; }
    changed();
  };
  // «Сюда»: маршрута нет или одна точка — она цель (путь от меня); готовый маршрут — новый: эта точка, затем
  // заготовленный (Грегори 2026-11-13: «может попаду в старт, может нужно будет круг»); «Сюда» на первой
  // точке маршрута — сам маршрут, от меня
  const here = (p) => {
    const pts = all();
    if (pts.length < 2) { setTarget(p); emit("route-open", p); return; }
    done = 0;
    if (same(p, pts[0])) { draw(); show(); emit("route-added"); return; }
    start = pt(p);
    target = pts[pts.length - 1];
    stops = pts.slice(0, -1);
    savedId = null; savedName = null;
    emit("route-name", null);
    changed();
    emit("route-added");
  };

  // путь по дорогам: один запрос по нажатию; пока ждали — сменили точку или способ — ответ не нужен. Навигация
  // включена — от меня к началу и дальше по маршруту; выключена — по точкам маршрута. quiet — заново, когда ушёл с
  // пути: весь путь на экран не ставится, не нашёлся — остаётся прежний
  const ask = async (way, again = false, quiet = false) => {
    const pts = me ? [me, ...ahead().map((p) => p.lngLat)] : all().map((p) => p.lngLat);
    if (pts.length < 2 || !allowed(self())) return;
    if (route?.way === way.id && !again) { route = null; draw(); show(); return; } // второе нажатие — убрать путь
    const n = ++asked;
    busy = way.id;
    show();
    try {
      const via = pts.map((p) => p.map((x) => x.toFixed(6)).join(",")).join(";");
      const res = await fetch(`${OSRM}/routed-${way.id}/route/v1/driving/${via}?overview=full&geometries=geojson`);
      const r = res.ok ? (await res.json()).routes?.[0] : null;
      if (n !== asked) return;
      busy = null;
      if (!r) { if (!quiet) { status("Путь не найден"); setTimeout(() => status(""), 4000); } show(); return; }
      route = { way: way.id, coords: r.geometry.coordinates, distance: r.distance, duration: r.duration, fromMe: !!me };
      passed = 0;
      if (savedId) edited(); // способ — тоже часть маршрута
      if (!quiet) fitPath(map, [...(me ? [me] : []), ...route.coords]); // путь пришёл — весь на экран
    } catch {
      if (n !== asked) return;
      busy = null;
      if (!quiet) { status("Не удаётся проложить путь"); setTimeout(() => status(""), 4000); }
    }
    draw();
    show();
  };

  // навигацию выключили — проложенный путь убирается (точка остаётся; Грегори 2026-11-04)
  on("me", (p) => {
    const had = !!me;
    me = p?.lngLat || null;
    if (!me && route?.fromMe) { route = null; asked++; }
    // дошёл до точки — она пройдена (бледнеет), дальше — к следующей; сам маршрут не меняется
    const pts = all();
    if (me && done < pts.length - 1 && distance(me, pts[done].lngLat) < 40) { done++; drawPoints(); }
    // «Сюда» без места неактивна (Грегори 2026-11-13)
    if (had !== !!me) document.querySelectorAll(".go-here").forEach((b) => (b.disabled = !me));
    offPath();
    draw();
    show();
  });
  let turning = 0; // поворот карты — подпись стороны раз за кадр, а не на каждое событие
  map.on("rotate", () => { turning ||= requestAnimationFrame(() => { turning = 0; show(); }); });

  // ---------- отметки: флажки на карте, помнятся (только на этом устройстве) ----------
  const MARKS = "route.marks";
  let marks = settings.get(MARKS, []), markMarkers = [];
  const markId = (p) => `${p.lngLat[0].toFixed(5)},${p.lngLat[1].toFixed(5)}`;
  const isMarked = (p) => marks.some((m) => markId(m) === markId(p));
  const drawMarks = () => {
    markMarkers.forEach((m) => m.remove());
    markMarkers = marks.map((m) => {
      const el = h("div", "go-mark");
      el.innerHTML = MARKED_ICON;
      el.title = m.title;
      // щелчок по флажку — окно этого места с теми же кнопками; крестик окна — снять отметку
      pointEl(el, () => itemPopup(m, "Отметка", () => { if (isMarked(m)) toggleMark(m); }, "Снять отметку"));
      return new maplibregl.Marker({ element: el, anchor: "bottom-left", offset: [-4, 0] }).setLngLat(m.lngLat).addTo(map);
    });
  };
  const toggleMark = (p) => {
    marks = isMarked(p) ? marks.filter((m) => markId(m) !== markId(p)) : [...marks, { lngLat: p.lngLat, title: p.title, address: p.address || "" }];
    settings.set(MARKS, marks.length ? marks : null);
    drawMarks();
  };
  drawMarks();

  // ---------- окно места: «Сюда», «Старт», «Добавить», «Финиш», «Поделиться», «Отметить»; «⋯» вверху ----------
  // Кнопки — при навигации (см. navUi), маршрут составляют и без GPS; «Сюда» без моего места неактивна
  // место из окна: названия нет — первая часть адреса, адрес — подписью; адреса нет — координаты
  const placeOf = (popup, content) => {
    const { lng, lat } = popup.getLngLat();
    const named = content.querySelector(".popup-title")?.textContent?.trim();
    const addr = content.querySelector(".popup-sub")?.textContent?.trim() || "";
    const coords = `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
    const title = named || addr.split(", ").slice(0, 2).join(", ") || coords;
    return { lngLat: [lng, lat], title, address: named ? addr : addr || (title === coords ? "" : coords) };
  };
  const button = (cls, title, html, fn) => {
    const b = h("button", cls);
    Object.assign(b, { type: "button", title, innerHTML: html });
    b.addEventListener("click", (e) => { e.stopPropagation(); fn(b); });
    return b;
  };
  // «Поделиться» — ссылка Google Карт (Грегори 2026-11-10): на телефоне — системное окно, иначе — в буфер
  const ll = (p) => p.lngLat.slice().reverse().map((x) => x.toFixed(6)).join(",");
  const send = async (title, text, url, done) => {
    try {
      if (navigator.share) { await navigator.share({ title, text, url }); return; }
      await navigator.clipboard.writeText(`${title} — ${url}`);
      status(done); setTimeout(() => status(""), 3000);
    } catch { /* отказались от «Поделиться» */ }
  };
  const share = (p) => send(p.title, p.title, `https://www.google.com/maps/search/?api=1&query=${ll(p)}`, "Ссылка на место скопирована");
  // маршрут — ссылка «Как добраться» Google Карт: начало — там, где её откроют, через остановки к финишу
  const MODES = { foot: "walking", bike: "bicycling", car: "driving" };
  const routeUrl = (t, via, way) => "https://www.google.com/maps/dir/?api=1&destination=" + ll(t)
    + (via.length ? "&waypoints=" + encodeURIComponent(via.map(ll).join("|")) : "") + (MODES[way] ? "&travelmode=" + MODES[way] : "");
  const shareRoute = (p) => {
    const pts = all().length ? all() : [p], t = pts[pts.length - 1], via = pts.slice(0, -1);
    send(`Маршрут: ${savedName || t.title}`, via.length ? `${via.map((x) => x.title).join(" → ")} → ${t.title}` : t.title,
      routeUrl(t, via, route?.way || null), "Ссылка на маршрут скопирована");
  };
  // «Сохранить трек» — файл GPX: точки маршрута (остановки и финиш) и линия пути по дорогам, если проложен;
  // не проложен — прямые от точки к точке
  const ESC = { "<": "&lt;", ">": "&gt;", "&": "&amp;", "\"": "&quot;" };
  const xml = (t) => String(t).replace(/[<>&"]/g, (c) => ESC[c]);
  const gpt = (tag, [lng, lat], inner = "") => `<${tag} lat="${lat.toFixed(6)}" lon="${lng.toFixed(6)}">${inner}</${tag}>`;
  const gpx = (p) => {
    const pts = all().length ? all() : [p], t = pts[pts.length - 1];
    const name = savedName || t.title;
    const wpts = pts.map((x, i) => gpt("wpt", x.lngLat, `<name>${xml(i < pts.length - 1 ? `${i + 1}. ${x.title}` : x.title)}</name>`));
    const path = all().length && route ? `<trk><name>${xml(name)}</name><trkseg>${route.coords.map((c) => gpt("trkpt", c)).join("")}</trkseg></trk>`
      : `<rte><name>${xml(name)}</name>${[...(me && !start ? [{ lngLat: me }] : []), ...pts].map((x) => gpt("rtept", x.lngLat)).join("")}</rte>`;
    return `<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="Atlas" xmlns="http://www.topografix.com/GPX/1/1">\n`
      + `<metadata><name>${xml(name)}</name></metadata>\n${wpts.join("\n")}\n${path}\n</gpx>\n`;
  };
  const saveGpx = (p) => {
    const t = last() || p, text = gpx(p);
    const file = `${(savedName || t.title).replace(/[\\/:*?"<>|]+/g, " ").trim() || "маршрут"}.gpx`;
    saveFile(file, text, "application/gpx+xml");
    lastGpx = text;
  };
  // название маршрута (переименованная запись в списке «Куда») — для файла и ссылки
  on("route-name", (n) => { savedName = n || null; }, { replay: false });
  on("route-share", () => last() && shareRoute(last()), { replay: false });
  on("route-gpx", () => last() && saveGpx(last()), { replay: false });
  decoratePopups((popup) => {
    const content = popup.getElement()?.querySelector(".maplibregl-popup-content");
    if (!content || content.querySelector(".go-actions")) return;
    const row = h("div", "go-actions");
    const act = (cls, title, html, fn) => button(`go-act ${cls}`, title, html, () => { const p = placeOf(popup, content); closeAll(); fn(p); });
    const go = act("go-here go-nav", "Сюда", NAV_ARROW, (p) => { if (me) here(p); });
    go.disabled = !me;
    const begin = act("go-begin go-nav", "Старт", START_ICON, (p) => { setStart(p); emit("route-added"); });
    const add = act("go-add go-nav", "Добавить в путь", ADD_ICON, (p) => { addStop(p); emit("route-added"); });
    const end = act("go-end go-nav", "Финиш", FINISH_ICON, (p) => { setFinish(p); emit("route-added"); });
    const mark = button("go-act go-flagit", "Отметить", MARK_ICON, (b) => {
      toggleMark(placeOf(popup, content));
      paintMark(b);
    });
    const paintMark = (b) => { const on_ = isMarked(placeOf(popup, content)); b.innerHTML = on_ ? MARKED_ICON : MARK_ICON; b.classList.toggle("on", on_); b.title = on_ ? "Снять отметку" : "Отметить"; };
    paintMark(mark);
    row.append(go, begin, add, end, button("go-act go-share", "Поделиться", SHARE_ICON, () => share(placeOf(popup, content))), mark);
    // «⋯» — последней в ряду (Грегори 2026-11-15: «Навигации место постоянное — многоточие правей»):
    // «Сохранить маршрут» (есть цель — текущий путь, нет — путь сюда)
    const menu = h("div", "go-menu menu");
    menu.hidden = true;
    const item = (text, fn) => {
      const b = h("button", "menu-item", text);
      b.type = "button";
      b.addEventListener("click", (e) => { e.stopPropagation(); menu.hidden = true; fn(placeOf(popup, content)); });
      return b;
    };
    menu.append(
      // есть цель — текущий маршрут (его запись в списке «Куда»), нет — маршрут сюда
      item("Сохранить маршрут", (p) => {
        if (all().length) edited(true);
        else emit("route-save", { lngLat: p.lngLat, title: p.title, address: p.address || "", stops: [], way: null });
        status(`Маршрут «${savedName || (last() || p).title}» сохранён — он в списке «Куда»`); setTimeout(() => status(""), 3000);
      }),
      item("Поделиться маршрутом", shareRoute),
      item("Сохранить трек (GPX)", saveGpx));
    const more = button("go-more", "Ещё", MORE_ICON, () => { menu.hidden = !menu.hidden; });
    // окно отметки или точки маршрута — кнопки и без навигации; крестик окна удаляет
    const own = popup.atlasRemove;
    if (own) {
      content.classList.add("go-item");
      const x = popup.getElement().querySelector(".maplibregl-popup-close-button");
      if (x) {
        x.title = own.title;
        x.setAttribute("aria-label", own.title);
        x.addEventListener("click", () => own.fn(), { capture: true });
      }
    }
    // «Навигация» в шапке у крестика, всегда на одном месте — переключатель, как кнопка в барабане (Грегори
    // 2026-11-15: «вернуть в свёрнутый вид только через барабан»): без навигации открывает раздел, окно остаётся
    // и получает ряд; при навигации затенена — выключает её, как крестик кнопки в барабане, окно снова свёрнутое
    const navOn = button("go-navon", "Навигация — маршрут сюда", NAV_ARROW, () => {
      const nav = modules("content").find((m) => m.id === "content/navigation")?.column;
      if (document.body.classList.contains("go-nav-off")) nav?.home();
      else nav?.close();
    });
    const paintNav = () => { const lit = !document.body.classList.contains("go-nav-off"); navOn.classList.toggle("on", lit); navOn.title = lit ? "Выключить навигацию" : "Навигация — маршрут сюда"; };
    paintNav();
    row.append(more);
    content.append(row, menu, navOn);
    content.classList.add("has-more");
    // окно стало выше — пусть MapLibre заново выберет, куда его повернуть, чтобы не ушло за край экрана
    popup.setLngLat(popup.getLngLat());
  });

  // окно навигации: выбрать точку (null — убрать) и проложить путь
  on("route-target", (t) => setTarget(t), { replay: false });
  on("route-stop-remove", (i) => removeStop(i), { replay: false });
  on("route-finish-remove", () => removeFinish(), { replay: false });
  on("route-start-remove", () => removeStart(), { replay: false });
  // «стрелка вверх» карточки — к построению маршрута: у пути появляется своя запись (route-edit)
  on("route-build", () => edited(true), { replay: false });
  // щелчок по точке в списке маршрута — показать её; карта за мной при этом не идёт
  on("route-focus", (p) => {
    emit("nav-look");
    closeAll();
    map.flyTo({ center: p.lngLat, zoom: Math.max(map.getZoom(), 15), padding: viewPad(), duration: 1200 }, { navFollow: true });
  }, { replay: false });
  on("route-way", ({ way }) => { const w = WAYS.find((x) => x.id === way); if (w) ask(w); }, { replay: false });
  // карточку пути открыли — весь оставшийся путь на экран; есть сеть — путь заново от того места, где я
  // (Грегори 2026-11-06: «что будет в середине маршрута? пересчитывать при открытии карточки»)
  on("route-show", () => {
    if (!all().length) return;
    const w = route && WAYS.find((x) => x.id === route.way);
    if (w && me && route.fromMe && navigator.onLine && allowed(self())) { ask(w, true); return; }
    fitPath(map, [me, ...ahead().map((x) => x.lngLat), ...(restPath() || [])]);
  }, { replay: false });
  // «Позиция: весь путь» (core/controls.js) — я и весь оставшийся путь на экране, без пересчёта
  on("route-fit-me", (req) => {
    if (!all().length) return;
    req.done = true;
    fitPath(map, [req.me, ...ahead().map((x) => x.lngLat), ...(restPath() || [])], false);
  }, { replay: false });

  // при запуске точки нет (Грегори 2026-11-05): навигация не включается, точка — в истории окна навигации
  target = null;
  settings.set("route.target", null);
  show();
  // для проверки
  return { state: () => ({ target, start: start?.title || null, me, saved: savedId, done, stops: stops.map((x) => x.title), marks: marks.map((m) => m.title), route: route && { way: route.way, distance: route.distance, points: route.coords.length, fromMe: route.fromMe }, line: route && restPath()?.slice(0, 3) }),
    setTarget, addStop, setStart, setFinish, here, toggleMark, gpx, lastGpx: () => lastGpx,
    routeUrl: (p) => { const pts = all().length ? all() : [p]; return routeUrl(pts[pts.length - 1], pts.slice(0, -1), route?.way || null); } };
}
