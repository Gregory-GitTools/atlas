// Кнопки и приборы карты (как в travel-earth): шкала масштаба по-русски, навигация, компас, звёздное небо.
// Столбик слева внизу, снизу вверх: настройки, компас, навигация —
// MapLibre ставит каждый следующий элемент угла выше предыдущих, поэтому порядок addControl важен.
// Кнопок «+ −» нет (Грегори, 2026-11-02): приближают колёсиком, пальцами, двойным щелчком
import * as settings from "./settings.js";
import { emit, on, current } from "./events.js";
import { countryAt } from "./borders.js";
import { labelLanguage, uiLanguage } from "./labels.js";

// кнопка столбика — полупрозрачная, как лупа и треугольник (класс glass — один на все такие кнопки)
export function addMapButton(map, { title, html, className = "" }) {
  const btn = Object.assign(document.createElement("button"), { type: "button", className: ["btn glass", className].filter(Boolean).join(" "), title, innerHTML: html });
  map.addControl({
    onAdd() {
      const box = Object.assign(document.createElement("div"), { className: "maplibregl-ctrl map-btn" });
      box.append(btn);
      return box;
    },
    onRemove() {},
  }, "bottom-left");
  return btn;
}

// ---------- шкала ----------
// «м»/«км» — из русских подписей карты (locale в app.js)
export function addScale(map, maplibregl) {
  map.addControl(new maplibregl.ScaleControl({ unit: "metric" }), "bottom-left");
  addPlaceCaption(map, maplibregl);
}

// ---------- «Город · Страна» над шкалой ----------
// где центр карты (Грегори 2026-11-21: «названия городов и стран видно на 5 км, а вблизи не видно» — подпись
// города стоит в его центре, страны — только издалека). Город — ближайший к центру из подписей самой карты
// (слой place векторных тайлов, крупный город весомее деревни), страна — по границам (core/borders.js);
// без запросов в интернет, язык — как у подписей карты. Вблизи точка города — за краем загруженных плиток,
// поэтому увиденные места помнятся; дальше радиуса (город 15 км, деревня 3) — только страна
const PLACE_WEIGHT = { city: 3, town: 2, village: 1 };
const PLACE_REACH = { city: 15000, town: 7000, village: 3000 };
function addPlaceCaption(map, maplibregl) {
  const el = Object.assign(document.createElement("div"), { className: "maplibregl-ctrl place-caption" });
  map.addControl({ onAdd: () => el, onRemove() {} }, "bottom-left");
  let key = "", seq = 0;
  const seen = new Map(); // «класс|lng|lat» → { at: LngLat, class, props }
  const cityAt = (code) => {
    const src = map.getStyle()?.layers.find((l) => l["source-layer"] === "place")?.source;
    if (src) for (const f of map.querySourceFeatures(src, { sourceLayer: "place" })) {
      if (!PLACE_WEIGHT[f.properties.class] || f.geometry.type !== "Point") continue;
      const [lng, lat] = f.geometry.coordinates;
      seen.set(`${f.properties.class}|${lng.toFixed(3)}|${lat.toFixed(3)}`, { at: new maplibregl.LngLat(lng, lat), class: f.properties.class, props: f.properties });
    }
    while (seen.size > 5000) seen.delete(seen.keys().next().value);
    if (map.getZoom() < 6) return "";
    const c = map.getCenter();
    let best = null, score = Infinity;
    for (const p of seen.values()) {
      const d = c.distanceTo(p.at);
      if (d < PLACE_REACH[p.class] && d / PLACE_WEIGHT[p.class] < score) { score = d / PLACE_WEIGHT[p.class]; best = p.props; }
    }
    return best ? (code.length === 2 && best[`name:${code}`]) || best.name || "" : "";
  };
  const update = async () => {
    const code = labelLanguage().code, ll = map.getCenter();
    const k = `${code}|${ll.lng.toFixed(4)}|${ll.lat.toFixed(4)}|${map.getZoom().toFixed(1)}`;
    if (k === key) return;
    key = k;
    const mine = ++seq, city = code === "none" ? "" : cityAt(code);
    const country = code === "none" ? null : await countryAt([ll.lng, ll.lat]);
    if (mine !== seq) return;
    let name = country?.name || "";
    if (country && uiLanguage() !== "ru") try { name = new Intl.DisplayNames([uiLanguage()], { type: "region" }).of(country.iso) || name; } catch { /* нет такого кода */ }
    el.textContent = [city, name].filter(Boolean).join(" · ");
    el.hidden = !el.textContent;
  };
  map.on("idle", update);
  on("label-language", () => { key = ""; update(); }, { replay: false });
}

// ---------- навигация («Где я») ----------
// как в Google Maps и Mapy.com: первый щелчок — слежение, карта встаёт на меня (центр значка синий);
// сдвинул карту рукой — она не бегает за мной (центр серый), через 10 секунд сама возвращается
// («пешком и в машине всегда к себе»); щелчок по серому — сразу ко мне, по синему — выключить.
// При запуске не включается никогда. Грегори, 2026-11-03 — где я на экране, по режиму компаса:
//   С (север вверху) — я в центре, карта не крутится;
//   2D — я в центре, стороны света — как повернули (карта не крутится);
//   3D — я в нижней части, карта по ходу движения.
// Режим следует за экраном: наклонил рукой — через 10 с ко мне в 3D, выровнял — через 10 с в центр 2D;
// север вверху — только кнопкой компаса.
// Масштаб и наклон навигация не трогает никогда («нельзя постоянно бороться»); только при включении
// издалека (весь шар) — один перелёт ко мне. Метка и карта движутся плавно, от точки к точке за время
// между замерами GPS (а не прыжками). Направление — курс GPS на ходу, иначе по сдвигу больше 8 м;
// стою — по компасу телефона (если он есть). Во 2D и 3D метка — стрелка, на севере — точка.
// Координаты не уходят никуда: геолокация браузера работает на устройстве; где я — событие «me»
// (линия «Куда идти» в route.js)
const GEO_ZOOM = 16;
const START_M = 100; // шкала (м на 100 px) при включении навигации и начале записи трека (Грегори 2026-12-02: «при старте масштаб 100м», было 50)
const FAR_ZOOM = 10; // дальше — при включении перелёт ко мне
const NAV_MIN_STEP = 8; // м — сдвиг, по которому видно направление
const NAV_TURN = 4; // ° — поворот меньше не трогает карту (GPS дрожит)
const NAV_LOW = 0.25; // я — на четверть экрана ниже середины
// Грегори 2026-12-05 («позиционирование стрелки должно допускать погрешность и инерцию… на машине привязка к
// дороге, не должно быть вращения курсора на месте, если машина стоит… стрелка не должна уходить со своего места
// сама и возвращаться… не должно быть мерцания»): замеры GPS сглаживаются с инерцией (скорость помнится, скачок
// не верится, пока не повторится); на машине стрелка — на пути или дороге, стоя не крутится и не ползёт; карта
// едет одним движением, а стрелка прибита к своему месту на экране — едет вместе с картой
const NAV_STILL = 2; // м/с — на машине медленнее: стою, курс GPS и сдвиги — шум
const DRIVE_SPEED = 6; // м/с (~22 км/ч) — быстрее ходят только на машине: следующие 2 мин — «на машине»
const SNAP_M = 20; // м — ближе к пути (дороге) — стрелка на нём
const RIDE_MS = 10000; // мс — карта едет одним движением; «карта остановилась» (подгрузка слоёв) — не чаще
const CAR_ROADS = new Set(["motorway", "trunk", "primary", "secondary", "tertiary", "minor", "service", "busway"]);
const EARTH_M = (6371008.8 * Math.PI) / 180; // метров в градусе широты
const toM = (a, b) => [(b[0] - a[0]) * EARTH_M * Math.cos((a[1] * Math.PI) / 180), (b[1] - a[1]) * EARTH_M];
const fromM = (a, d) => [a[0] + d[0] / (EARTH_M * Math.cos((a[1] * Math.PI) / 180)), a[1] + d[1] / EARTH_M];

