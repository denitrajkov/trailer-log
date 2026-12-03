import { openDB, type DBSchema, type IDBPDatabase } from "idb";

/**
 * Walk-around video blobs, keyed by handoff id. They are far too big for localStorage, so the demo keeps them in
 * IndexedDB. Everything goes through the VideoStore interface: to move to Supabase Storage, implement the same
 * four methods against a bucket (path = `${handoffId}`) and change `videoStore` below. No UI code needs to change.
 */
export interface VideoStore {
  put(handoffId: string, blob: Blob): Promise<void>;
  get(handoffId: string): Promise<Blob | null>;
  remove(handoffId: string): Promise<void>;
  clear(): Promise<void>;
}

export const NO_SPACE_MESSAGE = "Not enough space on this device";
export class VideoStorageError extends Error {
  constructor(message = NO_SPACE_MESSAGE) {
    super(message);
    this.name = "VideoStorageError";
  }
}

interface MediaDB extends DBSchema {
  videos: { key: string; value: Blob };
}
let dbPromise: Promise<IDBPDatabase<MediaDB>> | null = null;
const db = () => (dbPromise ??= openDB<MediaDB>("trailerlog-media", 1, { upgrade: (d) => d.createObjectStore("videos") }));

const isQuota = (e: unknown) => e instanceof DOMException && (e.name === "QuotaExceededError" || e.code === 22);

class IndexedDbVideoStore implements VideoStore {
  async put(handoffId: string, blob: Blob) {
    try {
      await (await db()).put("videos", blob, handoffId);
    } catch (e) {
      throw new VideoStorageError(isQuota(e) ? NO_SPACE_MESSAGE : "Could not save the video on this device");
    }
  }
  async get(handoffId: string) {
    try {
      return (await (await db()).get("videos", handoffId)) ?? null;
    } catch {
      return null;
    }
  }
  async remove(handoffId: string) {
    try {
      await (await db()).delete("videos", handoffId);
    } catch {
      /* nothing stored */
    }
  }
  async clear() {
    try {
      await (await db()).clear("videos");
    } catch {
      /* nothing stored */
    }
  }
}

export const videoStore: VideoStore = new IndexedDbVideoStore();
