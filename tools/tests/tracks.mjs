// Проверки «Моих треков» — часть tools/test.mjs (общие помощники приходят оттуда)
export default async function ({ PHONE, acts, back, check, closeLayers, empty, exitMode, flat, found, here, http, idle, itemFor, items, left, mods, moved, n2, nav, near, none, off, openLayers, run, saved, send, shot, sleep, start, want }) {
  // мои треки: выдуманный трек (не настоящий — личное в репозиторий не кладём): 2 км на восток вдоль
  // Пирита, 10 минут, подъём на 20 м; открывается файлом — панель, линия, начало и конец, график
  if (want("content/tracks") && mods.some((m) => m.id === "content/tracks")) {
    const gpx = `<?xml version="1.0"?><gpx xmlns="http://www.topografix.com/GPX/1/1" version="1.1" creator="test"><metadata><name>Проверочный трек</name></metadata><trk><trkseg>${
      Array.from({ length: 61 }, (_, i) => `<trkpt lat="59.47" lon="${(24.83 + i * 0.000585).toFixed(6)}"><ele>${(5 + i / 3).toFixed(1)}</ele><time>${new Date(Date.UTC(2026, 4, 26, 9, 0, i * 10)).toISOString()}</time></trkpt>`).join("")}</trkseg></trk></gpx>`;
    const ts = `atlas.modules().find((m) => m.id === "content/tracks")`;
    const st = await run(`${ts}.statsOf(${JSON.stringify(gpx)})`);
    check("треки: расчёт — 2 км, 10 минут, подъём 20 м", Math.abs(st.dist - 2000) < 60 && st.moving === 600000 && Math.abs(st.up - 20) < 4, JSON.stringify(st));
    // склон 45°: шаг 20 м по карте и 20 м вниз — путь и скорость с перепадом высот в 1,41 раза больше
    const slope = gpx.replace(/<trkpt lat="59\.47" lon="([\d.]+)"><ele>[\d.]+<\/ele>/g, (_, lon) => {
      const i = Math.round((+lon - 24.83) / 0.000585);
      return `<trkpt lat="59.47" lon="${(24.83 + i * 0.000351).toFixed(6)}"><ele>${2000 - i * 20}</ele>`;
    });
    const s3 = await run(`${ts}.statsOf(${JSON.stringify(slope)})`);
    check("треки: расстояние и скорость — с перепадом высот (склон 45°)", Math.abs(s3.dist / 1692 - 1) < 0.01 && Math.abs(s3.maxSpeed / (28.2 * 3.6 / 10) - 1) < 0.02, JSON.stringify(s3));
    // круги: три круга по 400 м вокруг стадиона (радиус 64 м) и ещё полкруга — три круга, остаток не круг
    const lap = `<?xml version="1.0"?><gpx xmlns="http://www.topografix.com/GPX/1/1" version="1.1"><trk><trkseg>${
      Array.from({ length: 141 }, (_, i) => { const a = (i / 40) * 2 * Math.PI, lat = 59.47 + (64 / 111320) * (1 - Math.cos(a)), lon = 24.83 + (64 / (111320 * Math.cos((59.47 * Math.PI) / 180))) * Math.sin(a);
        return `<trkpt lat="${lat.toFixed(7)}" lon="${lon.toFixed(7)}"><ele>10</ele><time>${new Date(Date.UTC(2026, 4, 26, 9, 0, i * 3)).toISOString()}</time></trkpt>`; }).join("")}</trkseg></trk></gpx>`;
    const lp = await run(`${ts}.lapsOf(${JSON.stringify(lap)})`);
    check("треки: круги — трек вернулся к началу, круг; три круга по 400 м, по 2 минуты, полкруга в конце — не круг",
      lp.length === 3 && lp.every((r) => Math.abs(r.dist - 402) < 10 && r.time === 120000), JSON.stringify(lp));
    // бег от дома до парка, там три круга и домой (Грегори 2026-12-21, «Лаагна»): дом — не начало круга; дорога туда и обратно — не круги
    const park = `<?xml version="1.0"?><gpx xmlns="http://www.topografix.com/GPX/1/1" version="1.1"><trk><trkseg>${(() => {
      const k = 64 / 111320, kl = k / Math.cos((59.47 * Math.PI) / 180), pts = [];
      for (let i = 0; i < 30; i++) pts.push([59.47, 24.83 + (i * 10 / 64) * kl]); // 300 м до парка
      for (let i = 0; i <= 120; i++) { const a = (i / 40) * 2 * Math.PI; pts.push([59.47 + k * (1 - Math.cos(a)), 24.83 + (300 / 64) * kl + kl * Math.sin(a)]); }
      for (let i = 29; i >= 0; i--) pts.push([59.47, 24.83 + (i * 10 / 64) * kl]); // домой
      return pts.map(([lat, lon], i) => `<trkpt lat="${lat.toFixed(7)}" lon="${lon.toFixed(7)}"><ele>10</ele><time>${new Date(Date.UTC(2026, 11, 19, 9, 0, i * 3)).toISOString()}</time></trkpt>`).join("");
    })()}</trkseg></trk></gpx>`;
    const lp2 = await run(`${ts}.lapsOf(${JSON.stringify(park)})`);
    check("треки: круги — не от начала трека: дом → три круга в парке → домой, кругов три", lp2.length === 3 && lp2.every((r) => Math.abs(r.dist - 402) < 15 && Math.abs(r.time - 120000) <= 3000), JSON.stringify(lp2));
    // вошёл в петлю в одном месте, ушёл домой в другом (Грегори: «3 круга с точкой пересечения в разном месте»): кусок
    // по петле после второго круга — третий круг, до точки, ближайшей к началу круга; длина любая
    const offLoop = (n) => { const k = 64 / 111320, kl = k / Math.cos((59.47 * Math.PI) / 180), pts = [];
      for (let i = 0; i < 30; i++) pts.push([59.47, 24.83 + (i * 10 / 64) * kl]);
      for (let i = 0; i <= n; i++) { const a = (i / 40) * 2 * Math.PI; pts.push([59.47 + k * (1 - Math.cos(a)), 24.83 + (300 / 64) * kl + kl * Math.sin(a)]); }
      const [la, lo] = pts[pts.length - 1];
      for (let i = 1; i <= 30; i++) pts.push([la + 0.004 * i / 30, lo]); // домой другой дорогой, прочь от начала круга
      return `<?xml version="1.0"?><gpx xmlns="http://www.topografix.com/GPX/1/1" version="1.1"><trk><trkseg>${pts.map(([lat, lon], i) => `<trkpt lat="${lat.toFixed(7)}" lon="${lon.toFixed(7)}"><ele>10</ele><time>${new Date(Date.UTC(2026, 11, 19, 9, 0, i * 3)).toISOString()}</time></trkpt>`).join("")}</trkseg></trk></gpx>`; };
    const lp3 = await run(`${ts}.lapsOf(${JSON.stringify(offLoop(113))})`);
    check("треки: круги — ушёл с петли не там, где вошёл: остаток по петле — третий круг, короче", lp3.length === 3 && lp3[2].dist > 100 && lp3[2].dist < 380, JSON.stringify(lp3));
    // название в окне — без даты и вида; сменили вид — слово в названии тоже
    const np = await run(`(() => { const p = ${ts}.nameParts("2026.12.20 16:23:27 — прогулка, Рандвере"), q = ${ts}.nameParts("2026.12.19 12_54_45 — бег, Лаагна");
      return { p, q, run: ${ts}.joinName({ ...p, kind: "run" }), own: ${ts}.nameParts("Бег вокруг озера") }; })()`);
    check("треки: название — без даты и вида активности, смена вида меняет слово", np.p.place === "Рандвере" && np.p.kind === "walk" && np.q.place === "Лаагна"
      && np.run === "2026.12.20 16:23:27 — бег, Рандвере" && np.own.place === "Бег вокруг озера", JSON.stringify(np));
    await run(openLayers("content/tracks"));
    await sleep(500);
    // горные лыжи (выдуманная гора): три раза подъёмник 200 м вверх медленно и спуск 200 м вниз быстро;
    // файл от Ski Tracker — вид «Лыжи горные» сам; спусков 3, подъёмов 3, скорость — только спусков
    {
      const pts = [];
      let lon = 12.2, t = Date.UTC(2026, 1, 14, 9, 0, 0), ele = 1000;
      const add = () => pts.push(`<trkpt lat="47.46" lon="${lon.toFixed(6)}"><ele>${ele.toFixed(1)}</ele><time>${new Date(t).toISOString()}</time></trkpt>`);
      add();
      for (let c = 0; c < 3; c++) {
        for (let j = 0; j < 30; j++) { lon += 0.0002; ele += 200 / 30; t += 10000; add(); }
        for (let j = 0; j < 15; j++) { lon -= 0.0004; ele -= 200 / 15; t += 10000; add(); }
      }
      const skiGpx = `<?xml version="1.0"?><gpx xmlns="http://www.topografix.com/GPX/1/0" version="1.0" creator="SkiTracker"><trk><name>Горы</name><trkseg>${pts.join("")}</trkseg></trk></gpx>`;
      await run(`${itemFor("Все треки (0)")}?.click(); true`);
      await sleep(500);
      await run(`${ts}.addText("ski.gpx", ${JSON.stringify(skiGpx)}).then(() => true)`);
      await sleep(1500);
      const sk = await run(`({ kind: document.querySelector('[data-panel="tracks"] .panel-title').title.split(" — ")[0], facts: Object.fromEntries([...document.querySelectorAll(".tk-fact")].map((f) => [f.lastChild.textContent, f.firstChild.textContent])),
        lifts: document.querySelectorAll(".tk-chart .tk-lift").length, mapLift: atlas.map.getSource("tracks-lift").serialize().data.features.length })`);
      check("треки: горные лыжи — 3 спуска и 3 подъёма, скорость только на спусках", sk.kind === "Лыжи горные" && sk.facts["спусков"] === "3" && sk.facts["подъёмов"] === "3"
        && /км\/ч$/.test(sk.facts["максимальная скорость на спусках"]) && /^(59\d|60\d) м$/.test(sk.facts["перепад на спусках"]) && sk.lifts === 3 && sk.mapLift === 1, JSON.stringify(sk));
      await shot("99c-ski");
      await run(`window.confirm = () => true; document.querySelector('[data-panel="tracks"] .pb-bar .tr-bar-left:last-child .pb-btn:last-child').click(); true`);
      await sleep(500);
      await run(exitMode);
      await sleep(300);
      await run(openLayers("content/tracks"));
      await sleep(500);
    }
    const items = await run(`[...document.querySelectorAll(".layers-sub:not([hidden]) .layers-item, .panel:not([hidden]) .home-row")].map((b) => b.firstChild.textContent)`);
    const tkHome = await run(`({ panel: !document.querySelector('[data-panel="tracks"]').hidden, open: [...document.querySelectorAll('[data-panel="tracks"] .home-row')].some((r) => r.textContent === "Открыть трек…") })`);
    check("треки: кнопка раздела — сразу панель со списком, строки «Открыть трек…» нет", tkHome.panel && !tkHome.open && !items.includes("Открыть трек…"), JSON.stringify({ items, tkHome }));
    await run(`${itemFor("Все треки (0)")}?.click(); true`);
    await sleep(500);
    await run(`${ts}.addText("test.gpx", ${JSON.stringify(gpx)}).then(() => true)`);
    await sleep(2500);
    await idle();
    const tk = await run(`({ ...${ts}.stats(), panel: !document.querySelector('[data-panel="tracks"]').hidden, facts: [...document.querySelectorAll(".tk-fact b")].map((b) => b.textContent),
      chart: !!document.querySelector(".tk-chart svg .tk-ele"), line: atlas.map.queryRenderedFeatures({ layers: ["tracks-line"] }).length,
      ends: atlas.map.queryRenderedFeatures({ layers: ["tracks-ends"] }).length, mode: document.querySelector(".search-box input").placeholder })`);
    check("треки: файл открыт — панель, цифры, график, линия и концы на карте", tk.panel && tk.open === "Проверочный трек" && /^(1,9\d|2,0\d) км$/.test(tk.facts[0]) && tk.chart && tk.line > 0 && tk.ends === 2 && tk.mode === "Найти трек", JSON.stringify(tk));
    // шапка (Грегори 2026-11-22): у списка — группировка, импорт, экспорт; у открытого трека их нет. Короткий трек
    // (20 м) — приближение ближе прежнего (до шкалы «50 м»); у своего трека в списке — крестик «удалить»
    {
      const P = `document.querySelector('[data-panel="tracks"]')`;
      const EXPAND = `{ let g; for (let i = 0; i < 60 && (g = ${P}.querySelector(".tk-group.shut")); i++) g.click(); }`;
      const vis = `[...${P}.querySelectorAll(".panel-head .panel-btn")].filter((b) => !b.hidden).map((b) => b.title)`;
      const inTrack = await run(vis);
      let pts = ""; for (let i = 0; i < 20; i++) pts += `<trkpt lat="${(59.43 + i * 0.000008).toFixed(6)}" lon="${(24.8 + i * 0.000005).toFixed(6)}"><ele>70</ele><time>${new Date(Date.UTC(2026, 10, 22, 7, 15, i * 3)).toISOString()}</time></trkpt>`;
      await run(`atlas.map.jumpTo({ center: [10, 50], zoom: 5 }); ${ts}.addText("Короткий.gpx", ${JSON.stringify(`<?xml version="1.0"?><gpx><trk><trkseg>${pts}</trkseg></trk></gpx>`)}).then(() => true)`);
      await sleep(2500);
      const zoom = await run(`atlas.map.getZoom()`);
      await run(`${P}.querySelector('.pb-btn[title="Ко всем трекам"]').click(); true`);
      await sleep(400);
      // по умолчанию всё свёрнуто, развернули год — месяцы свёрнуты (Грегори 2026-12-29); «Свернуть все» нет
      const shut0 = await run(`(() => { const P = ${P}, g = [...P.querySelectorAll(".tk-group")], rows = () => P.querySelectorAll(".home-line .tr-row-title").length;
        const r = { heads: g.length, allShut: g.every((x) => x.classList.contains("shut")), months: P.querySelectorAll(".tk-month").length, rows: rows(), all: !!P.querySelector(".tk-shut-all") };
        P.querySelector(".tk-year").click();
        const m = [...P.querySelectorAll(".tk-month")];
        Object.assign(r, { yearMonths: m.length, monthsShut: m.every((x) => x.classList.contains("shut")), yearRows: rows() });
        ${EXPAND}
        r.open = rows(); return r; })()`);
      check("треки: открыли список — годы свёрнуты; развернули год — его месяцы свёрнуты; кнопки «Свернуть все» нет",
        shut0.heads >= 1 && shut0.allShut && !shut0.months && !shut0.rows && !shut0.all && shut0.yearMonths >= 1 && shut0.monthsShut && !shut0.yearRows && shut0.open === 2, JSON.stringify(shut0));
      const list = await run(`(async () => { const ex = await ${ts}.exportAll();
        return { btns: ${vis}, dels: ${P}.querySelectorAll(".home-line .search-delete").length, trk: (ex.match(/<trk>/g) || []).length, names: ["Проверочный трек", "Короткий"].every((n) => ex.includes(n)) }; })()`);
      const tkRows = `[...${P}.querySelectorAll(".home-line .tr-row-title")].map((t) => t.textContent)`;
      const sortSel = `${P}.querySelector('.panel-head .panel-btn[title^="Сначала"]')`;
      const s0 = await run(`({ rows: ${tkRows}, title: ${sortSel}?.title })`);
      await run(`${sortSel}.click(); true`);
      await sleep(300);
      const s1 = await run(`({ rows: ${tkRows}, title: ${sortSel}?.title })`);
      await run(`${sortSel}.click(); true`);
      await sleep(300);
      await run(`${P}.querySelector('.panel-btn[title="Сгруппировать по странам"]').click(); true`);
      let groups = [];
      for (let i = 0; i < 20; i++) { groups = await run(`[...${P}.querySelectorAll(".tk-country")].map((r) => r.textContent)`); if (groups.some((g) => /\(2\)$/.test(g))) break; await sleep(300); }
      await run(`[...${P}.querySelectorAll(".tk-country")].find((r) => r.textContent.endsWith("(2)"))?.click(); true`);
      const inCountry = await run(`({ back: !!${P}.querySelector(".tk-country-back"), rows: ${P}.querySelectorAll(".home-line .tr-row").length })`);
      await run(`${P}.querySelector(".tk-country-back")?.click(); ${P}.querySelector('.panel-btn[title="Разгруппировать"]')?.click(); true`);
      const before = await run(`${ts}.stats().tracks`);
      await run(`window.confirm = () => true; [...${P}.querySelectorAll(".home-line")].find((l) => l.textContent.includes("Короткий")).querySelector(".search-delete").click(); true`);
      await sleep(500);
      const after = await run(`({ n: ${ts}.stats().tracks, rows: [...${P}.querySelectorAll(".home-line .tr-row-title")].map((t) => t.textContent) })`);
      check("треки: в шапке списка — группировка по странам, порядок по дате (новые ↔ старые), импорт, экспорт всех в один GPX; у открытого трека их нет; короткий трек — крупно; крестик удаляет трек",
        !inTrack.some((t) => /стран|Импорт|Экспорт/.test(t)) && zoom > 16.5 && ["Сгруппировать по странам", "Импорт (GPX, KML)", "Экспорт всех треков (GPX)"].every((t) => list.btns.includes(t))
        && list.dels === 2 && list.trk === 2 && list.names && groups.length
        && s0.rows.join() === "Короткий,Проверочный трек" && s1.rows.join() === "Проверочный трек,Короткий" && /^Сначала новые/.test(s0.title) && /^Сначала старые/.test(s1.title) && inCountry.back && inCountry.rows === 2 && after.n === before - 1 && !after.rows.includes("Короткий"),
        JSON.stringify({ inTrack, zoom, list, s0, s1, groups, inCountry, before, after }));
      // перенос через закрытый GitHub (Грегори 2026-12-27): поддельный GitHub в странице — ветка, коммиты, деревья,
      // файлы с хэшами как у git; первый ключ GitHub не принял — спросил ещё раз и открыл страницу ключей
      const sync = await run(`(async () => { const wait = (ms) => new Promise((r) => setTimeout(r, ms));
        const { cacheSet, cacheGet } = await import(new URL("core/storage.js", location.href));
        await cacheSet("github/token", null); await cacheSet("github/synced", null);
        const enc = (s) => new TextEncoder().encode(s), b64 = (b) => btoa(String.fromCharCode(...b));
        const sha = async (b) => { const h = enc("blob " + b.length + "\\0"), a = new Uint8Array(h.length + b.length); a.set(h); a.set(b, h.length);
          return [...new Uint8Array(await crypto.subtle.digest("SHA-1", a))].map((x) => x.toString(16).padStart(2, "0")).join(""); };
        const G = { head: "c0", commits: { c0: "t0" }, trees: { t0: [{ path: "README.md", type: "blob", sha: "r" }] }, blobs: {}, n: 0, puts: 0, auth: [] };
        const json = (o, status = 200) => new Response(JSON.stringify(o), { status });
        const realFetch = window.fetch;
        window.fetch = async (url, o = {}) => {
          const u = String(url);
          if (!u.startsWith("https://api.github.com/repos/Gregory-GitTools/atlas-tracks/")) return realFetch(url, o);
          G.auth.push(o.headers?.Authorization);
          if (o.headers?.Authorization !== "Bearer github_pat_good") return json({ message: "Bad credentials" }, 401);
          const path = u.split("/atlas-tracks")[1], body = o.body && JSON.parse(o.body);
          let m;
          if (path === "/git/ref/heads/main") return json({ object: { sha: G.head } });
          if ((m = path.match(/^\\/git\\/commits\\/(\\w+)$/))) return json({ tree: { sha: G.commits[m[1]] } });
          if ((m = path.match(/^\\/git\\/trees\\/(\\w+)/))) return json({ tree: G.trees[m[1]] });
          if ((m = path.match(/^\\/git\\/blobs\\/(\\w+)$/))) return json({ content: G.blobs[m[1]] });
          if (path === "/git/blobs") { const b = Uint8Array.from(atob(body.content), (c) => c.charCodeAt(0)), h = await sha(b); G.blobs[h] = body.content; return json({ sha: h }); }
          if (path === "/git/trees") { const id = "t" + ++G.n, t = G.trees[body.base_tree].filter((x) => !body.tree.some((y) => y.path === x.path));
            G.trees[id] = [...t, ...body.tree]; return json({ sha: id }); }
          if (path === "/git/commits") { const id = "c" + ++G.n; G.commits[id] = body.tree; return json({ sha: id }); }
          if (path === "/git/refs/heads/main") { G.head = body.sha; G.puts++; return json({}); }
          return json({}, 404);
        };
        const files = () => G.trees[G.commits[G.head]].filter((x) => x.path.startsWith("tracks/"));
        const remoteAdd = async (id, obj) => { const b = enc(JSON.stringify(obj)), h = await sha(b); G.blobs[h] = b64(b);
          const t = "t" + ++G.n, c = "c" + ++G.n; G.trees[t] = [...G.trees[G.commits[G.head]].filter((x) => x.path !== "tracks/" + id + ".json"), { path: "tracks/" + id + ".json", type: "blob", sha: h }];
          G.commits[c] = t; G.head = c; };
        const btn = (t) => [...${P}.querySelectorAll(".home-row")].find((r) => r.textContent === t);
        try {
          const ts = atlas.modules().find((m) => m.id === "content/tracks"), n0 = ts.stats().tracks;
          const settings = await import(new URL("core/settings.js", location.href));
          settings.set("tracks.kindColors", { run: "#43a047" });
          // кнопки шапки в одну строку и внутри окна, название видно; «Сохранить», «Скачать» — последними строками списка
          const pr = ${P}.getBoundingClientRect(), hb = [...${P}.querySelectorAll(".panel-head .panel-btn")].filter((b) => !b.hidden).map((b) => b.getBoundingClientRect());
          const fit = hb.every((r) => r.left >= pr.left - 1 && r.right <= pr.right + 1 && Math.abs(r.top - hb[0].top) < 2) && ${P}.querySelector(".panel-title").getBoundingClientRect().width > 40
            && [...${P}.querySelectorAll(".panel-body button")].slice(-2).map((b) => b.textContent).join() === "Сохранить на GitHub,Скачать с GitHub";
          // ключ — полем в конце списка, с ссылкой на страницу ключей; вставили не тот — поле снова, «не принял»
          let last = null;
          const form = async (key) => { let f;
            for (let i = 0; i < 30 && (!(f = ${P}.querySelector(".tk-token")) || f === last); i++) await wait(200);
            if (f === last) f = null;
            last = f;
            const r = f && { head: f.querySelector(".pb-sub").textContent, link: f.querySelector("a").href, steps: f.querySelectorAll("li").length,
              inPanel: f.getBoundingClientRect().right <= ${P}.getBoundingClientRect().right + 1 };
            if (f) { f.querySelector("input").value = key; f.querySelector(".tk-token-ok").click(); }
            return r; };
          btn("Сохранить на GitHub").click();
          const f1 = await form("плохой"), f2 = await form("github_pat_good");
          for (let i = 0; i < 40 && !G.puts; i++) await wait(200);
          const up = { f1, f2, gone: !${P}.querySelector(".tk-token"), files: files().length, puts: G.puts, token: await cacheGet("github/token") };
          btn("Сохранить на GitHub").click();
          await wait(1500);
          const again = G.puts;
          const colorsUp = G.trees[G.commits[G.head]].some((x) => x.path === "kind-colors.json");
          // «другое устройство»: новый трек и заметка у нашего
          const own = files()[0], mine = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(G.blobs[own.sha]), (c) => c.charCodeAt(0))));
          const id = mine.track.id;
          mine.track.note = mine.entry.note = "с GitHub";
          await remoteAdd(id, mine);
          const segs = [[[24.8, 59.43, 5, Date.UTC(2026, 11, 1, 9)], [24.81, 59.43, 5, Date.UTC(2026, 11, 1, 9, 5)]]];
          await remoteAdd("zz1", { entry: { id: "zz1", name: "С другого устройства", date: segs[0][0][3], dist: 570, total: 300000, max: 7, kind: "walk", note: "" },
            track: { id: "zz1", name: "С другого устройства", date: segs[0][0][3], segs, kind: "walk", note: "" } });
          // и цвет вида «ходьба» — с того устройства
          { const b = enc(JSON.stringify({ walk: "#8e24aa" })), h = await sha(b); G.blobs[h] = b64(b);
            const t = "t" + ++G.n, c = "c" + ++G.n; G.trees[t] = [...G.trees[G.commits[G.head]].filter((x) => x.path !== "kind-colors.json"), { path: "kind-colors.json", type: "blob", sha: h }]; G.commits[c] = t; G.head = c; }

          btn("Скачать с GitHub").click();
          for (let i = 0; i < 40 && ts.stats().tracks === n0; i++) await wait(200);
          await wait(500);
          ${EXPAND}
          const idx = await cacheGet("tracks/index");
          const down = { n: ts.stats().tracks - n0, note: idx.find((x) => x.id === id)?.note, trackNote: (await cacheGet("tracks/" + id))?.note,
            row: [...${P}.querySelectorAll(".home-line .tr-row-title")].some((t) => /С другого|01\\.12/.test(t.textContent)), files: files().length,
            colors: JSON.stringify(settings.get("tracks.kindColors")) };
          settings.set("tracks.kindColors", null);
          // удалить с устройства — на GitHub остаётся
          window.confirm = () => true;
          const dels = [...${P}.querySelectorAll(".home-line")].filter((l) => l.querySelector(".tr-row-sub")), line = dels.find((l) => !l.textContent.includes("Проверочный трек") && l.querySelector(".search-delete"));
          line?.querySelector(".search-delete").click();
          await wait(500);
          btn("Сохранить на GitHub").click();
          await wait(1500);
          return { fit, up, again, colorsUp, down, left: files().length, n: ts.stats().tracks - n0, auth: G.auth.slice(0, 2) };
        } finally {
          window.fetch = realFetch;
          await (await import(new URL("content/track-sync.js", location.href))).setToken(null); await cacheSet("github/synced", null);
        }
      })()`);
      check("треки: в конце списка «Сохранить на GitHub» — ключ — полем в списке, один раз (со ссылкой на страницу ключей; не принят — поле снова), трек одним коммитом, без изменений — не коммитит; «Скачать с GitHub» — новый трек добавлен, изменённый обновлён, цвета видов приехали (свои остались); удалённый на устройстве на GitHub остаётся",
        sync.fit && /один раз/.test(sync.up.f1?.head) && /не принял/.test(sync.up.f2?.head) && /personal-access-tokens/.test(sync.up.f1.link) && sync.up.f1.steps === 5 && sync.up.f1.inPanel && sync.up.gone && sync.up.files === 1 && sync.up.puts === 1 && sync.up.token === "github_pat_good" && sync.again === 1
        && sync.down.n === 1 && sync.down.note === "с GitHub" && sync.down.trackNote === "с GitHub" && sync.down.row && sync.down.files === 2 && sync.colorsUp && sync.down.colors === '{"run":"#43a047","walk":"#8e24aa"}' && sync.left === 2 && sync.n === 0,
        JSON.stringify(sync));
      await run(`[...${P}.querySelectorAll(".home-row")].find((r) => r.textContent === "Сохранить на GitHub").click(); true`);
      await sleep(800);
      await shot("99g-token");
      await run(`${P}.querySelector(".tk-token-btn")?.click(); true`);
      await run(`[...${P}.querySelectorAll(".home-line .tr-row")].find((r) => r.textContent.includes("Проверочный трек")).click(); true`);
      await sleep(1500);
    }
    // оформление: название, цвет, заметка — сразу сохраняются; цвет — на карте, заметку находит поиск
    const look = await run(`(async () => { const wait = (ms) => new Promise((r) => setTimeout(r, ms));
      const n = document.querySelector(".tk-name"); n.value = "Вокруг озера"; n.dispatchEvent(new Event("change"));
      const t = document.querySelector(".tk-name").value, head = document.querySelector(".panel:not([hidden]) .panel-title span").textContent;
      document.querySelector(".tk-head-dot").click(); document.querySelectorAll(".tk-color")[5].click();
      const note = document.querySelector(".tk-note"); note.value = "Пикник у маяка"; note.dispatchEvent(new Event("change"));
      await wait(300);
      const color = atlas.map.getSource("tracks").serialize().data.features[0].properties.color;
      const i = document.querySelector(".search-box input"); i.value = "маяк"; i.dispatchEvent(new Event("input")); await wait(300);
      const found = [...document.querySelectorAll('[data-panel="tracks"] .tr-row:not(.home-row) .tr-row-title')].map((r) => r.textContent);
      const icon = document.querySelector('[data-panel="tracks"] .tk-icon').style.background;
      i.value = ""; i.dispatchEvent(new Event("input")); await wait(200);
      [...document.querySelectorAll('[data-panel="tracks"] .tr-row')].find((r) => r.textContent.includes("Вокруг озера")).click(); await wait(800);
      const n2 = document.querySelector(".tk-name"); n2.value = "Проверочный трек"; n2.dispatchEvent(new Event("change"));
      document.querySelector(".tk-head-dot").click(); document.querySelectorAll(".tk-color")[0].click();
      return { t, head, color, found, icon, note: document.querySelector(".tk-note").value, open: ${ts}.stats().open }; })()`);
    check("треки: оформление — в шапке дата дд/мм/гггг и ниже чч:мм:сс, название, цвет на карте и в списке, заметку находит поиск", look.t === "Вокруг озера" && /^\d\d\/\d\d\/\d{4}\n\d\d:\d\d:\d\d$/.test(look.head) && look.color === "#e53935"
      && JSON.stringify(look.found) === '["Вокруг озера"]' && /229, 57, 53/.test(look.icon) && look.note === "Пикник у маяка" && look.open === "Проверочный трек", JSON.stringify(look));
    // цвет — у вида активности; список — по годам и месяцам, и внутри страны (Грегори 2026-12-29)
    await run(`(async () => { const wait = (ms) => new Promise((r) => setTimeout(r, ms)), P = document.querySelector('[data-panel="tracks"]');
      const gpx = (y, m) => '<?xml version="1.0"?><gpx><trk><name>Бег ' + y + '</name><type>running</type><trkseg>' + [0, 1, 2].map((i) =>
        '<trkpt lat="59.4' + i + '" lon="24.8"><time>' + new Date(Date.UTC(y, m, 5, 9, i)).toISOString() + '</time></trkpt>').join("") + '</trkseg></trk></gpx>';
      const ts = ${ts};
      await ts.addText("a.gpx", gpx(2025, 2)); await wait(800);
      await ts.addText("b.gpx", gpx(2026, 10)); await wait(800);
      document.querySelector(".tk-head-dot").click(); const pick = document.querySelectorAll(".tk-color")[3], want = getComputedStyle(pick).backgroundColor; pick.click(); await wait(300);
      P.querySelector('.pb-btn[title="Ко всем трекам"]')?.click(); await wait(500);
      { let g; for (let i = 0; i < 60 && (g = P.querySelector(".tk-group.shut")); i++) g.click(); }
      const rows = [...P.querySelectorAll(".home-line .tr-row")].filter((r) => /Бег/.test(r.textContent)).map((r) => getComputedStyle(r.querySelector(".tk-icon")).backgroundColor);
      const heads = [...P.querySelectorAll(".tk-year, .tk-month")].map((e) => e.firstChild.textContent).join();
      // свернуть: месяц — его треки скрыты, шапка со стрелкой и числом; год — и месяцы; открыли снова — всё свёрнуто
      const runs = () => [...P.querySelectorAll(".home-line .tr-row-title")].filter((t) => /Бег/.test(t.textContent)).length;
      const g = (k) => P.querySelector('.tk-group[data-key="' + k + '"]');
      const fold = { n: g("2026-11")?.querySelector(".tk-group-n").textContent, arrow: !!g("2026-11")?.querySelector("svg"),
        tint: getComputedStyle(g("2026")).backgroundColor !== getComputedStyle(P.querySelector(".panel-body")).backgroundColor };
      g("2026-11").click(); await wait(200);
      Object.assign(fold, { month: runs(), monthShut: g("2026-11").classList.contains("shut"), monthHead: !!g("2026-11") });
      g("2026-11").click(); g("2025").click(); await wait(200);
      Object.assign(fold, { year: runs(), yearMonths: !!g("2025-3") });
      g("2025").click(); await wait(200);
      await atlas.modules().find((m) => m.id === "content/tracks").column.home(atlas.ctx); await wait(500);
      Object.assign(fold, { reopen: runs(), reopenShut: [...P.querySelectorAll(".tk-group")].every((x) => x.classList.contains("shut")), reopenMonths: P.querySelectorAll(".tk-month").length });
      window.__kc = { want, rows, heads, fold }; return 1; })()`);
    await shot("99h-months");
    check("треки: год и месяц сворачиваются (подсвечены, стрелка, число треков); открыли «Мои треки» снова — всё свёрнуто",
      await run(`(() => { const f = window.__kc.fold; return f.n === "1" && f.arrow && f.tint && f.month === 1 && f.monthShut && f.monthHead
        && f.year === 1 && !f.yearMonths && f.reopen === 0 && f.reopenShut && f.reopenMonths === 0; })()`), JSON.stringify(await run(`window.__kc.fold`)));
    const kc = await run(`(async () => { const wait = (ms) => new Promise((r) => setTimeout(r, ms)), P = document.querySelector('[data-panel="tracks"]');
      { let g; for (let i = 0; i < 60 && (g = P.querySelector(".tk-group.shut")); i++) g.click(); }
      P.querySelector('.panel-btn[title="Сгруппировать по странам"]').click(); await wait(300);
      let c; for (let i = 0; i < 20 && !(c = [...P.querySelectorAll(".tk-country")].find((r) => /\(\d+\)$/.test(r.textContent))); i++) await wait(300);
      await wait(1500); // страны досчитываются — список перерисовывается
      const countries = [...P.querySelectorAll(".tk-country")].map((r) => r.textContent);
      [...P.querySelectorAll(".tk-country")].find((r) => r.textContent.startsWith("Эстония"))?.click(); await wait(300);
      { let g; for (let i = 0; i < 60 && (g = P.querySelector(".tk-group.shut")); i++) g.click(); }
      const inCountry = [...P.querySelectorAll(".tk-year, .tk-month")].map((e) => e.firstChild.textContent).join();
      P.querySelector(".tk-country-back")?.click(); P.querySelector('.panel-btn[title="Разгруппировать"]')?.click(); await wait(300);
      { let g; for (let i = 0; i < 60 && (g = P.querySelector(".tk-group.shut")); i++) g.click(); }
      window.confirm = () => true;
      for (const n of ["Бег 2025", "Бег 2026"]) { [...P.querySelectorAll(".home-line")].find((l) => l.textContent.includes(n))?.querySelector(".search-delete").click(); await wait(400); }
      const { set } = await import(new URL("core/settings.js", location.href)); set("tracks.kindColors", null);
      [...P.querySelectorAll(".tr-row")].find((r) => r.textContent.includes("Проверочный трек"))?.click(); await wait(1500);
      return { ...window.__kc, inCountry, countries }; })()`);
    check("треки: цвет вида активности — у всех треков этого вида (выбрали у одного бега — оба бега в списке этим цветом); список по годам и месяцам, и внутри страны",
      kc.rows.length === 2 && kc.rows.every((c) => c === kc.want) && /^2026,Ноябрь,.*2025,Март/.test(kc.heads) && /2026,Ноябрь/.test(kc.inCountry) && /2025,Март/.test(kc.inCountry), JSON.stringify(kc));
    // график: точка бежит по треку
    const here = await run(`(() => { const r = document.querySelector(".tk-chart svg").getBoundingClientRect();
      document.querySelector(".tk-chart svg").dispatchEvent(new PointerEvent("pointermove", { clientX: r.left + r.width / 2, clientY: r.top + 20, bubbles: true }));
      return document.querySelector(".tk-read").textContent; })()`);
    await sleep(300);
    check("треки: наведение на график — точка на треке", /км/.test(here) && (await run(`atlas.map.getSource("tracks-ends").serialize().data.features.length`)) === 3, here);
    const marks = await run(`[...document.querySelectorAll(".tk-chart .tk-mark")].map((m) => m.textContent)`);
    check("треки: на графике — высшая и низшая точка, наибольшая скорость", marks.includes("▲ 25 м") && marks.includes("▼ 5 м") && marks.some((m) => /^11,9 км\/ч$/.test(m)), JSON.stringify(marks));
    await shot("99b-tracks");
    // правка: наибольшие скорость и высота, отрезки по км; выбрать вторую половину — оставить её; «Назад»
    const ed0 = await run(`({ labels: [...document.querySelectorAll(".tk-fact span")].map((x) => x.textContent), splits: document.querySelectorAll(".tk-splits thead th").length - 1,
      kind: !!document.querySelector(".tk-kind") || !!document.querySelector('[data-panel="tracks"] .panel-title svg'), trim: document.querySelector(".tk-edit .text-btn").disabled })`);
    check("треки: максимальная скорость и высота, вид активности, отрезки по 1 км", ["максимальная скорость", "максимальная высота", "минимальная высота", "средняя скорость"].every((l) => ed0.labels.includes(l)) && ed0.splits === 2 && ed0.kind && ed0.trim, JSON.stringify(ed0));
    const row1 = await run(`[...document.querySelectorAll(".tk-splits tr")].map((tr) => tr.children[1].textContent)`);
    check("треки: отрезок — «0–1» км, время, средняя и макс. скорость, набор, сброс, высота", row1[0] === "0–1" && /^\d+:\d\d$/.test(row1[1]) && row1[3] && /^\d+–\d+$/.test(row1[6]), JSON.stringify(row1));
    // колёсико над графиком — крупнее, ползунок показывает видимую часть
    const zm = await run(`(async () => { const svg = document.querySelector(".tk-chart svg"), r = svg.getBoundingClientRect();
      svg.dispatchEvent(new WheelEvent("wheel", { deltaY: -400, clientX: r.left + r.width / 2, clientY: r.top + 30, bubbles: true, cancelable: true }));
      await new Promise((ok) => setTimeout(ok, 300));
      const th = document.querySelector(".tk-thumb").getBoundingClientRect(), sc = document.querySelector(".tk-scroll").getBoundingClientRect();
      return { legend: document.querySelector(".tk-leg-zoom")?.textContent || "", part: Math.round((th.width / sc.width) * 100) }; })()`);
    check("треки: колёсико увеличивает график, ползунок — видимая часть", /^крупно: /.test(zm.legend) && zm.part > 20 && zm.part < 80, JSON.stringify(zm));
    // ползунок: правый край влево — крупнее; середину вправо — сдвиг
    const gp = await run(`(async () => { document.querySelector(".tk-thumb ~ *") ; const wait = () => new Promise((ok) => setTimeout(ok, 200));
      const legend = () => document.querySelector(".tk-leg-zoom")?.textContent || "";
      // сначала весь трек
      [...document.querySelectorAll(".tk-edit .text-btn")].find((b) => b.textContent === "Весь трек")?.click(); await wait();
      const sc = document.querySelector(".tk-scroll"), g = sc.querySelector(".tk-grip-b"), r = g.getBoundingClientRect();
      const ev = (el, type, x) => el.dispatchEvent(new PointerEvent(type, { clientX: x, clientY: r.top + r.height / 2, pointerId: 7, bubbles: true }));
      ev(g, "pointerdown", r.left + 7); ev(sc, "pointermove", r.left - sc.getBoundingClientRect().width / 2); ev(sc, "pointerup", 0); await wait();
      const zoomed = legend();
      const th = sc.querySelector(".tk-thumb").getBoundingClientRect();
      ev(sc.querySelector(".tk-thumb"), "pointerdown", th.left + th.width / 2); ev(sc, "pointermove", th.left + th.width / 2 + 60); ev(sc, "pointerup", 0); await wait();
      return { whole: !!document.querySelector(".tk-grip-a") , zoomed, moved: legend() }; })()`);
    // при сдвиге масштаб не меняется: та же точка на той же высоте графика
    const steady = await run(`(async () => { const wait = () => new Promise((ok) => setTimeout(ok, 200));
      const y = () => document.querySelector(".tk-ele").getAttribute("d").split(" ").filter((p) => p.startsWith("L")).map((p) => +p.split(",")[1]);
      const sc = document.querySelector(".tk-scroll"), th = sc.querySelector(".tk-thumb").getBoundingClientRect();
      const ev = (el, type, x) => el.dispatchEvent(new PointerEvent(type, { clientX: x, clientY: th.top + th.height / 2, pointerId: 8, bubbles: true }));
      const before = Math.min(...y());
      ev(sc.querySelector(".tk-thumb"), "pointerdown", th.left + th.width / 2); ev(sc, "pointermove", th.left + th.width / 2 - 40); ev(sc, "pointerup", 0); await wait();
      return { before, after: Math.min(...y()) }; })()`);
    check("треки: при сдвиге графика масштаб высоты не меняется", steady.after > steady.before, JSON.stringify(steady));
    check("треки: ползунок — край тянется (крупнее), середина двигает", /^крупно: 0 м – /.test(gp.zoomed) && /^крупно: /.test(gp.moved) && gp.moved !== gp.zoomed, JSON.stringify(gp));
    // вид активности — список с чёрно-белыми значками
    // вид активности — значком в цветном кружке в шапке окна, нажатие — список видов и цвета (Грегори 2026-12-21)
    const kp = await run(`(async () => { const head = ${ts}.headKind(); await new Promise((ok) => setTimeout(ok, 100));
      const items = [...document.querySelectorAll(".tk-kind-list:not([hidden]) .tk-kind-item")]; const names = items.map((i) => i.textContent);
      const row = [...document.querySelectorAll(".tk-kind-list:not([hidden]) .tk-color")].map((b) => Math.round(b.getBoundingClientRect().top)), oneRow = row.length === 8 && new Set(row).size === 1;
      items.find((i) => i.textContent === "Кайтсёрфинг").click(); await new Promise((ok) => setTimeout(ok, 400));
      const t = document.querySelector('[data-panel="tracks"] .panel-title');
      const dot = t.querySelector(".tk-head-dot");
      document.querySelector(".tk-head-dot").click(); await new Promise((ok) => setTimeout(ok, 100));
      const reopened = !!document.querySelector(".tk-kind-head");
      document.querySelector(".tk-head-dot").click(); await new Promise((ok) => setTimeout(ok, 100));
      const toggles = reopened && !document.querySelector(".tk-kind-head");
      return { head, oneRow, toggles, names, chosen: t.title.split(" — ")[0], svg: !!dot?.querySelector("svg[fill=currentColor]"), dot: dot?.style.background || "", gone: !document.querySelector(".tk-kind-head"),
        btn: document.querySelector(".tk-kind-btn")?.textContent || null }; })()`);
    check("треки: вид активности — значок в цветном кружке в шапке, нажатие — список со значками; кнопки в окне нет",
      kp.head && kp.oneRow && kp.toggles && kp.names.includes("Лыжи беговые") && kp.names.includes("Лыжи горные") && kp.names.includes("Кайтсёрфинг") && kp.chosen === "Кайтсёрфинг" && kp.svg && kp.dot && kp.gone
      && kp.btn === null, JSON.stringify(kp));
    await run(`${ts}.select(0.5, 1).then(() => true)`);
    await sleep(300);
    const ed1 = await run(`({ info: document.querySelector(".tk-sel-info").textContent, sel: atlas.map.getSource("tracks-sel").serialize().data.features.length })`);
    check("треки: выбран кусок — его цифры и линия на карте", /^Выбрано .*: (9\d\d м|1,0\d км)/.test(ed1.info) && ed1.sel === 1, JSON.stringify(ed1));
    await run(`document.querySelector(".tk-edit .text-btn").click(); true`);
    await sleep(500);
    const ed2 = await run(`({ dist: document.querySelector(".tk-fact b").textContent, undo: !document.querySelector('[data-panel="tracks"] .pb-bar .tr-bar-left:last-child .pb-btn').disabled, restore: !!document.querySelector(".tk-restore") })`);
    check("треки: «Оставить только выбранное» — трек обрезан", /^(9\d\d м|1,0\d км)$/.test(ed2.dist) && ed2.undo && ed2.restore, JSON.stringify(ed2));
    await run(`document.querySelector('[data-panel="tracks"] .pb-bar .tr-bar-left:last-child .pb-btn').click(); true`);
    await sleep(500);
    const ed3 = await run(`document.querySelector(".tk-fact b").textContent`);
    check("треки: «Назад» — трек как был", /^(1,9\d|2,0\d) км$/.test(ed3), ed3);
    // выбросы GPS: трек с точкой, отскочившей на 330 м, — найдена и убрана; разрезать в отмеченной точке —
    // два трека, «Назад» — снова один; склеить их; дорисовать щелчками по карте
    const spiky = gpx.replace(/(<trkpt lat=")59\.47(" lon="24\.84755)/, "$159.473$2").replace("Проверочный трек", "Трек с выбросом");
    await run(`${ts}.addText("spiky.gpx", ${JSON.stringify(spiky)}).then(() => true)`);
    await sleep(800);
    const sp0 = await run(`({ btn: [...document.querySelectorAll(".tk-edit .text-btn")].map((b) => b.textContent).find((x) => /выброс/i.test(x)),
      red: atlas.map.getSource("tracks-ends").serialize().data.features.filter((f) => f.properties.kind === "spike").length })`);
    await run(`[...document.querySelectorAll(".tk-edit .text-btn")].find((b) => /Убрать выбросы/.test(b.textContent)).click(); true`);
    await sleep(500);
    const sp1 = await run(`({ btn: [...document.querySelectorAll(".tk-edit .text-btn")].map((b) => b.textContent).find((x) => /выброс/i.test(x)), dist: document.querySelector(".tk-fact b").textContent })`);
    check("треки: выброс GPS найден, на карте красный, убран", sp0.btn === "Убрать выбросы GPS (1)" && sp0.red === 1 && sp1.btn === "Выбросов GPS нет" && /^(1,9\d|2,0\d) км$/.test(sp1.dist), JSON.stringify({ sp0, sp1 }));
    const btnText = (re) => `[...document.querySelectorAll(".tk-edit .text-btn")].find((b) => ${re}.test(b.textContent))`;
    await run(`${ts}.pinAt(0.5).then(() => true)`);
    await sleep(300);
    await run(`${btnText("/^Разрезать/")}.click(); true`);
    await sleep(800);
    const sp2 = await run(`({ n: ${ts}.stats().tracks, dist: document.querySelector(".tk-fact b").textContent })`);
    await run(`document.querySelector('[data-panel="tracks"] .pb-bar .tr-bar-left:last-child .pb-btn').click(); true`);
    await sleep(800);
    const sp3 = await run(`({ n: ${ts}.stats().tracks, dist: document.querySelector(".tk-fact b").textContent })`);
    check("треки: «Разрезать» — два трека, «Назад» — снова один", sp2.n === 3 && /^(9\d\d м|1,0\d км)$/.test(sp2.dist) && sp3.n === 2 && /^(1,9\d|2,0\d) км$/.test(sp3.dist), JSON.stringify({ sp2, sp3 }));
    await run(`(() => { const m = document.querySelector(".tk-merge"); m.value = m.options[1].value; m.dispatchEvent(new Event("change")); return true; })()`);
    await sleep(800);
    const sp4 = await run(`({ n: ${ts}.stats().tracks, dist: document.querySelector(".tk-fact b").textContent, hint: document.querySelector('[data-panel="tracks"] .pb-hint').textContent })`);
    check("треки: «Склеить с треком» — один трек из двух", sp4.n === 1 && /^(3,9\d|4,0\d) км$/.test(sp4.dist) && /кусков записи: 2/.test(sp4.hint), JSON.stringify(sp4));
    await run(`${btnText("/^Дорисовать/")}.click(); true`);
    await sleep(300);
    await run(`${ts}.drawAt(24.8705, 59.47).then(() => true)`);
    await sleep(500);
    const sp5 = await run(`({ dist: document.querySelector(".tk-fact b").textContent, done: !!${btnText("/^Готово/")}, place: !!document.querySelector(".maplibregl-popup") })`);
    await run(`${btnText("/^Готово/")}.click(); true`);
    await sleep(300);
    check("треки: «Дорисовать» — щелчок по карте продолжает трек", /^(4,\d\d) км$/.test(sp5.dist) && sp5.dist !== sp4.dist && sp5.done && !sp5.place, JSON.stringify(sp5));
    // ползунок внизу окна: потянуть вверх — окно ниже; двойное нажатие — снова по содержимому
    const gr = await run(`(() => { const p = document.querySelector('[data-panel="tracks"]'), g = p.querySelector(".panel-grip"), before = p.getBoundingClientRect().height, r = g.getBoundingClientRect();
      const ev = (type, y) => g.dispatchEvent(new PointerEvent(type, { clientX: r.left + r.width / 2, clientY: y, pointerId: 1, bubbles: true }));
      ev("pointerdown", r.top + 8); ev("pointermove", r.top - 100); ev("pointerup", r.top - 100);
      const after = p.getBoundingClientRect().height; g.dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
      return { before: Math.round(before), after: Math.round(after), reset: Math.round(p.getBoundingClientRect().height), icons: document.querySelectorAll(".tk-edit svg").length,
        labels: [...document.querySelectorAll(".tk-edit .text-btn")].map((b) => b.textContent) }; })()`);
    check("окно: ползунок внизу меняет высоту; правка — значки «Обрезать», «Вырезать»", Math.abs(gr.before - gr.after - 108) < 3 && gr.reset === gr.before && gr.icons >= 4
      && gr.labels[0] === "Обрезать" && gr.labels[1] === "Вырезать", JSON.stringify(gr));
    // удалить (без вопроса — подтверждение подменено), трек уходит и с устройства
    await run(`window.confirm = () => true; document.querySelector('[data-panel="tracks"] .pb-bar .tr-bar-left:last-child .pb-btn:last-child').click(); true`);
    await sleep(500);
    check("треки: удаление", (await run(`${ts}.stats().tracks`)) === 0);
    // стрелки на ручках — к стоянкам (Грегори 2026-12-21): стоит 10 с, идёт 40 с, стоит, идёт, стоит; правая — к началу
    // стоянки левее, левая — к концу стоянки правее. Нажатие на цифру — другие единицы, по кругу
    {
      let pos = 0;
      const stopGpx = `<?xml version="1.0"?><gpx xmlns="http://www.topografix.com/GPX/1/1" version="1.1" creator="test"><metadata><name>Стоянки</name></metadata><trk><trkseg>${
        Array.from({ length: 110 }, (_, i) => { if ((i >= 10 && i < 50) || (i >= 60 && i < 100)) pos++; return `<trkpt lat="59.47" lon="${(24.83 + pos * 0.00005).toFixed(6)}"><time>${new Date(Date.UTC(2026, 4, 27, 9, 0, i)).toISOString()}</time></trkpt>`; }).join("")}</trkseg></trk></gpx>`;
      await run(`${ts}.addText("stops.gpx", ${JSON.stringify(stopGpx)}).then(() => true)`);
      await sleep(2000);
      const jp = await run(`(async () => { const wait = () => new Promise((ok) => setTimeout(ok, 300)), out = {};
        const read = () => document.querySelector(".tk-read").textContent.split(" · ").slice(0, 2).join(" · ");
        document.querySelector(".tk-jump-b").click(); await wait(); out.b1 = read();
        document.querySelector(".tk-jump-b").click(); await wait(); out.b2 = read();
        document.querySelector(".tk-jump-a").click(); await wait(); out.a1 = read();
        out.a2off = document.querySelector(".tk-jump-a").disabled;
        const f = (l) => [...document.querySelectorAll(".tk-fact")].find((x) => x.lastChild.textContent === l);
        out.u = [f("средняя скорость").firstChild.textContent];
        for (let k = 0; k < 3; k++) {
          f("средняя скорость").click(); await wait();
          out.u.push(f("средняя скорость").firstChild.textContent + " | " + f("максимальная скорость").firstChild.textContent);
          if (!k) out.legend = document.querySelector(".tk-leg-speed").textContent;
        }
        f("расстояние").click(); await wait(); out.dist = f("расстояние").firstChild.textContent;
        f("расстояние").click(); await wait(); out.miles = f("расстояние").firstChild.textContent;
        const col = (l, k) => getComputedStyle(f(l).children[k]).color;
        out.blue = { changed: col("расстояние", 0), label: col("расстояние", 1), plain: col("в пути", 0), plainLabel: col("в пути", 1), fixedLabel: col("время", 1) };
        // мили остались — новое открытие снова с обычными
        await ${ts}.reopen(); await wait(); out.reopen = f("расстояние").firstChild.textContent;
        return out; })()`);
      check("треки: стрелки на ручках — к началу стоянки слева и к концу стоянки справа, скорость там 0",
        /^22\d м · 0,0 км\/ч$/.test(jp.b1) && /^11\d м · 0,0 км\/ч$/.test(jp.b2) && /^0 м · 0,0 км\/ч$/.test(jp.a1) && jp.a2off, JSON.stringify(jp));
      check("треки: нажатие на цифру — единицы по кругу (км/ч → мин/км → м/с → км/ч) во всём отчёте, новое открытие — снова обычные",
        /км\/ч$/.test(jp.u[0]) && /мин\/км \| .*мин\/км$/.test(jp.u[1]) && /м\/с \| .*м\/с$/.test(jp.u[2]) && /км\/ч \| .*км\/ч$/.test(jp.u[3]) && /мин\/км$/.test(jp.legend) && /^\d+ м$/.test(jp.dist) && /мили$/.test(jp.miles) && jp.blue.changed === jp.blue.label && jp.blue.plainLabel === jp.blue.label && jp.blue.plain !== jp.blue.label && jp.blue.fixedLabel !== jp.blue.label && /^\d+ м$/.test(jp.reopen), JSON.stringify(jp));
      await run(`document.querySelector(".tk-chart").scrollIntoView({ block: "center" }); true`);
      await shot("99f-stops");
      const TP = `document.querySelector('[data-panel="tracks"]')`;
      // в списке после скорости — погода трека (Грегори 2026-12-27): «13 °C, З 7,2 м/с, —»
      await run(`${TP}.querySelector('.pb-btn[title="Ко всем трекам"]').click(); true`);
      const rowSub = `[...${TP}.querySelectorAll(".tr-row-sub")].map((e) => e.textContent).join("|")`;
      for (let i = 0; i < 30 && !/°C/.test(await run(rowSub)); i++) await sleep(500);
      const wxRow = await run(rowSub);
      check("треки: в строке списка — длительность, км, макс. скорость и погода (температура, ветер, осадки)",
        /^0:01 · [\d,]+ к?м · [\d,]+ км\/ч · -?\d+ °C, [А-Я]{1,2} \d+,\d м\/с, (—|[\d,]+ мм)$/.test(wxRow), wxRow);
      // превью снимков на карте — у каждого своя картинка (было: одно имя у всех, что делались одновременно)
      const thumbs = await run(`(() => { const pic = (c) => { const k = Object.assign(document.createElement("canvas"), { width: 40, height: 30 }), g = k.getContext("2d");
          g.fillStyle = c; g.fillRect(0, 0, 40, 30); return k.toDataURL(); };
        return ${ts}.mapThumbs(["#f00", "#0f0", "#00f"].map((c, i) => ({ id: "test-thumb-" + i, thumb: async () => pic(c) }))); })()`);
      check("треки: превью снимков на карте — у каждого своя картинка", thumbs.length === 3 && thumbs.every(Boolean) && new Set(thumbs).size === 3, JSON.stringify(thumbs));
      await run(`[...${TP}.querySelectorAll(".tr-row")].find((r) => r.textContent.includes("Стоянки")).click(); true`);
      await sleep(800);
      await run(`window.confirm = () => true; document.querySelector('[data-panel="tracks"] .pb-bar .tr-bar-left:last-child .pb-btn:last-child').click(); true`);
      await sleep(500);
    }
    // запись трека (приложение Android): своя подмена AtlasTrack — кнопка над «Навигацией», запись с паузой
    // (два куска), стоп кнопкой — трек в «Моих треках», файл приложения стёрт, линия записи с карты убрана
    await run(`(() => { const lines = [], st = { on: false, start: 0, pausedAt: 0, pausedTotal: 0, dist: 0 };
      window.__rec = lines;
      window.AtlasTrack = { start: () => { Object.assign(st, { on: true, start: Date.now() - 65000, dist: 850, max: 12.5 }); return "ok"; },
        pause: () => { st.pausedAt = Date.now(); lines.push(null); }, resume: () => { st.pausedTotal += Date.now() - st.pausedAt; st.pausedAt = 0; },
        stop: () => { st.on = false; st.pausedAt = 0; }, state: () => JSON.stringify({ ...st, saved: lines.length > 0 }),
        read: (from) => JSON.stringify(lines.slice(from)), clear: () => { if (!st.on) lines.length = 0; } };
      ${ts}.recInit(); return true; })()`);
    await send("Emulation.setGeolocationOverride", { latitude: 59.47, longitude: 24.83, accuracy: 5 });
    await run(`atlas.map.jumpTo({ zoom: 12 }); true`);
    await run(`document.querySelector(".rec-btn").click(); window.__recKinds = [...document.querySelectorAll(".rec-kinds .rec-kind")].map((b) => b.textContent);
      document.querySelector(".rec-kinds [data-kind=run]").click(); window.__recNav = atlas.geo.state().on; window.__recT = Date.now(); for (let i = 0; i < 20; i++) __rec.push([24.83 + i * 0.0005, 59.47, 5, Date.now() - (40 - i) * 1000]); true`);
    // запись началась — ко мне со шкалой 100 м (Грегори 2026-12-02, было 50), как к найденному месту (Грегори 2026-11-22: «приближение при записи
    // трека не происходит»)
    let z50 = {};
    for (let i = 0; i < 20; i++) {
      await sleep(300);
      z50 = await run(`(() => { const lat = atlas.geo.state().position?.[1]; return { zoom: atlas.map.getZoom(), moving: atlas.map.isMoving(),
        want: lat == null ? null : Math.log2((100 * 40075016.686 * Math.cos((lat * Math.PI) / 180)) / (512 * 100)) }; })()`);
      if (z50.want != null && !z50.moving && Math.abs(z50.zoom - z50.want) < 0.3) break;
    }
    await send("Emulation.clearGeolocationOverride");
    check("запись трека: при начале — ко мне, шкала 100 м", z50.want != null && Math.abs(z50.zoom - z50.want) < 0.3, JSON.stringify(z50));
    // крупные цифры: запись — над ⓘ, вплотную над названием места; длинная навигация справа на неё не налезает
    const rc1 = await run(`({ ...${ts}.recState(), row: document.querySelector('[data-panel="tracks"] .tk-rec')?.textContent, hudFit: (() => {
      const rec = document.querySelector(".hud-rec"); let nav = document.querySelector(".hud-nav"); const made = !nav;
      nav ??= document.body.appendChild(Object.assign(document.createElement("div"), { className: "hud hud-nav" }));
      const old = nav.innerHTML; nav.innerHTML = "<b>12,4 км</b><span>1 ч 25 мин</span><span>14:35 <small>прибытие</small></span>";
      const a = rec.getBoundingClientRect(), b = nav.getBoundingClientRect(), cap = document.querySelector(".place-caption")?.getBoundingClientRect(),
        i = document.querySelector(".maplibregl-ctrl-attrib-button")?.getBoundingClientRect();
      nav.innerHTML = old; if (made) nav.remove();
      return { apart: a.right + 8 <= b.left, near: !cap?.height || (cap.top - a.bottom >= 0 && cap.top - a.bottom < 16), overI: !i?.width || Math.abs(a.left - i.left) < 12,
        r: [a.left, a.right, a.bottom, b.left, cap?.top, i?.left].map(Math.round) }; })() })`);
    await run(`document.querySelector('[data-panel="tracks"] .tk-rec .pb-btn').click(); true`);
    await sleep(500);
    const rc2 = await run(`({ paused: document.querySelector(".rec-btn").classList.contains("paused"), row: document.querySelector('[data-panel="tracks"] .tk-rec')?.textContent })`);
    await run(`document.querySelector('[data-panel="tracks"] .tk-rec .pb-btn').click(); for (let i = 0; i < 10; i++) __rec.push([24.85 + i * 0.0005, 59.471, 5, Date.now() - (10 - i) * 1000]); true`);
    await sleep(500);
    // стоп: своё окно «Трек: дата — вид, место» (Отмена, Пауза, Остановить), «Остановить» — итог с цифрами и
    // графиком, вид можно сменить; «Сохранить» — в «Мои треки»
    const rs = await run(`(() => { document.querySelector(".rec-btn").click();
      const title = document.querySelector(".rec-stop .rec-kinds-title")?.textContent, acts = [...document.querySelectorAll(".rec-stop [data-act]")].map((b) => (b.querySelector("svg") && !b.textContent ? b.title : "текст")).join();
      document.querySelector(".rec-stop [data-act=stop]").click();
      return { title, acts, paused: JSON.parse(AtlasTrack.state()).pausedAt > 0, review: document.querySelector(".rec-review .rec-kinds-title")?.textContent,
        facts: document.querySelectorAll(".rec-review .tk-fact").length, chart: !!document.querySelector(".rec-review .tk-chart svg"),
        racts: [...document.querySelectorAll(".rec-review [data-act]")].map((b) => (b.querySelector("svg") && !b.textContent ? b.title : "текст")).join() }; })()`);
    await run(`document.querySelector(".rec-review [data-act=save]").click(); true`);
    for (let i = 0; i < 10 && !(await run(`${ts}.stats().tracks === 1 && !${ts}.recState().finishing`)); i++) await sleep(300);
    const rc3 = await run(`({ ...${ts}.recState(), ...${ts}.stats(), kinds: __recKinds.join(), navOn: __recNav, navOff: !atlas.geo.state().on, kindSaved: ${ts}.recKind(), left: __rec.length, segs: atlas.map.getSource("tracks-rec").serialize().data.features.length, hint: document.querySelector('[data-panel="tracks"] .pb-hint')?.textContent })`);
    check("запись трека: без пути — окно вида активности (выбрали — пишет, навигация включилась); кнопка над «Навигацией», время, км и скорость, пауза, стоп — трек в «Моих треках» из двух кусков, вид — «Бег», навигация выключилась",
      /^Прогулка,Поход,Бег,Велосипед,.*Лыжи беговые,Лыжи горные/.test(rc3.kinds) && rc3.navOn && rc3.navOff && rc3.kindSaved === "run"
      && rc1.btn && rc1.on && /^0:01:0\d$/.test(rc1.time) && rc1.pts === 20 && rc1.line && /^Идёт запись0:01:0\d · 850 м · 45 км\/ч макс$/.test(rc1.row)
      && /^0:01:0\d\n850 м\n45 км\/ч макс$/.test(rc1.pill) && rc1.hudFit.apart && rc1.hudFit.near && rc1.hudFit.overI
      && rc2.paused && /^Запись — пауза/.test(rc2.row) && !rc3.on && rc3.time === "" && rc3.tracks === 1 && /^\d{4}\.\d\d\.\d\d \d\d:\d\d:\d\d — бег/.test(rc3.open) && rc3.left === 0 && rc3.segs === 0
      && /^Трек: \d{4}\.\d\d\.\d\d \d\d:\d\d:\d\d — бег/.test(rs.title) && rs.acts === "Назад,Пауза,Остановить" && rs.paused && /^Трек: /.test(rs.review)
      && rs.facts > 2 && rs.racts === "Назад,Выйти не сохраняя,Сохранить"
      && /кусков записи: 2/.test(rc3.hint), JSON.stringify({ rs, rc1, rc2, rc3 }));
    // приложение: снимки галереи телефона на треке (AtlasPhotos). Нет разрешения — кнопка «Фото из галереи
    // телефона»; дали — в ленте снимок и ролик камеры, снятые за время записи (третий — позже, не на треке; скриншот — не из Camera); второй
    // щелчок — галерея с адресами https://phone.invalid/…
    await run(`(() => { const T = window.__recT, opened = [];
      window.__phone = [{ id: "img:7", name: "PXL_1.jpg", video: false, at: T - 30000 }, { id: "vid:8", name: "PXL_2.mp4", video: true, at: T - 25000 },
        { id: "img:9", name: "PXL_3.jpg", video: false, at: T + 3600000 }, { id: "img:10", name: "Screenshot_1.jpg", video: false, at: T - 20000, folder: "Screenshots" }];
      window.__opened = opened; window.__open = window.open; window.open = (u) => { opened.push(u); return null; };
      window.AtlasPhotos = { a: "none", access() { return this.a; }, ask() { this.a = "all"; setTimeout(() => atlasPhotosChanged()); },
        list: (from, to) => JSON.stringify(__phone.filter((x) => x.at >= from && x.at <= to)), all: () => JSON.stringify(__phone.map((x) => ({ folder: "Camera", ...x }))) };
      atlasPhotosChanged(); return true; })()`);
    await sleep(600);
    const ph1 = await run(`({ btn: [...document.querySelectorAll('[data-panel="tracks"] .tk-edit .text-btn')].map((b) => b.textContent).find((t) => /галере/.test(t)),
      cells: document.querySelectorAll(".tk-photo").length })`);
    await run(`[...document.querySelectorAll('[data-panel="tracks"] .tk-edit .text-btn')].find((b) => /галере/.test(b.textContent)).click(); true`);
    for (let i = 0; i < 10 && (await run(`document.querySelectorAll(".tk-photo").length`)) < 2; i++) await sleep(300);
    const ph2 = await run(`(() => { const cells = [...document.querySelectorAll(".tk-photo")];
      cells[0]?.click(); cells[0]?.click(); const g = atlasGallery();
      return { cells: cells.length, head: [...document.querySelectorAll('[data-panel="tracks"] .tk-section')].map((e) => e.textContent).find((t) => /^Фото/.test(t)),
        src: cells[0]?.querySelector("img").getAttribute("src"), btn: [...document.querySelectorAll('[data-panel="tracks"] .tk-edit .text-btn')].some((b) => /галере/.test(b.textContent)),
        opened: __opened.length, full: g.photos.map((x) => x.full), video: g.photos.map((x) => !!x.video), start: g.start }; })()`);
    await run(`window.open = window.__open; delete window.AtlasPhotos; atlasPhotosChanged(); true`);
    check("приложение: фото из галереи телефона на треке — сперва кнопка разрешения, потом снимок и ролик камеры за время записи (скриншот — нет), галерея",
      ph1.btn === "Фото из галереи телефона" && ph1.cells === 0 && ph2.cells === 2 && ph2.head === "Фото на треке · 2" && ph2.src === "https://phone.invalid/thumb/img/7"
      && !ph2.btn && ph2.opened === 1 && ph2.full.join() === "https://phone.invalid/full/img/7,https://phone.invalid/full/vid/8" && ph2.video.join() === "false,true" && ph2.start === 0,
      JSON.stringify({ ph1, ph2 }));
    await run(`document.querySelector('[data-panel="tracks"] .pb-bar .tr-bar-left:last-child .pb-btn:last-child').click(); true`);
    await sleep(500);
    await run(exitMode);
    await sleep(300);
    // «вне трассы»: приложению уходят трассы и подъёмники вокруг первой точки (квадраты «Спусков» — с устройства,
    // здесь подложены свои), кроме «вне трассы» и ски-тура; уехал с трасс — время на кнопке оранжевое
    await run(`(async () => { const { cacheSet } = await import(new URL("core/storage.js", location.href).href), t = Date.now();
      for (let x = 50; x <= 52; x++) for (let y = 233; y <= 235; y++) {
        const box = [x * 0.2, y * 0.2].map((v) => +v.toFixed(3)), here = x === 51 && y === 234;
        await cacheSet(\`slopes:\${box[0]}:\${box[1]}\`, { t, recs: here ? [
          { osm: "way/1", kind: "downhill", diff: "easy", lines: [[[10.27, 46.99], [10.28, 46.995]]] },
          { osm: "way/2", kind: "downhill", diff: "freeride", lines: [[[10.26, 46.98], [10.265, 46.985]]] },
          { osm: "way/3", kind: "skitour", lines: [[[10.25, 46.98], [10.255, 46.985]]] },
          { osm: "relation/4", kind: "downhill", ref: "4", labelOnly: true, lines: [[[10.27, 46.99], [10.28, 46.995]]] },
          { osm: "way/5", kind: "downhill", diff: "easy", area: true, lines: [[[10.27, 46.99], [10.271, 46.99], [10.271, 46.991], [10.27, 46.99]]] },
          { lift: true, osm: "way/6", kind: "chair_lift", line: [[10.28, 46.995], [10.27, 46.99]] }] : [] });
      }
      const lines = [], st = { on: false, start: 0, pausedAt: 0, pausedTotal: 0, dist: 0, off: 0 };
      window.__rec = lines; window.__slopes = [];
      window.AtlasTrack = { start: () => { Object.assign(st, { on: true, start: Date.now() }); return "ok"; }, pause() {}, resume() {},
        stop: () => { st.on = false; }, state: () => JSON.stringify({ ...st, saved: lines.length > 0 }), read: (from) => JSON.stringify(lines.slice(from)),
        clear: () => { if (!st.on) lines.length = 0; }, setSlopes: (json) => __slopes.push(JSON.parse(json)), __st: st };
      return true; })()`);
    await run(`document.querySelector(".rec-btn").click(); document.querySelector(".rec-kinds [data-kind=ski]").click(); for (let i = 0; i < 5; i++) __rec.push([10.27 + i * 0.0002, 46.99, 2000, Date.now() - (5 - i) * 1000]); true`);
    for (let i = 0; i < 20 && !(await run(`__slopes.length > 0`)); i++) await sleep(300);
    await run(`AtlasTrack.__st.off = 140; true`);
    await sleep(1500);
    const sl = await run(`({ calls: __slopes.length, lines: __slopes[0]?.lines.length, areas: __slopes[0]?.areas.length, flat: __slopes[0]?.lines[0]?.length,
      at: ${ts}.recState().slopesAt?.slice(0, 2), off: ${ts}.recState().offPiste })`);
    // остановили в шторке, а точек нет — окно об этом (без «Назад»), «Закрыть» выключает навигацию
    await run(`AtlasTrack.__st.on = false; __rec.length = 0; true`);
    await sleep(1500);
    const se = await run(`({ nav: atlas.geo.state().on, acts: [...document.querySelectorAll(".rec-review [data-act]")].map((b) => b.title).join(),
      empty: /ни одной точки/.test(document.querySelector(".rec-review")?.textContent), off: document.querySelector(".rec-review [data-act=save]")?.disabled })`);
    await run(`document.querySelector(".rec-review [data-act=discard]")?.click(); true`);
    await sleep(1000);
    Object.assign(se, { navOff: !(await run(`atlas.geo.state().on`)), gone: !(await run(`!!document.querySelector(".rec-kinds")`)) });
    check("вне трассы: приложению — трассы и подъёмник вокруг места записи (без «вне трассы», ски-тура), уехал — кнопка оранжевая",
      sl.calls === 1 && sl.lines === 2 && sl.areas === 1 && sl.flat === 4 && sl.at?.[1] === 46.99 && sl.off && !(await run(`${ts}.recState().on`)), JSON.stringify(sl));
    check("запись без единой точки: остановили в шторке — окно «ни одной точки», «Сохранить» видна, но неактивна, «Закрыть» — навигация выключилась",
      se.acts === "Закрыть,Сохранить — нет ни одной точки" && se.off && se.empty && se.navOff && se.gone, JSON.stringify(se));
    check("треки: закрыть — линии с карты убраны",await run(`document.querySelector('[data-panel="tracks"]').hidden && !atlas.map.getLayer("tracks-line")`));
    await run(closeLayers);
  }
}
