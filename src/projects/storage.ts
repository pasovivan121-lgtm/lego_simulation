import { openDB, IDBPDatabase } from 'idb';
import JSZip from 'jszip';
import { CompetitionProject, ProjectAsset } from './types';
import { getAssetBytes, putAssetBlob } from './assetStore';

const DB_NAME = 'bricksim-universal-v2-db';
const DB_VERSION = 2;
const STORE_PROJECTS = 'projects';
const STORE_META = 'meta';

interface BrickSimDB {
  projects: {
    key: string;
    value: CompetitionProject;
  };
  meta: {
    key: string;
    value: unknown;
  };
}

let dbPromise: Promise<IDBPDatabase<BrickSimDB>> | null = null;

function getDb() {
  if (!dbPromise) {
    dbPromise = openDB<BrickSimDB>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains(STORE_PROJECTS)) {
          db.createObjectStore(STORE_PROJECTS, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(STORE_META)) {
          db.createObjectStore(STORE_META);
        }
      },
    });
  }
  return dbPromise;
}

export async function loadAllProjectsFromDb(): Promise<{
  projects: CompetitionProject[];
  activeProjectId: string | null;
}> {
  try {
    const db = await getDb();
    const [projects, activeId] = await Promise.all([
      db.getAll(STORE_PROJECTS),
      db.get(STORE_META, 'activeProjectId'),
    ]);
    return {
      projects: projects.sort((a, b) => b.updatedAt - a.updatedAt),
      activeProjectId: typeof activeId === 'string' ? activeId : null,
    };
  } catch {
    return { projects: [], activeProjectId: null };
  }
}

export async function saveProjectToDb(project: CompetitionProject): Promise<void> {
  try {
    const db = await getDb();
    await db.put(STORE_PROJECTS, project);
  } catch (err) {
    console.warn('IndexedDB save warning:', err);
  }
}

export async function deleteProjectFromDb(projectId: string): Promise<void> {
  try {
    const db = await getDb();
    await db.delete(STORE_PROJECTS, projectId);
  } catch (err) {
    console.warn('IndexedDB delete warning:', err);
  }
}

export async function saveActiveProjectIdToDb(projectId: string): Promise<void> {
  try {
    const db = await getDb();
    await db.put(STORE_META, projectId, 'activeProjectId');
  } catch {
    // ignore in restricted environments
  }
}

function dataUrlToUint8Array(dataUrl: string): Uint8Array {
  const commaIdx = dataUrl.indexOf(',');
  const base64 = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function uint8ArrayToDataUrl(bytes: Uint8Array, mimeType: string): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return `data:${mimeType};base64,${btoa(binary)}`;
}

/**
 * Exports a complete CompetitionProject as a self-contained `.zip` archive
 * containing `project.json`, `/scripts/*.py`, `mat.png`, and `/assets/*`.
 */
