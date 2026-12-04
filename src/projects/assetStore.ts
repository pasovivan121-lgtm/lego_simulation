import { openDB, IDBPDatabase } from 'idb';

/**
 * Binary asset store.
 *
 * Uploaded 3D models (`.glb`, Draco `.gltf`, binary `.stl`, Tinkercad exports)
 * are kept as raw `Blob`s here — never as decompressed JSON, text vertex arrays
 * or base64 in the project record. The project JSON only carries the asset id.
 */
const DB_NAME = 'bricksim-asset-blobs';
const DB_VERSION = 1;
const STORE = 'blobs';

interface BlobRecord {
  id: string;
  blob: Blob;
  name: string;
  format: string;
  mimeType: string;
  sizeBytes: number;
  storedAt: number;
}

interface AssetBlobDB {
  blobs: {
    key: string;
    value: BlobRecord;
  };
}

let dbPromise: Promise<IDBPDatabase<AssetBlobDB>> | null = null;

function getDb(): Promise<IDBPDatabase<AssetBlobDB>> {
  if (!dbPromise) {
    dbPromise = openDB<AssetBlobDB>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains(STORE)) {
          db.createObjectStore(STORE, { keyPath: 'id' });
        }
      },
    });
  }
  return dbPromise;
}

export async function putAssetBlob(
  id: string,
  blob: Blob,
  meta: { name: string; format: string; mimeType?: string }
): Promise<void> {
  const db = await getDb();
  await db.put(STORE, {
    id,
    blob,
    name: meta.name,
    format: meta.format,
    mimeType: meta.mimeType ?? blob.type ?? 'application/octet-stream',
    sizeBytes: blob.size,
    storedAt: Date.now(),
  });
}

export async function getAssetBlob(id: string): Promise<Blob | null> {
  try {
    const db = await getDb();
    const record = await db.get(STORE, id);
    return record?.blob ?? null;
  } catch {
    return null;
  }
}

export async function getAssetBytes(id: string): Promise<ArrayBuffer | null> {
  const blob = await getAssetBlob(id);
  return blob ? blob.arrayBuffer() : null;
}

export async function deleteAssetBlob(id: string): Promise<void> {
  try {
    const db = await getDb();
    await db.delete(STORE, id);
  } catch {
    // ignore in restricted environments
  }
}

/** Object URL for a stored binary asset (caller revokes it). */
export async function createAssetObjectUrl(id: string): Promise<string | null> {
  const blob = await getAssetBlob(id);
  return blob ? URL.createObjectURL(blob) : null;
}
