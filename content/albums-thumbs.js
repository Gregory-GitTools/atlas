// Миниатюры снимков «Моих альбомов» (content/albums.js): квадрат для ленты и сетки и картинка в белой рамке для
// карты (p.img, p.imgData) — по две за раз, только нужные; кадр ролика, HEIC с кэшем на устройстве; крупный
// снимок своего файла. Миниатюра готова — onThumb(p): альбомы кладут её на карту
import { cacheGet, cacheSet } from "../core/storage.js";
import { HEIC_RE, heicBitmap, heicViewable } from "../core/heic.js";

const THUMB = 240, MAP_THUMB = 88; // миниатюра ленты и сетки; на карте — 44 px в белой рамке
export const onThumb = (fn) => { done = fn; };
const queue = [];
let working = 0, done = () => {};
export const fileOf = async (p) => (p.handle ? p.handle.getFile() : (await fetch(p.url)).blob());
// first — клетка на экране: вперёд очереди (иначе в большой папке она ждёт, пока сделаются миниатюры для карты)
export function thumbOf(p, first = false) {
  if (p.thumbing) {
    const i = first ? queue.findIndex((q) => q[0] === p) : -1;
    if (i > 0) queue.unshift(...queue.splice(i, 1));
    return p.thumbing;
  }
  p.thumbing = new Promise((resolve) => { if (first) queue.unshift([p, resolve]); else queue.push([p, resolve]); pump(); });
  return p.thumbing;
}
function pump() {
  while (working < 2 && queue.length) {
    const [p, resolve] = queue.shift();
    working++;
    makeThumb(p).catch(() => {}).finally(() => { working--; resolve(p.thumb); pump(); });
  }
}
// кадр ролика — своей миниатюры у него нет: грузим в <video> и рисуем кадр чуть от начала (первый
// бывает чёрным); кодек, который браузер молча не умеет (HEVC без поддержки видеокарты), — не ждём
// дольше 8 секунд (опыт travel-earth: иначе такой ролик забивал очередь миниатюр)
async function frameOf(blob) {
  const url = URL.createObjectURL(blob);
  try {
    const v = Object.assign(document.createElement("video"), { muted: true, preload: "auto", src: url });
    await new Promise((resolve, reject) => {
      v.onloadeddata = resolve;
      v.onerror = () => reject(new Error("ролик не читается"));
      setTimeout(() => reject(new Error("ролик не загрузился")), 8000);
    });
    if (!v.videoWidth) throw new Error("картинку ролика браузер не умеет"); // HEVC: звук есть, картинки нет
    await new Promise((resolve) => { v.onseeked = resolve; v.currentTime = Math.min(0.3, (v.duration || 1) / 10); setTimeout(resolve, 500); });
    return await createImageBitmap(v, { resizeWidth: 480, resizeHeight: Math.round((480 * v.videoHeight) / v.videoWidth), resizeQuality: "medium" });
  } finally { URL.revokeObjectURL(url); }
}
// HEIC в Chrome раскрывает декодер — около секунды на снимок: готовая миниатюра 480 px помнится на устройстве
// (`thumb/<ключ снимка>`, файл поменялся — ключ другой), второй раз альбом открывается сразу
async function heicThumb(p) {
  const file = await fileOf(p);
  const key = `thumb/${p.handle ? `local/${p.path}|${file.size}|${file.lastModified}` : p.key}`;
  const hit = await cacheGet(key).catch(() => null);
  if (hit instanceof Blob) return createImageBitmap(hit);
  const bmp = await heicBitmap(file, { resizeWidth: 480, resizeQuality: "medium" });
  const c = Object.assign(document.createElement("canvas"), { width: bmp.width, height: bmp.height });
  c.getContext("2d").drawImage(bmp, 0, 0);
  c.toBlob((b) => b && cacheSet(key, b).catch(() => {}), "image/jpeg", 0.85);
  return bmp;
}
async function makeThumb(p) {
  // поворот из EXIF браузер учитывает сам (imageOrientation по умолчанию — from-image)
  const bmp = p.thumbUrl ? await createImageBitmap(await fetch(p.thumbUrl).then((r) => (r.ok ? r.blob() : Promise.reject(new Error(r.status)))))
    : p.video ? await frameOf(p.proxy ? await p.proxy.getFile() : await fileOf(p)).catch((err) => { p.noFrame = true; throw err; })
    : HEIC_RE.test(p.name) ? await heicThumb(p)
    : await createImageBitmap(await fileOf(p), { resizeWidth: 480, resizeQuality: "medium" });
  const side = Math.min(bmp.width, bmp.height), sx = (bmp.width - side) / 2, sy = (bmp.height - side) / 2;
  const c = Object.assign(document.createElement("canvas"), { width: THUMB, height: THUMB });
  c.getContext("2d").drawImage(bmp, sx, sy, side, side, 0, 0, THUMB, THUMB);
  p.thumb = URL.createObjectURL(await new Promise((r) => c.toBlob(r, "image/jpeg", 0.85)));
  // на карте — квадрат в тонкой белой скруглённой рамке, как у снимков Commons
  const m = Object.assign(document.createElement("canvas"), { width: MAP_THUMB, height: MAP_THUMB }).getContext("2d");
  const border = 3;
  m.beginPath(); m.roundRect(0, 0, MAP_THUMB, MAP_THUMB, 12); m.fillStyle = "#fff"; m.fill();
  m.beginPath(); m.roundRect(border, border, MAP_THUMB - 2 * border, MAP_THUMB - 2 * border, 12 - border); m.clip();
  m.drawImage(bmp, sx, sy, side, side, border, border, MAP_THUMB - 2 * border, MAP_THUMB - 2 * border);
  p.img = `my-${p.id.replace("/", "-")}`;
  p.imgData = m.getImageData(0, 0, MAP_THUMB, MAP_THUMB);
  done(p);
}
// крупный снимок своего файла — адрес держится для 8 последних
// (у живого фото — и его ролик: kind "live")
const fulls = [];
export async function fullOf(f, id) {
  if (f.url) return HEIC_RE.test(f.name) && !f.phone ? fullOf({ ...f, url: "", handle: { getFile: () => fileOf(f) } }, id) : f.url;
  const hit = fulls.find((x) => x.id === id);
  if (hit) return hit.url;
  const file = await f.handle.getFile();
  const url = URL.createObjectURL(HEIC_RE.test(f.name) ? await heicViewable(file) : file);
  fulls.push({ id, url });
  if (fulls.length > 8) URL.revokeObjectURL(fulls.shift().url);
  return url;
}
// окно галереи переписало снимок — его крупный снимок заново
export function forgetFull(id) {
  const i = fulls.findIndex((x) => x.id === id);
  if (i >= 0) URL.revokeObjectURL(fulls.splice(i, 1)[0].url);
}