export async function exportProjectAsZip(project: CompetitionProject): Promise<Blob> {
  const zip = new JSZip();

  const isDataUrlMat = Boolean(project.table.matDataUrl?.startsWith('data:'));

  // Separate heavy base64 mat & assets into dedicated files inside the ZIP
  const strippedProject: CompetitionProject = {
    ...project,
    table: {
      ...project.table,
      matDataUrl: isDataUrlMat ? '__ZIP_MAT__' : project.table.matDataUrl,
    },
    assets: {},
  };

  if (isDataUrlMat && project.table.matDataUrl) {
    zip.file('mat.png', dataUrlToUint8Array(project.table.matDataUrl));
  }

  const scriptsFolder = zip.folder('scripts');
  for (const script of project.scripts) {
    scriptsFolder?.file(script.name, script.code);
  }

  const assetsFolder = zip.folder('assets');
  const assetManifest: Record<string, Omit<ProjectAsset, 'dataUrl'> & { zipPath: string }> = {};

  for (const [assetId, asset] of Object.entries(project.assets || {})) {
    const safeName = `${assetId}_${asset.name.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
    const zipPath = `assets/${safeName}`;
    // Binary-first: copy the stored Blob bytes verbatim into the archive.
    const storedBytes = await getAssetBytes(assetId);
    if (storedBytes) {
      assetsFolder?.file(safeName, storedBytes);
    } else if (asset.dataUrl) {
      assetsFolder?.file(safeName, dataUrlToUint8Array(asset.dataUrl));
    }
    assetManifest[assetId] = {
      id: asset.id,
      name: asset.name,
      format: asset.format,
      mimeType: asset.mimeType,
      sizeBytes: asset.sizeBytes,
      zipPath,
    };
  }

  zip.file(
    'project.json',
    JSON.stringify({ project: strippedProject, assetManifest }, null, 2)
  );

  return zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
}

export function exportProjectAsJson(project: CompetitionProject): Blob {
  return new Blob([JSON.stringify(project, null, 2)], { type: 'application/json' });
}

/**
 * Imports a project from either a `.zip` archive or `.json` file.
 */
export async function importProjectFromFile(file: File): Promise<CompetitionProject> {
  const now = Date.now();
  const newId = `proj-imp-${now}-${Math.random().toString(36).slice(2, 6)}`;

  if (file.name.toLowerCase().endsWith('.json')) {
    const text = await file.text();
    const parsed = JSON.parse(text) as CompetitionProject;
    return {
      ...parsed,
      id: newId,
      name: `${parsed.name} (Imported)`,
      updatedAt: now,
    };
  }

  const zip = await JSZip.loadAsync(await file.arrayBuffer());
  const projectJsonFile = zip.file('project.json');
  if (!projectJsonFile) {
    throw new Error('Invalid project archive: missing project.json');
  }

  const manifestData = JSON.parse(await projectJsonFile.async('string')) as {
    project: CompetitionProject;
    assetManifest?: Record<string, Omit<ProjectAsset, 'dataUrl'> & { zipPath: string }>;
  };

  const restoredProject = manifestData.project;

  if (restoredProject.table.matDataUrl === '__ZIP_MAT__') {
    const matFile = zip.file('mat.png');
    if (matFile) {
      const matBytes = await matFile.async('uint8array');
      restoredProject.table.matDataUrl = uint8ArrayToDataUrl(matBytes, 'image/png');
    } else {
      restoredProject.table.matDataUrl = null;
    }
  }

  const restoredAssets: Record<string, ProjectAsset> = {};
  if (manifestData.assetManifest) {
    for (const [assetId, meta] of Object.entries(manifestData.assetManifest)) {
      const entry = zip.file(meta.zipPath);
      if (entry) {
        const bytes = await entry.async('uint8array');
        // Restore the raw binary Blob (no base64 left in the project record).
        await putAssetBlob(meta.id, new Blob([bytes.slice().buffer as ArrayBuffer], { type: meta.mimeType }), {
          name: meta.name,
          format: meta.format,
          mimeType: meta.mimeType,
        });
        restoredAssets[assetId] = {
          id: meta.id,
          name: meta.name,
          format: meta.format,
          mimeType: meta.mimeType,
          sizeBytes: meta.sizeBytes,
          dataUrl: '',
          blobStored: true,
        };
      }
    }
  }

  return {
    ...restoredProject,
    id: newId,
    name: `${restoredProject.name} (Imported)`,
    assets: restoredAssets,
    updatedAt: now,
  };
}

// ---------------------------------------------------------------------------
// Whole-workspace backup (every local project, mat, model, robot, script)
// ---------------------------------------------------------------------------

export interface WorkspaceBackup {
  format: 'bricksim-workspace';
  version: 1;
  exportedAt: string;
  activeProjectId: string | null;
  projects: CompetitionProject[];
  /** Binary model files carried next to workspace.json (never base64-inlined). */
  assetFiles?: Record<string, { path: string; name: string; format: string; mimeType: string; sizeBytes: number }>;
}

/** Bundles every project currently stored in IndexedDB into one `.zip`. */
export async function exportWorkspaceBackup(
  projects: CompetitionProject[],
  activeProjectId: string | null
): Promise<Blob> {
  const zip = new JSZip();
  const assetFiles: NonNullable<WorkspaceBackup['assetFiles']> = {};
  const seen = new Set<string>();

  // Uploaded models now live outside the project JSON: write their raw bytes.
  for (const project of projects) {
    for (const asset of Object.values(project.assets || {})) {
      if (seen.has(asset.id)) continue;
      seen.add(asset.id);
      const bytes = await getAssetBytes(asset.id);
      if (!bytes) continue;
      const safeName = `${asset.id}_${asset.name.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
      const path = `assets/${safeName}`;
      zip.file(path, bytes);
      assetFiles[asset.id] = {
        path,
        name: asset.name,
        format: asset.format,
        mimeType: asset.mimeType,
        sizeBytes: asset.sizeBytes,
      };
    }
  }

  const backup: WorkspaceBackup = {
    format: 'bricksim-workspace',
    version: 1,
    exportedAt: new Date().toISOString(),
    activeProjectId,
    projects,
    assetFiles,
  };

  zip.file('workspace.json', JSON.stringify(backup));
  return zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
}

