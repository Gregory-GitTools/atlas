// Проверка Atlas: node tools/test.mjs [--phone | --car] [--only=photo]
// Поднимает свой сервер на свободном порту, открывает приложение в Chrome без окна (headless),
// включает и выключает каждый модуль из реестра, открывает панели, снимает экраны в test-output/
// и собирает ошибки. Код выхода 1 — если были ошибки. Только встроенное в Node, без пакетов.
import { spawn, spawnSync } from "node:child_process";
import http from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.join(ROOT, "test-output");
const PHONE = process.argv.includes("--phone");
// --car — магнитола (ISUDAR, Android, 1280×720 лёжа, сенсорный экран; Грегори 2026-11-15): раскладка как на
// компьютере по ширине, но устройство — Android (WebView), касания вместо мыши; сам крупный вид (core/ui-scale.js):
// страница 1024×576 в точках CSS — в них и касания
const CAR = process.argv.includes("--car");
const VH = PHONE ? 800 : CAR ? 576 : 800; // высота экрана: «я» в навигации — на четверть высоты ниже центра
// --only=photo — проверить только разделы модулей, в id которых есть это слово (быстро при отладке; несколько — через запятую)
const ONLY = process.argv.find((a) => a.startsWith("--only="))?.slice(7);
// несколько через запятую: --only=layers/beaches,weather/wind
const want = (id) => !ONLY || ONLY.split(",").some((o) => id.includes(o));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const CHROME = [
  process.env.CHROME,
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "/usr/bin/google-chrome",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
].find((p) => p && fs.existsSync(p));
if (!CHROME) { console.error("Chrome не найден — укажите путь в переменной CHROME"); process.exit(2); }

// локальный сервер (server.py, core/local.js): свой, на свободном порту, «всухую» (ATLAS_DRY=1 — Проводник и ярлык
// не трогает); запросы страницы к /__… пересылаются ему — Origin подменяется на его собственный, как у start.bat
let PY = null;
if (want("core/local")) {
  const free = http.createServer(); await new Promise((r) => free.listen(0, "127.0.0.1", r));
  const pyPort = free.address().port; await new Promise((r) => free.close(r));
  const proc = spawn("python", ["server.py", "--port", String(pyPort)], { cwd: ROOT, env: { ...process.env, ATLAS_DRY: "1" }, stdio: "ignore" });
  PY = { proc, origin: `http://127.0.0.1:${pyPort}` };
  for (let i = 0; i < 50; i++) { if (await fetch(`${PY.origin}/__local`, { headers: { "X-Atlas": "1" } }).then((r) => r.ok, () => false)) break; await sleep(200); }
}
const toPy = (req, res) => {
  const headers = { ...req.headers, host: new URL(PY.origin).host };
  if (headers.origin) headers.origin = PY.origin;
  const out = http.request(`${PY.origin}${req.url}`, { method: req.method, headers }, (r) => { res.writeHead(r.statusCode, r.headers); r.pipe(res); });
  out.on("error", () => res.writeHead(502).end());
  req.pipe(out);
};

// переводчик (core/translate.js): сайта моделей ещё может не быть — модели ru ↔ et собираются один раз во временную
// папку (tools/translate-models.mjs, ~100 МБ с сайта Mozilla), страница берёт их отсюда, /_translate/
const TR_DIR = path.join(os.tmpdir(), "atlas-translate-models");
if (want("core/translate") && !fs.existsSync(path.join(TR_DIR, "index.json")))
  spawnSync(process.execPath, [path.join(ROOT, "tools", "translate-models.mjs"), TR_DIR, "et"], { stdio: "inherit" });

// статический сервер
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png" };
const server = http.createServer((req, res) => {
  if (PY && req.url.startsWith("/__")) { toPy(req, res); return; }
  if (req.url.startsWith("/_translate/")) {
    const f = path.join(TR_DIR, path.basename(new URL(req.url, "http://x").pathname));
    if (!fs.existsSync(f)) { res.writeHead(404).end(); return; }
    res.writeHead(200, { "content-type": f.endsWith(".json") ? "application/json" : "application/octet-stream", "content-length": fs.statSync(f).size });
    fs.createReadStream(f).pipe(res);
    return;
  }
  const file = path.join(ROOT, decodeURIComponent(new URL(req.url, "http://x").pathname));
  const target = fs.existsSync(file) && fs.statSync(file).isDirectory() ? path.join(file, "index.html") : file;
  if (!target.startsWith(ROOT) || !fs.existsSync(target)) { res.writeHead(404).end(); return; }
  res.writeHead(200, { "content-type": TYPES[path.extname(target)] || "application/octet-stream" });
  fs.createReadStream(target).pipe(res);
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const url = `http://127.0.0.1:${server.address().port}/`;

const profile = fs.mkdtempSync(path.join(os.tmpdir(), "atlas-test-"));
const chrome = spawn(CHROME, ["--headless=new", "--use-angle=swiftshader", "--enable-unsafe-swiftshader",
  "--remote-debugging-port=0", `--user-data-dir=${profile}`, "about:blank"], { stdio: ["ignore", "ignore", "pipe"] });
const wsUrl = await new Promise((resolve, reject) => {
  let buf = "";
  chrome.stderr.on("data", (d) => { buf += d; const m = buf.match(/DevTools listening on (ws:\/\/\S+)/); if (m) resolve(m[1]); });
  setTimeout(() => reject(new Error("Chrome не ответил")), 20000);
});
const port = new URL(wsUrl).port;
const targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
const ws = new WebSocket(targets.find((t) => t.type === "page").webSocketDebuggerUrl);
await new Promise((r) => (ws.onopen = r));

let nextId = 0;
const pending = new Map();
const errors = [];
let netFails = 0;
ws.onmessage = (m) => {
  const d = JSON.parse(m.data);
  if (pending.has(d.id)) { pending.get(d.id)(d.result ?? { exceptionDetails: { text: `ошибка браузера: ${d.error?.message}` } }); pending.delete(d.id); }
  if (d.method === "Runtime.exceptionThrown") errors.push("исключение: " + (d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text).split("\n")[0]
    + (d.params.exceptionDetails.url ? ` (${d.params.exceptionDetails.url.split("/").pop()}:${d.params.exceptionDetails.lineNumber + 1}:${d.params.exceptionDetails.columnNumber})` : ""));
  if (d.method === "Runtime.consoleAPICalled" && d.params.type === "error") {
    // у объекта ошибки — и место, где она возникла (первые строки стека), иначе в отчёте одно «Error»
    const text = (d.params.args.map((a) => a.value ?? a.description).join(" ") + " @ " + (d.params.stackTrace?.callFrames || []).slice(0, 3).map((f) => `${f.functionName}:${f.url.split("/").pop()}:${f.lineNumber}`).join(" < ")).split("\n").slice(0, 4).map((l) => l.trim()).join(" ← ");
    // сбои чужих серверов (плитка не пришла или пришла пустой) — не ошибка программы, только счёт
    // и горизонтали (maplibre-contour), когда сервер высот не ответил вовремя
    if (/Failed to fetch|AJAXError|could not be decoded/.test(text) || /timed out/.test(text) && /maplibre-contour/.test(text)) netFails++;
    else errors.push("console.error: " + text.slice(0, 400) + " [после: " + (lastCheck || "") + "]");
  }
};
const send = (method, params = {}) => new Promise((r) => { const id = ++nextId; pending.set(id, r); ws.send(JSON.stringify({ id, method, params })); });
// шаг, который не ответил за 2 минуты, — ошибка с началом его текста (раньше проверка висела молча)
const run = async (expr) => {
  const r = await Promise.race([send("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true }),
    sleep(120000).then(() => { throw new Error("шаг завис: " + expr.replace(/\s+/g, " ").slice(0, 160)); })]);
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
  return r.result.value;
};
const shot = async (name) => fs.writeFileSync(path.join(OUT, `${name}.png`), Buffer.from((await send("Page.captureScreenshot", { format: "png" })).data, "base64"));
const idle = () => run(`new Promise((r) => { const t = Date.now(); const c = () => atlas.map.loaded() && atlas.map.areTilesLoaded() || Date.now() - t > 15000 ? r(true) : setTimeout(c, 300); c(); })`);

// EXIF при сохранении правки (tools/jpeg.js): блок исходника переносится целиком, поворот — 1,
// размер кадра — новый; место съёмки (GPS) остаётся
{
  const { keepExif, exifFacts } = await import("./jpeg.js");
  const tiff = new Uint8Array(84), v = new DataView(tiff.buffer);
  tiff.set([0x49, 0x49, 0x2a, 0], 0); v.setUint32(4, 8, true);
  v.setUint16(8, 3, true); // IFD0: Orientation = 6, ExifIFD → 50, GPS → 0
  [[0x0112, 3, 1, 6], [0x8769, 4, 1, 50], [0x8825, 4, 1, 0]].forEach(([tag, type, n, val], i) => { const e = 10 + i * 12; v.setUint16(e, tag, true); v.setUint16(e + 2, type, true); v.setUint32(e + 4, n, true); v.setUint32(e + 8, val, true); });
  v.setUint16(50, 2, true);
  [[0xa002, 4, 1, 4000], [0xa003, 4, 1, 3000]].forEach(([tag, type, n, val], i) => { const e = 52 + i * 12; v.setUint16(e, tag, true); v.setUint16(e + 2, type, true); v.setUint32(e + 4, n, true); v.setUint32(e + 8, val, true); });
  const app1 = new Uint8Array(4 + 6 + tiff.length);
  app1.set([0xff, 0xe1, ((app1.length - 2) >> 8) & 255, (app1.length - 2) & 255, 0x45, 0x78, 0x69, 0x66, 0, 0]);
  app1.set(tiff, 10);
  const original = new Blob([new Uint8Array([0xff, 0xd8]), app1, new Uint8Array([0xff, 0xda, 0, 2, 0xff, 0xd9])]);
  const fresh = new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 4, 0, 0, 0xff, 0xda, 0, 2, 0xff, 0xd9])]);
  const out = await keepExif(fresh, original, 1234, 567);
  var exifCheck = { before: await exifFacts(original), after: await exifFacts(out) };
}
fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT);
await send("Runtime.enable");
// экспорт (GPX, KML) в тестах не сохранять в «Загрузки» компьютера (Грегори 2026-12-27)
if ((await send("Browser.setDownloadBehavior", { behavior: "deny" })).error) await send("Page.setDownloadBehavior", { behavior: "deny" });
await send("Emulation.setDeviceMetricsOverride", PHONE ? { width: 390, height: 800, deviceScaleFactor: 2, mobile: true }
  : CAR ? { width: 1280, height: 720, deviceScaleFactor: 1, mobile: true } : { width: 1200, height: 800, deviceScaleFactor: 1, mobile: false });
if (CAR) {
  await send("Emulation.setUserAgentOverride", { userAgent: "Mozilla/5.0 (Linux; Android 10; ISUDAR) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/113.0.0.0 Safari/537.36 wv" });
  await send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
}
// переводчик — с моделями из TR_DIR (до загрузки страницы: сайт моделей программа спрашивает при запуске)
if (want("core/translate")) await send("Page.enable"), await send("Page.addScriptToEvaluateOnNewDocument", { source: `localStorage.setItem("atlas.translate.host", ${JSON.stringify(JSON.stringify(url + "_translate/"))});
  // микрофона в тестовом Chrome нет: распознавание «слышит» window.__heard (tools/tests/translate.mjs, «Разговор»)
  window.SpeechRecognition = window.webkitSpeechRecognition = class { start() { setTimeout(() => { this.onresult?.({ results: [[{ transcript: window.__heard || "" }]] }); this.onend?.(); }, 300); } stop() {} abort() { this.onend?.(); } };` });
await send("Page.navigate", { url });
const report = [];
let lastCheck = "";
const check = (name, ok, extra = "") => { lastCheck = name; process.stderr.write(`${ok ? "+" : "-"} ${name.slice(0, 70)}
`); report.push(`${ok ? "✓" : "✗"} ${name}${extra ? " — " + extra : ""}`); if (!ok) errors.push(name); };

// кнопка барабана разделов (Грегори 2026-11-06: значков в столбике под логотипом больше нет — окна и
// карточку пути сворачивает и разворачивает кнопка раздела в барабане): нажать и дождаться, пока докрутится
// (пока карта летит к пути, кадры редкие — ждём, пока кнопка встанет в центр, до 5 с)
const tap = (key) => run(`(async () => { const c = document.querySelector('.wheel-content .layers-circle[data-key="${key}"]'); c.click();
  for (let i = 0; i < 50 && c.closest(".wheel-cell").style.zIndex !== "100"; i++) await new Promise((r) => setTimeout(r, 100));
  await new Promise((r) => setTimeout(r, 500)); return true; })()`);
const settingsToggle = `(async () => { const p = document.querySelector('[data-panel="settings"]');
  if (p.hidden) (await import("./core/events.js")).emit("settings-open"); else p.querySelector(".panel-btn[title=Закрыть]").click(); return true; })()`;

