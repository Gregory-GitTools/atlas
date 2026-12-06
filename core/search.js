// Строка поиска мест (как в travel-earth): Nominatim — бесплатный геокодер OpenStreetMap, его
// правила запрещают запросы на каждую букву, поэтому поиск — по Enter или лупе. Места рядом с
// видимой частью карты — выше в списке. Поведение окна (Грегори 2026-11-05, «общепринятые контролы»):
//   • открыли поиск — просто строка, без курсора и без списка;
//   • щелчок по строке — список подсказок (история: последние выбранные места, до 20), следующий
//     щелчок — список закрывается; щелчок мимо — тоже;
//   • начали набирать — подсказки из уже найденного (история, без запросов в сеть), Enter — поиск,
//     найденное — в том же списке, выбрали — место на карте, список закрывается;
//   • строки истории перетаскиваются и удаляются (core/history.js), внизу списка — ползунок высоты.
// Стрелки ↑↓ — по списку, Enter — выбрать.
// Режимы раздела: setSearchMode({ icon, title, placeholder, filter(text), exit() }) — ввод ищет
// внутри раздела (filter на каждую букву — своё, не Nominatim); значок режима — на кнопке справа
// вверху (событие search-mode). Режим со своим списком (навигация): list(text) → узлы подсказок
// вместо истории, submit(text) — Enter (места он ищет сам через geocode() — тот же Nominatim);
// Лупа в строке — всегда поиск мест, в любом режиме (Грегори 2026-11-22: «переобозначим лупе в окне поиска
// функцию супер поиска и только поиска места вне всяких условий»); Enter — по режиму. Выбранное лупой в
// режиме со своим pick(place) (навигация) — ему: в его историю и целью; без pick — отметкой на карте;
// Карточка пути (навигация, setSearchCard({ card, icon, title })) — висящий маршрут, работает при
// любом режиме: отдельная панель под строкой; свёрнута — в строке стрелка, щелчок — карточка снова.
// Открыто всегда одно окно (Грегори 2026-11-05): подсказки, карточка пути или окно раздела — другое
// уходит значком в строку (окно раздела — своим значком, событие panel-fold) и возвращается щелчком по
// нему или по строке (щелчок по строке открывает окно активного режима). refreshSearchList() —
// раздел перерисовал своё, foldSearchList() — выбрал: список закрыть, карточку показать.
// Поиск — модуль-служба: отправляет текст запроса и район карты, подчиняется режиму «без сети»
import { register, modules, allowed } from "./modules.js";
import { emit, on } from "./events.js";
import * as settings from "./settings.js";
import { uiLanguage } from "./labels.js";
import { track } from "./popups.js";
import { withWeather } from "./place-info.js";
import { closeOpen } from "./panel.js";
import { historyPanel, resetView, remember as rememberIn } from "./history.js";
import { backable } from "./back.js";
import { SRC } from "./credits.js";

const NOMINATIM = "https://nominatim.openstreetmap.org/search";
const HISTORY_KEY = "search.history";
const HISTORY_SIZE = 20;

const SEARCH_ICON = `<svg viewBox="0 0 24 24" width="22" height="22"><path fill="currentColor" d="M15.5 14h-.79l-.28-.27A6.47 6.47 0 0 0 16 9.5 6.5 6.5 0 1 0 9.5 16c1.61 0 3.09-.59 4.23-1.57l.27.28v.79l5 4.99L20.49 19l-4.99-5zm-6 0C7.01 14 5 11.99 5 9.5S7.01 5 9.5 5 14 7.01 14 9.5 11.99 14 9.5 14z"/></svg>`;
const CLEAR_ICON = `<svg viewBox="0 0 24 24" width="18" height="18"><path d="M6 6l12 12M18 6 6 18" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>`;

register({
  id: "core/search",
  kind: "service",
  title: "Поиск мест",
  sends: "текст запроса и район карты (Nominatim, OpenStreetMap)",
  credits: [SRC.nominatim],
});
const self = () => modules("service").find((m) => m.id === "core/search");

