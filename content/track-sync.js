// Перенос своих треков между устройствами через закрытый репозиторий GitHub (Грегори 2026-12-27: «Сохранить на мой
// GitHub / Скачать с GitHub»). Один трек — один файл tracks/<id>.json: { entry — строка списка, track — точки }.
// Треки из альбомов не переносятся — они лежат в папках снимков. Ключ — свой на каждом устройстве (fine-grained,
// только этот репозиторий, Contents: чтение и запись), хранится только здесь (не в настройках — их выгружают);
// вставляют его в поле в самих «Моих треках».
// Сохранить — одним коммитом всё, что изменилось на устройстве с прошлого раза; скачать — новые и изменённые на
// GitHub с прошлого раза; ничего не удаляется ни там, ни здесь. Что с чем совпало — помнит «github/synced» (id → хэш).
// И цвета видов активности — kind-colors.json (Грегори 2026-12-29: «пусть цвета активностей переносятся»): скачали —
// цвета с GitHub поверх своих, свои виды без цвета там остаются
import { cacheGet, cacheSet } from "../core/storage.js";

const REPO = "Gregory-GitTools/atlas-tracks", BRANCH = "main";
const API = `https://api.github.com/repos/${REPO}`;
const COLORS_FILE = "kind-colors.json", COLORS_ID = "@kind-colors"; // в synced — рядом с id треков

class AuthError extends Error {}
// ключа нет или GitHub его не принял — «Мои треки» показывают поле для ключа (окно prompt за вкладкой GitHub
// не видно, а в приложении Android его нет совсем: Грегори 2026-12-28 «не нашёл, куда вставить»)
export class NeedToken extends Error {}
export const TOKEN_PAGE = "https://github.com/settings/personal-access-tokens/new";
let token = null;
export async function setToken(t) {
  token = t?.trim() || null;
  await cacheSet("github/token", token).catch(() => {});
}

async function gh(path, opts = {}) {
  const r = await fetch(path.startsWith("http") ? path : `${API}${path}`, { ...opts,
    headers: { Accept: "application/vnd.github+json", Authorization: `Bearer ${token}`, ...(opts.body && { "Content-Type": "application/json" }) },
    signal: AbortSignal.timeout(60000) });
  if (r.status === 401 || r.status === 403 || r.status === 404) throw new AuthError(String(r.status));
  if (!r.ok) throw new Error(`GitHub ответил ${r.status}`);
  return r.json();
}

// base64 и хэш git-файла — как считает сам GitHub («blob <длина>\0<байты>», SHA-1): совпал — файл тот же
const utf8 = (s) => new TextEncoder().encode(s);
function b64(bytes) {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
const unb64 = (s) => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/\s/g, "")), (c) => c.charCodeAt(0)));
async function blobSha(bytes) {
  const head = utf8(`blob ${bytes.length}\0`), all = new Uint8Array(head.length + bytes.length);
  all.set(head); all.set(bytes, head.length);
  return [...new Uint8Array(await crypto.subtle.digest("SHA-1", all))].map((b) => b.toString(16).padStart(2, "0")).join("");
}

// дерево ветки: путь tracks/<id>.json → хэш; colors — хэш kind-colors.json
async function remote() {
  const ref = await gh(`/git/ref/heads/${BRANCH}`), head = ref.object.sha;
  const commit = await gh(`/git/commits/${head}`);
  const tree = await gh(`/git/trees/${commit.tree.sha}?recursive=1`);
  const files = new Map();
  let colors = null;
  for (const x of tree.tree) {
    if (x.type === "blob" && x.path === COLORS_FILE) colors = x.sha;
    const m = x.type === "blob" && x.path.match(/^tracks\/(.+)\.json$/);
    if (m) files.set(m[1], x.sha);
  }
  return { head, base: commit.tree.sha, files, colors };
}

// с ключом; нет его или GitHub не принял — NeedToken (again — не принял)
async function withToken(say, job) {
  token ??= await cacheGet("github/token").catch(() => null);
  if (!token) throw new NeedToken("");
  try { return await job(); }
  catch (e) {
    if (e instanceof AuthError) { await setToken(null); say(""); throw new NeedToken("again"); }
    say(`GitHub: ${e.message === "Failed to fetch" ? "нет связи" : e.message}`);
    return null;
  }
}