const metersBetween = (a, b) => {
  const k = Math.PI / 180, x = (b[0] - a[0]) * k * Math.cos(((a[1] + b[1]) / 2) * k), y = (b[1] - a[1]) * k;
  return Math.hypot(x, y) * 6371008.8;
};
const bearingBetween = (a, b) => {
  const k = Math.PI / 180, la1 = a[1] * k, la2 = b[1] * k, dl = (b[0] - a[0]) * k;
  return (Math.atan2(Math.sin(dl) * Math.cos(la2), Math.cos(la1) * Math.sin(la2) - Math.sin(la1) * Math.cos(la2) * Math.cos(dl)) / k + 360) % 360;
};
const turnOf = (a, b) => Math.abs(((a - b + 540) % 360) - 180);
const NAV_ICON = `<svg viewBox="0 0 24 24" width="22" height="22"><circle cx="12" cy="12" r="7" fill="none" stroke="currentColor" stroke-width="2"/>
  <path d="M12 1v4M12 19v4M1 12h4M19 12h4" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><circle class="geo-center" cx="12" cy="12" r="3.5"/></svg>`;
// «Позиция» (Грегори 2026-11-21): как карта ведёт меня — нажатия по кругу: весь путь (север вверху, 2D, я — точка)
// → стрелка (3D, шкала 200 м, карта по ходу, я внизу) → свой масштаб и наклон (как поставили рукой). Сдвинул
// карту — позиционирование теряется (кнопка гаснет), нажатие — снова в тот же режим. Поменял масштаб или наклон
// рукой — запоминается, кнопка переходит в «свой». Режим и «свой» помнятся (nav.position, nav.manual)
const POS = ["route", "arrow", "manual"];
const POS_LABEL = { route: "Трек", arrow: "3D", manual: "Свой" };
const POS_TITLE = { route: "весь путь, север вверху", arrow: "3D по ходу движения, шкала 200 м", manual: "свой масштаб и наклон" };
const ARROW_M = 200; // шкала (м на 100 px) у стрелки — видны дома
// масштаб, при котором шкала — m метров на 100 px
const zoomFor = (m, lat) => Math.log2((100 * 40075016.686 * Math.cos((lat * Math.PI) / 180)) / (512 * m));
const POS_ICON = `<svg class="pos-icon" viewBox="0 0 24 24" width="22" height="22"><path d="M12 2l7 18-7-4-7 4z" fill="currentColor"/></svg>`;
const CHEVRON = `<svg class="geo-chevron" viewBox="0 0 40 40" width="40" height="40"><path d="M20 3l13 32-13-7-13 7z" fill="#1a73e8" stroke="#fff" stroke-width="3" stroke-linejoin="round"/></svg>`;

// экран не гаснет, пока включена навигация (Грегори 2026-12-05: «нужно устранить засыпание экрана»): в браузере —
// Wake Lock (он снимается, когда страницу свернули, — вернулись, снова); в приложении Android WebView его не умеет —
// оболочка держит экран сама (AtlasApp.keepAwake, приложение 1.33)
let lock = null, wantAwake = false;
const holdScreen = async () => {
  if (!wantAwake || lock || document.visibilityState !== "visible" || !navigator.wakeLock) return;
  try { lock = await navigator.wakeLock.request("screen"); lock.addEventListener("release", () => { lock = null; }); } catch { lock = null; }
  if (!wantAwake) { lock?.release(); lock = null; }
};
document.addEventListener("visibilitychange", holdScreen);
const awake = (on) => {
  wantAwake = on;
  try { window.AtlasApp?.keepAwake?.(on); } catch { /* старое приложение */ }
  if (on) holdScreen(); else { lock?.release(); lock = null; }
};
// для проверки
window.atlasAwake = () => ({ want: wantAwake, lock: !!lock });

