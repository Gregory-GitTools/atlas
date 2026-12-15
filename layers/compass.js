// Большой компас поверх карты (ROADMAP «Навигация дальше»: «большой прозрачный компас поверх карты (из барабана)»):
// лучи-деления и буквы сторон света по кругу на середине экрана — поворачиваются и ложатся вместе с картой, как стрелка кнопки компаса; прозрачные,
// щелчки и пальцы проходят на карту. Без сети, ничего не отправляет
import { register, toggle, modules } from "../core/modules.js";
import { on } from "../core/events.js";

// Лучи-деления и буквы (Грегори 2026-12-09: сначала «убрать круг и стрелку. Оставить только вертикальные буквы»,
// потом «добавим лучи деления окружности и буквы СЗ, СВ, ЮВ, ЮЗ… только тонкие контуры… красную заливку у одной
// буквы С»): круга нет — только лучи через 7,5°, длиннее на 22,5°, самые длинные — на сторонах света; толщина — в точках экрана, как контур букв («намного тоньше»). Лучи лежат
// вместе с картой (на телефоне — с телефоном); буквы едут по кругу снаружи лучей, но сами к экрану лицом и стоят
// прямо (Грегори 2026-12-05). Рамка svg — круг букв: по ней считаются радиус и наклон
const ticks = Array.from({ length: 48 }, (_, i) => {
  const len = i % 6 === 0 ? 16 : i % 3 === 0 ? 11 : 6, w = i % 6 === 0 ? 1.2 : 1;
  return `<line x1="100" y1="6" x2="100" y2="${6 + len}" stroke-width="${w}" vector-effect="non-scaling-stroke" transform="rotate(${i * 7.5} 100 100)"/>`;
}).join("");
const SIDES = [["С", 0], ["СВ", 45], ["В", 90], ["ЮВ", 135], ["Ю", 180], ["ЮЗ", 225], ["З", 270], ["СЗ", 315]];
// буквы, кроме С севера, — одной линией той же толщины, что лучи, все в рост С (Грегори 2026-12-10: «одного размера
// и одной линией. Без пустоты»): штрихи по высоте 1…13, ширина — вторым числом
const GLYPH = {
  С: ["M9.5 3.2C8.7 1.8 7.3 1 5.5 1 2.9 1 1 3.4 1 7s1.9 6 4.5 6c1.8 0 3.2-.8 4-2.2", 10.5],
  В: ["M1.5 1v12h5c2.3 0 3.5-1.2 3.5-3.1S8.8 6.9 6.5 6.9h-5M6.5 6.9c1.9 0 2.9-1.1 2.9-2.9S8.4 1 6.5 1h-5", 11],
  З: ["M1.3 3.3C2 1.8 3.6 1 5.3 1c2.4 0 3.8 1.3 3.8 3s-1.5 3-3.8 3H4.2M5.3 7c2.6 0 4.2 1.2 4.2 3s-1.7 3-4.2 3c-2 0-3.5-.8-4.3-2.4", 10.8],
  Ю: ["M1.5 1v12M1.5 7h3M4.5 7a4.3 6 0 1 0 8.6 0 4.3 6 0 1 0-8.6 0", 14.5],
};
const word = (t) => {
  let x = 0;
  const d = [...t].map((ch) => { const [g, w] = GLYPH[ch], out = `<path transform="translate(${x} 0)" d="${g}"/>`; x += w + 1.2; return out; }).join("");
  x -= 1.2;
  return `<svg viewBox="0 0.2 ${x} 13.6" style="width:${(x / 13.6 * 0.8).toFixed(3)}em"><g fill="none" stroke-linecap="round" stroke-linejoin="round">${d}</g></svg>`;
};
// цвета (Грегори 2026-12-15): С — красная, Ю — синяя, остальные — салатовые, лучи — оранжевые; оттенки — в CSS по карте
const LETTERS = SIDES.map(([t, a]) => `<span class="rose-letter${a ? (a === 180 ? " south" : "") : " north"}" data-a="${a}" data-t="${t}">${a ? word(t) : t}</span>`).join("");
const ROSE = `<svg viewBox="0 0 200 200"><g class="rose-ticks">${ticks}</g></svg>${LETTERS}`;

