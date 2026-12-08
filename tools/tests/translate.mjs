// Переводчик (core/translate.js): модели — из временной папки тестового сервера (/_translate/, tools/test.mjs).
// Перевод ru → et через английский в воркере, файлы — в «Месте на устройстве»; «Свои фразы» в разговорнике:
// перевести, сохранить, удалить; флажок «Переводчик» у поездки в настройках
export default async function ({ check, run, shot, sleep, want }) {
  if (!want("core/translate")) return;
  const tr = await run(`(async () => { const t = await import("./core/translate.js"); const idx = await t.translatorReady();
    const t0 = performance.now();
    const out = await t.translate(["Где вокзал?", "Спасибо, очень вкусно!"], "ru", "et").catch((e) => "ошибка: " + e.message);
    const ms = Math.round(performance.now() - t0);
    const back = await t.translate("Tänan, väga maitsev!", "et", "ru").catch((e) => "ошибка: " + e.message);
    const { models } = await import("./core/storage.js");
    return { index: !!idx, et: t.canTranslate("ru", "et-EE"), zh: t.canTranslate("ru", "zh"), out, back, ms, models: Object.keys(models()).filter((k) => k.startsWith("translate")) }; })()`);
  check("переводчик: ru → et и et → ru без сети, модели — в «Месте на устройстве»", tr.index && tr.et && !tr.zh && Array.isArray(tr.out)
    && tr.out.length === 2 && tr.out.every((s) => s && !/[а-яё]/i.test(s)) && /[а-яё]/i.test(tr.back)
    && ["translate-engine", "translate-ru-en", "translate-en-et", "translate-et-en", "translate-en-ru"].every((k) => tr.models.includes(k)), JSON.stringify(tr));

  // свои фразы в эстонском разговорнике
  const own = await run(`(async () => { const wait = async (f) => { for (let i = 0; i < 100 && !f(); i++) await new Promise((r) => setTimeout(r, 200)); return f(); };
    localStorage.removeItem("atlas.phrases.own.et-EE");
    (await import("./core/events.js")).emit("language-open", { key: "et-EE" });
    const input = await wait(() => document.querySelector('[data-panel="languages"] .pb-own-input'));
    if (!input) return { input: false, title: document.querySelector('[data-panel="languages"] .panel-title span')?.textContent };
    input.closest(".pb-section").querySelector(".pb-sec-title").click();
    input.value = "Где здесь аптека?";
    input.nextElementSibling.click();
    const res = await wait(() => document.querySelector(".pb-own-out .pb-phrase"));
    const foreign = res?.querySelector(".pb-foreign").textContent;
    document.querySelector(".pb-own-out .text-btn").click();
    const saved = await wait(() => document.querySelector(".pb-own-item"));
    const stored = JSON.parse(localStorage.getItem("atlas.phrases.own.et-EE") || "[]");
    const inPlayer = (await import("./core/modules.js")).modules().find((m) => m.id === "content/languages").stats().phrases;
    return { input: true, foreign, saved: !!saved, stored, inPlayer }; })()`);
  await run(`document.querySelector(".pb-own").closest(".pb-section").scrollIntoView({ block: "start" }); true`);
  await shot("98-translate-own");
  const del = await run(`(async () => { document.querySelector(".pb-own-item .pb-btn").click();
    await new Promise((r) => setTimeout(r, 200));
    return { left: document.querySelectorAll(".pb-own-item").length, open: !document.querySelector(".pb-own-input").closest(".pb-section").classList.contains("shut"),
      after: JSON.parse(localStorage.getItem("atlas.phrases.own.et-EE") || "[]").length }; })()`);
  Object.assign(own, del);
  check("переводчик: «Свои фразы» — перевести, сохранить, удалить", own.input && own.foreign && !/[а-яё]/i.test(own.foreign) && own.saved
    && own.stored.length === 1 && own.stored[0].ru === "Где здесь аптека?" && own.left === 0 && own.open && own.after === 0, JSON.stringify(own));
  // разговор вживую: «Я» — по-русски → эстонский, «Собеседник» — эстонский → по-русски; новая реплика сверху
  const talk = await run(`(async () => { const wait = async (f) => { for (let i = 0; i < 100 && !f(); i++) await new Promise((r) => setTimeout(r, 200)); return f(); };
    const [me, you] = document.querySelectorAll('[data-panel="languages"] .pb-talk-btn');
    if (!me) return { buttons: false };
    const w0 = me.getBoundingClientRect().width;
    window.__heard = "Где вокзал?"; me.click();
    const on = me.classList.contains("on");
    const a = await wait(() => document.querySelector(".pb-talk-lines .pb-phrase"));
    window.__heard = "Tänan, väga maitsev!"; you.click();
    await wait(() => document.querySelectorAll(".pb-talk-lines .pb-phrase").length === 2);
    const lines = [...document.querySelectorAll(".pb-talk-lines .pb-phrase")].map((b) => [b.querySelector(".pb-ru").textContent, b.querySelector(".pb-foreign").textContent]);
    return { msg: me.closest(".pb-sec-body").querySelector(".pb-own-out").textContent, buttons: [me.textContent, you.textContent], on, off: !me.classList.contains("on"), sameWidth: me.getBoundingClientRect().width === w0, first: !!a, lines }; })()`);
  await run(`document.querySelector(".pb-talk").closest(".pb-section").scrollIntoView({ block: "start" }); true`);
  await shot("98-translate-talk");
  check("переводчик: «Разговор» — «Я» по-русски → язык страны, «Собеседник» → по-русски, новая сверху", talk.buttons?.[0] === "Я" && talk.on && talk.off
    && talk.sameWidth && talk.lines?.length === 2 && talk.lines[1][0] === "Где вокзал?" && !/[а-яё]/i.test(talk.lines[1][1])
    && talk.lines[0][0] === "Tänan, väga maitsev!" && /[а-яё]/i.test(talk.lines[0][1]), JSON.stringify(talk));
  // камера: «снимок» — нарисованная вывеска с эстонским текстом; строки — рамками на снимке и списком с переводом
  const cam = await run(`(async () => { const wait = async (f, n = 300) => { for (let i = 0; i < n && !f(); i++) await new Promise((r) => setTimeout(r, 200)); return f(); };
    const take = [...document.querySelectorAll('[data-panel="languages"] .pb-talk-btn')].find((b) => /вывеск/.test(b.textContent));
    if (!take) return { button: false };
    take.closest(".pb-section").querySelector(".pb-sec-title").click();
    const c = Object.assign(document.createElement("canvas"), { width: 900, height: 360 });
    const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, 900, 360); g.fillStyle = "#000"; g.font = "bold 64px Arial";
    g.fillText("Apteek", 60, 120); g.fillText("Avatud iga päev", 60, 260);
    const blob = await new Promise((r) => c.toBlob(r, "image/png"));
    const input = take.parentElement.querySelector('input[type=file]');
    const dt = new DataTransfer(); dt.items.add(new File([blob], "silt.png", { type: "image/png" })); input.files = dt.files;
    input.dispatchEvent(new Event("change"));
    const t0 = performance.now();
    await wait(() => document.querySelector(".pb-cam-pic") || /Не получилось/.test(take.parentElement.textContent));
    const rows = [...document.querySelectorAll(".pb-cam .pb-phrase")].map((b) => [b.querySelector(".pb-ru").textContent, b.querySelector(".pb-foreign").textContent]);
    const marks = document.querySelectorAll(".pb-cam-mark");
    marks[1]?.click();
    return { button: true, ms: Math.round(performance.now() - t0), rows, marks: marks.length, picked: document.querySelectorAll(".pb-cam .pb-phrase.on").length,
      msg: take.parentElement.querySelector(".pb-own-out").textContent }; })()`);
  await run(`document.querySelector(".pb-cam")?.closest(".pb-section").scrollIntoView({ block: "start" }); true`);
  await shot("98-translate-camera");
  check("переводчик: «Камера» — строки со снимка рамками и списком с переводом на русский", cam.button && cam.rows?.length === 2 && cam.marks === 2
    && /apteek/i.test(cam.rows[0][0]) && /аптек/i.test(cam.rows[0][1]) && /[а-яё]/i.test(cam.rows[1][1]) && cam.picked === 1, JSON.stringify(cam));
  await run(`document.querySelector('[data-panel="languages"] .panel-btn[title=Закрыть]')?.click(); true`);

  // текст без пометки языка (описание из OSM, подпись Commons): язык угадывается, «Перевести» — и обратно «Оригинал»
  const guess = await run(`(async () => { const { guessLang } = await import("./core/guess-lang.js");
    const g = ["The old lighthouse was built in 1860 and is open to visitors in summer.", "Vana tuletorn ehitati 1860. aastal ja see on suvel külastajatele avatud.",
      "Vanha majakka rakennettiin vuonna 1860 ja se on avoinna kesällä.", "Der alte Leuchtturm wurde 1860 gebaut und ist im Sommer geöffnet.",
      "Старый маяк построен в 1860 году.", "Tallinn 2019"].map(guessLang);
    const { translateRow } = await import("./core/place-info.js");
    const text = "View of the Old Town from the hill";
    const el = Object.assign(document.createElement("div"), { textContent: text });
    const row = translateRow(el, text), b = row?.querySelector("button");
    b?.click();
    for (let i = 0; i < 100 && b?.textContent !== "Оригинал"; i++) await new Promise((r) => setTimeout(r, 200));
    const ru = el.textContent;
    b?.click();
    return { g, button: !!b, ru, back: el.textContent === text, none: translateRow(el, "Старый город с холма") === null }; })()`);
  check("переводчик: язык описания или подписи угадывается (финский и немецкий — не эстонский), «Перевести» ↔ «Оригинал»",
    JSON.stringify(guess.g) === JSON.stringify(["en", "et", null, null, "ru", null]) && guess.button && /[а-яё]/i.test(guess.ru) && guess.back && guess.none, JSON.stringify(guess));

  // флажок у поездки
  const flag = await run(`(async () => { (await import("./core/events.js")).emit("settings-open"); await new Promise((r) => setTimeout(r, 500));
    const c = document.querySelector('[data-key="trip.translate"]'); const r = { flag: !!c, checked: c?.checked, text: c?.parentElement.textContent };
    document.querySelector('[data-panel="settings"] .panel-btn[title=Закрыть]')?.click(); return r; })()`);
  check("переводчик: флажок «Переводчик» у поездки (выключен)", flag.flag && flag.checked === false && /Переводчик/.test(flag.text), JSON.stringify(flag));
  await sleep(300);
}