export function addGeolocate(map, maplibregl, status) {
  let watch = null, follow = false, position = null, shownPos = null, marker = null, btn;
  let heading = null, moveHeading = null, anchor = null, lastFix = 0, lastSpeed = 0, first = true, anim = 0, back = null;
  // сглаживание: est — где я по замерам с инерцией { p, v (м/с, восток и север), t, fixT, odd (скачков подряд) };
  // raw — последний замер (повторяется, пока стрелка его не догонит); driveUntil — до каких пор «на машине»
  let est = null, raw = null, again = 0, againN = 0, driveUntil = 0, routeWay = null, along = null;
  let meAt = 0, meLater = 0;
  // запасной замер (сеть, Wi-Fi) и подсказка, если долго нет ни одного (Грегори 2026-11-18: «на магнитоле после
  // включения геолокации не видно моё местоположение» — раньше без замера было тихо)
  let rough = null, lastPrecise = 0, hint = 0, said = false;
  const SEARCH = "Ищу, где вы… Если долго — проверьте, что на устройстве включено местоположение (GPS) и программе оно разрешено";
  // приложение Android даёт GPS напрямую (AtlasGps в MainActivity, Грегори 2026-11-19: «магнитола не определяет
  // локацию» — геолокация окна идёт через службы Google, на магнитоле их может не быть) и видит спутники
  const nat = () => window.AtlasGps;
  let skyTimer = 0;
  const skyText = () => {
    let g;
    try { g = JSON.parse(nat().info()); } catch { return SEARCH; }
    if (!g.allowed) return "Нет доступа к местоположению — разрешите его программе в настройках устройства";
    if (!g.hasGps) return "У этого устройства нет приёмника GPS — место только примерно, по сети";
    if (!g.gps) return "На устройстве выключено местоположение (GPS) — включите его в настройках";
    if (!g.sats) return "Ищу спутники: пока не видно ни одного. Под крышей и в гараже их нет. Если и на открытом месте 0 — проверьте антенну GPS магнитолы";
    return `Ищу спутники: видно ${g.sats}, для замера годится ${g.used} (нужно 4). На открытом месте быстрее`;
  };
  // открыта карточка пути — карта за мной не ходит: на экране весь путь (Грегори 2026-11-06: «не
  // позиционируем моё положение при открытой карточке; закрыли — сразу ко мне, без задержки»)
  let hold = false, tilting = false, handZoom = false, wantM = null;
  let pos = POS.includes(settings.get("nav.position")) ? settings.get("nav.position") : "arrow", enter = false, viewSave = false, posEntered = false;
  const manual = () => settings.get("nav.manual", {});
  const setPos = (p) => { pos = p; settings.set("nav.position", p); };

  const courseUp = () => compassMode === "3d";
  const low = () => compassMode === "3d";
  let wasOn = null;
  const update = () => {
    // навигация включена или выключена — событие nav (кнопка «Навигация» в барабане — её индикатор)
    if (wasOn !== (watch !== null)) { wasOn = watch !== null; emit("nav", { on: wasOn }); awake(wasOn); }
    btn.classList.toggle("on", watch !== null);
    btn.classList.toggle("follow", watch !== null && follow);
    btn.title = watch === null ? "Навигация" : !follow ? "Навигация: снова ко мне" : "Навигация — щелчок выключит";
    posBtn.classList.toggle("on", watch !== null && follow);
    posBtn.dataset.mode = pos;
    posBtn.querySelector(".pos-mode").textContent = POS_LABEL[pos];
    posBtn.title = watch !== null && follow ? `Позиция: ${POS_TITLE[pos]}. Щелчок — ${POS_TITLE[POS[(POS.indexOf(pos) + 1) % POS.length]]}`
      : `Позиция: ко мне — ${POS_TITLE[pos]}`;
    if (!marker) return;
    const el = marker.getElement();
    el.classList.toggle("moving", heading !== null);
    el.classList.toggle("chevron", heading !== null && compassMode !== "north");
    if (heading !== null) marker.setRotation(heading);
  };
  // карта ко мне: только центр (и поворот по ходу в 3D) — масштаб и наклон не трогаем; при начале навигации —
  // всегда 3D (Грегори 2026-11-10: «ставим курсор на начальную точку только в момент начала навигации и
  // первый раз переключаем в 3D»), дальше наклон — как поставили
  const center = (duration = 800) => {
    // масштаб меняют рукой — замер GPS не перебивает (Грегори 2026-11-22: при записи трека не приближалось до 50 м:
    // easeTo каждую секунду возвращал прежний масштаб); отпустили — moveend снова центрирует
    if (!position || compassTurning || hold || tilting || handZoom) return;
    // навигация включилась или запись трека началась — один раз перелёт ко мне со шкалой wantM, как к найденному
    // месту (Грегори 2026-11-22: «после начала записи приближения 50 м не даёт… по аналогии с найденным местом»;
    // 2026-12-01: «зуммирование при включении геолокации как при включении трекера… до 50 м разовое, только при
    // старте»); навигация только что включилась — ещё и 3D, я внизу, как было
    if (wantM) {
      // шкала внизу берёт круглое число не больше 100 точек: ровно 100 м на 100 точек она показывала «50 м»
      // (Грегори 2026-12-02: «сделай первый зум 100 м») — берём с запасом, середину между 100 и 200
      const zoom = zoomFor(wantM * 1.4, position[1]);
      const tilt = first ? { pitch: TILT } : {}; // на 100 м наклон можно всегда
      wantM = null; enter = false; first = false;
      map.flyTo({ center: position, zoom, ...tilt, offset: [0, low() || tilt.pitch ? Math.round(innerHeight * NAV_LOW) : 0], duration: 1500 }, { navFollow: true });
      tilting = true;
      map.once("moveend", () => { tilting = false; });
      return;
    }
    if (enter) { enterPos(); return; }
    // весь путь: карта стоит, пока я на экране; ушёл за край — путь заново (пути нет — за мной, как обычно)
    if (pos === "route" && posEntered) {
      const p = map.project(position), c = map.getContainer();
      if (!(p.x > 20 && p.y > 20 && p.x < c.clientWidth - 20 && p.y < c.clientHeight - 20)) enterPos();
      return;
    }
    const tilt = first && map.getMaxPitch() >= 5 ? { pitch: Math.min(TILT, map.getMaxPitch()) } : {};
    const offset = [0, low() || tilt.pitch ? Math.round(innerHeight * NAV_LOW) : 0];
    const bearing = compassMode === "north" ? { bearing: 0 } : courseUp() && moveHeading !== null ? { bearing: moveHeading } : {};
    // navFollow — окна на карте от этого не закрываются (Грегори 2026-11-04: «окно Сюда постоянно сбрасывается»)
    if (first && map.getZoom() < FAR_ZOOM) map.flyTo({ center: position, zoom: GEO_ZOOM, offset, ...bearing, ...tilt, duration: 3000 }, { navFollow: true });
    else if (tilt.pitch) map.easeTo({ center: position, offset, ...bearing, ...tilt, duration: 1000 }, { navFollow: true });
    else {
      // стрелка уже на своём месте экрана — дальше она прибита к нему и едет с картой (ride), а движения карты
      // сцеплены в одно (easeId): без остановок и рывков между замерами, «карта остановилась» — раз в RIDE_MS
      const c = map.project(map.getCenter()), pin = map.unproject([c.x + offset[0], c.y + offset[1]]).toArray();
      const ride = !!shownPos && metersBetween(pin, shownPos) < 10;
      if (ride) cancelAnimationFrame(anim);
      // чуть дольше промежутка между замерами — следующий подхватит движение раньше, чем карта встанет
      map.easeTo({ center: position, offset, ...bearing, duration: ride ? duration * 1.15 : duration, easing: (t) => t,
        ...(ride ? { easeId: `nav-${Math.floor(Date.now() / RIDE_MS)}` } : {}) }, { navFollow: true, ...(ride ? { ride: offset[1] } : {}) });
    }
    first = false;
    // пока карта наклоняется, замеры GPS её не перебивают
    if (tilt.pitch) { tilting = true; map.once("moveend", () => { tilting = false; }); }
  };
  // вход в режим «Позиции»: сперва компас (С для пути, свой для «своего»), докрутит — center() снова
  const enterPos = () => {
    const m = manual();
    const want = pos === "route" ? "north" : pos === "manual" && m.mode !== "3d" ? m.mode : null;
    if (want && compassMode !== want && compassSet?.(want)) return;
    enter = false; first = false; posEntered = true;
    const lowOff = (p) => [0, p > 5 ? Math.round(innerHeight * NAV_LOW) : 0];
    if (pos === "route") {
      const req = { me: position, done: false };
      emit("route-fit-me", req);
      posEntered = req.done; // пути нет — просто за мной, север вверху
      if (!req.done) map.easeTo({ center: position, bearing: 0, pitch: 0, offset: [0, 0], duration: 800 }, { navFollow: true });
    } else if (pos === "arrow") {
      const zoom = zoomFor(ARROW_M, position[1]);
      map.easeTo({ center: position, zoom, pitch: TILT, bearing: moveHeading ?? map.getBearing(), offset: lowOff(TILT), duration: 1200 }, { navFollow: true });
    } else {
      const pitch = m.pitch ?? map.getPitch();
      map.easeTo({ center: position, zoom: m.zoom ?? map.getZoom(), pitch, offset: lowOff(pitch),
        ...(pitch > 5 && moveHeading !== null ? { bearing: moveHeading } : {}), duration: 1200 }, { navFollow: true });
    }
    tilting = true;
    map.once("moveend", () => { tilting = false; });
  };
  // где я — для «Куда идти» (route.js): не чаще раза в 150 мс — путь перерисовывается по каждому сообщению, а
  // каждый кадр (60 раз в секунду) — это мерцание и нагрузка на телефон
  const tellMe = (now = false) => {
    if (!shownPos) return;
    if (!now && performance.now() - meAt < 150) { meLater ||= setTimeout(() => { meLater = 0; tellMe(true); }, 150); return; }
    clearTimeout(meLater); meLater = 0;
    meAt = performance.now();
    emit("me", { lngLat: shownPos });
  };
  // метка — плавно от прежней точки к новой (когда карта за мной не едет)
  const glide = (to, duration) => {
    cancelAnimationFrame(anim);
    const from = shownPos || to, t0 = performance.now();
    const step = (now) => {
      const k = Math.min(1, (now - t0) / duration);
      shownPos = [from[0] + (to[0] - from[0]) * k, from[1] + (to[1] - from[1]) * k];
      marker?.setLngLat(shownPos);
      tellMe(k === 1);
      if (k < 1) anim = requestAnimationFrame(step);
    };
    anim = requestAnimationFrame(step);
  };
  // карта едет за мной — стрелка на своём месте экрана (там, куда карта ставит меня), ни на точку в сторону
  map.on("move", (e) => {
    if (e.ride === undefined || !marker || !follow) return;
    const c = map.project(map.getCenter());
    shownPos = map.unproject([c.x, c.y + e.ride]).toArray();
    marker.setLngLat(shownPos);
    tellMe();
  });
  const driving = () => routeWay === "car" || Date.now() < driveUntil;
  // сглаживание замера (фильтр α-β): ждём, где буду по прежней скорости, и сдвигаемся к замеру тем меньше, чем
  // он грубее; скачок дальше, чем могло унести, — почти не верим, пока не повторится трижды
  const smooth = (p, acc, speed, gpsH, t, fresh) => {
    if (!est) { est = { p, v: [0, 0], t, fixT: t, odd: 0 }; return p; }
    const dt = Math.min(3, Math.max(0.05, (t - est.t) / 1000)), sinceFix = Math.min(5, (t - est.fixT) / 1000);
    const pred = fromM(est.p, [est.v[0] * dt, est.v[1] * dt]), r = toM(pred, p), miss = Math.hypot(r[0], r[1]);
    const a = Math.max(3, acc || 10);
    est.t = t;
    if (fresh) est.fixT = t;
    if (miss > Math.max(5 * a, 40) + 12 * sinceFix) {
      if (++est.odd < 3) { est.p = fromM(pred, [r[0] * 0.1, r[1] * 0.1]); return est.p; }
      est = { p, v: [0, 0], t, fixT: t, odd: 0 };
      return p;
    }
    est.odd = 0;
    // на машине стою — стрелка не ползёт за дрожью GPS
    const still = Number.isFinite(speed) && speed < 0.5;
    const alpha = Math.min(0.7, Math.max(0.25, 8 / (a + 4))) * (still && driving() ? 0.3 : 1), beta = (alpha * alpha) / (2 - alpha) / 2;
    est.p = fromM(pred, [r[0] * alpha, r[1] * alpha]);
    est.v = [est.v[0] + (beta * r[0]) / dt, est.v[1] + (beta * r[1]) / dt];
    // скорость и курс GPS точнее, чем по сдвигам; GPS молчит (повтор прежнего замера) — значит, едва движусь
    if (still) est.v = [0, 0];
    else if (!fresh) est.v = [est.v[0] / 2, est.v[1] / 2];
    else if (fresh && speed > 0.5 && Number.isFinite(gpsH)) {
      const h = (gpsH * Math.PI) / 180;
      est.v = [(est.v[0] + Math.sin(h) * speed) / 2, (est.v[1] + Math.cos(h) * speed) / 2];
    }
    const s = Math.hypot(est.v[0], est.v[1]);
    if (s > 70) est.v = [(est.v[0] * 70) / s, (est.v[1] * 70) / s];
    return est.p;
  };
  // дорога под машиной (её нарисованные линии рядом): ближайшая, что идёт куда и я; null — нет такой
  let roadIds = null;
  map.on("styledata", () => { roadIds = null; });
  const roadSnap = (p, h) => {
    roadIds ??= (map.getStyle()?.layers || []).filter((l) => l["source-layer"] === "transportation" && l.type === "line").map((l) => l.id);
    if (!roadIds.length) return null;
    const c = map.project(p), R = 30;
    let feats;
    try { feats = map.queryRenderedFeatures([[c.x - R, c.y - R], [c.x + R, c.y + R]], { layers: roadIds }); } catch { return null; }
    let best = null;
    for (const f of feats) {
      if (!CAR_ROADS.has(f.properties?.class)) continue;
      const g = f.geometry, lines = g.type === "LineString" ? [g.coordinates] : g.type === "MultiLineString" ? g.coordinates : [];
      for (const l of lines) for (let i = 1; i < l.length; i++) {
        const a = toM(p, l[i - 1]), b = toM(p, l[i]), dx = b[0] - a[0], dy = b[1] - a[1], len = dx * dx + dy * dy;
        const t = len ? Math.max(0, Math.min(1, -(a[0] * dx + a[1] * dy) / len)) : 0, d = Math.hypot(a[0] + t * dx, a[1] + t * dy);
        if (d > SNAP_M || (best && d >= best.d)) continue;
        let dir = bearingBetween(l[i - 1], l[i]);
        if (h !== null && turnOf(dir, h) > 90) dir = (dir + 180) % 360; // по дороге — в любую сторону
        if (h !== null && turnOf(dir, h) > 35) continue;
        best = { d, at: fromM(p, [a[0] + t * dx, a[1] + t * dy]), bearing: dir };
      }
    }
    return best;
  };
  // на машине — на пути «Куда идти» (route.js отвечает), нет пути рядом — на дороге
  const snap = (p, h) => {
    if (!driving()) return null;
    const req = { at: p, max: SNAP_M, out: null };
    emit("nav-snap", req);
    if (req.out && (h === null || turnOf(req.out.bearing, h) < 60)) return req.out;
    return roadSnap(p, h);
  };
  // направление движения: курс GPS на ходу, иначе по сдвигу; поворот меньше NAV_TURN — не считается; на машине
  // стою — не крутится вовсе; на дороге — её направление (не дрожит)
  const course = (pos, p, speed) => {
    const gps = pos.coords.heading, still = driving() && speed < NAV_STILL;
    let h = null;
    if (Number.isFinite(gps) && pos.coords.speed > (driving() ? NAV_STILL : 0.7)) { h = gps; anchor = p; }
    else if (!anchor) anchor = p;
    else if (!still && metersBetween(anchor, p) > NAV_MIN_STEP) { h = bearingBetween(anchor, p); anchor = p; }
    if (h !== null && along !== null && turnOf(along, h) < 45) h = along;
    if (h === null) return;
    if (moveHeading === null || turnOf(h, moveHeading) >= NAV_TURN) moveHeading = h;
    heading = moveHeading;
  };
  // компас телефона — стрелка, пока стою (карту по нему не крутим); в машине — нет: железо кузова сбивает его,
  // стрелка крутилась на месте
  const onCompass = (e) => {
    const h = e.webkitCompassHeading ?? (e.absolute && e.alpha != null ? (360 - e.alpha) % 360 : null);
    if (h == null || watch === null || lastSpeed > 0.7 || driving()) return;
    if (heading !== null && turnOf(h, heading) < NAV_TURN) return;
    heading = h;
    update();
  };
  const listenCompass = async () => {
    try { if (typeof DeviceOrientationEvent?.requestPermission === "function") await DeviceOrientationEvent.requestPermission(); } catch { return; }
    addEventListener("deviceorientationabsolute", onCompass);
    addEventListener("deviceorientation", onCompass);
  };

  const start = () => {
    if (!navigator.geolocation) { status("Этот браузер не умеет определять местоположение"); return; }
    follow = true;
    first = true;
    listenCompass();
    const onFix = (pos, precise) => {
      if (watch === null) return;
      const now = Date.now();
      // грубый замер не перебивает точный (точный был за последние 5 с)
      if (precise) lastPrecise = now; else if (now - lastPrecise < 5000) return;
      clearTimeout(hint); clearTimeout(skyTimer);
      if (said) { said = false; status(""); }
      raw = pos; againN = 0;
      step(pos, true);
    };
    // замер (fresh) или повтор прежнего: GPS стоя молчит — стрелка всё равно догоняет последний замер
    const step = (pos, fresh) => {
      const now = Date.now();
      clearTimeout(again);
      const gap = lastFix ? Math.min(1500, Math.max(300, now - lastFix)) : 0;
      lastFix = now;
      if (fresh) lastSpeed = pos.coords.speed || 0;
      const rawP = [pos.coords.longitude, pos.coords.latitude];
      let p = smooth(rawP, pos.coords.accuracy, fresh ? pos.coords.speed : null, pos.coords.heading, now, fresh);
      const speed = Number.isFinite(pos.coords.speed) && fresh ? pos.coords.speed : est ? Math.hypot(est.v[0], est.v[1]) : 0;
      if (fresh && pos.coords.speed > DRIVE_SPEED) driveUntil = now + 120000; // скорость GPS: прикидка по скачкам врёт
      const sn = snap(p, Number.isFinite(pos.coords.heading) && pos.coords.speed > NAV_STILL ? pos.coords.heading : moveHeading);
      along = sn ? sn.bearing : null;
      if (sn) p = sn.at;
      course(pos, p, speed);
      // карта и стрелка приходят туда, где я буду к следующему замеру, — не отстают на секунду; только по скорости,
      // которую сообщил GPS (прикидка по скачкам проскакивала вперёд, и стрелка возвращалась)
      if (gap && est && fresh && pos.coords.speed > NAV_STILL && !sn) p = fromM(p, [(est.v[0] * gap) / 1000, (est.v[1] * gap) / 1000]);
      position = p;
      // стрелка ещё не догнала замер — повторить через секунду (не больше 6 раз подряд)
      if (est && againN < 6 && (metersBetween(est.p, rawP) > 1 || Math.hypot(est.v[0], est.v[1]) > 0.3)) {
        again = setTimeout(() => { if (watch !== null && raw) { againN++; step(raw, false); } }, 1000);
      }
      if (!marker) {
        const el = Object.assign(document.createElement("div"), { className: "geo-dot", innerHTML: CHEVRON });
        el.append(Object.assign(document.createElement("div"), { className: "geo-arrow" }));
        marker = new maplibregl.Marker({ element: el, rotationAlignment: "map", pitchAlignment: "map" }).setLngLat(position).addTo(map);
        shownPos = position;
      }
      if (gap) glide(position, gap); else { marker.setLngLat((shownPos = position)); emit("me", { lngLat: position }); }
      update();
      if (follow) center(gap || 800);
    };
    // запрет — выключить совсем, иначе спрашивали бы при каждом запуске; остальное (ещё ищет спутники,
    // замер не успел) — молча: при начале навигации сообщений не надо (Грегори 2026-11-06)
    const onErr = (err) => { if (err.code === err.PERMISSION_DENIED) { stop(); status("Нет доступа к местоположению — разрешите его программе"); } };
    watch = navigator.geolocation.watchPosition((pos) => onFix(pos, true), onErr, { enableHighAccuracy: true, maximumAge: 1000 });
    if (nat()) {
      window.atlasNativeFix = (f) => onFix({ coords: { latitude: f.lat, longitude: f.lon, accuracy: f.acc, altitude: f.alt, heading: f.heading, speed: f.speed }, timestamp: f.t }, f.precise);
      try { nat().start(); } catch { /* старое приложение */ }
    }
    // 10 с без замера — подсказка и замер попроще (по сети): без спутников (гараж, магнитола без антенны)
    // точка хоть примерно; спутники нашлись — снова точная
    hint = setTimeout(() => {
      if (watch === null || lastFix) return;
      said = true;
      if (nat()) {
        try { nat().start(); } catch { /* */ } // разрешение могли дать только что
        const tell = () => { if (watch !== null && !lastFix) { status(skyText()); skyTimer = setTimeout(tell, 3000); } };
        tell();
      } else status(SEARCH);
      rough = navigator.geolocation.watchPosition((pos) => onFix(pos, false), () => {}, { enableHighAccuracy: false, maximumAge: 60000 });
    }, 10000);
    update();
  };
  const stop = () => {
    if (watch !== null) navigator.geolocation.clearWatch(watch);
    if (rough !== null) navigator.geolocation.clearWatch(rough);
    clearTimeout(hint); clearTimeout(skyTimer);
    if (nat()) { try { nat().stop(); } catch { /* */ } window.atlasNativeFix = null; }
    if (said) { said = false; status(""); }
    rough = null; lastPrecise = 0;
    enter = false; posEntered = false; wantM = null;
    watch = null; follow = false; position = shownPos = null; heading = moveHeading = null; anchor = null; lastFix = 0;
    clearTimeout(again); clearTimeout(meLater); meLater = 0; est = raw = along = null; driveUntil = 0;
    cancelAnimationFrame(anim);
    clearTimeout(back); back = null;
    removeEventListener("deviceorientationabsolute", onCompass);
    removeEventListener("deviceorientation", onCompass);
    marker?.remove(); marker = null;
    emit("me", null);
    update();
  };

  // путь на машине — «на машине» сразу, не дожидаясь скорости
  on("route", (r) => { routeWay = r?.route?.way || null; });

  // «Позиция» — под «Навигацией» (MapLibre ставит каждую следующую кнопку угла над прежней)
  const posBtn = addMapButton(map, { title: "Позиция", className: "pos-btn", html: `${POS_ICON}<span class="pos-mode"></span>` });
  btn = addMapButton(map, { title: "Навигация", className: "geo-btn", html: NAV_ICON });
  // навигация включает и выключает «я на карте»; выключить при пути — с вопросом: уберётся и путь (Грегори
  // 2026-11-21: «есть риск потери маршрута»; пути нет — без вопроса)
  btn.addEventListener("click", () => {
    if (watch === null) { wantM = START_M; start(); }
    else if (!follow) { clearTimeout(back); back = null; follow = true; update(); center(); }
    else if (!current("route")?.target || confirm("Выключить навигацию? Путь уберётся с карты (он останется в списке «Куда»).")) stop();
  });
  // ко мне в режиме p: карточка пути открыта — свернуть (карта за мной при ней не ходит)
  const goPos = (p) => {
    setPos(p);
    clearTimeout(back); back = null;
    if (watch === null) { start(); enter = true; update(); return; }
    follow = true; enter = true;
    update();
    if (current("route-card")?.open) emit("route-card-toggle"); else center();
  };
  posBtn.addEventListener("click", () => goPos(watch !== null && follow && !hold ? POS[(POS.indexOf(pos) + 1) % POS.length] : pos));
  // стрелка пути в барабане и в карточке — «стрелка» (3D, 200 м)
  on("nav-position", ({ mode }) => goPos(mode), { replay: false });

  // сдвинул, повернул или наклонил карту рукой — она больше не бегает за мной и сама не возвращается
  // (Грегори 2026-11-10: автоматическое возвращение спорило со щелчками по точкам маршрута); ко мне —
  // кнопкой «Навигация» или закрыв карточку пути
  // и при открытой карточке пути, списке точек или строке поиска (hold) — иначе, когда они закрывались, карта
  // прыгала обратно ко мне (Грегори 2026-12-02: «сдвиг в режиме навигации должен отпускать точку привязки, не
  // выключая навигацию, в любом режиме»)
  const userMove = (e) => {
    if (!e.originalEvent || watch === null) return;
    if (e.originalEvent.touches?.length > 1) return; // два пальца — масштаб и наклон, не сдвиг
    if (follow) { follow = false; update(); }
  };
  map.on("dragstart", userMove);
  map.on("rotatestart", userMove);
  // масштаб или наклон рукой — позиция остаётся, режим «свой», что поставили — помнится
  const userView = (e) => {
    if (!e.originalEvent || watch === null || hold || !follow) return;
    if (pos !== "manual") { setPos("manual"); update(); }
    enter = false;
    viewSave = true;
  };
  map.on("zoomstart", userView);
  // масштаб меняют рукой (щипок, колёсико) — до конца жеста центр не трогаем (см. center)
  map.on("zoomstart", (e) => { if (e.originalEvent) handZoom = true; });
  map.on("zoomend", () => { handZoom = false; });
  map.on("pitchstart", userView);
  map.on("moveend", () => {
    if (!viewSave) return;
    viewSave = false;
    settings.set("nav.manual", { zoom: Math.round(map.getZoom() * 10) / 10, pitch: Math.round(map.getPitch()), mode: map.getPitch() > 5 ? "3d" : compassMode === "north" ? "north" : "2d" });
    if (follow) setTimeout(center);
  });
  // показали что-то на карте (точку маршрута) — карта за мной не идёт
  on("nav-look", () => { if (watch !== null && follow) { follow = false; update(); } }, { replay: false });
  on("nav-hold", ({ hold: h }) => {
    if (hold === !!h) return;
    hold = !!h;
    clearTimeout(back); back = null;
    // карточку закрыли — сразу ко мне, если карту за это время не сдвигали рукой и не смотрели на найденное
    if (!hold && watch !== null && follow) { update(); center(); }
  }, { replay: false });
  // сменили режим компаса — я в центре или внизу; ждём, пока компас докрутит карту
  modeWatchers.add(() => {
    update();
    if (follow && position) map.once("moveend", () => follow && setTimeout(center));
  });
  // включить или выключить из раздела «Навигация»
  // zoomM — ещё и ко мне со шкалой zoomM м (запись трека)
  on("nav-switch", ({ on: want, zoomM }) => {
    if (want) wantM = zoomM || (watch === null ? START_M : null);
    if (want && watch === null) start();
    else if (!want && watch !== null) stop();
    else if (want && zoomM) { clearTimeout(back); back = null; follow = true; update(); center(); }
  }, { replay: false });
  // при запуске навигация не включается никогда, даже если была включена при закрытии (Грегори 2026-11-05:
  // «загрузка идёт, ничего не происходит, а кнопка включена — дезориентирует»)
  settings.set("geolocate", null);
  update();
  // для проверки
  return { state: () => ({ on: watch !== null, follow, hold, mode: compassMode, heading, position, shown: shownPos, pos, driving: driving() }) };
}

