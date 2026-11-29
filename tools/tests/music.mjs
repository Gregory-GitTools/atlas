// Проверки «Музыки» и «Плеера Atlas» — часть tools/test.mjs (общие помощники приходят оттуда)
export default async function ({ PHONE, back, check, closeLayers, closePlayerDrum, exitMode, files, items, mods, playerKey, run, search, shot, sleep, want }) {
  // музыка: выдуманные песни (тишина) — папка (компьютер) и выбранный файл (везде). mp3 с тегами ID3 (название,
  // исполнитель в UTF-16, обложка), wav — по имени «Исполнитель - Название» и cover.jpg рядом; оба плеера
  // (APlayer, Amplitude) показывают все песни, «Найти песню» прячет неподходящие, крестик — пауза и закрыть
  if (want("content/music") && mods.some((m) => m.id === "content/music")) {
    const mu = `atlas.modules().find((m) => m.id === "content/music")`;
    await run(`(async () => {
      localStorage.removeItem("atlas-music-player");
      const wav = (() => { const n = 4000, b = new DataView(new ArrayBuffer(44 + n)), str = (o, t) => [...t].forEach((c, i) => b.setUint8(o + i, c.charCodeAt(0)));
        str(0, "RIFF"); b.setUint32(4, 36 + n, true); str(8, "WAVEfmt "); b.setUint32(16, 16, true); b.setUint16(20, 1, true); b.setUint16(22, 1, true);
        b.setUint32(24, 8000, true); b.setUint32(28, 8000, true); b.setUint16(32, 1, true); b.setUint16(34, 8, true); str(36, "data"); b.setUint32(40, n, true);
        for (let i = 0; i < n; i++) b.setUint8(44 + i, 128); return new Uint8Array(b.buffer); })();
      const jpg = new Uint8Array(await (await new Promise((r) => { const c = Object.assign(document.createElement("canvas"), { width: 32, height: 32 }); const x = c.getContext("2d"); x.fillStyle = "#c33"; x.fillRect(0, 0, 32, 32); c.toBlob(r, "image/jpeg"); })).arrayBuffer());
      const u8 = (t) => new TextEncoder().encode(t), u16 = (t) => { const a = [0xff, 0xfe]; for (const c of t) { const k = c.charCodeAt(0); a.push(k & 255, k >> 8); } return a; };
      const frame = (id, body) => [...u8(id), body.length >> 24 & 255, body.length >> 16 & 255, body.length >> 8 & 255, body.length & 255, 0, 0, ...body];
      const frames = [...frame("TIT2", [3, ...u8("Песня")]), ...frame("TPE1", [1, ...u16("Певец"), 0, 0]), ...frame("APIC", [0, ...u8("image/jpeg"), 0, 3, 0, ...jpg])];
      const z = frames.length, mp3 = new Uint8Array([...u8("ID3"), 3, 0, 0, z >> 21 & 127, z >> 14 & 127, z >> 7 & 127, z & 127, ...frames, ...wav]);
      const file = (name, data, type) => ({ kind: "file", name, getFile: async () => new File([data], name, { type }) });
      const folder = (name, items) => ({ kind: "directory", name, async *entries() { for (const i of items) yield [i.name, i]; },
        isSameEntry: async (o) => o?.name === name, queryPermission: async () => "granted", requestPermission: async () => "granted" });
      window.showDirectoryPicker = async () => folder("Песни", [file("02.mp3", mp3, "audio/mpeg"), file("01 Ансамбль - Тишина.wav", wav, "audio/wav"),
        file("cover.jpg", jpg, "image/jpeg"), file(".скрыто.mp3", wav, "audio/mpeg"), folder("_служебное", [file("x.wav", wav, "audio/wav")])]);
      window.testMusic = () => new File([wav], "Группа - Третья.wav", { type: "audio/wav" });
      return true; })()`);
    // «Музыка» — не в разделах, а кнопками «APlayer» и «Amplitude» в барабане плееров
    const muDrum = await run(`[...document.querySelectorAll(".wheel-content .layers-circle")].some((b) => b.dataset.key === "content/music")`);
    // поиск закрыт — окно «Музыки» (слева под строкой поиска) всё равно видно: выбор плеера открывает поиск
    await run(exitMode);
    await sleep(300);
    await run(playerKey("player/aplayer"));
    await sleep(400);
    const muSeen = await run(`document.querySelector('[data-panel="music"]').offsetHeight > 0 && !document.body.classList.contains("search-hidden")`);
    const muFolders = await run(`import("./core/modules.js").then((m) => "showDirectoryPicker" in window && !m.isMobile())`);
    const muRows = await run(`[...document.querySelectorAll('[data-panel="music"] .home-row .tr-row-title')].map((t) => t.textContent)`);
    const muAdd = await run(`(() => { const b = document.querySelector('[data-panel="music"] .panel-btn[title="Добавить папку с музыкой…"]'); return !!b && !b.hidden; })()`);
    if (!PHONE) await run(`document.querySelector('[data-panel="music"] .panel-btn[title="Добавить папку с музыкой…"]').click(); true`);
    await sleep(600);
    await run(`(() => { const i = document.querySelector('input[type=file][accept^="audio"]'), dt = new DataTransfer(); dt.items.add(testMusic()); i.files = dt.files; i.dispatchEvent(new Event("change")); return true; })()`);
    // телефон: «Выбрать папку…» — в приложении сперва AtlasApp.pickFolder() (WebView папку от файлов не отличает),
    // пути песен — из atlasPickedPaths (у файлов приложения webkitRelativePath нет); обложка — cover.jpg той же папки
    let muDir = { asked: 1 };
    if (PHONE) muDir = await run(`(async () => { let asked = 0; window.AtlasApp = { pickFolder: () => asked++ };
      const i = document.querySelector('input[type=file][webkitdirectory]'); i.click = () => {};
      const row = [...document.querySelectorAll('[data-panel="music"] .home-row')].find((r) => r.textContent.includes("Выбрать папку"));
      if (row) row.click(); else (await import("./core/picked-path.js")).pickFolder(i); // в проверке телефона доступ к папкам бывает
      delete window.AtlasApp;
      const dt = new DataTransfer(), t = testMusic();
      dt.items.add(new File([t], "01 Ансамбль - Тишина.wav", { type: "audio/wav" })); dt.items.add(new File([t], "Заметки.txt", { type: "text/plain" }));
      dt.items.add(new File([new Uint8Array([255, 216, 255, 217])], "cover.jpg", { type: "image/jpeg" }));
      window.atlasPickedPaths = ["Музыка/Песни/01 Ансамбль - Тишина.wav", "Музыка/Песни/Заметки.txt", "Музыка/Песни/cover.jpg"];
      i.files = dt.files; i.dispatchEvent(new Event("change")); delete window.atlasPickedPaths;
      return { asked }; })()`);
    const songsWant = PHONE ? 2 : 3;
    for (let i = 0; i < 40 && !(await run(`(() => { const s = ${mu}.stats(); return s.mounted === "aplayer" && s.rows === ${songsWant}; })()`)); i++) await sleep(300);
    const mu1 = await run(`({ ...${mu}.stats(), ph: document.querySelector(".search-box input").placeholder, covers: [...document.querySelectorAll('[data-panel="music"] .aplayer-list li')].length })`);
    await shot("64-music-aplayer");
    const muFind = await run(`(async () => { const i = document.querySelector(".search-box input"), w = () => new Promise((r) => setTimeout(r, 600));
      i.value = "трет"; i.dispatchEvent(new Event("input")); await w(); const one = ${mu}.stats().rows;
      i.value = ""; i.dispatchEvent(new Event("input")); await w(); return { one, all: ${mu}.stats().rows }; })()`);
    await run(playerKey("player/amplitude"));
    for (let i = 0; i < 40 && !(await run(`(() => { const s = ${mu}.stats(); return s.mounted === "amplitude" && s.rows === ${songsWant}; })()`)); i++) await sleep(300);
    const mu2 = await run(`({ ...${mu}.stats(), title: document.querySelector('[data-panel="music"] .mu-title')?.textContent || "", buttons: document.querySelectorAll('[data-panel="music"] .mu-buttons button').length })`);
    await shot("64-music-amplitude");
    let muX = { dirs: 0 };
    if (!PHONE) muX = await run(`(async () => { const x = document.querySelector('[data-panel="music"] .home-line .search-delete'), r = x.getBoundingClientRect();
      const hit = x.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)); let asked = "";
      const was = window.confirm; window.confirm = (q) => { asked = q; return true; }; x.click(); window.confirm = was;
      for (let k = 0; k < 20 && ${mu}.stats().rows !== 1; k++) await new Promise((r) => setTimeout(r, 300));
      return { hit, asked, dirs: ${mu}.stats().dirs.length, rows: ${mu}.stats().rows }; })()`);
    await run(`${mu}.column.close(); true`);
    await sleep(300);
    const muClosed = await run(`({ open: ${mu}.column.isOpen(), ph: document.querySelector(".search-box input").placeholder })`);
    await run(`localStorage.removeItem("atlas-music-player"); true`);
    await run(closePlayerDrum);
    await run(closeLayers);
    const songsOk = PHONE ? mu1.songs.join("|") === "Группа — Третья|Ансамбль — Тишина:обложка" && muDir.asked === 1
      : mu1.songs.join("|") === "Ансамбль — Тишина:обложка|Певец — Песня:обложка|Группа — Третья";
    check("музыка: кнопки APlayer и Amplitude в барабане плееров (не в разделах); папка и файлы — песни с названиями из тегов и имён, обложки; оба плеера показывают все, «Найти песню» прячет неподходящие, крестик закрывает",
      !muDrum && muSeen && songsOk && mu1.player === "aplayer" && mu1.ph === "Найти песню" && muRows.includes("Выбрать файлы…") && muRows.includes("Выбрать папку…") === !muFolders && !muRows.some((r) => r.includes("Добавить папку")) && muAdd === muFolders
      && muFind.one === 1 && muFind.all === songsWant && mu2.player === "amplitude" && mu2.buttons === 3 && mu2.title !== ""
      && (PHONE || (muX.hit && /Песни на диске останутся/.test(muX.asked) && muX.dirs === 0 && muX.rows === 1)) && !muClosed.open && muClosed.ph !== "Найти песню",
      JSON.stringify({ muDrum, muSeen, muRows, muAdd, mu1, muFind, mu2, muX, muClosed }));
  }

  // плеер — четвёртая кнопка справа (core/player-window.js, player.html, core/music-player.js; Грегори 2026-11-26):
  // под кнопкой «Слои»; на компьютере — своё окно (окна запрещены — поверх карты), на телефоне — поверх карты.
  // Альбом — папка (название и исполнитель из тегов), обложка — cover.jpg или картинка из тегов, песни по номерам;
  // выбранные песни без папки — альбомы по тегу; песня играет — название и обложка в шторке (Media Session)
  if (want("core/player")) {
    const plMob = await run(`import("./core/modules.js").then((m) => m.isMobile())`);
    // кнопка — барабан плееров (Грегори 2026-11-27: «Выбор плееров сделай в новой карусели»); «Плеер Atlas» в нём
    const pl0 = await run(`(async () => { const w8 = (t) => new Promise((r) => setTimeout(r, t)), b = document.querySelector(".player-toggle");
      const w = document.querySelector(".wheel-toggle").getBoundingClientRect(), r = b.getBoundingClientRect(), title = b.title;
      b.click(); await w8(400);
      const drum = !document.querySelector(".wheel-player").classList.contains("closed"), keys = [...document.querySelectorAll(".wheel-player .layers-circle")].map((c) => c.ariaLabel);
      const atlas = () => document.querySelector('.wheel-player .layers-circle[data-key="player/atlas"]');
      const calls = [], fake = { location: { href: "about:blank" }, focus() { calls.push("focus"); } }, was = window.open;
      window.open = (u, n, f) => { calls.push([u, n, /popup/.test(f)].join()); return fake; }; atlas().click(); await w8(100);
      const href = fake.location.href;
      window.open = (u, n) => { calls.push("null"); return null; }; atlas().click(); await w8(100); window.open = was;
      b.click(); await w8(300);
      return { below: Math.round(r.top - w.bottom), right: Math.round(r.right - w.right), title, drum, keys, closed: document.querySelector(".wheel-player").classList.contains("closed"),
        calls, href, frame: !!document.querySelector(".player-frame") }; })()`);
    for (let i = 0; i < 40 && !(await run(`!!document.querySelector(".player-frame")?.contentWindow?.atlasPlayer`)); i++) await sleep(300);
    const plWay = await run(`(async () => {
      const w = document.querySelector(".player-frame").contentWindow, d = w.document;
      const wav = (() => { const n = 4000, b = new DataView(new ArrayBuffer(44 + n)), str = (o, t) => [...t].forEach((c, i) => b.setUint8(o + i, c.charCodeAt(0)));
        str(0, "RIFF"); b.setUint32(4, 36 + n, true); str(8, "WAVEfmt "); b.setUint32(16, 16, true); b.setUint16(20, 1, true); b.setUint16(22, 1, true);
        b.setUint32(24, 8000, true); b.setUint32(28, 8000, true); b.setUint16(32, 1, true); b.setUint16(34, 8, true); str(36, "data"); b.setUint32(40, n, true);
        for (let i = 0; i < n; i++) b.setUint8(44 + i, 128); return new Uint8Array(b.buffer); })();
      const jpg = new Uint8Array(await (await new Promise((r) => { const c = Object.assign(document.createElement("canvas"), { width: 32, height: 32 }); const x = c.getContext("2d"); x.fillStyle = "#3c3"; x.fillRect(0, 0, 32, 32); c.toBlob(r, "image/jpeg"); })).arrayBuffer());
      const u8 = (t) => new TextEncoder().encode(t);
      const frame = (id, body) => [...u8(id), body.length >> 24 & 255, body.length >> 16 & 255, body.length >> 8 & 255, body.length & 255, 0, 0, ...body];
      const mp3 = (title, track, cover) => { const f = [...frame("TIT2", [3, ...u8(title)]), ...frame("TPE1", [3, ...u8("Певец")]), ...frame("TALB", [3, ...u8("Первый")]), ...frame("TRCK", [3, ...u8(track)]),
        ...(cover ? frame("APIC", [0, ...u8("image/jpeg"), 0, 3, 0, ...jpg]) : [])]; const z = f.length;
        return new Uint8Array([...u8("ID3"), 3, 0, 0, z >> 21 & 127, z >> 14 & 127, z >> 7 & 127, z & 127, ...f, ...wav]); };
      const raz = new File([mp3("Раз", "2/2", false)], "01.mp3", { type: "audio/mpeg" }), dva = new File([mp3("Два", "1/2", true)], "02.mp3", { type: "audio/mpeg" });
      const tri = new File([wav], "Группа - Третья.wav", { type: "audio/wav" });
      const file = (f) => ({ kind: "file", name: f.name, getFile: async () => f });
      const folder = (name, items) => ({ kind: "directory", name, async *entries() { for (const i of items) yield [i.name, i]; },
        isSameEntry: async (o) => o?.name === name, queryPermission: async () => "granted", requestPermission: async () => "granted" });
      const add = d.querySelector('.head .btn[title="Добавить папку с музыкой…"]');
      if (add) {
        w.showDirectoryPicker = async () => folder("Музыка", [folder("Альбом А", [file(raz), file(dva), file(new File([jpg], "cover.jpg", { type: "image/jpeg" }))]), folder("Б", [file(tri)])]);
        add.click();
        return "folder";
      }
      const i = d.querySelector('input[accept^="audio"]'), dt = new w.DataTransfer();
      for (const f of [raz, dva, tri]) dt.items.add(f);
      i.files = dt.files; i.dispatchEvent(new w.Event("change"));
      return "files"; })()`);
    const pl = `document.querySelector(".player-frame").contentWindow`;
    for (let i = 0; i < 40 && (await run(`${pl}.atlasPlayer.stats().albums.length`)) < 2; i++) await sleep(300);
    const pl1 = await run(`({ ...${pl}.atlasPlayer.stats(), cards: ${pl}.document.querySelectorAll(".card").length,
      covers: [...${pl}.document.querySelectorAll(".card .cover")].filter((c) => c.style.backgroundImage).length })`);
    await shot("65-player");
    const pl2 = await run(`(async () => { const w = ${pl}, d = w.document; [...d.querySelectorAll(".card")].find((c) => c.title.startsWith("Первый")).click();
      await new Promise((r) => setTimeout(r, 200)); const songs = [...d.querySelectorAll(".song b")].map((b) => b.textContent);
      d.querySelector(".song").click(); await new Promise((r) => setTimeout(r, 400));
      return { ...w.atlasPlayer.stats(), songs, bar: !d.querySelector(".bar").hidden, barTitle: d.querySelector(".bar .meta b")?.textContent,
        yt: d.querySelector('.album-btns a')?.href || "" }; })()`);
    await shot("65-player-album");
    // «Свернуть» и «Закрыть» — в пределах окна (Грегори 2026-11-28: «Из плеера на телефоне не выйти» — шапка с полосой
    // раздвигали страницу шире экрана); «Назад» телефона прячет плеер, как «Свернуть»
    const pl3 = await run(`(async () => { const d = ${pl}.document, f = document.querySelector(".player-frame"), w8 = (t) => new Promise((r) => setTimeout(r, t));
      const reopen = async () => { document.querySelector(".player-toggle").click(); await w8(400);
        document.querySelector('.wheel-player .layers-circle[data-key="player/atlas"]').click(); await w8(300); };
      const fit = ['.head .btn[title^="Свернуть"]', '.head .btn[title="Закрыть плеер"]'].every((q) => { const r = d.querySelector(q).getBoundingClientRect();
        return r.width > 0 && r.left >= 0 && r.right <= ${pl}.innerWidth + 1; }) && d.documentElement.scrollWidth <= ${pl}.innerWidth + 1;
      d.querySelector('.head .btn[title^="Свернуть"]').click(); await w8(200); const hidden = f.hidden;
      await reopen(); const back = !f.hidden;
      history.back(); await w8(600); const byBack = f.hidden;
      await reopen(); const again = !f.hidden;
      d.querySelector('.head .btn[title="Закрыть плеер"]').click(); await w8(200);
      return { fit, hidden, back, byBack, again, gone: !document.querySelector(".player-frame") }; })()`);
    const plAlbums = plWay === "folder" ? "Б|Группа|1,Первый|Певец|2|обложка" : "Выбранные песни|Группа|1,Первый|Певец|2|обложка";
    await run(closePlayerDrum);
    check("плееры: четвёртая кнопка под «Слоями» — барабан плееров (Atlas, APlayer, Amplitude, YouTube Music, Spotify); «Плеер Atlas» на компьютере — своё окно player.html (окна запрещены — поверх карты)",
      pl0.below > 0 && pl0.below < 30 && Math.abs(pl0.right) <= 1 && pl0.title === "Плееры" && pl0.drum && pl0.closed
      && pl0.keys.slice(0, 5).join() === "Плеер Atlas,APlayer,Amplitude,YouTube Music,Spotify"
      && (plMob ? pl0.frame && !pl0.calls.length : pl0.calls.join("|") === ",atlas-player,true|focus|null" && pl0.href === "player.html" && pl0.frame), JSON.stringify(pl0));
    check(`плеер: альбомы из ${plWay === "folder" ? "папок" : "выбранных песен"} — название и исполнитель из тегов, обложки, песни по номерам; песня — в шторке с обложкой`,
      pl1.albums.join() === plAlbums && pl1.cards === 2 && pl1.covers === 1 && pl2.view === "Первый" && pl2.songs.join() === "Два,Раз"
      && pl2.now === "Два" && pl2.meta === "Два|Первый|1" && pl2.bar && pl2.barTitle === "Два" && /music\.youtube\.com\/search\?q=/.test(pl2.yt),
      JSON.stringify({ plWay, pl1, pl2 }));
    check("плеер поверх карты: «Свернуть» и «Закрыть» в пределах окна; «Свернуть» и «Назад» прячут, кнопка возвращает, «Закрыть» убирает",
      pl3.fit && pl3.hidden && pl3.back && pl3.byBack && pl3.again && pl3.gone, JSON.stringify(pl3));
  }
}
