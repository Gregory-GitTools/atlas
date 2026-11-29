// Поиск повторов в своих папках (окно — в content/albums.js): одинаковые файлы (размер, потом SHA-256), похожие
// снимки (одна секунда съёмки и dHash), какую копию оставить, перенос лишней в «[Повторы]» тем же путём
import { HEIC_RE, heicBitmap } from "../core/heic.js";

export const STASH = "[Повторы]";
export const mb = (n) => (n < 1048576 ? `${Math.max(1, Math.round(n / 1024))} КБ`
  : n < 1073741824 ? `${(n / 1048576).toLocaleString("ru", { maximumFractionDigits: n < 10485760 ? 1 : 0 })} МБ` : `${(n / 1073741824).toLocaleString("ru", { maximumFractionDigits: 1 })} ГБ`);
const push = (m, k, v) => { if (!m.has(k)) m.set(k, []); m.get(k).push(v); };

async function digest(file) {
  const CHUNK = 4 << 20;
  const parts = file.size <= 8 * CHUNK ? [file] : [0, (file.size - CHUNK) / 2, file.size - CHUNK].map((o) => file.slice(Math.floor(o), Math.floor(o) + CHUNK));
  const hash = await crypto.subtle.digest("SHA-256", await new Blob(parts).arrayBuffer());
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
// отпечаток картинки: 9×8 серых точек, бит — светлее ли точка соседа справа
async function dhash(p) {
  const file = await p.handle.getFile(), size = { resizeWidth: 9, resizeHeight: 8, resizeQuality: "high" };
  const bmp = HEIC_RE.test(p.name) ? await heicBitmap(file, size) : await createImageBitmap(file, size);
  const c = new OffscreenCanvas(9, 8).getContext("2d");
  c.drawImage(bmp, 0, 0);
  const d = c.getImageData(0, 0, 9, 8).data, gray = (i) => d[i * 4] * 0.3 + d[i * 4 + 1] * 0.59 + d[i * 4 + 2] * 0.11;
  const bits = [];
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) bits.push(gray(y * 9 + x) > gray(y * 9 + x + 1));
  return bits;
}
const differ = (a, b) => a.reduce((n, bit, i) => n + (bit !== b[i]), 0);

// list — снимки своих папок; dups — куда класть { same, like }; step(текст, сколько) и tick() — ход, stale() — поиск
// устарел (начали новый, папки обошли заново) — бросить; exifOf — дата снимка
export async function findDups(list, dups, { step, tick, stale, exifOf }) {
  step("Сравниваю размеры", list.length);
  const bySize = new Map();
  for (const p of list) {
    try { p.size = (await p.handle.getFile()).size; push(bySize, p.size, p); } catch { /* файла уже нет */ }
    if (stale()) return;
    tick();
  }
  const cands = [...bySize.values()].filter((g) => g.length > 1);
  step("Сверяю содержимое", cands.flat().length);
  for (const g of cands) {
    const byHash = new Map();
    for (const p of g) {
      try { push(byHash, await digest(await p.handle.getFile()), p); } catch { /* не прочитался */ }
      if (stale()) return;
      tick();
    }
    for (const x of byHash.values()) if (x.length > 1) dups.same.push(x);
  }
  // похожие: из одинаковых файлов — по одному, снимки одной секунды съёмки
  const twins = new Set(dups.same.flatMap((g) => g.slice(1)));
  const pics = list.filter((p) => !p.video && !twins.has(p));
  step("Ищу похожие снимки", pics.length);
  const byDate = new Map();
  for (const p of pics) {
    const r = await exifOf(p);
    if (r.date) push(byDate, r.date, p);
    if (stale()) return;
    tick();
  }
  for (const g of byDate.values()) {
    if (g.length < 2) continue;
    const prints = await Promise.all(g.map((p) => dhash(p).catch(() => null)));
    if (stale()) return;
    // близкие попарно — в одну группу
    const root = g.map((_, i) => i), find = (i) => (root[i] === i ? i : (root[i] = find(root[i])));
    for (let i = 0; i < g.length; i++) for (let j = i + 1; j < g.length; j++)
      if (prints[i] && prints[j] && differ(prints[i], prints[j]) <= 8) root[find(i)] = find(j);
    const by = new Map();
    g.forEach((p, i) => push(by, find(i), p));
    for (const x of by.values()) if (x.length > 1) dups.like.push(x);
  }
  // группы из одних и тех же папок — рядом
  const where = (g) => [...new Set(g.map((p) => p.album.id))].sort().join("|");
  for (const k of ["same", "like"]) dups[k].sort((x, y) => where(x).localeCompare(where(y)));
  return true;
}

export const keepOf = (g, chosen) => chosen.get(g) || [...g].sort((x, y) => (y.size || 0) - (x.size || 0) || y.album.photos.length - x.album.photos.length
  || x.name.length - y.name.length)[0]; // «IMG_1.jpg» раньше «IMG_1 — копия.jpg»
const dirAt = async (root, names, create = false) => { let d = root; for (const n of names) d = await d.getDirectoryHandle(n, { create }); return d; };
export async function stash(p) {
  const folder = p.path.split("/").slice(1, -1); // путь внутри своей папки — без её имени и имени файла
  const from = await dirAt(p.root, folder), to = await dirAt(p.root, [STASH, ...folder], true);
  for (const f of [p, p.live].filter(Boolean)) {
    // такой файл в «[Повторы]» уже есть — рядом с номером
    let name = f.name;
    for (let i = 2; await to.getFileHandle(name).then(() => true, () => false); i++) name = f.name.replace(/(\.[^.]+)?$/, ` (${i})$1`);
    if (f.handle.move) try { await f.handle.move(to, name); continue; } catch { /* перенос не поддержан — копия и удаление */ }
    const w = await (await to.getFileHandle(name, { create: true })).createWritable();
    await w.write(await f.handle.getFile());
    await w.close();
    await from.removeEntry(f.name);
  }
}