// ---------- наклон: тонкая полоска космоса, на 100 км — 2D ----------
// Грегори, 2026-11-02: при отдалении полоска космоса над горизонтом не должна расти — наклон сам
// уменьшается так, что космоса над горизонтом около 8 % высоты экрана; на шкале «100 км» карта
// ложится в 2D (за один шаг масштаба наклон уходит в 0). Обратно при приближении наклон не возвращается —
// наклонить можно снова (компас, правая кнопка мыши, два пальца).
// Наибольший наклон по масштабу — замер полоски космоса в Chrome (MapLibre 6.16, глобус, 2026-11-02);
// масштаб — метры в точке, поэтому одинаково на экваторе и на севере
export const MAX_PITCH = 75;
const SPACE_PITCH = [[5, 45], [6, 53], [7, 59], [8, 64], [9, 67], [10, 69], [10.5, 72], [11, MAX_PITCH]]; // [масштаб, наклон]
const FLAT_M = 1000; // метров в точке: 100 px шкалы = 100 км — дальше только 2D

export function tiltLimit(map) {
  const m = (40075016.686 * Math.cos((map.getCenter().lat * Math.PI) / 180)) / (512 * 2 ** map.getZoom());
  const z = Math.log2(40075016.686 / (512 * m)); // «масштаб»: как зум на экваторе
  const i = SPACE_PITCH.findIndex(([zz]) => zz > z);
  const [[z0, p0], [z1, p1]] = i < 0 ? [SPACE_PITCH.at(-1), SPACE_PITCH.at(-1)] : i === 0 ? [SPACE_PITCH[0], SPACE_PITCH[0]] : [SPACE_PITCH[i - 1], SPACE_PITCH[i]];
  const pitch = z1 === z0 ? p0 : p0 + ((p1 - p0) * (z - z0)) / (z1 - z0);
  const flat = Math.min(1, Math.max(0, z - Math.log2(40075016.686 / (512 * FLAT_M))));
  return Math.round(pitch * flat * 10) / 10;
}

