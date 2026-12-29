// «Скачать район» — первая часть пакета «поездка» (ROADMAP, раздел «Офлайн»). Скачивается то, что видно
// на карте: векторная карта OpenFreeMap до улиц (зум 14, ближе MapLibre растягивает), высоты для теней и
// горизонталей, если они включены, шрифты и значки стиля, а заодно файлы самой программы — чтобы она
// открылась без сети. Всё лежит в Cache Storage «atlas-trip»; отдаёт сервис-воркер (sw.js): скачанная
// плитка берётся с устройства и в сети (роуминг дорогой), стиль и описание карты — сначала из сети.
// Спутник (Esri), CARTO и тропы Waymarked не скачиваются: их условия не разрешают хранить плитки.
// Вместе с картой — тексты экскурсий и разговорников (около 1 МБ) и места остановок экскурсий страны
// района (их находит content/tours.js по событию trip-prepare): копии записей хранилища — «trip/<ключ>»,
// их не стирает «Очистить историю просмотра». Пакеты: список в настройках ("trips"), ключи каждого — в IndexedDB ("trip/<id>"); удаление пакета не
// трогает плитки, нужные другому пакету.
// Состав — то, что включено в момент скачивания (Грегори, 2026-12-04: «этим мы задаём объём на каждый случай»):
// карта — выбранная, высоты — если включены тени или горизонтали, спуски — если включены, снимки слайд-шоу
// экскурсий — если включено «Фото» (обычно не нужны: «в 90 % случаев фото без сети не потребуются»); экскурсии и
// разговорники — флажки в настройках ("trip.tours", "trip.phrases"). Новый район, задевающий уже скачанные,
// заменяет их: после вопроса старые пакеты удаляются целиком — «хочу изменить представление данных»
import * as settings from "./settings.js";
import { cacheGet, cacheSet, cacheDelete, persist, keepForTrip } from "./storage.js";
import { repoFiles, repoText } from "./repo.js";
import { emit, current } from "./events.js";
import { modules } from "./modules.js";
import { boundsOf } from "./util.js";
import { VERSION } from "./version.js";

export const TRIP_CACHE = "atlas-trip";
const APP_CACHE = "atlas-app"; // тот же, что в sw.js
// хозяева, чьи плитки можно хранить: OpenFreeMap (открытые данные OSM) и высоты AWS (открытые данные)
const HOSTS = /^https:\/\/(tiles\.openfreemap\.org|s3\.amazonaws\.com\/elevation-tiles-prod)\//;
const DEM = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png";
const VECTOR_MAX = 14, DEM_MAX = 12;
export const TILE_LIMIT = 4000; // плиток карты на самом подробном зуме — примерно 100 × 100 км в Альпах
const RANGES = ["0-255", "256-511", "512-767", "768-1023", "1024-1279", "8192-8447"]; // латиница, греческий, кириллица, знаки

// у OpenFreeMap в адресе плитки — номер выпуска карты, он меняется каждую неделю; ключ без него, чтобы
// скачанное находилось и после выхода нового выпуска (то же правило — в sw.js)
export const tileKey = (u) => u.replace(/^(https:\/\/tiles\.openfreemap\.org\/planet)\/[^/]+\/(\d+\/\d+\/\d+\.pbf)$/, "$1/_/$2");

export const trips = () => settings.get("trips", []);
// флажки состава пакета: экскурсии (места остановок и снимки слайд-шоу) и разговорники; по умолчанию — да
// переводчик (около 100 МБ) — только по флажку
export const tripWants = () => ({ tours: settings.get("trip.tours") ?? true, phrases: settings.get("trip.phrases") ?? true,
  translate: settings.get("trip.translate") ?? false, photos: modules().some((m) => m.group === "photo" && m.active) });
// район будущего пакета: видимое на карте или прямоугольник вокруг маршрута
export const areaBox = (map, line = null) => (line ? lineBox(line) : viewBox(map));
// уже скачанные пакеты, которые задевает район box — их заменит новый
export const overlaps = (box) => trips().filter((t) => t.box && t.box[0] < box[2] && box[0] < t.box[2] && t.box[1] < box[3] && box[1] < t.box[3]);