const plural = (n) => (n % 10 === 1 && n % 100 !== 11 ? "трек" : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20) ? "трека" : "треков");

// own — [{ entry, track }] своих треков устройства; colors — цвета видов ({ run: "#…" }) или null
export function syncUp(own, say, colors = null) {
  return withToken(say, async () => {
    say("Сохраняю треки на GitHub…");
    const synced = (await cacheGet("github/synced").catch(() => null)) || {};
    const { head, base, files, colors: colorsSha } = await remote();
    const changed = [];
    let colorsUp = null;
    if (colors) {
      const bytes = utf8(JSON.stringify(colors)), sha = await blobSha(bytes);
      if (colorsSha === sha) synced[COLORS_ID] = sha;
      else if (!(colorsSha && synced[COLORS_ID] === sha)) colorsUp = { id: COLORS_ID, bytes, sha };
    }
    for (const { entry, track } of own) {
      const bytes = utf8(JSON.stringify({ entry, track })), sha = await blobSha(bytes);
      if (files.get(track.id) === sha) { synced[track.id] = sha; continue; }
      // на GitHub новее, а здесь с прошлого раза не меняли — не затирать (сначала «Скачать»)
      if (files.has(track.id) && synced[track.id] === sha) continue;
      changed.push({ id: track.id, bytes, sha });
    }
    const all = [...changed, ...(colorsUp ? [colorsUp] : [])];
    const what = [changed.length && `${changed.length} ${plural(changed.length)}`, colorsUp && "цвета видов"].filter(Boolean).join(", ");
    if (all.length) {
      for (const c of all) await gh("/git/blobs", { method: "POST", body: JSON.stringify({ content: b64(c.bytes), encoding: "base64" }) });
      const tree = await gh("/git/trees", { method: "POST", body: JSON.stringify({ base_tree: base,
        tree: all.map((c) => ({ path: c === colorsUp ? COLORS_FILE : `tracks/${c.id}.json`, mode: "100644", type: "blob", sha: c.sha })) }) });
      const commit = await gh("/git/commits", { method: "POST", body: JSON.stringify({ message: `Atlas: ${what}`, tree: tree.sha, parents: [head] }) });
      await gh(`/git/refs/heads/${BRANCH}`, { method: "PATCH", body: JSON.stringify({ sha: commit.sha }) });
      for (const c of all) synced[c.id] = c.sha;
    }
    await cacheSet("github/synced", synced).catch(() => {});
    say(all.length ? `На GitHub сохранено: ${what}` : "На GitHub уже всё есть");
    return all.length;
  });
}

// has(id) — есть ли трек на устройстве; put({ entry, track }, isNew) — записать; putColors(colors) — цвета видов
export function syncDown(has, put, say, putColors = () => {}) {
  return withToken(say, async () => {
    say("Скачиваю треки с GitHub…");
    const synced = (await cacheGet("github/synced").catch(() => null)) || {};
    const { files, colors } = await remote();
    let added = 0, updated = 0, recolored = false;
    if (colors && synced[COLORS_ID] !== colors) {
      const c = JSON.parse(unb64((await gh(`/git/blobs/${colors}`)).content));
      if (c && typeof c === "object") { await putColors(c); recolored = true; }
      synced[COLORS_ID] = colors;
    }
    for (const [id, sha] of files) {
      const here = has(id);
      if (here && synced[id] === sha) continue;
      const blob = await gh(`/git/blobs/${sha}`);
      const { entry, track } = JSON.parse(unb64(blob.content));
      if (!track?.segs || track.id !== id) continue;
      await put({ entry, track }, !here);
      synced[id] = sha;
      if (here) updated++; else added++;
    }
    await cacheSet("github/synced", synced).catch(() => {});
    say(added || updated || recolored ? [added && `добавлено ${added} ${plural(added)}`, updated && `обновлено ${updated}`, recolored && "цвета видов"].filter(Boolean).join(", ").replace(/^./, (c) => c.toUpperCase()) : "С GitHub нового нет");
    return added + updated + (recolored ? 1 : 0);
  });
}
