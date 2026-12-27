// Проверки фото, рельефа, пляжей, ветра, прогноза, GPS приложения, HEIC, размера, «Скачать район», спорта — часть tools/test.mjs (общие помощники приходят оттуда)
export default async function ({ CAR, PHONE, W, back, basemaps, check, clickAt, closeLayers, dark, exitMode, far, globe, idle, itemFor, items, left, lit, mods, nav, near, none, off, openLayers, picked, run, send, settingsToggle, shot, sleep, start, top, url, view, want }) {
  // фото: у Таллина издалека — только точки Commons, вблизи — миниатюры; снимки улиц Mapillary;
  // веб-камеры — по всему миру (QLever)
  if (want("photo/commons") && mods.some((m) => m.id === "photo/commons")) {
    const stats = `atlas.modules().find((m) => m.id === "photo/commons").stats()`;
    await run(`atlas.map.jumpTo({ center: [24.745, 59.437], zoom: 8.5 }); atlas.toggle("photo/commons", true).then(() => true)`);
    for (let i = 0; i < 50 && !(await run(`atlas.map.queryRenderedFeatures({ layers: ["photo-commons-dots"] }).length > 0`)); i++) await sleep(1000);
    await sleep(1500);
    const far = await run(`({ dots: atlas.map.queryRenderedFeatures({ layers: ["photo-commons-dots"] }).length,
      thumbs: atlas.map.queryRenderedFeatures({ layers: ["photo-commons"] }).length, loaded: ${stats}.thumbs })`);
    check("фото: издалека — только точки", far.dots > 0 && far.thumbs === 0 && far.loaded === 0, JSON.stringify(far));
    await shot("91-photo-dots");
    await run(`atlas.map.jumpTo({ center: [24.745, 59.437], zoom: 14 }); true`);
    for (let i = 0; i < 50 && !(await run(`atlas.map.getLayer("photo-commons") && atlas.map.queryRenderedFeatures({ layers: ["photo-commons"] }).length > 0`)); i++) await sleep(1000);
    const n = await run(`atlas.map.queryRenderedFeatures({ layers: ["photo-commons"] }).length`);
    const st = await run(`atlas.modules().find((m) => m.id === "photo/commons").stats()`);
    check("фото: снимки Commons", n > 0, `${n} на экране, ${JSON.stringify(st)}`);
    const p = await run(`(() => { const c = atlas.map.project(atlas.map.getCenter()); return atlas.map.queryRenderedFeatures({ layers: ["photo-commons"] })
      .map((f) => atlas.map.project(f.geometry.coordinates)).filter((q) => q.x > 30 && q.x < innerWidth - 70 && q.y > 80 && q.y < innerHeight - 120)
      .sort((a, b) => Math.hypot(a.x - c.x, a.y - c.y) - Math.hypot(b.x - c.x, b.y - c.y))[0]; })()`);
    if (p) {
      await clickAt(p.x, p.y);
      for (let i = 0; i < 10 && !(await run(`!!document.querySelector(".maplibregl-popup .popup-photo")`)); i++) await sleep(500);
      check("фото: щелчок — снимок в окне", await run(`!!document.querySelector(".maplibregl-popup .popup-photo")`));
      await shot("92-photo-commons");
      // налезающие точки — один кружок с числом снимков
      const cl = await run(`(() => { const f = atlas.map.queryRenderedFeatures({ layers: ["photo-commons-dots"] });
        const c = f.filter((x) => x.properties.cluster); return { clusters: c.length, max: Math.max(0, ...c.map((x) => x.properties.point_count)),
        labels: atlas.map.queryRenderedFeatures({ layers: ["photo-commons-count"] }).length, single: f.length - c.length }; })()`);
      check("фото: налезающие точки — кружок с числом", cl.clusters > 0 && cl.labels > 0 && cl.max > 1, JSON.stringify(cl));
      // лента внизу: снимки в кадре; щелчок — выделение и окно, двойной щелчок — галерея
      await run(`document.querySelector(".maplibregl-popup")?.remove(); true`);
      for (let i = 0; i < 20 && !(await run(`atlas.strip().items > 0`)); i++) await sleep(1000);
      const sb = await run(`(() => { const b = [...document.querySelectorAll(".photo-strip:not([hidden]) .photo-strip-item:not(.active)")]
          .find((e) => { const r = e.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth - 90; }); if (!b) return null;
        const r = b.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2, n: document.querySelectorAll(".photo-strip-item").length }; })()`);
      check("лента: снимки в кадре внизу", !!sb && sb.n > 0, JSON.stringify(sb));
      if (sb) {
        await clickAt(sb.x, sb.y);
        await sleep(1500);
        const sel = await run(`({ selected: atlas.strip().selected, active: !!document.querySelector(".photo-strip-item.active"),
          ring: atlas.map.getSource("photo-strip-selected").serialize().data.features.length, popup: !!document.querySelector(".maplibregl-popup .popup-photo") })`);
        check("лента: щелчок — снимок выделен и открыт", !!sel.selected && sel.active && sel.ring === 1 && sel.popup, JSON.stringify(sel));
        await shot("92c-photo-strip");
        await run(`document.querySelector(".photo-strip-item").dispatchEvent(new MouseEvent("dblclick", { bubbles: true })); true`);
        check("лента: двойной щелчок — галерея", (await run(`atlas.strip().gallery`)) > 0);
        const gal = await fetch(`${url}gallery.html`).then((r) => r.ok).catch(() => false);
        check("галерея: страница есть", gal);
        await run(`document.querySelector(".maplibregl-popup")?.remove(); true`);
      }
      // в центре города квадрат с 500 снимками делится на четыре
      for (let i = 0; i < 90 && (await run(`${stats}.dense`)) === 0; i++) await sleep(1000);
      const st2 = await run(stats);
      check("фото: густой квадрат делится", st2.dense > 0 && st2.cells.length > 4, `переполненных ${st2.dense}, квадратов ${st2.cells.length}, миниатюр ${st2.thumbs}`);
      await run(`document.querySelector(".maplibregl-popup")?.remove(); true`);
    }
    await run(`atlas.toggle("photo/commons", false).then(() => true)`);
    // снимки улиц: линии съёмки, щелчок — снимок, плеер сообщает положение камеры — точка со взглядом
    await run(`atlas.map.jumpTo({ center: [24.745, 59.437], zoom: 16 }); atlas.toggle("photo/streets", true).then(() => true)`);
    for (let i = 0; i < 40 && !(await run(`atlas.map.queryRenderedFeatures({ layers: ["photo-mly-images"] }).length > 0`)); i++) await sleep(1000);
    const mly = await run(`atlas.map.queryRenderedFeatures({ layers: ["photo-mly-lines", "photo-mly-images"] }).length`);
    check("снимки улиц: линии и точки Mapillary", mly > 0, `${mly}`);
    // точка, не закрытая кнопками и барабаном — щелчок попадёт в карту
    const mp = await run(`(() => atlas.map.queryRenderedFeatures({ layers: ["photo-mly-images"] }).map((f) => atlas.map.project(f.geometry.coordinates))
      .find((q) => document.elementFromPoint(q.x, q.y)?.classList.contains("maplibregl-canvas")))()`);
    check("снимки улиц: точки снимков вблизи", !!mp);
    if (mp) {
      await clickAt(mp.x, mp.y);
      for (let i = 0; i < 10 && !(await run(`!!document.querySelector(".maplibregl-popup .popup-photo")`)); i++) await sleep(500);
      check("снимки улиц: щелчок — снимок и «Смотреть в плеере»", await run(`!!document.querySelector(".maplibregl-popup .popup-photo")
        && [...document.querySelectorAll(".maplibregl-popup a")].some((a) => a.textContent === "Смотреть в плеере")`));
      await shot("92b-streets");
      await run(`document.querySelector(".maplibregl-popup")?.remove(); true`);
    }
    await run(`postMessage({ mapillary: { lng: 24.745, lat: 59.437, bearing: 90 } }, location.origin); true`);
    await sleep(500);
    check("снимки улиц: точка камеры от плеера", await run(`atlas.map.getSource("photo-mly-pos").serialize().data.features.length === 1`));
    const viewer = await fetch(`${url}viewer.html`).then((r) => r.ok).catch(() => false);
    check("снимки улиц: страница плеера есть", viewer);
    await run(`atlas.toggle("photo/streets", false).then(() => true)`);
    await run(`atlas.map.jumpTo({ center: [10, 50], zoom: 3 }); atlas.toggle("photo/webcams", true).then(() => true)`);
    await sleep(3000);
    const globe = await run(`atlas.map.queryRenderedFeatures({ layers: ["photo-webcams-dots", "photo-webcams"] }).length`);
    check("веб-камеры: на глобусе не видны", globe === 0, `${globe}`);
    await run(`atlas.map.jumpTo({ center: [24.745, 59.437], zoom: 8 }); true`);
    for (let i = 0; i < 45 && !(await run(`atlas.map.queryRenderedFeatures({ layers: ["photo-webcams-dots"] }).length > 0`)); i++) await sleep(1000);
    const cams = await run(`({ dots: atlas.map.queryRenderedFeatures({ layers: ["photo-webcams-dots"] }).length,
      pins: atlas.map.queryRenderedFeatures({ layers: ["photo-webcams"] }).length })`);
    check("веб-камеры: со «100 км» — точки, не значки", cams.dots > 0 && cams.pins === 0, JSON.stringify(cams));
    await shot("93-webcams");
    await run(`atlas.map.jumpTo({ center: [24.745, 59.437], zoom: 13 }); true`);
    await sleep(2000);
    const near = await run(`({ dots: atlas.map.queryRenderedFeatures({ layers: ["photo-webcams-dots"] }).length,
      pins: atlas.map.queryRenderedFeatures({ layers: ["photo-webcams"] }).length })`);
    check("веб-камеры: вблизи — значки", near.pins > 0 && near.dots === 0, JSON.stringify(near));
    // в ленте — только камеры со ссылкой прямо на картинку
    const camStrip = await run(`[...document.querySelectorAll(".photo-strip-item img")].map((i) => i.src).filter((s) => !s.includes("wikimedia")).length`);
    check("веб-камеры: в ленте — только с картинкой", camStrip <= near.pins, `${camStrip} в ленте`);
    await run(`atlas.toggle("photo/webcams", false).then(() => true)`);
  }

  // рельеф и горизонтали в горах: линии высот появились, 3D включается
  if (want("layers/contours") && mods.some((m) => m.id === "layers/contours")) {
    await run(`atlas.map.jumpTo({ center: [11.85, 46.55], zoom: 13 }); (async () => { await atlas.toggle("layers/contours", true); return true; })()`);
    for (let i = 0; i < 20 && !(await run(`atlas.map.getLayer("contours") ? atlas.map.queryRenderedFeatures({ layers: ["contours"] }).length > 0 : false`)); i++) await sleep(1000);
    await idle();
    const n = await run(`atlas.map.getLayer("contours") ? atlas.map.queryRenderedFeatures({ layers: ["contours"] }).length : -1`);
    // подписи высот — жирным шрифтом карты: шрифта нет — подписи пропали бы
    const nl = await run(`atlas.map.getLayer("contour-labels") ? atlas.map.queryRenderedFeatures({ layers: ["contour-labels"] }).length : -1`);
    check("горизонтали и подписи высот", n > 0 && nl > 0, `${n} линий, ${nl} подписей`);
    await shot("87-contours");
    const t3d = await run(`(async () => { await atlas.toggle("layers/terrain", true); atlas.map.jumpTo({ pitch: 60 }); await new Promise((r) => setTimeout(r, 4000)); const on = !!atlas.map.getTerrain(); return on; })()`);
    await shot("88-terrain3d");
    check("рельеф: тени и 3D одной кнопкой", t3d && await run(`!!atlas.map.getLayer("hillshade")`));
    await run(`(async () => { atlas.map.jumpTo({ pitch: 0 }); for (const id of ["layers/terrain", "layers/contours"]) await atlas.toggle(id, false); return true; })()`);
  }

  // пляжи (QLever), сёрфинг по всему миру и «Кайт в Эстонии» (kite-ee.json) у Таллина
  if (want("layers/beaches") && mods.some((m) => m.id === "layers/beaches")) {
    await run(`atlas.map.jumpTo({ center: [24.65, 59.47], zoom: 10.5 }); (async () => { for (const id of ["layers/beaches", "layers/surf", "layers/kite-ee"]) await atlas.toggle(id, true); return true; })()`);
    for (let i = 0; i < 45 && !(await run(`atlas.map.getLayer("beaches") && atlas.map.queryRenderedFeatures({ layers: ["beaches"] }).length > 0`)); i++) await sleep(1000);
    const eeStats = `atlas.modules().find((m) => m.id === "layers/kite-ee").stats()`;
    const b = await run(`({ beaches: atlas.map.queryRenderedFeatures({ layers: ["beaches"] }).length, ee: atlas.map.queryRenderedFeatures({ layers: ["kite-ee"] }).length, ...${eeStats} })`);
    check("пляжи и «Кайт в Эстонии»: споты, места «не катаются» и пути из файла", b.beaches > 0 && b.ee > 0 && b.points >= 250 && b.lines === 15, JSON.stringify({ ...b, kite: undefined }));
    // окно спота — как окно места (Грегори 2026-11-21): описание, ветер для спота, «Кайт: …», кнопки; таблица на 7 дней
    // со строкой «Кайт» — лента внизу по значку погоды под крестиком
    const spotPt = await run(`(() => { const f = atlas.map.queryRenderedFeatures({ layers: ["kite-ee"] }).filter((f) => f.properties.kind !== "kite-bad")
      .map((f) => atlas.map.project(f.geometry.coordinates)).find((q) => q.x > 40 && q.x < innerWidth - 90 && q.y > 120 && q.y < innerHeight - 160); return f && [f.x, f.y]; })()`);
    if (spotPt) {
      for (const type of ["mousePressed", "mouseReleased"]) await send("Input.dispatchMouseEvent", { type, x: spotPt[0], y: spotPt[1], button: "left", clickCount: 1 });
      for (let i = 0; i < 30 && !(await run(`/^Кайт: /.test(document.querySelector(".maplibregl-popup .wx-kite")?.textContent || "") && !!document.querySelector(".maplibregl-popup .wx-chip:not([hidden])")`)); i++) await sleep(500);
      await run(`document.querySelector(".maplibregl-popup .wx-chip")?.click(); true`);
      for (let i = 0; i < 30 && !(await run(`!!document.querySelector(".wx-bar:not([hidden]) .wx-k")`)); i++) await sleep(500);
      const spot = await run(`(() => { const p = document.querySelector(".maplibregl-popup"), b = document.querySelector(".wx-bar"); return p && { title: p.querySelector(".popup-title")?.textContent,
        dirs: p.querySelector(".kite-dirs")?.textContent, kite: p.querySelector(".wx-kite")?.textContent, grid: !!p.querySelector(".wx-grid"),
        buttons: p.querySelectorAll(".go-actions .go-act").length, bar: !b.hidden, days: b.querySelectorAll(".wx-dayname").length,
        cols: b.querySelectorAll(".wx-h").length, kiteRow: b.querySelectorAll(".wx-k").length, dark: b.querySelectorAll(".wx-h.wx-dark").length }; })()`);
      await shot("89b-spot-weather");
      check("кайт-спот: окно как у места — ветер для спота, «Кайт: …», кнопки; таблица на 7 дней со строкой «Кайт» — в ленте внизу",
        !!spot && /^Ветер для спота: [СЮЗВ]/.test(spot.dirs || "") && /^Кайт: /.test(spot.kite || "") && !spot.grid && spot.buttons > 0
        && spot.bar && spot.days >= 7 && spot.cols >= 48 && spot.kiteRow === spot.cols && spot.dark > 10, JSON.stringify(spot));
      await run(`document.querySelector(".wx-bar-x").click(); true`);
      // «Мои споты» (Грегори 2026-11-12): звёздочка в окне спота → в списке раздела полоса на 7 дней; щелчок — карта к споту и его окно; крестик — убрать
      const title = spot.title;
      await run(`document.querySelector(".maplibregl-popup .popup-star").click(); true`);
      const starOn = await run(`document.querySelector(".maplibregl-popup .popup-star").classList.contains("on")`);
      await run(`document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true })); true`);
      await run(openLayers("content/spots"));
      const ms = `atlas.modules().find((m) => m.id === "content/spots").stats()`;
      for (let i = 0; i < 30 && !(await run(`${ms}.rows > 0`)); i++) await sleep(500);
      const fav = await run(`(() => { const s = ${ms}, r = document.querySelector(".ks-row"); return { ...s, name: r?.querySelector(".ks-name")?.textContent,
        cells: r?.querySelectorAll(".ks-strip > i").length, dark: r?.querySelectorAll(".ks-strip > i.ks-dark").length }; })()`);
      await shot("89d-my-spots");
      await run(`document.querySelector(".ks-row").click(); true`);
      for (let i = 0; i < 30 && !(await run(`!!document.querySelector(".maplibregl-popup .wx-kite")`)); i++) await sleep(500);
      const back = await run(`document.querySelector(".maplibregl-popup .popup-title")?.textContent`);
      await run(`document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true })); true`);
      await run(`document.querySelector(".ks-line .search-delete").click(); true`);
      await sleep(300);
      const left = await run(`${ms}.favorites`);
      check("мои споты: звёздочка — в списке, полоса на 7 дней с ночью, щелчок — окно спота, крестик — убрать",
        starOn && fav.favorites === 1 && fav.name === title && fav.cells >= 48 && fav.dark > 10 && fav.wins.length === 1 && back === title && left === 0,
        JSON.stringify({ starOn, fav, back, left }));
      await run(`document.querySelector('[data-panel="spots"] .panel-btn[title=Закрыть]')?.click(); true`);
    }
    // правила безопасности кайта (Грегори 2026-11-12): от 6 м/с; с берега без спасателей — запрещено; направление спота
    const rates = await run(`import("./core/forecast.js").then(({ kiteRate: k }) => { const s = { sea: "0000000011111111", dirs: "SW,W,NW" }; // вода с юга до севера через запад
      return [k(9, 12, 270, s), k(9, 12, 90, s), k(9, 12, 90, { ...s, rescue: true }), k(5, 7, 270, s), k(9, 12, 180, s), k(15, 19, 270, s),
        k(10, 24, 270, s), k(9, 12, 270, { ...s, off: "W" }), k(9, 12, 247, s), k(9, 12, 180, { sea: s.sea })].join(","); })`);
    check("кайт: от 6 м/с; с берега — запрещено (при спасателях — оранжевое); направление спота; шторм",
      rates === "good,off,rescue,calm,dir,strong,storm,off,good,good", rates);
    await run(`atlas.toggle("weather/wind", true).then(() => true)`);
    for (let i = 0; i < 30 && !(await run(`${eeStats}.rated > 0`)); i++) await sleep(500);
    await sleep(800);
    const ring = await run(`(() => { const s = ${eeStats}; const levels = Object.values(s.kite);
      return { rated: s.rated, levels, layer: !!atlas.map.getLayer("kite-ee-kite"), drawn: atlas.map.queryRenderedFeatures({ layers: ["kite-ee-kite"] }).length }; })()`);
    check("кайт: при ветре споты в кадре оценены, на карте кольца — только рекомендации (без красного)",
      ring.rated > 0 && ring.layer && ring.levels.every((l) => /^(good|strong)$/.test(l)) && (ring.levels.length === 0 || ring.drawn > 0), JSON.stringify(ring));
    await shot("89c-kite-rings");
    // ползунок времени двигает и кольца (Грегори 2026-11-12: «направление меняется — и кружок должен реагировать»):
    // на каждом дневном шаге следующих дней кольца пересчитаны на это время
    const wind = `atlas.modules().find((m) => m.id === "weather/wind")`;
    const steps = [];
    // шаги — по местным часам от начала полосы: дневные 09:00 и 12:00 следующих четырёх дней
    const first = await run(`new Date().getHours()`);
    const day = [];
    for (let i = 1; i < 40 && day.length < 8; i++) if ([9, 12].includes((first - (first % 3) + 3 * i) % 24)) day.push(i);
    for (const i of day) {
      await run(`${wind}.setStep(${i}); true`);
      await sleep(900);
      steps.push(await run(`(() => { const s = ${eeStats}, at = ${wind}.stats().at; return { i: ${i}, h: new Date(at * 1000).getHours(), same: s.at === at, levels: Object.values(s.kite).join(""),
        drawn: atlas.map.queryRenderedFeatures({ layers: ["kite-ee-kite"] }).length }; })()`));
    }
    check("кайт: ползунок времени — кольца пересчитаны на выбранное время на каждом шаге",
      steps.length === 8 && steps.every((x) => x.same && [9, 12].includes(x.h) && (x.levels === "" || x.drawn > 0)), JSON.stringify(steps));
    // окно спота, лента и ползунок связаны (Грегори 2026-11-12): ползунок — рамка в ленте и «Кайт: …» окна на это время;
    // щелчок по столбцу — ползунок; «Кайт» над «Ветром»
    // карта могла уйти к споту («Мои споты») — точку спота взять заново
    const spotPt2 = await run(`(() => { const f = atlas.map.queryRenderedFeatures({ layers: ["kite-ee"] }).filter((f) => f.properties.kind !== "kite-bad")
      .map((f) => atlas.map.project(f.geometry.coordinates)).find((q) => q.x > 40 && q.x < innerWidth - 90 && q.y > 120 && q.y < innerHeight - 160); return f && [f.x, f.y]; })()`);
    if (spotPt2) {
      await run(`${wind}.setStep(0); true`);
      await sleep(400);
      for (const type of ["mousePressed", "mouseReleased"]) await send("Input.dispatchMouseEvent", { type, x: spotPt2[0], y: spotPt2[1], button: "left", clickCount: 1 });
      for (let i = 0; i < 30 && !(await run(`!!document.querySelector(".maplibregl-popup .wx-chip:not([hidden])")`)); i++) await sleep(500);
      await run(`document.querySelector(".maplibregl-popup .wx-chip")?.click(); true`);
      for (let i = 0; i < 30 && !(await run(`!!document.querySelector(".wx-bar:not([hidden]) .wx-k")`)); i++) await sleep(500);
      const link = await run(`(async () => { const b = document.querySelector(".wx-bar:not([hidden])"), wait = (ms) => new Promise((r) => setTimeout(r, ms));
        if (!b?.querySelector(".wx-k")) return { none: [...document.querySelectorAll(".maplibregl-popup .popup-title")].map((t) => t.textContent) };
        const rows = [...b.querySelectorAll(".wx-grid th")].map((t) => t.textContent).filter(Boolean);
        ${wind}.setStep(6); await wait(300);
        const atH = b.querySelector(".wx-h.wx-at")?.textContent, barH = new Date(${wind}.stats().at * 1000).getHours();
        const kite = document.querySelector(".maplibregl-popup .wx-kite")?.textContent || "";
        const td = [...b.querySelectorAll(".wx-h:not(.wx-past)")][10]; td.click(); await wait(300);
        const clicked = Number(td.textContent), barAfter = new Date(${wind}.stats().at * 1000).getHours();
        return { rows: rows.slice(0, 5), atH, barH, kite, clicked, barAfter, framed: td.classList.contains("wx-at") }; })()`);
      check("окно спота, лента и ползунок ветра связаны: ползунок двигает рамку и «Кайт: …» окна, щелчок по столбцу — ползунок; «Кайт» над «Ветром»",
        link.rows.join() === "Часы,°C,Откуда,Кайт,Ветер" && Number(link.atH) === link.barH && new RegExp(`· ${String(link.barH).padStart(2, "0")}:00`).test(link.kite)
        && link.clicked === link.barAfter && link.framed, JSON.stringify(link));
      await run(`document.querySelector(".wx-bar-x").click(); document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true })); true`);
    }
    await run(`${wind}.setStep(0); atlas.toggle("weather/wind", false).then(() => true)`);
    await sleep(600);
    const ringOff = await run(`({ kite: Object.keys(${eeStats}.kite).length, drawn: atlas.map.queryRenderedFeatures({ layers: ["kite-ee-kite"] }).length })`);
    check("кайт: ветер выключен — колец нет", ringOff.kite === 0 && ringOff.drawn === 0, JSON.stringify(ringOff));
    await shot("89-beaches-surf");
    await run(`(async () => { for (const id of ["layers/beaches", "layers/surf", "layers/kite-ee"]) await atlas.toggle(id, false); return true; })()`);
  }

  // погода: стрелки ветра с силой в м/с, прогноз по щелчку, радар осадков
  if (want("weather/wind") && mods.some((m) => m.id === "weather/wind")) {
    // своя кнопка «Погода» под плеерами (Грегори 2026-12-27): тучка с солнышком, без барабана — показать и скрыть ленту
    // прогноза, показана — с крестиком; ветер и осадки сами не включаются; крестик самой ленты — кнопка гаснет
    const wb = await run(`(async () => { const wait = (ms) => new Promise((r) => setTimeout(r, ms)), b = document.querySelector(".weather-toggle"), P = document.querySelector(".player-toggle");
      const bar = () => !document.querySelector(".wx-bar").hidden, x = () => !!b.querySelector(".layers-clear:not([hidden])"), pos = () => JSON.stringify(b.getBoundingClientRect());
      const heavy = () => atlas.modules().some((m) => (m.id === "weather/wind" || m.id === "weather/radar") && m.active);
      const p0 = pos(), s0 = { bar: bar(), x: x(), title: b.title, open: b.classList.contains("open") };
      b.click(); await wait(600);
      const s1 = { bar: bar(), x: x(), title: b.title, open: b.classList.contains("open"), heavy: heavy(), name: document.querySelector(".wx-bar-name").textContent,
        drum: !!document.querySelector(".wheel-weather"), still: pos() === p0,
        head: [...document.querySelector(".wx-bar-top").children].filter((c) => !c.hidden).map((c) => c.dataset.id || c.className.split(" ").at(-1)).join(),
        left: document.querySelector(".wx-bar-name").getBoundingClientRect().left - document.querySelector(".wx-bar").getBoundingClientRect().left < 20,
        right: document.querySelector(".wx-bar").getBoundingClientRect().right - document.querySelector(".wx-bar-x").getBoundingClientRect().right < 20,
        now: /Сейчас/.test(document.querySelector(".wx-bar-top").textContent) };
      b.click(); await wait(400);
      const s2 = { bar: bar(), x: x(), title: b.title, open: b.classList.contains("open") };
      b.click(); await wait(400); document.querySelector(".wx-bar-x").click(); await wait(300);
      const s3 = { bar: bar(), x: x(), open: b.classList.contains("open") };
      return { s0, s1, s2, s3, under: b.getBoundingClientRect().top > P.getBoundingClientRect().top, icon: !!b.querySelector("circle") }; })()`);
    // лента открыта кнопкой «Погода» — поиск места строкой поиска: лента переезжает на найденное (окна места нет, только булавка)
    const viaSearch = await run(`(async () => { const wait = (ms) => new Promise((r) => setTimeout(r, ms)), b = document.querySelector(".weather-toggle");
      if (document.body.classList.contains("search-hidden")) { document.querySelector(".search-toggle").click(); await wait(400); }
      b.click(); await wait(800);
      const before = document.querySelector(".wx-bar-name").textContent, i = document.querySelector(".search-box input");
      i.value = "Tallinn"; i.dispatchEvent(new Event("input")); i.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" }));
      for (let t = 0; t < 40 && !document.querySelector(".search-results:not([hidden]) > .search-scroll > .search-item:not(.search-everywhere)"); t++) await wait(250);
      const r = document.querySelector(".search-results > .search-scroll > .search-item:not(.search-everywhere)");
      if (!r) return { found: false };
      r.click();
      for (let t = 0; t < 20 && document.querySelector(".wx-bar-name").textContent === before; t++) await wait(250);
      const res = { found: true, before, after: document.querySelector(".wx-bar-name").textContent, input: i.value, bar: !document.querySelector(".wx-bar").hidden };
      document.querySelector(".wx-bar-x").click(); await wait(300); return res; })()`);
    check("погода: лента открыта кнопкой «Погода» — после поиска переезжает на найденное место, слева его название",
      !viaSearch.found || (viaSearch.bar && viaSearch.before === "Центр карты" && viaSearch.after === viaSearch.input), JSON.stringify(viaSearch));
    check("погода: своя кнопка под плеерами — тучка с солнышком, показать и скрыть ленту прогноза (показана — с крестиком), без барабана; ветер и осадки не включаются; крестик ленты — кнопка гаснет; в шапке ленты слева место, справа «Ветер», «Осадки», крестик, «Сейчас» нет",
      wb.under && wb.icon && !wb.s0.bar && !wb.s0.x && !wb.s0.open && wb.s0.title === "Показать погоду"
      && wb.s1.bar && wb.s1.x && wb.s1.open && wb.s1.title === "Скрыть погоду" && !wb.s1.heavy && wb.s1.name === "Центр карты" && !wb.s1.drum && wb.s1.still && wb.s1.head === "wx-bar-name,weather/wind,weather/radar,wx-bar-x" && wb.s1.left && wb.s1.right && !wb.s1.now
      && !wb.s2.bar && !wb.s2.x && !wb.s2.open && wb.s2.title === "Показать погоду" && !wb.s3.bar && !wb.s3.x && !wb.s3.open, JSON.stringify(wb));
    // до трёх кнопок барабан не крутится (Грегори 2026-12-27): карусель «Погода» в «Слоях» — «Ветер» и «Осадки» по порядку
    const still = await run(`(async () => { const wait = (ms) => new Promise((r) => setTimeout(r, ms)), A = document.querySelector(".wheel-toggle");
      window.__holdDrums = true; if (!A.classList.contains("open")) A.click(); await wait(600);
      const g = [...document.querySelectorAll(".wheel-layers .layers-circle")].find((c) => c.dataset.key === "weather");
      g?.click(); await wait(700);
      const sub = document.querySelector(".layers-sub.carousel:not([hidden]):not(.melting)"), cells = () => [...(sub?.querySelectorAll(".wheel-cell") || [])];
      const ys = () => cells().map((c) => Math.round(c.getBoundingClientRect().top)).join();
      const y0 = ys(), keys = cells().map((c) => c.querySelector("[data-key]")?.dataset.key).join();
      sub?.dispatchEvent(new WheelEvent("wheel", { deltaY: 300, bubbles: true, cancelable: true })); await wait(900);
      const y1 = ys();
      // палец: тянут вверх — стоит
      const tgt = cells()[0]?.querySelector("[data-key]"), q = tgt?.getBoundingClientRect(), at = (y) => ({ bubbles: true, pointerId: 7, button: 0, clientX: q.left + 10, clientY: y });
      if (tgt) { tgt.dispatchEvent(new PointerEvent("pointerdown", at(q.top + 10))); tgt.dispatchEvent(new PointerEvent("pointermove", at(q.top - 30))); tgt.dispatchEvent(new PointerEvent("pointermove", at(q.top - 60)));
        tgt.dispatchEvent(new PointerEvent("pointerup", at(q.top - 60))); }
      await wait(900);
      const y2 = ys(), sorted = y0.split(",").map(Number).every((v, k, a) => !k || v > a[k - 1]), n = cells().length;
      A.click(); await wait(1200); window.__holdDrums = false;
      return { n, keys, y0, y1, y2, sorted, sub: !!sub, group: !!g }; })()`);
    check("колесо: до трёх кнопок барабан не крутится — ни колёсиком, ни пальцем; кнопки по порядку сверху вниз",
      still.sub && still.keys === "weather/wind,weather/radar" && still.y0 === still.y1 && still.y0 === still.y2 && still.sorted, JSON.stringify(still));
    await run(`atlas.map.jumpTo({ center: [24.7, 59.45], zoom: 9 }); atlas.toggle("weather/wind", true).then(() => true)`);
    for (let i = 0; i < 20 && !(await run(`atlas.map.getLayer("wind") && atlas.map.queryRenderedFeatures({ layers: ["wind"] }).length > 0`)); i++) await sleep(1000);
    const w = await run(`atlas.map.queryRenderedFeatures({ layers: ["wind"] }).map((f) => f.properties.ms)`);
    check("ветер: узлы сетки (щёлкаются, прогноз)", w.length > 0, `${w.length} узлов, ${w.slice(0, 5).join(", ")} м/с`);
    // слой ветра ленту прогноза не открывает (Грегори 2026-12-27: «раздели их»); ленту — кнопка «Погода»
    const noBar = await run(`document.querySelector(".wx-bar").hidden`);
    check("ветер: включение слоя не открывает ленту прогноза", noBar, JSON.stringify(noBar));
    await run(`document.querySelector(".weather-toggle").click(); true`);
    // лента прогноза вместо ползунка (Грегори 2026-11-14): 5 прошедших дней (бледнее) и 7 вперёд по 3 часа,
    // в рамке и в виду — сейчас; в шапке — кнопки «Ветер» (включён — затенена) и «Осадки»; кнопки карты не закрывает
    // (на телефоне лента лежит под ними — кнопки поверх и нажимаются, Грегори 2026-11-15)
    const wind = `atlas.modules().find((m) => m.id === "weather/wind")`;
    for (let i = 0; i < 20 && !(await run(`document.querySelectorAll(".wx-bar .wx-h").length > 0`)); i++) await sleep(500);
    await sleep(300);
    const barNow = await run(`(() => { const b = document.querySelector(".wx-bar"), r = b.getBoundingClientRect(),
      hit = [...document.querySelectorAll(".btn.glass, .wheel-toggle, .places-toggle")].filter((x) => x.offsetParent).some((x) => { const q = x.getBoundingClientRect(); return q.right > r.left && q.left < r.right && q.bottom > r.top && q.top < r.bottom
        && !x.contains(document.elementFromPoint((q.left + q.right) / 2, (q.top + q.bottom) / 2)); });
      const hs = [...b.querySelectorAll(".wx-h")], at = b.querySelector(".wx-h.wx-at"), q = at?.getBoundingClientRect(), w = b.querySelector(".wx-grid-wrap").getBoundingClientRect();
      return { shown: !b.hidden, name: b.querySelector(".wx-bar-name").textContent, when: b.dataset.when, cols: hs.length,
        past: b.querySelectorAll(".wx-h.wx-past").length, atIdx: hs.indexOf(at), inView: !!q && q.left >= w.left && q.right <= w.right + 1,
        layers: [...b.querySelectorAll(".wx-bar-layer")].map((x) => x.classList.contains("on")).join(), hit,
        gust: atlas.map.queryRenderedFeatures({ layers: ["wind"] })[0]?.properties.gl }; })()`);
    // заливка цветом силы ветра, как у Windy (Грегори 2026-11-12): картинка под подписями, перекрашивается со временем
    const fill0 = await run(`({ layer: !!atlas.map.getLayer("wind-fill"), below: (() => { const ls = atlas.map.getStyle().layers.map((l) => l.id); return ls.indexOf("wind-fill") < ls.indexOf("wind"); })(), ...${wind}.stats().fill })`);
    const before = await run(`JSON.stringify(atlas.map.queryRenderedFeatures({ layers: ["wind"] }).map((f) => f.properties.dir).slice(0, 8))`);
    // щелчок по столбцу ленты на 20 шагов вперёд — стрелки на это время
    await run(`(() => { const hs = [...document.querySelectorAll(".wx-bar .wx-h")]; hs[hs.findIndex((x) => x.classList.contains("wx-at")) + 20].click(); return true; })()`);
    await sleep(800);
    const later = await run(`({ at: ${wind}.stats().at, when: document.querySelector(".wx-bar").dataset.when,
      dirs: JSON.stringify(atlas.map.queryRenderedFeatures({ layers: ["wind"] }).map((f) => f.properties.dir).slice(0, 8)) })`);
    const fill1 = await run(`${wind}.stats().fill`);
    check("ветер: заливка цветом силы ветра под штрихами, плавная; время ленты перекрашивает", fill0.layer && fill0.below && fill0.w > 50 && fill0.painted > fill0.w * fill0.h * 0.8 && fill1.sum !== fill0.sum,
      JSON.stringify({ fill0, fill1 }));
    check("ветер: лента прогноза — 5 дней назад и 7 вперёд по 3 часа, в рамке и в виду сейчас, кнопки «Ветер» (вкл.) и «Осадки»; столбец — стрелки на его время; кнопки не закрывает",
      barNow.shown && barNow.name === "Центр карты" && barNow.when === "Сейчас" && barNow.cols >= 94 && barNow.past >= 40 && barNow.atIdx === barNow.past && barNow.inView
      && barNow.layers === "true,false" && !barNow.hit && /^ [0-9]+$/.test(barNow.gust)
      && later.at > Date.now() / 1000 + 50 * 3600 && later.when !== "Сейчас" && later.dirs !== before, JSON.stringify({ barNow, later: { at: later.at, when: later.when }, same: later.dirs === before, before, dirs: later.dirs }));
    // стрелка ближе к центру — у краёв её закрывают строка поиска и кнопки
    const p = await run(`(() => { const c = atlas.map.project(atlas.map.getCenter()); return atlas.map.queryRenderedFeatures({ layers: ["wind"] })
      .map((f) => atlas.map.project(f.geometry.coordinates)).filter((q) => q.x > 30 && q.x < innerWidth - 70 && q.y > 80 && q.y < document.querySelector(".wx-bar").getBoundingClientRect().top - 40)
      .sort((a, b) => Math.hypot(a.x - c.x, a.y - c.y) - Math.hypot(b.x - c.x, b.y - c.y))[0]; })()`);
    await clickAt(p.x, p.y);
    for (let i = 0; i < 10 && !(await run(`/порывы/.test(document.querySelector(".maplibregl-popup .wx-now")?.textContent || "")`)); i++) await sleep(500);
    await sleep(1200);
    const fc = await run(`({ sub: document.querySelector(".maplibregl-popup .wx-view .popup-sub")?.textContent, bar: document.querySelector(".wx-bar").dataset.when,
      name: document.querySelector(".wx-bar-name").textContent, head: document.querySelector(".maplibregl-popup .wx-now")?.textContent,
      above: document.querySelector(".maplibregl-popup").getBoundingClientRect().bottom <= document.querySelector(".wx-bar").getBoundingClientRect().top + 1 })`);
    check("ветер: щелчок по узлу — окно погоды в точке на время ленты, лента остаётся, где была; окно над лентой",
      fc.sub?.includes(fc.bar.split(" · ")[1]) && fc.bar !== "Сейчас" && fc.name === "Центр карты" && /порывы/.test(fc.head) && fc.above, JSON.stringify(fc));
    // бегущие линии (Грегори 2026-11-13: «как в Windy с анимацией»): частицы бегут, на холсте есть линии;
    // карту двигают — линий нет; узлы сетки невидимы (стрелок нет)
    await run(`document.querySelector(".maplibregl-popup")?.remove(); true`);
    const fl0 = await run(`${wind}.stats().flow`);
    await sleep(1500);
    const fl1 = await run(`(() => { const c = document.querySelector(".wind-flow"), g = c.getContext("2d"), d = g.getImageData(0, 0, c.width, c.height).data;
      let lit = 0; for (let i = 3; i < d.length; i += 4 * 7) if (d[i] > 40) lit++;
      return { ...${wind}.stats().flow, lit, under: c.previousElementSibling === atlas.map.getCanvas(), arrows: atlas.map.getPaintProperty("wind", "icon-opacity") }; })()`);
    const flMove = await run(`(async () => { atlas.map.panBy([40, 0], { duration: 600 }); await new Promise((r) => setTimeout(r, 300));
      const c = document.querySelector(".wind-flow"), d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data;
      let lit = 0; for (let i = 3; i < d.length; i += 4 * 7) if (d[i] > 40) lit++;
      await new Promise((r) => setTimeout(r, 1500)); return { lit, after: ${wind}.stats().flow.frames }; })()`);
    check("ветер: бегущие линии — частицы бегут по полю ветра, при движении карты спрятаны; стрелок нет",
      fl1.on && fl1.particles > 100 && fl1.cells > 100 && fl1.frames > fl0.frames + 5 && fl1.lit > 50 && fl1.under && fl1.arrows === 0
      && flMove.lit === 0 && flMove.after > fl1.frames, JSON.stringify({ fl0, fl1, flMove }));
    await shot("90-wind");
    // крестик ленты — лента ушла, ветер остался, время — сейчас
    await run(`document.querySelector(".maplibregl-popup")?.remove(); document.querySelector(".wx-bar-x").click(); true`);
    await sleep(500);
    const off = await run(`({ bar: document.querySelector(".wx-bar").hidden, layer: !!atlas.map.getLayer("wind"), on: ${wind}.active, at: ${wind}.stats().at })`);
    check("ветер: крестик ленты прогноза закрывает её, ветер остаётся — на сейчас", off.bar && off.layer && off.on && off.at == null, JSON.stringify(off));
    await run(`atlas.toggle("weather/wind", false).then(() => true)`);
    await run(`atlas.map.jumpTo({ center: [15, 52], zoom: 4 }); atlas.toggle("weather/radar", true).then(() => true)`);
    await sleep(3000);
    const frames = await run(`atlas.map.getStyle().layers.filter((l) => l.id.startsWith("radar-")).length`);
    check("осадки: кадры радара", frames > 0, `${frames}`);
    await idle();
    await shot("91-radar");
    await run(`atlas.toggle("weather/radar", false).then(() => true)`);
  }

  // погода места (Грегори 2026-11-14): под крестиком окна места — температура и осадки; щелчок — окно погоды
  // и лента прогноза внизу, тяжёлые «Ветер» и «Осадки» сами не включаются (кнопки в шапке ленты); лента подписана местом;
  // «Назад» — снова окно места, ленты нет
  if (want("core/forecast")) {
    await run(`atlas.map.jumpTo({ center: [24.75, 59.437], zoom: 11 }); true`);
    await idle();
    await clickAt(...(CAR ? [640, 100] : [40, 400])); // на магнитоле в 40, 400 — подпись Табасалу
    for (let i = 0; i < 20 && !(await run(`!!document.querySelector(".maplibregl-popup .wx-chip:not([hidden])")`)); i++) await sleep(500);
    const chip = await run(`(() => { const c = document.querySelector(".maplibregl-popup .wx-chip"), x = document.querySelector(".maplibregl-popup-close-button");
      const q = c?.getBoundingClientRect(), r = x?.getBoundingClientRect(), t = document.querySelector(".maplibregl-popup .popup-coords")?.getBoundingClientRect();
      return { text: c?.textContent, under: !!q && q.top >= r.bottom - 2 && Math.abs((q.left + q.right) / 2 - (r.left + r.right) / 2) < 30, clear: !!t && t.right <= q.left + 1 }; })()`);
    check("погода места: под крестиком окна — температура и осадки, текст не заходит под них",
      /^-?[0-9]+°[0-9]+(,[0-9])?↑$/.test(chip.text) && chip.under && chip.clear, JSON.stringify(chip));
    await run(`document.querySelector(".maplibregl-popup .wx-chip").click(); true`);
    for (let i = 0; i < 20 && !(await run(`document.querySelectorAll(".wx-bar .wx-h").length > 0`)); i++) await sleep(500);
    await sleep(500);
    // щелчок по значку — лента внизу, окно места не меняется (Грегори 2026-11-14: «не меняй окно»)
    const wx = await run(`(() => { const b = document.querySelector(".wx-bar"), hs = [...b.querySelectorAll(".wx-h")], c = document.querySelector(".maplibregl-popup .wx-chip");
      return { coords: !!document.querySelector(".maplibregl-popup .popup-coords"), on: c.classList.contains("on"), wind: !!c.querySelector(".wx-dir"),
        bar: !b.hidden, name: b.querySelector(".wx-bar-name").textContent, title: [".popup-title", ".popup-sub", ".popup-coords"].map((q) => document.querySelector(".maplibregl-popup " + q)?.textContent).find(Boolean),
        rows: [...b.querySelectorAll(".wx-grid tr:not(.wx-days-row)")].map((tr) => tr.querySelector("th").textContent || (tr.classList.contains("wx-sky-row") ? "☀" : "?")).join(),
        sky: [...b.querySelectorAll(".wx-sky")].filter((td) => td.querySelector("svg") && td.title).length, skyN: b.querySelectorAll(".wx-sky").length, past: b.querySelectorAll(".wx-h.wx-past").length, atIdx: hs.indexOf(b.querySelector(".wx-h.wx-at")),
        heavy: !!atlas.map.getLayer("wind") || atlas.map.getStyle().layers.some((l) => l.id.startsWith("radar-")),
        above: document.querySelector(".maplibregl-popup").getBoundingClientRect().bottom <= b.getBoundingClientRect().top + 1 }; })()`);
    check("погода места: щелчок по значку — лента прогноза на место, подписана им (сейчас в рамке, прошлое есть), окно места то же, значок затенён, в нём стрелка ветра; ветер и осадки не включились",
      wx.coords && wx.on && wx.wind && wx.bar && !!wx.name && wx.name === wx.title && wx.past >= 40 && wx.atIdx === wx.past && !wx.heavy && wx.above, JSON.stringify(wx));
    // порядок строк ленты — как у Windy (Грегори 2026-11-14), под часами — значок погоды у каждого шага
    check("погода места: строки ленты — часы, значок погоды, °C, откуда, ветер, порывы, осадки",
      /^Часы,☀,°C,Откуда,Ветер,Порывы,Осадки(,Волна)?$/.test(wx.rows) && wx.skyN >= 94 && wx.sky === wx.skyN, JSON.stringify({ rows: wx.rows, sky: wx.sky, skyN: wx.skyN }));
    await shot("92-place-weather");
    // окно раздела слева и сообщение — выше ленты (Грегори 2026-11-17: на магнитоле окно настроек заходило на ленту)
    const clear = await run(`(async () => { (await import("./core/events.js")).emit("settings-open"); await new Promise((r) => setTimeout(r, 800));
      atlas.ctx.status("Проба сообщения"); await new Promise((r) => setTimeout(r, 200));
      const bar = document.querySelector(".wx-bar").getBoundingClientRect().top, p = document.querySelector('[data-panel="settings"]').getBoundingClientRect().bottom, s = document.querySelector(".status").getBoundingClientRect().bottom;
      document.querySelector('[data-panel="settings"] .panel-btn[title=Закрыть]').click(); atlas.ctx.status("");
      return { bar: Math.round(bar), panel: Math.round(p), status: Math.round(s) }; })()`);
    check("погода места: окно слева и сообщение — выше ленты прогноза", clear.panel <= clear.bar && clear.status <= clear.bar, JSON.stringify(clear));
    // колесо мыши листает ленту вбок: к себе — назад, в прошлое (Грегори 2026-11-14: «наоборот»)
    const wheel = await run(`(() => { const w = document.querySelector(".wx-bar .wx-grid-wrap"), s0 = w.scrollLeft;
      w.dispatchEvent(new WheelEvent("wheel", { deltaY: 300, bubbles: true, cancelable: true })); return { s0, s1: w.scrollLeft }; })()`);
    check("погода места: колесо мыши к себе листает ленту назад", wheel.s1 < wheel.s0, JSON.stringify(wheel));
    // столбец ленты — время ленты
    await run(`(() => { const hs = [...document.querySelectorAll(".wx-bar .wx-h")]; hs[hs.findIndex((x) => x.classList.contains("wx-at")) + 8].click(); return true; })()`);
    await sleep(300);
    const picked = await run(`document.querySelector(".wx-bar").dataset.when`);
    // кнопка «Ветер» в шапке — включает и выключает слой на время ленты, лента остаётся
    await run(`document.querySelector('.wx-bar-layer[data-id="weather/wind"]').click(); true`);
    for (let i = 0; i < 20 && !(await run(`!!atlas.map.getLayer("wind")`)); i++) await sleep(300);
    const windBtn = await run(`({ layer: !!atlas.map.getLayer("wind"), on: document.querySelector('.wx-bar-layer[data-id="weather/wind"]').classList.contains("on"),
      name: document.querySelector(".wx-bar-name").textContent, at: atlas.modules().find((m) => m.id === "weather/wind").stats().at })`);
    await run(`document.querySelector('.wx-bar-layer[data-id="weather/wind"]').click(); true`);
    await sleep(600);
    const windOff = await run(`({ layer: !!atlas.map.getLayer("wind"), bar: !document.querySelector(".wx-bar").hidden })`);
    check("погода места: столбец ленты — время ленты; «Ветер» в шапке ленты включает слой на это время и выключает, лента остаётся",
      !/^Сейчас/.test(picked) && windBtn.layer && windBtn.on && windBtn.name === wx.name && windBtn.at > Date.now() / 1000 + 12 * 3600
      && !windOff.layer && windOff.bar, JSON.stringify({ picked, windBtn, windOff }));
    // лента открыта — найденное место (поиск): лента переезжает на него, подписана им
    const found = await run(`(async () => { const { showPlace } = await import(new URL("core/place-info.js", location.href)), wait = (ms) => new Promise((r) => setTimeout(r, ms));
      showPlace({ lngLat: [24.79, 59.44], title: "Кадриорг", address: "Таллин" });
      for (let i = 0; i < 40 && document.querySelector(".wx-bar-name").textContent !== "Кадриорг"; i++) await wait(200);
      return { name: document.querySelector(".wx-bar-name").textContent, bar: !document.querySelector(".wx-bar").hidden }; })()`);
    check("погода места: лента открыта — после поиска переезжает на найденное место, слева его название", found.bar && found.name === "Кадриорг", JSON.stringify(found));
    await run(`document.querySelector(".maplibregl-popup")?.remove(); atlas.map.jumpTo({ center: [24.75, 59.437], zoom: 11 }); true`);
    await idle();
    await clickAt(...(CAR ? [640, 100] : [40, 400]));
    for (let i = 0; i < 20 && !(await run(`!!document.querySelector(".maplibregl-popup .wx-chip:not([hidden])")`)); i++) await sleep(500);
    await sleep(300);
    // второй щелчок по значку — ленты нет, время — снова сейчас; крестик ленты — тоже, значок гаснет
    await run(`document.querySelector(".maplibregl-popup .wx-chip").click(); true`);
    await sleep(300);
    const again = await run(`({ coords: !!document.querySelector(".maplibregl-popup .popup-coords"), on: document.querySelector(".maplibregl-popup .wx-chip").classList.contains("on"),
      actions: !!document.querySelector(".maplibregl-popup .go-actions")?.offsetParent, navon: !!document.querySelector(".maplibregl-popup .go-navon")?.offsetParent,
      bar: !document.querySelector(".wx-bar").hidden, when: document.querySelector(".wx-bar").dataset.when })`);
    await run(`document.querySelector(".maplibregl-popup .wx-chip").click(); true`);
    await sleep(300);
    const reopen = await run(`document.querySelector(".maplibregl-popup .wx-chip").classList.contains("on") && !document.querySelector(".wx-bar").hidden`);
    // лента открыта — щелчок по другому месту: лента переезжает на него, значок затенён, щелчок убирает ленту
    await clickAt(...(CAR ? [760, 110] : [60, 430])); // первый щелчок по карте закрывает окно, второй — окно другого места
    await sleep(300);
    await clickAt(...(CAR ? [760, 110] : [60, 430]));
    for (let i = 0; i < 20 && !(await run(`!!document.querySelector(".maplibregl-popup .wx-chip:not([hidden])")`)); i++) await sleep(500);
    await sleep(300);
    const otherAt = await run(`({ on: document.querySelector(".maplibregl-popup .wx-chip").classList.contains("on"), name: document.querySelector(".wx-bar-name").textContent,
      title: [".popup-title", ".popup-sub", ".popup-coords"].map((q) => document.querySelector(".maplibregl-popup " + q)?.textContent).find(Boolean) })`);
    const other = otherAt.on && otherAt.name === otherAt.title;
    await run(`document.querySelector(".maplibregl-popup .wx-chip").click(); true`);
    await sleep(300);
    const otherOff = await run(`!document.querySelector(".maplibregl-popup .wx-chip").classList.contains("on") && document.querySelector(".wx-bar").hidden`);
    await run(`document.querySelector(".maplibregl-popup .wx-chip").click(); true`);
    await sleep(300);
    await run(`document.querySelector(".wx-bar-x").click(); true`);
    await sleep(300);
    const shutX = await run(`({ on: document.querySelector(".maplibregl-popup .wx-chip").classList.contains("on"), bar: !document.querySelector(".wx-bar").hidden })`);
    check("погода места: второй щелчок по значку (и в окне другого места) и крестик ленты убирают её, значок гаснет; без навигации в окне только «Навигация»",
      again.coords && !again.on && !again.bar && again.when === "Сейчас" && !again.actions && again.navon && reopen && other && otherOff && !shutX.on && !shutX.bar, JSON.stringify({ again, reopen, otherAt, otherOff, shutX }));
    await run(`document.querySelector(".maplibregl-popup")?.remove(); true`);
  }

  // GPS приложения Android (AtlasGps в MainActivity, Грегори 2026-11-19: «магнитола не определяет локацию»): окно
  // браузера замера не даёт — через 10 с подсказка, сколько видно спутников; замер приложения ставит метку; выключили — GPS приложения выключен
  if (want("core/native-gps")) {
    await send("Emulation.setGeolocationOverride", {}); // браузер места не знает
    await run(`(() => { const calls = []; window.AtlasGps = { calls, start: () => calls.push("start"), stop: () => calls.push("stop"),
      info: () => JSON.stringify({ allowed: true, hasGps: true, gps: true, net: false, sats: 7, used: 2, running: true }) }; return true; })()`);
    await run(`window.confirm = () => true; document.querySelector(".geo-btn").click(); true`);
    await sleep(11500);
    const g1 = await run(`({ text: document.querySelector("#status").textContent, calls: AtlasGps.calls.slice(), dot: !!document.querySelector(".geo-dot") })`);
    check("GPS приложения: включён с навигацией, через 10 с без замера — сколько видно спутников", g1.calls[0] === "start" && /видно 7, для замера годится 2/.test(g1.text) && !g1.dot, JSON.stringify(g1));
    await run(`atlasNativeFix({ lat: 59.437, lon: 24.745, acc: 5, alt: null, heading: null, speed: null, t: Date.now(), precise: true }); true`);
    await sleep(1200);
    const g2 = await run(`({ text: document.querySelector("#status").textContent, dot: !!document.querySelector(".geo-dot"), pos: atlas.geo.state().position })`);
    check("GPS приложения: замер — метка на месте, подсказка убрана", g2.dot && !g2.text && Math.abs(g2.pos[0] - 24.745) < 1e-6, JSON.stringify(g2));
    await run(`window.confirm = () => true; document.querySelector(".geo-btn").click(); true`);
    await sleep(300);
    if (await run(`atlas.geo.state().on`)) await run(`window.confirm = () => true; document.querySelector(".geo-btn").click(); true`);
    const g3 = await run(`({ calls: AtlasGps.calls.slice(), fix: window.atlasNativeFix })`);
    check("GPS приложения: навигацию выключили — GPS приложения выключен", g3.calls.includes("stop") && !g3.fix, JSON.stringify(g3));
    await run(`delete window.AtlasGps; true`);
    await send("Emulation.setGeolocationOverride", { latitude: 59.437, longitude: 24.745, accuracy: 5 });
  }

  // фото на треке: пояс камеры подбирается по снимкам с местом (камера на часах другого пояса — +5 ч от UTC);
  // снимок без места встаёт на трек тем же сдвигом; пояс из EXIF — точно; снимок вне времени трека — не на треке
  if (want("content/tracks")) {
    const z = await run(`(async () => { const { placePhotos } = await import("./content/tracks.js");
      const T0 = Date.UTC(2024, 4, 5, 9, 0, 0), seg = Array.from({ length: 21 }, (_, i) => [24.83 + i * 0.001, 59.47, 5, T0 + i * 60000]);
      const W = (min) => T0 + min * 60000 + 5 * 3600000; // часы камеры: UTC+5
      const out = placePhotos({ segs: [seg] }, [
        { id: "gps", wall: W(4), at: null, lat: 59.47, lon: 24.834 },
        { id: "gps2", wall: W(16), at: null, lat: 59.47, lon: 24.846 },
        { id: "nogps", wall: W(10), at: null },
        { id: "tz", wall: 0, at: T0 + 12 * 60000 },
        { id: "late", wall: W(90), at: null } ]);
      return out.map((x) => [x.id, Math.round((x.pt[0] - 24.83) * 1000)]); })()`);
    check("треки: фото на треке — пояс камеры подобран по снимкам с местом, без места — тем же сдвигом, вне трека — нет",
      JSON.stringify(z) === JSON.stringify([["gps", 4], ["nogps", 10], ["tz", 12], ["gps2", 16]]), JSON.stringify(z));
  }

  // HEIC с iPhone (core/heic.js): Chrome сам не показывает — декодер libheif по первому снимку; картинка, копия
  // для <img>, дата и место из EXIF; в своей папке — альбом с миниатюрой (tools/test-photo.heic — выдуманный 96×64)
  if (want("core/heic")) {
    const h = await run(`(async () => { const m = await import("./core/heic.js"); const blob = await (await fetch("tools/test-photo.heic")).blob();
      const bmp = await m.heicBitmap(blob); const c = new OffscreenCanvas(bmp.width, bmp.height).getContext("2d"); c.drawImage(bmp, 0, 0);
      const top = [...c.getImageData(10, 10, 1, 1).data], low = [...c.getImageData(10, 55, 1, 1).data];
      const jpg = await m.heicViewable(blob), img = new Image(); img.src = URL.createObjectURL(jpg); await img.decode();
      const e = await (await import("https://unpkg.com/exifr@7.1.3/dist/full.esm.mjs")).default.parse(blob, { gps: true, exif: true });
      return { w: bmp.width, h: bmp.height, top, low, type: jpg.type, iw: img.naturalWidth, lat: e?.latitude, lon: e?.longitude, date: e?.DateTimeOriginal?.toISOString?.() }; })()`);
    check("HEIC: снимок раскрыт — размер и цвета на месте, для просмотра — JPEG", h.w === 96 && h.h === 64 && h.top[2] > 150 && h.low[1] > 120 && h.low[2] < 120
      && h.iw === 96 && (h.type === "image/jpeg" || h.type === "image/heic" || h.type === ""), JSON.stringify(h));
    check("HEIC: дата и место из EXIF", Math.abs(h.lat - 59.437) < 0.001 && Math.abs(h.lon - 24.745) < 0.001 && /^2024-05-01/.test(h.date || ""), JSON.stringify(h));
    if (!PHONE && !CAR) {
      const al = `atlas.modules().find((m) => m.id === "content/albums")`;
      await run(`(async () => { const data = await (await fetch("tools/test-photo.heic")).blob();
        const file = { kind: "file", name: "IMG_0001.HEIC", getFile: async () => new File([data], "IMG_0001.HEIC", { lastModified: 1 }) };
        const dir = (name, items) => ({ kind: "directory", name, items, async *entries() { for (const i of items) yield [i.name, i]; }, async *values() { for (const i of items) yield i; },
          getDirectoryHandle: async () => { throw new DOMException("нет", "NotFoundError"); }, isSameEntry: async (o) => o?.name === name,
          queryPermission: async () => "granted", requestPermission: async () => "granted" });
        window.showDirectoryPicker = async () => dir("iPhone", [dir("20240501 Снимки iPhone", [file])]); return true; })()`);
      await run(`${al}.pickFolder(); true`);
      for (let i = 0; i < 30 && !(await run(`${al}.stats().photos >= 1 && !${al}.stats().busy`)); i++) await sleep(500);
      await run(openLayers("content/albums"));
      await sleep(800);
      await run(`${al}.openFirst("Снимки iPhone")`);
      for (let i = 0; i < 40 && !(await run(`!!document.querySelector(".al-cell img")?.naturalWidth`)); i++) await sleep(500);
      const a = await run(`(() => { const s = ${al}.stats(), img = document.querySelector(".al-cell img"); return { open: s.open, cells: document.querySelectorAll(".al-cell").length, img: img?.naturalWidth || 0,
        country: document.querySelector('[data-panel="albums"] .panel-title')?.textContent, est: s.countries.some((c) => /Эстония/.test(c)) }; })()`);
      check("HEIC: в своей папке — альбом, место по EXIF (Эстония), миниатюра", a.open === "Снимки iPhone" && a.cells === 1 && a.img > 0 && a.est, JSON.stringify(a));
      await shot("98-heic-album");
      await run(`${al}.forgetFolder("iPhone"); true`);
      await run(exitMode);
      await sleep(300);
      await run(closeLayers);
    }
  }

  // размер кнопок и текста (core/ui-scale.js, Грегори 2026-11-17): на магнитоле сам крупный (страница 1024×576
  // растянута на экран, карта рисуется подробнее — не размыта); на телефоне выбирается в настройках и
  // возвращается; на компьютере кнопки неактивны с подсказкой про Ctrl и +
  if (want("core/ui-scale")) {
    const st = `({ s: atlasUi.scale, w: innerWidth, h: innerHeight, pr: atlas.map.getPixelRatio(), dpr: devicePixelRatio })`;
    const u0 = await run(st);
    check(`размер: ${CAR ? "на магнитоле сам крупный, карта не размыта" : "обычный"}`, CAR ? u0.s === 1.25 && u0.w === 1024 && u0.h === 576 && u0.pr === 1.25 * u0.dpr : u0.s === 1 && u0.pr === u0.dpr, JSON.stringify(u0));
    const ui = await run(`(async () => { (await import("./core/events.js")).emit("settings-open"); await new Promise((r) => setTimeout(r, 800));
      const b = [...document.querySelectorAll(".size-btn:not(.night-btn)")]; return { n: b.length, off: b.map((x) => x.disabled), on: b.map((x) => x.classList.contains("on")), why: document.querySelector(".size-why")?.textContent }; })()`);
    if (!PHONE && !CAR) check("размер: на компьютере кнопки неактивны, сказано про Ctrl и +", ui.n === 4 && ui.off.every(Boolean) && ui.why.includes("Ctrl"), JSON.stringify(ui));
    else check("размер: в настройках четыре кнопки, выбрано «Авто»", ui.n === 4 && !ui.off.some(Boolean) && ui.on[0] && !ui.why, JSON.stringify(ui));
    if (PHONE) {
      const big = await run(`(async () => { document.querySelectorAll(".size-btn:not(.night-btn)")[2].click(); await new Promise((r) => setTimeout(r, 800)); return ${st}; })()`);
      const back = await run(`(async () => { document.querySelectorAll(".size-btn:not(.night-btn)")[0].click(); await new Promise((r) => setTimeout(r, 800)); return ${st}; })()`);
      check("размер: «Крупный» на телефоне — страница уже в 1,25 раза, «Авто» — как было", big.s === 1.25 && big.w === 312 && big.pr === 1.25 * big.dpr && back.s === 1 && back.w === u0.w, JSON.stringify({ big, back }));
    }
    await run(settingsToggle);
  }

  // программа целиком на устройстве (core/offline.js keepApp, sw.js): без «Скачать район» — все файлы, и
  // неоткрывавшиеся, и библиотеки; раз на выпуск — повтор ничего не качает
  if (want("core/sw")) {
    const k = await run(`(async () => { await navigator.serviceWorker.ready; const o = await import("./core/offline.js"), st = await import("./core/settings.js"), v = await import("./core/version.js");
      st.set("app.kept", null); await caches.delete("atlas-app"); const first = await o.keepApp(), again = await o.keepApp();
      const keys = (await (await caches.open("atlas-app")).keys()).map((q) => q.url);
      const has = (p) => keys.some((u) => u.endsWith(p));
      return { first, again, kept: st.get("app.kept") === v.VERSION, n: keys.length, index: has("/index.html"), files: ["core/route.js", "layers/compass.js", "core/style.css", "manifest.json"].every(has),
        lib: keys.some((u) => u.includes("unpkg.com/maplibre-gl@")) }; })()`);
    check("без сети: программа целиком на устройстве — файлы, библиотеки, раз на выпуск", k.first && !k.again && k.kept && k.index && k.files && k.lib && k.n > 30, JSON.stringify(k));
  }

  // «Скачать район» (core/offline.js, sw.js): маленький район — кнопка в настройках, пакет в списке, плитки
  // в «atlas-trip» (ключ OpenFreeMap без номера выпуска — плитка с чужим выпуском отдаётся с устройства),
  // шрифты, значки, файлы программы и библиотеки; большой район — кнопка неактивна с подсказкой; удалить
  if (want("core/offline")) {
    // скачивается только «Яркая» и «Контрастная»: на «Тёмной» (CARTO) кнопка неактивна, сказано почему
    const carto = await run(`(async () => { const b = await import("./core/basemaps.js"); b.setBasemap(b.BASEMAPS.find((x) => x.id === "dark")); await new Promise((r) => setTimeout(r, 1500));
      (await import("./core/events.js")).emit("settings-open"); await new Promise((r) => setTimeout(r, 800));
      const r = { off: document.querySelector(".trip-dl").disabled, why: document.querySelector(".trip-why").textContent };
      b.setBasemap(b.BASEMAPS.find((x) => x.id === "liberty")); await new Promise((r) => setTimeout(r, 1500)); return r; })()`);
    check("без сети: «Тёмную» скачать нельзя — кнопка неактивна, сказано, какую выбрать", carto.off && carto.why.includes("«Яркую»"), JSON.stringify(carto));
    await idle();
    await run(`atlas.map.jumpTo({ center: [24.745, 59.437], zoom: 15, pitch: 0, bearing: 0 }); navigator.serviceWorker.ready.then(() => true)`);
    await idle();
    await run(`document.querySelector('[data-panel="settings"]').hidden ? (async () => { (await import("./core/events.js")).emit("settings-open"); await new Promise((r) => setTimeout(r, 800)); return true; })() : true`);
    const before = await run(`import("./core/offline.js").then((o) => o.trips().length)`);
    const ui = await run(`(() => { const b = document.querySelector(".trip-dl"); return { has: !!b, on: !!b && !b.disabled, title: b?.closest(".panel-body")?.querySelector(".trip-box")?.previousElementSibling?.textContent }; })()`);
    check("без сети: «Скачать район на карте» в настройках, активна", ui.has && ui.on && ui.title === "Карта без сети", JSON.stringify(ui));
    // выбран свой голос — пакет берёт и его; такого голоса нет — пакет всё равно готов, без голоса
    await run(`(() => { const f = window.fetch; window.testVoiceAsked = false;
      window.fetch = (u, ...rest) => { if (String(u).includes("ru_RU-nobody-medium")) window.testVoiceAsked = true;
        // голос языка страны (с разговорниками) — не качать 77 МБ: «нет сети»
        if (String(u).includes("et_EE-")) { window.testCountryAsked = true; return Promise.reject(new Error("нет сети")); } return f(u, ...rest); };
      return import("./core/settings.js").then((s) => { s.set("voice.piper", "ru_RU-nobody-medium"); return true; }); })()`);
    await run(`document.querySelector(".trip-dl").click(); true`);
    let prog = "";
    for (let i = 0; i < 300 && (await run(`import("./core/offline.js").then((o) => o.trips().length)`)) === before; i++) { if (!prog) prog = await run(`document.querySelector(".trip-prog")?.textContent || ""`); await sleep(1000); }
    const r = await run(`(async () => { const o = await import("./core/offline.js"); const t = o.trips().at(-1);
      const keys = (await (await caches.open("atlas-trip")).keys()).map((q) => q.url), app = (await (await caches.open("atlas-app")).keys()).map((q) => q.url);
      const tile = keys.find((k) => k.includes("/planet/_/14/") && k.endsWith(".pbf"));
      const fake = tile && await fetch(tile.replace("/_/", "/00000000_zz_test/")).then((x) => x.ok && x.arrayBuffer()).then((b) => b && b.byteLength).catch(() => 0);
      await new Promise((r) => setTimeout(r, 600));
      return { title: t?.title, tiles: t?.tiles, bytes: t?.bytes, n: keys.length, tile: !!tile, fake, glyph: keys.some((k) => k.includes("/fonts/")), sprite: keys.some((k) => k.includes("/sprites/")),
        app: app.length, lib: app.some((u) => u.includes("maplibre-gl.mjs")), nav: app.some((u) => u.endsWith("/content/navigation.js")), index: app.some((u) => u.endsWith("/index.html")),
        ctl: !!navigator.serviceWorker.controller, row: [...document.querySelectorAll(".trip-list .set-item-title")].map((e) => e.textContent), dl: !document.querySelector(".trip-dl").disabled }; })()`);
    check("без сети: район скачан — плитки, шрифты, значки, в списке с названием", r.tiles > 10 && r.bytes > 0 && r.tile && r.glyph && r.sprite && r.row.includes(r.title) && r.dl, JSON.stringify({ ...r, prog }));
    // место на устройстве: всего, полоса и строки; скачанная поездка — в «Картах для поездок»
    const place = await run(`(async () => { (await import("./core/events.js")).emit("settings-open"); await new Promise((r) => setTimeout(r, 1200));
      const rows = [...document.querySelectorAll(".place-row")].map((r) => [r.querySelector(".set-item-title").textContent, r.querySelector(".place-size").textContent]);
      return { sum: document.querySelector(".place-sum")?.textContent, segs: document.querySelectorAll(".place-seg").length, rows }; })()`);
    check("место на устройстве: занято всего, полоса по видам, скачанная карта — в «Картах для поездок»", /^Занято \d/.test(place.sum || "") && place.segs >= 1 && place.rows.length === 5
      && place.rows[0][0] === "Карты для поездок" && /[КМГ]Б$/.test(place.rows[0][1]), JSON.stringify(place));
    check("без сети: файлы программы и библиотеки на устройстве", r.app > 30 && r.lib && r.nav && r.index, `${r.app} файлов`);
    check("без сети: скачанная плитка отдаётся с устройства и при новом выпуске карты", r.ctl && r.fake > 0, `${r.fake} байт`);
    const tv = await run(`(async () => { const t = (await import("./core/offline.js")).trips().at(-1); (await import("./core/settings.js")).set("voice.piper", null);
      return { voice: t?.voice, tried: window.testVoiceAsked, country: window.testCountryAsked, parts: t?.parts }; })()`);
    check("пакет «поездка»: выбранный свой голос качается вместе с районом; не скачался — пакет готов без голоса; с разговорниками — и голос языка страны", tv.voice === "" && tv.tried && !!tv.country === !!tv.parts?.includes("разговорники"), JSON.stringify(tv));
    await shot("97-offline-settings");
    // экскурсии и разговорники: копии текстов и мест остановок у поездки переживают «Очистить историю просмотра»
    const tx = await run(`(async () => { const o = await import("./core/offline.js"), st = await import("./core/storage.js"); const t = o.trips().at(-1);
      const list = (await st.cacheGet("trip/" + t.id)) || [], idb = list.filter((k) => k.startsWith("idb:")).map((k) => k.slice(4));
      const text = idb.find((k) => k.startsWith("repo/text/")), geo = idb.filter((k) => k.startsWith("geo/")).length;
      await st.clearViewCache();
      const after = text && await st.cacheGet(text);
      return { texts: t.texts, tours: t.tours, country: t.country, kept: idb.length, geo, survives: typeof after === "string" && after.length > 0, sub: [...document.querySelectorAll(".trip-list .set-item-sub")].map((e) => e.textContent).at(-1) }; })()`);
    check("без сети: экскурсии и разговорники — тексты у поездки, переживают очистку истории", tx.texts > 50 && tx.kept > 50 && tx.survives && tx.country === "Эстония", JSON.stringify(tx));
    check("без сети: экскурсии страны — места остановок найдены заранее", tx.tours === 0 || tx.geo > 0, JSON.stringify(tx));
    const ph = await run(`(async () => { const m = await import("./core/modules.js"), t = (await import("./core/offline.js")).trips().at(-1);
      return { photoOn: m.modules().some((x) => x.group === "photo" && x.active), slides: t.slides, parts: t.parts }; })()`);
    check("скачать район: «Фото» выключено — снимков слайд-шоу нет", ph.photoOn || (ph.slides === 0 && !ph.parts.includes("снимки экскурсий")), JSON.stringify(ph));
    // снимки слайд-шоу экскурсий (ROADMAP): у остановок в районе — список Commons копией у поездки, картинки — в кэш поездки,
    // sw.js отдаёт их с устройства. Район побольше (весь Таллин), места остановок уже найдены при скачивании
    const sl = await run(`(async () => { const ev = await import("./core/events.js"), job = { box: [24.55, 59.33, 24.95, 59.52], country: "Эстония", photos: true, tasks: [], stopped: false };
      ev.emit("trip-prepare", job); const res = (await Promise.all(job.tasks)).find((x) => x && "urls" in x) || {};
      const url = res.urls?.[0], cache = await caches.open("atlas-trip");
      if (url) await cache.put(url, new Response(new Blob(["проба"]), { headers: { "content-type": "image/jpeg" } }));
      const served = url ? await fetch(url).then((x) => x.text()).catch(() => "") : "";
      const diag = { ctl: !!navigator.serviceWorker.controller, inCache: !!(url && await cache.match(url)), swNew: (await fetch("sw.js").then((x) => x.text())).includes("upload\.wikimedia"), u: url?.slice(0, 90) };
      if (url) await cache.delete(url);
      return { slides: res.slides, keys: (res.keys || []).filter((k) => k.startsWith("slides/")).length, url: !!url, served: served.slice(0, 10), diag }; })()`);
    check("без сети: снимки слайд-шоу экскурсий у остановок района — список у поездки, картинки с устройства",
      sl.slides > 0 && sl.keys > 0 && sl.url && sl.served === "проба", JSON.stringify(sl));
    // состав по включённому (флажки экскурсий и разговорников) и замена: тот же район ещё раз — после вопроса
    // старый пакет удаляется, остаётся один новый, без экскурсий и разговорников
    const rp = await run(`(async () => { const o = await import("./core/offline.js"), st = await import("./core/settings.js");
      const old = o.trips().at(-1), n = o.trips().length; let asked = "";
      window.confirm = (q) => { asked = q; return true; };
      for (const c of document.querySelectorAll(".trip-wants input")) { c.checked = false; c.dispatchEvent(new Event("change")); }
      document.querySelector(".trip-dl").click();
      for (let i = 0; i < 300 && (o.trips().at(-1)?.id === old.id || o.downloading()); i++) await new Promise((r) => setTimeout(r, 1000));
      const t = o.trips().at(-1); st.set("trip.tours", null); st.set("trip.phrases", null);
      return { n, now: o.trips().length, oldGone: !o.trips().some((x) => x.id === old.id), asked: asked.includes(old.title), tours: t.tours, texts: t.texts, parts: t.parts,
        sub: [...document.querySelectorAll(".trip-list .set-item-sub")].map((e) => e.textContent).at(-1) }; })()`);
    check("скачать район: состав — по включённому, тот же район заменяет старый пакет после вопроса",
      rp.now === rp.n && rp.oldGone && rp.asked && rp.tours === 0 && rp.texts === 0 && rp.parts?.[0]?.startsWith("карта") && !rp.parts.includes("экскурсии") && rp.sub?.includes("карта «"), JSON.stringify(rp));
    await run(`atlas.map.jumpTo({ center: [10, 50], zoom: 5 }); new Promise((r) => setTimeout(() => r(true), 800))`);
    const big = await run(`({ off: document.querySelector(".trip-dl").disabled, why: document.querySelector(".trip-why").textContent, dim: +getComputedStyle(document.querySelector(".trip-dl")).opacity })`);
    check("без сети: большой район — кнопка неактивна и блёклая, сказано почему", big.off && big.dim < 0.6 && /приблизьте/i.test(big.why), JSON.stringify(big));
    await run(`(async () => { [...document.querySelectorAll(".trip-list .text-btn")].filter((b) => b.textContent === "Удалить").at(-1).click(); for (let i = 0; i < 30 && document.querySelector(".trip-list")?.children.length > ${before}; i++) await new Promise((r) => setTimeout(r, 200)); return true; })()`);
    const gone = await run(`(async () => { const st = await import("./core/storage.js"); return { list: (await import("./core/offline.js")).trips().length, keys: (await (await caches.open("atlas-trip")).keys()).length,
      copies: await new Promise((r) => { const q = indexedDB.open("atlas"); q.onsuccess = () => { const k = q.result.transaction("cache").objectStore("cache").getAllKeys(); k.onsuccess = () => r(k.result.filter((x) => String(x).startsWith("trip/repo/")).length); }; }) }; })()`);
    check("без сети: «Удалить» убирает район, его плитки и копии текстов", gone.list === before && (before > 0 || gone.keys === 0 && gone.copies === 0), JSON.stringify(gone));
    // вдоль маршрута: без маршрута кнопка неактивна (сказано почему); маршрут Таллин — Кейла (прямые, ~25 км) —
    // полоса плиток вдоль него, а не прямоугольник; название — по концам маршрута
    const noRoute = await run(`(async () => { atlas.route.setTarget(null); await new Promise((r) => setTimeout(r, 300)); return { off: document.querySelector(".trip-dl-route").disabled, why: document.querySelector(".trip-why").textContent }; })()`);
    check("без сети: «Скачать вдоль маршрута» без маршрута неактивна, сказано почему", noRoute.off && noRoute.why.includes("составьте маршрут"), JSON.stringify(noRoute));
    const rt = await run(`(async () => { const o = await import("./core/offline.js");
      atlas.route.setStart({ lngLat: [24.745, 59.437], title: "Таллин" }); atlas.route.setFinish({ lngLat: [24.42, 59.31], title: "Кейла" });
      await new Promise((r) => setTimeout(r, 400)); const before = o.trips().length, b = document.querySelector(".trip-dl-route"); const on = !b.disabled; b.click();
      for (let i = 0; i < 300 && o.trips().length === before; i++) await new Promise((r) => setTimeout(r, 1000));
      const t = o.trips().at(-1), list = (await (await import("./core/storage.js")).cacheGet("trip/" + t.id)) || [];
      const z14 = list.filter((k) => k.includes("/planet/_/14/")).length;
      const [w, s, e, n] = t.box, k = 2 ** 14, tx = (x) => Math.floor((x + 180) / 360 * k), ty = (y) => { const r = y * Math.PI / 180; return Math.floor((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * k); };
      const pad = Math.ceil(3 / (40075 * Math.cos(n * Math.PI / 180) / k)), rect = (tx(e) - tx(w) + 1 + 2 * pad) * (ty(s) - ty(n) + 1 + 2 * pad); // прямоугольник с той же каймой
      return { on, title: t.title, route: t.route, z14, rect, bytes: t.bytes }; })()`);
    check("без сети: «Скачать вдоль маршрута» — полоса вдоль пути, название по концам", rt.on && rt.route && rt.title === "Маршрут: Таллин — Кейла" && rt.z14 > 20 && rt.z14 < rt.rect * 0.8, JSON.stringify(rt));
    await run(`(async () => { const o = await import("./core/offline.js"); await o.removeTrip(o.trips().at(-1).id); atlas.route.setTarget(null); return true; })()`);
    await run(`document.querySelector('[data-panel="settings"] .panel-btn[title=Закрыть]').click(); true`);
  }

  // «Спорт» в «Местах»: свой кружок, в меню виды и «Сёрфинг и кайт»; теннис у Таллина — булавки (QLever), щелчок — окно
  if (want("places/sport") && mods.some((m) => m.id === "places/sport")) {
    await run(`atlas.map.jumpTo({ center: [24.70, 59.43], zoom: 13 }); true`);
    await run(openLayers("places/sport"));
    await sleep(500);
    const menu = await run(`[...document.querySelectorAll(".layers-sub:not([hidden]) .layers-item")].map((c) => c.firstChild.textContent)`);
    await run(`${itemFor("Теннис")}.click(); true`);
    let sp = null;
    // QLever бывает дольше 40 с, тогда загрузчик повторяет запрос через минуту — ждём и повтора
    for (let i = 0; i < 110; i++) {
      await sleep(1000);
      sp = await run(`({ ...atlas.modules().find((m) => m.id === "places/sport").stats(), drawn: atlas.map.getLayer("sport") ? atlas.map.queryRenderedFeatures({ layers: ["sport"] }).length : 0 })`);
      if (sp.drawn > 0) break;
    }
    check("спорт: в меню первыми «Падел» и «Теннис», дальше виды и «Сёрфинг и кайт», теннис — булавки в районе",
      menu[0] === "Падел" && menu[1] === "Теннис" && ["Горнолыжные курорты", "Прокат", "Спортивные магазины", "Теннис", "Падел", "Сёрфинг и кайт", "Кайт в Эстонии"].every((t) => menu.includes(t))
      && sp.kinds.join() === "tennis" && sp.drawn > 0, JSON.stringify({ menu, sp }));
    await run(closeLayers);
    // булавка — в середину экрана (на телефоне края закрыты строкой поиска и кнопками); булавок нет — щёлкать некуда
    if (sp.drawn > 0) {
      await run(`(() => { const f = atlas.map.queryRenderedFeatures({ layers: ["sport"] })[0]; atlas.map.jumpTo({ center: f.geometry.coordinates }); return true; })()`);
      await sleep(800);
      const pt = await run(`(() => { const f = atlas.map.queryRenderedFeatures({ layers: ["sport"] }).sort((a, b) => { const d = (x) => { const p = atlas.map.project(x.geometry.coordinates); return Math.hypot(p.x - innerWidth / 2, p.y - innerHeight / 2); }; return d(a) - d(b); })[0];
        const p = atlas.map.project(f.geometry.coordinates); return [p.x, p.y - 15]; })()`);
      for (const type of ["mousePressed", "mouseReleased"]) await send("Input.dispatchMouseEvent", { type, x: pt[0], y: pt[1], button: "left", clickCount: 1 });
      let title = null;
      for (let i = 0; i < 20 && !title; i++) { await sleep(500); title = await run(`document.querySelector(".maplibregl-popup .popup-title")?.textContent || null`); }
      check("спорт: щелчок по булавке — окно места", !!title, title || JSON.stringify({ pt, el: await run(`document.elementFromPoint(${pt[0]}, ${pt[1]})?.className`), at: await run(`atlas.map.queryRenderedFeatures([${pt[0]}, ${pt[1]}], { layers: ["sport"] }).length`), pop: await run(`[...document.querySelectorAll(".maplibregl-popup")].map((p) => p.textContent.slice(0, 60))`) }));
      await shot("80c-places-sport");
    }
    // «Сёрфинг и кайт» из меню включает модуль сёрфинга, выключение «Спорта» — и его
    await run(openLayers("places/sport"));
    await sleep(300);
    await run(`${itemFor("Сёрфинг и кайт")}.click(); true`);
    await sleep(1500);
    const surfOn = await run(`atlas.modules().find((m) => m.id === "layers/surf").active`);
    await run(`atlas.toggle("places/sport", false).then(() => true)`);
    await sleep(500);
    const surfOff = await run(`!atlas.modules().find((m) => m.id === "layers/surf").active && atlas.map.getLayoutProperty("sport", "visibility") === "none"`);
    check("спорт: «Сёрфинг и кайт» — из меню «Спорта», выключается вместе с ним", surfOn && surfOff, JSON.stringify({ surfOn, surfOff }));
    await run(`document.querySelector(".maplibregl-popup-close-button")?.click(); true`);
    await run(closeLayers);
  }
}