// пределу наклона — следовать за масштабом; лишний наклон MapLibre убирает сразу, не прерывая движения карты
function keepTilt(map) {
  const update = () => { const l = tiltLimit(map); if (l !== map.getMaxPitch()) map.setMaxPitch(l); };
  map.on("move", update);
  map.on("load", update);
  update();
}

// ---------- компас: 3D · Север · 2D ----------
// Грегори, 2026-11-02: три режима по кругу, щелчок — следующий:
//   3D — карта наклонена (с навигацией — карта по ходу движения);
//   Север — 2D по сторонам света: север вверху, повернуть карту нельзя;
//   2D — свободно: поворачивайте как удобно (правая кнопка мыши, два пальца).
// Стрелка поворачивается вместе с картой и ложится при наклоне; под ней — режим. Наклонили или выпрямили
// карту рукой — режим следует за ней (Грегори, 2026-11-03: «один раз нажал компас и дальше следим за
// экраном»: наклонил — 3D, выровнял — 2D; север вверху — только кнопкой).
// Издалека (шкала 100 км и дальше) 3D нет — режим пропускается
const TILT = 60;
const LABEL = { "3d": "3D", north: "С", "2d": "2D" };
// режим компаса — и для навигации (где на экране я и крутится ли карта)
let compassMode = "2d";
let compassTurning = false; // компас докручивает карту — навигация не перебивает (ко мне — после)
let compassSet = null; // режим компаса из «Позиции»: true — карта поворачивается, дождаться
const modeWatchers = new Set();
const TITLE = { "3d": "3D — наклон; с навигацией карта по ходу движения", north: "Север вверху, карта не поворачивается", "2d": "2D — карту можно поворачивать" };