/** Same payload as plain JSON for users who prefer an editable text file. */
export function exportWorkspaceBackupJson(
  projects: CompetitionProject[],
  activeProjectId: string | null
): Blob {
  const backup: WorkspaceBackup = {
    format: 'bricksim-workspace',
    version: 1,
    exportedAt: new Date().toISOString(),
    activeProjectId,
    projects,
  };
  return new Blob([JSON.stringify(backup)], { type: 'application/json' });
}

function isProjectShape(value: unknown): value is CompetitionProject {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Partial<CompetitionProject>;
  return Boolean(candidate.table && candidate.missionModels && candidate.robots);
}

/**
 * Reads any backup the app can produce:
 *  - workspace `.zip` (workspace.json)
 *  - workspace `.json`
 *  - a single-project `.zip` or `.json` (kept for drop-in compatibility)
 */
export async function importWorkspaceBackup(
  file: File
): Promise<{ projects: CompetitionProject[]; activeProjectId: string | null }> {
  let payload: unknown = null;

  if (file.name.toLowerCase().endsWith('.json')) {
    payload = JSON.parse(await file.text());
  } else {
    const zip = await JSZip.loadAsync(await file.arrayBuffer());
    const workspaceEntry = zip.file('workspace.json');
    if (!workspaceEntry) {
      // A per-project archive — reuse the single-project importer.
      const single = await importProjectFromFile(file);
      return { projects: [single], activeProjectId: single.id };
    }
    payload = JSON.parse(await workspaceEntry.async('string'));
  }

  const backup = payload as Partial<WorkspaceBackup> | null;
  if (backup && backup.format === 'bricksim-workspace' && Array.isArray(backup.projects)) {
    const projects = backup.projects.filter(isProjectShape);
    if (projects.length === 0) throw new Error('Backup contains no valid projects');

    // Restore binary model files back into the asset Blob store.
    if (file.name.toLowerCase().endsWith('.zip')) {
      const zip = await JSZip.loadAsync(await file.arrayBuffer());
      for (const [assetId, meta] of Object.entries(backup.assetFiles ?? {})) {
        const entry = zip.file(meta.path);
        if (!entry) continue;
        const bytes = await entry.async('uint8array');
        await putAssetBlob(
          assetId,
          new Blob([bytes.slice().buffer as ArrayBuffer], { type: meta.mimeType }),
          { name: meta.name, format: meta.format, mimeType: meta.mimeType }
        );
      }
    }

    return {
      projects,
      activeProjectId:
        typeof backup.activeProjectId === 'string' &&
        projects.some((p) => p.id === backup.activeProjectId)
          ? backup.activeProjectId
          : projects[0].id,
    };
  }

  // Older single-project .json export
  if (isProjectShape(payload)) {
    const now = Date.now();
    const restored: CompetitionProject = {
      ...payload,
      id: `proj-imp-${now}-${Math.random().toString(36).slice(2, 6)}`,
      name: `${payload.name} (Imported)`,
      updatedAt: now,
    };
    return { projects: [restored], activeProjectId: restored.id };
  }

  throw new Error('Unrecognised backup file — expected a BrickSim .zip or .json backup');
}
