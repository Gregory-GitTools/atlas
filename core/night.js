// Ночной режим (ROADMAP: «сам по закату и восходу или вручную, окна тёмные»): окна и кнопки — тёмные (:root.night,
// переменные в style.css), светлая карта — тёмной (её картинка обращается фильтром: так и без сети, со скачанными
// районами; тёмные карты — «Тёмная», «Спутник» — как есть). «Авто» — по солнцу там, куда смотрит карта: село
// солнце — ночь, взошло — день (проверка раз в минуту и после сдвига карты). Выбор — в «Настройках»
import * as settings from "./settings.js";
import { on, emit } from "./events.js";

const KEY = "ui.night"; // "on" | "off"; «Авто» не хранится
export const NIGHT_MODES = [["auto", "Авто"], ["on", "Всегда"], ["off", "Выключен"]];
export const nightMode = () => (["on", "off"].includes(settings.get(KEY)) ? settings.get(KEY) : "auto");

// высота солнца над горизонтом, градусы (упрощённый расчёт по J2000 — точность около градуса, минуты на восходе)
export function sunAltitude(t, lat, lon) {
  const rad = Math.PI / 180, d = t / 864e5 - 10957.5; // сутки от полудня 1 января 2000, UTC
  const g = (357.529 + 0.98560028 * d) * rad;
  const L = (280.459 + 0.98564736 * d + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * rad;
  const e = (23.439 - 0.00000036 * d) * rad;
  const ra = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L));
  const dec = Math.asin(Math.sin(e) * Math.sin(L));
  const ha = ((18.697374558 + 24.06570982441908 * d) * 15 + lon) * rad - ra;
  return Math.asin(Math.sin(lat * rad) * Math.sin(dec) + Math.cos(lat * rad) * Math.cos(dec) * Math.cos(ha)) / rad;
}
const SUNSET = -0.833; // край диска с преломлением — как «восход» и «закат» в прогнозах
const dark = (t, lat, lon) => sunAltitude(t, lat, lon) < SUNSET;
// когда сменится день и ночь: шагом 10 мин до двух суток, потом до минуты; нет — полярный день или ночь
export function nextChange(t, lat, lon) {
  const now = dark(t, lat, lon);
  for (let s = t + 6e5; s < t + 2 * 864e5; s += 6e5) {
    if (dark(s, lat, lon) === now) continue;
    let a = s - 6e5, b = s;
    while (b - a > 6e4) { const m = (a + b) / 2; dark(m, lat, lon) === now ? (a = m) : (b = m); }
    return b;
  }
  return null;
}

let mapRef = null, darkMap = false;
export const isNight = () => document.documentElement.classList.contains("night");
const where = () => { const c = mapRef?.getCenter(); return c ? [c.lat, c.lng] : [59.4, 24.7]; };
export const nightInfo = () => {
  const [lat, lon] = where(), t = Date.now();
  return { dark: dark(t, lat, lon), next: nextChange(t, lat, lon) };
};

function apply() {
  const mode = nightMode();
  const night = mode === "on" || (mode === "auto" && nightInfo().dark);
  const root = document.documentElement;
  root.classList.toggle("night-map", night && !darkMap);
  // карта под картой тёмная (ночь, «Тёмная», «Спутник») — для своих рисунков поверх неё (большой компас)
  root.classList.toggle("dark-map", night || darkMap);
  if (night === isNight()) return;
  root.classList.toggle("night", night);
  emit("night", { on: night });
}
export function setNightMode(mode) {
  settings.set(KEY, mode === "auto" ? null : mode);
  apply();
}

export function initNight({ map }) {
  mapRef = map;
  on("basemap", (b) => { darkMap = !!b.dark; apply(); });
  map.on("moveend", apply);
  setInterval(apply, 60000);
  apply();
}