let mode = null, setMode = () => {};
// включить режим раздела (null — обратно к поиску мест)
export const setSearchMode = (m) => setMode(m);
let refresh = () => {}, picked = () => {};
// withList — и подсказки (если открыты): карточка обновляется часто (каждый замер GPS), список — нет
export const refreshSearchList = (withList = false) => refresh(withList);
export const foldSearchList = () => picked();
let foldCard = () => {}, cardSrc = null;
// карточка пути — от навигации, при любом режиме
export const setSearchCard = (src) => { cardSrc = src; refresh(false); };
// свернуть карточку раздела в значок в строке поиска
export const foldSearchCard = () => foldCard();
// открыть подсказки режима (навигация: список точек маршрута — «стрелка вверх» карточки пути)
let showList = () => {}, closeList = () => {};
export const showSearchList = () => showList();
// свернуть список (кнопка «Свернуть» в шапке истории) и закрыть поиск совсем («Закрыть» — как лупа)
export const closeSearchList = () => closeList();
export const hideSearch = () => emit("search-hide");
export const searchMode = () => mode;

// места по тексту (Nominatim): рядом с видимой частью карты — выше; null — поиск выключен в настройках
let mapRef = null;
export async function geocode(q, limit = 8) {
  if (!allowed(self())) return null;
  const params = new URLSearchParams({ q, format: "jsonv2", limit: String(limit), "accept-language": uiLanguage() });
  if (mapRef && mapRef.getZoom() >= 5) {
    const b = mapRef.getBounds();
    params.set("viewbox", [b.getWest(), b.getNorth(), b.getEast(), b.getSouth()].map((v) => v.toFixed(4)).join(","));
    params.set("bounded", "0");
  }
  const res = await fetch(`${NOMINATIM}?${params}`);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

export function initSearch({ map, maplibregl }) {
  mapRef = map;
  const bar = Object.assign(document.createElement("div"), { className: "search" });
  // слева — логотип Atlas (Грегори, 2026-10-29: строка поиска как у Google, логотип внутри слева)
  bar.innerHTML = `<div class="search-box">
      <input type="search" placeholder="Поиск" autocomplete="off" enterkeyhint="search" aria-label="Поиск">
      <button class="search-clear" title="Очистить" hidden>${CLEAR_ICON}</button>
      <button class="search-go" title="Найти">${SEARCH_ICON}</button>
    </div>
    <div class="search-card menu" hidden></div>
    <div class="search-results menu" hidden></div>`;
  document.body.append(bar);
  const input = bar.querySelector("input");
  const clearBtn = bar.querySelector(".search-clear");
  const cardBox = bar.querySelector(".search-card");
  const list = bar.querySelector(".search-results");
  let cursor = null; // display_name выделенной стрелками строки
  // найденное место остаётся на карте, пока его не сняли крестиком строки (Грегори 2026-11-15): ушли в
  // «Навигацию» или «Треки» — отметка на месте, вернулись к лупе — её название снова в строке
  let marker = null, markTitle = "";
  const plainText = () => (marker ? markTitle : "");
  let cardOpen = true; // карточка пути развёрнута (свернули — стрелка в строке)
  let folded = null, leftOpen = false; // свёрнутое окно раздела { id, icon, title }; открыто ли окно слева
  on("panel-fold", (f) => { folded = f; leftOpen = !!leftOpen && !f; refresh(false); }, { replay: false });
  on("panel", (p) => {
    leftOpen = p?.side === "left";
    if (!p || p.side === "left") folded = null;
    // открылось окно раздела — карточка пути уходит в строку
    if (leftOpen) { cardOpen = false; close(); }
    refresh(false);
  }, { replay: false });
  const unfoldPanel = () => { cardOpen = false; close(); emit("panel-fold-request", { fold: false }); };
  // «Поиск места» в барабане — из режима раздела в обычный поиск: окно раздела закрыть, режим снять
  on("search-plain", () => { closeOpen("left"); setMode(null); input.value = plainText(); clearBtn.hidden = !input.value; }, { replay: false });
  // выбрали «Поиск» или «Трек» в барабане — сразу их история (Грегори 2026-11-22: «все открывают историю, чтобы
  // было понятно, что выбор сработал»), как окна других разделов
  on("search-list", () => { if (mode && !mode.list) return; if (leftOpen) emit("panel-fold-request", { fold: true }); suggest(); }, { replay: false });
  // открыт ли поиск (кнопка справа вверху) — карточка пути видна только с ним
  let searchOn = false, cardShown = false, routeViewing = false;
  on("search-shown", (v) => { searchOn = v; refresh(false); });
  // найденное место снимается с карты (Грегори 2026-12-02): при выключении навигации и крестиком «Поиска» в барабане
  const dropPin = () => {
    if (!marker) return;
    marker.remove(); marker = null;
    if (!mode && input.value === markTitle) { input.value = ""; clearBtn.hidden = true; }
    markTitle = "";
  };
  on("nav", ({ on: navOn }) => { if (!navOn) dropPin(); }, { replay: false });
  on("search-pin-clear", dropPin, { replay: false });

  // ---------- режим раздела ----------
  setMode = (m) => {
    if (mode === m) return;
    const old = mode;
    mode = m;
    input.value = m ? "" : plainText();
    clearBtn.hidden = !input.value;
    close();
    cardOpen = true;
    input.placeholder = m?.placeholder || "Поиск";
    emit("search-mode", m && { icon: m.icon, title: m.title, tone: m.tone || "lang" });
    old?.filter("");
    refresh();
  };
  // ползунок и у карточки пути (Грегори 2026-11-13: «движок должен подниматься вверх до самого заголовка»):
  // вверх — до её шапки (первой строки), вниз — во всю высоту; высота помнится, двойное нажатие — по содержимому
  const cardGrip = Object.assign(document.createElement("div"), { className: "panel-grip search-grip", title: "Потяните — карточка выше или ниже" });
  let cardH = settings.get("search.card.h") || null, cardPull = null;
  const setCardH = (px) => { cardH = px || null; settings.set("search.card.h", cardH); const c = cardBox.firstElementChild; if (c && c !== cardGrip) c.style.maxHeight = cardH ? `${cardH}px` : ""; };
  cardGrip.addEventListener("pointerdown", (e) => {
    const c = cardBox.firstElementChild, head = c?.firstElementChild;
    if (!c || c === cardGrip) return;
    e.preventDefault(); e.stopPropagation(); cardGrip.setPointerCapture(e.pointerId);
    const top = c.getBoundingClientRect().top;
    cardPull = { y: e.clientY, h: c.getBoundingClientRect().height, min: head ? Math.ceil(head.getBoundingClientRect().bottom - top + parseFloat(getComputedStyle(c).paddingBottom)) : 40, max: c.scrollHeight };
  });
  cardGrip.addEventListener("pointermove", (e) => {
    if (!cardPull) return;
    const h = Math.round(Math.max(cardPull.min, cardPull.h + e.clientY - cardPull.y));
    setCardH(h >= cardPull.max ? null : h);
  });
  cardGrip.addEventListener("pointerup", () => { cardPull = null; });
  cardGrip.addEventListener("pointercancel", () => { cardPull = null; });
  cardGrip.addEventListener("dblclick", () => setCardH(null));
  cardGrip.addEventListener("click", (e) => e.stopPropagation());
  // карточка раздела (куда идти) — своя панель над списком; свёрнута — значок в строке
  refresh = (withList = true) => {
    const card = cardSrc?.card() || null;
    if (card && cardH) card.style.maxHeight = `${cardH}px`;
    cardBox.replaceChildren(...(card ? [card, cardGrip] : []));
    // одно окно за раз: открыты подсказки или окно раздела — карточки нет (её стрелка — в столбике под
    // логотипом, core/layers-panel.js); в строке поиска — только лупа (Грегори 2026-11-06)
    input.placeholder = mode?.hint?.() || mode?.placeholder || "Поиск";
    const shown = !!card && cardOpen && list.hidden && !leftOpen;
    cardBox.hidden = !shown;
    const open = shown && searchOn;
    if (open !== cardShown) { cardShown = open; emit("route-card", { open }); }
    // открыт список точек маршрута — тоже смотрим на маршрут (карта за мной не ходит)
    const viewing = searchOn && !list.hidden && !!list.querySelector(".route-view");
    if (viewing !== routeViewing) { routeViewing = viewing; emit("route-viewing", { open: viewing }); }
    if (withList && !lensList && (!list.hidden || wantList)) suggest();
  };
  // карточку пути открыли — окно раздела уходит в строку
  const showCard = () => { close(); input.blur(); cardOpen = true; if (leftOpen) emit("panel-fold-request", { fold: true }); refresh(false); };
  // выбрали в разделе — набранное стирается
  picked = () => { input.value = ""; clearBtn.hidden = true; showCard(); };
  // стрелка пути в столбике: карточка видна — свернуть, нет — показать
  on("route-card-toggle", () => (cardShown ? foldCard() : showCard()), { replay: false });
  // в путь добавили остановку — карточку показать (с поиском)
  on("route-card-show", () => { emit("search-show"); showCard(); }, { replay: false });
  // карточка сворачивается своей кнопкой (раздел зовёт foldCard)
  foldCard = () => { cardOpen = false; refresh(); };

  let wantList = false; // нажали Enter в разделе — его найденное покажется, когда придёт
  let lensList = false; // в списке — найденное лупой: раздел его своим списком не перерисовывает
  // подсказки — шаг для «Назад» телефона; закрылись — снова карточка раздела
  let listBack = null;
  const close = () => {
    const was = !list.hidden;
    list.hidden = true; cursor = null; wantList = false; lensList = false;
    if (listBack) { const d = listBack; listBack = null; d(); }
    if (was) refresh(false);
  };
  // ползунок внизу списка (как у окон, Грегори 2026-11-04: «история поиска должна иметь движок внизу»):
  // потянуть — список выше или ниже, высота помнится; двойное нажатие — снова по содержимому
  const grip = Object.assign(document.createElement("div"), { className: "panel-grip search-grip", title: "Потяните — список выше или ниже" });
  const setH = (px) => { list.style.maxHeight = px ? `${px}px` : ""; settings.set("search.h", px || null); };
  if (settings.get("search.h")) list.style.maxHeight = `${Math.min(settings.get("search.h"), innerHeight - 120)}px`;
  let pull = null;
  grip.addEventListener("pointerdown", (e) => { e.preventDefault(); e.stopPropagation(); grip.setPointerCapture(e.pointerId); pull = { y: e.clientY, h: list.getBoundingClientRect().height }; });
  grip.addEventListener("pointermove", (e) => {
    if (!pull) return;
    setH(Math.round(Math.max(120, Math.min(innerHeight - list.getBoundingClientRect().top - 8, pull.h + e.clientY - pull.y))));
  });
  grip.addEventListener("pointerup", () => { pull = null; });
  grip.addEventListener("pointercancel", () => { pull = null; });
  grip.addEventListener("dblclick", () => setH(null));
  grip.addEventListener("click", (e) => e.stopPropagation());
  // в списке ползунок всегда последним; пустой список — закрыт
  // прокручивается только середина списка (Грегори 2026-11-05: на телефоне при прокрутке уезжал ползунок или
  // всё окно вверх): ползунок — снаружи прокрутки, всегда внизу; прокрутка не передаётся странице
  const scroller = Object.assign(document.createElement("div"), { className: "search-scroll" });
  const fill = (...nodes) => {
    scroller.replaceChildren(...nodes);
    scroller.scrollTop = 0;
    if (!nodes.length) { close(); return; }
    list.replaceChildren(scroller, grip);
    list.hidden = false;
    if (!listBack) listBack = backable(() => { listBack = null; close(); });
    if (leftOpen) emit("panel-fold-request", { fold: true }); // подсказки — одно окно с окном раздела
    refresh(false); // карточка прячется; открыт ли список точек маршрута
  };
  // высота — по видимой части экрана: открылась клавиатура — список над ней, не под ней
  const vv = window.visualViewport;
  const fit = () => document.documentElement.style.setProperty("--vvh", `${Math.round(vv ? vv.height : innerHeight)}px`);
  vv?.addEventListener("resize", fit);
  addEventListener("resize", fit);
  fit();
  const note = (text) => fill(Object.assign(document.createElement("div"), { className: "search-note", textContent: text }));

  const item = (r) => {
    const b = Object.assign(document.createElement("button"), { className: "search-item" });
    b.dataset.key = r.display_name;
    const [title, ...rest] = r.display_name.split(", ");
    b.innerHTML = `<span class="search-item-title"></span><span class="search-item-sub"></span>`;
    b.firstChild.textContent = title;
    b.lastChild.textContent = rest.join(", ");
    b.addEventListener("click", () => choose(r, title));
    return b;
  };

  // набрано что-то — первой строкой «Искать «…» везде» (то же, что Enter; Грегори 2026-11-05): видно, что
  // история — только найденное раньше, а настоящий поиск — по Enter или этой строке
  const submit = () => { if (mode?.submit) { wantList = true; mode.submit(input.value.trim()); } else if (mode) mode.filter(input.value.trim()); else run(); };
  const everywhere = (q) => {
    const b = Object.assign(document.createElement("button"), { className: "search-item search-everywhere" });
    b.dataset.key = " everywhere";
    b.innerHTML = `<span class="search-item-title"></span><span class="search-item-sub">Enter — поиск по всей карте</span>`;
    b.firstChild.textContent = `Искать «${q}» везде`;
    b.addEventListener("click", submit);
    return b;
  };
  // подсказки: история, при наборе — то, что уже находили и в тексте есть набранное
  const suggest = () => {
    cursor = null;
    const raw = input.value.trim(), q = raw.toLowerCase();
    if (mode?.list) {
      const nodes = mode.list(q);
      // найденное (строки прямо в списке) — без строки «искать везде»; история — с ней
      fill(...(raw && mode.submit && !nodes.some((n) => n.classList?.contains("search-item")) ? [everywhere(raw)] : []), ...nodes);
      return;
    }
    if (mode) { close(); return; }
    // окно истории — как «Куда» (core/history.js): шапка, страны (по умолчанию — без них), группы, значки
    const nodes = historyPanel({ key: HISTORY_KEY, title: "История поиска", id: (e) => e.display_name, match: q ? (e) => `${e.name || ""} ${e.display_name}`.toLowerCase().includes(q) : null,
      // переименованное — своё название (name), адрес — подписью
      label: (e) => { const [t, ...rest] = e.display_name.split(", "); return e.name ? { title: e.name, sub: e.display_name } : { title: t, sub: rest.join(", ") }; },
      rename: (e, name) => ({ ...e, name }), lngLat: (e) => [Number(e.lon), Number(e.lat)],
      fold: closeList, close: hideSearch,
      fromPlace: ({ title, sub, lngLat: [x, y] }) => ({ display_name: [title, sub].filter(Boolean).join(", "), lat: String(y), lon: String(x),
        boundingbox: [y - 0.005, y + 0.005, x - 0.005, x + 0.005].map(String) }),
      // страны узнаются в фоне — закрытый за это время список сам не открывается
      pick: (e) => choose(e, e.name || e.display_name.split(", ")[0]), changed: () => !list.hidden && suggest() });
    // строкам истории — как найденным: стрелки ↑↓ ходят по ним
    for (const n of nodes) for (const b of n.querySelectorAll?.(".search-item") || []) {
      const row = b.closest(".search-history-row");
      b.dataset.key = row?.entry ? row.entry.display_name : row?.group ? ` group ${row.group.id}` : ` ${b.textContent}`;
    }
    const top = raw ? [everywhere(raw)] : [];
    if (!nodes.length && !top.length) { close(); return; }
    fill(...top, ...nodes);
  };

  const run = async () => {
    cursor = null;
    const q = input.value.trim();
    if (!q) return;
    if (!allowed(self())) { note("Поиск мест выключен в настройках: он обращается в интернет"); return; }
    note("Поиск…");
    lensList = !!mode;
    try {
      const results = await geocode(q);
      if (!results.length) { note("Ничего не найдено"); return; }
      fill(...results.map(item));
      lensList = !!mode;
    } catch (err) {
      console.warn("Nominatim", err);
      note("Поиск не удался — проверьте интернет и попробуйте ещё раз");
    }
  };

  // новое место — наверх; уже известное остаётся на своём месте (избранное не перемешивается)
  const remember = (r) => rememberIn(HISTORY_KEY, { display_name: r.display_name, lat: r.lat, lon: r.lon, boundingbox: r.boundingbox, ...(r.name ? { name: r.name } : {}) },
    (e) => e.display_name, HISTORY_SIZE);

  const choose = (r, title) => {
    close();
    input.blur();
    remember(r);
    const lngLat = [Number(r.lon), Number(r.lat)];
    // найдено лупой в режиме навигации — место ей (обе истории: эта и «Куда»); на карте ничего не сбрасывается
    if (mode?.pick) { input.value = ""; clearBtn.hidden = true; mode.pick({ lngLat, title, address: r.display_name.split(", ").slice(1).join(", "), bbox: r.boundingbox }); return; }
    if (!mode) { input.value = title; clearBtn.hidden = false; }
    marker?.remove();
    const content = document.createElement("div");
    content.append(Object.assign(document.createElement("div"), { className: "popup-title", textContent: title }),
      Object.assign(document.createElement("div"), { className: "popup-sub", textContent: r.display_name }));
    markTitle = title;
    marker = new maplibregl.Marker({ color: "#e53935" }).setLngLat(lngLat)
      .setPopup(track(new maplibregl.Popup({ offset: 30, maxWidth: "280px" }).setDOMContent(withWeather(content, lngLat, title)))).addTo(map);
    const [s, n, w, e] = r.boundingbox.map(Number); // boundingbox: юг, север, запад, восток
    // найденное — смотрим на него: навигация (если включена) не тянет карту обратно ко мне (Грегори 2026-12-02)
    emit("nav-look");
    map.fitBounds([[w, s], [e, n]], { padding: 80, maxZoom: 16, duration: 2500 });
    emit("place", { lngLat, title, address: r.display_name });
  };

  const mark = () => {
    for (const it of scroller.querySelectorAll(".search-item")) {
      const on = it.dataset.key === cursor;
      it.classList.toggle("active", on);
      if (on) it.scrollIntoView({ block: "nearest" });
    }
  };

  input.addEventListener("keydown", (e) => {
    const items = [...list.querySelectorAll(".search-item")];
    const i = items.findIndex((it) => it.dataset.key === cursor);
    if (e.key === "ArrowDown" && items.length) { e.preventDefault(); if (list.hidden) suggest(); cursor = items[Math.min(items.length - 1, i + 1)].dataset.key; mark(); }
    else if (e.key === "ArrowUp" && i >= 0) { e.preventDefault(); cursor = i > 0 ? items[i - 1].dataset.key : null; mark(); }
    else if (e.key === "Enter") {
      if (i >= 0 && !list.hidden) { e.preventDefault(); items[i].click(); return; }
      if (mode?.submit || !mode) submit();
    } else if (e.key === "Escape" && !list.hidden) { e.preventDefault(); close(); }
  });
  // набор — подсказки из уже найденного (в разделе — его поиск по буквам)
  input.addEventListener("input", () => {
    clearBtn.hidden = !input.value;
    lensList = false;
    if (mode && !mode.list) { mode.filter(input.value.trim()); return; }
    mode?.filter(input.value.trim());
    suggest();
  });
  // щелчок по строке — подсказки (и клавиатура), следующий — подсказки закрыть и клавиатуру спрятать
  // (Грегори 2026-11-05: «остаётся только окно без клавиатуры»); «Назад» на телефоне прячет клавиатуру,
  // подсказки остаются; без щелчка список сам не открывается
  // у раздела без своих подсказок (Экскурсии, Альбомы…) щелчок открывает его свёрнутое окно
  // режим может держать вложенный список (точки маршрута) — щелчок по строке всегда ведёт к началу
  // (Грегори 2026-11-10: «клик по окну поиска всегда отсылает в начальное окно»): mode.reset()
  // маршрут в работе (mode.keep) — щелчок к началу не уводит: список точек маршрута, можно набирать
  // дополнительную точку (Грегори 2026-11-10)
  input.addEventListener("click", () => {
    if (mode?.keep?.(list.hidden)) { if (list.hidden) { if (leftOpen) emit("panel-fold-request", { fold: true }); suggest(); } return; }
    if (!list.hidden && (mode ? mode.reset?.() : resetView(HISTORY_KEY))) { suggest(); return; }
    mode?.reset?.();
    if (!list.hidden) { close(); input.blur(); }
    else if (!mode || mode.list) { if (leftOpen) emit("panel-fold-request", { fold: true }); suggest(); }
    else if (folded) unfoldPanel();
  });
  bar.querySelector(".search-go").addEventListener("click", run);
  clearBtn.addEventListener("click", () => {
    input.value = "";
    clearBtn.hidden = true;
    if (mode) { mode.filter(""); if (mode.list) suggest(); return; }
    // сняли найденное место — тихо: отметка с карты, без списка истории (Грегори 2026-11-15)
    if (marker) { marker.remove(); marker = null; markTitle = ""; close(); input.blur(); return; }
    suggest();
  });
  closeList = () => { close(); input.blur(); };
  showList = () => { if (leftOpen) emit("panel-fold-request", { fold: true }); suggest(); };
  // щелчок мимо поиска закрывает список подсказок (карточка раздела остаётся); список точек маршрута — нет:
  // щелчок по карте — окно места, из него точку добавляют в маршрут (Грегори 2026-11-10)
  document.addEventListener("click", (e) => e.target.isConnected && !bar.contains(e.target)
    && !(list.querySelector(".route-view") && e.target.closest(".maplibregl-map")) && close());
}