// плитки, покрывающие район, на зуме z
const tileRange = ([w, s, e, n], z) => {
  const k = 2 ** z, lat = (y) => Math.max(-85, Math.min(85, y)) * Math.PI / 180;
  const tx = (x) => Math.min(k - 1, Math.max(0, Math.floor(((x + 180) / 360) * k)));
  const ty = (y) => Math.min(k - 1, Math.max(0, Math.floor(((1 - Math.log(Math.tan(lat(y)) + 1 / Math.cos(lat(y))) / Math.PI) / 2) * k)));
  return { x0: tx(w), x1: tx(e), y0: ty(n), y1: ty(s) };
};
const countAt = (b, z) => { const r = tileRange(b, z); return (r.x1 - r.x0 + 1) * (r.y1 - r.y0 + 1); };

// «Скачать вдоль маршрута»: полоса по BUF_KM в обе стороны от линии маршрута (проложенного пути, иначе
// прямых между точками); мелкие зумы (до CORRIDOR_FROM) — прямоугольник вокруг всего маршрута, их мало
const BUF_KM = 3, CORRIDOR_FROM = 11;
const tileXY = ([lon, lat], z) => {
  const k = 2 ** z, r = Math.max(-85, Math.min(85, lat)) * Math.PI / 180;
  return [((lon + 180) / 360) * k, ((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * k];
};
const lineBox = (line) => boundsOf(line).flat().map((v) => +v.toFixed(5));
function corridor(line, z) {
  const k = 2 ** z, out = new Set();
  for (let i = 0; i < line.length; i++) {
    const a = line[i], b = line[i + 1] || a;
    const tileKm = (40075 * Math.cos((a[1] * Math.PI) / 180)) / k, r = Math.ceil(BUF_KM / tileKm);
    const [ax, ay] = tileXY(a, z), [bx, by] = tileXY(b, z);
    const steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) * 2)); // шаг — полплитки
    for (let s = 0; s < steps; s++) {
      const cx = Math.floor(ax + ((bx - ax) * s) / steps), cy = Math.floor(ay + ((by - ay) * s) / steps);
      for (let dx = -r; dx <= r; dx++) for (let dy = -r; dy <= r; dy++) {
        const x = cx + dx, y = cy + dy;
        if (y >= 0 && y < k) out.add(`${((x % k) + k) % k}/${y}`);
      }
    }
  }
  return [...out].map((t) => t.split("/").map(Number));
}
// плитки района на зуме z: прямоугольник или полоса вдоль маршрута
function areaTiles(area, z) {
  if (area.line && z >= CORRIDOR_FROM) return corridor(area.line, z);
  const r = tileRange(area.box, z), out = [];
  for (let x = r.x0; x <= r.x1; x++) for (let y = r.y0; y <= r.y1; y++) out.push([x, y]);
  return out;
}
// линия маршрута из «Навигации» (событие route): не меньше двух точек
// карту можно скачать, только если её стиль — у OpenFreeMap («Яркая», «Контрастная»): спутник Esri и карты
// CARTO хранить нельзя (условия) — кнопки неактивны, в подсказке сказано, какую карту выбрать
import { currentBasemap } from "./basemaps.js";
export const basemapOk = () => { const b = currentBasemap(); return typeof b.style === "string" && HOSTS.test(b.style); };
export const routeLine = () => { const l = current("route")?.line; return Array.isArray(l) && l.length > 1 ? l : null; };
export const routeFits = () => { const l = routeLine(); return !!l && corridor(l, VECTOR_MAX).length <= TILE_LIMIT; };

export const viewBox = (map) => {
  const b = map.getBounds();
  return [b.getWest(), Math.max(-85, b.getSouth()), b.getEast(), Math.min(85, b.getNorth())].map((v) => +v.toFixed(5));
};
// район не слишком велик (кнопка «Скачать» иначе неактивна — правило недоступного)
export const fits = (map) => { const b = viewBox(map); return b[2] - b[0] < 180 && countAt(b, VECTOR_MAX) <= TILE_LIMIT; };

