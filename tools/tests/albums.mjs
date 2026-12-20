// Проверки «Моих альбомов» и правки снимка в галерее — часть tools/test.mjs (общие помощники приходят оттуда)
export default async function ({ OUT, PHONE, acts, back, c2, c3, check, closeLayers, exitMode, flat, found, fs, here, http, idle, itemFor, items, left, lit, mods, moved, nav, none, openLayers, path, port, run, saved, send, settingsToggle, shot, shut, sleep, top, view, walk, want }) {
  // мои альбомы: кнопка в барабане, в столбике — страны; альбом папки «Альбомы» (Какумяэ) — в Эстонии,
  // в панели — снимки сеткой, на карте — точки и миниатюры, в ленте — его снимки; режим «Найти альбом»
  if (want("content/albums") && mods.some((m) => m.id === "content/albums")) {
    const as = `atlas.modules().find((m) => m.id === "content/albums").stats()`;
    await run(openLayers("content/albums"));
    for (let i = 0; i < 60 && !(await run(`[...document.querySelectorAll(".layers-sub:not([hidden]) .layers-item, .panel:not([hidden]) .home-row")].some((b) => /^Эстония/.test(b.firstChild.textContent))`)); i++) await sleep(500);
    const cs = await run(`[...document.querySelectorAll(".layers-sub:not([hidden]) .layers-item, .panel:not([hidden]) .home-row")].map((b) => b.firstChild.textContent)`);
    // телефон узнаётся так же, как в программе (эмуляция здесь меняет только размер экрана)
    const phone = await run(`import("./core/modules.js").then((m) => m.isMobile())`);
    const alAdd = await run(`(() => { const b = document.querySelector('[data-panel="albums"] .panel-btn[title="Добавить папку…"]'); return !!b && !b.hidden; })()`);
    check("альбомы: в столбике — страны, выбор папки — значком в шапке (на компьютере), не строкой", cs.some((c) => /^Эстония/.test(c))
      && !cs.some((c) => /Добавить папку/.test(c)) && alAdd === !phone, JSON.stringify({ cs, alAdd }));
    await run(`${itemFor("Эстония (1)")}.click(); true`);
    await sleep(600);
    const lst = await run(`({ panel: !document.querySelector('[data-panel="albums"]').hidden, rows: [...document.querySelectorAll(".al-row .tr-row-title")].map((r) => r.textContent),
      mode: document.querySelector(".search-box input").placeholder, icons: !!atlas.map.getLayer("albums-icons") })`);
    check("альбомы: список страны в панели, значки на карте, режим поиска", lst.panel && lst.rows.length >= 1 && lst.mode === "Найти альбом" && lst.icons, JSON.stringify(lst));
    await run(`document.querySelector(".al-row").click(); true`);
    for (let i = 0; i < 40 && !(await run(`${as}.located >= 5 && document.querySelectorAll(".al-cell img[src]").length >= 5`)); i++) await sleep(1000);
    await sleep(2500);
    await idle();
    for (let i = 0; i < 30 && !(await run(`atlas.map.queryRenderedFeatures({ layers: ["albums-dots", "albums-thumbs"] }).length > 0`)); i++) await sleep(1000);
    const al = await run(`({ ...${as}, cells: document.querySelectorAll(".al-cell").length, imgs: document.querySelectorAll(".al-cell img[src]").length,
      onMap: atlas.map.queryRenderedFeatures({ layers: ["albums-dots", "albums-thumbs"] }).length, zoom: atlas.map.getZoom() })`);
    check("альбомы: альбом открыт, на карте — только его снимки (без значков других альбомов)", al.open && al.cells >= 10 && al.imgs >= 5 && al.located >= 5 && al.onMap > 0
      && al.map?.albums === 0 && al.map.photos >= 5, JSON.stringify(al));
    await shot("99-albums");
    for (let i = 0; i < 20 && !(await run(`document.querySelectorAll(".photo-strip-item").length > 0`)); i++) await sleep(1000);
    check("альбомы: снимки — в ленте внизу", await run(`document.querySelectorAll(".photo-strip-item").length > 0`));
    const found = await run(`(async () => { const i = document.querySelector(".search-box input"); i.value = "kakum"; i.dispatchEvent(new Event("input"));
      await new Promise((r) => setTimeout(r, 200)); return [...document.querySelectorAll(".al-row .tr-row-title")].map((r) => r.textContent); })()`);
    check("альбомы: поиск из строки поиска", found.length === 1, JSON.stringify(found));
    await run(exitMode);
    await sleep(300);
    check("альбомы: крестик значка — закрыть, снимки с карты и ленты убраны", await run(`document.querySelector('[data-panel="albums"]').hidden && !atlas.map.getLayer("albums-dots") && !document.querySelectorAll(".photo-strip-item").length`));
    await run(closeLayers);

    // «Свои фото» в кружке «Фото»: снимки на карте и в ленте без панели альбомов; щелчок — окно снимка, панель закрыта;
    // выключили — снимки ушли
    const mp = await run(`(async () => { const m = atlas.map, v = { center: m.getCenter(), zoom: m.getZoom() };
      const wait = (ms) => new Promise((r) => setTimeout(r, ms));
      const ok = () => atlas.map.queryRenderedFeatures({ layers: ["albums-dots", "albums-thumbs"].filter((id) => m.getLayer(id)) });
      await atlas.toggle("layers/my-photos", true);
      const btn = atlas.modules().find((x) => x.id === "layers/my-photos");
      for (let i = 0; i < 40 && !${as}.first; i++) await wait(500);
      const pt = ${as}.first;
      if (pt) m.jumpTo({ center: pt, zoom: 16 });
      for (let i = 0; i < 40 && !(ok().length && document.querySelectorAll(".photo-strip-item").length); i++) await wait(500);
      const out = { group: btn.group, on: ok().length, strip: document.querySelectorAll(".photo-strip-item").length,
        panel: !document.querySelector('[data-panel="albums"]').hidden };
      const f = ok()[0];
      if (f) { const { x, y } = m.project(f.geometry.coordinates); m.fire("click", { point: { x, y }, lngLat: m.unproject([x, y]), originalEvent: {} }); }
      await wait(300);
      out.popup = !!document.querySelector(".maplibregl-popup .popup-photo");
      out.panelAfter = !document.querySelector('[data-panel="albums"]').hidden;
      document.querySelector(".maplibregl-popup-close-button")?.click();
      await atlas.toggle("layers/my-photos", false);
      await wait(300);
      out.off = !m.getLayer("albums-dots") && !document.querySelectorAll(".photo-strip-item").length;
      m.jumpTo(v); return out; })()`);
    check("«Свои фото»: в кружке «Фото», снимки на карте и в ленте без панели альбомов, щелчок — окно снимка; выключили — убраны",
      mp.group === "photo" && mp.on > 0 && mp.strip > 0 && !mp.panel && mp.popup && !mp.panelAfter && mp.off, JSON.stringify(mp));

    // своя папка с поездкой (выдуманная, в памяти): поездка с днями-подпапками — одной строкой в стране,
    // внутри — «Избранное» (из «_Alboms» в корне: метка photo-editor ведёт в поездку; «Temp» без поездки — нигде, своей строки нет) первым, «_Deleted» не читается, дни по порядку папок, снимки самой папки поездки — последними, «[Originals]» пропущены; назад — в поездку.
    // В «Риге» — живое фото (r.jpg + r.mov) и ролик v.mp4 (tools/test-clip.mp4: 1 с, 64×48, внутри дата 1.01.2024; место из ролика проверено на настоящих роликах iPhone — здесь оно увело бы «Ригу» в другую страну)
    if (!PHONE) {
      const gear = settingsToggle;
      const setBtn = (text) => `[...document.querySelectorAll(".panel:not([hidden]) .text-btn")].find((b) => b.textContent === ${JSON.stringify(text)})`;
      await run(`(async () => {
        const jpg = await new Promise((r) => { const c = Object.assign(document.createElement("canvas"), { width: 8, height: 8 }); c.toBlob(r, "image/jpeg"); });
        const clip = await (await fetch("tools/test-clip.mp4")).blob();
        const jpgBig = await new Promise((r) => { const c = Object.assign(document.createElement("canvas"), { width: 400, height: 300 }); const x = c.getContext("2d");
          x.fillStyle = "#6af"; x.fillRect(0, 0, 400, 300); x.fillStyle = "#353"; x.beginPath(); x.moveTo(0, 150); x.lineTo(400, 164); x.lineTo(400, 300); x.lineTo(0, 300); x.fill(); c.toBlob(r, "image/jpeg"); });
        const file = (name, data) => { const f = { kind: "file", name, data: data || (/\.(mov|mp4|m4a)$/.test(name) ? clip : name === "r.jpg" ? jpgBig : jpg), t: 1,
          getFile: async () => new File([f.data], name, { type: /\.mov$/.test(name) ? "video/quicktime" : /\.(mp4|m4a)$/.test(name) ? "video/mp4" : "image/jpeg", lastModified: f.t }),
          createWritable: async () => { const parts = []; return { write: async (d) => { parts.push(d); }, close: async () => { f.data = new Blob(parts); f.t = Date.now(); } }; } }; return f; };
        const folder = (name, items) => ({ kind: "directory", name, items, async *entries() { for (const i of items) yield [i.name, i]; },
          async *values() { for (const i of items) yield i; },
          getDirectoryHandle: async (n, o) => items.find((i) => i.kind === "directory" && i.name === n) || (o?.create ? (items.push(folder(n, [])), items.at(-1)) : Promise.reject(new DOMException("нет", "NotFoundError"))),
          getFileHandle: async (n, o) => items.find((i) => i.kind === "file" && i.name === n) || (o?.create ? (items.push(file(n, new Blob([]))), items.at(-1)) : Promise.reject(new DOMException("нет", "NotFoundError"))),
          removeEntry: async (n) => { const i = items.findIndex((x) => x.name === n); if (i < 0) throw new DOMException("нет", "NotFoundError"); items.splice(i, 1); },
          isSameEntry: async (o) => o?.name === name,
          queryPermission: async () => "granted", requestPermission: async () => "granted" });
        const trip = "20230625-0716 (Travel) Испания";
        window.showDirectoryPicker = async () => folder("Фото", [
          folder(trip, [file("0.jpg"), folder("20230626 Варшава", [file("3.jpg"), folder("[Originals]", [file("3.jpg")])]),
            folder("20230625 Таллин", [file("1.jpg"), file("2.jpg")])]),
          folder("20240101 Рига", [file("r.jpg"), file("r.mov"), file("v.mp4"),
            file("Рига.txt", new Blob([["# Прогулка по Риге", "", "Домский собор и старый город.", "", "r.jpg", "Вид на старый город"].join(String.fromCharCode(10))]))]), folder("Music", [file("a.m4a")]),
          folder("_Alboms", [folder("Испания любимое", [file(".photo-editor-album.json", new Blob([JSON.stringify({ tripName: trip })])), file("1.jpg")]), folder("Temp", [file("t.jpg")])]),
          folder("_Deleted", [folder("Старое", [file("x.jpg")])])]);
        window.testFs = { file, folder };
        // слежение за папкой — выдуманное: проверка сама сообщает, что в папке изменилось
        window.FileSystemObserver = class { constructor(cb) { this.cb = cb; this.roots = []; (window.testWatch ??= []).push(this); }
          observe(d) { this.roots.push(d); return Promise.resolve(); } disconnect() { this.off = true; } };
        return true; })()`);
      await run(gear);
      await sleep(600);
      await run(`atlas.modules().find((m) => m.id === "content/albums").pickFolder(); true`);
      for (let i = 0; i < 30 && !(await run(`${as}.groups === 1 && !${as}.busy`)); i++) await sleep(500);
      await run(gear);
      await run(openLayers("content/albums"));
      // первым уровнем — папки: своя и «Альбомы сайта»; в своей — только её страны, на карте — только её альбомы
      // (Грегори 2026-11-26: «добавленные папки должны определять первый уровень группировки, и работать отдельно»)
      const homeRows = `[...document.querySelectorAll(".layers-sub:not([hidden]) .layers-item, .panel:not([hidden]) .home-row")]`;
      for (let i = 0; i < 20 && !(await run(`${homeRows}.some((b) => /^Фото — альбомов/.test(b.firstChild.textContent))`)); i++) await sleep(500);
      const top = await run(`${homeRows}.map((b) => b.firstChild.textContent)`);
      await run(`${homeRows}.find((b) => /^Фото — /.test(b.firstChild.textContent)).click(); true`);
      for (let i = 0; i < 20 && !(await run(`!!${itemFor("Без страны (2)")}`)); i++) await sleep(500);
      const tc = await run(`({ ...${as}, title: document.querySelector('[data-panel="albums"] .panel-title').textContent, items: ${homeRows}.map((b) => b.firstChild.textContent) })`);
      check("альбомы: первым уровнем — папки (своя, «Альбомы сайта»); в своей папке — только её страны и альбомы на карте; поездка с подпапками — одна строка, «[Originals]» пропущены",
        top.some((t) => /^Фото — альбомов 5/.test(t)) && top.includes("Альбомы сайта — альбомов 1") && !top.some((t) => /^Эстония/.test(t))
        && tc.root === "Фото" && tc.title === "Фото" && tc.map?.albums === 0 && tc.groups === 1 && tc.albums === 6 && tc.items.includes("Без страны (2)") && !tc.items.some((t) => /^Эстония/.test(t)),
        JSON.stringify({ top, tc }));
      // папка изменилась: новый снимок — альбомы заново сами (через 2 с), файл в «[Originals]» — мимо, удалили — снова без него
      const tell = (type, parts, f) => `(() => { const d = atlasGalleryRoots()[0], o = testWatch.find((x) => !x.off && x.roots.includes(d));
        o.cb([{ type: ${JSON.stringify(type)}, root: d, changedHandle: ${f}, relativePathComponents: ${JSON.stringify(parts)} }], o); return true; })()`;
      const wDay = ["20230625-0716 (Travel) Испания", "20230626 Варшава"];
      const dayDir = `atlasGalleryRoots()[0].items.find((i) => i.name === ${JSON.stringify(wDay[0])}).items.find((i) => i.name === ${JSON.stringify(wDay[1])})`;
      const w0 = await run(`({ ...${as} })`);
      await run(`(() => { ${dayDir}.items.find((i) => i.name === "[Originals]").items.push(testFs.file("5.jpg")); return true; })()`);
      await run(tell("appeared", [...wDay, "[Originals]", "5.jpg"], `{ kind: "file", name: "5.jpg" }`));
      await sleep(3000);
      const w1 = await run(`({ ...${as} })`);
      await run(`(() => { ${dayDir}.items.push(testFs.file("4.jpg")); return true; })()`);
      await run(tell("appeared", [...wDay, "4.jpg"], `{ kind: "file", name: "4.jpg" }`));
      for (let i = 0; i < 30 && !(await run(`${as}.photos === ${w0.photos + 1} && !${as}.busy`)); i++) await sleep(500);
      const w2 = await run(`({ ...${as} })`);
      await run(`(() => { const d = ${dayDir}; d.items.splice(d.items.findIndex((i) => i.name === "4.jpg"), 1); return true; })()`);
      await run(tell("disappeared", [...wDay, "4.jpg"], `{ kind: "file", name: "4.jpg" }`));
      for (let i = 0; i < 30 && !(await run(`${as}.photos === ${w0.photos} && !${as}.busy`)); i++) await sleep(500);
      const w3 = await run(`({ ...${as} })`);
      await run(`(() => { const d = ${dayDir}; d.items.find((i) => i.name === "[Originals]").items.pop(); return true; })()`);
      check("альбомы: своя папка изменилась — альбомы заново сами; «[Originals]» — мимо, удалённый снимок уходит",
        w0.watching === 1 && w1.scan === w0.scan && w2.photos === w0.photos + 1 && w2.scan > w0.scan && w3.photos === w0.photos && w3.scan > w2.scan,
        JSON.stringify([w0, w1, w2, w3].map((w) => ({ photos: w.photos, scan: w.scan, watching: w.watching }))));
      // просьба о записи в папку (окно галереи её не получает) — красная плашка внизу слева над шкалой, крестик закрывает
      const ask = await run(`(() => { atlasGalleryAskWrite(0); const el = document.querySelector(".al-write-ask"), r = el.getBoundingClientRect(),
        sc = document.querySelector(".maplibregl-ctrl-scale").getBoundingClientRect();
        const out = { text: el.querySelector(".al-write-go").textContent, bg: getComputedStyle(el).backgroundColor, above: r.bottom <= sc.top + 1, left: r.left < innerWidth / 2,
          inside: r.left >= 0 && r.right <= innerWidth };
        el.querySelector(".al-write-x").click(); out.closed = !document.querySelector(".al-write-ask"); return out; })()`);
      check("альбомы: просьба о записи — красная плашка внизу слева над шкалой, крестик закрывает",
        /^Разрешить запись в папку/.test(ask.text) && ask.bg === "rgb(229, 57, 53)" && ask.above && ask.left && ask.inside && ask.closed, JSON.stringify(ask));
      await run(`${itemFor("Без страны (2)")}.click(); true`);
      await sleep(600);
      const rows = await run(`[...document.querySelectorAll(".al-row")].map((r) => r.textContent)`);
      // папка отличается от альбома: стрелка раскрывает её альбомы в списке, кнопка в шапке — все папки разом
      const fold = `document.querySelector('[data-panel="albums"] .panel-head .panel-btn:not([hidden])[title$="все папки"]')`;
      const titles = `[...document.querySelectorAll(".al-row .tr-row-title")].map((r) => r.textContent)`;
      const f0 = await run(`({ chev: document.querySelectorAll(".al-chev").length, fold: ${fold}?.title, rows: ${titles} })`);
      await run(`document.querySelector(".al-chev").click(); true`);
      const f1 = await run(`({ fold: ${fold}?.title, rows: ${titles}, indent: getComputedStyle(document.querySelector(".al-folder + .al-line")).paddingLeft })`);
      await run(`${fold}.click(); true`);
      const f2 = await run(`({ fold: ${fold}?.title, rows: ${titles} })`);
      check("альбомы: стрелка папки раскрывает её альбомы, кнопка в шапке сворачивает все",
        f0.chev === 1 && f0.fold === "Раскрыть все папки" && f1.rows.length === f0.rows.length + 4 && f1.indent === "24px" && f1.fold === "Свернуть все папки"
        && f2.rows.length === f0.rows.length && f2.fold === "Раскрыть все папки", JSON.stringify({ f0, f1, f2 }));
      const sortSel = `document.querySelector('[data-panel="albums"] .panel-head .panel-btn:not([hidden])[title^="Сначала"]')`;
      const s0 = await run(`({ title: ${sortSel}?.title, rows: ${titles}, add: !document.querySelector('[data-panel="albums"] .panel-btn[title="Добавить папку…"]').hidden })`);
      await run(`${sortSel}.click(); true`);
      const s1 = await run(`({ title: ${sortSel}?.title, rows: ${titles}, old: ${as}.oldFirst })`);
      await run(`${sortSel}.click(); true`);
      check("альбомы: в шапке списка — значок папки и порядок по дате (сначала новые ↔ сначала старые)",
        s0.add && /^Сначала новые/.test(s0.title) && /^Сначала старые/.test(s1.title) && s1.old === true && s1.rows.length === s0.rows.length, JSON.stringify({ s0, s1 }));
      // группировка по странам — кнопкой в шапке (Грегори 2026-11-26: «кнопки группировки не вижу»): выключена — все альбомы папки одним списком
      const grp = `document.querySelector('[data-panel="albums"] .panel-head .panel-btn:not([hidden])[title$="группировать"], [data-panel="albums"] .panel-head .panel-btn:not([hidden])[title="Сгруппировать по странам"]')`;
      const g0 = await run(`${grp}?.title`);
      await run(`${grp}.click(); true`);
      await sleep(300);
      const g1 = await run(`({ title: document.querySelector('[data-panel="albums"] .panel-title').textContent, btn: ${grp}?.title, rows: ${titles}, flat: ${as}.flat })`);
      await run(`${grp}.click(); true`);
      await sleep(300);
      const g2 = await run(`({ title: document.querySelector('[data-panel="albums"] .panel-title').textContent, flat: ${as}.flat })`);
      check("альбомы: «Разгруппировать» — все альбомы папки одним списком, «Сгруппировать по странам» — снова страны папки",
        g0 === "Разгруппировать" && g1.title === "Фото" && g1.btn === "Сгруппировать по странам" && g1.flat && g1.rows.join() === "Рига,Испания" && g2.title === "Фото" && !g2.flat,
        JSON.stringify({ g0, g1, g2 }));
      await run(`${itemFor("Без страны (2)")}.click(); true`);
      await sleep(400);
    // ползунок внизу окна: потянуть мышью вверх — окно ниже; двойное нажатие — снова по содержимому
      const box = `document.querySelector('[data-panel="albums"]')`;
      const g = await run(`(() => { const r = ${box}.querySelector(".panel-grip").getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2, ${box}.getBoundingClientRect().height]; })()`);
      await send("Input.dispatchMouseEvent", { type: "mousePressed", x: g[0], y: g[1], button: "left", buttons: 1, clickCount: 1 });
      for (let i = 1; i <= 5; i++) await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: g[0], y: g[1] - 8 * i, button: "left", buttons: 1 });
      await send("Input.dispatchMouseEvent", { type: "mouseReleased", x: g[0], y: g[1] - 40, button: "left", buttons: 0, clickCount: 1 });
      const dragged = await run(`${box}.getBoundingClientRect().height`);
      await run(`${box}.querySelector(".panel-grip").dispatchEvent(new MouseEvent("dblclick")); true`);
      check("окно: ползунок внизу меняет высоту, двойное нажатие возвращает", Math.abs(g[2] - 40 - dragged) < 2 && !(await run(`${box}.style.maxHeight`)),
        JSON.stringify({ before: g[2], dragged }));
      await run(`[...document.querySelectorAll(".al-row")].find((r) => r.textContent.startsWith("Испания")).click(); true`);
      await sleep(400);
      const inTrip = await run(`({ title: document.querySelector('[data-panel="albums"] .panel-title')?.textContent,
        kids: [...document.querySelectorAll(".al-row .tr-row-title")].map((r) => r.textContent) })`);
      check("альбомы: поездка открыта — «Избранное» первым, дни по порядку, «Снимки поездки» последними",
        rows.some((r) => /^Испания4 альб\. · 4 фото/.test(r)) && JSON.stringify(inTrip.kids) === JSON.stringify(["Избранное", "Таллин", "Варшава", "Снимки поездки"]), JSON.stringify({ rows, inTrip }));
      // «Избранное» из «_Alboms»: стоит в поездке, путь — где лежит на самом деле
      await run(`document.querySelectorAll(".al-row")[0].click(); true`);
      await sleep(400);
      const favPath = await run(`document.querySelector('[data-panel="albums"] .al-path-text')?.textContent || ""`);
      check("альбомы: «Избранное» из «_Alboms» — в своей поездке, путь — в «_Alboms»", favPath === "Фото\\_Alboms\\Испания любимое", favPath);
      await run(`document.querySelector('[data-panel="albums"] .pb-bar .pb-btn').click(); true`);
      await sleep(400);
      await run(`document.querySelectorAll(".al-row")[2].click(); true`);
      await sleep(400);
      const day = await run(`({ open: ${as}.open, back: document.querySelector('[data-panel="albums"] .pb-btn').title, cells: document.querySelectorAll(".al-cell").length })`);
      await run(`document.querySelector('[data-panel="albums"] .pb-btn').click(); true`);
      await sleep(300);
      const back = await run(`${as}.open`);
      check("альбомы: день поездки — свой альбом, стрелка назад — в поездку", day.open === "Варшава" && day.cells === 1 && day.back === "К поездке: Испания" && back === "Испания",
        JSON.stringify({ day, back }));

      // видео и живые фото: r.jpg + r.mov — одна клетка LIVE, v.mp4 — своя клетка ▶; в галерее ролик играет
      // с кнопками плеера, живое фото — ролик поверх снимка без кнопок
      await run(`document.querySelector('[data-panel="albums"] .pb-btn').click(); true`);
      await sleep(300);
      await run(`[...document.querySelectorAll(".al-row")].find((r) => r.textContent.startsWith("Рига")).click(); true`);
      for (let i = 0; i < 20 && !(await run(`[...document.querySelectorAll(".al-cell img")].every((i) => i.src)`)); i++) await sleep(500);
      // снимки по дням (Грегори 2026-11-04): у ролика дата из файла — «1 января 2024», у снимка без даты — «Без даты», последним
      const riga = await run(`({ facts: document.querySelector(".al-facts").textContent, cells: [...document.querySelectorAll(".al-cell")].map((c) => [c.title, c.querySelector(".al-badge")?.textContent || "", !!c.querySelector("img").src]),
        days: [...document.querySelectorAll(".al-day")].map((d) => d.textContent) })`);
      check("альбомы: живое фото — одна клетка LIVE, ролик — своя клетка ▶ с кадром", riga.cells.length === 2 && riga.cells[1][1] === "LIVE" && riga.cells[0][1] === "▶"
        && riga.cells.every((c) => c[2]) && /^1 фото · 1 видео/.test(riga.facts), JSON.stringify(riga));
      check("альбомы: дата ролика — из самого файла; снимки по дням", /^01\.01\.2024 · v\.mp4$/.test(riga.cells[0]?.[0])
        && riga.days.length === 2 && /1 января 2024/.test(riga.days[0]) && /^Без даты1$/.test(riga.days[1]), JSON.stringify(riga));
      // рассказ альбома (текстовый файл в папке): кнопка «Рассказ» активна, подпись — в клетке снимка
      const rs = await run(`({ on: !document.querySelector(".al-story")?.disabled, cap: [...document.querySelectorAll(".al-cell")].map((c) => c.title).find((t) => /r\.jpg$/.test(t)) })`);
      check("альбомы: рассказ из текстового файла — кнопка «Рассказ», подпись у снимка", rs.on && /^Вид на старый город · /.test(rs.cap || ""), JSON.stringify(rs));
      await run(`document.querySelector(".al-day").click(); true`);
      const shut = await run(`({ hidden: document.querySelector(".al-grid").hidden, cells: [...document.querySelectorAll(".al-grid:not([hidden]) .al-cell")].length })`);
      await run(`document.querySelector(".al-day").click(); true`);
      check("альбомы: щелчок по дню сворачивает его", shut.hidden && shut.cells === 1, JSON.stringify(shut));
      const cxy = await run(`(() => { const r = [...document.querySelectorAll(".al-cell")].find((c) => c.querySelector(".al-badge")?.textContent === "▶").getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`);
      for (const n of [1, 2]) for (const type of ["mousePressed", "mouseReleased"]) await send("Input.dispatchMouseEvent", { type, x: cxy[0], y: cxy[1], button: "left", clickCount: n });
      let gt = null;
      for (let i = 0; i < 20 && !gt; i++) { await sleep(300); gt = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => /gallery\.html/.test(t.url)); }
      if (!gt) check("галерея: окно открылось", false);
      else {
        const gws = new WebSocket(gt.webSocketDebuggerUrl);
        await new Promise((r) => (gws.onopen = r));
        let gid = 0;
        const gpend = new Map();
        gws.onmessage = (m) => { const d = JSON.parse(m.data); if (gpend.has(d.id)) { gpend.get(d.id)(d.result); gpend.delete(d.id); } };
        const grun = (expr) => new Promise((r) => { const id = ++gid; gpend.set(id, r); gws.send(JSON.stringify({ id, method: "Runtime.evaluate", params: { expression: expr, awaitPromise: true, returnByValue: true } })); })
          .then((r) => r.result?.value);
        const gst = `(() => { const v = document.querySelector(".clip"); return { meta: document.querySelector(".meta").textContent, photo: !document.querySelector(".photo").hidden,
          clip: !v.hidden, controls: v.controls, t: v.currentTime, w: v.videoWidth, op: v.style.opacity, live: !document.querySelector(".live-btn").hidden,
          badges: [...document.querySelectorAll(".thumb-badge")].map((b) => b.textContent) }; })()`;
        await sleep(2000);
        const gv = await grun(gst);
        const gs = await grun(`({ btn: !document.querySelector(".story-btn").disabled, h2: document.querySelector(".story h2")?.textContent, p: document.querySelector(".story p")?.textContent,
          stops: document.querySelectorAll(".story-stop").length, sub: document.querySelector(".subtitle").textContent })`);
        check("галерея: рассказ альбома — кнопка активна, название, абзац, снимок с подписью; у ролика подписи нет",
          gs.btn && gs.h2 === "Прогулка по Риге" && /Домский собор/.test(gs.p || "") && gs.stops === 1 && gs.sub === "", JSON.stringify(gs));
        check("галерея: ролик играет с кнопками плеера", gv.clip && gv.controls && !gv.photo && gv.w > 0 && gv.t > 0 && !gv.live && JSON.stringify(gv.badges) === '["LIVE","▶"]', JSON.stringify(gv));
        await grun(`document.querySelector(".thumb").click(); true`);
        await sleep(400);
        const gl = await grun(gst);
        const gc = await grun(`({ sub: document.querySelector(".subtitle").textContent, cur: !!document.querySelector(".story-stop.current") })`);
        check("галерея: у снимка — подпись из рассказа внизу, в рассказе он отмечен", gc.sub === "Вид на старый город" && gc.cur, JSON.stringify(gc));
        await sleep(2500);
        const gl2 = await grun(gst);
        check("галерея: живое фото — снимок, ролик поверх без кнопок, в конце снова снимок",
          gl.live && gl.photo && gl.clip && !gl.controls && gl.op === "1" && gl2.op === "0" && gl2.photo, JSON.stringify({ gl, gl2 }));
        await grun(`window.close(); true`);
        gws.close();
        // слайд-шоу (как в Albom): кнопка в альбоме — показ сразу, по кругу, живое фото и ролик доигрывают, музыка из «Music»
        // настоящим щелчком мыши — окно из скрипта браузер не откроет
        const pxy = await run(`(() => { const r = [...document.querySelectorAll('[data-panel="albums"] .pb-btn')].find((b) => b.title === "Слайд-шоу альбома").getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`);
        for (const type of ["mousePressed", "mouseReleased"]) await send("Input.dispatchMouseEvent", { type, x: pxy[0], y: pxy[1], button: "left", clickCount: 1 });
        let st = null;
        for (let i = 0; i < 20 && !st; i++) { await sleep(300); st = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => /gallery\.html\?.*play=1/.test(t.url)); }
        if (!st) check("слайд-шоу: окно открылось", false);
        else {
          const sws = new WebSocket(st.webSocketDebuggerUrl);
          await new Promise((r) => (sws.onopen = r));
          let sid = 0;
          const spend = new Map();
          sws.onmessage = (m) => { const d = JSON.parse(m.data); if (spend.has(d.id)) { spend.get(d.id)(d.result); spend.delete(d.id); } };
          // шаг галереи, не ответивший за 2 минуты, — ошибка «шаг завис», как у run (2026-11-17: полный прогон
          // провисел ночь на «Фоне» — нейросеть в браузере без экрана)
          const srun = (expr) => Promise.race([new Promise((r) => { const id = ++sid; spend.set(id, r); sws.send(JSON.stringify({ id, method: "Runtime.evaluate", params: { expression: expr, awaitPromise: true, returnByValue: true } })); }),
            sleep(120000).then(() => { throw new Error("шаг завис: " + expr.replace(/\s+/g, " ").slice(0, 160)); })])
            .then((r) => r.result?.value);
          // «Сохранить» и «Оригинал» не выходят из правки — она открывается снова с записанным снимком;
          // дождаться этого и выйти, как рукой
          const afterSave = async (n) => {
            let stayed = false;
            for (let i = 0; i < n && !(stayed = await srun(`galleryEditor.state().open && /Сохранено|как до правки/.test(galleryEditor.state().note) && !document.body.classList.contains("busy")`)); i++) await sleep(300);
            await srun(`document.querySelector(".edit-btn").click(); true`);
            for (let i = 0; i < 20 && (await srun(`galleryEditor.state().open`)); i++) await sleep(300);
            return stayed;
          };
          const ss = `({ count: document.querySelector(".count").textContent, on: document.querySelector(".play-btn").classList.contains("on"),
            full: !!document.querySelector(".full-btn svg"), music: !!document.querySelector(".music").getAttribute("src"),
            btns: [...document.querySelectorAll(".player .player-btn")].filter((b) => !b.hidden && b.querySelector("svg")).map((b) => b.className.split(" ")[1]).join(" ") })`;
          const seen = new Set();
          let s0 = null;
          for (let i = 0; i < 24; i++) { await sleep(500); const v = await srun(ss); s0 ||= v; if (v) seen.add(v.count); }
          const s1 = await srun(ss);
          await new Promise((r) => { const id = ++sid; spend.set(id, (res) => { fs.writeFileSync(path.join(OUT, "00-slideshow.png"), Buffer.from(res.data, "base64")); r(); });
            sws.send(JSON.stringify({ id, method: "Page.captureScreenshot", params: { format: "png" } })); });
          await srun(`document.querySelector(".play-btn").click(); true`);
          const s2 = await srun(ss);
          // описание снимка — за кнопкой ⓘ: спрятано, щелчок показывает, следующий снимок — снова спрятано
          const info = await srun(`(async () => { const vis = () => getComputedStyle(document.querySelector(".caption")).visibility === "visible";
            const a = vis(); document.querySelector(".info-btn").click(); const b = vis();
            document.querySelector(".thumb:not(.active)").click(); await new Promise((r) => setTimeout(r, 200)); return { a, b, c: vis() }; })()`);
          check("галерея: описание снимка — за кнопкой ⓘ", info && !info.a && info.b && !info.c, JSON.stringify(info));
          check("слайд-шоу: «Слайд-шоу альбома» — показ сразу, плеер (во весь экран, назад, дальше, стоп, плей), по кругу через живое фото и ролик, музыка из «Music», кнопка останавливает",
            s0?.on && s1.on && s1.full && s1.btns === "full-btn back-btn fwd-btn stop-btn play-btn" && seen.has("1 / 2") && seen.has("2 / 2") && s1.music && !s2.on, JSON.stringify({ s0, s1, s2, seen: [...seen] }));
          // правка снимка (tools/editor.js): r.jpg своей папки — карандаш активен; поворот на 3° —
          // «Сохранить»: исходник в «[Originals]», снимок переписан (обрезан по рамке), копия — в «_Alboms/<поездка>-Albom» с меткой photo-editor
          // поездки; «Оригинал» — снимок как был, копии убраны
          await srun(`(async () => { window.confirm = () => true; const t = [...document.querySelectorAll(".thumb")].findIndex((b) => b.title === "Рига"); return true; })()`);
          await srun(`(() => { const i = [...document.querySelectorAll(".thumb")].findIndex((b, k) => k === 0); document.querySelectorAll(".thumb")[i].click(); return true; })()`);
          await sleep(600);
          const e0 = await srun(`({ enabled: !document.querySelector(".edit-btn").disabled, meta: document.querySelector(".meta").textContent })`);
          await srun(`document.querySelector(".edit-btn").click(); true`);
          for (let i = 0; i < 20 && !(await srun(`window.galleryEditor?.state().open`)); i++) await sleep(300);
          const e1 = await srun(`({ ...galleryEditor.state(), bar: !document.querySelector(".edit-bar").hidden, tools: [...document.querySelectorAll(".edit-tool")].filter((b) => !b.closest(".edit-info, .edit-3d-row")).length,
            save: document.querySelector(".edit-save").disabled, nav: getComputedStyle(document.querySelector(".nav")).pointerEvents })`);
          // «Горизонт» (OpenCV, грузится по нажатию): линия на выдуманном снимке завалена на 2° — угол −2°
          await srun(`[...document.querySelectorAll(".edit-tool")].find((b) => b.title === "Выровнять по горизонту").click(); true`);
          // OpenCV (10 МБ) запускается до 60 с — столько же ждёт и программа
          const hzT = Date.now();
          for (let i = 0; i < 130 && !/Горизонт выровнен|не нашлось|другое|интернет|запустилась/.test(await srun(`galleryEditor.state().note`)); i++) await sleep(500);
          const hz = { ...(await srun(`galleryEditor.state()`)), sec: Math.round((Date.now() - hzT) / 1000) };
          check("правка: «Горизонт» — угол по линии горизонта", Math.abs(hz.angle + 2) <= 0.6 && /Горизонт выровнен/.test(hz.note), JSON.stringify(hz));
          await srun(`(() => { const s = document.querySelector(".edit-angle input"); s.value = 3; s.dispatchEvent(new Event("input")); return true; })()`);
          const e2 = await srun(`({ ...galleryEditor.state(), save: document.querySelector(".edit-save").disabled, label: document.querySelector(".edit-angle-value").textContent })`);
          await new Promise((r) => { const id = ++sid; spend.set(id, (res) => { fs.writeFileSync(path.join(OUT, "00-edit.png"), Buffer.from(res.data, "base64")); r(); });
            sws.send(JSON.stringify({ id, method: "Page.captureScreenshot", params: { format: "png" } })); });
          await srun(`document.querySelector(".edit-save").click(); true`);
          const stayed = await afterSave(30);
          check("правка: после «Сохранить» правка не закрывается — снова открыта с записанным снимком", stayed);
          const fsState = `(async () => { const root = atlasGalleryRoots()[0], riga = root.items.find((i) => i.name === "20240101 Рига");
            const img = riga.items.find((i) => i.name === "r.jpg"), bmp = await createImageBitmap(img.data);
            return { size: [bmp.width, bmp.height], orig: !!riga.items.find((i) => i.name === "[Originals]")?.items.find((i) => i.name === "r.jpg"),
              fav: root.items.find((i) => i.name === "_Alboms")?.items.find((i) => i.name === "20240101 Рига-Albom")?.items.map((i) => i.name).filter((n) => n !== ".photo-editor-album.json") || null,
              mark: await root.items.find((i) => i.name === "_Alboms")?.items.find((i) => i.name === "20240101 Рига-Albom")?.items.find((i) => i.name === ".photo-editor-album.json")?.data.text() }; })()`;
          const saved = await run(fsState);
          check("правка: карандаш у своего снимка, поворот на 3° — сохранено: исходник в «[Originals]», снимок обрезан по рамке, копия в «_Alboms/20240101 Рига-Albom» с меткой",
            e0.enabled && e1.open && e1.bar && e1.tools === 18 && e1.save && e1.nav === "none" && e2.dirty && !e2.save && e2.label === "3,0°"
            && saved.orig && saved.size[0] < 400 && saved.size[0] > 340 && JSON.stringify(saved.fav) === '["r.jpg"]' && JSON.parse(saved.mark || "{}").tripName === "20240101 Рига", JSON.stringify({ e0, e1, e2, saved }));
          await srun(`document.querySelector(".edit-btn").click(); true`);
          for (let i = 0; i < 20 && !(await srun(`galleryEditor.state().open`)); i++) await sleep(300);
          const e3 = await srun(`({ ...galleryEditor.state(), restore: document.querySelector(".edit-restore").disabled })`);
          await srun(`document.querySelector(".edit-restore").click(); true`);
          await afterSave(30);
          const back = await run(fsState);
          await sleep(500);
          back.shown = await srun(`document.querySelector(".stage img").naturalWidth`);
          check("правка: «Оригинал» — снимок как был и виден в галерее, «[Originals]» и копия в «_Alboms» убраны", e3.hasOriginal && !e3.restore
            && back.size[0] === 400 && back.shown === 400 && !back.orig && JSON.stringify(back.fav) === "[]", JSON.stringify({ e3, back }));
          // рамка кадрирования: «Кадр» → «1:1» — квадрат во всю высоту; уголок тянется (мышью), рамка
          // двигается и упирается в край снимка; «Сохранить» — квадратный снимок
          const gsend = (method, params) => new Promise((r) => { const id = ++sid; spend.set(id, r); sws.send(JSON.stringify({ id, method, params })); });
          const mouse = async (from, to) => {
            await gsend("Input.dispatchMouseEvent", { type: "mouseMoved", x: from[0], y: from[1] });
            await gsend("Input.dispatchMouseEvent", { type: "mousePressed", x: from[0], y: from[1], button: "left", clickCount: 1 });
            for (let k = 1; k <= 5; k++) await gsend("Input.dispatchMouseEvent", { type: "mouseMoved", x: from[0] + ((to[0] - from[0]) * k) / 5, y: from[1] + ((to[1] - from[1]) * k) / 5, button: "left", buttons: 1 });
            await gsend("Input.dispatchMouseEvent", { type: "mouseReleased", x: to[0], y: to[1], button: "left", clickCount: 1 });
          };
          await srun(`document.querySelector(".edit-btn").click(); true`);
          for (let i = 0; i < 20 && !(await srun(`galleryEditor.state().open`)); i++) await sleep(300);
          await srun(`[...document.querySelectorAll(".edit-tool")].find((b) => /^Кадрировать/.test(b.title)).click(); true`);
          await srun(`[...document.querySelectorAll(".edit-chip")].find((b) => b.textContent === "1:1").click(); true`);
          await sleep(200);
          const c1 = await srun(`galleryEditor.state()`);
          const k1 = await srun(`galleryEditor.toScreen(150, 150)`), k2 = await srun(`galleryEditor.toScreen(100, 100)`);
          await mouse(k1, k2);
          const c2 = await srun(`galleryEditor.state()`);
          const m1 = await srun(`galleryEditor.toScreen(0, 0)`), m2 = await srun(`galleryEditor.toScreen(300, 0)`);
          await mouse(m1, m2);
          const c3 = await srun(`galleryEditor.state()`);
          await gsend("Page.captureScreenshot", { format: "png" }).then((res) => fs.writeFileSync(path.join(OUT, "00-crop.png"), Buffer.from(res.data, "base64")));
          check("правка: рамка «1:1» — квадрат, уголок тянется, рамка упирается в край снимка",
            c1.cropOn && c1.aspect === "1:1" && c1.crop.w === 300 && c1.crop.h === 300 && c1.dirty
            && Math.abs(c2.crop.w - 250) <= 3 && c2.crop.w === c2.crop.h && c2.fits
            && Math.abs(c3.crop.x + c3.crop.w - 200) <= 1 && c3.fits, JSON.stringify({ c1, c2, c3 }));
          await srun(`document.querySelector(".edit-save").click(); true`);
          await afterSave(30);
          const sq = await run(fsState);
          check("правка: сохранён кадр по рамке", Math.abs(sq.size[0] - c3.crop.w) <= 2 && sq.size[0] === sq.size[1] && sq.orig, JSON.stringify(sq));
          // перспектива: ручки по углам; левый верхний угол — вправо: снимок искажён, рамка внутри;
          // поворот на 90° и зеркало несут перспективу с собой (зеркало — слева направо); сохранение — точный расчёт
          await srun(`document.querySelector(".edit-btn").click(); true`);
          for (let i = 0; i < 20 && !(await srun(`galleryEditor.state().open`)); i++) await sleep(300);
          await srun(`[...document.querySelectorAll(".edit-tool")].find((b) => /^Перспектива — тяните/.test(b.title)).click(); true`);
          // угол — где он на экране после перерисовки; окно галереи в общей проверке отвечает не сразу — до трёх попыток
          for (let t = 0; t < 3 && !(await srun(`galleryEditor.state().warped`)); t++) {
            await sleep(300);
            const pc = await srun(`galleryEditor.cornerOnScreen(0)`);
            await mouse(pc, [pc[0] + 50, pc[1]]);
          }
          const p1 = await srun(`galleryEditor.state()`);
          const p2 = await srun(`(() => { const a = galleryEditor.api; a.turn(1); a.mirror(); const s1 = galleryEditor.state(); a.mirror(); a.turn(-1); return { s1, s2: galleryEditor.state() }; })()`);
          await gsend("Page.captureScreenshot", { format: "png" }).then((res) => fs.writeFileSync(path.join(OUT, "00-perspective.png"), Buffer.from(res.data, "base64")));
          check("правка: перспектива — угол тянется, снимок искажён, рамка внутри; поворот и зеркало несут её с собой",
            p1.persp && p1.warped && p1.quad[0][0] > -125 + 20 && p1.fits && p1.dirty && p2.s1.q === 3 && p2.s1.flip && p2.s1.warped && p2.s1.fits
            && p2.s2.q === 0 && !p2.s2.flip && JSON.stringify(p2.s2.quad) === JSON.stringify(p1.quad), JSON.stringify({ p1, p2 }));
          // рамка — самая большая на искажённом снимке: на 3 % больше не влезает нигде рядом, а по-старому
          // (вокруг середины четырёхугольника) выходила меньше
          const bg = await srun(`(() => { const s = galleryEditor.state(), c = s.crop, f = galleryEditor.fitsBox, k = 1.03;
            const cx = s.quad.reduce((a, p) => a + p[0], 0) / 4, cy = s.quad.reduce((a, p) => a + p[1], 0) / 4, r = c.w / c.h;
            let lo = 0, hi = 2000; for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (f({ x: cx - m * r / 2, y: cy - m / 2, w: m * r, h: m })) lo = m; else hi = m; }
            let bigger = false; for (let dx = -40; dx <= 40; dx += 4) for (let dy = -40; dy <= 40; dy += 4)
              if (f({ x: c.x + dx - c.w * (k - 1) / 2, y: c.y + dy - c.h * (k - 1) / 2, w: c.w * k, h: c.h * k })) bigger = true;
            return { h: c.h, old: Math.round(lo * 10) / 10, bigger }; })()`);
          check("правка: рамка на искажённом снимке — самая большая, больше прежней (вокруг середины)", !bg.bigger && bg.h > bg.old + 1, JSON.stringify(bg));
          await srun(`document.querySelector(".edit-save").click(); true`);
          await afterSave(40);
          const ps = await run(fsState);
          check("правка: перспектива сохранена — кадр по рамке", Math.abs(ps.size[0] - p2.s2.crop.w) <= 2 && Math.abs(ps.size[1] - p2.s2.crop.h) <= 2, JSON.stringify({ ps, crop: p2.s2.crop }));
          // «Назад» (и Ctrl+Z) — по шагу; «Сбросить правку» активна с первой правки — снимок как при открытии;
          // колесо — масштаб снимка вокруг мыши, Ctrl+колесо не масштабирует страницу, двойной щелчок — вписан
          await srun(`document.querySelector(".edit-btn").click(); true`);
          for (let i = 0; i < 20 && !(await srun(`galleryEditor.state().open`)); i++) await sleep(300);
          const angle = (v) => srun(`(() => { const s = document.querySelector(".edit-angle input"); s.value = ${v}; s.dispatchEvent(new Event("input")); return true; })()`);
          const btns = `({ ...galleryEditor.state(), undo: !document.querySelector(".edit-end .edit-tool").disabled, reset: !document.querySelector(".edit-restore").disabled, resetTitle: document.querySelector(".edit-restore").title })`;
          const u0 = await srun(btns);
          await angle(5);
          const u1 = await srun(btns);
          await sleep(800);
          await angle(8);
          await sleep(800);
          await srun(`document.querySelector(".edit-end .edit-tool").click(); true`);
          const u2 = await srun(btns);
          await srun(`document.dispatchEvent(new KeyboardEvent("keydown", { key: "z", ctrlKey: true, bubbles: true })); true`);
          const u3 = await srun(btns);
          await angle(8);
          await srun(`document.querySelector(".edit-restore").click(); true`);
          const u4 = await srun(btns);
          check("правка: «Назад» — по шагу (и Ctrl+Z), «Сбросить правку» — активна с первой правки, снимок как при открытии",
            !u0.undo && /^Вернуть/.test(u0.resetTitle) && u1.undo && u1.reset && /^Сбросить правку/.test(u1.resetTitle) && u2.angle === 5 && u3.angle === 0 && u4.angle === 0 && !u4.dirty && u4.undo,
            JSON.stringify({ u0, u1, u2, u3, u4 }));
          const cv = await srun(`(() => { const b = document.querySelector(".edit-canvas").getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 3]; })()`);
          await gsend("Input.dispatchMouseEvent", { type: "mouseWheel", x: cv[0], y: cv[1], deltaX: 0, deltaY: -400 });
          await sleep(200);
          const z1 = await srun(`galleryEditor.state().zoom`);
          const ctrl = await srun(`(() => { const e = new WheelEvent("wheel", { deltaY: -100, ctrlKey: true, bubbles: true, cancelable: true }); document.body.dispatchEvent(e); return e.defaultPrevented; })()`);
          await gsend("Input.dispatchMouseEvent", { type: "mousePressed", x: cv[0], y: cv[1], button: "left", clickCount: 2 });
          await gsend("Input.dispatchMouseEvent", { type: "mouseReleased", x: cv[0], y: cv[1], button: "left", clickCount: 2 });
          await sleep(200);
          const z2 = await srun(`galleryEditor.state().zoom`);
          check("правка: колесо — масштаб снимка, Ctrl+колесо страницу не масштабирует, двойной щелчок — вписан", z1 > 1.3 && ctrl && z2 === 1, JSON.stringify({ z1, ctrl, z2 }));
          // рамка, тронутая рукой (вдвое меньше самой большой), едет за перспективой: угол снимка вернули —
          // рамка выросла вместе со снимком (раньше оставалась прежней). «×2» — подсказка с размерами
          const fl = await srun(`(() => { const a = galleryEditor.api, e = a.state; a.crop(true);
            const b = e.crop; e.touched = true; e.crop = { x: b.x, y: b.y, w: b.w / 2, h: b.h / 2 };
            e.quad = e.quad.map((c, i) => (i === 0 ? [c[0] + 60, c[1] + 40] : c)); e.crop = { ...e.crop };
            const h0 = e.crop.h; a.resetQuad(); const h1 = e.crop.h, big = b.h; a.crop(false); return { h0, h1, big, fits: galleryEditor.state().fits }; })()`);
          await srun(`[...document.querySelectorAll(".edit-tool")].find((b) => b.title.startsWith("Увеличить ×2")).click(); true`);
          const x2 = await srun(`galleryEditor.state().note`);
          check("правка: рамка, тронутая рукой, едет и растёт вместе с перспективой; «×2» — подсказка с размерами",
            fl.h1 > fl.h0 * 1.05 && fl.fits && /×2 включено.*\d+ × \d+ → \d+ × \d+/.test(x2), JSON.stringify({ fl, x2 }));
          await srun(`document.querySelector(".edit-end .edit-tool[title='Выйти из правки (Esc)']").click(); true`);
          await sleep(300);
          // шум и цвет: плитки вариантов с маленьким снимком; «Лёгкое» и «Ч/Б» — превью с обработкой, сохранено серым
          await srun(`document.querySelector(".edit-btn").click(); true`);
          for (let i = 0; i < 20 && !(await srun(`galleryEditor.state().open`)); i++) await sleep(300);
          const tool = (t) => srun(`[...document.querySelectorAll(".edit-tool")].find((b) => b.title === ${JSON.stringify(t)}).click(); true`);
          const tile = (t) => srun(`[...document.querySelectorAll(".edit-tiles:not([hidden]) .edit-tile")].find((b) => b.title === ${JSON.stringify(t)}).click(); true`);
          await tool("Шумоподавление");
          for (let i = 0; i < 40 && (await srun(`document.querySelectorAll(".edit-tiles:not([hidden]) .edit-tile canvas").length`)) < 4; i++) await sleep(300);
          const nt = await srun(`({ tiles: [...document.querySelectorAll(".edit-tiles:not([hidden]) .edit-tile")].map((b) => b.title), drawn: document.querySelectorAll(".edit-tiles:not([hidden]) canvas").length })`);
          await tile("Лёгкое");
          for (let i = 0; i < 40 && !(await srun(`galleryEditor.state().shown`)); i++) await sleep(300);
          await tool("Цвет");
          for (let i = 0; i < 40 && (await srun(`document.querySelectorAll(".edit-tiles:not([hidden]) .edit-tile canvas").length`)) < 5; i++) await sleep(300);
          await tile("Ч/Б");
          for (let i = 0; i < 40 && (await srun(`galleryEditor.state().values.color !== "bw" || document.body.classList.contains("busy")`)); i++) await sleep(300);
          const cs = await srun(`({ ...galleryEditor.state(), tiles: [...document.querySelectorAll(".edit-tiles:not([hidden]) .edit-tile")].map((b) => b.title) })`);
          await gsend("Page.captureScreenshot", { format: "png" }).then((res) => fs.writeFileSync(path.join(OUT, "00-color.png"), Buffer.from(res.data, "base64")));
          check("правка: шум и цвет — плитки с вариантами, «Лёгкое» и «Ч/Б» на превью",
            JSON.stringify(nt.tiles) === '["Выкл","Лёгкое","Среднее","Сильное"]' && nt.drawn === 4 && cs.values.noise === "light" && cs.values.color === "bw" && cs.shown && cs.dirty
            && JSON.stringify(cs.tiles) === '["Оригинал","Авто","Контраст+","Ч/Б","Тепло"]', JSON.stringify({ nt, cs }));
          await srun(`document.querySelector(".edit-save").click(); true`);
          await afterSave(60);
          const gray = await run(`(async () => { const riga = atlasGalleryRoots()[0].items.find((i) => i.name === "20240101 Рига"), f = riga.items.find((i) => i.name === "r.jpg");
            const b = await createImageBitmap(f.data), c = Object.assign(document.createElement("canvas"), { width: b.width, height: b.height }), x = c.getContext("2d"); x.drawImage(b, 0, 0);
            const pts = [[0.5, 0.25], [0.5, 0.75]].map(([u, v]) => [...x.getImageData(Math.floor(b.width * u), Math.floor(b.height * v), 1, 1).data.slice(0, 3)]);
            return { pts, gray: pts.every(([r, g, bl]) => Math.abs(r - g) <= 6 && Math.abs(g - bl) <= 6) }; })()`);
          check("правка: шум и цвет сохранены — снимок серый", gray.gray, JSON.stringify(gray));
          // у ролика правки нет — карандаш виден, но неактивен
          await srun(`document.querySelectorAll(".thumb")[1].click(); true`);
          await sleep(500);
          check("правка: у ролика карандаш неактивен", await srun(`document.querySelector(".edit-btn").disabled && document.querySelector(".edit-btn").title === "Ролики не правятся"`));
          // ИИ: «Фон» (RMBG-1.4) — плитки вариантов с маской нейросети; «Прозрачный» у JPEG — PNG рядом, снимок
          // не тронут. «3D-параллакс» (Depth Anything V2) — холст WebGL поверх снимка, ролик — рядом. Модели —
          // с CDN (≈ 70 МБ в первый раз); без сети — предупреждение, не ошибка
          const riga = `atlasGalleryRoots()[0].items.find((i) => i.name === "20240101 Рига")`;
          await srun(`document.querySelectorAll(".thumb")[0].click(); true`);
          await sleep(500);
          const before = await run(`(async () => [...new Uint8Array(await ${riga}.items.find((i) => i.name === "r.jpg").data.arrayBuffer())].join())()`);
          await srun(`document.querySelector(".edit-btn").click(); true`);
          for (let i = 0; i < 20 && !(await srun(`galleryEditor.state().open`)); i++) await sleep(300);
          await tool("Фон — нейросеть отделяет главное: размыть, заменить, убрать");
          for (let i = 0; i < 300 && (await srun(`document.querySelectorAll(".edit-tiles:not([hidden]) .edit-tile canvas").length`)) < 6
            && !/интернет/.test(await srun(`galleryEditor.state().note`)); i++) await sleep(500);
          const bt = await srun(`({ tiles: [...document.querySelectorAll(".edit-tiles:not([hidden]) .edit-tile")].map((b) => b.title), drawn: document.querySelectorAll(".edit-tiles:not([hidden]) canvas").length, note: galleryEditor.state().note })`);
          if (/интернет/.test(bt.note)) console.log("  ! ИИ: нейросеть не загрузилась (нет сети) — не проверено");
          else {
            await tile("Размыть");
            for (let i = 0; i < 60 && (await srun(`galleryEditor.state().values.bg !== "blur" || document.body.classList.contains("busy")`)); i++) await sleep(300);
            const bs = await srun(`galleryEditor.state()`);
            await gsend("Page.captureScreenshot", { format: "png" }).then((res) => fs.writeFileSync(path.join(OUT, "00-background.png"), Buffer.from(res.data, "base64")));
            await tile("Прозрачный");
            for (let i = 0; i < 60 && (await srun(`galleryEditor.state().values.bg !== "cut" || document.body.classList.contains("busy")`)); i++) await sleep(300);
            await srun(`document.querySelector(".edit-save").click(); true`);
            await afterSave(60);
            const cut = await run(`(async () => { const f = ${riga}.items.find((i) => i.name === "r без фона.png"), b = f && await createImageBitmap(f.data);
              const same = [...new Uint8Array(await ${riga}.items.find((i) => i.name === "r.jpg").data.arrayBuffer())].join() === ${JSON.stringify(before)};
              const r = { png: !!f, type: f && (await f.getFile()).type, size: b && [b.width, b.height], same };
              ${riga}.items.splice(${riga}.items.indexOf(f), 1); return r; })()`);
            check("ИИ: «Фон» — шесть плиток с маской нейросети, «Размыть» на превью; «Прозрачный» — PNG рядом, снимок не тронут",
              JSON.stringify(bt.tiles) === '["Как есть","Размыть","Белый","Чёрный","Ч/Б фон","Прозрачный"]' && bt.drawn === 6 && bs.shown && bs.dirty
              && cut.png && cut.same && cut.size?.[0] > 100, JSON.stringify({ bt, bs: { values: bs.values, shown: bs.shown, note: bs.note }, cut }));
            // 3D: кадр с глубиной на холсте WebGL, «Качели», запись ролика рядом
            await srun(`document.querySelector(".edit-btn").click(); true`);
            for (let i = 0; i < 20 && !(await srun(`galleryEditor.state().open`)); i++) await sleep(300);
            await tool("3D-параллакс — снимок оживает (нейросеть: глубина)");
            for (let i = 0; i < 300 && (await srun(`document.querySelector(".edit-3d").hidden`)) && !/не получилось/.test(await srun(`galleryEditor.state().note`)); i++) await sleep(500);
            await tool("Качели");
            await sleep(700);
            const d3 = await srun(`(() => { const v = document.querySelector(".edit-3d"), c = Object.assign(document.createElement("canvas"), { width: 8, height: 8 }), x = c.getContext("2d");
              x.drawImage(v, 0, 0, 8, 8); const px = x.getImageData(0, 0, 8, 8).data; let sum = 0; for (let i = 0; i < px.length; i += 4) sum += px[i] + px[i + 1] + px[i + 2];
              return { shown: !v.hidden, size: [v.width, v.height], lit: sum > 0, sway: [...document.querySelectorAll(".edit-3d-row .edit-tool")].find((b) => b.title === "Качели").classList.contains("on"),
                rec: !document.querySelector(".edit-3d-rec").disabled, note: galleryEditor.state().note }; })()`);
            await gsend("Page.captureScreenshot", { format: "png" }).then((res) => fs.writeFileSync(path.join(OUT, "00-3d.png"), Buffer.from(res.data, "base64")));
            await srun(`document.querySelector(".edit-3d-rec").click(); true`);
            for (let i = 0; i < 60 && !/Ролик (сохранён|не записался)/.test(await srun(`galleryEditor.state().note`)); i++) await sleep(500);
            const clip3 = await run(`(() => { const f = ${riga}.items.find((i) => / 3D[.](mp4|webm)$/.test(i.name)), r = f && { name: f.name, size: f.data.size };
              if (f) ${riga}.items.splice(${riga}.items.indexOf(f), 1); return r || null; })()`);
            const n3 = await srun(`galleryEditor.state().note`);
            await srun(`document.querySelector(".edit-end .edit-tool[title='Выйти из правки (Esc)']").click(); true`);
            await sleep(300);
            check("ИИ: «3D-параллакс» — глубина нейросети, снимок движется на холсте WebGL, ролик 8 с — рядом со снимком",
              d3.shown && d3.lit && d3.size[0] % 2 === 0 && d3.size[1] % 2 === 0 && d3.sway && d3.rec && clip3?.size > 1000 && /^r 3D[.](mp4|webm)$/.test(clip3.name) && /Ролик сохранён/.test(n3),
              JSON.stringify({ d3, clip3, n3 }));
          }
          // сведения о снимке (tools/info.js): дата, камера, место правятся — «Сохранить» пишет только EXIF,
          // сжатые точки те же; поля после этого показывают записанное; «Место» не разобрать — красная рамка
          await srun(`document.querySelectorAll(".thumb")[0].click(); true`);
          await sleep(500);
          const rigaFile = `atlasGalleryRoots()[0].items.find((i) => i.name === "20240101 Рига").items.find((i) => i.name === "r.jpg").data`;
          const scan = (b) => `(async () => { const u = [...new Uint8Array(await ${b}.arrayBuffer())]; return u.slice(u.findIndex((x, i) => x === 0xff && u[i + 1] === 0xda)).join(); })()`;
          const tail0 = await run(scan(rigaFile));
          await srun(`document.querySelector(".edit-btn").click(); true`);
          for (let i = 0; i < 20 && !(await srun(`galleryEditor.state().open`)); i++) await sleep(300);
          await tool("Сведения о снимке — дата, камера, место; в Избранное, удалить");
          for (let i = 0; i < 20 && !(await srun(`/r\\.jpg · .* · \\d+ × \\d+/.test(document.querySelector(".edit-info-file").textContent)`)); i++) await sleep(300);
          const typeIn = (n, v) => srun(`(() => { const i = document.querySelectorAll(".edit-info input")[${n}]; i.value = ${JSON.stringify(v)}; i.dispatchEvent(new Event("input")); return true; })()`);
          await typeIn(2, "где-то");
          const bad = await srun(`document.querySelectorAll(".edit-info input")[2].classList.contains("bad")`);
          await typeIn(0, "2022-03-04T05:06:07");
          await typeIn(1, "Тест Камера");
          await typeIn(2, "59,437 24,7536");
          const mi = await srun(`({ ...galleryEditor.state(), row: !document.querySelector(".edit-info").hidden, head: document.querySelector(".edit-info-file").textContent,
            bad: document.querySelectorAll(".edit-info input")[2].classList.contains("bad"), save: document.querySelector(".edit-save").disabled })`);
          await gsend("Page.captureScreenshot", { format: "png" }).then((res) => fs.writeFileSync(path.join(OUT, "00-info.png"), Buffer.from(res.data, "base64")));
          await srun(`document.querySelector(".edit-save").click(); true`);
          await afterSave(30);
          const ms = await run(`(async () => { const { readMeta } = await import("./tools/jpeg.js"); const b = ${rigaFile};
            return { meta: await readMeta(b), size: b.size }; })()`);
          ms.tail = (await run(scan(rigaFile))) === tail0;
          await srun(`document.querySelector(".edit-btn").click(); true`);
          for (let i = 0; i < 20 && !(await srun(`galleryEditor.state().open`)); i++) await sleep(300);
          for (let i = 0; i < 20 && !(await srun(`document.querySelectorAll(".edit-info input")[1].value`)); i++) await sleep(300);
          const mf = await srun(`[...document.querySelectorAll(".edit-info input")].map((i) => i.value)`);
          check("сведения: дата, камера, место правятся — записан только EXIF (сжатые точки те же), поля показывают записанное, неразборчивое место — красным",
            bad && !mi.bad && mi.row && /^r\.jpg · /.test(mi.head) && mi.dirty && !mi.save && mi.meta.date === "2022:03:04 05:06:07" && mi.meta.camera === "Тест Камера"
            && ms.tail && ms.meta.date === "2022:03:04 05:06:07" && ms.meta.camera === "Тест Камера" && Math.abs(ms.meta.gps?.[0] - 59.437) < 1e-5 && Math.abs(ms.meta.gps?.[1] - 24.7536) < 1e-5
            && mf[0] === "2022-03-04T05:06:07" && mf[1] === "Тест Камера" && mf[2] === "59.437000, 24.753600", JSON.stringify({ bad, mi, ms, mf }));
          // «В Избранное»: снимок там (копия от правки) — звезда жёлтая; щелчок убирает, ещё щелчок — снова там
          const favs = `(atlasGalleryRoots()[0].items.find((i) => i.name === "_Alboms")?.items.find((i) => i.name === "20240101 Рига-Albom")?.items.map((i) => i.name) || [])`;
          const starOn = `document.querySelector(".edit-info-acts .edit-tool").classList.contains("on")`;
          const f0 = { on: await srun(starOn), fav: await run(favs) };
          await srun(`document.querySelector(".edit-info-acts .edit-tool").click(); true`);
          for (let i = 0; i < 20 && (await srun(starOn)); i++) await sleep(300);
          const f1 = { on: await srun(starOn), fav: await run(favs) };
          await srun(`document.querySelector(".edit-info-acts .edit-tool").click(); true`);
          for (let i = 0; i < 20 && !(await srun(starOn)); i++) await sleep(300);
          const f2 = { on: await srun(starOn), fav: await run(favs) };
          check("сведения: звезда — в Избранное и обратно", f0.on && f0.fav.includes("r.jpg") && !f1.on && !f1.fav.includes("r.jpg") && f2.on && f2.fav.includes("r.jpg"), JSON.stringify({ f0, f1, f2 }));
          // «Удалить»: живое фото (снимок и ролик) — в «_Deleted» тем же путём, из ленты галереи и из альбома
          const n0 = { thumbs: await srun(`document.querySelectorAll(".thumb").length`), photos: (await run(as)).photos };
          await srun(`document.querySelectorAll(".edit-info-acts .edit-tool")[1].click(); true`);
          for (let i = 0; i < 20 && (await srun(`document.querySelectorAll(".thumb").length`)) === n0.thumbs; i++) await sleep(300);
          const del = await run(`(() => { const root = atlasGalleryRoots()[0], names = (d) => d?.items.map((i) => i.name) || null;
            const bin = root.items.find((i) => i.name === "_Deleted");
            return { riga: names(root.items.find((i) => i.name === "20240101 Рига")).filter((n) => !n.startsWith("[")), bin: names(bin?.items.find((i) => i.name === "20240101 Рига")),
              photos: ${as}.photos }; })()`);
          const g = await srun(`({ thumbs: document.querySelectorAll(".thumb").length, open: galleryEditor.state().open })`);
          check("сведения: «Удалить» — снимок и ролик живого фото в «_Deleted», из галереи и альбома убран",
            JSON.stringify(del.riga) === '["v.mp4","Рига.txt"]' && JSON.stringify(del.bin?.slice().sort()) === '["r.jpg","r.mov"]' && del.photos === n0.photos - 1 && g.thumbs === n0.thumbs - 1 && !g.open, JSON.stringify({ n0, del, g }));
          // вернуть как было — для проверок дальше (папки обойдутся заново, когда галерею закроют)
          await run(`(() => { const root = atlasGalleryRoots()[0], riga = root.items.find((i) => i.name === "20240101 Рига"), bin = root.items.find((i) => i.name === "_Deleted").items;
            const k = bin.findIndex((i) => i.name === "20240101 Рига"); riga.items.unshift(...bin[k].items); bin.splice(k, 1); atlasGalleryRescan(); return true; })()`);
          // ×2 (tools/upscale.js, нейросеть с CDN): полоса 300×30 — два куска по ширине → 600×60, цвет тот же
          const up = await srun(`(async () => { try { const { upscale } = await import("./tools/upscale.js");
            const c = Object.assign(document.createElement("canvas"), { width: 300, height: 30 }), x = c.getContext("2d"); x.fillStyle = "#c63"; x.fillRect(0, 0, 300, 30);
            const o = await upscale(c), px = [...o.getContext("2d").getImageData(400, 30, 1, 1).data];
            return { size: [o.width, o.height], px }; } catch (e) { return { err: e.message }; } })()`);
          if (up.err && /интернет/.test(up.err)) console.log("  ! ×2: нейросеть не загрузилась (нет сети) — не проверено");
          else check("×2: нейросеть увеличивает снимок вдвое кусками (300×30 → 600×60, цвет тот же)",
            up.size?.[0] === 600 && up.size[1] === 60 && Math.abs(up.px[0] - 0xcc) < 30 && Math.abs(up.px[1] - 0x66) < 30 && Math.abs(up.px[2] - 0x33) < 30, JSON.stringify(up));
          await srun(`window.close(); true`);
          sws.close();
          // галерея закрыта — папки обходятся заново (вернули r.jpg и r.mov)
          await sleep(1000);
          for (let i = 0; i < 40 && ((await run(`${as}.busy`)) || (await run(`${as}.photos`)) < n0.photos); i++) await sleep(500);
        }
      }
      await run(exitMode);
      await run(closeLayers);

      // повторы: вторая папка «Диск D» — копия ролика v.mp4 из «Риги» и два похожих снимка (одна секунда съёмки
      // в EXIF, второй — уменьшенный); 0–3.jpg первой папки — одинаковые файлы (8×8), копия в «Избранном» не в счёте.
      // Оставить — из альбома, где снимков больше; лишнее — в «[Повторы]» тем же путём
      await run(`(async () => { const { file, folder } = testFs;
        const shot = async (w) => {
          const c = new OffscreenCanvas(w, w * 3 / 4), x = c.getContext("2d");
          x.fillStyle = "#fa3"; x.fillRect(0, 0, w, w * 3 / 4); x.fillStyle = "#236"; x.beginPath(); x.arc(w * 0.3, w * 0.3, w * 0.2, 0, 7); x.fill(); x.fillRect(w * 0.6, w * 0.1, w * 0.3, w * 0.55);
          const b = new Uint8Array(await (await c.convertToBlob({ type: "image/jpeg" })).arrayBuffer());
          // EXIF: IFD0 → Exif IFD → DateTimeOriginal
          const t = new Uint8Array(64), v = new DataView(t.buffer);
          t.set([0x49, 0x49, 0x2a, 0]); v.setUint32(4, 8, true);
          v.setUint16(8, 1, true); v.setUint16(10, 0x8769, true); v.setUint16(12, 4, true); v.setUint32(14, 1, true); v.setUint32(18, 26, true);
          v.setUint16(26, 1, true); v.setUint16(28, 0x9003, true); v.setUint16(30, 2, true); v.setUint32(32, 20, true); v.setUint32(36, 44, true);
          t.set(new TextEncoder().encode("2024:03:01 12:00:00"), 44);
          const app = new Uint8Array(74); app.set([0xff, 0xe1, 0, 72, 0x45, 0x78, 0x69, 0x66, 0, 0]); app.set(t, 10);
          return new Blob([b.slice(0, 2), app, b.slice(2)], { type: "image/jpeg" });
        };
        const v = atlasGalleryRoots()[0].items.find((i) => i.name === "20240101 Рига").items.find((i) => i.name === "v.mp4");
        const s1 = await shot(400), s2 = await shot(200);
        window.showDirectoryPicker = async () => folder("Диск D", [folder("20240101 Рига", [file("v.mp4", v.data)]), folder("20240102 Копия", [file("v.mp4", v.data)]),
          folder("20240301 Похожие", [file("s1.jpg", s1), file("s2.jpg", s2)])]);
        return true; })()`);
      const before = await run(`${as}.albums`);
      await run(gear);
      await sleep(600);
      await run(`atlas.modules().find((m) => m.id === "content/albums").pickFolder(); true`);
      for (let i = 0; i < 30 && !(await run(`${as}.albums === ${before + 3} && !${as}.busy`)); i++) await sleep(500);
      await run(gear);
      await run(openLayers("content/albums"));
      await sleep(600);
      // дубликаты (Грегори 2026-11-27: «Дубликаты нужно искать в указаной папке (в окне все папки) во всех папках»):
      // среди папок — во всех, в папке — в ней
      const dupBtn = `document.querySelector('[data-panel="albums"] .panel-head .panel-btn[title="Найти дубликаты снимков"]')`;
      const dupHome = await run(`(() => { const b = document.querySelector('[data-panel="albums"] .panel-head .panel-btn[title="Найти дубликаты снимков во всех папках"]'); return !!b && !b.hidden; })()`);
      const openDir = (name) => `[...document.querySelectorAll(".panel:not([hidden]) .home-row")].find((b) => b.firstChild.textContent.startsWith(${JSON.stringify(name + " — ")})).click()`;
      await run(`${openDir("Диск D")}; true`);
      await sleep(400);
      check("повторы: кнопка в шапке — в своей папке (в ней), в списке папок — во всех папках", dupHome && (await run(`!!${dupBtn} && !${dupBtn}.hidden`)));
      const hs = await run(`[...document.querySelectorAll('[data-panel="albums"] .panel-head svg')].filter((x) => x.getBoundingClientRect().width).map((x) => Math.round(x.getBoundingClientRect().width))`);
      check("шапка окна: значки крупные — значок окна как в строках списка, в кнопках почти во всю кнопку", hs[0] === 24 && hs.slice(1).every((w) => w === 30), JSON.stringify(hs));
      // стрелка «К альбомам» нажимается и пока идёт поиск (Грегори 2026-11-26: «не позволяет из него выйти»)
      await run(`${dupBtn}.click(); true`);
      const dExit = await run(`(async () => { const b = document.querySelector('[data-panel="albums"] .pb-bar .pb-btn'); await new Promise((r) => setTimeout(r, 30)); b.click();
        await new Promise((r) => setTimeout(r, 200)); return { view: ${as}.dups.view, title: document.querySelector('[data-panel="albums"] .panel-title').textContent }; })()`);
      check("повторы: «К альбомам» — назад в папку", !dExit.view && dExit.title === "Диск D", JSON.stringify(dExit));
      await run(`${dupBtn}.click(); true`);
      for (let i = 0; i < 40 && !(await run(`${as}.dups && !${as}.dups.busy`)); i++) await sleep(500);
      const dv = await run(`({ ...${as}.dups, title: document.querySelector('[data-panel="albums"] .panel-title').textContent,
        icon: document.querySelector('[data-panel="albums"] .panel-title path').getAttribute("d").startsWith("M18 13v7"), rows: [...document.querySelectorAll(".al-dup")].map((r) => r.children.length),
        keep: document.querySelectorAll(".al-dup-cell.keep").length, all: document.querySelector(".al-dup-all")?.textContent, where: [...document.querySelectorAll(".al-dup-where")].map((w) => w.textContent) })`);
      check("повторы: в папке «Диск D» — только её копии (ролик в двух альбомах) и похожие снимки, в каждой группе один «оставить»",
        dv.view && dv.title === "Дубликаты: Диск D" && dv.icon && dv.same === 1 && dv.like === 1 && JSON.stringify(dv.rows) === "[2,2]" && dv.keep === 2 && dv.all === "Убрать лишние копии (1)", JSON.stringify(dv));
      await sleep(800);
      await shot("99-dups");
      // в шапке — ссылки на разделы; у папок — «скопировать полный путь»: где лежит своя папка, спрашивается
      // один раз (вставили папку выше — имя дописывается), путь — с обратными косыми, как в Проводнике
      const links = await run(`(async () => { const l = [...document.querySelectorAll(".al-dup-link")]; const b = document.querySelector('[data-panel="albums"] .panel-body');
        l[1].click(); await new Promise((r) => setTimeout(r, 900));
        const head = [...document.querySelectorAll(".al-dup-title")][1].getBoundingClientRect().top - document.querySelector(".al-dup-links").getBoundingClientRect().bottom;
        return { names: l.map((x) => x.textContent), top: b.scrollTop, head }; })()`);
      const copied = await run(`(async () => { const asked = []; window.prompt = (q) => { asked.push(q); return "E:/Архив/"; };
        let got = null; Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: async (t) => { got = t; } } });
        // с локальным сервером (--only=…,core/local) папку проверяют на диске — выдуманный «E:\Архив» здесь «есть»
        const f0 = window.fetch; window.fetch = (u, o) => (String(u).startsWith("__list") ? Promise.resolve(new Response("[]")) : f0(u, o));
        const btns = [...document.querySelectorAll(".al-dup-folder .pb-btn")].filter((b) => b.title.startsWith("Скопировать"));
        btns[0].click(); await new Promise((r) => setTimeout(r, 300)); const first = got;
        btns[1].click(); await new Promise((r) => setTimeout(r, 300)); window.fetch = f0;
        return { first, second: got, asked: asked.length, title: btns[0].title }; })()`);
      check("повторы: в шапке ссылки на разделы, у папок — копировать полный путь (папку на диске спрашивают один раз)",
        JSON.stringify(links.names) === '["Одинаковые (1)","Похожие (1)"]' && links.top > 0 && links.head > -30 && links.head < 400
        && copied.asked === 1 && /^E:\\Архив\\Диск D\\20240101 Рига$/.test(copied.first) && /^E:\\Архив\\Диск D\\20240102 Копия$/.test(copied.second) && copied.title === "Скопировать полный путь к папке"
        && (await run(`!document.querySelector('[data-panel="albums"] .panel-head .panel-btn[title="Найти дубликаты снимков"] path').getAttribute("d").startsWith("M16 1H4")`)),
        JSON.stringify({ links, copied }));
      const tree = `const tree = (d, pre = "") => d.items.flatMap((i) => (i.kind === "directory" ? tree(i, pre + i.name + "/") : [pre + i.name]));`;
      await run(`[...document.querySelectorAll(".al-dup-cell")].find((c) => /Копия.*v[.]mp4/.test(c.querySelector(".al-cell").title)).querySelector(".al-dup-out").click(); true`);
      for (let i = 0; i < 20 && (await run(`${as}.dups.same`)) !== 0; i++) await sleep(300);
      const d1 = await run(`(() => { ${tree} return { d: tree(atlasGalleryRoots()[1]), same: ${as}.dups.same }; })()`);
      check("повторы: «Убрать» переносит копию в «[Повторы]» тем же путём",
        JSON.stringify(d1.d) === JSON.stringify(["20240101 Рига/v.mp4", "20240301 Похожие/s1.jpg", "20240301 Похожие/s2.jpg", "[Повторы]/20240102 Копия/v.mp4"]) && d1.same === 0, JSON.stringify(d1));
      // папка «Фото» — свои дубликаты: четыре одинаковых снимка поездки
      await run(`document.querySelector('[data-panel="albums"] .pb-bar .pb-btn').click(); true`);
      await sleep(300);
      await run(`[...document.querySelectorAll('[data-panel="albums"] .pb-bar .pb-btn')].find((b) => b.title === "Все папки").click(); true`);
      await sleep(300);
      await run(`${openDir("Фото")}; true`);
      await sleep(300);
      await run(`${dupBtn}.click(); true`);
      for (let i = 0; i < 40 && !(await run(`${as}.dups && ${as}.dups.same === 1 && !${as}.dups.busy`)); i++) await sleep(500);
      await run(`window.confirm = () => true; document.querySelector(".al-dup-all").click(); true`);
      for (let i = 0; i < 20 && (await run(`${as}.dups.same`)); i++) await sleep(300);
      const d2 = await run(`(() => { ${tree} const all = tree(atlasGalleryRoots()[0]); return { moved: all.filter((f) => f.startsWith("[Повторы]/")), jpgs: all.filter((f) => !f.includes("[") && /[0-9][.]jpg$/.test(f)),
        ...${as}.dups, facts: document.querySelector(".al-facts").textContent, photos: ${as}.photos }; })()`);
      const trip = "20230625-0716 (Travel) Испания";
      check("повторы: «Убрать лишние копии» — остался один снимок из альбома, где снимков больше, похожие — на месте",
        JSON.stringify(d2.moved) === JSON.stringify([`[Повторы]/${trip}/0.jpg`, `[Повторы]/${trip}/20230625 Таллин/2.jpg`, `[Повторы]/${trip}/20230626 Варшава/3.jpg`])
        && JSON.stringify(d2.jpgs) === JSON.stringify([`${trip}/20230625 Таллин/1.jpg`, "_Alboms/Испания любимое/1.jpg"]) && d2.same === 0 && d2.like === 0 && d2.facts === "Одинаковых файлов нет",
        JSON.stringify(d2));
      await run(exitMode);
      await run(closeLayers);
      await run(gear);
      await sleep(600);
      // «Убрать папку» — крестиком в строке папки в списке альбомов (Грегори 2026-11-11), с вопросом
      await run(openLayers("content/albums"));
      for (let i = 0; i < 20 && !(await run(`!!document.querySelector(".panel:not([hidden]) .home-line")`)); i++) await sleep(300);
      const rowsBefore = await run(`[...document.querySelectorAll(".panel:not([hidden]) .home-line .tr-row-title")].map((t) => t.textContent)`);
      const xTitle = await run(`(() => { let asked = ""; window.confirm = (q) => { asked = q; return true; };
        const line = [...document.querySelectorAll(".panel:not([hidden]) .home-line")].find((l) => l.textContent.includes("Диск D"));
        const x = line.querySelector(".search-delete"); const t = x.title; x.click(); return { t, asked }; })()`);
      for (let i = 0; i < 20 && (await run(`${as}.busy || ${as}.albums !== ${before}`)); i++) await sleep(500);
      const rowsAfter = await run(`[...document.querySelectorAll(".panel:not([hidden]) .home-line .tr-row-title")].map((t) => t.textContent)`);
      // в строке папки — что нашёл обход (Грегори 2026-11-24: папка добавлена, а «Альбомов пока нет» без объяснений)
      check("альбомы: своя папка — строкой в списке со счётом альбомов и снимков, крестик «Убрать папку» с вопросом убирает её",
        rowsBefore.some((t) => /^Диск D — альбомов \d+, снимков \d+$/.test(t)) && xTitle.t === "Убрать папку «Диск D»" && /Снимки на диске останутся/.test(xTitle.asked)
        && !rowsAfter.some((t) => t.startsWith("Диск D")) && rowsAfter.length === rowsBefore.length - 1,
        JSON.stringify({ rowsBefore, xTitle, rowsAfter }));
      // папки галереи телефона — альбомы «Моих альбомов» (Грегори 2026-11-24: «показывать», приложение 1.9):
      // без доступа — строка «Показать снимки телефона», с доступом — только папка камеры (Грегори 2026-12-20), место — из EXIF
      // через приложение; в «Телефоне» — страны (Грегори 2026-12-21), страна открывает свои снимки сразу, стрелка — к странам
      const alm = `atlas.modules().find((m) => m.id === "content/albums")`;
      await run(`(() => { window.AtlasPhotos = { a: "none", access() { return this.a; }, ask() { this.a = "all"; setTimeout(() => dispatchEvent(new Event("atlas-photos-changed"))); }, list: () => "[]",
        all: () => JSON.stringify([{ id: "img:21", name: "a.jpg", video: false, at: Date.UTC(2026, 5, 1), folder: "Camera" }, { id: "img:22", name: "b.jpg", video: false, at: Date.UTC(2026, 5, 2), folder: "Camera" },
          { id: "vid:23", name: "c.mp4", video: true, at: Date.UTC(2026, 5, 3), folder: "WhatsApp Video" }, { id: "img:24", name: "d.jpg", video: false, at: Date.UTC(2026, 5, 4), folder: "Download" }]),
        place: (id) => (id === "img:21" ? "59.437,24.7536" : "") }; return true; })()`);
      for (let i = 0; i < 40 && (await run(`${alm}.stats().busy`)); i++) await sleep(300);
      const pa1 = await run(`${alm}.column.items().filter((i) => i.id === "#phone").map((i) => i.title)`);
      await run(`AtlasPhotos.ask(); true`); // то же, что строка «Показать снимки телефона»
      for (let i = 0; i < 40 && !(await run(`${alm}.stats().phone.length === 2 && !${alm}.stats().busy`)); i++) await sleep(300);
      const pa2 = await run(`(() => { const c = ${alm}.column, root = c.items().find((i) => i.id === "#root:Телефон")?.title;
        c.choose("#root:Телефон", atlas.ctx); const lands = c.items().map((i) => i.title).sort();
        c.choose("Эстония", atlas.ctx); const open = ${alm}.stats().open;
        document.querySelector('.panel:not([hidden]) .pb-btn[title="Страны: Телефон"]')?.click();
        const back = c.items().map((i) => i.title).sort().join() === lands.join();
        return { phone: ${alm}.stats().phone, row: c.items().some((i) => i.id === "#phone"), root, lands, open, back }; })()`);
      await run(`delete window.AtlasPhotos; dispatchEvent(new Event("atlas-photos-changed")); true`);
      for (let i = 0; i < 40 && (await run(`${alm}.stats().phone.length || ${alm}.stats().busy`)); i++) await sleep(300);
      await run(`${alm}.column.close(); true`);
      check("приложение: «Телефон» — только папка камеры, по странам; страна открывается сразу; без доступа — строка «Показать снимки телефона»",
        pa1.join() === "Показать снимки телефона" && pa2.phone.join() === "Без страны:1,Эстония:1:место" && !pa2.row && pa2.root === "Телефон — снимков 2" && pa2.lands.join() === "Без страны (1),Эстония (1)" && pa2.open === "Эстония" && pa2.back, JSON.stringify({ pa1, pa2 }));
      await run(closeLayers);
      await run(gear);
      await sleep(600);
      await run(gear);
      await sleep(600);
      await run(`atlas.modules().find((m) => m.id === "content/albums").forgetFolder(atlasGalleryRoots()[0].name); true`);
      for (let i = 0; i < 20 && (await run(`${as}.groups`)); i++) await sleep(500);
      await run(gear);
      await sleep(300);

      // трек в папке со снимками (выдуманный, Пирита): «Поход» — снимок без места и walk.gpx, «Только трек» —
      // папка с одним GPX, тоже альбом. Место альбома — из трека, в шапке — «Трек «…»» и раздел «Трек»; трек открывается
      // в «Моих треках», там — «Альбом «…»»; стрелки — всегда к своему списку (Грегори 2026-11-28: «Не надо назад. Не надо
      // учитывать откуда зашли»); правка пишется в файл, исходник — в «[Originals]»
      if (mods.some((m) => m.id === "content/tracks")) {
        const walk = (name, lat) => `<?xml version="1.0"?><gpx xmlns="http://www.topografix.com/GPX/1/1" version="1.1" creator="test"><metadata><name>${name}</name></metadata><trk><trkseg>${
          Array.from({ length: 21 }, (_, i) => `<trkpt lat="${lat}" lon="${(24.83 + i * 0.000585).toFixed(6)}"><ele>5</ele><time>${new Date(Date.UTC(2024, 4, 5, 9, 0, i * 10)).toISOString()}</time></trkpt>`).join("")}</trkseg></trk></gpx>`;
        await run(`(async () => { const { file, folder } = testFs, gpx = (n, x) => file(n, new Blob([x]));
          const d = new Date(Date.UTC(2024, 4, 5, 9, 1, 40)), two = (n) => String(n).padStart(2, "0");
          const wall = d.getFullYear() + ":" + two(d.getMonth() + 1) + ":" + two(d.getDate()) + " " + two(d.getHours()) + ":" + two(d.getMinutes()) + ":" + two(d.getSeconds());
          const base = await new Promise((r) => { const c = Object.assign(document.createElement("canvas"), { width: 8, height: 8 }); c.toBlob(r, "image/jpeg"); });
          const shot = await (await import("./tools/jpeg.js")).setMeta(base, { date: wall });
          window.showDirectoryPicker = async () => folder("Треки", [folder("20240505 Поход", [file("p.jpg", shot), gpx("walk.gpx", ${JSON.stringify(walk("Поход у моря", 59.47))})]),
            folder("20240506 Только трек", [gpx("solo.gpx", ${JSON.stringify(walk("Один трек", 59.48))})])]);
          return true; })()`);
        await run(gear);
        await sleep(600);
        await run(`atlas.modules().find((m) => m.id === "content/albums").pickFolder(); true`);
        for (let i = 0; i < 30 && !(await run(`${as}.tracks === 2 && !${as}.busy`)); i++) await sleep(500);
        await run(gear);
        const am = `atlas.modules().find((m) => m.id === "content/albums")`, ts = `atlas.modules().find((m) => m.id === "content/tracks")`;
        await run(`${am}.openFirst("Поход")`);
        await sleep(800);
        const g1 = await run(`({ ...${as}, facts: document.querySelector(".al-facts").textContent, btn: document.querySelector(".al-track")?.title,
          rows: [...document.querySelectorAll(".al-track-link")].map((b) => b.textContent),
          lines: atlas.map.getSource("albums-tracks")?.serialize().data.features.length,
          path: document.querySelector('[data-panel="albums"] .al-path-text')?.textContent || "", copy: !!document.querySelector('[data-panel="albums"] .al-path button') })`);
        check("альбомы: GPX в папке — альбом и без снимков, на карте — только его линия, в шапке «Трек «walk»» и раздел «Трек»; полный путь папки с кнопкой копирования",
          g1.tracks === 2 && g1.open === "Поход" && /^1 фото · 1 трек/.test(g1.facts) && g1.btn === "Трек «walk»" && JSON.stringify(g1.rows) === '["walk"]' && g1.lines === 1
          && /Треки.*20240505 Поход/.test(g1.path) && g1.copy, JSON.stringify(g1));
        await run(`document.querySelector(".al-track").click(); true`);
        await sleep(1200);
        const tbar = `[...document.querySelectorAll('[data-panel="tracks"] .pb-bar .pb-btn')].map((b) => b.title || b.dataset.tip || "")`;
        const g2 = await run(`({ ...${ts}.stats(), panel: !document.querySelector('[data-panel="tracks"]').hidden, albums: !document.querySelector('[data-panel="albums"]').hidden, bar: ${tbar},
          links: [...document.querySelectorAll('[data-panel="tracks"] .tk-album-link')].map((b) => b.textContent), path: document.querySelector('[data-panel="tracks"] .al-path-text')?.textContent || "" })`);
        check("треки: «Трек «…»» — трек альбома в «Моих треках», стрелка — ко всем трекам, рядом «Альбом «Поход»», без «Удалить»; раздел «Альбом» со ссылкой, полный путь",
          g2.panel && !g2.albums && g2.open === "Поход у моря" && g2.bar[0] === "Ко всем трекам" && g2.bar[1] === "Альбом «Поход»" && !g2.bar.some((t) => /^Удалить/.test(t)) && g2.tracks === 0 && g2.albumTracks === 2
          && g2.links.length === 1 && g2.links[0].includes("Поход") && /Треки.*20240505 Поход.*walk\.gpx/.test(g2.path), JSON.stringify(g2));
        // фото на треке по времени: снимок 09:01:40 — посередине трека (точка 10 из 20): кружок на карте,
        // чёрточка на графике, лента «Фото на треке» под графиком; щелчок — снимок выбран, белая точка на треке
        for (let i = 0; i < 20 && !(await run(`!!document.querySelector(".tk-photo")`)); i++) await sleep(500);
        const ph = await run(`(() => { const f = atlas.map.getSource("tracks-photos")?.serialize().data.features || [];
          const cell = document.querySelector(".tk-photo"); cell?.click();
          return { cells: document.querySelectorAll(".tk-photo").length, head: [...document.querySelectorAll('[data-panel="tracks"] .tk-section')].map((e) => e.textContent).find((t) => /^Фото/.test(t)),
            time: cell?.querySelector(".tk-photo-time")?.textContent, marks: document.querySelectorAll(".tk-photo-mark").length, n: f.length, lon: f[0]?.geometry.coordinates[0],
            on: cell?.classList.contains("on"), here: atlas.map.getSource("tracks-ends").serialize().data.features.some((x) => x.properties.kind === "here") }; })()`);
        check("треки: фото на треке по времени — кружок посередине трека, чёрточка на графике, лента «Фото на треке», щелчок выбирает",
          ph.cells === 1 && ph.head === "Фото на треке · 1" && ph.n === 1 && Math.abs(ph.lon - (24.83 + 10 * 0.000585)) < 0.0002 && ph.marks >= 1 && ph.on && ph.here
          && ph.time === new Date(Date.UTC(2024, 4, 5, 9, 1, 40)).toLocaleTimeString("ru", { hour: "2-digit", minute: "2-digit" }), JSON.stringify(ph));
        await run(`document.querySelector(".tk-photos").scrollIntoView({ block: "center" }); true`);
        await shot("99c-track-photos");
        await run(`(() => { const n = document.querySelector(".tk-name"); n.value = "Поход к маяку"; n.dispatchEvent(new Event("change")); return true; })()`);
        await sleep(1200);
        const walkDir = `atlasGalleryRoots().find((d) => d.name === "Треки").items.find((i) => i.name === "20240505 Поход")`;
        const g3 = await run(`(async () => { const d = ${walkDir}, orig = d.items.find((i) => i.name === "[Originals]")?.items.find((i) => i.name === "walk.gpx");
          return { now: await d.items.find((i) => i.name === "walk.gpx").data.text(), orig: orig && await orig.data.text(),
            back: !!document.querySelector('[data-panel="tracks"] .tk-revert, [data-panel="tracks"] [title^="Вернуть"]') }; })()`);
        check("треки: правка трека альбома — в его файл, исходник — в «[Originals]»",
          g3.now.includes("<name>Поход к маяку</name>") && g3.orig?.includes("<name>Поход у моря</name>"), JSON.stringify({ ...g3, now: g3.now.slice(0, 300) }));
        await run(`[...document.querySelectorAll('[data-panel="tracks"] .pb-bar .pb-btn')].find((b) => (b.title || b.dataset.tip) === "Альбом «Поход»").click(); true`);
        await sleep(1000);
        const g4 = await run(`({ ...${as}, panel: !document.querySelector('[data-panel="albums"]').hidden, tracks: !document.querySelector('[data-panel="tracks"]').hidden, here: location.protocol,
          back: document.querySelector('[data-panel="albums"] .pb-bar .pb-btn')?.title })`);
        // смена панелей не сдвигает историю браузера (раньше «альбом → трек → альбом» уводило со страницы)
        await run(exitMode);
        await sleep(500);
        g4.after = await run(`location.protocol`);
        check("треки: «Альбом «Поход»» — альбом трека, в нём стрелка — к альбомам, как всегда; страница на месте",
          g4.panel && !g4.tracks && g4.open === "Поход" && /^К альбомам/.test(g4.back) && g4.here === "http:" && g4.after === "http:", JSON.stringify(g4));
        await run(exitMode);
        await run(closeLayers);
        // в «Моих треках» — раздел «Из альбомов» с названием альбома, кнопка «Альбом «…»»
        await run(openLayers("content/tracks"));
        await sleep(600);
        await run(`${itemFor("Все треки (2)")}?.click(); true`);
        await sleep(800);
        const g5 = await run(`({ head: document.querySelector('[data-panel="tracks"] .tk-section')?.textContent,
          rows: [...document.querySelectorAll('[data-panel="tracks"] .tk-album-row')].map((r) => r.textContent) })`);
        await run(`[...document.querySelectorAll('[data-panel="tracks"] .tk-album-row')].find((r) => r.textContent.includes("Один трек")).click(); true`);
        await sleep(800);
        g5.bar = await run(tbar);
        await run(`[...document.querySelectorAll('[data-panel="tracks"] .pb-bar .pb-btn')].find((b) => (b.title || b.dataset.tip) === "Альбом «Только трек»")?.click(); true`);
        await sleep(1000);
        g5.album = await run(`({ open: ${as}.open, back: document.querySelector('[data-panel="albums"] .pb-bar .pb-btn')?.title })`);
        check("треки: «Из альбомов» — треки папок со снимками, у трека — «Альбом «…»», он открывается, в нём — стрелка к альбомам",
          g5.head === "Из альбомов" && g5.rows.length === 2 && g5.rows.some((r) => r.includes("Поход к маяку") && r.includes("Поход")) && g5.bar[0] === "Ко всем трекам" && g5.bar[1] === "Альбом «Только трек»"
          && g5.album.open === "Только трек" && /^К альбомам/.test(g5.album.back), JSON.stringify(g5));
        await run(exitMode);
        await run(closeLayers);
        await run(gear);
        await sleep(600);
        await run(`atlas.modules().find((m) => m.id === "content/albums").forgetFolder(atlasGalleryRoots()[0].name); true`);
        for (let i = 0; i < 20 && (await run(`${as}.tracks`)); i++) await sleep(500);
        await run(gear);
        await sleep(300);
      }
    }
  }
}