export function addCompass(map) {
  const btn = addMapButton(map, { className: "compass-btn",
    html: `<svg class="compass-needle" viewBox="0 0 24 24" width="20" height="20"><path d="M12 2l4 10h-8z" fill="#e53935"/><path d="M12 22l-4-10h8z" fill="currentColor"/></svg><span class="compass-mode"></span>` });
  const needle = btn.querySelector(".compass-needle"), label = btn.querySelector(".compass-mode");
  let mode = map.getPitch() > 5 ? "3d" : settings.get("compass.mode") === "north" ? "north" : "2d";
  const lockRotate = (lock) => {
    if (lock) { map.dragRotate.disable(); map.touchZoomRotate.disableRotation(); map.keyboard.disableRotation(); }
    else { map.dragRotate.enable(); map.touchZoomRotate.enableRotation(); map.keyboard.enableRotation(); }
  };
  const next = () => (mode === "3d" ? "north" : mode === "north" ? "2d" : map.getMaxPitch() < 5 ? "north" : "3d");
  const update = () => {
    if (compassMode !== mode) { compassMode = mode; for (const f of modeWatchers) f(mode); emit("compass-mode", { mode }); }
    needle.style.transform = `rotateX(${map.getPitch()}deg) rotate(${-map.getBearing()}deg)`;
    label.textContent = LABEL[mode];
    btn.title = `${TITLE[mode]}. Щелчок — ${TITLE[next()].split(" — ")[0].split(",")[0].toLowerCase()}`;
    btn.dataset.mode = mode;
  };
  const set = (m) => {
    mode = m;
    settings.set("compass.mode", m === "north" ? "north" : null);
    // наклон тоже поворачивается правой кнопкой — в режиме «Север» её нет, наклон — щелчком по компасу
    lockRotate(m === "north");
    compassTurning = true;
    if (m === "3d") map.easeTo({ pitch: TILT, duration: 1000 });
    else map.easeTo({ pitch: 0, ...(m === "north" && { bearing: 0 }), duration: 1000 });
    // после easeTo: прерванное им движение тоже заканчивается moveend
    map.once("moveend", () => { compassTurning = false; });
    update();
  };
  btn.addEventListener("click", () => set(next()));
  compassSet = (m) => { if (m === mode) return false; set(m); return true; };
  // наклонили рукой — 3D; выпрямили рукой (или карта легла сама при отдалении) — свободный 2D
  map.on("moveend", () => {
    const tilted = map.getPitch() > 5;
    if (tilted === (mode === "3d")) return;
    mode = tilted ? "3d" : "2d";
    settings.set("compass.mode", null);
    lockRotate(false);
    update();
  });
  keepTilt(map);
  lockRotate(mode === "north");
  map.on("move", update);
  update();
  return { mode: () => mode };
}