// что скачивать: адреса плиток по шаблонам источников карты + описания, стиль, шрифты, значки
async function plan(map, area) {
  const style = map.getStyle();
  const urls = new Set(), templates = new Map(); // шаблон → наибольший зум
  const add = (t, max) => templates.set(t, Math.max(templates.get(t) ?? 0, max));
  for (const src of Object.values(style.sources || {})) {
    if (src.url && HOSTS.test(src.url)) {
      urls.add(src.url);
      const tj = await fetch(src.url).then((r) => r.json()).catch(() => null);
      for (const t of tj?.tiles || []) if (HOSTS.test(t)) add(t, Math.min(tj.maxzoom ?? VECTOR_MAX, VECTOR_MAX));
    }
    for (const t of src.tiles || []) if (HOSTS.test(t)) add(t, Math.min(src.maxzoom ?? VECTOR_MAX, src.type === "raster-dem" ? DEM_MAX : VECTOR_MAX));
  }
  // тени, 3D и горизонтали берут высоты через свой источник (maplibre-contour) — те же картинки AWS
  if (/elevation-tiles-prod|dem-contour/.test(JSON.stringify(style.sources || {}))) add(DEM, DEM_MAX);
  for (const [t, max] of templates) for (let z = 0; z <= max; z++) {
    for (const [x, y] of areaTiles(area, z)) urls.add(t.replace("{z}", z).replace("{x}", x).replace("{y}", y));
  }
  // стиль подложки (без сети карта открывается с ним), шрифты подписей, значки
  const basemap = currentBasemap();
  if (typeof basemap.style === "string" && HOSTS.test(basemap.style)) urls.add(basemap.style);
  if (style.glyphs && HOSTS.test(style.glyphs)) {
    const stacks = new Set(["Noto Sans Regular", "Noto Sans Bold", "Noto Sans Italic"]);
    for (const l of style.layers || []) {
      const f = l.layout?.["text-font"];
      if (Array.isArray(f) && f.every((x) => typeof x === "string")) stacks.add(f.join(","));
    }
    for (const s of stacks) for (const r of RANGES) urls.add(new URL(style.glyphs.replace("{fontstack}", s).replace("{range}", r)).href);
  }
  for (const sp of [style.sprite].flat().filter(Boolean)) {
    const base = typeof sp === "string" ? sp : sp.url;
    if (HOSTS.test(base)) for (const ext of [".json", ".png", "@2x.json", "@2x.png"]) urls.add(base + ext);
  }
  return [...urls];
}

