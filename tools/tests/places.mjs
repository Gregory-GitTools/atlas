// Проверки мест, троп, дорог, экскурсий и разговорника — часть tools/test.mjs (общие помощники приходят оттуда)
export default async function ({ back, check, clickAt, closeLayers, exitMode, far, found, fs, idle, itemFor, items, left, marked, mods, none, off, openLayers, run, shot, sleep, tap, want }) {
  // места: в центре Таллина «Рестораны» — флажки; «Музеи» выключают «Рестораны»; щелчок по флажку — окно
  if (want("places/food") && mods.some((m) => m.id === "places/food")) {
    await run(`atlas.map.jumpTo({ center: [24.745, 59.437], zoom: 16 }); true`);
    await run(openLayers("places"));
    await sleep(500);
    const chipFor = itemFor;
    await run(`${chipFor("Рестораны")}.click(); true`);
    await sleep(800);
    await idle();
    for (let i = 0; i < 15 && !(await run(`atlas.map.queryRenderedFeatures({ layers: ["places-poi-food"] }).length > 0`)); i++) await sleep(1000);
    const pins = await run(`atlas.map.queryRenderedFeatures({ layers: ["places-poi-food"] }).length`);
    check("места: флажки ресторанов", pins > 0, `${pins}`);
    await shot("80-places-food");
    await run(`${chipFor("Музеи")}.click(); true`);
    await sleep(1200);
    await idle();
    // несколько категорий сразу: рестораны остаются, музеи добавились, на чипах обе отмечены
    const both = await run(`({ food: atlas.modules().find((m) => m.id === "places/food").active, museums: atlas.modules().find((m) => m.id === "places/museums").active,
      foodPins: atlas.map.queryRenderedFeatures({ layers: ["places-poi-food"] }).length, museumPins: atlas.map.queryRenderedFeatures({ layers: ["places-poi-museums"] }).length,
      chipsOn: [...document.querySelectorAll(".layers-sub:not([hidden]) .layers-item.on")].map((c) => c.firstChild.textContent) })`);
    check("места: несколько категорий сразу", both.food && both.museums && both.foodPins > 0 && both.museumPins > 0, JSON.stringify(both));
    await shot("80b-places-food-museums");
    await run(`${chipFor("Музеи")}.click(); true`);
    await run(closeLayers);
    await sleep(800);
    await idle();
    const pt = await run(`(() => { const f = atlas.map.queryRenderedFeatures({ layers: ["places-poi-food"] })[0]; if (!f) return null; const p = atlas.map.project(f.geometry.coordinates); return { x: p.x, y: p.y - 15 }; })()`);
    if (pt) {
      await clickAt(pt.x, pt.y);
      await sleep(3500);
      const pop = await run(`document.querySelector(".maplibregl-popup .popup-title")?.textContent || ""`);
      check("места: щелчок по флажку — окно", !!pop, pop);
      await shot("81-places-popup");
    }
    await run(`atlas.toggle("places/food", false); true`);
  }

  // транспорт издалека (QLever): у Барселоны на «3 км» — вокзалы и фуникулёр Монжуика зелёной булавкой
  if (want("places/transport") && mods.some((m) => m.id === "places/transport")) {
    // «Горнолыжные спуски» в проверке модулей отметили «Канатные дороги» — виды с чистого листа
    await run(`atlas.toggle("places/transport", false)`);
    await run(`localStorage.removeItem("atlas.places.transport.profile"); true`);
    await run(`atlas.map.jumpTo({ center: [2.16, 41.38], zoom: 10.5 }); atlas.toggle("places/transport", true)`);
    for (let i = 0; i < 45 && !(await run(`atlas.map.queryRenderedFeatures({ layers: ["places-transport-far"] }).length > 0`)); i++) await sleep(1000);
    const far = await run(`(() => { const fs = atlas.map.queryRenderedFeatures({ layers: ["places-transport-far"] }); return { n: fs.length, funicular: fs.filter((f) => f.properties.subclass === "funicular").length }; })()`);
    for (let i = 0; i < 30 && !(await run(`atlas.map.queryRenderedFeatures({ layers: ["places-cable-far-line"] }).length > 0`)); i++) await sleep(1000);
    const farCable = await run(`({ lines: atlas.map.queryRenderedFeatures({ layers: ["places-cable-far-line"] }).length, stations: atlas.map.queryRenderedFeatures({ layers: ["places-transport-far"] }).filter((f) => f.properties.subclass === "cable").length })`);
    far.cable = farCable;
    check("транспорт: вокзалы, фуникулёры и канатки издалека", far.n > 0 && farCable.lines > 0 && farCable.stations > 0, JSON.stringify(far));
    await shot("82-transport-far");
    // канатная дорога Port Vell: зелёный трос и станции на зуме 13 (станции в тайлах — только с 14)
    await run(`atlas.map.jumpTo({ center: [2.183, 41.372], zoom: 13.5 }); true`);
    for (let i = 0; i < 20 && !(await run(`atlas.map.queryRenderedFeatures({ layers: ["places-cable"] }).length > 0`)); i++) { await run(`atlas.map.triggerRepaint(); true`); await sleep(1000); }
    const cable = await run(`({ lines: atlas.map.queryRenderedFeatures({ layers: ["places-lift-line"] }).length, stations: atlas.map.queryRenderedFeatures({ layers: ["places-cable"] }).length })`);
    check("транспорт: канатная дорога (трос и станции)", cable.lines > 0 && cable.stations > 0, JSON.stringify(cable));
    await shot("83-cable");
    // аэропорты без типа в OSM (QLever, places-air-far): Нуук — самолётиком уже на «5 км», до зума 10, где его дают тайлы
    const was = await run(`({ center: atlas.map.getCenter().toArray(), zoom: atlas.map.getZoom() })`);
    await run(`atlas.map.jumpTo({ center: [-51.68, 64.19], zoom: 8.6 }); true`);
    for (let i = 0; i < 40 && !(await run(`atlas.map.queryRenderedFeatures({ layers: ["places-air-far"] }).some((f) => f.properties.iata === "GOH")`)); i++) await sleep(1000);
    const air = await run(`(async () => { const n = atlas.map.getSource("places-air-far")._data?.features?.length ?? atlas.map.getSource("places-air-far").serialize().data.features.length;
      const kept = await (await import("./core/storage.js")).cacheGet("places/air-far");
      return { nuuk: atlas.map.queryRenderedFeatures({ layers: ["places-air-far"] }).filter((f) => f.properties.iata === "GOH").length, n, kept: kept?.features?.length || 0,
        credit: atlas.modules().find((m) => m.id === "places/transport").credits?.length || 0 }; })()`);
    await run(`atlas.map.jumpTo(${JSON.stringify(was)}); true`);
    await sleep(1500);
    check("транспорт: аэропорты без типа (Нуук) — самолётиком издалека, список помнится на устройстве", air.nuuk === 1 && air.n > 3000 && air.kept === air.n && air.credit === 1, JSON.stringify(air));
    // виды транспорта из меню: «Метро» — только красные «М», «Фуникулёры и канатные дороги» — без метро
    const pick = async (title) => run(`(async () => {
      await ${openLayers("places/transport")};
      const items = [...document.querySelectorAll(".layers-sub:not([hidden]) .layers-item, .panel:not([hidden]) .home-row")].map((i) => i.firstChild.textContent);
      ${itemFor(title)}.click();
      await new Promise((r) => setTimeout(r, 1500));
      // столбик кнопок не закрывается после выбора
      const open = !document.querySelector(".sub-places").hidden;
      await ${closeLayers};
      return { items, open }; })()`);
    const { items, open } = await pick("Метро");
    await idle();
    const metro = await run(`[...new Set(atlas.map.queryRenderedFeatures({ layers: ["places-poi-transport", "places-stops", "places-cable", "places-lift-line"] }).map((f) => f.properties.subclass + (f.layer.id === "places-poi-transport" ? "" : "@" + f.layer.id)))]`);
    check("транспорт: меню видов, «Метро» — только метро, список остаётся", open && items.length === 7 && metro.length > 0 && metro.every((s) => s === "subway"), `${items.join(" / ")} → ${metro.join(", ")}`);
    // второй вид добавляется к первому: метро и канатки вместе; снять «Метро» — останутся канатки
    await pick("Канатные дороги");
    await idle();
    const multi = await run(`({ subway: atlas.map.queryRenderedFeatures({ layers: ["places-poi-transport"] }).some((f) => f.properties.subclass === "subway"),
      lines: atlas.map.queryRenderedFeatures({ layers: ["places-lift-line"] }).length,
      label: document.querySelector('.layers-circle[data-key="places/transport"]').ariaLabel })`);
    check("транспорт: несколько видов сразу (метро + канатки)", multi.subway && multi.lines > 0 && multi.label === "Транспорт", JSON.stringify(multi));
    await pick("Метро");
    await idle();
    const lifts = await run(`({ poi: [...new Set(atlas.map.queryRenderedFeatures({ layers: ["places-poi-transport"] }).map((f) => f.properties.class))], lines: atlas.map.queryRenderedFeatures({ layers: ["places-lift-line"] }).length })`);
    check("транспорт: «Фуникулёры и канатные дороги»", lifts.lines > 0 && !lifts.poi.includes("subway") && lifts.poi.every((c) => c !== "bus"), JSON.stringify(lifts));
    await shot("84-transport-lifts");
    // крестик у кружка «Транспорт» снимает всё: слой выключен, виды забыты
    const cleared = await run(`(async () => {
      await ${openLayers("places/transport")};
      const x = document.querySelector('.layers-circle[data-key="places/transport"]').parentElement.querySelector(".layers-clear");
      const shown = !x.hidden;
      // крестик — на барабане: карусель назад (Esc), барабан возвращается
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", cancelable: true })); await new Promise((r) => setTimeout(r, 400));
      // нажимается мышью: в его середине — он сам, а не кружок под ним (Грегори 2026-11-25: «невозможно кликнуть на крестик»)
      const xr = x.getBoundingClientRect(), hit = x.contains(document.elementFromPoint(xr.x + xr.width / 2, xr.y + xr.height / 2));
      x.click(); await new Promise((r) => setTimeout(r, 800));
      const res = { shown, hit, off: !atlas.modules().find((m) => m.id === "places/transport").active,
        closed: document.querySelector(".sub-places").hidden };
      // открыть снова: ничего не отмечено, у видов кольца цвета
      await ${openLayers("places/transport")};
      res.noneMarked = !document.querySelector(".layers-sub:not([hidden]) .layers-item.on");
      res.rings = [...document.querySelectorAll(".layers-sub .layers-icon.ring")].length;
      await ${closeLayers};
      return res; })()`);
    check("транспорт: крестик нажимается мышью и снимает всё, у видов кольца цвета", cleared.shown && cleared.hit && cleared.off && cleared.closed && cleared.noneMarked && cleared.rings === 7, JSON.stringify(cleared));
    await run(`atlas.toggle("places/transport", false)`);
    // «Горнолыжные спуски» (в «Тропах»): трассы и все подъёмники, включают «Канатные дороги» в «Транспорте» и
    // запоминают это; выключили спуски — канатные дороги остаются (Грегори 2026-11-13)
    // вблизи — свои линии из OSM (QLever): номера трасс табличками, стрелки, подъёмники с подписями; щелчок по номеру —
    // окно трассы (Грегори 2026-11-15: «номера спусков должны быть видны через запотевшие лыжные очки»)
    await run(`atlas.map.jumpTo({ center: [10.245, 47.135], zoom: 14 }); atlas.toggle("trails/slopes", true)`);
    await idle();
    const skiCount = (id) => `atlas.map.queryRenderedFeatures({ layers: ["${id}"] }).length`;
    for (let i = 0; i < 60 && !(await run(`${skiCount("trails-slopes-numbers")} > 0 && ${skiCount("trails-slopes-lifts-line")} > 0`)); i++) { await run(`atlas.map.triggerRepaint(); true`); await sleep(1000); }
    const ski = await run(`(() => { const tr = atlas.modules().find((m) => m.id === "places/transport");
      return { raster: !!atlas.map.getLayer("trails-slopes-raster"), chairs: ${skiCount("trails-slopes-lifts-line")},
        numbers: ${skiCount("trails-slopes-numbers")}, arrows: ${skiCount("trails-slopes-arrows")}, liftNumbers: ${skiCount("trails-slopes-lift-numbers")},
        font: atlas.map.getLayoutProperty("trails-slopes-numbers", "text-font")?.[0],
        tr: tr.active, marked: tr.menu.items().filter((i) => i.active).map((i) => i.id), kept: JSON.parse(localStorage.getItem("atlas.layers.on") || "[]").includes("places/transport"),
        gondolas: atlas.map.getLayoutProperty("places-lift-line", "visibility") }; })()`);
    await shot("85-slopes");
    const skiAt = await run(`(() => { const c = atlas.map.project(atlas.map.getCenter());
      const p = atlas.map.queryRenderedFeatures({ layers: ["trails-slopes-numbers"] }).map((f) => atlas.map.project(f.geometry.coordinates))
        .sort((a, b) => Math.hypot(a.x - c.x, a.y - c.y) - Math.hypot(b.x - c.x, b.y - c.y))[0];
      return p && [Math.round(p.x), Math.round(p.y)]; })()`);
    if (skiAt) await clickAt(...skiAt);
    for (let i = 0; i < 10 && !(await run(`!!document.querySelector(".maplibregl-popup .popup-title")`)); i++) await sleep(300);
    const skiPop = await run(`({ title: document.querySelector(".maplibregl-popup .popup-title")?.textContent || "", sub: document.querySelector(".maplibregl-popup .popup-sub")?.textContent || "",
      wx: !!document.querySelector(".maplibregl-popup .wx-chip"), kept: atlas.modules().find((m) => m.id === "trails/slopes").stats().numbered })`);
    check("«Горнолыжные спуски» вблизи: номера трасс табличками (жирным), стрелки, номера подъёмников; щелчок по номеру — окно трассы с погодой",
      ski.numbers > 0 && ski.arrows > 0 && ski.liftNumbers > 0 && /Bold/.test(ski.font) && /^Трасса \S+/.test(skiPop.title) && /спуск|лыжня|трасса/i.test(skiPop.sub) && skiPop.wx && skiPop.kept > 0,
      JSON.stringify({ ski, skiAt, skiPop }));
    await run(`document.querySelector(".maplibregl-popup-close-button")?.click(); atlas.toggle("trails/slopes", false)`);
    const skiOff = await run(`({ raster: !!atlas.map.getLayer("trails-slopes-raster"), tr: atlas.modules().find((m) => m.id === "places/transport").active })`);
    check("«Горнолыжные спуски»: трассы и подъёмники, включают «Канатные дороги»; выключили спуски — канатные дороги остались",
      ski.raster && ski.chairs > 0 && ski.tr && ski.marked.join() === "lifts" && ski.kept && ski.gondolas === "visible" && !skiOff.raster && skiOff.tr, JSON.stringify({ ski, skiOff }));
    await run(`atlas.toggle("places/transport", false)`);
    // «Беговые лыжи» — отдельно от спусков (Грегори 2026-11-21: «не надо их путать»), без маяков и щитов у троп
    if (mods.some((m) => m.id === "trails/nordic")) {
      await run(`atlas.map.jumpTo({ center: [24.86, 59.47], zoom: 13 }); atlas.toggle("trails/nordic", true)`);
      let nd = null;
      for (let i = 0; i < 60; i++) {
        nd = await run(`({ ...atlas.modules().find((m) => m.id === "trails/nordic").stats(), lifts: atlas.map.getLayer("trails-slopes-lifts-line") ? ${skiCount("trails-slopes-lifts-line")} : 0,
          poi: atlas.modules().find((m) => m.id === "layers/trail-poi")?.active || false, slopes: atlas.modules().find((m) => m.id === "trails/slopes").active })`);
        if (nd.drawn > 0) break;
        await run(`atlas.map.triggerRepaint(); true`); await sleep(1000);
      }
      await shot("85b-nordic");
      await run(`atlas.toggle("trails/nordic", false)`);
      const ndOff = await run(`!!atlas.map.getLayer("trails-slopes-raster")`);
      check("«Беговые лыжи» — своя кнопка: лыжни у Пирита без подъёмников, спусков и значков троп; выключили — слоёв нет",
        nd.nordic > 0 && nd.drawn > 0 && nd.lifts === 0 && !nd.poi && !nd.slopes && !ndOff, JSON.stringify({ nd, ndOff }));
    }
    const forgot = await run(`!JSON.parse(localStorage.getItem("atlas.layers.on") || "[]").includes("places/transport")`);
    check("выключенный слой забыт до следующего запуска", forgot);
    await run(`localStorage.removeItem("atlas.places.transport.profile"); true`);
  }

  // пешие тропы (Валь-Гардена): с зума 11 — линии с номерами, с 14 — полная геометрия маршрутов
  if (want("trails/hiking") && mods.some((m) => m.id === "trails/hiking")) {
    const stats = `atlas.modules().find((m) => m.id === "trails/hiking").stats()`;
    await run(`atlas.map.jumpTo({ center: [11.765, 46.585], zoom: 12.5 }); atlas.toggle("trails/hiking", true)`);
    for (let i = 0; i < 30 && !(await run(`${stats}.segs > 0`)); i++) await sleep(1000);
    await sleep(2000);
    await idle();
    const s1 = await run(stats);
    check("тропы: маршруты и линии", s1.segs > 0 && s1.routes > 0, JSON.stringify(s1));
    await run(`atlas.map.jumpTo({ center: [11.765, 46.585], zoom: 15 }); true`);
    await idle();
    await shot("85-trails-simplified");
    for (let i = 0; i < 30 && !(await run(`${stats}.full > 0`)); i++) { await run(`atlas.map.triggerRepaint(); true`); await sleep(1000); }
    await sleep(3000);
    await idle();
    const s2 = await run(stats);
    check("тропы: вблизи — полная геометрия", s2.full > 0 && s2.fullPoints > 0, JSON.stringify(s2));
    // значки у троп: щиты с фото — с оранжевой обводкой (из того же запроса QLever)
    for (let i = 0; i < 40 && !(await run(`(atlas.map.getSource("trail-poi")?.serialize?.().data?.features?.length || 0) > 0`)); i++) await sleep(1000);
    const poi = await run(`(() => { const d = atlas.map.getSource("trail-poi")?.serialize?.().data?.features || []; return { all: d.length, photo: d.filter((f) => f.properties.hasPhoto).length, water: d.filter((f) => f.properties.kind === "drinking_water").length, ringImg: atlas.map.hasImage("outdoor-guidepost-photo") }; })()`);
    check("значки у троп: загрузились, обводка для фото готова", poi.all > 0 && poi.ringImg, JSON.stringify(poi));
    await shot("86-trails-full");
    // меню значимости: «Местные» — только фиолетовые линии (rank 1), картинки издалека не трогаются
    await run(`atlas.map.jumpTo({ center: [11.765, 46.585], zoom: 12.5 }); (async () => { localStorage.setItem("atlas.trails.hiking.profile", JSON.stringify("loc")); await atlas.toggle("trails/hiking", true); return true; })()`);
    await idle();
    const loc = await run(`[...new Set(atlas.map.queryRenderedFeatures({ layers: ["trails-hiking-line"] }).map((f) => f.properties.rank))]`);
    check("тропы: меню «Местные» — только местные", loc.length > 0 && loc.every((r) => r === 1), JSON.stringify(loc));
    await shot("86b-trails-local");
    await run(`localStorage.removeItem("atlas.trails.hiking.profile"); atlas.toggle("trails/hiking", true).then(() => true)`);
    await idle();
    const all = await run(`[...new Set(atlas.map.queryRenderedFeatures({ layers: ["trails-hiking-line"] }).map((f) => f.properties.rank))]`);
    check("тропы: ничего не отмечено — все", all.length > 1, JSON.stringify(all));
    await run(`atlas.toggle("trails/hiking", false)`);
  }

  // велодорожки: одна кнопка в разделе «Тропы», вид — в меню; «Маунтинбайк» оставляет только МТБ
  if (want("trails/cycling") && mods.some((m) => m.id === "trails/cycling")) {
    const bike = await run(`(async () => {
      await ${openLayers("trails/cycling")};
      const circles = [...document.querySelectorAll(".wheel-layers .layers-circle")].map((c) => c.ariaLabel.split(":")[0]);
      const items = [...document.querySelectorAll(".layers-sub:not([hidden]) .layers-item, .panel:not([hidden]) .home-row")].map((i) => i.firstChild.textContent);
      ${itemFor("Маунтинбайк")}.click();
      await new Promise((r) => setTimeout(r, 1500));
      const layers = { cycling: !!atlas.map.getLayer("trails-cycling-line"), mtb: !!atlas.map.getLayer("trails-mtb-line") };
      const label = document.querySelector('.layers-circle[data-key="trails/cycling"]').ariaLabel;
      // тот же вид ещё раз — выключает
      ${itemFor("Маунтинбайк")}.click();
      await new Promise((r) => setTimeout(r, 800));
      const off = !atlas.modules().find((m) => m.id === "trails/cycling").active && !atlas.map.getLayer("trails-mtb-line");
      localStorage.removeItem("atlas.trails.cycling.profile");
      await ${closeLayers};
      return { circles, items, layers, label, off };
    })()`);
    check("велодорожки: свой кружок, виды кнопками, повторный щелчок выключает", bike.circles.includes("Велодорожки") && bike.items.length === 2 && bike.layers.mtb && !bike.layers.cycling && bike.label === "Велодорожки: Маунтинбайк" && bike.off, JSON.stringify(bike));
  }

  // дороги: у Таллина — линии по классам; «Грунтовые» — только без покрытия
  if (want("layers/roads") && mods.some((m) => m.id === "layers/roads")) {
    await run(`atlas.map.jumpTo({ center: [24.75, 59.4], zoom: 12 }); atlas.toggle("layers/roads", true).then(() => true)`);
    await idle();
    const classes = await run(`[...new Set(atlas.map.queryRenderedFeatures({ layers: ["road", "road-unpaved", "road-tunnel"] }).map((f) => f.properties.class))]`);
    check("дороги: линии по классам", classes.includes("primary") || classes.includes("trunk"), JSON.stringify(classes));
    await shot("87a-roads");
    await run(`(async () => { localStorage.setItem("atlas.roads.profile", JSON.stringify("unpaved")); await atlas.toggle("layers/roads", true); return true; })()`);
    await idle();
    const unp = await run(`({ paved: atlas.map.queryRenderedFeatures({ layers: ["road", "road-tunnel"] }).length,
      unpaved: atlas.map.queryRenderedFeatures({ layers: ["road-unpaved"] }).length })`);
    check("дороги: «Грунтовые» — только без покрытия", unp.paved === 0 && unp.unpaved > 0, JSON.stringify(unp));
    await shot("87b-roads-unpaved");
    await run(`localStorage.removeItem("atlas.roads.profile"); atlas.toggle("layers/roads", false).then(() => true)`);
  }

  // экскурсии: кнопка в барабане, в столбике — страны; страна — список в панели, экскурсия — пункты,
  // номера остановок на карте; аудиогид начинается; режим «Найти экскурсию» в строке поиска
  if (want("content/tours") && mods.some((m) => m.id === "content/tours")) {
    const ts = `atlas.modules().find((m) => m.id === "content/tours").stats()`;
    await run(openLayers("content/tours"));
    for (let i = 0; i < 40 && !(await run(`[...document.querySelectorAll(".layers-sub:not([hidden]) .layers-item, .panel:not([hidden]) .home-row")].length > 3`)); i++) await sleep(500);
    await shot("98-tours-home");
    const cs = await run(`[...document.querySelectorAll(".layers-sub:not([hidden]) .layers-item, .panel:not([hidden]) .home-row")].map((b) => b.firstChild.textContent)`);
    check("экскурсии: в столбике — страны", cs.length >= 5 && cs.some((c) => /^Италия/.test(c)), JSON.stringify(cs));
    await run(`[...document.querySelectorAll(".layers-sub:not([hidden]) .layers-item, .panel:not([hidden]) .home-row")].find((b) => /^Италия/.test(b.firstChild.textContent)).click(); true`);
    await sleep(600);
    const lst = await run(`({ panel: !document.querySelector('[data-panel="tours"]').hidden, rows: [...document.querySelectorAll(".tr-row-title")].map((r) => r.textContent),
      mode: document.querySelector(".search-box input").placeholder })`);
    check("экскурсии: список страны в панели, режим поиска", lst.panel && lst.rows.length >= 2 && lst.mode === "Найти экскурсию", JSON.stringify(lst));
    // «Свернуть» окна — оно уходит значком в строку поиска (места не занимает); щелчок по значку или по
    // строке — окно снова (Грегори 2026-11-05); висящий маршрут — стрелкой, одно окно за раз
    const tp = `document.querySelector('[data-panel="tours"]')`;
    const head = await run(`[...${tp}.querySelectorAll(".panel-head .panel-btn")].slice(-2).map((b) => b.title + ":" + Math.round(b.getBoundingClientRect().width))`);
    await run(`${tp}.querySelector(".panel-btn[title=Свернуть]").click(); true`);
    const fold1 = await run(`({ shown: getComputedStyle(${tp}).display !== "none", on: document.querySelector('.wheel-content .layers-circle[data-key="content/tours"]').classList.contains("on") })`);
    await tap("content/tours");
    const fold2 = await run(`getComputedStyle(${tp}).display !== "none"`);
    await tap("content/tours");
    const fold2b = await run(`getComputedStyle(${tp}).display !== "none"`);
    await run(`(() => { const i = document.querySelector(".search-box input"); i.click(); return true; })()`);
    const fold3 = await run(`getComputedStyle(${tp}).display !== "none"`);
    await run(`atlas.route.setTarget({ lngLat: [12.33, 45.44], title: "Проба пути" }); true`);
    await sleep(200);
    const arrow1 = await run(`({ card: !document.querySelector(".search-card").hidden, arrow: !!document.querySelector(".search-toggle .search-card-arrow") })`);
    await tap("content/navigation");
    const arrow2 = await run(`({ card: !document.querySelector(".search-card").hidden, panel: getComputedStyle(${tp}).display !== "none" })`);
    await tap("content/tours");
    const arrow3 = await run(`({ card: !document.querySelector(".search-card").hidden, panel: getComputedStyle(${tp}).display !== "none", wheel: !document.querySelector(".wheel-content").classList.contains("closed") })`);
    await run(`atlas.route.setTarget(null); true`);
    check("окна: в шапке «Свернуть» и «Закрыть» 34 px, как в карточке; кнопка раздела в барабане сворачивает и разворачивает, строка — разворачивает; карточка пути — кнопкой навигации, одно окно за раз, барабан не закрывается",
      JSON.stringify(head) === '["Свернуть:34","Закрыть:34"]' && !fold1.shown && fold1.on && fold2 && !fold2b && fold3 && !arrow1.card && arrow1.arrow && arrow2.card && !arrow2.panel
      && !arrow3.card && arrow3.panel && arrow3.wheel, JSON.stringify({ head, fold1, fold2, fold2b, fold3, arrow1, arrow2, arrow3 }));
    // значки всех экскурсий у их регионов, щелчок по значку — экскурсия (Италия — первой, места находятся по одному)
    await run(`atlas.map.jumpTo({ center: [12.4, 42.5], zoom: 4.5 }); true`);
    for (let i = 0; i < 60 && (await run(`atlas.map.queryRenderedFeatures({ layers: ["tour-marks"] }).length`)) < 2; i++) await sleep(1000);
    const mk = await run(`(async () => { const m = atlas.map, f = m.queryRenderedFeatures({ layers: ["tour-marks"] });
      const out = { marks: ${ts}.marks, shown: f.length, icon: f[0]?.properties.icon, title: f[0]?.properties.title };
      if (f[0]) { const { x, y } = m.project(f[0].geometry.coordinates); m.fire("click", { point: { x, y }, lngLat: m.unproject([x, y]), originalEvent: {} }); }
      await new Promise((r) => setTimeout(r, 400));
      out.open = ${ts}.open; out.after = ${ts}.marks; return out; })()`);
    check("экскурсии: значки всех экскурсий у регионов с названием, щелчок — экскурсия открыта, значки ушли",
      mk.marks >= 2 && mk.shown >= 2 && /^tour-mark-/.test(mk.icon) && mk.open === mk.title && mk.after === 0, JSON.stringify(mk));
    await shot("98-tour-marks");
    await run(`document.querySelector('[data-panel="tours"] .pb-bar .pb-btn')?.click(); true`);
    await sleep(300);
    await run(`(([...document.querySelectorAll(".tr-row")].find((r) => /Венеция/.test(r.textContent))) || document.querySelector(".tr-row")).click(); true`);
    for (let i = 0; i < 60 && (await run(`${ts}.found`)) < 3; i++) await sleep(1000);
    for (let i = 0; i < 30 && !(await run(`atlas.map.queryRenderedFeatures({ layers: ["tour-stops"] }).length >= 2`)); i++) await sleep(1000);
    const tour = await run(`({ ...${ts}, sections: document.querySelectorAll(".tr-section").length, nums: atlas.map.queryRenderedFeatures({ layers: ["tour-stops"] }).length })`);
    check("экскурсии: экскурсия открыта, остановки на карте", tour.open && tour.sections > 3 && tour.found >= 3 && tour.nums >= 2, JSON.stringify(tour));
    await shot("98-tour");
    // щелчок по заголовку остановки — выделение
    await run(`document.querySelector('.tr-section[data-n="2"] .tr-sec-title').click(); true`);
    await sleep(800);
    check("экскурсии: щелчок по остановке — выделена", (await run(`${ts}.selected`)) === 2 && (await run(`!!document.querySelector('.tr-section.current[data-n="2"]')`)));
    // аудиогид: плей — вступление
    await run(`document.querySelector(".pb-player .pb-btn:nth-child(2)").click(); true`);
    await sleep(800);
    check("экскурсии: аудиогид запускается", (await run(`${ts}.playing`)) === -1 && /Вступление/.test(await run(`document.querySelector(".pb-player-label").textContent`)));
    await run(`document.querySelector(".pb-player .pb-btn:nth-child(4)").click(); true`);
    // правка файла и справка по формату: редактор GitHub в новой вкладке, вернулись — экскурсия заново; справка —
    // разделы промта, кнопки «промт в буфер» и «новая экскурсия»; хэш файла сайта совпал — GitHub API не нужен
    const ed = await run(`(async () => { const urls = []; const was = window.open; window.open = (u) => { urls.push(u); return null; };
      const tp = document.querySelector('[data-panel="tours"]'), title = ${ts}.open;
      tp.querySelector('.pb-bar .pb-btn[title^="Править файл"]').click();
      dispatchEvent(new Event("visibilitychange")); await new Promise((r) => setTimeout(r, 2500));
      const back = { open: ${ts}.open, sections: tp.querySelectorAll(".tr-section").length };
      tp.querySelector('.panel-head [title="Формат файла экскурсии"]').click();
      for (let i = 0; i < 40 && !tp.querySelector(".tr-help-pre"); i++) await new Promise((r) => setTimeout(r, 250));
      const help = { head: tp.querySelector(".panel-title")?.textContent, secs: [...tp.querySelectorAll(".tr-sec-title")].map((b) => b.textContent),
        pre: tp.querySelectorAll(".tr-help-pre").length, copy: !tp.querySelector('.pb-btn[title^="Скопировать промт"]').disabled };
      tp.querySelector('.pb-btn[title^="Новая экскурсия"]').click();
      tp.querySelector('.pb-bar .pb-btn[title="Назад"]').click();
      window.open = was;
      return { urls, title, back, help, after: ${ts}.open, blobs: performance.getEntriesByType("resource").filter((e) => e.name.includes("/git/blobs/")).length }; })()`);
    check("экскурсии: правка файла на GitHub, справка по формату, новая экскурсия",
      /^https:\/\/github\.com\/Gregory-GitTools\/travel-earth\/edit\/main\/%D0%AD/.test(ed.urls[0] || "") && /\/new\/main\/.+filename=/.test(ed.urls[1] || "")
      && ed.back.open === ed.title && ed.back.sections > 3 && ed.help.head === "Формат экскурсии" && ed.help.secs.includes("Шапка файла") && ed.help.secs.includes("Остановки")
      && !ed.help.secs.some((s) => /^Тема/.test(s)) && ed.help.pre >= 2 && ed.help.copy && ed.after === ed.title && ed.blobs === 0, JSON.stringify(ed));
    // своя папка (core/repo.js; ROADMAP «Данные экскурсий и языков»): вместо выбора папки — папка браузера (OPFS);
    // её экскурсия — вместе с общими, карандаш неактивен, в настройках — имя папки; убрали — снова только общие
    const own = await run(`(async () => { const r = await import("./core/repo.js"), ev = await import("./core/events.js");
      const root = await (await navigator.storage.getDirectory()).getDirectoryHandle("atlas-own", { create: true }), dir = await root.getDirectoryHandle("Экскурсии", { create: true });
      const w = await (await dir.getFileHandle("Своя проба.md", { create: true })).createWritable();
      await w.write("# Своя проба\\nРегион: Таллин, Эстония\\nСтрана: Эстония\\n\\n## Ратуша\\nМесто: 59.4370, 24.7453\\n"); await w.close();
      const was = window.showDirectoryPicker; window.showDirectoryPicker = async () => root;
      const n0 = ${ts}.tours, wait = async (ok) => { for (let i = 0; i < 40 && !ok(); i++) await new Promise((x) => setTimeout(x, 250)); };
      await r.pickOwnFolder(); window.showDirectoryPicker = was;
      await wait(() => ${ts}.tours > n0);
      const n1 = ${ts}.tours, opened = atlas.modules().find((m) => m.id === "content/tours").openByTitle("Своя проба");
      const pen = document.querySelector('[data-panel="tours"] .pb-bar .tr-bar-right .pb-btn');
      const out = { n0, n1, opened, penOff: pen?.disabled, folder: await r.ownFolder() };
      ev.emit("settings-open"); await new Promise((x) => setTimeout(x, 800));
      out.set = [...document.querySelectorAll('[data-panel="settings"] .set-hint')].some((e) => e.textContent.includes("«atlas-own»"));
      await r.dropOwnFolder(); await wait(() => ${ts}.tours === n0);
      out.n2 = ${ts}.tours; await (await navigator.storage.getDirectory()).removeEntry("atlas-own", { recursive: true });
      atlas.modules().find((m) => m.id === "content/tours").openByTitle("Венеция"); // окно экскурсий — снова, как было
      return out; })()`);
    check("экскурсии: своя папка — её экскурсии вместе с общими, карандаш неактивен, в настройках, убрать",
      own.n1 === own.n0 + 1 && own.opened && own.penOff && own.folder?.ok && own.folder?.name === "atlas-own" && own.set && own.n2 === own.n0, JSON.stringify(own));
    // слайд-шоу аудиогида: сначала свои снимки рядом (от «Моих альбомов», photos-near-wanted), потом Commons; «Мои альбомы» отвечают
    // и без снимков рядом — пустым списком (точка в океане)
    const mySlides = await run(`(async () => { const ev = await import("./core/events.js"), t = await import("./content/tours.js");
      const empty = await new Promise((r) => { ev.emit("photos-near-wanted", { point: [-30, 0], ctx: atlas.ctx, reply: r }); setTimeout(() => r("нет ответа"), 8000); });
      const off = ev.on("photos-near-wanted", ({ reply }) => reply([{ id: "x", url: async () => "icons/te-192.png", caption: "Мой альбом · 01.01.2024", mine: true }]), { replay: false });
      const s = await t.tourSlides([24.7453, 59.4372]); off();
      return { empty: Array.isArray(empty) ? empty.length : empty, first: s[0]?.caption, mine: !!s[0]?.mine, url: await s[0]?.url?.(), n: s.length }; })()`);
    check("экскурсии: слайд-шоу аудиогида — сначала свои снимки рядом, потом Commons",
      mySlides.empty === 0 && mySlides.mine && mySlides.first === "Мой альбом · 01.01.2024" && mySlides.url === "icons/te-192.png" && mySlides.n >= 1, JSON.stringify(mySlides));
    // поиск экскурсии из строки поиска
    const found = await run(`(async () => { const i = document.querySelector(".search-box input"); i.value = "Будапешт"; i.dispatchEvent(new Event("input"));
      await new Promise((r) => setTimeout(r, 200)); return [...document.querySelectorAll(".tr-row-title")].map((r) => r.textContent); })()`);
    check("экскурсии: поиск из строки поиска", found.length >= 1 && found.every((t) => /Будапешт/.test(t)), JSON.stringify(found));
    await run(exitMode);
    await sleep(300);
    check("экскурсии: крестик значка — закрыть, остановки с карты убраны", await run(`document.querySelector('[data-panel="tours"]').hidden && !atlas.map.queryRenderedFeatures({ layers: ["tour-stops"] }).length`));
    await run(closeLayers);
  }

  // языки: кнопка в барабане, в столбике — языки с флагами; язык — панель слева с разделами и фразами,
  // в строке поиска — значок режима, ввод ищет фразу; крестик значка — обратно к поиску мест
  if (want("content/languages") && mods.some((m) => m.id === "content/languages")) {
    await run(openLayers("content/languages"));
    for (let i = 0; i < 40 && !(await run(`[...document.querySelectorAll(".layers-sub:not([hidden]) .layers-item, .panel:not([hidden]) .home-row")].length > 3`)); i++) await sleep(500);
    const langs = await run(`[...document.querySelectorAll(".layers-sub:not([hidden]) .layers-item, .panel:not([hidden]) .home-row")].map((b) => b.firstChild.textContent)`);
    check("языки: в столбике — языки", langs.length >= 5 && langs.some((l) => /Итальянский/.test(l)), JSON.stringify(langs));
    // уже у списка — значок раздела вместо логотипа, строка поиска ищет язык
    const ll = await run(`(async () => { const i = document.querySelector(".search-box input"); i.value = "итал"; i.dispatchEvent(new Event("input"));
      await new Promise((r) => setTimeout(r, 200)); const shown = [...document.querySelectorAll(".panel:not([hidden]) .home-row:not([hidden])")].map((b) => b.textContent);
      i.value = ""; i.dispatchEvent(new Event("input"));
      return { mode: document.querySelector(".search-toggle").classList.contains("mode"), placeholder: i.placeholder, shown }; })()`);
    check("языки: у списка — значок раздела на кнопке, поиск ищет язык", ll.mode && ll.placeholder === "Найти язык" && ll.shown.length === 1 && /Итальянский/.test(ll.shown[0]), JSON.stringify(ll));
    await run(`${itemFor("Итальянский")}.click(); true`);
    await sleep(800);
    const pb = await run(`({ panel: !document.querySelector('[data-panel="languages"]').hidden, title: document.querySelector('[data-panel="languages"] .panel-title span').textContent,
      tabs: [...document.querySelectorAll(".pb-tab")].map((t) => t.textContent), phrases: document.querySelectorAll(".pb-phrase").length,
      mode: document.querySelector(".search-toggle").classList.contains("mode"), placeholder: document.querySelector(".search-box input").placeholder,
      wheelOn: document.querySelector('.layers-circle[data-key="content/languages"]').classList.contains("on") })`);
    check("языки: разговорник открыт в панели, в поиске — значок режима", pb.panel && pb.title === "Итальянский" && pb.phrases > 20 && pb.tabs.length >= 2
      && pb.mode && pb.placeholder === "Найти фразу" && pb.wheelOn, JSON.stringify(pb));
    await shot("97-languages");
    const found = await run(`(async () => { const i = document.querySelector(".search-box input"); i.value = "спасибо"; i.dispatchEvent(new Event("input"));
      await new Promise((r) => setTimeout(r, 200)); const shown = [...document.querySelectorAll(".pb-phrase")].filter((b) => !b.hidden);
      return { shown: shown.length, all: shown.every((b) => b.textContent.toLowerCase().includes("спасибо")) }; })()`);
    check("языки: поиск фразы из строки поиска", found.shown > 0 && found.all, JSON.stringify(found));
    await run(`document.querySelector(".pb-phrase:not([hidden])").click(); true`);
    // стрелка назад — к списку языков
    const pbBack = await run(`(async () => { const b = document.querySelector('[data-panel="languages"] .tr-bar-left .pb-btn'); const title = b?.title; b?.click();
      await new Promise((r) => setTimeout(r, 300)); return { title, list: document.querySelectorAll('[data-panel="languages"] .home-row').length, head: document.querySelector('[data-panel="languages"] .panel-title span').textContent }; })()`);
    check("языки: стрелка назад в разговорнике — к списку языков", pbBack.title === "Все языки" && pbBack.list > 0 && pbBack.head === "Языки", JSON.stringify(pbBack));
    await run(exitMode);
    await sleep(300);
    const back = await run(`({ panel: document.querySelector('[data-panel="languages"]').hidden, mode: !document.querySelector(".search-toggle").classList.contains("mode"),
      placeholder: document.querySelector(".search-box input").placeholder })`);
    check("языки: крестик значка — обратно к поиску мест", back.panel && back.mode && back.placeholder === "Поиск", JSON.stringify(back));
    await run(closeLayers);
  }
}