let box = null, rose = null, follow = null;

// Гироскоп (Грегори 2026-12-02: «компас немного оживить… графику не меняй, просто добавить наклон телефона; на
// компьютере наклона не надо»; потом: «при любом наклоне идёт кивок, а потом откат… компас при вертикальном
// расположении телефона под углом 15°… плавно ложится на поверхность, плоско, при наклоне телефона 15° и остаётся
// лежать без наклона при меньших углах»): берётся только, насколько экран отклонён от горизонтали — угол между
// экраном и столом, acos(cos β · cos γ), одинаково стоя и лёжа, без сторон; до 15° роза плоская, к вертикальному
// телефону плавно наклоняется до 15°. Никакого «отката» — держите под углом, роза так и остаётся. Поворот —
// по-прежнему вместе с картой
// сенсорный экран — как у ленты снимков (touchUI): без наведения мышью, с касаниями или узкий (телефон, планшет,
// магнитола); на компьютере событий наклона всё равно нет
const touch = () => matchMedia("(hover: none)").matches || navigator.maxTouchPoints > 0 || innerWidth <= 600;
// Грегори 2026-12-02, после 1.25 («реакция очень слабая и только в 3D; осталась привязка к наклону 3D-карты»):
// роза — как диск, лежащий на столе: насколько подняли телефон, на столько она и ложится (минус FLAT), у
// вертикального телефона видна под 15° к взгляду (наклон 75°); до FLAT° — плоская. Наклон карты на телефоне
// розу не трогает — только телефон; на компьютере, как раньше, роза ложится с картой
// Магнитола (Грегори 2026-12-09: «компас в машине не наклоняется»): сенсорная, а датчика наклона нет или он шлёт
// одни нули — тогда роза ложится с картой, как на компьютере; первые живые данные датчика — роза переходит на него
// плавно, с того наклона, что был
const FLAT = 15, MAX = 75;
let want = 0, lean = 0, raf = 0, lastT = 0, gyro = false;
const leanOf = (t) => Math.max(0, Math.min(MAX, t - FLAT));
const glide = () => {
  raf = 0;
  // плавно, без дрожи датчика: догоняет за ~0,5 с при любой частоте кадров
  const now = performance.now(), dt = lastT ? Math.min(0.25, (now - lastT) / 1000) : 1 / 60;
  lastT = now;
  lean += (want - lean) * (1 - Math.exp(-dt / 0.15));
  if (Math.abs(want - lean) < 0.05) lean = want;
  follow?.();
  if (lean !== want) raf = requestAnimationFrame(glide); else lastT = 0;
};
const onTilt = (e) => {
  if (e.beta == null || e.gamma == null || (!gyro && !e.alpha && !e.beta && !e.gamma)) return;
  if (!gyro) { gyro = true; lean = window.atlas?.map?.getPitch() || 0; }
  const r = Math.PI / 180, t = Math.acos(Math.max(-1, Math.min(1, Math.cos(e.beta * r) * Math.cos(e.gamma * r)))) / r;
  want = leanOf(t);
  if (!raf) raf = requestAnimationFrame(glide);
};

// для проверки: сенсорный ли экран и текущий крен
window.atlasCompass = () => ({ touch: touch(), gyro, want, lean });

