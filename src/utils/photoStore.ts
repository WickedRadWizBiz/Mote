/**
 * Pictures from the phone, kept in this browser's IndexedDB. Notes hold only their short name
 * (photo:k3f9a2). Nothing is ever sent anywhere.
 */

import { photoIdsIn } from './pictures';

const DB_NAME = 'mote';
const STORE = 'photos';
const MAX_SIDE = 2400;
const SMALL_FILE = 1_500_000;
const DAY_MS = 86_400_000;

interface StoredPhoto {
  id: string;
  blob: Blob;
  savedAt: number;
}

let database: Promise<IDBDatabase> | null = null;

function openDatabase(): Promise<IDBDatabase> {
  database ??= new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE, { keyPath: 'id' });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => {
      database = null;
      reject(request.error);
    };
  });
  return database;
}

async function run<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(STORE, mode);
    const request = action(transaction.objectStore(STORE));
    transaction.oncomplete = () => resolve(request.result);
    transaction.onerror = transaction.onabort = () => reject(transaction.error);
  });
}

/** At most 2400px on the long side, turned upright. Small files stay as they are. */
async function shrink(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  if (scale === 1 && file.size <= SMALL_FILE) return file;

  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  // Only JPEG is sure to have no transparent parts
  const type = file.type === 'image/jpeg' ? 'image/jpeg' : 'image/png';
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, 0.88));
  if (!blob) throw new Error('This picture could not be prepared');
  return blob;
}

/** Saves a picture and returns the address to write in the note. */
export async function savePhoto(file: File): Promise<string> {
  const blob = await shrink(file).catch((error) => {
    // Drawings (SVG) can't be resized this way but show fine
    if (file.type === 'image/svg+xml') return file;
    throw error;
  });
  const id = Array.from(crypto.getRandomValues(new Uint8Array(8)), (n) => (n % 36).toString(36)).join('');
  const photo: StoredPhoto = { id, blob, savedAt: Date.now() };
  await run('readwrite', (store) => store.add(photo));
  void navigator.storage?.persist?.().catch(() => false);
  return `photo:${id}`;
}

export async function getPhoto(id: string): Promise<Blob | null> {
  const photo = await run<StoredPhoto | undefined>('readonly', (store) => store.get(id));
  return photo?.blob ?? null;
}

/** Removes pictures that no note uses. Recent ones stay, because Undo may bring them back. */
export async function collectUnused(texts: string[]): Promise<void> {
  const used = new Set(texts.flatMap(photoIdsIn));
  const photos = await run<StoredPhoto[]>('readonly', (store) => store.getAll());
  for (const { id, savedAt } of photos) {
    if (!used.has(id) && Date.now() - savedAt > DAY_MS) await run('readwrite', (store) => store.delete(id));
  }
}