// файлы программы: обход импортов от index.html (свои файлы и библиотеки с номером версии с unpkg)
async function appFiles() {
  const root = new URL("./", location.href);
  const seen = new Set(), queue = ["./", "index.html", "manifest.json", "core/app.js", "core/style.css", "icons/te-192.png", "icons/te-512.png"].map((p) => new URL(p, root).href);
  while (queue.length && seen.size < 400) {
    const u = queue.shift();
    if (seen.has(u)) continue;
    seen.add(u);
    if (!/\.(m?js|css|html)$|\/$/.test(new URL(u).pathname) || !u.startsWith(root.href)) continue;
    const text = await fetch(u, { cache: "no-cache" }).then((r) => (r.ok ? r.text() : "")).catch(() => "");
    const found = [
      ...text.matchAll(/(?:from|import)\s*\(?\s*["']([^"'`]+)["']/g),
      ...text.matchAll(/(?:src|href)=["']([^"'#]+)["']/g),
      ...text.matchAll(/url\(["']?([^"')]+)["']?\)/g),
      ...text.matchAll(/["']((?:\.\.?\/)?(?:core|content|layers|tools|icons)\/[\w./-]+\.(?:m?js|css|json|png|jpg|svg|ico))["']/g),
      ...text.matchAll(/["'](https:\/\/unpkg\.com\/[^"'`\s]+@\d[^"'`\s]*)["']/g),
    ].map((m) => m[1]);
    for (const f of found) {
      if (/^(data:|blob:|mailto:|#)/.test(f) || f.includes("${") || /[\s,]/.test(f)) continue; // не путь: import(", ") в тексте
      const abs = /^https?:/.test(f) ? f : new URL(f, /^\.\.?\//.test(f) ? u : root).href;
      if ((abs.startsWith(root.href) || /^https:\/\/unpkg\.com\/.+@\d/.test(abs)) && !seen.has(abs)) queue.push(abs);
    }
  }
  return [...seen];
}

// программа целиком — на устройстве без «Скачать район» (ROADMAP: «Приложение открывается без сети»): раз на
// выпуск, в фоне после загрузки — все файлы и библиотеки, а не только открывавшиеся. Не всё скачалось — повтор
// при следующем открытии; в сети sw.js всё равно берёт свежие файлы
export async function keepApp() {
  if (!navigator.onLine || !("caches" in window) || settings.get("app.kept") === VERSION) return false;
  const files = await appFiles(), app = await caches.open(APP_CACHE);
  let next = 0, failed = 0;
  const lane = async () => {
    while (next < files.length) {
      const u = files[next++];
      const res = await fetch(u, { cache: "no-cache" }).catch(() => null);
      if (!res?.ok) { if (res?.status !== 404) failed++; continue; } // 404 — такого файла нет, искать нечего
      const blob = await res.blob(), type = res.headers.get("content-type") || "";
      await app.put(u, new Response(blob, { headers: { "content-type": type } }));
      if (u.endsWith("/")) await app.put(new URL("index.html", u).href, new Response(blob, { headers: { "content-type": "text/html" } }));
    }
  };
  await Promise.all(Array.from({ length: 3 }, lane));
  if (!failed) {
    // прежние выпуски тех же библиотек — с устройства долой, кэш не растёт от выпуска к выпуску
    const pkg = (u) => u.match(/^https:\/\/unpkg\.com\/((?:@[^/]+\/)?[^@/]+)@([^/]+)/);
    const versions = new Map();
    for (const u of files) { const m = pkg(u); if (m) versions.set(m[1], (versions.get(m[1]) || new Set()).add(m[2])); }
    for (const r of await app.keys()) {
      const m = pkg(r.url);
      if (m && versions.has(m[1]) && !versions.get(m[1]).has(m[2])) await app.delete(r);
    }
    settings.set("app.kept", VERSION);
  }
  return !failed;
}

// название района: город или край в центре карты (Nominatim; только по нажатию «Скачать»)
async function placeName(map, at = null) {
  const c = at ? { lng: at[0], lat: at[1] } : map.getCenter();
  try {
    const ctl = new AbortController(); setTimeout(() => ctl.abort(), 4000);
    const j = await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=10&accept-language=ru&lat=${c.lat.toFixed(4)}&lon=${c.lng.toFixed(4)}`, { signal: ctl.signal }).then((r) => r.json());
    const a = j.address || {};
    const name = a.city || a.town || a.village || a.municipality || a.county || a.state;
    if (name) return { title: a.country && name !== a.country ? `${name}, ${a.country}` : name, country: a.country || "", code: a.country_code || "" };
  } catch { /* без названия */ }
  return { title: `Район ${c.lat.toFixed(2)}, ${c.lng.toFixed(2)}`, country: "", code: "" };
}

let job = null; // идёт скачивание: { done, total, stop }
export const downloading = () => job && { done: job.done, total: job.total, phase: job.phase };

// экскурсии и разговорники: тексты всех (повторно не качаются — помнятся по хэшу) и места остановок
// экскурсий страны района; вернуть ключи записей хранилища, которые сохранены копией у поездки
async function texts(box, country, want) {
  const keys = ["repo/tree"];
  const files = [...(want.tours ? await repoFiles("Экскурсии").catch(() => []) : []), ...(want.phrases ? await repoFiles("Языки").catch(() => []) : [])].filter((f) => /\.(md|txt)$/i.test(f.name));
  await Promise.all(files.map((f) => repoText(f).then(() => keys.push(`repo/text/${f.sha}`)).catch(() => {})));
  const ev = { box, country, tours: want.tours, photos: want.photos, tasks: [], stopped: false };
  job.ev = ev;
  emit("trip-prepare", ev);
  let tours = 0, slides = 0;
  const urls = [], parts = []; // картинки, что модули просят положить в кэш поездки (снимки слайд-шоу экскурсий)
  for (const r of await Promise.allSettled(ev.tasks)) if (r.status === "fulfilled" && r.value) {
    keys.push(...r.value.keys); tours += r.value.tours || 0; slides += r.value.slides || 0; urls.push(...(r.value.urls || [])); if (r.value.part) parts.push(r.value.part);
  }
  const kept = [];
  for (const k of keys) if (await keepForTrip(k).catch(() => false)) kept.push(k);
  return { kept, files: files.length, tours, slides, urls, parts };
}

// выбранный свой голос (Piper) — тоже на устройство, чтобы аудиогид читал им без сети; он общий для всех
// поездок (лежит в «Месте на устройстве», с пакетом не удаляется). Не скачался — пакет всё равно готов,
// читать будет голос браузера; с разговорниками — и голос языка страны (code — страна района, EE → эстонский),
// если он у Piper есть; вернуть имена голосов («Ирина, эстонский») или ""
async function tripVoice(onProgress, code) {
  const id = settings.get("voice.piper");
  if (!id) return "";
  const piper = await import("./piper.js");
  let lang = "";
  try { if (code) lang = new Intl.Locale("und", { region: code.toUpperCase() }).maximize().language; } catch { /* нет страны */ }
  const local = lang && piper.countryVoice(lang);
  const want = [[id, piper.VOICES.find((v) => v.id === id)?.name || id], local && [local.id, local.name]].filter(Boolean);
  const got = [];
  for (const [v, name] of want) {
    if (job.stopped) break;
    job.phase = `Скачивается голос «${name}»`;
    onProgress?.();
    if (await piper.download(v, (f, what) => { job.phase = `Скачивается ${what} — ${Math.round(f * 100)} %`; onProgress?.(); }).catch(() => false)) got.push(name);
  }
  job.phase = "";
  return got.join(", ");
}

// переводчик с русского на язык страны района и обратно (core/translate.js) — тоже общий, в «Месте на
// устройстве»; язык страны — главный язык по её коду (EE → et). Вернуть название языка или ""
async function tripTranslator(code, onProgress) {
  let lang = "";
  try { lang = new Intl.Locale("und", { region: code.toUpperCase() }).maximize().language; } catch { return ""; }
  const tr = await import("./translate.js");
  if (!(await tr.translatorReady()) || !tr.canTranslate("ru", lang) || !tr.canTranslate(lang, "ru")) return "";
  const step = (f, what) => { job.phase = `Скачивается переводчик (${what}) — ${Math.round(f * 100)} %`; onProgress?.(); };
  const ok = await tr.download("ru", lang, step).then(() => tr.download(lang, "ru", step)).catch(() => false);
  job.phase = "";
  return ok ? tr.langName(lang) : "";
}

// скачать видимый район (line — полосу вдоль маршрута); onProgress() — после каждой порции;
// replace — пакеты, которые новый заменяет (удаляются, только когда новый скачан)
export async function downloadArea(map, onProgress, line = null, replace = []) {
  if (job) return null;
  job = { done: 0, total: 0, stopped: false };
  try {
    await persist();
    const box = areaBox(map, line), want = tripWants();
    job.phase = want.tours || want.phrases ? `Готовлю ${[want.tours && "экскурсии", want.phrases && "разговорники"].filter(Boolean).join(" и ")}` : "Готовлю карту";
    onProgress?.();
    // название маршрута — по его концам («Старт — Финиш»), страна — по финишу
    const pts = line && current("route")?.points;
    const [tiles, files, place] = await Promise.all([plan(map, { box, line }), appFiles(), placeName(map, line ? line[line.length - 1] : null)]);
    const title = line ? `Маршрут: ${pts?.length > 1 ? `${pts[0].title} — ${pts[pts.length - 1].title}` : place.title}` : place.title;
    const { country } = place;
    const extra = await texts(box, country, want);
    if (job.stopped) return null;
    job.phase = "";
    job.total = tiles.length + extra.urls.length + files.length;
    onProgress?.();
    const trip = await caches.open(TRIP_CACHE), app = await caches.open(APP_CACHE);
    const keys = [];
    let bytes = 0, failed = 0;
    const one = async (u, isApp) => {
      const cache = isApp ? app : trip, key = isApp ? u : tileKey(u);
      if (!isApp && (await cache.match(key))) { keys.push(key); return; }
      const res = await fetch(u, isApp ? { cache: "no-cache" } : {}).catch(() => null);
      if (!res?.ok) { failed++; return; }
      const blob = await res.blob();
      await cache.put(key, new Response(blob, { headers: { "content-type": res.headers.get("content-type") || "" } }));
      if (u.endsWith("/") && isApp) await cache.put(new URL("index.html", u).href, new Response(blob, { headers: { "content-type": "text/html" } }));
      if (!isApp) { keys.push(key); bytes += blob.size; }
    };
    const work = [...tiles.map((u) => [u, false]), ...extra.urls.map((u) => [u, false]), ...files.map((u) => [u, true])];
    let next = 0;
    const lane = async () => {
      while (next < work.length && !job.stopped) {
        const [u, isApp] = work[next++];
        await one(u, isApp);
        job.done++;
        if (job.done % 10 === 0) onProgress?.();
      }
    };
    await Promise.all(Array.from({ length: 6 }, lane));
    if (job.stopped) { await dropKeys(keys); return null; }
    const voice = await tripVoice(onProgress, want.phrases ? place.code : "");
    if (job.stopped) { await dropKeys(keys); return null; }
    const translator = want.translate && place.code ? await tripTranslator(place.code, onProgress) : "";
    if (job.stopped) { await dropKeys(keys); return null; }
    const id = Date.now().toString(36);
    await cacheSet(`trip/${id}`, [...keys, ...extra.kept.map((k) => `idb:${k}`)]);
    // состав — для строки в списке: что вошло (карта, высоты, спуски, экскурсии, разговорники)
    const dem = keys.some((k) => k.includes("elevation-tiles-prod")), style = currentBasemap();
    const parts = [`карта «${style.name || style.title || "карта"}»`, dem && "высоты (тени, горизонтали)", ...extra.parts, want.tours && "экскурсии", extra.slides > 0 && "снимки экскурсий", want.phrases && "разговорники", translator && `переводчик (${translator})`].filter(Boolean);
    const item = { id, title, country, box, route: !!line, tiles: keys.length, bytes, failed, texts: extra.files, tours: extra.tours, slides: extra.slides, voice, parts, saved: new Date().toISOString() };
    settings.set("trips", [...trips(), item]);
    for (const old of replace) if (old.id !== id) await removeTrip(old.id);
    return item;
  } finally { job = null; onProgress?.(); }
}

export const stopDownload = () => { if (job) { job.stopped = true; if (job.ev) job.ev.stopped = true; } };

// убрать ключи, которых нет в других пакетах
async function dropKeys(keys, except = null) {
  const keep = new Set();
  for (const t of trips()) if (t.id !== except) for (const k of (await cacheGet(`trip/${t.id}`)) || []) keep.add(k);
  const trip = await caches.open(TRIP_CACHE);
  await Promise.all(keys.filter((k) => !keep.has(k)).map((k) => (k.startsWith("idb:") ? cacheDelete(`trip/${k.slice(4)}`) : trip.delete(k))));
}

export async function removeTrip(id) {
  await dropKeys((await cacheGet(`trip/${id}`)) || [], id);
  await cacheDelete(`trip/${id}`);
  settings.set("trips", trips().filter((t) => t.id !== id));
}
