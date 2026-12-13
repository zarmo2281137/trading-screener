import type { Bar, Timeframe } from '../types';
import { seriesKey } from './history';

/**
 * Локальна довга історія в IndexedDB браузера (файли Dukascopy / TradingView / MT5, імпортовані користувачем).
 * Переживає перезавантаження сторінки; роки 5M займають десятки МБ — localStorage для цього замалий.
 * Бари зберігаються як Float64Array [t, o, h, l, c, v, …] — компактно й швидко (structured clone).
 */
const DB = 'fx-smc-lab-history';
const STORE = 'series';
/** Окреме сховище метаданих: перелік серій без завантаження самих барів */
const META = 'meta';

export interface LocalSeriesMeta { key: string; symbol: string; tf: Timeframe; bars: number; from: number; to: number; files: string[]; updatedAt: number }
interface Row { key: string; data: Float64Array }

function open(): Promise<IDBDatabase> {
  return new Promise((res, rej) => {
    if (typeof indexedDB === 'undefined') { rej(new Error('IndexedDB недоступний у цьому браузері')); return; }
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => {
      for (const name of [STORE, META]) if (!r.result.objectStoreNames.contains(name)) r.result.createObjectStore(name, { keyPath: 'key' });
    };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error ?? new Error('Не вдалося відкрити IndexedDB'));
  });
}

async function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore, m: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  try {
    return await new Promise<T>((res, rej) => {
      const t = db.transaction([STORE, META], mode);
      const req = fn(t.objectStore(STORE), t.objectStore(META));
      t.oncomplete = () => res(req.result);
      t.onerror = () => rej(t.error ?? req.error ?? new Error('Помилка IndexedDB'));
      t.onabort = () => rej(t.error ?? new Error('Транзакцію IndexedDB скасовано (можливо, бракує місця)'));
    });
  } finally {
    db.close();
  }
}

export function packBars(bars: Bar[]): Float64Array {
  const a = new Float64Array(bars.length * 6);
  bars.forEach((b, i) => { a.set([b.time, b.open, b.high, b.low, b.close, b.volume], i * 6); });
  return a;
}
export function unpackBars(a: Float64Array): Bar[] {
  const out: Bar[] = new Array(a.length / 6);
  for (let i = 0, k = 0; k < out.length; i += 6, k++) out[k] = { time: a[i], open: a[i + 1], high: a[i + 2], low: a[i + 3], close: a[i + 4], volume: a[i + 5] };
  return out;
}

export async function loadLocalSeries(symbol: string, tf: Timeframe): Promise<Bar[]> {
  try {
    const row = await tx<Row | undefined>('readonly', (s) => s.get(seriesKey(symbol, tf)) as IDBRequest<Row | undefined>);
    return row ? unpackBars(row.data) : [];
  } catch {
    return [];
  }
}

export async function saveLocalSeries(symbol: string, tf: Timeframe, bars: Bar[], files: string[]): Promise<LocalSeriesMeta> {
  const meta: LocalSeriesMeta = { key: seriesKey(symbol, tf), symbol, tf, bars: bars.length, from: bars[0]?.time ?? 0, to: bars[bars.length - 1]?.time ?? 0, files, updatedAt: Date.now() };
  await tx('readwrite', (s, m) => { m.put(meta); return s.put({ key: meta.key, data: packBars(bars) } satisfies Row); });
  return meta;
}

export async function deleteLocalSeries(symbol: string, tf: Timeframe): Promise<void> {
  await tx('readwrite', (s, m) => { m.delete(seriesKey(symbol, tf)); return s.delete(seriesKey(symbol, tf)); });
}

/** Перелік збережених серій без самих барів */
export async function listLocalSeries(): Promise<LocalSeriesMeta[]> {
  try {
    const all = await tx<LocalSeriesMeta[]>('readonly', (_s, m) => m.getAll() as IDBRequest<LocalSeriesMeta[]>);
    return all.sort((a, b) => a.key.localeCompare(b.key));
  } catch {
    return [];
  }
}
