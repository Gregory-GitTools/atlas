// Данные из репозитория travel-earth: Экскурсии, Языки, Альбомы пока живут там (CLAUDE.md, «Данные»),
// ChatGPT пишет туда же. Список файлов — GitHub API (дерево репозитория; без ключа — 60 запросов в
// час на адрес, поэтому дерево помнится на устройстве час), если API не ответил — список jsDelivr.
// Сами файлы — с сайта travel-earth (GitHub Pages, CORS открыт) с ?v=хэш: изменился файл — изменился
// хэш, и кэш браузера не отдаёт старое (опыт travel-earth: «правки долго не доходят»). Прочитанный
// файл тоже помнится на устройстве по хэшу — второй раз без сети
import { cacheGet, cacheSet } from "./storage.js";
import { emit } from "./events.js";
import { isMobile } from "./modules.js";

const REPO = "Gregory-GitTools/travel-earth";
const SITE = "https://gregory-gittools.github.io/travel-earth/";
const TREE_MS = 3600 * 1000;
let tree = null;
// пустое дерево (не было сети) не запоминается — в следующий раз спросить снова
const getTree = () => (tree ??= loadTree().then((f) => { if (!f.length) tree = null; return f; }));

async function loadTree() {
  const hit = await cacheGet("repo/tree").catch(() => null);
  if (hit && Date.now() - hit.t < TREE_MS) return hit.files;
  let files = null;
  try {
    const r = await fetch(`https://api.github.com/repos/${REPO}/git/trees/HEAD?recursive=1`, { signal: AbortSignal.timeout(15000) });
    if (r.ok) files = (await r.json()).tree.filter((x) => x.type === "blob").map((x) => ({ path: x.path, sha: x.sha, size: x.size }));
  } catch { /* ниже — запасной список */ }
  if (!files) {
    try {
      const r = await fetch(`https://data.jsdelivr.com/v1/packages/gh/${REPO}@main?structure=flat`, { signal: AbortSignal.timeout(15000) });
      if (r.ok) files = (await r.json()).files.map((x) => ({ path: x.name.replace(/^\//, ""), sha: x.hash, size: x.size }));
    } catch { /* нет ни того, ни другого */ }
  }
  if (files) cacheSet("repo/tree", { t: Date.now(), files }).catch(() => {});
  // нет сети — устаревшее дерево лучше, чем ничего
  return files || hit?.files || [];
}

// файлы папки (без подпапок с «_» и файлов с «_» и «.» в начале имени — промты, служебное)
export async function repoFiles(dir) {
  const files = (await getTree()).filter((f) => f.path.startsWith(`${dir}/`))
    .map((f) => ({ ...f, name: f.path.split("/").pop() }))
    .filter((f) => !/^[_.]/.test(f.name));
  const mine = await ownFiles(dir);
  const have = new Set(mine.map((f) => f.path));
  return [...files.filter((f) => !have.has(f.path)), ...mine];
}

// один файл по пути — и служебный, с «_» (промт экскурсий для справки по формату)
export async function repoFile(path) {
  const f = (await getTree()).find((x) => x.path === path);
  return f && { ...f, name: path.split("/").pop() };
}

// правка на GitHub (ROADMAP «Экскурсии: правка файла»): Atlas сам в репозиторий не пишет — редактор GitHub в
// новой вкладке; вернулись — repoRefresh: дерево заново, изменённый файл — по новому хэшу
const enc = (path) => path.split("/").map(encodeURIComponent).join("/");
export const repoEditUrl = (path) => `https://github.com/${REPO}/edit/main/${enc(path)}`;
export const repoNewUrl = (dir, name, text) => `https://github.com/${REPO}/new/main/${enc(dir)}?filename=${encodeURIComponent(name)}&value=${encodeURIComponent(text)}`;
export async function repoRefresh() {
  await cacheSet("repo/tree", null).catch(() => {});
  tree = null;
}

// файл сайта travel-earth вне папок данных (границы стран)
export const repoSite = (path) => `${SITE}${path}`;
export const repoUrl = (f) => `${SITE}${f.path.split("/").map(encodeURIComponent).join("/")}?v=${encodeURIComponent(f.sha)}`;

// хэш файла, как его считает git: sha1 от «blob <длина>\0» и содержимого
async function gitSha(buf) {
  const head = new TextEncoder().encode(`blob ${buf.byteLength}\0`), all = new Uint8Array(head.length + buf.byteLength);
  all.set(head);
  all.set(new Uint8Array(buf), head.length);
  return [...new Uint8Array(await crypto.subtle.digest("SHA-1", all))].map((x) => x.toString(16).padStart(2, "0")).join("");
}

// текст файла (UTF-8, иначе Windows-1251 — как в travel-earth)
export async function repoText(f) {
  if (f.own) return decode(await (await f.own.getFile()).arrayBuffer());
  const key = `repo/text/${f.sha}`;
  const hit = await cacheGet(key).catch(() => null);
  if (hit) return hit;
  const r = await fetch(repoUrl(f));
  if (!r.ok) throw new Error(`${f.path}: ${r.status}`);
  let buf = await r.arrayBuffer();
  // сайт обновляется через минуту-две после правки — пока он отдаёт старое, файл — из GitHub API по хэшу
  if (/^[0-9a-f]{40}$/.test(f.sha) && (await gitSha(buf)) !== f.sha) {
    const b = await fetch(`https://api.github.com/repos/${REPO}/git/blobs/${f.sha}`, { signal: AbortSignal.timeout(15000) }).then((x) => (x.ok ? x.json() : null)).catch(() => null);
    if (!b?.content) throw new Error(`${f.path}: старая копия`);
    buf = Uint8Array.from(atob(b.content.replace(/\s/g, "")), (c) => c.charCodeAt(0)).buffer;
  }
  const text = decode(buf);
  cacheSet(key, text).catch(() => {});
  return text;
}
const decode = (buf) => { try { return new TextDecoder("utf-8", { fatal: true }).decode(buf); } catch { return new TextDecoder("windows-1251").decode(buf); } };

// ---------- своя папка (ROADMAP «Данные экскурсий и языков») ----------
// Папка на компьютере с подпапками «Экскурсии» и «Языки», как в репозитории (или сама такая папка). Её файлы —
// вместе с файлами репозитория, одноимённый — свой: черновик правится на диске и виден без GitHub, личное не
// уходит в сеть. Только Chrome/Edge на компьютере; после перезапуска браузер спрашивает доступ — кнопкой в
// настройках. Сменилась папка или дан доступ — событие repo-changed, разделы читают файлы заново
const OWN_DIRS = ["Экскурсии", "Языки"], OWN_KEY = "data/folder";
let own; // папка (FileSystemDirectoryHandle) или null
export const canOwnFolder = () => "showDirectoryPicker" in window && !isMobile();
const ownHandle = async () => (own === undefined ? (own = (canOwnFolder() && (await cacheGet(OWN_KEY).catch(() => null))) || null) : own);
const granted = async (d) => (await d.queryPermission({ mode: "read" }).catch(() => "denied")) === "granted";

export async function ownFolder() {
  const d = await ownHandle();
  return d && { name: d.name, ok: await granted(d) };
}
export async function pickOwnFolder() {
  let d;
  try { d = await window.showDirectoryPicker({ id: "atlas-data", mode: "read" }); } catch { return false; }
  own = d;
  await cacheSet(OWN_KEY, d).catch(() => {});
  emit("repo-changed", {});
  return true;
}
export async function allowOwnFolder() {
  const d = await ownHandle();
  if (!d || (await d.requestPermission({ mode: "read" }).catch(() => "denied")) !== "granted") return false;
  emit("repo-changed", {});
  return true;
}
export async function dropOwnFolder() {
  own = null;
  await cacheSet(OWN_KEY, null).catch(() => {});
  emit("repo-changed", {});
}

// файлы папки dir в своей папке; хэш — дата и размер (изменился файл на диске — читается заново)
async function ownFiles(dir) {
  const root = OWN_DIRS.includes(dir) && (await ownHandle());
  if (!root || !(await granted(root))) return [];
  const base = root.name === dir ? root : await root.getDirectoryHandle(dir).catch(() => null);
  const out = [];
  const walk = async (d, rel) => {
    for await (const [name, x] of d.entries()) {
      if (/^[_.]/.test(name)) continue;
      const p = rel ? `${rel}/${name}` : name;
      if (x.kind === "directory") await walk(x, p);
      else { const f = await x.getFile(); out.push({ path: `${dir}/${p}`, name, sha: `own:${f.lastModified}:${f.size}`, size: f.size, own: x }); }
    }
  };
  if (base) await walk(base, "").catch(() => {});
  return out;
}