// «С» на кнопке компаса (Грегори 2026-12-02: «увязать его с кнопкой компаса С. Не зря же мы её делали»):
// перешли в «Север» — большой компас включается; ушли из «Севера» — выключается, если его включил «С»
const ID = "layers/compass", me = () => modules("layer").find((m) => m.id === ID);
let byNorth = false, lastMode = null;
on("compass-mode", async ({ mode }) => {
  const was = lastMode;
  lastMode = mode;
  const ctx = window.atlas?.ctx;
  if (!ctx || was === null) return; // при запуске — только запомнить режим
  // включается, когда карта довернулась на север: включение слоя посреди поворота обрывало его (карта
  // оставалась наклонённой и повёрнутой)
  if (mode === "north" && was !== "north" && !me()?.active) {
    byNorth = true;
    if (ctx.map.isMoving()) await new Promise((r) => ctx.map.once("moveend", r));
    if (lastMode === "north" && byNorth && !me()?.active) await toggle(ID, ctx, true, { by: "compass" });
  }
  else if (mode !== "north" && was === "north" && byNorth) { byNorth = false; if (me()?.active) await toggle(ID, ctx, false); }
});

register({
  id: ID,
  kind: "layer",
  solo: true, // своя кнопка прямо в барабане «Слои», без меню
  title: "Компас",
  hint: "Большой компас поверх карты; на телефоне кренится вслед за наклоном. Режим «С» у кнопки компаса включает его сам",
  // роза во всю кнопку — без кружка (Грегори 2026-12-02: «кружок в кружке»)
  icon: '<svg viewBox="0 0 24 24" width="28" height="28" fill="currentColor"><path d="M12 0.5 14.6 9.4 23.5 12 14.6 14.6 12 23.5 9.4 14.6 0.5 12 9.4 9.4Z" opacity=".45"/><path d="M12 0.5 14.6 9.4H9.4ZM12 23.5 9.4 14.6h5.2Z"/><path d="M4.6 4.6 10.6 10.6 13.4 13.4 19.4 19.4M19.4 4.6 13.4 10.6 10.6 13.4 4.6 19.4" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" fill="none" opacity=".45"/><circle cx="12" cy="12" r="1.8"/></svg>',
  enable({ map }) {
    box ??= Object.assign(document.createElement("div"), { className: "big-compass", innerHTML: ROSE });
    rose = box.firstElementChild;
    const c = map.getContainer();
    c.insertBefore(box, c.querySelector(".maplibregl-control-container"));
    want = lean = lastT = 0;
    const phone = touch();
    const letters = [...box.querySelectorAll(".rose-letter")];
    for (const el of letters) el.querySelectorAll("path").forEach((p) => p.setAttribute("vector-effect", "non-scaling-stroke"));
    follow = () => {
      const x = Math.round((phone && gyro ? lean : map.getPitch()) * 10) / 10, b = map.getBearing();
      rose.style.transform = `rotateX(${x}deg) rotate(${-b}deg)`;
      // буква — у конца луча (94 из 200), поворот и наклон сняты обратно: буква прямо к экрану; от конца луча — ещё
      // отступ по экрану наружу, на пол-буквы: у наклонённого круга дальние буквы иначе наезжают на шкалу
      const R = rose.clientWidth * 0.47, cx = Math.cos(x * Math.PI / 180);
      for (const el of letters) {
        const a = Math.round((Number(el.dataset.a) - b) * 10) / 10, r = a * Math.PI / 180;
        const ux = Math.sin(r), uy = -Math.cos(r) * cx, n = Math.hypot(ux, uy) || 1;
        const gap = (Math.abs(ux / n) * el.offsetWidth + Math.abs(uy / n) * el.offsetHeight) / 2 + el.offsetHeight * 0.25;
        el.style.transform = `translate(-50%, -50%) rotateX(${x}deg) rotate(${a}deg) translateY(${-R}px) rotate(${-a}deg) rotateX(${-x}deg) `
          + `translate(${Math.round(ux / n * gap)}px, ${Math.round(uy / n * gap)}px)`;
      }
    };
    map.on("move", follow);
    if (touch()) addEventListener("deviceorientation", onTilt);
    follow();
  },
  disable({ map }) {
    if (follow) map.off("move", follow);
    follow = null;
    removeEventListener("deviceorientation", onTilt);
    cancelAnimationFrame(raf); raf = 0;
    byNorth = false;
    box?.remove();
  },
});
