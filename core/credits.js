// Источники и лицензии (ROADMAP, раздел 0): каждый модуль сам сообщает, что писать в строке источников ⓘ, —
// поле credits в register (список строк из SRC). Строка видна, пока модуль включён (событие module); службы
// ядра (kind "service") — всегда. Одинаковые строки разных модулей — один раз. Источники карт (подложки и слои
// со своим источником MapLibre — Commons, Mapillary, тропы, высоты, радар) MapLibre пишет сама, их здесь нет
import { on } from "./events.js";
import { modules, onRegister } from "./modules.js";

const a = (href, text) => `<a href="${href}" target="_blank" rel="noopener">${text}</a>`;
export const SRC = {
  nominatim: `Места: ${a("https://nominatim.openstreetmap.org", "Nominatim")} (OpenStreetMap, ODbL)`,
  wiki: `Описания: ${a("https://ru.wikipedia.org", "Википедия")} (CC BY-SA)`,
  meteo: `Погода: ${a("https://open-meteo.com", "Open-Meteo")} (CC BY 4.0)`,
  osrm: `Путь: ${a("https://routing.openstreetmap.de", "FOSSGIS OSRM")} (OpenStreetMap, ODbL)`,
  qlever: `Объекты: ${a("https://qlever.cs.uni-freiburg.de", "QLever")} (OpenStreetMap, ODbL)`,
  commons: `Снимки: ${a("https://commons.wikimedia.org", "Wikimedia Commons")} (лицензия — у снимка)`,
  travel: `Экскурсии, разговорники, альбомы: ${a("https://github.com/Gregory-GitTools/travel-earth", "travel-earth")}`,
  flags: `Флаги: ${a("https://flagcdn.com", "flagcdn")}`,
  translate: `Перевод: ${a("https://github.com/mozilla/translations", "Mozilla Translations")} (MPL-2.0)`,
  ocr: `Текст со снимка: ${a("https://github.com/naptha/tesseract.js", "Tesseract.js")} (Apache-2.0)`,
};

const on_ = new Set(); // включённые модули
let box = null;

function paint() {
  if (!box) return;
  const lines = [];
  for (const m of modules()) if (m.credits && (m.kind === "service" || on_.has(m.id))) for (const c of m.credits) if (!lines.includes(c)) lines.push(c);
  box.innerHTML = lines.join(" | ");
  box.hidden = !lines.length;
}

// для проверки: строки, что сейчас в ⓘ
export const creditLines = () => (box?.hidden ? [] : box?.innerHTML.split(" | ") || []);

export function initCredits() {
  const attrib = document.querySelector(".maplibregl-ctrl-attrib");
  if (!attrib) return;
  box = Object.assign(document.createElement("div"), { className: "attrib-credits" });
  attrib.append(box);
  on("module", ({ id, on: lit }) => { if (lit) on_.add(id); else on_.delete(id); paint(); });
  onRegister(paint);
  paint();
}
