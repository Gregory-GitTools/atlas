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
  await run(`document.querySelector('[data-panel="languages"] .panel-btn[title=Закрыть]')?.click(); true`);

  // флажок у поездки
  const flag = await run(`(async () => { (await import("./core/events.js")).emit("settings-open"); await new Promise((r) => setTimeout(r, 500));
    const c = document.querySelector('[data-key="trip.translate"]'); const r = { flag: !!c, checked: c?.checked, text: c?.parentElement.textContent };
    document.querySelector('[data-panel="settings"] .panel-btn[title=Закрыть]')?.click(); return r; })()`);
  check("переводчик: флажок «Переводчик» у поездки (выключен)", flag.flag && flag.checked === false && /Переводчик/.test(flag.text), JSON.stringify(flag));
  await sleep(300);
}