// ---------- звёздное небо ----------
// Вокруг глобуса холст MapLibre прозрачный, под ним — холст со звёздами. Звёзды лежат на небесной
// сфере вокруг Земли, и камера смотрит на них из той же точки, что и на глобус (центр, поворот,
// наклон), поэтому небо вращается вместе с шаром как одно целое (плоский фон Грегори отверг).
// 12 000 звёзд разных цветов, мерцают; ~30 кадров в секунду, при движении карты — каждый кадр.
// Тем, кто просит меньше движения (настройка системы), — без мерцания
const STAR_COUNT = 12000;
const FOV = 36.87; // угол обзора камеры MapLibre по вертикали
const TINTS = ["255,255,255", "255,255,255", "190,210,255", "160,190,255", "255,240,200", "255,215,160", "255,180,140", "255,160,160"];

export function addStars(map) {
  const canvas = Object.assign(document.createElement("canvas"), { className: "stars" });
  document.body.prepend(canvas);
  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  const stars = Array.from({ length: STAR_COUNT }, () => {
    const z = Math.random() * 2 - 1, a = Math.random() * Math.PI * 2, r = Math.sqrt(1 - z * z);
    const bright = Math.random() ** 3; // большинство тусклые и мелкие, редкие — яркие
    return { x: r * Math.cos(a), y: r * Math.sin(a), z, size: 0.8 + bright * 2.2, alpha: 0.3 + bright * 0.7,
      tint: TINTS[Math.floor(Math.random() * TINTS.length)], speed: 0.6 + Math.random() * 2.4, phase: Math.random() * Math.PI * 2 };
  });
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const mix = (a, ka, b, kb) => [a[0] * ka + b[0] * kb, a[1] * ka + b[1] * kb, a[2] * ka + b[2] * kb];

  const draw = () => {
    const dpr = devicePixelRatio || 1, w = innerWidth, h = innerHeight;
    if (canvas.width !== w * dpr || canvas.height !== h * dpr) { canvas.width = w * dpr; canvas.height = h * dpr; }
    const ctx = canvas.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const rad = Math.PI / 180;
    const { lng, lat } = map.getCenter();
    const bearing = map.getBearing() * rad, pitch = map.getPitch() * rad, lo = lng * rad, la = lat * rad;
    // оси камеры в координатах Земли: камера над центром карты смотрит сквозь Землю
    const centerV = [Math.cos(la) * Math.cos(lo), Math.cos(la) * Math.sin(lo), Math.sin(la)];
    const east = [-Math.sin(lo), Math.cos(lo), 0];
    const north = [-Math.sin(la) * Math.cos(lo), -Math.sin(la) * Math.sin(lo), Math.cos(la)];
    let up = mix(north, Math.cos(bearing), east, Math.sin(bearing));
    const right = mix(east, Math.cos(bearing), north, -Math.sin(bearing));
    let forward = mix(centerV, -1, up, 0);
    [forward, up] = [mix(forward, Math.cos(pitch), up, Math.sin(pitch)), mix(up, Math.cos(pitch), centerV, Math.sin(pitch))];
    const focal = h / 2 / Math.tan((FOV / 2) * rad);
    const t = performance.now() / 1000;
    for (const s of stars) {
      const v = [s.x, s.y, s.z];
      const depth = dot(v, forward);
      if (depth <= 0) continue;
      const x = w / 2 + (focal * dot(v, right)) / depth, y = h / 2 - (focal * dot(v, up)) / depth;
      if (x < -2 || y < -2 || x > w + 2 || y > h + 2) continue;
      const twinkle = calm.matches ? 1 : 0.7 + 0.3 * Math.sin(t * s.speed + s.phase);
      ctx.fillStyle = `rgba(${s.tint},${s.alpha * twinkle})`;
      ctx.beginPath();
      ctx.arc(x, y, s.size, 0, Math.PI * 2);
      ctx.fill();
    }
  };
  let last = 0;
  // близко к земле небо закрыто картой — мерцание не рисуется (12 000 звёзд 30 раз в секунду — батарея телефона)
  const covered = () => map.getZoom() >= 7 && map.getPitch() <= 50;
  const frame = (now) => {
    if (map.isMoving() || (!calm.matches && now - last > 33 && !covered())) { last = now; draw(); }
    requestAnimationFrame(frame);
  };
  map.on("load", draw);
  requestAnimationFrame(frame);
}