try {
  await run(`new Promise((r) => { const c = () => window.atlas?.map?.loaded() ? r(true) : setTimeout(c, 200); c(); })`);
  await run(`atlas.ready.then(() => true)`); // разделы со своим окном грузятся после первой отрисовки карты
  // барабаны в проверках сами не тают — проверки идут дольше 2 с; таяние — своей проверкой
  await run(`window.__holdDrums = true`);
  await idle();
  check("карта загрузилась", true, await run(`atlas.map.getProjection()?.type`));
  // фоновый модуль карты — со своего адреса: старый WebView (магнитола, Android-приложение) иначе не грузит
  // его с unpkg («Worker failed to load»); файл-прослойку находит «Скачать район» (Грегори 2026-11-16)
  const mlWorker = await run(`(async () => { const ml = await import("https://unpkg.com/maplibre-gl@6.16.0/dist/maplibre-gl.mjs");
    const u = ml.getWorkerUrl(), text = await (await fetch(u)).text();
    return { own: new URL(u).origin === location.origin, lib: text.includes("unpkg.com/maplibre-gl@6.16.0/dist/maplibre-gl-worker.mjs") }; })()`);
  check("карта: фоновый модуль MapLibre — со своего адреса (для старого WebView), версия та же", mlWorker.own && mlWorker.lib, JSON.stringify(mlWorker));
  // при открытии — глобус крупно (космоса около 10 % экрана), поворот к Европе (Грегори 2026-11-13)
  await sleep(2800);
  const globe = await run(`(() => { const m = atlas.map, c = m.getCenter(), W = m.getCanvas().clientWidth, H = m.getCanvas().clientHeight; let n = 0, k = 0;
    for (let x = 0.5; x < 60; x++) for (let y = 0.5; y < 40; y++) { k++; const p = [x * W / 60, y * H / 40], q = m.project(m.unproject(p)); if (Math.hypot(q.x - p[0], q.y - p[1]) < 2) n++; }
    return { center: [Math.round(c.lng), Math.round(c.lat)], space: +(1 - n / k).toFixed(3) }; })()`);
  check("старт: глобус крупно — космоса около 10 % экрана, в середине Европа", globe.center.join() === "15,50" && globe.space > 0.05 && globe.space < 0.15, JSON.stringify(globe));
  // при старте всё закрыто; логотип — на кнопке разделов, лупа своя; барабан разделов — «Поиском места» в центре
  const start = await run(`({ logo: !!document.querySelector(".content-toggle .start-logo"), lensLogo: !!document.querySelector(".search-toggle .start-logo"),
    search: document.body.classList.contains("search-hidden"),
    wheels: [...document.querySelectorAll(".wheel")].every((w) => w.classList.contains("closed")), panels: [...document.querySelectorAll(".panel")].every((p) => p.hidden) })`);
  // лупа — только строка поиска, значок не меняется, барабанов не открывает; кнопка разделов — барабан разделов
  start.lens = await run(`(async () => { const L = document.querySelector(".search-toggle"), icon = window.__lensIcon = L.innerHTML, w = () => new Promise((r) => setTimeout(r, 450));
    L.click(); await w(); const shown = !document.body.classList.contains("search-hidden"), same1 = L.innerHTML === icon,
      drums = [...document.querySelectorAll(".wheel")].every((x) => x.classList.contains("closed"));
    L.click(); await w(); return { shown, hidden: document.body.classList.contains("search-hidden"), same: same1 && L.innerHTML === icon, drums }; })()`);
  start.mid = await run(`(async () => { const C = document.querySelector(".content-toggle"); C.click(); await new Promise((r) => setTimeout(r, 500));
    const m = [...document.querySelectorAll(".wheel-content .wheel-cell:not([hidden])")].sort((a, b) => b.style.zIndex - a.style.zIndex)[0]?.querySelector(".layers-circle").ariaLabel;
    C.click(); await new Promise((r) => setTimeout(r, 800)); return m + (document.querySelector(".wheel-content").classList.contains("closed") ? "" : " (не закрылся)"); })()`);
  check("старт: всё закрыто, логотип на кнопке разделов, лупа только прячет и показывает поиск (значок тот же); разделы — «Поиск места» в центре",
    start.logo && !start.lensLogo && start.search && start.wheels && start.panels && start.lens.shown && start.lens.hidden && start.lens.same && start.lens.drums
      && start.mid === "Поиск", JSON.stringify(start));
  check("правка: EXIF исходника переносится — поворот 1, новый размер кадра, место съёмки остаётся",
    exifCheck.before.orientation === 6 && exifCheck.after.orientation === 1 && exifCheck.after.width === 1234 && exifCheck.after.height === 567 && exifCheck.after.gps, JSON.stringify(exifCheck));
  const extras = await run(`({ stars: document.querySelector("canvas.stars")?.width > 0, scale: document.querySelector(".maplibregl-ctrl-scale")?.textContent,
    geo: !!document.querySelector(".geo-btn"), order: [...document.querySelectorAll(".maplibregl-ctrl-bottom-left .map-btn button")].map((b) => b.className.split(" ").pop()),
    zoom: !!document.querySelector(".maplibregl-ctrl-zoom-in, .maplibregl-ctrl-compass"),
    glass: [...document.querySelectorAll(".map-btn button, .wheel-toggle, .places-toggle, .search-toggle, .content-toggle")].every((b) => b.classList.contains("glass")) })`);
  check("звёзды, шкала, навигация", extras.stars && /км|м$/.test(extras.scale || "") && extras.geo, JSON.stringify(extras));
  check("слева внизу: навигация и компас — полупрозрачные, без «+ −»",
    JSON.stringify(extras.order) === '["geo-btn","pos-btn","compass-btn"]' && !extras.zoom && extras.glass, JSON.stringify(extras));
  const tilt = async () => { await run(`document.querySelector(".compass-btn").click(); true`); await sleep(1300);
    return run(`({ pitch: Math.round(atlas.map.getPitch()), bearing: Math.round(atlas.map.getBearing()), label: document.querySelector(".compass-mode").textContent })`); };
  const view0 = await run(`({ center: atlas.map.getCenter().toArray(), zoom: atlas.map.getZoom() })`);
  await run(`atlas.map.jumpTo({ center: [24.75, 59.44], zoom: 12 }); true`);
  await run(`atlas.map.jumpTo({ bearing: 30 }); true`);
  const rot = `atlas.map.dragRotate.isEnabled() && atlas.map.touchZoomRotate._rotationDisabled !== true`;
  const c3 = await tilt(), cN = { ...(await tilt()), rotate: await run(rot) }, c2 = { ...(await tilt()), rotate: await run(rot) };
  check("компас: по кругу 3D → Север (2D, не поворачивается) → 2D (поворачивать можно)",
    c3.pitch >= 55 && c3.label === "3D" && cN.pitch === 0 && cN.bearing === 0 && cN.label === "С" && !cN.rotate
    && c2.pitch === 0 && c2.label === "2D" && c2.rotate, JSON.stringify([c3, cN, c2]));
  // издалека космос не растёт: наклон сам уменьшается, со шкалы 100 км — 2D, компас 3D не предлагает
  const far = await run(`(async () => { const m = atlas.map, at = async (zoom) => { m.jumpTo({ zoom, pitch: 75 }); await new Promise((r) => setTimeout(r, 50)); return Math.round(m.getPitch()); };
    const r = { near: await at(13), mid: await at(7.5), far: await at(5) }; await new Promise((r) => setTimeout(r, 100)); r.label = document.querySelector(".compass-mode").textContent; m.jumpTo({ pitch: 0 }); return r; })()`);
  check("наклон: вблизи 75°, при отдалении меньше, на 100 км — 2D", far.near === 75 && far.mid > 0 && far.mid < 75 && far.far === 0 && far.label === "2D", JSON.stringify(far));
  // навигация (подставные координаты): включаю у Таллина — сразу 3D, я внизу (Грегори 2026-11-10), один раз
  // шкала 100 м, как при начале записи трека (2026-12-01, 100 м — 2026-12-02), дальше масштаб прежний; карта по ходу движения (на восток, потом на север), метка — стрелка; сдвинул карту — сама не
  // возвращается, кнопка «Навигация» — ко мне; выровнял рукой — 2D, кнопкой — я в центре;
  // С — я в центре, север вверху; «Куда идти» — точка из окна, расстояние, сторона, путь пешком
  await send("Browser.grantPermissions", { permissions: ["geolocation"], origin: url.replace(/\/$/, "") });
  const goTo = (lat, lon) => send("Emulation.setGeolocationOverride", { latitude: lat, longitude: lon, accuracy: 5 });
  const me = `(() => { const r = document.querySelector(".geo-dot").getBoundingClientRect(); return { x: Math.round((r.left + r.right) / 2 - innerWidth / 2), y: Math.round((r.top + r.bottom) / 2 - innerHeight / 2) }; })()`;
  const nav = (extra = "") => run(`({ ...atlas.geo.state(), bearing: Math.round(atlas.map.getBearing()), pitch: Math.round(atlas.map.getPitch()), zoom: Math.round(atlas.map.getZoom() * 10) / 10,
    me: ${me}, chevron: document.querySelector(".geo-dot").classList.contains("chevron"), title: document.querySelector(".geo-btn").title, pad: atlas.map.getPadding() ${extra} })`);
  await run(`atlas.map.jumpTo({ center: [24.74, 59.43], zoom: 14.3, pitch: 0, bearing: 20 }); true`);
  await goTo(59.437, 24.745);
  await run(`window.confirm = () => true; document.querySelector(".geo-btn").click(); true`);
  await sleep(2500);
  const n2 = await nav(`, scale: document.querySelector(".maplibregl-ctrl-scale").textContent`);
  // шкала — «100 м» (Грегори 2026-12-02: «сделай первый зум 100 м»; ровно 100 м на 100 точек она показывала «50 м»)
  const z100 = Math.round(Math.log2((100 * 40075016.686 * Math.cos((59.437 * Math.PI) / 180)) / (512 * 140)) * 10) / 10;
  check("навигация: при начале — 3D, я внизу, шкала 100 м, кнопка «Навигация»",
    n2.follow && n2.mode === "3d" && Math.abs(n2.zoom - z100) <= 0.1 && /^100\s*м$/.test(n2.scale) && n2.pitch >= 55 && Math.abs(n2.me.x) <= 3 && Math.abs(n2.me.y - VH / 4) <= 8 && /^Навигация/.test(n2.title), JSON.stringify(n2));
  await run(`atlas.map.jumpTo({ zoom: 14.3 }); true`); // дальше — масштаб прежний
  await goTo(59.437, 24.7455);
  await sleep(2500);
  const navE = await nav();
  await goTo(59.4375, 24.7455);
  await sleep(2500);
  const navN = await nav();
  const near = (a, b) => Math.abs(((a - b + 540) % 360) - 180) <= 5;
  // Грегори 2026-12-05: карта едет за мной одним движением, стрелка прибита к своему месту на экране (не уходит в
  // сторону и не возвращается); «где я» для пути — не каждый кадр (мерцание), а несколько раз в секунду
  goTo(59.4376, 24.7455); // туда же, куда дальше: курс не меняется
  const ride2 = await run(`(async () => { const ev = await import("./core/events.js"); let n = 0; const off = ev.on("me", () => n++, { replay: false });
    const ys = [], xs = [];
    await new Promise((go) => { const t0 = performance.now(); const tick = () => { const r = document.querySelector(".geo-dot").getBoundingClientRect();
      xs.push(Math.round((r.left + r.right) / 2 - innerWidth / 2)); ys.push(Math.round((r.top + r.bottom) / 2 - innerHeight / 2));
      if (performance.now() - t0 < 2000) requestAnimationFrame(tick); else go(); }; requestAnimationFrame(tick); });
    off?.(); return { n, frames: ys.length, dx: Math.max(...xs.map(Math.abs)), dy: [Math.min(...ys), Math.max(...ys)] }; })()`);
  await sleep(1500);
  check("навигация: карта едет за мной, стрелка на своём месте экрана; «где я» — не каждый кадр",
    ride2.dx <= 3 && Math.abs(ride2.dy[0] - VH / 4) <= 8 && Math.abs(ride2.dy[1] - VH / 4) <= 8 && ride2.n <= 16, JSON.stringify(ride2));
  check("навигация: 3D — я внизу, карта по ходу движения, метка — стрелка, масштаб прежний", navE.mode === "3d" && navE.pitch >= 55 && near(navE.heading, 90) && near(navE.bearing, 90)
    && navE.chevron && navE.zoom === 14.3 && Math.abs(navE.me.y - VH / 4) <= 8 && near(navN.heading, 0) && near(navN.bearing, 0) && navN.zoom === 14.3, JSON.stringify([navE, navN]));
  // сдвинул карту рукой — сама не возвращается; кнопка «Навигация» — снова ко мне
  await run(`atlas.map.fire("dragstart", { originalEvent: new MouseEvent("mousedown") }); atlas.map.panBy([200, 0], { duration: 0 }); true`);
  const away = await run(`atlas.geo.state().follow`);
  await goTo(59.4376, 24.7455);
  await sleep(3000);
  const stay = await nav();
  await run(`window.confirm = () => true; document.querySelector(".geo-btn").click(); true`);
  await sleep(1500);
  const backHome = await nav();
  check("навигация: сдвинул карту — сама не возвращается, кнопка «Навигация» — ко мне", away === false && !stay.follow && Math.abs(stay.me.x) > 100 && backHome.follow && Math.abs(backHome.me.x) <= 3, JSON.stringify({ away, stay, backHome }));
  // Грегори 2026-12-02: «сдвиг в режиме навигации должен отпускать точку привязки… в любом режиме»; найденное
  // лупой — тоже: открыта карточка или строка поиска (карта стоит) — сдвинул, закрыли — ко мне не прыгает;
  // найденное поиском мест — карта на нём, навигация не тянет обратно
  const heldNav = await run(`(async () => { const wait = (ms) => new Promise((r) => setTimeout(r, ms)), ev = await import("./core/events.js");
    ev.emit("nav-hold", { hold: true }); await wait(100);
    atlas.map.fire("dragstart", { originalEvent: new MouseEvent("mousedown") }); atlas.map.panBy([200, 0], { duration: 0 });
    ev.emit("nav-hold", { hold: false }); await wait(1500);
    const r = { afterHold: atlas.geo.state().follow, x: atlas.map.project([24.7455, 59.4376]).x - innerWidth / 2 };
    document.querySelector(".geo-btn").click(); await wait(1500); r.back = atlas.geo.state().follow;
    ev.emit("nav-look"); r.look = atlas.geo.state().follow;
    document.querySelector(".geo-btn").click(); await wait(1500); return r; })()`);
  check("навигация: сдвиг при открытой карточке или поиске отпускает карту, после закрытия — не прыгает ко мне; найденное — тоже",
    heldNav.afterHold === false && Math.abs(heldNav.x) > 100 && heldNav.back && heldNav.look === false, JSON.stringify(heldNav));
  // выровнял карту рукой — 2D, карта за мной не перестаёт ходить, «Позиция» — «свой» (запомнен), я в центре
  await run(`atlas.map.fire("pitchstart", { originalEvent: new MouseEvent("mousedown") }); atlas.map.jumpTo({ pitch: 0 }); true`);
  const flat = await run(`({ ...atlas.geo.state() })`);
  await sleep(1500);
  const flatBack = await nav(`, saved: JSON.parse(localStorage.getItem("atlas.nav.manual") || "null"), label: document.querySelector(".pos-mode").textContent`);
  check("навигация: выровнял рукой — 2D, карта за мной, «Позиция» — «Свой» с этим масштабом и наклоном, я в центре", flat.mode === "2d" && flat.follow && flat.pos === "manual" && flatBack.follow && flatBack.mode === "2d"
    && flatBack.label === "Свой" && flatBack.saved?.zoom === 14.3 && flatBack.saved?.pitch === 0 && flatBack.saved?.mode === "2d"
    && Math.abs(flatBack.me.x) <= 3 && Math.abs(flatBack.me.y) <= 3 && flatBack.chevron, JSON.stringify({ flat, flatBack }));
  // компас по кругу до «С» (из 2D — через 3D; если наклон на этом масштабе недоступен — сразу «С»)
  // (на экране магнитолы переход дольше — ждём 3,5 с)
  for (let k = 0; k < 3 && (await run(`document.querySelector(".compass-mode").textContent`)) !== "С"; k++) {
    await run(`document.querySelector(".compass-btn").click(); true`);
    await sleep(CAR ? 3500 : 2000);
  }
  await sleep(1000);
  const nN = await nav();
  check("навигация: С — я в центре, север вверху, точка вместо стрелки", nN.mode === "north" && nN.bearing === 0 && nN.pitch === 0 && Math.abs(nN.me.x) <= 3 && Math.abs(nN.me.y) <= 3 && !nN.chevron && nN.zoom === 14.3, JSON.stringify(nN));
  // «Позиция» (Грегори 2026-11-21): нажатия по кругу — весь путь (2D, север; пути нет — я в центре) → стрелка
  // (3D, шкала 200 м, я внизу) → свой (как поставили рукой); масштаб рукой — «свой» запомнен; сдвинул — гаснет,
  // щелчок — снова в тот же режим
  const posNav = () => nav(`, label: document.querySelector(".pos-mode").textContent, lit: document.querySelector(".pos-btn").classList.contains("on")`);
  const posClick = async (ms = CAR ? 3500 : 2500) => { await run(`document.querySelector(".pos-btn").click(); true`); await sleep(ms); return posNav(); };
  await run(`atlas.map.jumpTo({ zoom: 12 }); true`);
  const pR = await posClick();
  const pA = await posClick();
  const arrowZoom = Math.log2((100 * 40075016.686 * Math.cos((59.4376 * Math.PI) / 180)) / (512 * 200));
  await run(`atlas.map.fire("zoomstart", { originalEvent: new WheelEvent("wheel") }); atlas.map.jumpTo({ zoom: 15.5 }); true`);
  await sleep(1500);
  const pM = await posNav();
  const pR2 = await posClick();
  const pA2 = await posClick();
  const pM2 = await posClick();
  await run(`atlas.map.fire("dragstart", { originalEvent: new MouseEvent("mousedown") }); atlas.map.panBy([200, 0], { duration: 0 }); true`);
  const pOff = await posNav();
  const pBack = await posClick();
  check("«Позиция»: по кругу — весь путь (2D, север, я в центре) → 3D 200 м → свой (масштаб рукой); сдвинул — гаснет, щелчок — снова свой",
    pR.pos === "route" && pR.label === "Трек" && pR.lit && pR.mode === "north" && pR.pitch === 0 && pR.bearing === 0 && pR.zoom === 12 && Math.abs(pR.me.x) <= 3 && Math.abs(pR.me.y) <= 3
    && pA.pos === "arrow" && pA.label === "3D" && pA.pitch >= 55 && Math.abs(pA.zoom - arrowZoom) < 0.1 && Math.abs(pA.me.y - VH / 4) <= 8
    && pM.pos === "manual" && pM.follow && pM.label === "Свой" && pR2.pos === "route" && pR2.pitch === 0 && pA2.pos === "arrow"
    && pM2.pos === "manual" && pM2.zoom === 15.5 && pM2.pitch >= 55 && !pOff.follow && !pOff.lit && pBack.pos === "manual" && pBack.follow && pBack.lit && Math.abs(pBack.me.x) <= 3,
    JSON.stringify({ pR, pA, arrowZoom, pM, pR2, pA2, pM2, pOff, pBack }));
  // как было для дальнейшего: «весь путь» (С, 2D), масштаб 14.3
  await posClick();
  await run(`atlas.map.jumpTo({ zoom: 14.3 }); true`);
  await sleep(1000);
  // «Куда идти» — в самом окне поиска (Грегори 2026-11-04: «не под строкой поиска, а в окне поиска»): «Сюда»
  // в окне на карте — точка, строка поиска «Куда», в её списке стрелка, расстояние и сторона; путь пешком
  const navPanel = `document.querySelector(".search-card")`, navList = `document.querySelector(".search-results")`;
  const exitModeNav = `(() => { if (!document.body.classList.contains("search-hidden")) document.querySelector(".search-toggle").click(); if (!document.querySelector(".wheel-content").classList.contains("closed")) document.querySelector(".content-toggle").click(); return true; })()`;
  const navStats = `atlas.modules().find((m) => m.id === "content/navigation").stats()`;
  const here = await run(`(async () => { const { track } = await import(new URL("core/popups.js", location.href));
    const p = track(new atlas.ctx.maplibregl.Popup()).setLngLat([24.76, 59.43]).setHTML('<div class="popup-title">Проба</div>').addTo(atlas.map);
    const b = p.getElement().querySelector(".go-here"); const had = !!b; b?.click();
    const shut = !p.isOpen();
    await new Promise((r) => setTimeout(r, 400));
    return { had, open: !shut, openLater: p.isOpen(), ...atlas.route.state(), panel: !${navPanel}.hidden, list: !${navList}.hidden, panels: document.querySelectorAll(".panel-left:not([hidden])").length, card: ${navPanel}.querySelector(".nav-card")?.textContent || "",
      placeholder: document.querySelector(".search-box input").placeholder, search: !document.body.classList.contains("search-hidden"), ...${navStats} }; })()`);
  check("куда идти: «Сюда» — карточка под строкой «Куда»: стрелка, расстояние и сторона; подсказки закрыты, отдельного окна нет", here.had && !here.openLater && here.panel && !here.list && !here.panels && here.target === "Проба"
    && /^\d[\d,]* (м|км) на юго-восток.*Проба/.test(here.card) && here.placeholder === "Добавить точку" && here.search, JSON.stringify(here));
  const flag = await run(`(() => { const f = document.querySelector(".go-flag svg"); const r = f?.getBoundingClientRect(); return r && { w: Math.round(r.width), h: Math.round(r.height), red: !!document.querySelector(".maplibregl-marker svg path[fill='#e53935']") }; })()`);
  check("куда идти: цель — крупный синий флажок финиша", flag && flag.w >= 40 && flag.h >= 48, JSON.stringify(flag));
  await run(`${navPanel}.querySelector(".go-way").click(); true`);
  for (let i = 0; i < 20 && !(await run(`!!atlas.route.state().route`)); i++) await sleep(500);
  await sleep(300);
  const walk = await run(`({ ...atlas.route.state(), way: ${navPanel}.querySelector(".nav-way").textContent, hud: ${navStats}.hud, hudRight: (() => { const r = document.querySelector(".hud-nav")?.getBoundingClientRect(); return r && r.right > innerWidth / 2 && r.bottom > innerHeight * 0.6; })() })`);
  // путь — ярко-синий и поверх всех слоёв (даже включённых после него)
  const top = await run(`(() => { const ids = atlas.map.getStyle().layers.map((l) => l.id); return { last: ids.slice(-3), color: atlas.map.getPaintProperty("go-route", "line-color") }; })()`);
  check("куда идти: путь пешком — линия, длина и время в окне; синяя, поверх всего; внизу справа крупно — сколько осталось, за сколько и прибытие", walk.route?.way === "foot" && walk.route.points > 10 && /Пешком: .* · \d+ мин/.test(walk.way)
    && /^\d[\d,]* (м|км)\n\d+ (мин|ч).*\n\d\d:\d\d прибытие$/.test(walk.hud) && walk.hudRight
    && top.last.join() === "go-route-casing,go-route,go-line" && top.color === "#0a5cff", JSON.stringify({ walk, top }));
  // Грегори 2026-12-05: путь начинается у стрелки, без хвоста назад к пройденной точке
  const from = await run(`({ line: atlas.route.state().line, shown: atlas.geo.state().shown })`);
  check("навигация: путь начинается у стрелки", from.line && from.shown && from.line[0][0] === from.shown[0] && from.line[0][1] === from.shown[1], JSON.stringify(from));
  await shot("00-route");
  // ушёл с пути дальше 50 м на 10 с — путь заново тем же способом, от меня; карта на весь путь не прыгает
  await run(`window.__asked = []; window.__realFetch = window.fetch; window.fetch = (u, o) => { if (String(u).includes("/routed-")) __asked.push(String(u)); return __realFetch(u, o); }; true`);
  await goTo(59.4376, 24.7385);
  await sleep(3000);
  const offAt = await run(`({ zoom: atlas.map.getZoom(), asked: __asked.length })`);
  await sleep(10500);
  for (let i = 0; i < 20 && !(await run(`__asked.length > 0 && !!atlas.route.state().route`)); i++) await sleep(500);
  const offR = await run(`({ asked: __asked.map((u) => u.split("/driving/")[1]?.split(";")[0]), route: atlas.route.state().route, zoom: atlas.map.getZoom() })`);
  check("навигация: ушёл с пути дальше 50 м на 10 с — путь заново пешком от меня, масштаб не прыгает", offAt.asked === 0 && offR.asked.length === 1
    && /^24\.738/.test(offR.asked[0]) && offR.route?.way === "foot" && offR.route.fromMe && Math.abs(offR.zoom - offAt.zoom) < 0.05, JSON.stringify({ offAt, offR }));
  await run(`window.fetch = __realFetch; true`);
  await goTo(59.4376, 24.7455);
  await sleep(1500);
  await run(`(async () => { (await import(new URL("core/events.js", location.href))).emit("route-show"); return true; })()`);
  await sleep(4000);
  // окно места при навигации (Грегори 2026-11-09): стрелка, «Добавить», «Поделиться», «Отметить»; «⋯» — «Сохранить маршрут»
  const placePopup = (title, ll) => `(async () => { const { track } = await import(new URL("core/popups.js", location.href));
    window.__pp = track(new atlas.ctx.maplibregl.Popup()).setLngLat(${JSON.stringify(ll)}).setHTML('<div class="popup-title">${title}</div>').addTo(atlas.map);
    await new Promise((r) => setTimeout(r, 200)); return true; })()`;
  await run(placePopup("Остановка", [24.77, 59.435]));
  const acts = await run(`({ btns: [...__pp.getElement().querySelectorAll(".go-actions .go-act")].map((b) => b.title), more: !!__pp.getElement().querySelector(".go-more:not([hidden])") })`);
  await run(`__pp.getElement().querySelector(".go-add").click(); true`);
  await sleep(500);
  const added = await run(`({ stops: atlas.route.state().stops, chip: [...document.querySelectorAll(".search-card .go-pt")].map((c) => c.textContent), marker: document.querySelectorAll(".go-stop").length })`);
  await run(placePopup("Остановка", [24.77, 59.435]));
  await run(`__pp.getElement().querySelector(".go-flagit").click(); true`);
  const marked = await run(`({ marks: atlas.route.state().marks, flag: document.querySelectorAll(".go-mark").length, on: __pp.getElement().querySelector(".go-flagit").classList.contains("on") })`);
  await run(`__pp.getElement().querySelector(".go-flagit").click(); true`);
  const unmarked = await run(`({ marks: atlas.route.state().marks, flag: document.querySelectorAll(".go-mark").length })`);
  await run(`__pp.getElement().querySelector(".go-more").click(); true`);
  const menuOpen = await run(`!__pp.getElement().querySelector(".go-menu").hidden`);
  await run(`[...__pp.getElement().querySelectorAll(".go-menu .menu-item")].find((b) => b.textContent === "Сохранить маршрут").click(); true`);
  const saved = await run(`(() => { const e = JSON.parse(localStorage.getItem("atlas.route.history") || "[]")[0]; return e && { title: e.title, stops: e.stops?.length, saved: !!e.saved }; })()`);
  await run(`__pp.remove(); true`);
  // карточка пути открыта — щелчок по карте всё равно открывает окно места (Грегори 2026-11-10: «после выбора
  // финиша невозможно поставить вторую точку»): карточка — не меню, которое первый щелчок только закрывает
  // окна на карте закрываем Esc: крестик в окне точки маршрута её убирает (а щелчок может попасть по флажку)
  const W = PHONE ? 390 : CAR ? 1024 : 1200;
  await run(`(() => { document.querySelectorAll(".search-results").forEach((m) => (m.hidden = true)); return true; })()`);
  const cardShown = await run(`!document.querySelector(".search-card").hidden`);
  // карта ещё может лететь к пути карточки — щелчок по летящей карте её только останавливает
  for (let i = 0; i < 20 && (await run(`atlas.map.isMoving()`)); i++) await sleep(250);
  for (const type of ["mousePressed", "mouseReleased"]) await send("Input.dispatchMouseEvent", { type, x: PHONE ? W / 2 : W - 300, y: CAR ? 480 : 620, button: "left", clickCount: 1 });
  // окно ждёт адрес из сети — ждём окно, а не просто паузу
  for (let i = 0; i < 30 && !(await run(`!!document.querySelector(".maplibregl-popup .go-add")`)); i++) await sleep(300);
  await sleep(300);
  const mapPop = await run(`(() => { const p = [...document.querySelectorAll(".maplibregl-popup")].pop(); const r = { open: !!p, add: !!p?.querySelector(".go-add:not([hidden])") }; document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true })); return r; })()`);
  check("навигация: при открытой карточке пути щелчок по карте открывает окно места с «Добавить»", cardShown && mapPop.open && mapPop.add, JSON.stringify({ cardShown, mapPop }));
  // маршрут с остановкой — сам в списке «Куда» (значок маршрута); его точки — своим списком, как история:
  // шапка «назад», «Поделиться маршрутом», «Сохранить трек»; перетащили — финиш другой, путь пересчитан
  await run(`(() => { const i = document.querySelector(".search-box input"); i.click(); i.focus(); return true; })()`);
  await sleep(600);
  // маршрут в работе — щелчок по строке сразу открывает его точки (Грегори 2026-11-10)
  const viewAtOnce = await run(`!!document.querySelector(".search-results:not([hidden]) .route-view")`);
  const view = await run(`({ btns: [...document.querySelectorAll(".route-view-head button")].map((b) => b.title),
    rows: [...document.querySelectorAll(".route-view .search-history-row .search-item-title")].map((r) => r.textContent), finish: !!document.querySelector(".route-view .search-history-row:last-child .history-icon svg") })`);
  const hd = await run(`(() => { const r = document.querySelector(".route-view .search-drag").getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, h: r.height }; })()`);
  await send("Input.dispatchMouseEvent", { type: "mousePressed", x: hd.x, y: hd.y, button: "left", clickCount: 1 });
  for (let k = 1; k <= 6; k++) await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: hd.x, y: hd.y + k * 12, button: "left", buttons: 1 });
  await send("Input.dispatchMouseEvent", { type: "mouseReleased", x: hd.x, y: hd.y + 72, button: "left", clickCount: 1 });
  await sleep(600);
  const moved = await run(`({ ...atlas.route.state(), rows: [...document.querySelectorAll(".route-view .search-history-row .search-item-title")].map((r) => r.textContent),
    entry: (({ title, stops }) => ({ title, stops: stops.map((x) => x.title) }))(JSON.parse(localStorage.getItem("atlas.route.history"))[0]) })`);
  const files = await run(`(() => { Object.defineProperty(navigator, "share", { value: undefined, configurable: true });
    return { gpx: atlas.route.gpx(), url: atlas.route.routeUrl() }; })()`);
  check("маршрут: остановка — запись со значком маршрута в «Куда», его точки — своим списком (назад, «Поделиться», GPX); перетащили — финиш другой",
    JSON.stringify(view.btns) === '["Все места","Поделиться маршрутом","Сохранить трек (GPX)","Карточка пути"]' && viewAtOnce && JSON.stringify(view.rows) === '["Остановка","Проба"]' && view.finish
    && moved.target?.title === "Остановка" && JSON.stringify(moved.stops) === '["Проба"]' && JSON.stringify(moved.rows) === '["Проба","Остановка"]'
    && moved.entry.title === "Остановка" && JSON.stringify(moved.entry.stops) === '["Проба"]', JSON.stringify({ view, moved: { target: moved.target?.title, stops: moved.stops, rows: moved.rows, entry: moved.entry } }));
  check("маршрут: «Поделиться» — ссылка Google Карт через остановки, «Сохранить трек» — GPX с точками",
    /^https:\/\/www\.google\.com\/maps\/dir\/\?api=1&destination=59\.435000,24\.770000&waypoints=/.test(files.url) && (files.gpx.match(/<wpt /g) || []).length === 2
    && /<name>1\. Проба<\/name>/.test(files.gpx) && /<(trk|rte)>/.test(files.gpx), JSON.stringify({ url: files.url, gpx: files.gpx.slice(0, 300) }));
  // открыт список точек: карта за мной не ходит; щелчок по карте — окно места, список остаётся; значок
  // маршрута справа — карточка пути (в ней все точки, у финиша крестик); стрелка вверх — снова список;
  // щелчок по строке поиска — маршрут в работе: список точек остаётся, набор ищет дополнительную точку;
  // найденное — наше окно места на карте («Добавить»); «Все места» — к началу списка «Куда»
  const vHold = await run(`atlas.geo.state().hold`);
  for (const type of ["mousePressed", "mouseReleased"]) await send("Input.dispatchMouseEvent", { type, x: PHONE ? 60 : 300, y: VH - 100, button: "left", clickCount: 1 });
  await sleep(2500);
  const vMap = await run(`({ pop: !!document.querySelector(".maplibregl-popup .go-add:not([hidden])"), view: !!document.querySelector(".search-results:not([hidden]) .route-view") })`);
  await run(`document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true })); true`);
  await run(`document.querySelector(".route-view-card").click(); true`);
  await sleep(300);
  const vCard = await run(`({ card: !document.querySelector(".search-card").hidden, list: !document.querySelector(".search-results").hidden,
    pts: [...document.querySelectorAll(".search-card .go-pt .go-stop-x")].map((b) => b.title) })`);
  await run(`[...document.querySelectorAll(".search-card .go-close")].find((b) => b.title === "Точки маршрута").click(); true`);
  await sleep(300);
  const vBack = await run(`!!document.querySelector(".search-results:not([hidden]) .route-view")`);
  await run(`document.querySelector(".search-box input").click(); true`);
  await sleep(200);
  const vKeep = await run(`({ view: !!document.querySelector(".search-results:not([hidden]) .route-view"), ph: document.querySelector(".search-box input").placeholder })`);
  const vFound = await run(`(async () => { const i = document.querySelector(".search-box input"); i.value = "Tallinn"; i.dispatchEvent(new Event("input"));
    i.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" }));
    for (let t = 0; t < 40 && !document.querySelector(".search-results:not([hidden]) > .search-scroll > .search-item:not(.search-everywhere)"); t++) await new Promise((r) => setTimeout(r, 250));
    const r = document.querySelector(".search-results > .search-scroll > .search-item:not(.search-everywhere)");
    if (!r) return { found: false };
    r.click();
    for (let t = 0; t < 20 && !document.querySelector(".maplibregl-popup .go-add"); t++) await new Promise((r) => setTimeout(r, 250));
    return { found: true, pop: !!document.querySelector(".maplibregl-popup .go-add:not([hidden])"), title: document.querySelector(".maplibregl-popup .popup-title")?.textContent,
      list: !document.querySelector(".search-results").hidden, input: i.value, stops: atlas.route.state().stops.length }; })()`);
  await run(`document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true })); true`);
  await run(`document.querySelector(".search-box input").click(); true`);
  await sleep(200);
  const vAgain = await run(`!!document.querySelector(".search-results:not([hidden]) .route-view")`);
  await run(`document.querySelector(".route-view-back")?.click(); true`);
  await sleep(200);
  const vHome = await run(`({ list: !document.querySelector(".search-results").hidden, view: !!document.querySelector(".route-view"), icon: !!document.querySelector(".search-results .history-icon") })`);
  check("маршрут: список точек — карта за мной не ходит, щелчок по карте — окно места, список остаётся; значок маршрута — карточка со всеми точками; стрелка вверх — список; строка поиска — точки маршрута и поиск дополнительной точки (окно места с «Добавить»); «Все места» — к началу",
    vHold && vMap.pop && vMap.view && vCard.card && !vCard.list && JSON.stringify(vCard.pts) === '["Убрать остановку","Убрать финиш"]' && vBack
    && vKeep.view && vKeep.ph === "Добавить точку" && vFound.found && vFound.pop && vFound.title && !vFound.list && vFound.input === "" && vFound.stops === 1 && vAgain
    && vHome.list && !vHome.view && vHome.icon,
    JSON.stringify({ vHold, vMap, vCard, vBack, vKeep, vFound, vAgain, vHome }));
  // снова в маршрут — «назад»
  await run(`document.querySelector(".search-results .history-icon").closest(".search-item").click(); true`);
  await sleep(300);
  await run(`document.querySelector(".route-view-back").click(); true`);
  await sleep(200);
  const back = await run(`!document.querySelector(".route-view-head") && !!document.querySelector(".search-results .history-icon")`);
  check("маршрут: «назад» — снова весь список «Куда»", back);
  // внизу списка точек — способы пути и «Сохранить маршрут», и без навигации (Грегори 2026-11-22)
  const foot = await run(`(async () => { const w = (t) => new Promise((r) => setTimeout(r, t));
    document.querySelector(".search-results .history-icon")?.closest(".search-item")?.click(); await w(300);
    const r = [...document.querySelectorAll(".search-results .search-item")].find((i) => i.textContent.includes("→")); r?.click(); await w(400);
    const f = document.querySelector(".search-results .route-view-foot");
    const out = { foot: !!f, ways: f ? [...f.querySelectorAll(".go-way")].map((b) => b.title) : [], geo: atlas.geo.state().on };
    // сервис путей подменён: путь нашёлся — внизу км и время, не «ищу путь…» (Грегори 2026-11-22)
    const real = window.fetch;
    window.fetch = (u, o) => String(u).includes("/routed-") ? Promise.resolve(new Response(JSON.stringify({ routes: [{ geometry: { coordinates: [[24.7, 59.4], [24.8, 59.5]] }, distance: 12345, duration: 1800 }] }))) : real(u, o);
    f?.querySelector(".go-way")?.click(); await w(600);
    out.found = document.querySelector(".search-results .route-view-foot .nav-way")?.textContent || "";
    document.querySelector('.search-results .route-view-foot .go-way[title="Сохранить маршрут"]')?.click(); await w(300);
    out.saved = JSON.parse(localStorage.getItem("atlas.route.history") || "[]").filter((e) => e.saved).length;
    // открыли сохранённый заново — путь прокладывается сам тем же способом
    document.querySelector(".route-view-back")?.click(); await w(300);
    [...document.querySelectorAll(".search-results .search-item")].find((i) => i.textContent.includes("→"))?.click(); await w(600);
    out.again = document.querySelector(".search-results .route-view-foot .nav-way")?.textContent || "";
    window.fetch = real;
    document.querySelector(".route-view-back")?.click(); await w(200);
    document.querySelector(".search-results .route-view-back")?.click(); await w(200); // из страны — ко всему списку
    return out; })()`);
  check("маршрут: внизу списка точек — способы пути и «Сохранить маршрут» (навигация выключена)",
    foot.foot && foot.ways.length > 2 && foot.ways.some((t) => t.startsWith("Проложить путь")) && foot.ways.at(-1) === "Сохранить маршрут" && foot.saved > 0, JSON.stringify(foot));
  check("маршрут: путь нашёлся — внизу км и время; сохранённый при открытии прокладывается заново",
    /км/.test(foot.found) && !/ищу/.test(foot.found) && /км/.test(foot.again), JSON.stringify(foot));
  // назад к одной точке «Проба»
  await run(`atlas.route.setTarget({ lngLat: [24.76, 59.43], title: "Проба", way: "foot" });
    localStorage.setItem("atlas.route.history", JSON.stringify(JSON.parse(localStorage.getItem("atlas.route.history") || "[]").filter((e) => !e.saved))); true`);
  const removed = [];
  // отметка и точки маршрута на карте — щелчок открывает то же окно места; крестик окна удаляет, Esc — оставляет
  const items = await run(`(async () => { const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const pop = () => { const p = [...document.querySelectorAll(".maplibregl-popup")].pop(); return p && { role: p.querySelector(".popup-role")?.textContent,
      acts: [...p.querySelectorAll(".go-actions:not([hidden]) .go-act")].length, x: p.querySelector(".maplibregl-popup-close-button")?.title }; };
    const close = () => document.querySelector(".maplibregl-popup .maplibregl-popup-close-button").click();
    const r = {};
    atlas.route.toggleMark({ lngLat: [24.765, 59.432], title: "Флажок" }); await wait(100);
    document.querySelector(".go-mark").click(); await wait(200);
    r.mark = pop();
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); await wait(100);
    r.esc = { open: !!document.querySelector(".maplibregl-popup"), marks: atlas.route.state().marks.length };
    document.querySelector(".go-mark").click(); await wait(200); close(); await wait(100);
    r.unmarked = { marks: atlas.route.state().marks.length, flags: document.querySelectorAll(".go-mark").length };
    atlas.route.addStop({ lngLat: [24.755, 59.433], title: "Заход" }); await wait(200);
    document.querySelector(".go-stop").click(); await wait(200);
    r.stop = pop(); close(); await wait(200);
    r.stops = atlas.route.state().stops.length;
    atlas.route.addStop({ lngLat: [24.755, 59.433], title: "Заход" }); await wait(200);
    document.querySelector(".go-flag").click(); await wait(200);
    r.finish = pop(); close(); await wait(200);
    r.after = { target: atlas.route.state().target?.title, stops: atlas.route.state().stops.length };
    return r; })()`);
  check("отметка и точки маршрута: щелчок — окно места с кнопками, крестик — удалить (остановку, финиш — финишем становится остановка), Esc — оставить",
    items.mark?.role === "Отметка" && items.mark.acts === 6 && items.mark.x === "Снять отметку" && !items.esc.open && items.esc.marks === 1 && !items.unmarked.marks && !items.unmarked.flags
    && items.stop?.role === "Остановка 1" && items.stop.x === "Убрать остановку" && items.stops === 0 && items.finish?.role === "Финиш" && items.after.target === "Заход" && !items.after.stops, JSON.stringify(items));
  await run(`atlas.route.setTarget({ lngLat: [24.76, 59.43], title: "Проба", way: "foot" });
    localStorage.setItem("atlas.route.history", JSON.stringify(JSON.parse(localStorage.getItem("atlas.route.history") || "[]").filter((e) => !e.saved))); true`);
  check("окно места: стрелка, «Старт», «Добавить», «Финиш», «Поделиться», «Отметить» и «⋯»; остановка в пути и на карте, отметка флажком, «Сохранить маршрут» — в список «Куда»",
    JSON.stringify(acts.btns) === '["Сюда","Старт","Добавить в путь","Финиш","Поделиться","Отметить"]' && acts.more && JSON.stringify(added.stops) === '["Остановка"]' && JSON.stringify(added.chip) === '["1Остановка","Проба"]' && added.marker === 1
    && marked.marks.includes("Остановка") && marked.flag === 1 && marked.on && !unmarked.marks.length && !unmarked.flag && menuOpen
    && saved?.saved && saved.title === "Проба" && saved.stops === 1 && !removed.length, JSON.stringify({ acts, added, marked, unmarked, menuOpen, saved, removed }));
  // история: долгое нажатие — переименовать в строке (щелчок после него запись не открывает); у сохранённого маршрута — значок
  const ren = await run(`(async () => { const hm = await import(new URL("core/history.js", location.href));
    hm.saveList("zz.hist", [{ id: 1, t: "Старое", r: 1 }]);
    let box; const make = () => { box?.remove(); box = hm.historyList({ key: "zz.hist", id: (e) => e.id, label: (e) => ({ title: e.t, icon: e.r ? "<svg></svg>" : "" }), rename: (e, t) => ({ ...e, t }), pick() { picked++; }, changed: make }); document.body.append(box); };
    let picked = 0; make();
    const icon = !!box.querySelector(".search-drag.history-icon") && box.querySelectorAll(".history-icon").length === 1, pencil = !!box.querySelector(".search-rename");
    const it = box.querySelector(".search-item");
    it.click();
    it.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, button: 0, clientX: 50, clientY: 20 }));
    await new Promise((r) => setTimeout(r, 650));
    it.dispatchEvent(new PointerEvent("pointerup", { bubbles: true })); it.click();
    const i = box.querySelector(".history-rename"); i.value = "Новое"; i.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    const r = { icon, pencil, picked, title: hm.loadList("zz.hist")[0].t, shown: box.querySelector(".search-item-title")?.textContent };
    box.remove(); hm.saveList("zz.hist", []); return r; })()`);
  check("история: долгое нажатие переименовывает запись прямо в строке, карандаша нет; значок записи — вместо ручки",
    ren.icon && !ren.pencil && ren.picked === 1 && ren.title === "Новое" && ren.shown === "Новое", JSON.stringify(ren));
  // импорт в историю (Грегори 2026-11-22: «добавь всем Импорт»): KML — точки, папка — группа, значок — из описания (как в экспорте)
  const imp = await run(`(async () => { const hm = await import(new URL("core/history.js", location.href));
    hm.saveList("zz.imp", [{ id: "a", t: "Было", ll: [24.75, 59.44] }]);
    let n = 0; const opts = { key: "zz.imp", title: "Проба", id: (e) => e.id, label: (e) => ({ title: e.t }), lngLat: (e) => e.ll, pick() {}, changed: () => n++,
      fromPlace: ({ title, sub, lngLat }) => ({ id: lngLat.join(), t: title, sub, ll: lngLat }) };
    const headBtn = !!hm.historyPanel(opts)[0].querySelector(".history-import");
    hm.importNext('<?xml version="1.0"?><kml xmlns="http://www.opengis.net/kml/2.2"><Document><Folder><name>Поездка</name><Placemark><name>Маяк</name><description>у моря · Гостиница</description><Point><coordinates>24.7,59.4,0</coordinates></Point></Placemark></Folder>'
      + '<Placemark><name>Пристань</name><Point><coordinates>24.8,59.5,0</coordinates></Point></Placemark></Document></kml>');
    const box = document.createElement("div"); box.append(...hm.historyPanel(opts)); document.body.append(box);
    box.querySelector(".history-import").click();
    const list = hm.loadList("zz.imp"), m = list.find((e) => e.t.startsWith("Маяк"));
    box.replaceChildren(...hm.historyPanel(opts));
    const r = { headBtn, n, count: list.length, icon: m?.icon, grouped: !!m?.group, other: !list.find((e) => e.t === "Пристань")?.group, folder: box.textContent.includes("Поездка") };
    box.remove(); hm.saveList("zz.imp", []); hm.historyPanel(opts); return r; })()`);
  check("история: «Импорт» в шапке — точки из KML в конец списка, папка — группой, значок — из описания",
    imp.headBtn && imp.n === 1 && imp.count === 3 && imp.icon && imp.grouped && imp.other && imp.folder, JSON.stringify(imp));
  // кнопка «Навигация» в барабане поиска светится, пока навигация включена; выключили — путь убран, точка осталась
  const wheelNav = `document.querySelector('.wheel-content .layers-circle[data-key="content/navigation"]')`;
  const lit = await run(`({ on: ${wheelNav}?.classList.contains("on"), nav: ${navStats}.navOn, awake: atlasAwake().want })`);
  // найденное поиском отпустило карту (1.27) — первый щелчок «Навигации» сперва ко мне, второй выключает
  await run(`window.confirm = () => true; if (!atlas.geo.state().follow) document.querySelector(".geo-btn").click(); true`);
  await sleep(300);
  await run(`document.querySelector(".geo-btn").click(); true`);
  await sleep(500);
  const off = await run(`({ ...atlas.route.state(), on: ${wheelNav}?.classList.contains("on"), nav: ${navStats}.navOn, awake: atlasAwake().want })`);
  // экран не гаснет, пока навигация включена (Грегори 2026-12-05)
  check("навигация: кнопка в барабане светится, пока навигация включена, экран не гаснет; выключили — путь и точка сняты, экран снова гаснет",
    lit.on && lit.nav && lit.awake && !off.on && !off.nav && !off.route && !off.target && !off.awake, JSON.stringify({ lit, off }));
  // кнопки в окне места — только при навигации (Грегори 2026-11-14): без неё — одна «Навигация» под крестиком,
  // она открывает раздел; открыт раздел «Навигация» (и без GPS) — все, «Сюда» видна и неактивна
  const popRow = `(async () => { const { track } = await import(new URL("core/popups.js", location.href));
    const p = track(new atlas.ctx.maplibregl.Popup({ maxWidth: "280px" })).setLngLat([24.76, 59.43]).setHTML('<div class="popup-title">Проба</div>').addTo(atlas.map);
    const q = (c) => p.getElement().querySelector(c), seen = (c) => !!q(c) && q(c).offsetParent !== null;
    const r = { shown: [...p.getElement().querySelectorAll(".go-act, .go-more")].filter((b) => b.offsetParent).map((b) => b.title).join(),
      navon: seen(".go-navon"), navLit: !!q(".go-navon")?.classList.contains("on"), disabled: q(".go-here")?.disabled, start: seen(".go-begin") && !q(".go-begin").disabled, finish: seen(".go-end") && !q(".go-end").disabled, add: seen(".go-add") && !q(".go-add").disabled };
    const row = q(".go-actions").getBoundingClientRect(), box = p.getElement().getBoundingClientRect();
    r.fits = row.right <= box.right + 1 && [...p.getElement().querySelectorAll(".go-act")].filter((b) => b.offsetParent).every((b) => Math.abs(b.getBoundingClientRect().top - row.top) < 2);
    // «Навигация» — всегда на одном месте у крестика; «⋯» — правее всех в ряду (Грегори 2026-11-15)
    const nav = q(".go-navon").getBoundingClientRect(); r.navAt = [Math.round(box.right - nav.right), Math.round(nav.top - box.top)];
    r.moreRight = !seen(".go-more") || [...p.getElement().querySelectorAll(".go-act")].filter((b) => b.offsetParent).every((b) => b.getBoundingClientRect().right <= q(".go-more").getBoundingClientRect().left + 1);
    p.remove(); return r; })()`;
  const noNav = await run(popRow);
  // «Навигация» в окне — как кнопка в барабане: раздел открылся, окно осталось
  const navInPop = await run(`(async () => { const { track } = await import(new URL("core/popups.js", location.href));
    const p = track(new atlas.ctx.maplibregl.Popup({ maxWidth: "280px" })).setLngLat([24.76, 59.43]).setHTML('<div class="popup-title">Проба</div>').addTo(atlas.map);
    p.getElement().querySelector(".go-navon").click(); await new Promise((r) => setTimeout(r, 300));
    const r = { open: p.isOpen(), lit: ${wheelNav}?.classList.contains("on"), row: [...p.getElement().querySelectorAll(".go-act")].filter((b) => b.offsetParent).length };
    p.remove(); return r; })()`);
  await run(`import(new URL("core/search.js", location.href)).then((m) => { m.setSearchMode(null); return true; })`);
  await sleep(200);
  await run(`${wheelNav}.click(); true`);
  await sleep(300);
  const noHere = await run(popRow);
  // включённая «Навигация» в окне — затенена, второй клик выключает навигацию (Грегори 2026-11-15), окно остаётся
  const navOffInPop = await run(`(async () => { const { track } = await import(new URL("core/popups.js", location.href));
    const p = track(new atlas.ctx.maplibregl.Popup({ maxWidth: "280px" })).setLngLat([24.76, 59.43]).setHTML('<div class="popup-title">Проба</div>').addTo(atlas.map);
    p.getElement().querySelector(".go-navon").click(); await new Promise((r) => setTimeout(r, 300));
    const r = { open: p.isOpen(), lit: !!${wheelNav}?.classList.contains("on"), btnLit: p.getElement().querySelector(".go-navon").classList.contains("on"),
      row: [...p.getElement().querySelectorAll(".go-act")].filter((b) => b.offsetParent).length };
    p.remove(); return r; })()`);
  await run(`import(new URL("core/search.js", location.href)).then((m) => { m.setSearchMode(null); return true; })`);
  await sleep(200);
  const noNav2 = await run(popRow);
  check("окно места без навигации — только кнопка «Навигация» (открывает раздел, окно остаётся); раздел открыт — «Навигация» на том же месте, затенена и выключает его; (без GPS) «Сюда» видна и неактивна, «Старт», «Добавить», «Финиш», «Поделиться», «Отметить», «⋯»; ряд в одну строку",
    noNav.shown === "" && noNav.navon && !noNav.navLit && noHere.navon && noHere.navLit && navOffInPop.open && !navOffInPop.lit && !navOffInPop.btnLit && navOffInPop.row === 0 && navInPop.open && navInPop.lit && navInPop.row === 6 && noNav2.shown === noNav.shown && noNav2.navon && /^Сюда,Старт,Добавить в путь,Финиш,Поделиться,Отметить,Ещё$/.test(noHere.shown)
    && noHere.disabled && noHere.start && noHere.finish && noHere.add && noHere.fits && noNav.fits && noHere.moreRight && noHere.navAt.join() === noNav.navAt.join(), JSON.stringify({ noNav, navInPop, noHere, navOffInPop, noNav2 }));
  // планирование дома: первая точка — метка; «Финиш» — маршрут (запись в «Куда» со стартом); «+» — перед
  // финишем; новый «Старт» — прежний становится второй точкой (Грегори 2026-11-14); способ — путь по точкам маршрута, без меня; программа сама не прокладывает
  const plan = await run(`(async () => { const { track } = await import(new URL("core/popups.js", location.href));
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const press = async (title, ll, cls) => { const p = track(new atlas.ctx.maplibregl.Popup()).setLngLat(ll).setHTML('<div class="popup-title">' + title + '</div>').addTo(atlas.map);
      await wait(100); p.getElement().querySelector(cls).click(); await wait(200); };
    const hist = () => JSON.parse(localStorage.getItem("atlas.route.history") || "[]").filter((e) => e.saved);
    const r = {};
    await press("Альфа", [24.70, 59.40], ".go-begin");
    r.one = { start: atlas.route.state().start, recs: hist().length, marker: !!document.querySelector(".go-start"), mode: atlas.modules().find((m) => m.id === "content/navigation").stats().open };
    await press("Бета", [24.80, 59.42], ".go-end");
    await press("Гамма", [24.75, 59.41], ".go-add");
    await press("Дельта", [24.71, 59.405], ".go-begin");
    const st = atlas.route.state(), rec = hist()[0];
    r.built = { start: st.start, stops: st.stops, finish: st.target?.title, route: !!st.route, rec: rec && { start: rec.start?.title, stops: rec.stops.map((x) => x.title), title: rec.title },
      card: [...document.querySelectorAll(".search-card .go-pt .go-stop-x")].map((b) => b.title) };
    document.querySelector(".search-card .go-way").click();
    for (let t = 0; t < 40 && !atlas.route.state().route; t++) await wait(250);
    r.path = atlas.route.state().route;
    return r; })()`);
  check("маршрут без навигации: Старт — метка; Финиш — запись в «Куда» со стартом; «+» — перед финишем; новый Старт — прежний второй точкой; способ — путь по точкам, без меня",
    plan.one.start === "Альфа" && !plan.one.recs && plan.one.marker && plan.one.mode
    && plan.built.start === "Дельта" && JSON.stringify(plan.built.stops) === '["Альфа","Гамма"]' && plan.built.finish === "Бета" && !plan.built.route
    && plan.built.rec?.start === "Дельта" && JSON.stringify(plan.built.rec.stops) === '["Альфа","Гамма"]' && plan.built.rec.title === "Бета"
    && JSON.stringify(plan.built.card) === '["Убрать старт","Убрать остановку","Убрать остановку","Убрать финиш"]'
    && plan.path?.way === "foot" && plan.path.fromMe === false, JSON.stringify(plan));
  // второй «Финиш» — прежний финиш становится предпоследней точкой; в обеих формах маршрута — название и адрес
  // строкой ниже; место из поиска — карта долетает до него, хотя карточка пути сначала показала весь маршрут
  // (Грегори 2026-11-13)
  const plan2 = await run(`(async () => { const { track } = await import(new URL("core/popups.js", location.href));
    const { showPlace } = await import(new URL("core/place-info.js", location.href));
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const press = async (title, ll, cls) => { const p = track(new atlas.ctx.maplibregl.Popup()).setLngLat(ll).setHTML('<div class="popup-title">' + title + '</div><div class="popup-sub">' + title + ' 1, Таллин</div>').addTo(atlas.map);
      await wait(100); p.getElement().querySelector(cls).click(); await wait(200); };
    const r = {};
    await press("Эпсилон", [24.73, 59.41], ".go-end");
    r.finish = { stops: atlas.route.state().stops, finish: atlas.route.state().target?.title };
    r.card = [...document.querySelectorAll(".search-card .go-pt")].map((x) => [...x.querySelectorAll(".go-pt-title, .go-pt-sub")].map((y) => y.textContent).join("|"));
    const rec = JSON.parse(localStorage.getItem("atlas.route.history")).find((e) => e.saved);
    r.recAddr = rec.address;
    // крестик и «свернуть» карточки — мелкие, вровень с лупой
    r.icons = [".search-card .go-close svg", ".search-card .go-stop-x svg"].map((s) => Math.round(document.querySelector(s).getBoundingClientRect().width));
    // карточка с ползунком; место из поиска при раскрытой карточке
    r.grip = !!document.querySelector(".search-card > .search-grip");
    atlas.map.jumpTo({ center: [10, 47], zoom: 5 });
    await wait(300);
    (await import(new URL("core/events.js", location.href))).emit("route-show");
    showPlace({ lngLat: [24.79, 59.44], title: "Кадриорг", address: "Таллин" });
    for (let t = 0; t < 40 && !document.querySelector(".maplibregl-popup .go-add"); t++) await wait(200);
    await wait(600);
    const c = atlas.map.getCenter();
    r.flight = { at: Math.abs(c.lng - 24.79) < 0.05 && Math.abs(c.lat - 59.44) < 0.05, zoom: Math.round(atlas.map.getZoom()), pop: !!document.querySelector(".maplibregl-popup .go-add") };
    document.querySelector(".maplibregl-popup .go-add")?.click(); await wait(300);
    r.added = atlas.route.state().stops;
    return r; })()`);
  check("второй «Финиш» — прежний становится предпоследней точкой; в карточке — название и адрес строкой ниже; адреса в записи",
    plan2.finish.finish === "Эпсилон" && JSON.stringify(plan2.finish.stops) === '["Альфа","Гамма","Бета"]'
    && plan2.card.join() === "Дельта,Альфа,Гамма,Бета,Эпсилон|Эпсилон 1, Таллин"
    && plan2.recAddr === "Эпсилон 1, Таллин", JSON.stringify(plan2));
  check("место из поиска при раскрытой карточке пути — карта долетает до него, окно места, «+» — перед финишем",
    plan2.flight.at && plan2.flight.zoom >= 12 && plan2.flight.pop && JSON.stringify(plan2.added) === '["Альфа","Гамма","Бета","Кадриорг"]', JSON.stringify(plan2));
  check("крестик и «свернуть» карточки пути — вровень с лупой (22 px); у карточки ползунок", plan2.icons.join() === "22,22" && plan2.grip, JSON.stringify(plan2));
  // ползунок карточки: вверх — до самой шапки, вниз — снова во всю высоту
  const dragGrip = async (dy) => {
    const g = await run(`(() => { const r = document.querySelector(".search-card > .search-grip").getBoundingClientRect(); return [r.x + r.width / 2, r.y + 8]; })()`);
    await send("Input.dispatchMouseEvent", { type: "mousePressed", x: g[0], y: g[1], button: "left", clickCount: 1 });
    for (let k = 1; k <= 8; k++) await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: g[0], y: g[1] + (dy * k) / 8, button: "left", buttons: 1 });
    await send("Input.dispatchMouseEvent", { type: "mouseReleased", x: g[0], y: g[1] + dy, button: "left", clickCount: 1 });
    await sleep(200);
    return run(`(() => { const c = document.querySelector(".search-card .nav-card"), t = c.querySelector(".nav-card-top"); return { card: Math.round(c.getBoundingClientRect().bottom), head: Math.round(t.getBoundingClientRect().bottom), full: c.scrollHeight }; })()`);
  };
  const gUp = await dragGrip(-500), gDown = await dragGrip(600);
  check("карточка пути: ползунок вверх — до шапки, вниз — во всю высоту", gUp.card - gUp.head <= 10 && gDown.card - gDown.head > 100 && !(await run(`localStorage.getItem("atlas.search.card.h")`)), JSON.stringify({ gUp, gDown }));
  await shot("00-route-plan");
  // список точек маршрута — тоже название и адрес строкой ниже
  await run(`document.querySelector(".search-card .go-close[title='Точки маршрута']").click(); true`);
  await sleep(600);
  const vSubs = await run(`[...document.querySelectorAll(".route-view .search-history-row")].map((x) => x.querySelector(".search-item-title").textContent.replace(/^([0-9]+|START)/, "") + "|" + x.querySelector(".search-item-sub").textContent)`);
  check("список точек маршрута: название и адрес строкой ниже", vSubs.join() === "Дельта|,Альфа|,Гамма|,Бета|,Кадриорг|Таллин,Эпсилон|Эпсилон 1, Таллин", JSON.stringify(vSubs));
  // «Куда» по странам: всегда (и при одной) — страны с флажком и числом; щелчок — записи страны, «назад» — страны
  await run(`document.querySelector(".route-view-back").click(); true`);
  await run(`window.__keepHist = localStorage.getItem("atlas.route.history"); localStorage.setItem("atlas.route.history", JSON.stringify([...JSON.parse(localStorage.getItem("atlas.route.history")),
    { lngLat: [11.39, 47.26], title: "Инсбрук", address: "Тироль" }, { lngLat: [7.75, 46.02], title: "Церматт", address: "Вале" }, { lngLat: [11.4, 47.27], title: "Халль", address: "Тироль" }]));
    (async () => (await import(new URL("core/search.js", location.href))).refreshSearchList(true))(); true`);
  for (let i = 0; i < 30 && (await run(`document.querySelectorAll(".search-results .nav-country").length`)) < 3; i++) await sleep(300);
  const lands = await run(`[...document.querySelectorAll(".search-results .nav-country")].map((b) => b.textContent + (b.querySelector("img.history-flag") ? "⚑" : ""))`);
  await run(`[...document.querySelectorAll(".search-results .nav-country")].find((b) => /Австрия/.test(b.textContent)).click(); true`);
  await sleep(300);
  const land = await run(`({ head: document.querySelector(".search-results .route-view-head")?.textContent, rows: [...document.querySelectorAll(".search-results .search-history-row .search-item-title")].map((x) => x.textContent),
    clear: !!document.querySelector(".search-results .search-history-clear") })`);
  await run(`document.querySelector(".search-results .route-view-back").click(); true`);
  await sleep(300);
  const landBack = await run(`document.querySelectorAll(".search-results .nav-country").length`);
  check("«Куда» по странам: страны с флажком и числом, щелчок — записи страны, «назад» — страны",
    /^Австрия ?\(?2\)?⚑,Швейцария ?\(?1\)?⚑,Эстония ?\(?\d+\)?⚑$/.test(lands.join()) && land.head === "Австрия" && land.rows.join() === "Инсбрук,Халль" && !land.clear && landBack === 3, JSON.stringify({ lands, land, landBack }));
  await run(`localStorage.setItem("atlas.route.history", window.__keepHist); true`);
  // кнопка в барабане открывает раздел (маршрут) и сама навигацию не включает; где я — кнопкой слева внизу
  await run(`atlas.route.setTarget(null);
    localStorage.setItem("atlas.route.history", JSON.stringify(JSON.parse(localStorage.getItem("atlas.route.history") || "[]").filter((e) => !e.saved))); true`);
  await run(`(async () => { (await import(new URL("core/search.js", location.href))).setSearchMode(null); return true; })()`);
  await run(`${exitModeNav}`);
  await sleep(300);
  const dark = await run(`({ on: ${wheelNav}?.classList.contains("on"), open: ${navStats}.open })`);
  await run(`(() => { if (document.body.classList.contains("search-hidden")) document.querySelector(".search-toggle").click(); return true; })()`);
  await sleep(300);
  await run(`${wheelNav}.click(); true`);
  await sleep(800);
  const relit = await run(`({ geo: atlas.geo.state().on, on: ${wheelNav}?.classList.contains("on"), open: ${navStats}.open })`);
  check("навигация: кнопка в барабане открывает раздел и светится, навигацию сама не включает", !dark.on && !dark.open && !relit.geo && relit.on && relit.open, JSON.stringify({ dark, relit }));
  await run(`window.confirm = () => true; document.querySelector(".geo-btn").click(); true`);
  for (let i = 0; i < 20 && !(await run(`!!atlas.route.state().me`)); i++) await sleep(250);
  // поиск места в окне навигации (Enter) — точка; история точек: свернуть, удалить
  await run(`(() => { const i = document.querySelector(".search-box input"); i.value = "Kadriorg"; i.dispatchEvent(new Event("input")); i.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })); return true; })()`);
  for (let i = 0; i < 20 && !(await run(`${navList}.querySelectorAll(".search-scroll > .search-item:not(.search-everywhere)").length`)); i++) await sleep(500);
  const found = await run(`${navList}.querySelectorAll(".search-scroll > .search-item:not(.search-everywhere)").length`);
  await run(`${navList}.querySelector(".search-scroll > .search-item:not(.search-everywhere)").click(); true`);
  // найденное — наше окно места на карте (Грегори 2026-11-10), в нём «Сюда»
  for (let i = 0; i < 20 && !(await run(`!!document.querySelector(".maplibregl-popup .go-here:not([hidden])")`)); i++) await sleep(250);
  await run(`document.querySelector(".maplibregl-popup .go-here")?.click(); true`);
  await sleep(500);
  // «Сюда» — подсказки закрылись, карточка цели раскрыта; строка — «Добавить точку»
  const picked = await run(`({ target: atlas.route.state().target?.title, history: JSON.parse(localStorage.getItem("atlas.route.history") || "[]").map((e) => e.title),
    list: !${navList}.hidden, card: !${navPanel}.hidden && !!${navPanel}.querySelector(".nav-card"), placeholder: document.querySelector(".search-box input").placeholder })`);
  // щелчок по строке — подсказки (история точек, как у поиска: внизу «Очистить историю» и ползунок), второй — закрыть
  const clickInput = async () => {
    const xy = await run(`(() => { const r = document.querySelector(".search-box input").getBoundingClientRect(); return [r.x + 30, r.y + r.height / 2]; })()`);
    for (const type of ["mousePressed", "mouseReleased"]) await send("Input.dispatchMouseEvent", { type, x: xy[0], y: xy[1], button: "left", clickCount: 1 });
    await sleep(200);
  };
  await run(`(() => { const i = document.querySelector(".search-box input"); i.value = ""; i.dispatchEvent(new Event("input")); return true; })()`);
  await run(`(() => { (document.querySelector(".search-results").hidden || document.querySelector(".search-box input").dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }))); return true; })()`);
  await clickInput();
  // «Куда» всегда по странам — сначала страна
  const land1 = await run(`(() => { const b = ${navList}.querySelectorAll(".nav-country"), clear = !!${navList}.querySelector(".search-history-clear");
    b[0]?.click(); document.querySelector(".search-box input").focus(); return b.length + (clear ? "+clear" : ""); })()`);
  await sleep(300);
  const hist = await run(`({ rows: ${navList}.querySelectorAll(".search-history-row").length, open: !${navList}.hidden,
    clear: !!${navList}.querySelector(".search-history-clear"), grip: !!${navList}.querySelector(".search-grip"), card: !${navPanel}.hidden })`);
  // набор — подсказки из уже найденного
  await run(`(() => { const i = document.querySelector(".search-box input"); i.value = "Про"; i.dispatchEvent(new Event("input")); return true; })()`);
  const typed = await run(`[...${navList}.querySelectorAll(".search-history-row .search-item-title")].map((t) => t.textContent)`);
  const every = await run(`${navList}.querySelector(".search-scroll > .search-item:first-child.search-everywhere")?.textContent || ""`);
  check("набор — первой строкой «Искать «…» везде — Enter»", /Искать «Про» везде/.test(every) && /Enter/.test(every), every);
  await run(`(() => { const i = document.querySelector(".search-box input"); i.value = ""; i.dispatchEvent(new Event("input")); return true; })()`);
  await clickInput();
  // открыта страна — щелчок по строке ведёт к началу (к странам), следующий — закрыть
  const toLands = await run(`!${navList}.hidden && !${navList}.querySelector(".route-view-head") && ${navList}.querySelectorAll(".nav-country").length === 1`);
  await clickInput();
  const shut = await run(`${navList}.hidden`);
  await clickInput();
  await run(`(${navList}.querySelector(".nav-country")?.click(), true)`);
  await sleep(300);
  await run(`${navList}.querySelector(".search-history-row:last-child .search-delete").click(); true`);
  const left = await run(`JSON.parse(localStorage.getItem("atlas.route.history") || "[]").length`);
  check("навигация: место из «Куда» — точка, подсказки закрылись; щелчок по строке — страны («Очистить историю» под ними), в стране — история (отдельно от карточки), набор — подходящие, второй щелчок — закрыть",
    found > 0 && /Kadri|Кадри/i.test(picked.target) && picked.history.length === 2 && !picked.list && picked.card && picked.placeholder === "Добавить точку"
    && land1 === "1+clear" && hist.rows === 2 && hist.open && !hist.clear && hist.grip && !hist.card && JSON.stringify(typed) === '["Проба"]' && toLands && shut && left === 1, JSON.stringify({ found, picked, land1, hist, typed, toLands, shut, left }));
  // «Свернуть» карточку — в строке стрелка; щелчок по ней — карточка снова
  await run(`(() => { (document.querySelector(".search-results").hidden || document.querySelector(".search-box input").dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }))); return true; })()`);
  const held = await run(`atlas.geo.state().hold`);
  await run(`[...${navPanel}.querySelectorAll(".go-close")].find((b) => b.title === "Точки маршрута").click(); true`);
  await sleep(500);
  const build = await run(`({ view: !!document.querySelector(".search-results:not([hidden]) .route-view"), hold: atlas.geo.state().hold, saved: !!atlas.route.state().saved })`);
  await tap("content/navigation");
  const cardBack = await run(`!${navPanel}.hidden`);
  await tap("content/navigation");
  await sleep(1000);
  const freed = await nav();
  await run(`localStorage.setItem("atlas.route.history", JSON.stringify(JSON.parse(localStorage.getItem("atlas.route.history") || "[]").filter((e) => !e.saved))); true`);
  check("навигация: карточка пути открыта — карта за мной не ходит; стрелка вверх — точки маршрута (тоже не ходит); свернули — сразу ко мне",
    held === true && build.view && build.hold && build.saved && cardBack && !freed.hold && freed.follow && Math.abs(freed.me.x) <= 3, JSON.stringify({ held, build, cardBack, freed }));
  const navBtn = `document.querySelector('.wheel-content .layers-circle[data-key="content/navigation"]')`;
  const folded = await run(`({ card: !${navPanel}.hidden, btn: ${navBtn}.classList.contains("on"), arrow: document.querySelector(".search-toggle").innerHTML !== window.__lensIcon })`);
  await tap("content/navigation");
  const unfolded = await run(`({ card: !${navPanel}.hidden })`);
  check("навигация: «Свернуть» — карточка уходит, кнопка навигации в барабане светится, значок лупы тот же; кнопка навигации — снова карточка", !folded.card && folded.btn && !folded.arrow && unfolded.card, JSON.stringify({ folded, unfolded }));
  await run(`[...${navPanel}.querySelectorAll(".go-close")].find((b) => b.title === "Убрать точку").click(); true`);
  await sleep(200);
  check("куда идти: крестик убирает точку", !(await run(`atlas.route.state().target`)) && !(await run(`!!${navPanel}.querySelector(".nav-card")`)));
  // кнопка справа вверху: один щелчок закрывает поиск, значок навигации остаётся, пока она включена; снова — открывает,
  // режим тот же (ничего не сброшено)
  await run(exitModeNav);
  await sleep(300);
  const closedLens = await run(`({ hidden: document.body.classList.contains("search-hidden"), lens: document.querySelector(".search-toggle").innerHTML === window.__lensIcon,
    nav: atlas.geo.state().on, wheel: !document.querySelector(".wheel-content").classList.contains("closed") })`);
  await run(`document.querySelector(".search-toggle").click(); true`);
  await sleep(300);
  const reopened = await run(`({ placeholder: document.querySelector(".search-box input").placeholder, focus: document.activeElement === document.querySelector(".search-box input"), list: !document.querySelector(".search-results").hidden })`);
  // «Назад» телефона — закрывает последнее открытое: подсказки, потом поиск
  await run(`(() => { const i = document.querySelector(".search-box input"); i.click(); return true; })()`);
  await sleep(200);
  const backList0 = await run(`!document.querySelector(".search-results").hidden`);
  await run(`history.back(); true`);
  await sleep(400);
  const afterList = await run(`({ list: !document.querySelector(".search-results").hidden, search: !document.body.classList.contains("search-hidden") })`);
  await run(`history.back(); true`);
  await sleep(400);
  const afterSearch = await run(`document.body.classList.contains("search-hidden")`);
  check("«Назад» на телефоне: сначала подсказки, потом поиск", backList0 && !afterList.list && afterList.search && afterSearch, JSON.stringify({ backList0, afterList, afterSearch }));
  check("кнопка поиска: закрывает и открывает, ничего не сбрасывая (навигация, «Куда»), значок лупы тот же; открытый поиск — без курсора и без списка",
    closedLens.hidden && closedLens.lens && closedLens.nav && !closedLens.wheel && reopened.placeholder === "Куда" && !reopened.focus && !reopened.list, JSON.stringify({ closedLens, reopened }));
  // «Поиск места» в барабане — обычный поиск, навигация при этом включена
  const plain = await run(`(async () => { const w = () => new Promise((r) => setTimeout(r, 400));
    for (let k = 0; k < 3 && document.querySelector(".wheel-content").classList.contains("closed"); k++) { document.querySelector(".content-toggle").click(); await w(); }
    document.querySelector('.wheel-content .layers-circle[data-key="search"]').click();
    for (let k = 0; k < 15 && document.querySelector(".search-box input").placeholder !== "Поиск"; k++) await w();
    const lupa = () => document.querySelector('.wheel-content .layers-circle[data-key="search"]');
    const r = { placeholder: document.querySelector(".search-box input").placeholder, nav: atlas.geo.state().on, lit: lupa().classList.contains("on"), x: !lupa().nextSibling.hidden };
    document.querySelector('.wheel-content .layers-circle[data-key="content/navigation"]').click();
    for (let k = 0; k < 15 && document.querySelector(".search-box input").placeholder !== "Куда"; k++) await w();
    r.mode = document.querySelector(".search-toggle").className;
    r.back = document.querySelector(".search-box input").placeholder; r.litAfter = lupa().classList.contains("on"); return r; })()`);
  check("барабан: «Поиск места» — обычный поиск (навигация работает), кнопка светится, с крестиком; «Навигация» — снова «Куда», лупа гаснет",
    plain.placeholder === "Поиск" && plain.nav && plain.lit && plain.x && plain.back === "Куда" && !plain.litAfter, JSON.stringify(plain));
  await run(`document.querySelector(".compass-btn").click(); true`); // снова 2D
  await run(`window.confirm = () => true; document.querySelector(".geo-btn").click(); true`); // слежение → выключить
  await send("Emulation.clearGeolocationOverride");
  check("навигация: выключено", !(await run(`atlas.geo.state().on`)));
  await run(`atlas.map.jumpTo({ center: ${JSON.stringify(view0.center)}, zoom: ${view0.zoom}, pitch: 0, bearing: 0 }); true`);
  await shot("00-start");

  const mods = await run(`atlas.modules().map((m) => ({ id: m.id, kind: m.kind, title: m.title, sends: !!m.sends }))`);
  check("модули зарегистрированы", mods.length > 0, `${mods.length}`);
  for (const [i, m] of mods.entries()) {
    const on = await run(`atlas.toggle(${JSON.stringify(m.id)}, true)`);
    await idle();
    await shot(`${String(i + 1).padStart(2, "0")}-${m.id.replace(/\W+/g, "-")}`);
    const off = await run(`atlas.toggle(${JSON.stringify(m.id)}, false)`);
    check(`модуль ${m.id} («${m.title}»)`, on === true && off === false);
  }

  // режим «без сети»: модуль, обращающийся в интернет, выключается и не включается; после — снова можно
  // модуль, который ходит в сеть (sends): модули грузятся вразнобой, первым слоем бывал «Компас» — он без сети
  const netMod = mods.find((m) => m.kind === "layer" && m.sends);
  if (netMod) {
    const id = JSON.stringify(netMod.id);
    const offline = await run(`(async () => { const m = await import("./core/modules.js"); await atlas.toggle(${id}, true);
      await m.setOffline(true, atlas.ctx); const off = atlas.modules().find((x) => x.id === ${id}).active;
      const refused = await atlas.toggle(${id}, true); await m.setOffline(false, atlas.ctx); const back = await atlas.toggle(${id}, true);
      await atlas.toggle(${id}, false); return { off, refused, back }; })()`);
    check("режим «без сети» выключает модуль и не даёт включить", offline.off === false && offline.refused === false && offline.back === true, JSON.stringify(offline));
  }
  // барабаны справа: слои — кнопка «Слои», места (places/…) — кнопка с булавкой над ней, кнопка барабана — свой
  // столбик; разделы (content/…) — открывает лупа справа вверху, кнопка — сразу панель раздела со списком
  const drumOf = (key) => (key === "places" || key.startsWith("places/") ? "places" : "layers");
  const toggleOf = { places: ".places-toggle", layers: ".wheel-toggle" };
  // кнопка барабана плееров (четвёртая кнопка справа): открыть барабан, нажать кнопку
  const playerKey = (key) => `(async () => { const w = (t) => new Promise((r) => setTimeout(r, t));
    if (document.querySelector(".wheel-player").classList.contains("closed")) { document.querySelector(".player-toggle").click(); await w(400); }
    document.querySelector('.wheel-player .layers-circle[data-key="${key}"]').click(); await w(400); return true; })()`;
  const closePlayerDrum = `(async () => { if (!document.querySelector(".wheel-player").classList.contains("closed")) document.querySelector(".player-toggle").click();
    await new Promise((r) => setTimeout(r, 300)); return true; })()`;
  const openLayers = (key) => key.startsWith("content/") ? `(async () => {
    // барабан разделов — его кнопкой
    for (let t = 0; t < 3 && document.querySelector(".wheel-content").classList.contains("closed"); t++) {
      document.querySelector(".content-toggle").click();
      await new Promise((r) => setTimeout(r, 400));
    }
    [...document.querySelectorAll(".wheel-content .layers-circle")].find((b) => b.dataset.key === ${JSON.stringify(key)}).click();
    for (let t = 0; t < 30 && !document.querySelector(".panel-left:not([hidden])"); t++) await new Promise((r) => setTimeout(r, 100));
    await new Promise((r) => setTimeout(r, 150));
    return true; })()` : `(async () => {
    const w = document.querySelector(".wheel-${drumOf(key)}");
    // закрыт — открыть
    for (let t = 0; t < 2 && w.classList.contains("closed"); t++) {
      document.querySelector("${toggleOf[drumOf(key)]}").click();
      await new Promise((r) => setTimeout(r, 400));
    }
    const c = [...w.querySelectorAll(".layers-circle")].find((b) => b.dataset.key === ${JSON.stringify(key)});
    if (!c.classList.contains("open")) c.click();
    for (let t = 0; t < 30 && document.querySelector(".sub-${drumOf(key)}").hidden; t++) await new Promise((r) => setTimeout(r, 100));
    await new Promise((r) => setTimeout(r, 150));
    return true; })()`;
  // спрятать барабан мест или слоёв — щелчком по его кнопке
  const closeLayers = `(async () => { for (let k = 0; k < 4; k++) { const w = [".wheel-places", ".wheel-layers"].find((s) => !document.querySelector(s).classList.contains("closed"));
    if (!w) break; document.querySelector(w === ".wheel-places" ? ".places-toggle" : ".wheel-toggle").click(); await new Promise((r) => setTimeout(r, 50)); } return true; })()`;
  // закрыть поиск и раздел — щелчок по значку раздела справа вверху (барабан разделов спрятан — сначала он)
  // выйти из раздела — крестиком его окна (кнопка справа вверху теперь ничего не сбрасывает), потом закрыть поиск
  const exitMode = `(async () => { document.querySelector(".panel-left:not([hidden]) .panel-head .panel-btn[title=Закрыть]")?.click();
    await new Promise((r) => setTimeout(r, 200));
    if (!document.body.classList.contains("search-hidden")) document.querySelector(".search-toggle").click(); if (!document.querySelector(".wheel-content").classList.contains("closed")) document.querySelector(".content-toggle").click(); return true; })()`;
  // открыть строку поиска (при первом запуске её нет) — лупой справа вверху
  const openSearch = `(async () => { for (let k = 0; k < 3 && document.body.classList.contains("search-hidden"); k++) { document.querySelector(".search-toggle").click(); await new Promise((r) => setTimeout(r, 300)); } return true; })()`;
  // кнопка в столбике слоёв или строка списка в панели раздела — по названию
  const itemFor = (title) => `[...document.querySelectorAll(".layers-sub:not([hidden]) .layers-item, .panel:not([hidden]) .home-row")].find((c) => c.firstChild.textContent === ${JSON.stringify(title)})`;

  // карты: в колесе справа кнопка «Карты» — в её столбике виды карт с миниатюрами; каждая загружается без ошибок
  await run(openLayers("maps"));
  const basemaps = await run(`[...document.querySelectorAll(".layers-sub:not([hidden]) .layers-item, .panel:not([hidden]) .home-row")].filter((b) => b.querySelector(".thumb")).map((b) => b.title)`);
  check("виды карт в «Картах»", basemaps.length >= 5, `${basemaps.length} карт`);
  for (let i = 0; i < basemaps.length; i++) {
    await run(`${openLayers("maps")}.then(() => { [...document.querySelectorAll(".layers-sub:not([hidden]) .layers-item, .panel:not([hidden]) .home-row")].filter((b) => b.querySelector(".thumb"))[${i}].click(); return true; })`);
    await sleep(500);
    await idle();
    if (i === 0) await shot("50-satellite");
    const ok = await run(`atlas.map.isStyleLoaded() && atlas.map.getStyle().layers.length > 0`);
    check(`карта «${basemaps[i]}»`, ok);
  }
  const mapsCircle = await run(`document.querySelector('.layers-circle[data-key="maps"]').ariaLabel`);
  check("на кнопке «Карты» — текущая карта", /Тёмная/.test(mapsCircle), mapsCircle);
  await run(`${openLayers("maps")}.then(() => { [...document.querySelectorAll(".layers-sub:not([hidden]) .layers-item, .panel:not([hidden]) .home-row")].filter((b) => b.querySelector(".thumb"))[1].click(); return true; })`);
  await idle();
  await run(closeLayers);

  // язык подписей — в Настройках (Грегори 2026-11-21: «кнопку языков прячем»): English → у подписей name:en; потом обратно
  // русский. Там же «Подписи кнопок» и «Номера кнопок»: выключены подписи — у кнопки барабана остаётся номер,
  // выключено и то, и другое — ничего
  const lang = await run(`(async () => { const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    (await import("./core/events.js")).emit("settings-open"); await wait(300);
    const sp = document.querySelector('[data-panel="settings"]'), sel = sp.querySelector(".set-lang");
    const pick = (code) => { sel.value = code; sel.dispatchEvent(new Event("change")); };
    pick("en"); await wait(300);
    const en = atlas.map.getStyle().layers.some((l) => JSON.stringify(l.layout?.["text-field"] || "").includes("name:en"));
    pick("ru");
    const box = (k) => sp.querySelector('.set-switch input[data-key="' + k + '"]');
    const flip = async (k) => { box(k).click(); await wait(100); };
    const lab = () => { const l = document.querySelector(".wheel-label"); return { size: getComputedStyle(l).fontSize, shown: getComputedStyle(l).display !== "none", num: getComputedStyle(l, "::after").content }; };
    // номера по умолчанию выключены (для наладки, Грегори 2026-11-21); галочки — справа от текста
    const r = { en, label: sel.selectedOptions[0].textContent, boxes: !!box("ui.labels")?.checked && !box("ui.numbers")?.checked && document.body.classList.contains("numbers-off"),
      right: box("ui.labels").getBoundingClientRect().left > box("ui.labels").parentElement.getBoundingClientRect().left + 100 };
    await flip("ui.numbers"); r.on = lab();
    await flip("ui.labels"); r.noLabels = { body: document.body.classList.contains("labels-off"), ...lab() };
    await flip("ui.numbers"); r.none = lab();
    await flip("ui.labels"); r.noNumbers = lab();
    r.back = !document.body.classList.contains("labels-off") && document.body.classList.contains("numbers-off");
    sp.querySelector(".panel-btn[title=Закрыть]").click();
    return r; })()`);
  check("язык подписей переключается — в Настройках", lang.en && lang.label === "Русский", JSON.stringify(lang));
  check("настройки: «Подписи кнопок» и «Номера кнопок» (по умолчанию выкл., галочки справа) — выключены подписи остаётся номер, выключено всё — ничего",
    lang.boxes && lang.right && lang.on.shown && lang.on.size !== "0px" && /^"\d/.test(lang.on.num) && lang.noLabels.body && lang.noLabels.shown && lang.noLabels.size === "0px" && /^"\d/.test(lang.noLabels.num)
    && !lang.none.shown && lang.noNumbers.shown && lang.noNumbers.num === "none" && lang.back, JSON.stringify(lang));
  // голос: в настройках — голос браузера и четыре своих (Piper), выбор кружком справа, «Послушать» рядом; свой голос
  // не загрузился — читает голос браузера, строка состояния говорит почему; фраза на языке страны — голос браузера,
  // голос языка качается в фоне (здесь Hugging Face «без сети» — «не скачался»); у хорватского голоса Piper нет
  // (сам Piper проверен вручную на настоящих голосах — 93 МБ в каждой проверке качать незачем)
  const voice = await run(`(async () => { const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    (await import("./core/events.js")).emit("settings-open"); await wait(400);
    const sp = document.querySelector('[data-panel="settings"]'), rows = [...sp.querySelectorAll(".voice-row")];
    const r = { titles: rows.map((x) => x.querySelector(".set-item-title").textContent), tries: sp.querySelectorAll(".voice-try").length,
      checked: rows.findIndex((x) => x.querySelector("input").checked),
      right: rows[1] && rows[1].querySelector("input").getBoundingClientRect().left > rows[1].querySelector(".voice-try").getBoundingClientRect().left };
    rows[1].querySelector("input").click();
    const S = await import("./core/speech.js"), set = await import("./core/settings.js");
    r.saved = set.get("voice.piper");
    set.set("voice.piper", "ru_RU-nobody-medium");
    const st = () => document.getElementById("status").textContent;
    const f0 = window.fetch; window.fetch = (u, o) => (/huggingface/.test(String(u)) ? Promise.reject(new Error("нет сети")) : f0(u, o));
    document.getElementById("status").textContent = "";
    await Promise.race([S.speakText("Proovime.", "hr-HR"), wait(8000)]);
    r.foreign = st();
    await Promise.race([S.speakText("Tere hommikust!", "et-EE"), wait(8000)]);
    for (let i = 0; i < 20 && !/скачался/.test(st()); i++) await wait(200);
    r.country = st();
    await Promise.race([S.speakText("Проверка."), wait(20000)]);
    r.fallback = st();
    window.fetch = f0;
    document.getElementById("status").textContent = "";
    rows[0].querySelector("input").click();
    r.back = set.get("voice.piper");
    sp.querySelector(".panel-btn[title=Закрыть]").click();
    return r; })()`);
  check("голос: в настройках голос браузера и четыре своих, кружок справа, «Послушать»; свой не загрузился — читает голос браузера",
    voice.titles.length === 5 && voice.titles[0] === "Голос браузера" && voice.titles[1] === "Ирина — свой голос" && voice.tries === 5 && voice.checked === 0 && voice.right
    && voice.saved === "ru_RU-irina-medium" && voice.foreign === "" && voice.country === "Голос «эстонский» не скачался — читает голос браузера" && voice.fallback === "Свой голос не загрузился — читает голос браузера" && voice.back === null, JSON.stringify(voice));
  // ночной режим (ROADMAP): в Настройках «Авто» (по закату и восходу), «Всегда», «Выключен»; ночью окна тёмные,
  // светлая карта обращена фильтром, тёмная («Тёмная», «Спутник») — как есть; кнопки и подсказка не прыгают
  const night = await run(`(async () => { const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    (await import("./core/events.js")).emit("settings-open"); await wait(400);
    const E = await import("./core/events.js"), B = await import("./core/basemaps.js"), N = await import("./core/night.js"), set = await import("./core/settings.js");
    const sp = document.querySelector('[data-panel="settings"]'), btn = (m) => sp.querySelector('.night-btn[data-mode="' + m + '"]');
    const hint = () => btn("auto").parentElement.nextElementSibling;
    const root = document.documentElement, canvas = document.querySelector(".maplibregl-canvas");
    const pos = () => [...btn("auto").parentElement.children].map((b) => Math.round(b.getBoundingClientRect().left)).join() + "/" + Math.round(hint().getBoundingClientRect().height);
    const state = () => ({ night: root.classList.contains("night"), filter: getComputedStyle(canvas).filter.includes("invert"), bg: getComputedStyle(sp).backgroundColor,
      on: [...sp.querySelectorAll(".night-btn.on")].map((b) => b.dataset.mode).join(), hint: hint().textContent, pos: pos() });
    const r0 = { mode: N.nightMode() }; btn("off").click(); await wait(100);
    const r = { titles: [...btn("auto").parentElement.children].map((b) => b.textContent).join(), was: r0.mode, first: state() };
    btn("on").click(); await wait(100); r.on = state(); r.saved = set.get("ui.night");
    E.emit("basemap", { id: "dark", dark: true }); await wait(50); r.darkMap = state();
    E.emit("basemap", { id: B.currentBasemap().id, dark: !!B.currentBasemap().dark });
    btn("off").click(); await wait(100); r.off = state();
    btn("auto").click(); await wait(100); r.auto = state(); r.autoSaved = set.get("ui.night"); r.expect = N.nightInfo().dark;
    return r; })()`);
  check("ночной режим: «Авто», «Всегда», «Выключен» в Настройках; ночью окна тёмные, светлая карта обращена, тёмная — как есть; ничего не прыгает",
    night.titles === "Авто,Всегда,Выключен" && night.was === "auto" && night.first.on === "off" && !night.first.night && night.first.hint
    && night.on.night && night.on.filter && night.on.bg === "rgb(38, 38, 44)" && night.on.on === "on" && night.saved === "on" && night.on.hint
    && night.darkMap.night && !night.darkMap.filter
    && !night.off.night && !night.off.filter && night.off.bg === "rgb(255, 255, 255)" && night.off.on === "off"
    && night.auto.night === night.expect && night.auto.on === "auto" && night.autoSaved === null
    && new Set([night.first.pos, night.on.pos, night.off.pos, night.auto.pos]).size === 1, JSON.stringify(night));
  await run(`(async () => { (await import("./core/night.js")).setNightMode("on"); return true; })()`);
  await sleep(1500); await shot("night");
  await run(`(async () => { (await import("./core/night.js")).setNightMode("off"); document.querySelector('[data-panel="settings"] .panel-btn[title=Закрыть]').click(); return true; })()`);
  // приложение для Android (Грегори 2026-12-01: кнопка «⬇ APK» — в Atlas): в «Установке» ссылка на последнюю сборку
  // в релизах GitHub; ночью ⓘ и окна на карте — светлый текст на тёмном (было: чёрный на чёрном, белое окно)
  const apk = await run(`(async () => { const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    (await import("./core/events.js")).emit("settings-open"); await wait(400);
    const sp = document.querySelector('[data-panel="settings"]'), a = sp.querySelector(".apk-btn");
    const r = { href: a?.href, shown: !!a && !a.hidden && a.getBoundingClientRect().width > 0, lead: a?.previousElementSibling.textContent };
    const N = await import("./core/night.js"); N.setNightMode("on"); await wait(100);
    const at = document.querySelector(".maplibregl-ctrl-attrib-button"); at.click(); await wait(200);
    const box = document.querySelector(".maplibregl-ctrl-attrib");
    r.attrib = [getComputedStyle(box).backgroundColor, getComputedStyle(box).color, getComputedStyle(box.querySelector("a")).color]; at.click();
    const p = new atlas.ctx.maplibregl.Popup().setLngLat(atlas.map.getCenter()).setHTML("<b>Окно</b>").addTo(atlas.map); await wait(200);
    const c = document.querySelector(".maplibregl-popup-content"), tip = document.querySelector(".maplibregl-popup-tip");
    r.popup = [getComputedStyle(c).backgroundColor, getComputedStyle(c).color]; r.tip = [...new Set(["Top", "Bottom", "Left", "Right"].map((k) => getComputedStyle(tip)["border" + k + "Color"]))]; p.remove();
    N.setNightMode("off"); sp.querySelector(".panel-btn[title=Закрыть]").click(); return r; })()`);
  check("Android: в «Установке» — «⬇ APK» на последнюю сборку; ночью ⓘ и окна на карте — светлый текст на тёмном",
    apk.href === "https://github.com/Gregory-GitTools/atlas/releases/latest/download/Atlas.apk" && apk.shown && /^Приложение для Android/.test(apk.lead)
    && apk.attrib[0] === "rgb(38, 38, 44)" && apk.attrib[1] === "rgb(232, 232, 236)" && apk.attrib[2] === "rgb(232, 232, 236)"
    && apk.popup[0] === "rgb(38, 38, 44)" && apk.popup[1] === "rgb(232, 232, 236)" && apk.tip.includes("rgb(38, 38, 44)") && !apk.tip.includes("rgb(255, 255, 255)"), JSON.stringify(apk));
  // большой компас (ROADMAP «Навигация дальше»): кнопка «Компас» в барабане «Слои» — роза на середине карты, поворачивается
  // и ложится вместе с картой (на телефоне и магнитоле — пока датчик наклона молчит), мимо щелчков; выключили — нет
  const rose = await run(`(async () => { const wait = (ms) => new Promise((r) => setTimeout(r, ms)), m = atlas.map, v = { zoom: m.getZoom(), bearing: m.getBearing(), pitch: m.getPitch() };
    await atlas.toggle("layers/compass", true); m.jumpTo({ zoom: 14 }); await wait(50); m.jumpTo({ bearing: 30, pitch: 40 }); await wait(100);
    const box = document.querySelector(".big-compass"), svg = box?.querySelector("svg"), r = svg?.getBoundingClientRect(), c = m.getContainer().getBoundingClientRect();
    const out = { shown: !!r?.width, centered: !!r && Math.abs((r.left + r.right) / 2 - (c.left + c.right) / 2) < 30, through: box && getComputedStyle(box).pointerEvents === "none",
      rays: svg?.querySelectorAll("line").length, ring: !!svg?.querySelector("circle, path"), turn: svg?.style.transform, letters: [...box.querySelectorAll(".rose-letter")].map((t) => t.dataset.t).join("") };
    // буквы снаружи круга, едут с ним (С при повороте карты на 30° — вверху слева) и стоят прямо к экрану при любом наклоне
    const upright = () => [...box.querySelectorAll(".rose-letter")].every((el) => { const t = new DOMMatrix(getComputedStyle(el).transform);
      return [t.m11 - 1, t.m22 - 1, t.m33 - 1, t.m12, t.m13, t.m21, t.m23, t.m31, t.m32].every((v) => Math.abs(v) < 1e-3); });
    out.upright = upright();
    m.jumpTo({ pitch: 0 }); await wait(100); out.flatUpright = upright();
    const s = svg.getBoundingClientRect(), cx = (s.left + s.right) / 2, cy = (s.top + s.bottom) / 2;
    const at = [...box.querySelectorAll(".rose-letter")].map((el) => { const q = el.getBoundingClientRect(); return [(q.left + q.right) / 2 - cx, (q.top + q.bottom) / 2 - cy]; });
    const w = svg.clientWidth; // рамка повёрнутой розы шире её самой
    out.outside = at.every(([x, y]) => Math.hypot(x, y) > w * 0.5);
    // буквы не наезжают на лучи и при наклоне
    m.jumpTo({ pitch: 60 }); await wait(100);
    const ticks = [...svg.querySelectorAll("line")].map((l) => l.getBoundingClientRect());
    out.clear = [...box.querySelectorAll(".rose-letter")].every((el) => { const q = el.getBoundingClientRect();
      return ticks.every((t) => t.right < q.left || t.left > q.right || t.bottom < q.top || t.top > q.bottom); });
    out.northAt = at[0][0] < -w * 0.2 && at[0][1] < -w * 0.3;
    await atlas.toggle("layers/compass", false); out.gone = !document.querySelector(".big-compass"); m.jumpTo(v); return out; })()`);
  check("большой компас: «Компас» в «Слоях» — лучи-деления без круга и буквы С СВ В ЮВ Ю ЮЗ З СЗ по кругу на середине карты, круг крутится и ложится с картой, щелчки проходят на карту; буквы стоят прямо к экрану",
    rose.shown && rose.rays === 48 && !rose.ring && rose.centered && rose.through && rose.turn === "rotateX(40deg) rotate(-30deg)" && rose.letters === "ССВВЮВЮЮЗЗСЗ" && rose.upright && rose.flatUpright && rose.outside && rose.clear && rose.northAt && rose.gone, JSON.stringify(rose));
  await run(`(async () => { const m = atlas.map; await atlas.toggle("layers/compass", true); m.jumpTo({ zoom: 14, bearing: 30, pitch: 50 }); await new Promise((r) => setTimeout(r, 400)); return true; })()`);
  await shot("93-big-compass");
  await run(`atlas.toggle("layers/compass", false).then(() => { atlas.map.jumpTo({ bearing: 0, pitch: 0 }); return true; })`);
  // Грегори 2026-12-02: «Компас» — своей кнопкой прямо в барабане «Слои» (не в «Ещё»), значок во всю кнопку; режим «С»
  // кнопки компаса включает его, уход из «С» — выключает; на телефоне роза кренится за наклоном (гироскоп), на компьютере — нет
  const gyro = await run(`(async () => { const wait = (ms) => new Promise((r) => setTimeout(r, ms)), m = atlas.map, v = { zoom: m.getZoom(), bearing: m.getBearing(), pitch: m.getPitch() };
    const keys = () => [...document.querySelectorAll(".wheel .layers-circle")].map((b) => b.dataset.key);
    const r = { solo: keys().includes("layers/compass"), icon: document.querySelector('.layers-circle[data-key="layers/compass"] svg')?.getAttribute("width") };
    const btn = document.querySelector(".compass-btn"), mode = () => document.querySelector(".compass-mode").textContent, on = () => !!document.querySelector(".big-compass");
    for (let k = 0; k < 3 && mode() !== "С"; k++) { btn.click(); await wait(1300); }
    r.north = on();
    for (let k = 0; k < 3 && mode() === "С"; k++) { btn.click(); await wait(1300); }
    r.left = on();
    for (let k = 0; k < 3 && mode() !== "2D"; k++) { btn.click(); await wait(1300); }
    await atlas.toggle("layers/compass", true); m.jumpTo({ zoom: 14 }); await wait(50); m.jumpTo({ pitch: 40, bearing: 0 }); await wait(100);
    const tiltBy = async (beta, gamma) => { dispatchEvent(new DeviceOrientationEvent("deviceorientation", { alpha: 0, beta, gamma })); await wait(60); };
    // телефон вертикально — роза лежит под 75° (видна под 15° к взгляду); почти плашмя (10°) — плоская; лёжа (γ) — так же;
    // наклон карты на телефоне розу не трогает
    for (let k = 0; k < 10; k++) await tiltBy(90, 0);
    await wait(800); r.tilted = document.querySelector(".big-compass svg").style.transform;
    for (let k = 0; k < 10; k++) await tiltBy(10, 0);
    await wait(800); r.flat = document.querySelector(".big-compass svg").style.transform;
    for (let k = 0; k < 10; k++) await tiltBy(0, 52.5);
    await wait(800); r.side = document.querySelector(".big-compass svg").style.transform;
    r.state = window.atlasCompass?.(); r.angle = screen.orientation?.angle; r.hover = matchMedia("(hover: none)").matches; r.mtp = navigator.maxTouchPoints;
    await atlas.toggle("layers/compass", false); m.jumpTo(v); return r; })()`);
  const leanX = (s) => Number(/rotateX\((-?[\d.]+)deg\)/.exec(s || "")?.[1]);
  check("большой компас: своя кнопка в барабане «Слои», значок во всю кнопку; «С» включает, уход из «С» — выключает; гироскоп — только на телефоне",
    gyro.solo && gyro.icon === "28" && gyro.north && !gyro.left && !/rotateY/.test(gyro.tilted || "")
    && (PHONE || CAR ? Math.abs(leanX(gyro.tilted) - 75) < 0.5 && leanX(gyro.flat) === 0 && Math.abs(leanX(gyro.side) - 37.5) < 0.5
      : leanX(gyro.tilted) === 40 && leanX(gyro.flat) === 40), JSON.stringify(gyro));
  // приложение Android: в окне (WebView) нет speechSynthesis — читает голос телефона (AtlasSpeech), а всё звучащее
  // сообщает оболочке (AtlasMedia — строка в шторке, звук в фоне). Здесь — подставные мосты в отдельном окне
  const app = await run(`(async () => { const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const f = Object.assign(document.createElement("iframe"), { src: "about:blank" }); document.body.append(f); const w = f.contentWindow;
    delete w.Window.prototype.speechSynthesis; delete w.speechSynthesis;
    const r = { said: [], states: [], noSynth: !("speechSynthesis" in w) };
    w.AtlasSpeech = { has: (l) => l === "zu-ZA" ? "no" : "yes", stop() {}, speak: (id, text, lang) => { r.said.push([text, lang]); setTimeout(() => w.atlasSpeechDone(id, true), 50); } };
    w.AtlasMedia = { state: (from, on, title) => r.states.push([on, title]) };
    const base = new URL("core/", location.href).href, imp = (m) => w.eval('import("' + base + m + '")');
    const S = await imp("speech.js"); await imp("app-media.js");
    r.can = S.canSpeak();
    r.done = await Promise.race([S.speakText("Проба.", "it-IT").then(() => true), wait(3000).then(() => false)]);
    const rate = 8000, n = rate * 2, b = new DataView(new ArrayBuffer(44 + n * 2)), s = (o, t) => [...t].forEach((c, i) => b.setUint8(o + i, c.charCodeAt(0)));
    s(0, "RIFF"); b.setUint32(4, 36 + n * 2, true); s(8, "WAVE"); s(12, "fmt "); b.setUint32(16, 16, true); b.setUint16(20, 1, true); b.setUint16(22, 1, true);
    b.setUint32(24, rate, true); b.setUint32(28, rate * 2, true); b.setUint16(32, 2, true); b.setUint16(34, 16, true); s(36, "data"); b.setUint32(40, n * 2, true);
    const a = new w.Audio(URL.createObjectURL(new Blob([b.buffer], { type: "audio/wav" }))); a.volume = 0.01; a.title = "Певец — Песня";
    await a.play().catch((e) => { r.playErr = String(e); }); await wait(300);
    r.pause = typeof w.atlasMediaPause; w.atlasMediaPause(); await wait(300);
    f.remove();
    return r; })()`);
  check("приложение: голос телефона (AtlasSpeech) вместо голоса браузера; звучащее — в шторку (AtlasMedia), «Пауза» оттуда ставит на паузу",
    app.noSynth && app.can && app.done && app.said.length === 1 && app.said[0][0] === "Проба." && app.said[0][1] === "it-IT"
    && JSON.stringify(app.states) === JSON.stringify([[true, "Певец — Песня"], [false, ""]]), JSON.stringify(app));
  // ревизия 2026-11-05/06: шестерёнка — в барабане разделов; 2026-11-21: кнопки языка под логотипом нет; ⓘ при запуске свёрнута; пустая строка состояния не видна
  const misc = await run(`({ lang: !document.querySelector(".lang-btn, .dock") && !!document.querySelector('.wheel-content .layers-circle[data-key="settings"]'), inSearch: !!document.querySelector(".search-box .lang-btn"),
    attrib: document.querySelector(".maplibregl-ctrl-attrib")?.classList.contains("maplibregl-compact-show"),
    version: (() => { const b = document.querySelector(".maplibregl-ctrl-attrib-button"); b.click(); const a = document.querySelector(".maplibregl-ctrl-attrib");
      const r = { open: a.classList.contains("maplibregl-compact-show"), w: Math.round(a.getBoundingClientRect().width), line: a.querySelector(".attrib-version")?.textContent || "" }; b.click(); return r; })(),
    status: (() => { const s = document.getElementById("status"); return s.textContent ? "text" : getComputedStyle(s).display; })() })`);
  check("шестерёнка — в барабане, кнопки языка под логотипом нет; ⓘ свёрнута; пустая строка состояния спрятана", misc.lang && !misc.inSearch && !misc.attrib && misc.version.open && misc.version.w >= 260 && /^Atlas \d+\.\d+ · .*, \d\d:\d\d$/.test(misc.version.line) && (misc.status === "none" || misc.status === "text"), JSON.stringify(misc));
  // локальный сервер (server.py, core/local.js): чужим — нет (без X-Atlas, POST с чужим Origin); список папки и
  // файл — по полному пути; «открыть», «показать» и ярлык — ответ «да» (всухую); страница знает, что сервер есть, —
  // в настройках ярлык, у альбомов и треков — «Открыть в Проводнике»
  if (PY) {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "atlas-local-"));
    fs.mkdirSync(path.join(tmp, "Поездка")); fs.writeFileSync(path.join(tmp, "Поездка", "трек.gpx"), "<gpx/>");
    const q = (p) => `path=${encodeURIComponent(p)}`, H = { "X-Atlas": "1" };
    const post = (what, body, origin = PY.origin) => fetch(`${PY.origin}/__${what}`, { method: "POST", headers: { ...H, "Content-Type": "application/json", Origin: origin }, body: JSON.stringify(body) }).then((r) => r.status);
    const srv = {
      noHead: await fetch(`${PY.origin}/__list?${q(tmp)}`).then((r) => r.status),
      foreign: await post("open", { path: tmp }, "https://evil.example"),
      list: await fetch(`${PY.origin}/__list?${q(tmp)}`, { headers: H }).then((r) => r.json()),
      file: await fetch(`${PY.origin}/__file?${q(path.join(tmp, "Поездка", "трек.gpx"))}`, { headers: H }).then((r) => r.text()),
      rel: await fetch(`${PY.origin}/__list?${q("..\\Windows")}`, { headers: H }).then((r) => r.status),
      open: await post("open", { path: tmp }), show: await post("show", { path: path.join(tmp, "Поездка", "трек.gpx") }),
      missing: await post("open", { path: path.join(tmp, "нет") }), shortcut: await post("shortcut", {}),
      page: await fetch(`${PY.origin}/index.html`).then((r) => r.ok),
    };
    fs.rmSync(tmp, { recursive: true, force: true });
    check("локальный сервер: чужим — 403, папка и файл по полному пути, открыть/показать/ярлык — да, нет места — 404",
      srv.noHead === 403 && srv.foreign === 403 && srv.list.length === 1 && srv.list[0].name === "Поездка" && srv.list[0].dir && srv.file === "<gpx/>"
      && srv.rel === 404 && srv.open === 200 && srv.show === 200 && srv.missing === 404 && srv.shortcut === 200 && srv.page, JSON.stringify(srv));
    const pg = await run(`(async () => { const l = await import("./core/local.js"); const on = await l.local(); await new Promise((r) => setTimeout(r, 50));
      const box = (await import("./core/install.js")).installSection(); const sc = [...box.querySelectorAll(".install-row button")].find((b) => b.textContent === "Ярлык");
      sc?.click(); await new Promise((r) => setTimeout(r, 1500));
      return { on, has: l.hasLocal(), button: !!sc, done: sc?.textContent, list: (await l.listDisk("C:\\\\"))?.length, dry: await l.openOnDisk("Z:\\\\нет-такой-папки").then(() => "ok", (e) => e.message) }; })()`);
    check("страница видит локальный сервер: ярлык в настройках, список папки, ошибка — словами",
      pg.on && pg.has && pg.button && pg.done === "Ярлык готов" && pg.list > 0 && pg.dry === "нет такого места на диске", JSON.stringify(pg));
  }
  // источники и лицензии (core/credits.js): службы ядра — всегда, слой — пока включён, одинаковое — один раз;
  // у каждого модуля, что ходит в QLever, Open-Meteo или Nominatim, есть своя строка
  if (want("core/credits")) {
    const cr = await run(`(async () => { const c = await import("./core/credits.js"), lines = () => c.creditLines().map((l) => l.replace(/<[^>]+>/g, ""));
      // слои, что включили другие слои при обходе модулей («Спуски» — «Транспорт»), — выключить: начало с чистого листа
      for (const m of atlas.modules()) if (m.active && m.kind === "layer") await atlas.toggle(m.id, false);
      const base = lines(); atlas.toggle("places/sport", true); await new Promise((r) => setTimeout(r, 500)); const lit = lines();
      atlas.toggle("places/sport", false); await new Promise((r) => setTimeout(r, 500));
      const b = document.querySelector(".maplibregl-ctrl-attrib-button"); b.click(); const shown = getComputedStyle(document.querySelector(".attrib-credits")).display !== "none"; b.click();
      return { base, lit, off: lines(), shown, missing: atlas.modules().filter((m) => /QLever|Open-Meteo|Nominatim/.test(m.sends || "") && !m.credits?.length).map((m) => m.id) }; })()`);
    check("ⓘ: источники модулей — службы всегда, слой пока включён, без повторов; у каждого модуля своя строка",
      cr.base.some((l) => l.includes("Nominatim")) && cr.base.some((l) => l.includes("Open-Meteo")) && !cr.base.some((l) => l.includes("QLever"))
      && cr.lit.filter((l) => l.includes("QLever")).length === 1 && !cr.off.some((l) => l.includes("QLever")) && cr.shown && !cr.missing.length, JSON.stringify(cr));
  }
  // окно настроек: только «закрыть», без «свернуть»; Esc закрывает его, как «Назад» на телефоне
  await run(settingsToggle);
  await sleep(300);
  const setHead = await run(`[...document.querySelectorAll('[data-panel="settings"] .panel-head .panel-btn')].map((b) => b.title)`);
  await run(`document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true })); true`);
  await sleep(400);
  const escShut = await run(`document.querySelector('[data-panel="settings"]').hidden`);
  check("окно настроек — «Свернуть» и «Закрыть», как у всех окон; Esc закрывает его", JSON.stringify(setHead) === '["Свернуть","Закрыть"]' && escShut, JSON.stringify({ setHead, escShut }));

  // поиск: запрос → список → выбор → маркер и запись в историю
  await run(openSearch);
  const search = await run(`(async () => { const i = document.querySelector(".search-box input"); i.value = "Tallinn";
    i.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" }));
    for (let t = 0; t < 40 && !document.querySelector(".search-results .search-item"); t++) await new Promise((r) => setTimeout(r, 250));
    const n = document.querySelectorAll(".search-results .search-item").length;
    document.querySelector(".search-results .search-item")?.click();
    await new Promise((r) => setTimeout(r, 300));
    return { n, marker: !!document.querySelector(".maplibregl-marker"), history: JSON.parse(localStorage.getItem("atlas.search.history") || "[]").length }; })()`);
  check("поиск мест", search.n > 0 && search.marker && search.history === 1, JSON.stringify(search));
  // найденное остаётся на карте и в другом режиме строки; вернулись к лупе — название снова в строке;
  // крестик — тихо: отметка с карты, без списка истории (Грегори 2026-11-15)
  const keepMark = await run(`(async () => { const s = await import(new URL("core/search.js", location.href)), ev = await import(new URL("core/events.js", location.href));
    const i = document.querySelector(".search-box input"), wait = (t) => new Promise((r) => setTimeout(r, t)), title = i.value;
    s.setSearchMode({ title: "Проба", icon: "", placeholder: "Проба", filter() {} }); await wait(200);
    const inMode = { text: i.value, marker: !!document.querySelector(".maplibregl-marker") };
    ev.emit("search-plain"); await wait(200);
    const back = { text: i.value, clear: !document.querySelector(".search-clear").hidden };
    document.querySelector(".search-clear").click(); await wait(300);
    return { title, inMode, back, gone: !document.querySelector(".maplibregl-marker"), list: !document.querySelector(".search-results").hidden, text: i.value }; })()`);
  check("поиск: отметка остаётся при смене режима, у лупы её название снова в строке; крестик тихо убирает её без истории",
    keepMark.title && !keepMark.inMode.text && keepMark.inMode.marker && keepMark.back.text === keepMark.title && keepMark.back.clear && keepMark.gone && !keepMark.list && !keepMark.text,
    JSON.stringify(keepMark));
  // найденное снимается и крестиком «Поиска» в барабане, и при выключении навигации (Грегори 2026-12-02)
  const dropMark = await run(`(async () => { const ev = await import(new URL("core/events.js", location.href)), wait = (t) => new Promise((r) => setTimeout(r, t));
    const i = document.querySelector(".search-box input"), pin = () => !!document.querySelector(".maplibregl-marker[style*='z-index'], .maplibregl-marker");
    const find = async () => { i.value = "Tallinn"; i.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" }));
      for (let t = 0; t < 40 && !document.querySelector(".search-results .search-item"); t++) await wait(250);
      document.querySelector(".search-results .search-item")?.click(); await wait(300); return pin(); };
    const r = { a: await find() };
    document.querySelector('.wheel-content .layers-circle[data-key="search"]')?.parentElement.querySelector(".layers-clear")?.click(); await wait(300);
    r.cross = pin(); r.text = i.value;
    document.querySelector(".search-toggle").click(); await wait(500);
    r.b = await find();
    ev.emit("nav", { on: false }); await wait(200);
    r.nav = pin(); await wait(1500); return r; })()`); // пауза — Nominatim просит не чаще раза в секунду
  check("поиск: найденное снимается крестиком «Поиска» в барабане и при выключении навигации",
    dropMark.a && !dropMark.cross && !dropMark.text && dropMark.b && !dropMark.nav, JSON.stringify(dropMark));
  // лупа в строке — всегда поиск мест (Грегори 2026-11-22): в режиме «Трек» найденное лупой — в обе истории и
  // целью (карточка со способами); цель уже есть — окно места (Добавить или Сюда), цель та же, режим тот же
  const lensNav = await run(`(async () => { const s = await import(new URL("core/search.js", location.href)), ev = await import(new URL("core/events.js", location.href));
    const wait = (t) => new Promise((r) => setTimeout(r, t)), i = document.querySelector(".search-box input");
    const nav = atlas.modules().find((m) => m.id === "content/navigation"), got = (k) => JSON.parse(localStorage.getItem(k) || "[]");
    const keep = ["atlas.search.history", "atlas.route.history"].map((k) => [k, localStorage.getItem(k)]);
    ev.emit("route-target", null); await wait(200);
    document.querySelector('.wheel-content .layers-circle[data-key="content/navigation"]').click(); await wait(500);
    const find = async (q) => {
      i.value = q; i.dispatchEvent(new Event("input"));
      document.querySelector(".search-go").click();
      for (let t = 0; t < 40 && !document.querySelector(".search-results:not([hidden]) .search-scroll > .search-item:not(.search-everywhere)"); t++) await wait(250);
      const n = document.querySelectorAll(".search-results .search-scroll > .search-item:not(.search-everywhere)").length;
      document.querySelector(".search-results .search-scroll > .search-item:not(.search-everywhere)")?.click(); await wait(600);
      return n;
    };
    const ph = i.placeholder, n1 = await find("Tallinn");
    const t1 = atlas.route.state().target?.title;
    const one = { ph, n1, t1, open: nav.stats().open, card: !!document.querySelector(".nav-card"),
      route: got("atlas.route.history").some((e) => e.title === t1), search: got("atlas.search.history").some((e) => e.display_name.startsWith(t1 + ",")) };
    const n2 = await find("Tartu");
    for (let t = 0; t < 20 && !document.querySelector(".maplibregl-popup .go-here"); t++) await wait(250);
    const two = { n2, target: atlas.route.state().target?.title, popup: !!document.querySelector(".maplibregl-popup .go-here"), open: nav.stats().open };
    document.querySelector(".maplibregl-popup-close-button")?.click();
    ev.emit("route-target", null); s.setSearchMode(null); await wait(300);
    for (const [k, v] of keep) v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v);
    return { one, two }; })()`);
  // «Поиск» и «Трек» в барабане — сразу их история, как окна других разделов (Грегори 2026-11-22)
  const drumHist = await run(`(async () => { const w = (t) => new Promise((r) => setTimeout(r, t)), out = {};
    for (const k of ["search", "content/navigation"]) {
      document.querySelector('.wheel-content .layers-circle[data-key="' + k + '"]').click(); await w(800);
      out[k] = { list: !document.querySelector(".search-results").hidden, head: document.querySelector(".search-results .history-head, .search-results .search-history-head")?.textContent || document.querySelector(".search-results")?.textContent.slice(0, 30) };
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true })); await w(300);
    }
    (await import(new URL("core/search.js", location.href))).setSearchMode(null); return out; })()`);
  check("барабан: «Поиск» и «Трек» сразу открывают свою историю", drumHist.search.list && drumHist["content/navigation"].list, JSON.stringify(drumHist));
  check("поиск: лупа в строке в режиме «Трек» — поиск мест; выбранное — в обе истории и целью, при цели — окно места, цель та же",
    lensNav.one.ph === "Куда" && lensNav.one.n1 > 0 && lensNav.one.t1 && lensNav.one.open && lensNav.one.card && lensNav.one.route && lensNav.one.search &&
    lensNav.two.n2 > 0 && lensNav.two.target === lensNav.one.t1 && lensNav.two.popup && lensNav.two.open, JSON.stringify(lensNav));
  // окно поиска — общепринятое (Грегори 2026-11-05): щелчок по строке — подсказки (история), набор — из уже
  // найденного, второй щелчок — закрыть
  const tapInput = async () => {
    const xy = await run(`(() => { const r = document.querySelector(".search-box input").getBoundingClientRect(); return [r.x + 30, r.y + r.height / 2]; })()`);
    for (const type of ["mousePressed", "mouseReleased"]) await send("Input.dispatchMouseEvent", { type, x: xy[0], y: xy[1], button: "left", clickCount: 1 });
    await sleep(200);
  };
  await run(`(() => { const i = document.querySelector(".search-box input"); i.value = ""; i.dispatchEvent(new Event("input")); (document.querySelector(".search-results").hidden || document.querySelector(".search-box input").dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }))); return true; })()`);
  await tapInput();
  const sug = await run(`({ open: !document.querySelector(".search-results").hidden, rows: document.querySelectorAll(".search-results .search-history-row").length })`);
  await run(`(() => { const i = document.querySelector(".search-box input"); i.value = "zzzq"; i.dispatchEvent(new Event("input")); return true; })()`);
  // нет подходящих — только строка «Искать «…» везде»
  const none = await run(`!document.querySelector(".search-results .search-history-row") && !!document.querySelector(".search-results .search-everywhere")`);
  await run(`(() => { const i = document.querySelector(".search-box input"); i.value = "Талл"; i.dispatchEvent(new Event("input")); return true; })()`);
  const typedS = await run(`document.querySelectorAll(".search-results .search-history-row").length`);
  await tapInput();
  const shutS = await run(`document.querySelector(".search-results").hidden`);
  // длинная история: прокручивается только середина списка, ползунок виден внизу, окно поиска на месте
  const longList = await run(`(async () => { const key = "atlas.search.history", keep = localStorage.getItem(key);
    localStorage.setItem(key, JSON.stringify(Array.from({ length: 20 }, (_, i) => ({ display_name: "Место " + i + ", Таллин", lat: "59.4", lon: "24.7", boundingbox: ["59.4", "59.5", "24.7", "24.8"] }))));
    const i = document.querySelector(".search-box input"); i.value = ""; i.dispatchEvent(new Event("input")); if (document.querySelector(".search-results").hidden) i.click(); await new Promise((r) => setTimeout(r, 200));
    const sc = document.querySelector(".search-scroll"), bar0 = document.querySelector(".search").getBoundingClientRect().top;
    sc.scrollTop = 99999; await new Promise((r) => setTimeout(r, 200));
    const g = document.querySelector(".search-grip").getBoundingClientRect(), L = document.querySelector(".search-results").getBoundingClientRect();
    const r = { scrolled: sc.scrollTop > 0, grip: g.bottom <= innerHeight && g.top > 0, inside: L.bottom <= innerHeight, page: document.scrollingElement.scrollTop, bar: document.querySelector(".search").getBoundingClientRect().top === bar0 };
    i.click(); localStorage.setItem(key, keep); return r; })()`);
  check("поиск: длинный список прокручивается внутри, ползунок внизу на виду, окно поиска не уезжает", longList.scrolled && longList.grip && longList.inside && longList.page === 0 && longList.bar, JSON.stringify(longList));
  check("поиск: щелчок по строке — история, набор — подходящие из найденного, второй щелчок — закрыть", sug.open && sug.rows === 1 && none && typedS === 1 && shutS, JSON.stringify({ sug, none, typedS, shutS }));
  // окно истории (Грегори 2026-11-21: поиск и «Куда» — одного вида): шапка с кнопками; ручку подержали — значок и
  // группа; группа — одной строкой и в стране своей первой записи; экспорт KML; свернуть и закрыть
  const histKeep = await run(`localStorage.getItem("atlas.search.history")`);
  await run(`localStorage.setItem("atlas.search.history", JSON.stringify([{ display_name: "Nafplio, Argolis, Greece", lat: "37.567", lon: "22.80" },
    { display_name: "Athens International Airport, Spata, Greece", lat: "37.936", lon: "23.947" }, { display_name: "Tallinn, Harju, Estonia", lat: "59.437", lon: "24.745" }])); true`);
  await tapInput();
  const hHead = await run(`({ title: document.querySelector(".search-results .history-title")?.textContent, btns: [...document.querySelectorAll(".search-results .history-head button")].map((b) => b.title) })`);
  const holdHandle = async (i) => {
    const xy = await run(`(() => { const r = document.querySelectorAll(".search-results .search-drag")[${i}].getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`);
    await send("Input.dispatchMouseEvent", { type: "mousePressed", x: xy[0], y: xy[1], button: "left", clickCount: 1 });
    await sleep(800);
    await send("Input.dispatchMouseEvent", { type: "mouseReleased", x: xy[0], y: xy[1], button: "left", clickCount: 1 });
    await sleep(200);
  };
  const hTitles = `[...document.querySelectorAll(".search-results .search-history-row .search-item-title")].map((t) => t.textContent)`;
  const hAct = (re) => run(`([...document.querySelectorAll(".search-results .icon-group-btn")].find((b) => ${re}.test(b.textContent)).click(), true)`);
  await holdHandle(0);
  const hPick = await run(`({ icons: document.querySelectorAll(".search-results .icon-pick").length, names: [...document.querySelectorAll(".search-results .icon-pick")].slice(1, 5).map((b) => b.textContent),
    acts: [...document.querySelectorAll(".search-results .icon-group-btn")].map((b) => b.textContent) })`);
  await run(`[...document.querySelectorAll(".search-results .icon-pick")].find((b) => b.textContent === "Гостиница").click(); true`);
  await sleep(200);
  const hIcon = await run(`({ icon: JSON.parse(localStorage.getItem("atlas.search.history"))[0].icon, shown: !!document.querySelector(".search-results .search-history-row .history-icon svg") })`);
  await holdHandle(0);
  await hAct(/^В новую группу/);
  await sleep(200);
  await holdHandle(1);
  await hAct(/^В группу «Группа 1»/);
  await sleep(200);
  const hGroup = await run(hTitles);
  await run(`document.querySelector(".search-results .history-sort").click(); true`);
  await sleep(200);
  const hOld = { rows: await run(hTitles), title: await run(`document.querySelector(".search-results .history-sort")?.title`) };
  await run(`document.querySelector(".search-results .history-sort").click(); true`);
  await sleep(200);
  await run(`document.querySelector(".search-results .history-group").click(); true`);
  for (let i = 0; i < 30 && (await run(`document.querySelectorAll(".search-results .nav-country").length`)) < 2; i++) await sleep(300);
  const hLands = await run(`[...document.querySelectorAll(".search-results .nav-country")].map((b) => b.textContent)`);
  await run(`[...document.querySelectorAll(".search-results .nav-country")].find((b) => /Греция/.test(b.textContent)).click(); true`);
  await sleep(200);
  const hIn = await run(`({ head: document.querySelector(".search-results .route-view-head")?.textContent, rows: ${hTitles} })`);
  await run(`document.querySelector(".search-results .history-group-row .search-item").click(); true`);
  await sleep(200);
  const hMembers = await run(`({ head: document.querySelector(".search-results .route-view-head")?.textContent, rows: ${hTitles} })`);
  await run(`document.querySelector(".search-results .route-view-back").click(); true`);
  await sleep(100);
  await run(`document.querySelector(".search-results .route-view-back").click(); true`);
  await sleep(100);
  await run(`document.querySelector(".search-results .history-group").click(); true`);
  await sleep(200);
  await run(`document.querySelector(".search-results .history-export").click(); true`);
  const hKml = await run(`(async () => { const k = (await import(new URL("core/history.js", location.href))).lastKml(); return { folder: k.includes("<Folder><name>Группа 1</name>"), marks: k.split("<Placemark>").length - 1, hotel: k.includes("Гостиница") }; })()`);
  await run(`document.querySelector(".search-results .history-fold").click(); true`);
  await sleep(200);
  const hFold = await run(`document.querySelector(".search-results").hidden`);
  await tapInput();
  await run(`document.querySelector(".search-results .history-close").click(); true`);
  await sleep(300);
  const hClose = await run(`document.body.classList.contains("search-hidden")`);
  await run(`localStorage.setItem("atlas.search.history", ${JSON.stringify(histKeep)}); localStorage.removeItem("atlas.search.history.groups"); localStorage.removeItem("atlas.search.history.grouped");
    document.querySelector(".search-toggle").click(); true`);
  await sleep(500);
  check("окно истории: шапка (по странам, порядок, экспорт, корзина, свернуть, закрыть); подержать ручку — значки и группы; группа — одной строкой и в стране первой записи; «сначала старые» переворачивает; экспорт KML",
    hHead.title === "История поиска" && hHead.btns.join() === "Сгруппировать по странам,Сначала новые — щелчок: сначала старые,Импорт (KML, GPX),Экспорт (KML),Очистить историю,Свернуть,Закрыть"
    && hOld.rows.join() === "Tallinn,Группа 1" && /^Сначала старые/.test(hOld.title)
    && hPick.icons > 15 && hPick.names.join() === "Аэропорт,Аренда авто,Гостиница,Апартаменты" && hPick.acts.join() === "В новую группу"
    && hIcon.icon === "hotel" && hIcon.shown && hGroup.join() === "Группа 1,Tallinn" && /^Греция \(2\),Эстония \(1\)$/.test(hLands.join())
    && hIn.head === "Греция" && hIn.rows.join() === "Группа 1" && hMembers.head === "Группа 1" && hMembers.rows.join() === "Nafplio,Athens International Airport"
    && hKml.folder && hKml.marks === 3 && hKml.hotel && hFold && hClose,
    JSON.stringify({ hHead, hPick, hIcon, hGroup, hOld, hLands, hIn, hMembers, hKml, hFold, hClose }));
  await sleep(2800);
  await idle();
  await shot("60-search");

  // окно места: щелчок по пустой точке — координаты; щелчок по подписи города — название и вид;
  // щелчок при открытом окне — только закрывает
  // на магнитоле — касание пальцем
  const clickAt = async (x, y) => {
    // (synthesizeTapGesture в Chrome без экрана не даёт click — только касания; настоящий палец даёт, как и эти события)
    if (CAR) for (const [type, touchPoints] of [["touchStart", [{ x, y }]], ["touchEnd", []]]) { await send("Input.dispatchTouchEvent", { type, touchPoints }); await sleep(60); }
    else for (const type of ["mousePressed", "mouseReleased"]) await send("Input.dispatchMouseEvent", { type, x, y, button: "left", clickCount: 1 });
  };
  await run(`document.querySelector(".search-clear").click(); document.activeElement.blur(); document.body.click(); atlas.map.jumpTo({ center: [24.75, 59.437], zoom: 11 }); true`);
  await idle();
  // на магнитоле (1280×720) в точке 40, 400 — подпись посёлка Табасалу; пустое место — море над Таллином
  await clickAt(...(CAR ? [640, 100] : [40, 400]));
  await sleep(2500);
  const empty = await run(`document.querySelector(".maplibregl-popup .popup-coords")?.textContent || ""`);
  check("щелчок по карте — координаты", /^\d+\.\d+, \d+\.\d+$/.test(empty), empty || await run(`(() => { const e = document.elementFromPoint(${CAR ? 640 : 40}, ${CAR ? 100 : 400}); return e.className + " / " + e.parentElement?.className + " / " + [...document.querySelectorAll(".maplibregl-popup")].map((p) => p.textContent.slice(0, 80)).join(" | "); })()`));
  // окно со «Сюда» у края экрана целиком на экране (Грегори 2026-11-04: на телефоне уходило за край)
  const popFit = await run(`(() => { const r = document.querySelector(".maplibregl-popup")?.getBoundingClientRect(); return r && { l: Math.round(r.left), t: Math.round(r.top), r: Math.round(r.right), b: Math.round(r.bottom), w: innerWidth, h: innerHeight, here: !!document.querySelector(".maplibregl-popup .go-here") }; })()`);
  check("окно места со «Сюда» — целиком на экране", popFit && popFit.here && popFit.l >= 0 && popFit.t >= 0 && popFit.r <= popFit.w && popFit.b <= popFit.h, JSON.stringify(popFit));
  // мимо окна: окно держится ниже строки поиска и может накрыть точку первого щелчка
  const miss = await run(`(() => { const r = document.querySelector(".maplibregl-popup")?.getBoundingClientRect(); return r && r.bottom > 380 && r.top < 420 && r.left < 60 ? [40, Math.min(innerHeight - 160, r.bottom + 60)] : [40, 400]; })()`);
  await clickAt(...miss);
  await sleep(400);
  check("второй щелчок закрывает окно", await run(`!document.querySelector(".maplibregl-popup")`));
  // город, не закрытый кнопками и подписями барабанов; на телефоне барабан закрывает пол-экрана — на время свернуть
  const deskOff = await run(`(async () => { const t = document.querySelector(".wheel-toggle.open, .places-toggle.open"); if (!t) return null; t.click(); await new Promise((r) => setTimeout(r, 450)); return "." + t.classList[2]; })()`);
  const city = await run(`(() => { const free = (f) => { const p = atlas.map.project(f.geometry.coordinates); return document.elementFromPoint(p.x, p.y)?.tagName === "CANVAS"; };
    const f = atlas.map.queryRenderedFeatures().find((f) => f.sourceLayer === "place" && f.properties.class === "city" && free(f));
    if (!f) return null; const p = atlas.map.project(f.geometry.coordinates); return { x: p.x, y: p.y, name: f.properties["name:ru"] || f.properties.name }; })()`);
  if (city) {
    await clickAt(city.x, city.y);
    await sleep(4000);
    const info = await run(`({ title: document.querySelector(".maplibregl-popup .popup-title")?.textContent, sub: document.querySelector(".maplibregl-popup .popup-sub")?.textContent, wiki: !!document.querySelector(".maplibregl-popup .popup-wiki") })`);
    check("щелчок по подписи города — окно места", !!info.title, JSON.stringify(info));
    // окно места — как окна разделов: название 15, текст 13, шрифт тот же; не под барабаном и не под строкой поиска
    const look = await run(`(() => { const p = document.querySelector(".maplibregl-popup"), c = p.querySelector(".maplibregl-popup-content"), cs = getComputedStyle(c),
      t = getComputedStyle(p.querySelector(".popup-title")), r = c.getBoundingClientRect(),
      w = [...document.querySelectorAll(".wheel:not(.closed)")].map((x) => x.getBoundingClientRect()).find((x) => x.width > 0);
      return { title: t.fontSize, text: cs.fontSize, font: cs.fontFamily.includes("Poppins"), clearOfWheel: !w || r.right <= w.left + 1, right: Math.round(r.right), wheel: w && Math.round(w.left) }; })()`);
    check("окно места: шрифт и размеры как у окон разделов, не под барабаном", look.title === "15px" && look.text === "13px" && look.font && look.clearOfWheel, JSON.stringify(look));
    await shot("70-place");
    // навигация ведёт карту за мной — окно остаётся (Грегори 2026-11-04: «окно Сюда постоянно сбрасывается»)
    await run(`atlas.map.panBy([5, 5], { duration: 0 }, { navFollow: true }); true`);
    await sleep(300);
    const stays = await run(`!!document.querySelector(".maplibregl-popup")`);
    await run(`atlas.map.panBy([5, 5]); true`);
    await sleep(500);
    check("окно закрывается при движении карты, но не от навигации", stays && await run(`!document.querySelector(".maplibregl-popup")`));
  } else check("подпись города на карте", false);
  if (deskOff) await run(`(async () => { document.querySelector("${deskOff}").click(); await new Promise((r) => setTimeout(r, 450)); return true; })()`);


  await (await import("./tests/places.mjs")).default({ back, check, clickAt, closeLayers, exitMode, far, found, fs, idle, itemFor, items, left, marked, mods, none, off, openLayers, run, shot, sleep, tap, want });

  await (await import("./tests/albums.mjs")).default({ OUT, PHONE, acts, back, c2, c3, check, closeLayers, exitMode, flat, found, fs, here, http, idle, itemFor, items, left, lit, mods, moved, nav, none, openLayers, path, port, run, saved, send, settingsToggle, shot, shut, sleep, top, view, walk, want });

  await (await import("./tests/music.mjs")).default({ PHONE, back, check, closeLayers, closePlayerDrum, exitMode, files, items, mods, playerKey, run, search, shot, sleep, want });

  await (await import("./tests/tracks.mjs")).default({ PHONE, acts, back, check, closeLayers, empty, exitMode, flat, found, here, http, idle, itemFor, items, left, mods, moved, n2, nav, near, none, off, openLayers, run, saved, send, shot, sleep, start, want });

  await (await import("./tests/translate.mjs")).default({ check, run, shot, sleep, want });

  await (await import("./tests/layers.mjs")).default({ CAR, PHONE, W, back, basemaps, check, clickAt, closeLayers, dark, exitMode, far, globe, idle, itemFor, items, left, lit, mods, nav, near, none, off, openLayers, picked, run, send, settingsToggle, shot, sleep, start, top, url, view, want });

  // общий интерфейс (барабаны, раскладка, настройки) — при --only только по слову core/ui: проверка раздела его не гоняет
  if (want("core/ui")) {
  await run(`document.querySelector('[data-panel=settings]') ? true : false`).then((has) => check("панель «settings» есть", has));
  // «Слои»: столбик разделов (Места, Тропы, Дороги, Рельеф, Погода, Пляжи и сёрфинг), подменю у кружка
  await run(`atlas.toggle("layers/railways", true).then(() => true)`);
  await run(openLayers("layers/roads"));
  const lm = await run(`({ groups: [...document.querySelectorAll(".wheel-layers .layers-circle")].map((c) => c.ariaLabel.split(":")[0]),
    places: [...document.querySelectorAll(".wheel-places .layers-circle")].map((c) => c.ariaLabel.split(":")[0]),
    sub: [...document.querySelectorAll(".layers-sub:not([hidden]) .layers-item, .panel:not([hidden]) .home-row")].map((c) => c.firstChild.textContent),
    on: [...document.querySelectorAll(".wheel-layers .layers-circle.on")].map((c) => c.ariaLabel) })`);
  check("«Слои»: кружки, «Дороги» — виды и железные дороги, «Фото»; «Места» — свой барабан", ["Карты", "Тропы", "Велодорожки", "Дороги", "Погода", "Фото"].every((g) => lm.groups.includes(g))
    && ["Места", "Транспорт", "Магазины", "Спорт"].every((g) => lm.places.includes(g) && !lm.groups.includes(g)) && !lm.places.includes("Карты")
    && !lm.groups.includes("Экскурсии") && !lm.groups.includes("Языки")
    && !lm.groups.includes("Пляжи и сёрфинг") && !lm.groups.includes("Рельеф") && lm.sub.length === 5
    && lm.sub.includes("Железные дороги") && lm.on.includes("Дороги"), JSON.stringify(lm));
  await shot("95-panel-layers");
  // компьютер: места барабанов постоянные (Грегори 2026-11-22: «прыгают на освободившееся место») — в окне 800
  // три барабана делят высоту поровну, по 3 кнопки; проверки ниже считают кнопки — окно повыше, все три по своим кнопкам
  if (!PHONE) { await send("Emulation.setDeviceMetricsOverride", { width: 1200, height: 1150, deviceScaleFactor: 1, mobile: false }); await sleep(800); }
  // лупа — только строка поиска, значок тот же; разделы — своей кнопкой (логотип), как остальные (Грегори 2026-12-27).
  // Открыт один барабан (Грегори 2026-11-22, «тающие карусели»): слева от своей кнопки, она в его середине (как в
  // Volt), кнопки ниже сдвигаются; нажали кнопку другого — открытый сворачивается; закрыли — гаснет, потом кнопки
  // съезжаются. Кнопки барабана прозрачные, у кнопок со своей каруселью — круглая подложка с тенью
  const lens = await run(`(async () => { const wait = (t = 700) => new Promise((r) => setTimeout(r, t));
    const L = document.querySelector(".search-toggle"), C = document.querySelector(".content-toggle"), P = document.querySelector(".places-toggle"), A = document.querySelector(".wheel-toggle");
    const icon = L.innerHTML;
    const st = () => ({ layers: !document.querySelector(".wheel-layers").classList.contains("closed"), places: !document.querySelector(".wheel-places").classList.contains("closed"),
      content: !document.querySelector(".wheel-content").classList.contains("closed"),
      search: getComputedStyle(document.querySelector(".search")).display !== "none", icon: L.innerHTML === icon,
      shift: [P, A].map((b) => Math.round(new DOMMatrix(getComputedStyle(b).transform).f)) });
    // слева от кнопки, кнопка — вровень с серединой барабана (там его центральная кнопка)
    const beside = (n, b) => { const w = document.querySelector(".wheel-" + n), q = b.getBoundingClientRect(), mid = (e) => { const r = e.getBoundingClientRect(); return r.top + r.height / 2; };
      const circles = [...w.querySelectorAll(".wheel-cell:not([hidden]) .layers-circle")], c = circles.sort((x, y) => Math.abs(mid(x) - mid(b)) - Math.abs(mid(y) - mid(b)))[0];
      const ok = circles.every((x) => x.getBoundingClientRect().right <= q.left) && Math.abs(mid(c) - mid(b)) <= 2; window.__beside = [Math.max(...circles.map((x) => Math.round(x.getBoundingClientRect().right))), Math.round(q.left), Math.round(mid(c)), Math.round(mid(b))].join(); return ok; };
    // прозрачные кнопки и подложки групп
    const look = (n) => [...document.querySelectorAll(".wheel-" + n + " .wheel-cell:not([hidden]) .layers-circle")].map((c) => { const s = getComputedStyle(c);
      return c.classList.contains("group") ? (s.boxShadow !== "none" && s.backgroundColor !== "rgba(0, 0, 0, 0)" ? "g" : "G?") : (s.backgroundColor === "rgba(0, 0, 0, 0)" && s.boxShadow === "none" ? "t" : "T?"); }).join("");
    if (!document.body.classList.contains("search-hidden")) { L.click(); await wait(); }
    for (const t of document.querySelectorAll(".content-toggle.open, .wheel-toggle.open, .places-toggle.open")) { t.click(); await wait(1200); }
    // кнопки справа — по порядку барабанов, одна под другой; открыт любой — не наезжают друг на друга
    const T = [".search-toggle", ".content-toggle", ".places-toggle", ".wheel-toggle", ".player-toggle", ".weather-toggle"].map((q) => document.querySelector(q));
    const apart = () => T.every((b, i) => !i || b.getBoundingClientRect().top >= T[i - 1].getBoundingClientRect().bottom + 5);
    const s0 = { ...st(), apart: apart() };
    C.click(); await wait(); const s1 = { ...st(), under: beside("content", C), look: look("content") };
    const keys = [...document.querySelectorAll(".wheel-content .wheel-cell:not([hidden]) .layers-circle")].map((c) => c.ariaLabel).sort();
    // «Места» — разделы свернулись; «Слои» ниже сдвинуты
    P.click(); await wait(); const s2 = { ...st(), under: beside("places", P), look: look("places"), apart: apart() };
    A.click(); await wait(); const s3 = { ...st(), under: beside("layers", A), apart: apart() };
    // закрыли: пока гаснет — кнопки на месте, потом съезжаются
    A.click(); await wait(150); const held = st().shift[1]; await wait(1100); const s4 = { ...st(), held };
    // лупа: строка поиска, барабанов не открывает; ещё раз — спрятать
    L.click(); await wait(); const s5 = st();
    L.click(); await wait(); const s6 = st();
    const lr = L.getBoundingClientRect();
    return { s0, s1, s2, s3, s4, s5, s6, keys, beside: window.__beside, corner: innerWidth - lr.right >= 18 && innerWidth - lr.right <= 24 && lr.top < 20 }; })()`);
  check("барабаны: открыт один, слева от кнопки, она в середине; кнопки ниже сдвинуты; другая кнопка сворачивает открытый; закрыли — гаснет, потом кнопки съезжаются; лупа — только поиск, значок тот же",
    lens.s0.apart && lens.s2.apart && lens.s3.apart && !lens.s0.search && !lens.s0.content && lens.s1.content && !lens.s1.search && lens.s1.under && lens.s1.shift[0] > 0 && lens.s1.shift[0] === lens.s1.shift[1]
    && lens.s2.places && !lens.s2.content && lens.s2.under && lens.s2.shift[0] > 0 && lens.s2.shift[1] >= lens.s2.shift[0]
    && lens.s3.layers && !lens.s3.places && lens.s3.under && lens.s3.shift[0] === 0 && lens.s3.shift[1] > 0
    && !lens.s4.layers && !lens.s4.places && lens.s4.held === lens.s3.shift[1] && lens.s4.shift.join() === "0,0"
    && lens.s5.search && !lens.s5.content && !lens.s5.places && !lens.s5.layers && lens.s5.icon && !lens.s6.search && lens.s6.icon
    && JSON.stringify(lens.keys) === JSON.stringify(["Мои альбомы", "Мои споты", "Мои треки", "Настройки", "Поиск", "Трек", "Экскурсии", "Языки"]) && lens.corner, JSON.stringify(lens));
  const onLook = await run(`(() => { const c = document.querySelector(".layers-circle.on"), x = document.querySelector(".layers-clear"), was = x.hidden; x.hidden = false;
    const r = { ring: c ? getComputedStyle(c).boxShadow.includes("inset") : null, cross: x.offsetWidth }; x.hidden = was; return r; })()`);
  check("барабаны: у включённых кнопок нет кольца, крестик «Снять всё» крупный (24 px)", onLook.ring === false && onLook.cross === 24, JSON.stringify(onLook));
  check("барабаны: кнопки прозрачные, у кнопок со своей каруселью — круглая подложка с тенью",
    /^[tg]+$/.test(lens.s1.look + lens.s2.look) && (lens.s1.look + lens.s2.look).includes("t") && (lens.s1.look + lens.s2.look).includes("g"), JSON.stringify([lens.s1.look, lens.s2.look]));
  await run(`(async () => { document.querySelector(".wheel-toggle").click(); await new Promise((r) => setTimeout(r, 450)); return true; })()`);
  await shot("95c-drum");
  // барабан: в центре промежутки между кнопками больше, к краям меньше, крайние темнее; колёсико
  // крутит его, нажатие по кнопке не в центре докручивает её и открывает столбик
  await run(`document.querySelector(".sub-layers").hidden || document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", cancelable: true })); true`);
  const drum = await run(`(() => { const cells = [...document.querySelectorAll(".wheel-layers .wheel-cell")].filter((c) => !c.hidden)
    .map((c) => { const r = c.getBoundingClientRect(); return { y: r.top + r.height / 2, b: parseFloat(c.style.filter.replace("brightness(", "")) }; })
    .sort((a, b) => a.y - b.y); const gaps = cells.slice(1).map((c, i) => Math.round(c.y - cells[i].y));
    return { n: cells.length, gaps, edge: cells[0].b, mid: Math.max(...cells.map((c) => c.b)) }; })()`);
  const mid = Math.floor(drum.gaps.length / 2);
  check("колесо: в центре промежутки больше, к краям меньше и темнее", drum.n >= 5 && drum.gaps[0] < drum.gaps[mid] && drum.gaps.at(-1) < drum.gaps[mid] && drum.edge < drum.mid, JSON.stringify(drum));
  // центральная — та, что сверху (барабан прижат к треугольнику, его центр — не середина полосы)
  const centerKey = `[...document.querySelectorAll(".wheel-layers .wheel-cell")].filter((c) => !c.hidden).sort((a, b) => b.style.zIndex - a.style.zIndex)[0].querySelector(".layers-circle").dataset.key`;
  const before = await run(centerKey);
  const subOpen = await run(`(async () => { const g = document.querySelector(".wheel-layers .wheel-cell:not([hidden]) .layers-circle.group"); g?.click(); await new Promise((r) => setTimeout(r, 600));
    return !!g && !!document.querySelector(".layers-sub.carousel:not([hidden]):not(.melting)"); })()`);
  await run(`document.querySelector(".wheel-layers").dispatchEvent(new WheelEvent("wheel", { deltaY: 200, bubbles: true, cancelable: true })); true`);
  await sleep(1200);
  const after = await run(centerKey), subAfter = await run(`!!document.querySelector(".layers-sub.carousel:not([hidden]):not(.melting)")`);
  check("колесо: колёсико мыши крутит барабан", before !== after, `${before} → ${after}`);
  check("колесо: крутят барабан — его карусель закрывается", subOpen && !subAfter, JSON.stringify({ subOpen, subAfter }));
  // постоянные подписи с номерами — слева от каждой кнопки, вровень с ней (Грегори 2026-11-21)
  const wl = await run(`[...document.querySelectorAll(".wheel-layers .wheel-cell:not([hidden])")].slice(0, 4).map((cell) => { const l = cell.querySelector(".wheel-label"), c = cell.querySelector(".layers-circle");
    const a = l.getBoundingClientRect(), b = c.getBoundingClientRect(); return { num: l.dataset.num, text: l.textContent, left: a.right <= b.left, level: Math.abs((a.top + a.bottom) / 2 - (b.top + b.bottom) / 2) <= 1, title: c.ariaLabel.startsWith(l.textContent) }; })`);
  check("барабан: у каждой кнопки постоянная подпись с номером 3.N слева, вровень с ней", wl.length === 4 && wl.every((x) => /^3\.\d+$/.test(x.num) && x.left && x.level && x.title), JSON.stringify(wl));
  if (!PHONE) { await send("Emulation.setDeviceMetricsOverride", { width: 1200, height: 800, deviceScaleFactor: 1, mobile: false }); await sleep(800); }
  // подписи: с мышью — пока она над кнопками барабана, ушла — гаснут; на сенсорном — пока крутят и 2 с после
  // (Грегори 2026-11-22: окно под ними не видно; «включай подписи при наведении мыши на конкретный барабан»)
  if (PHONE) await run(`dispatchEvent(new PointerEvent("pointerdown", { pointerType: "touch" })); true`); // тесты жмут мышью — на телефоне последним был палец
  let live;
  if (!PHONE) {
    const at = await run(`(() => { const c = [...document.querySelectorAll(".wheel-layers .wheel-cell:not([hidden]) .layers-circle")].map((b) => b.getBoundingClientRect())
      .sort((a, b) => Math.abs(a.top + a.bottom - innerHeight) - Math.abs(b.top + b.bottom - innerHeight))[0]; return [Math.round(c.left + c.width / 2), Math.round(c.top + c.height / 2)]; })()`);
    const op = () => run(`getComputedStyle(document.querySelector(".wheel-layers .wheel-cell:not([hidden]) .wheel-label")).opacity`);
    const here = () => run(`document.querySelector(".wheel-layers").classList.contains("labels-here")`);
    await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: at[0], y: at[1] }); await sleep(700);
    const over = await here(), shown = await op();
    await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: 300, y: at[1] }); await sleep(700);
    live = { during: over && shown === "1", after: await here(), opacity: await op() };
    await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: 750, y: 450 });
  } else live = await run(`(async () => { const w = (t) => new Promise((r) => setTimeout(r, t));
    document.querySelector(".wheel-layers").dispatchEvent(new WheelEvent("wheel", { deltaY: -200, bubbles: true, cancelable: true })); await w(300);
    const during = document.body.classList.contains("labels-live");
    for (let t = 0; t < 40 && document.body.classList.contains("labels-live"); t++) await w(250);
    await w(600);
    return { during, after: document.body.classList.contains("labels-live"), opacity: getComputedStyle(document.querySelector(".wheel-layers .wheel-label")).opacity }; })()`);
  // подпись любой кнопки — сразу при наведении мыши, ушла — гаснет (Грегори 2026-11-22: «универсальное решение»)
  if (!PHONE) {
    // барабан слоёв закрыть — его кнопки слева от кнопки «Мест» уводят подпись вниз; потом снова открыть
    await run(`document.querySelector(".wheel-toggle").click(); true`); await sleep(1200);
    const lb = await run(`(() => { const b = document.querySelector(".places-toggle").getBoundingClientRect(); return [Math.round(b.left + b.width / 2), Math.round(b.top + b.height / 2)]; })()`);
    await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: lb[0], y: lb[1] }); await sleep(400);
    const tip = await run(`(() => { const t = document.querySelector(".hover-tip.on"), b = document.querySelector(".places-toggle"); return { text: t?.textContent || "", left: !!t && t.getBoundingClientRect().right <= b.getBoundingClientRect().left, title: b.hasAttribute("title") }; })()`);
    await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: 300, y: 400 }); await sleep(500);
    tip.after = await run(`({ tip: !!document.querySelector(".hover-tip"), title: !!document.querySelector(".places-toggle").getAttribute("title") })`);
    await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: 750, y: 450 }); // мышь — на пустую карту: title кнопок на месте
    await run(`document.querySelector(".wheel-toggle").click(); true`); await sleep(700);
    check("кнопки: подпись — сразу при наведении мыши, слева от кнопки справа; ушла — гаснет, title на месте",
      !!tip.text && tip.left && !tip.title && !tip.after.tip && tip.after.title, JSON.stringify(tip));
  }
  check(PHONE ? "барабан: подписи видны, пока его крутят, перестали — гаснут" : "барабан: подписи — пока мышь над его кнопками, ушла — гаснут", live.during && !live.after && live.opacity === "0", JSON.stringify(live));
  // подписи выключены — подпись центральной всплывает
  await run(`(async () => { (await import("./core/settings.js")).set("ui.labels", false); (await import("./core/events.js")).emit("button-labels"); return true; })()`);
  await run(`document.querySelector(".wheel-layers").dispatchEvent(new WheelEvent("wheel", { deltaY: -200, bubbles: true, cancelable: true })); true`);
  // подпись — только у центральной кнопки, промежуток в центре небольшой
  // подпись видна 2,5 с после остановки барабана — ждём, пока он встанет (на медленном экране дольше, до 6 с)
  await run(`(async () => { for (let i = 0; i < 60 && !document.querySelector(".wheel-tip").classList.contains("show"); i++) await new Promise((r) => setTimeout(r, 100)); return true; })()`);
  const tipInfo = await run(`({ tip: document.querySelector(".wheel-tip").classList.contains("show") ? document.querySelector(".wheel-tip").textContent : "",
    center: document.querySelector('.layers-circle[data-key=' + JSON.stringify(${centerKey}) + ']').ariaLabel,
    titles: document.querySelectorAll(".wheel-layers .layers-circle[title]").length })`);
  await run(`(async () => { (await import("./core/settings.js")).set("ui.labels", null); (await import("./core/events.js")).emit("button-labels"); return true; })()`);
  check("колесо: подписи выключены — всплывает подпись центральной кнопки, промежуток ≤ 60", tipInfo.tip && tipInfo.tip === tipInfo.center && !tipInfo.titles && drum.gaps[mid] <= 60, JSON.stringify({ ...tipInfo, gap: drum.gaps[mid] }));
  await run(`document.querySelector('.layers-circle[data-key="photo"]').click(); true`);
  await sleep(1500);
  const spun = await run(`({ center: ${centerKey}, open: !document.querySelector(".sub-layers").hidden && document.querySelector('.layers-circle[data-key="photo"]').classList.contains("open") })`);
  check("колесо: нажатие — кнопка докручивается в центр и открывается", spun.center === "photo" && spun.open, JSON.stringify(spun));
  await shot("95b-wheel");
  await run(openLayers("maps"));
  const relief = await run(`[...document.querySelectorAll(".layers-sub:not([hidden]) .layers-item, .panel:not([hidden]) .home-row")].map((c) => c.firstChild.textContent)`);
  check("«Карты»: виды карт, потом тени и 3D и высоты", relief.includes("Высоты") && relief.includes("Тени и 3D") && relief.length === 7, JSON.stringify(relief));
  // меню кнопки — карусель слева от барабана (Грегори 2026-11-21): значки — круглые кнопки как на барабане, подпись
  // слева от значка; в центре — вровень с кнопкой барабана; нажатие не по центральной — докручивается в центр
  const car = await run(`(async () => { const sub = document.querySelector(".sub-layers"), c = document.querySelector('.layers-circle[data-key="maps"]');
    const wait = (ms) => new Promise((res) => setTimeout(res, ms));
    await wait(1200); // барабан докручивается к «Картам»
    const mid = (el) => { const r = el.getBoundingClientRect(); return r.top + r.height / 2; };
    const shown = () => [...sub.querySelectorAll(".wheel-cell:not([hidden]) .layers-item")];
    // смена карты перерисовывает барабан — кнопку «Карты» искать заново
    const btn = () => document.querySelector('.layers-circle[data-key="maps"]');
    const center = () => shown().sort((a, b) => Math.abs(mid(a) - mid(btn())) - Math.abs(mid(b) - mid(btn())))[0];
    const icon = sub.querySelector(".layers-icon"), ir = icon.getBoundingClientRect(), cr = { width: c.offsetWidth, height: c.offsetHeight }; // барабан ушёл вглубь — сравнить без уменьшения
    const span = sub.querySelector(".layers-item > span").getBoundingClientRect();
    const r = { carousel: sub.classList.contains("carousel"), cells: shown().length, size: Math.round(ir.width) === Math.round(cr.width) && Math.round(ir.height) === Math.round(cr.height),
      round: getComputedStyle(icon).borderRadius === "50%", label: span.right <= ir.left + 1,
      // левее барабана (он на месте), значки — правее на шаг значка от кнопок барабана, середина — вровень с «Картами»
      inplace: !c.closest(".wheel").classList.contains("closed") && c.closest(".wheel").classList.contains("away")
        && shown().every((b) => b.querySelector(".layers-icon").getBoundingClientRect().right <= c.getBoundingClientRect().left)
        && Math.abs(Math.max(...shown().map((b) => b.querySelector(".layers-icon").getBoundingClientRect().right)) - c.getBoundingClientRect().left + 10) <= 2
        && Math.abs(mid(center()) - mid(c)) <= 2,
      arc: new Set(shown().map((b) => Math.round(b.getBoundingClientRect().top))).size === shown().length };
    const first = center().firstChild.textContent, items = shown(), k = items.indexOf(center());
    const next = items[k + 1] || items[k - 1], t = next.firstChild.textContent;
    next.click(); await wait(1200);
    r.spun = center()?.firstChild.textContent === t && !sub.hidden;
    r.picked = t + " → " + center()?.firstChild.textContent;
    shown().find((b) => b.firstChild.textContent === first)?.click(); await wait(1200);
    r.back = center()?.firstChild.textContent === first;
    return r; })()`);
  check("меню кнопки — карусель левее барабана, вровень с нажатой кнопкой: значки — круглые кнопки как на барабане, по дуге, подпись слева, нажатая — в центр",
    car.carousel && car.cells > 2 && car.size && car.round && car.label && car.inplace && car.arc && car.spun && car.back, JSON.stringify(car));
  await shot("95d-carousel");
  await run(`atlas.toggle("layers/railways", false).then(() => true)`);
  // цепочка (Грегори 2026-11-21): включённые «Горнолыжные спуски» открывают карусель с профильными местами (кнопки — те же
  // модули, что в «Спорте»); она встаёт на то же место, прежняя уходит вправо, подписи новой видны 2 с (Грегори 2026-11-22);
  // Esc — шаг назад: новая растворяется, прежняя возвращается; кнопка «Слои» сворачивает всё
  const chain = await run(`(async () => { const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const tr = () => document.querySelector('.wheel-layers .layers-circle[data-key="trails/hiking"]');
    if (!tr().classList.contains("open")) tr().click(); await wait(1200);
    const s1 = document.querySelector(".sub-layers"), find = (el, t) => [...el.querySelectorAll(".layers-item")].find((b) => b.firstChild.textContent === t);
    const base = tr().closest(".wheel-cell").querySelector(".wheel-label").dataset.num;
    const r = { nums: [...s1.querySelectorAll(".layers-item > span")].map((s) => s.dataset.num).every((n, i) => n === base + "." + (i + 1)) };
    find(s1, "Горнолыжные спуски").click();
    let s2 = null;
    for (let i = 0; i < 150 && !(s2 && !s2.hidden && s2.querySelector(".layers-item")); i++) { await wait(200); s2 = document.querySelector(".sub-layers-2"); }
    if (!s2 || s2.hidden) return { ...r, open2: false };
    await wait(600);
    // новая — левее прежней на шаг значка, прежняя и барабан на месте (как в Volt, 2026-12-27)
    r.open2 = true;
    const b1 = s1.getBoundingClientRect(), b2 = s2.getBoundingClientRect(), wb = document.querySelector(".wheel-layers").getBoundingClientRect();
    r.away = s1.classList.contains("away") && !s2.classList.contains("away") && Math.abs(b1.right - b2.right - document.querySelector(".layers-icon").offsetWidth - 10) <= 2
      && b2.right <= b1.right && wb.right > b1.right && +getComputedStyle(s1).opacity > 0.9;
    r.ab = [b1.right, b2.right, b1.width, b2.width, wb.right];
    r.intro = s2.classList.contains("labels-intro") && getComputedStyle(s2.querySelector(".layers-item > span")).opacity === "1";
    r.titles = [...s2.querySelectorAll(".layers-item > span")].map((s) => s.dataset.num + " " + s.textContent);
    find(s2, "Горнолыжные курорты").click(); await wait(1500);
    r.ski = !!find(document.querySelector(".sub-layers-2"), "Горнолыжные курорты")?.classList.contains("on") && document.querySelector('.wheel-places .layers-circle[data-key="places/sport"]').classList.contains("on");
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", cancelable: true })); await wait(500);
    r.back = s2.hidden && !s1.hidden && !s1.classList.contains("away");
    const A = document.querySelector(".wheel-toggle");
    A.click(); await wait(500);
    r.closed = [...document.querySelectorAll(".sub-layers, .sub-layers-2")].every((s) => s.hidden) && document.querySelector(".wheel-layers").classList.contains("closed");
    A.click(); await wait(500);
    await atlas.toggle("places/sport", false); await atlas.toggle("trails/slopes", false);
    return r; })()`);
  check("цепочка каруселей: «Горнолыжные спуски» — карусель с местами «Спорта» (номера 3.N.5.k) левее прежней; Esc — назад, «Слои» сворачивают всё",
    chain.nums && chain.open2 && chain.away && chain.intro && chain.ski && chain.back && chain.closed && chain.titles?.length === 3 && chain.titles.every((t) => /^3\.\d+\.5\.\d /.test(t)) && chain.titles[0].endsWith("Горнолыжные курорты"), JSON.stringify(chain));
  // столбик карусели (Грегори 2026-11-21: «запретить зум карты в районе каруселей»): колёсико между значками —
  // карта не приближается, карусель крутится; над подписями — карта, карусель стоит (Грегори 2026-11-22: «реакция
  // только на область самих каруселей»); подписи — без подложки; дуги видны вместе с подписями
  if (PHONE) await run(`dispatchEvent(new PointerEvent("pointerdown", { pointerType: "touch" })); true`); // тесты жмут мышью — на телефоне последним был палец
  const zone = await run(`(async () => { const tr = document.querySelector('.wheel-layers .layers-circle[data-key="trails/hiking"]');
    // справа от кнопки до края экрана — тоже кнопка (Грегори 2026-11-23: «иначе часто промахиваешься»)
    const side = (b) => { const q = b.getBoundingClientRect(); return document.elementFromPoint(Math.round(q.right + 8), Math.round(q.top + q.height / 2)) === b; };
    const wside = side(tr);
    if (!tr.classList.contains("open")) tr.click(); await new Promise((r) => setTimeout(r, 1200));
    const s1 = document.querySelector(".sub-layers"), cells = [...s1.querySelectorAll(".wheel-cell:not([hidden])")].map((c) => c.getBoundingClientRect());
    const sorted = cells.sort((a, b) => a.top - b.top), x = Math.round(Math.min(...cells.map((r) => r.left)) + 15), mids = sorted.map((r) => Math.round((r.top + r.bottom) / 2)),
      y = mids.find((m) => document.elementFromPoint(x, m)?.tagName === "CANVAS") ?? mids[0]; // под подписью — карта, не окно погоды
    const span = s1.querySelector(".layers-item > span");
    const top = () => [...s1.querySelectorAll(".wheel-cell:not([hidden])")].sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top)[0].textContent;
    window.__top = top;
    const ic = s1.querySelector(".wheel-cell:not([hidden]) .layers-icon").getBoundingClientRect();
    const ics = [...s1.querySelectorAll(".wheel-cell:not([hidden]) .layers-icon")].map((i) => i.getBoundingClientRect()).sort((a, b) => a.top - b.top);
    return { x, y, ix: Math.round(ic.left + ic.width / 2), iy: Math.round(ic.top + ic.height / 2), gy: Math.round((ics[0].bottom + ics[1].top) / 2),
      side: wside && side(s1.querySelector(".wheel-cell:not([hidden]) .layers-icon")), map: document.elementFromPoint(x, y)?.tagName === "CANVAS", at: document.elementFromPoint(x, y)?.className, zoom: atlas.map.getZoom(), first: top(), bg: getComputedStyle(span).backgroundColor }; })()`);
  // над подписью — карта приближается, карусель стоит
  await send("Input.dispatchMouseEvent", { type: "mouseWheel", x: zone.x, y: zone.y, deltaX: 0, deltaY: 300 });
  await sleep(1500);
  const zoneL = await run(`({ zoom: atlas.map.getZoom(), first: window.__top() })`);
  // между значками — карусель крутится, карта нет
  await send("Input.dispatchMouseEvent", { type: "mouseWheel", x: zone.ix, y: zone.gy, deltaX: 0, deltaY: 300 });
  await sleep(1500);
  const zone2 = await run(`({ zoom: atlas.map.getZoom(), first: window.__top() })`);
  // полоса справа сверху донизу — карусели (Грегори 2026-11-24: «скролишь с размахом — в половине случаев не
  // попадаешь»): тянуть в ней вне кнопок — карусель крутится, карта стоит; первый же щелчок после — по кнопке
  const sp = await run(`(() => { const s = document.querySelector(".wheel-strip"), q = s.getBoundingClientRect(), x = Math.round(q.right - 4);
    let y = innerHeight - 40; while (y > 60 && document.elementFromPoint(x, y) !== s) y -= 10;
    return { x, y, ok: document.elementFromPoint(x, y) === s, c: atlas.map.getCenter().toArray().map((v) => v.toFixed(5)).join(), first: window.__top() }; })()`);
  await send("Input.dispatchMouseEvent", { type: "mousePressed", x: sp.x, y: sp.y, button: "left", buttons: 1, clickCount: 1 });
  // недалеко: с разгоном — пара кнопок, а не полный круг
  for (let k = 1; k <= 3; k++) { await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: sp.x, y: sp.y - k * 15, button: "left", buttons: 1 }); await sleep(60); }
  await send("Input.dispatchMouseEvent", { type: "mouseReleased", x: sp.x, y: sp.y - 45, button: "left", clickCount: 1 });
  await sleep(1500);
  const sp2 = await run(`(() => { const s1 = document.querySelector(".sub-layers"), mid = (e) => { const r = e.getBoundingClientRect(); return r.top + r.height / 2; };
    const c = [...s1.querySelectorAll(".wheel-cell:not([hidden]) .layers-item")].sort((a, b) => Math.abs(mid(a) - mid(s1)) - Math.abs(mid(b) - mid(s1)))[0], q = c.querySelector(".layers-icon").getBoundingClientRect();
    return { c: atlas.map.getCenter().toArray().map((v) => v.toFixed(5)).join(), first: window.__top(), on: c.classList.contains("on"), x: Math.round(q.left + q.width / 2), y: Math.round(q.top + q.height / 2), name: c.firstChild.textContent }; })()`);
  for (const type of ["mousePressed", "mouseReleased"]) await send("Input.dispatchMouseEvent", { type, x: sp2.x, y: sp2.y, button: "left", clickCount: 1 });
  await sleep(600);
  const sp3 = await run(`[...document.querySelectorAll(".sub-layers .layers-item")].find((b) => b.firstChild.textContent === ${JSON.stringify(sp2.name)})?.classList.contains("on")`);
  if (sp3 !== sp2.on) for (const type of ["mousePressed", "mouseReleased"]) await send("Input.dispatchMouseEvent", { type, x: sp2.x, y: sp2.y, button: "left", clickCount: 1 });
  await sleep(400);
  check("карусель: полоса справа сверху донизу — тянуть в ней крутит карусель, карта стоит; первый щелчок после — срабатывает",
    sp.ok && sp2.first !== sp.first && sp2.c === sp.c && sp3 !== sp2.on, JSON.stringify({ sp, sp2, sp3 }));
  zone.zoom = zoneL.zoom;
  await run(`document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", cancelable: true })); true`);
  check("карусель: колёсико между значками крутит её, карта стоит; над подписями — карта; подписи без подложки; справа от кнопки — тоже кнопка",
    zone.map && zoneL.first === zone.first && Math.abs(zone2.zoom - zone.zoom) < 0.01 && zone2.first !== zone.first && zone.bg === "rgba(0, 0, 0, 0)" && zone.side, JSON.stringify({ zone, zoneL, zone2 }));
  // таяние (Грегори 2026-11-22, 2026-11-23 — 5 с): нет мыши и пальца — через 5 с шаг назад: карусель растворяется,
  // барабан возвращается; ещё через 5 с тает барабан, кнопки ниже поднимаются на свои места
  // мышь — на карте, в стороне от барабанов и каруселей (иначе они не тают)
  await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: 30, y: 450 });
  await sleep(300);
  const melt = await run(`(async () => { const wait = (ms) => new Promise((r) => setTimeout(r, ms)), A = document.querySelector(".wheel-toggle"), P = document.querySelector(".places-toggle");
    const w = document.querySelector(".wheel-places"), sub = () => document.querySelector(".sub-places");
    let r0;
    for (const t of document.querySelectorAll(".content-toggle.open, .wheel-toggle.open, .places-toggle.open")) t.click();
    // окно раздела слева (на телефоне — во всю ширину) — над затенением; спрятать вместе со строкой поиска
    if (!document.body.classList.contains("search-hidden")) document.querySelector(".search-toggle").click();
    await wait(800);
    r0 = document.elementFromPoint(30, 450)?.className;
    window.__holdDrums = false;
    P.click(); await wait(300);
    const r = { shift: A.style.transform, under: r0 };
    const veil = document.querySelector(".wheel-veil"), pb = (e) => e.getBoundingClientRect();
    // барабан слева от кнопки, кнопка — в его середине; карта затенена и не нажимается
    r.left = [...w.querySelectorAll(".wheel-cell:not([hidden]) .layers-circle")].every((c) => pb(c).right <= pb(P).left) && Math.abs((pb(P).top + pb(P).bottom) / 2 - (pb(w).top + w.offsetHeight / 2)) < 60;
    r.veil = veil.classList.contains("on") && document.elementFromPoint(30, 450) === veil;
    w.querySelector(".wheel-cell:not([hidden]) .layers-circle").click(); await wait(700);
    const s = sub();
    r.sub = !!s && !s.hidden && pb(s).right <= pb(w).left + 25;
    // нити: от кнопки к кнопкам барабана и от выбранной — к карусели
    r.threads = document.querySelectorAll(".wheel-threads path").length;
    r.subThreads = r.threads > w.querySelectorAll(".wheel-cell:not([hidden])").length;
    await wait(5100);
    r.back = (s.hidden || s.classList.contains("melting")) && !w.classList.contains("closed");
    await wait(1200);
    r.gone = w.classList.contains("closed") && !P.classList.contains("open") && A.style.transform === "" && !veil.classList.contains("on");
    // нажатие по затенённой карте — свернуть всё
    P.click(); await wait(400);
    veil.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, cancelable: true })); await wait(500);
    r.cancel = w.classList.contains("closed") && !P.classList.contains("open");
    window.__holdDrums = true;
    A.click(); await wait(450);
    return r; })()`);
  check("меню как в Volt: барабан слева от кнопки, она в его середине, карта затенена; карусель левее, нити к кнопкам; без мыши через 5 с сворачивается карусель, через 1 с барабан; нажатие по карте — свернуть",
    !!melt.shift && melt.left && melt.veil && melt.sub && melt.subThreads && melt.back && melt.gone && melt.cancel, JSON.stringify(melt));
  // снимок: «Места» и карусель первой кнопки, нити, карта затенена
  await run(`(async () => { const wait = (ms) => new Promise((r) => setTimeout(r, ms)); window.__holdDrums = false; document.querySelector(".places-toggle").click(); await wait(400);
    window.__holdDrums = true; document.querySelector(".wheel-places .wheel-cell:not([hidden]) .layers-circle").click(); await wait(900); return true; })()`);
  await shot("95e-menu");
  await run(`(async () => { document.querySelector(".places-toggle").click(); await new Promise((r) => setTimeout(r, 500)); return true; })()`);
  // «Город · Страна» над шкалой (Грегори 2026-11-21: «названия городов и стран видно на 5 км, вблизи не видно»):
  // центр карты — по подписям самой карты и границам стран; вблизи город помнится
  const caption = await run(`(async () => { const wait = (ms) => new Promise((r) => setTimeout(r, ms)), el = document.querySelector(".place-caption");
    const view = atlas.map.getCenter(), zoom = atlas.map.getZoom(), out = [];
    for (const z of [11, 15.5]) {
      atlas.map.jumpTo({ center: [24.745, 59.437], zoom: z }); await wait(500);
      for (let i = 0; i < 60 && !(atlas.map.loaded() && atlas.map.areTilesLoaded()); i++) await wait(250);
      await wait(2000); out.push(el?.hidden ? "" : el?.textContent);
    }
    const scale = document.querySelector(".maplibregl-ctrl-scale").getBoundingClientRect(), r = el.getBoundingClientRect();
    atlas.map.jumpTo({ center: view, zoom });
    return { out, above: r.bottom <= scale.top + 4 && Math.abs(r.left - scale.left) < 2 }; })()`);
  check("«Город · Страна» над шкалой: центр Таллина — «Таллин · Эстония» и на 11, и вблизи",
    caption.out.every((t) => t === "Таллин · Эстония") && caption.above, JSON.stringify(caption));
  await run(`(async () => { const L = document.querySelector(".content-toggle"); for (let k = 0; k < 2 && document.querySelector(".wheel-content").classList.contains("closed"); k++) { L.click(); await new Promise((r) => setTimeout(r, 400)); } return true; })()`);
  await tap("settings");
  const gear = await run(`({ drum: !document.querySelector(".wheel-content").classList.contains("closed"), hidden: document.querySelector('[data-panel="settings"]').hidden,
    display: getComputedStyle(document.querySelector('[data-panel="settings"]')).display })`);
  check("настройки — шестерёнкой в барабане разделов, барабан остаётся открытым", gear.drum && !gear.hidden && gear.display !== "none", JSON.stringify(gear));
  await shot("96-panel-settings");
  // «Поделиться» — первой строкой, ссылка на сайт программы
  const share = await run(`(async () => { const b = document.querySelector(".panel:not([hidden]) .panel-body > :first-child");
    const m = await import("./core/settings-panel.js"); return { first: b?.classList.contains("share-btn") && b.textContent.includes("Поделиться"), link: m.SITE }; })()`);
  check("настройки: первой строкой «Поделиться», ссылка на сайт", share.first && share.link === "https://gregory-gittools.github.io/atlas/", JSON.stringify(share));
  // «Очистить историю просмотра» — запомненное при просмотре уходит, треки остаются
  const vc = await run(`(async () => { const st = await import("./core/storage.js"); await st.cacheSet("tracks/zz-test", { keep: 1 }); await st.cacheSet("commons/zz-test", { t: 1 });
    const before = await st.viewCache(); const sp = document.querySelector('[data-panel="settings"]');
    sp.querySelector(".panel-btn[title=Закрыть]").click(); await new Promise((r) => setTimeout(r, 300)); (await import("./core/events.js")).emit("settings-open"); await new Promise((r) => setTimeout(r, 800)); // окно заново — кнопка знает, что есть что очищать
    const b = [...document.querySelectorAll(".panel:not([hidden]) .text-btn")].find((x) => x.textContent === "Очистить историю просмотра");
    b?.click(); for (let i = 0; i < 20 && await st.cacheGet("commons/zz-test"); i++) await new Promise((r) => setTimeout(r, 200));
    const r = { btn: !!b, before: before.n, after: (await st.viewCache()).n, track: !!(await st.cacheGet("tracks/zz-test")) }; await st.cacheDelete("tracks/zz-test"); return r; })()`);
  check("настройки: «Очистить историю просмотра» — запомненное ушло, треки остались", vc.btn && vc.before > 0 && vc.after === 0 && vc.track, JSON.stringify(vc));
  // раздела своих папок «Моих альбомов» в настройках нет (Грегори 2026-11-09: «убираем из настроек»)
  // (эмуляция телефона здесь меняет только размер экрана — телефон узнаётся так же, как в программе)
  const albumsSet = await run(`(async () => { const m = await import("./core/modules.js");
    return { shown: [...document.querySelectorAll(".panel:not([hidden]) .set-title")].some((t) => t.textContent === "Мои альбомы"), phone: m.isMobile() }; })()`);
  check("настройки: раздела «Мои альбомы» (папки) нет", !albumsSet.shown, JSON.stringify(albumsSet));
  // раскладка: ⓘ и шкала — в линию с шестерёнкой, треугольник — в правом нижнем углу, логотип в поиске,
  // верх колеса — под кнопкой языка под лупой справа вверху (Грегори 2026-11-06: «опусти барабаны ниже»)
  await run(openSearch);
  const lay = await run(`(() => { const mid = (el) => { const r = el.getBoundingClientRect(); return Math.round(r.top + r.height / 2); };
    const gear = document.querySelector(".compass-btn");
    const w = document.querySelector(".wheel:not(.closed)"), tg = { content: ".content-toggle", places: ".places-toggle", layers: ".wheel-toggle" }[w?.className.match(/wheel-([a-z]+)/)?.[1]];
    const sb = document.querySelector(".search-box").getBoundingClientRect();
    return { gear: mid(gear), info: mid(document.querySelector(".maplibregl-ctrl-attrib-button")), scale: mid(document.querySelector(".maplibregl-ctrl-scale")),
      logo: (() => { const L = document.querySelector(".search-toggle.open:not(.idle)"), i = L?.querySelector("svg"); if (!i) return false; const a = i.getBoundingClientRect(), b = L.getBoundingClientRect();
        return a.width >= b.width - 10 && Math.abs((a.left + a.right) / 2 - (b.left + b.right) / 2) <= 1; })(),
      wheelMid: w && (() => { const c = [...w.querySelectorAll(".wheel-cell:not([hidden])")].sort((a, b) => b.style.zIndex - a.style.zIndex)[0].querySelector(".layers-circle"); return mid(c); })(),
      toggleMid: tg && mid(document.querySelector(tg)), phone: innerWidth <= 600 }; })()`);
  check("раскладка: ⓘ и шкала в линию с нижней кнопкой слева (компас)", Math.abs(lay.info - lay.gear) <= 2 && Math.abs(lay.scale - lay.gear) <= 2, JSON.stringify(lay));
  check("раскладка: открыт поиск — на кнопке справа вверху лупа, крупно и по центру", lay.logo);
  // «Инструкция» (Грегори 2026-12-30: «кнопку в виде книжки в левом нижнем углу между 2D и i»): книжка в ряду компаса,
  // между ним и ⓘ, не наезжает; окно — список глав, глава — абзацы, стрелки к соседней
  // настоящим нажатием мыши (Грегори 2026-12-30: «при нажатии инструкция не выходит» — click() из кода проходил)
  // как при запуске — строка поиска спрятана: окно слева живёт под ней, книжка показывает её сама
  await run(`import("./core/events.js").then((e) => { e.emit("search-hide"); return true; })`); await sleep(500);
  const bk = await run(`(() => { const r = document.querySelector(".manual-btn").getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
    const top = document.elementFromPoint(x, y); return { x, y, top: top?.closest(".manual-btn") ? "book" : (top?.className?.baseVal ?? top?.className) || top?.tagName }; })()`);
  const press = async () => {
    if (PHONE) for (const type of ["touchStart", "touchEnd"]) await send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x: bk.x, y: bk.y }] });
    else for (const type of ["mousePressed", "mouseReleased"]) await send("Input.dispatchMouseEvent", { type, x: bk.x, y: bk.y, button: "left", clickCount: 1 });
    await sleep(800); };
  await press();
  bk.open = await run(`(() => { const r = document.querySelector('[data-panel=manual]').getBoundingClientRect(); return r.width > 100 && r.height > 100; })()`);
  await press();
  bk.shut = await run(`document.querySelector('[data-panel=manual]').hidden`);
  check("«Инструкция»: книжка открывает и закрывает окно настоящим нажатием (мышь, на телефоне — палец)", bk.top === "book" && bk.open && bk.shut, JSON.stringify(bk));
  const man = await run(`(async () => { const wait = (t = 600) => new Promise((r) => setTimeout(r, t)), R = (q) => document.querySelector(q).getBoundingClientRect();
    const c = R(".compass-btn"), b = R(".manual-btn"), i = R(".maplibregl-ctrl-attrib-button"), s = R(".maplibregl-ctrl-scale");
    const row = Math.abs((b.top + b.bottom) / 2 - (c.top + c.bottom) / 2) <= 2 && b.left >= c.right && i.left >= b.right && s.left >= i.right;
    document.querySelector(".manual-btn").click(); await wait();
    const P = document.querySelector('[data-panel=manual]'), rows = P.querySelectorAll(".manual-row").length, on = document.querySelector(".manual-btn").classList.contains("on");
    P.querySelectorAll(".manual-row")[2].click(); await wait(300);
    const pars = P.querySelectorAll(".manual-par").length, st = (await import("./core/manual.js")).manualState();
    // абзац про компас звучит — компас подсвечен, и только он; «Стоп» — подсветки нет (голос не звучит: speak — пустышка)
    const speak = speechSynthesis.speak; speechSynthesis.speak = () => {};
    P.querySelectorAll(".manual-par")[2].click(); await wait(300);
    const lit = [...document.querySelectorAll(".manual-spot")].map((e) => [...e.classList].find((c) => c.endsWith("-btn")));
    P.querySelector(".pb-bar .pb-btn[title=Стоп]").click(); await wait(100);
    const unlit = !document.querySelector(".manual-spot"); speechSynthesis.speak = speak;
    return { row, rows, on, pars, chapter: st.chapter, lit, unlit, at: [c.right, b.left, b.right, i.left, i.right, s.left].map(Math.round).join() }; })()`);
  await shot("96-manual");
  Object.assign(man, await run(`(async () => { const wait = (t = 600) => new Promise((r) => setTimeout(r, t)), P = document.querySelector('[data-panel=manual]');
    P.querySelector(".manual-nav .pb-btn:last-child").click(); await wait(300);
    const next = (await import("./core/manual.js")).manualState().chapter;
    document.querySelector(".manual-btn").click(); await wait();
    return { next, off: !document.querySelector(".manual-btn").classList.contains("on") }; })()`));
  check("«Инструкция»: книжка между компасом и ⓘ, окно — 16 глав, глава — абзацы, звучит абзац про кнопку — она подсвечена, «дальше» — следующая", man.row && man.rows === 16 && man.on && man.pars > 2 && JSON.stringify(man.lit) === '["compass-btn"]' && man.unlit
    && man.chapter === 2 && man.next === 3 && man.off, JSON.stringify(man));
  check("раскладка: кнопка открытого барабана — вровень с его центральной кнопкой", !!lay.wheelMid && Math.abs(lay.wheelMid - lay.toggleMid) <= 2, JSON.stringify(lay));
  } // конец «core/ui»
} catch (err) {
  errors.push("проверка прервалась: " + err.message);
}

console.log(report.join("\n"));
if (netFails) console.log(`\nСбоев загрузки с чужих серверов: ${netFails} (не считаются ошибкой)`);
console.log(errors.length ? `\nОшибки (${errors.length}):\n` + errors.map((e) => "  " + e).join("\n") : "\nОшибок нет");
console.log(`Снимки экрана: ${path.relative(process.cwd(), OUT)}`);
ws.close();
chrome.kill();
server.close();
PY?.proc.kill(); // только свой процесс — по нему самому, не по имени
// профиль Chrome — временный: убрать (раньше оставался в Temp после каждого прогона — 56 ГБ за неделю)
await new Promise((r) => (chrome.exitCode !== null ? r() : chrome.once("exit", r)));
for (let i = 0; i < 10; i++) { try { fs.rmSync(profile, { recursive: true, force: true }); break; } catch { await sleep(500); } }
process.exit(errors.length ? 1 : 0);
