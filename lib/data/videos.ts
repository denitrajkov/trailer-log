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
  /** the frames of the 360 spin view (JPEG blobs, in order) */
  putFrames(handoffId: string, frames: Blob[]): Promise<void>;
  getFrames(handoffId: string): Promise<Blob[] | null>;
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
  frames: { key: string; value: Blob[] };
}
let dbPromise: Promise<IDBPDatabase<MediaDB>> | null = null;
const db = () => (dbPromise ??= openDB<MediaDB>("trailerlog-media", 2, { upgrade: (d) => { if (!d.objectStoreNames.contains("videos")) d.createObjectStore("videos"); if (!d.objectStoreNames.contains("frames")) d.createObjectStore("frames"); } }));

const isQuota = (e: unknown) => e instanceof DOMException && (e.name === "QuotaExceededError" || e.code === 22);

class IndexedDbVideoStore implements VideoStore {
  async put(handoffId: string, blob: Blob) {
    try {
      const store = await db();
      if (await store.getKey("frames", handoffId) !== undefined)
        throw new VideoStorageError("This reference already has inspection media. Check the handoff history.");
      await store.add("videos", blob, handoffId);
    } catch (e) {
      if (e instanceof VideoStorageError) throw e;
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
      const d = await db();
      await d.delete("videos", handoffId);
      await d.delete("frames", handoffId);
    } catch {
      /* nothing stored */
    }
  }
  async putFrames(handoffId: string, frames: Blob[]) {
    try {
      await (await db()).put("frames", frames, handoffId);
    } catch (e) {
      throw new VideoStorageError(isQuota(e) ? NO_SPACE_MESSAGE : "Could not save the 360 view on this device");
    }
  }
  async getFrames(handoffId: string) {
    try {
      return (await (await db()).get("frames", handoffId)) ?? null;
    } catch {
      return null;
    }
  }
  async clear() {
    try {
      const d = await db();
      await d.clear("videos");
      await d.clear("frames");
    } catch {
      /* nothing stored */
    }
  }
}

export const videoStore: VideoStore = new IndexedDbVideoStore();
