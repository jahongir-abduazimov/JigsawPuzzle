// O'yin holati (localStorage) va yuklangan rasmlar (IndexedDB)

export type SavedGame = {
  key: string; // "b:12" yoki "u:<id>"
  target: number;
  cols: number;
  rows: number;
  seed: number;
  area: { x: number; y: number; w: number; h: number };
  pos: [number, number][];
  group: number[];
  locked: number[]; // qulflangan bo'lak indekslari
  order: number[]; // guruhlar z-tartibi
  elapsed: number;
  moves: number;
  updatedAt: number;
  placed: number;
  total: number;
  /** o'yin ichidagi sozlamalar: davom ettirilganda shunday tiklanadi */
  ui?: GameUi;
};

export type GameView = { z: number; cx: number; cy: number };
export type GameUi = { ghost: boolean; edges: boolean; preview: boolean; view?: GameView };

const SAVE_PREFIX = "jumboq:save:";
const BEST_KEY = "jumboq:best";

export function saveGame(g: SavedGame) {
  try {
    localStorage.setItem(SAVE_PREFIX + g.key, JSON.stringify(g));
  } catch {}
}

export function loadGame(key: string): SavedGame | null {
  try {
    const raw = localStorage.getItem(SAVE_PREFIX + key);
    return raw ? (JSON.parse(raw) as SavedGame) : null;
  } catch {
    return null;
  }
}

export function deleteGame(key: string) {
  localStorage.removeItem(SAVE_PREFIX + key);
}

export function listGames(): SavedGame[] {
  const out: SavedGame[] = [];
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (!k?.startsWith(SAVE_PREFIX)) continue;
    try {
      out.push(JSON.parse(localStorage.getItem(k)!));
    } catch {}
  }
  return out.sort((a, b) => b.updatedAt - a.updatedAt);
}

export type BestRecord = { time: number; moves: number; pieces: number; at: number };

export function getBest(): Record<string, BestRecord> {
  try {
    return JSON.parse(localStorage.getItem(BEST_KEY) || "{}");
  } catch {
    return {};
  }
}

/** Natijani yozadi; yangi rekord bo'lsa true qaytaradi */
export function recordResult(key: string, pieces: number, time: number, moves: number): boolean {
  const all = getBest();
  const k = `${key}|${pieces}`;
  const prev = all[k];
  const isBest = !prev || time < prev.time;
  if (isBest) all[k] = { time, moves, pieces, at: Date.now() };
  localStorage.setItem(BEST_KEY, JSON.stringify(all));
  return isBest;
}

/** Rasm kaliti bo'yicha eng ko'p bo'lakli yechim */
export function solvedMap(): Map<string, BestRecord> {
  const m = new Map<string, BestRecord>();
  for (const [k, v] of Object.entries(getBest())) {
    const key = k.split("|")[0];
    const cur = m.get(key);
    if (!cur || v.pieces > cur.pieces) m.set(key, v);
  }
  return m;
}

export function formatTime(ms: number) {
  const s = Math.floor(ms / 1000);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return h ? `${h}:${pad(m)}:${pad(sec)}` : `${pad(m)}:${pad(sec)}`;
}

// ---------- IndexedDB: foydalanuvchi rasmlari ----------

export type Upload = { id: string; name: string; blob: Blob; width: number; height: number; createdAt: number };

function db(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open("jumboq", 1);
    req.onupgradeneeded = () => req.result.createObjectStore("uploads", { keyPath: "id" });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return db().then(
    (d) =>
      new Promise<T>((resolve, reject) => {
        const r = fn(d.transaction("uploads", mode).objectStore("uploads"));
        r.onsuccess = () => resolve(r.result);
        r.onerror = () => reject(r.error);
      }),
  );
}

export const listUploads = () =>
  tx<Upload[]>("readonly", (s) => s.getAll() as IDBRequest<Upload[]>).then((l) =>
    l.sort((a, b) => b.createdAt - a.createdAt),
  );
export const getUpload = (id: string) => tx<Upload | undefined>("readonly", (s) => s.get(id));
export const putUpload = (u: Upload) => tx("readwrite", (s) => s.put(u));
export const removeUpload = (id: string) => tx("readwrite", (s) => s.delete(id));

/** Rasmni o'qib, juda katta bo'lsa kichraytirib, IndexedDB'ga saqlaydi */
export async function addUploadFromFile(file: File): Promise<Upload> {
  const bmp = await createImageBitmap(file);
  const max = 2400;
  const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const w = Math.round(bmp.width * k);
  const h = Math.round(bmp.height * k);
  const cv = document.createElement("canvas");
  cv.width = w;
  cv.height = h;
  cv.getContext("2d")!.drawImage(bmp, 0, 0, w, h);
  bmp.close();
  const blob: Blob = await new Promise((r) => cv.toBlob((b) => r(b!), "image/jpeg", 0.9));
  const up: Upload = {
    id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
    name: file.name.replace(/\.[^.]+$/, "") || "Mening rasmim",
    blob,
    width: w,
    height: h,
    createdAt: Date.now(),
  };
  await putUpload(up);
  return up;
}
