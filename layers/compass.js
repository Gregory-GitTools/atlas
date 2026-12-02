// Большой компас поверх карты (ROADMAP «Навигация дальше»: «большой прозрачный компас поверх карты (из барабана)»):
// роза ветров на середине экрана — поворачивается и ложится вместе с картой, как стрелка кнопки компаса; прозрачная,
// щелчки и пальцы проходят на карту. Без сети, ничего не отправляет
import { register, toggle, modules } from "../core/modules.js";
import { on } from "../core/events.js";

// деления через 10°, длиннее через 30°; буквы сторон света; север — красный клин
const ticks = Array.from({ length: 36 }, (_, i) => {
  const long = i % 3 === 0;
  return `<line x1="100" y1="6" x2="100" y2="${long ? 18 : 12}" stroke-width="${long ? 2.5 : 1.5}" transform="rotate(${i * 10} 100 100)"/>`;
}).join("");
const letters = [["С", 0], ["В", 90], ["Ю", 180], ["З", 270]]
  .map(([t, a]) => `<text x="100" y="40" transform="rotate(${a} 100 100)" text-anchor="middle" font-size="${a ? 17 : 20}">${t}</text>`).join("");
const ROSE = `<svg viewBox="0 0 200 200"><g fill="none" stroke="#fff"><circle cx="100" cy="100" r="94" stroke-width="2.5"/>${ticks}</g>
<path d="M100 48 109 100 100 152 91 100Z" fill="none" stroke="#fff" stroke-width="2"/><path d="M100 48 109 100H91Z" fill="#e53935"/>
<g fill="#fff" font-family="Arial, sans-serif" font-weight="700">${letters}</g></svg>`;

let box = null, rose = null, follow = null;

// Гироскоп (Грегори 2026-12-02: «компас немного оживить… графику не меняй, просто добавить наклон телефона; на
// компьютере наклона не надо»): на сенсорном экране роза кренится вслед за наклоном телефона и плавно
// возвращается, когда телефон держат ровно, — как диск гироскопа; «ровно» — как его держат сейчас (среднее за
// ~2 с), так что в руке под любым углом роза не ложится плашмя. Поворот по-прежнему вместе с картой
// сенсорный экран — как у ленты снимков (touchUI): без наведения мышью, с касаниями или узкий (телефон, планшет,
// магнитола); на компьютере событий наклона всё равно нет
const touch = () => matchMedia("(hover: none)").matches || navigator.maxTouchPoints > 0 || innerWidth <= 600;
const LIMIT = 35; // крен не больше, градусов
let tilt = { x: 0, y: 0 }, base = null, lastT = 0, raf = 0;
const clamp = (v) => Math.max(-LIMIT, Math.min(LIMIT, v));
const onTilt = (e) => {
  if (e.beta == null || e.gamma == null) return;
  const now = performance.now(), dt = lastT ? Math.min(0.2, (now - lastT) / 1000) : 0;
  lastT = now;
  // лёжа (магнитола, планшет) оси экрана меняются местами
  const a = (screen.orientation?.angle ?? window.orientation ?? 0) || 0;
  const raw = a === 90 ? { x: -e.gamma, y: e.beta } : a === -90 || a === 270 ? { x: e.gamma, y: -e.beta } : { x: e.beta, y: e.gamma };
  if (!base) base = { ...raw };
  const k = 1 - Math.exp(-dt / 2); // «ровно» догоняет за ~2 с
  base.x += (raw.x - base.x) * k; base.y += (raw.y - base.y) * k;
  tilt = { x: clamp(raw.x - base.x), y: clamp(raw.y - base.y) };
  if (!raf) raf = requestAnimationFrame(() => { raf = 0; follow?.(); });
};

// для проверки: сенсорный ли экран и текущий крен
window.atlasCompass = () => ({ touch: touch(), tilt, base });

// «С» на кнопке компаса (Грегори 2026-12-02: «увязать его с кнопкой компаса С. Не зря же мы её делали»):
// перешли в «Север» — большой компас включается; ушли из «Севера» — выключается, если его включил «С»
const ID = "layers/compass", me = () => modules("layer").find((m) => m.id === ID);
let byNorth = false, lastMode = null;
on("compass-mode", async ({ mode }) => {
  const was = lastMode;
  lastMode = mode;
  const ctx = window.atlas?.ctx;
  if (!ctx || was === null) return; // при запуске — только запомнить режим
  if (mode === "north" && was !== "north" && !me()?.active) { byNorth = true; await toggle(ID, ctx, true, { by: "compass" }); }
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
    tilt = { x: 0, y: 0 }; base = null; lastT = 0;
    follow = () => {
      const x = Math.max(-80, Math.min(80, map.getPitch() + tilt.x));
      const r1 = (v) => Math.round(v * 10) / 10 || 0; // без «-0»
      rose.style.transform = `rotateX(${r1(x)}deg) rotateY(${r1(-tilt.y)}deg) rotate(${-map.getBearing()}deg)`;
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
