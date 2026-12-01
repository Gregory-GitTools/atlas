// Большой компас поверх карты (ROADMAP «Навигация дальше»: «большой прозрачный компас поверх карты (из барабана)»):
// роза ветров на середине экрана — поворачивается и ложится вместе с картой, как стрелка кнопки компаса; прозрачная,
// щелчки и пальцы проходят на карту. Без сети, ничего не отправляет
import { register } from "../core/modules.js";

const svg = (inner) => `<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor">${inner}</svg>`;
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

register({
  id: "layers/compass",
  kind: "layer",
  title: "Компас",
  hint: "Большой компас поверх карты",
  icon: svg('<path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm0 2a8 8 0 1 1 0 16 8 8 0 0 1 0-16zm4.2 3.8-6.1 2.3-2.3 6.1 6.1-2.3zM12 10.8a1.2 1.2 0 1 1 0 2.4 1.2 1.2 0 0 1 0-2.4z"/>'),
  enable({ map }) {
    box ??= Object.assign(document.createElement("div"), { className: "big-compass", innerHTML: ROSE });
    rose = box.firstElementChild;
    const c = map.getContainer();
    c.insertBefore(box, c.querySelector(".maplibregl-control-container"));
    follow = () => { rose.style.transform = `rotateX(${map.getPitch()}deg) rotate(${-map.getBearing()}deg)`; };
    map.on("move", follow);
    follow();
  },
  disable({ map }) {
    if (follow) map.off("move", follow);
    follow = null;
    box?.remove();
  },
});
