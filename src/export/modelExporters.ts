import * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { STLExporter } from 'three/examples/jsm/exporters/STLExporter.js';
import { getAssetBlob } from '../projects/assetStore';
import { ProjectAsset } from '../projects/types';

export type ModelFormat = 'glb' | 'stl' | 'io' | 'original';

export const MODEL_FORMAT_LABELS: Record<ModelFormat, string> = {
  glb: '.glb — Uncompressed',
  stl: '.stl — 3D Print (mm)',
  io: '.io — BrickLink Studio',
  original: 'Original upload',
};

export function slugifyModelName(name: string, fallback = 'bricksim-model'): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return slug || fallback;
}

/** Trigger a browser download and revoke the object URL right away. */
export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.rel = 'noopener';
  document.body.appendChild(link);
  link.click();
  link.remove();
  // Keep the URL alive for the current task so Chromium starts the download,
  // then free it to avoid leaking megabytes of model data per export.
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
}

/**
 * Clone an export target detached from the live scene graph.
 *
 * Geometry is cloned per child because the live robot reuses the same geometry
 * instances; disposing the temporary tree must never wipe the interactive scene.
 */
function cloneForExport(source: THREE.Object3D, toMillimeters: boolean): THREE.Group {
  const clone = source.clone(true) as THREE.Group;
  clone.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (mesh.geometry) mesh.geometry = mesh.geometry.clone();
  });

  // Export from the robot's own origin, never the world/camera transform.
  clone.position.set(0, 0, 0);
  clone.quaternion.identity();
  clone.scale.setScalar(1);

  if (toMillimeters) {
    // The moulded Technic hole discs are decorative instancing helpers, not
    // printable volume, so they are dropped from the 3D-print mesh.
    const instanced: THREE.Object3D[] = [];
    clone.traverse((child) => {
      if ((child as THREE.InstancedMesh).isInstancedMesh) instanced.push(child);
    });
    instanced.forEach((child) => child.removeFromParent());
    // Metres -> millimetres so slicers load the exact 8 mm LEGO pitch.
    clone.scale.setScalar(1000);
  }

  clone.updateMatrixWorld(true);
  return clone;
}

function disposeDetached(clone: THREE.Object3D): void {
  clone.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (mesh.geometry) mesh.geometry.dispose();
  });
}

/** Uncompressed glTF 2.0 Binary (.glb) — no Draco, no lossy mesh compression. */
export async function exportObjectAsGlb(
  model: THREE.Object3D,
  fileBase: string
): Promise<string> {
  const clone = cloneForExport(model, false);
  try {
    const exporter = new GLTFExporter();
    const result = await exporter.parseAsync(clone, {
      binary: true,
      onlyVisible: true,
      includeCustomExtensions: false,
    });
    if (!(result instanceof ArrayBuffer) || result.byteLength === 0) {
      throw new Error('GLTFExporter produced no binary data');
    }
    const filename = `${fileBase}.glb`;
    downloadBlob(new Blob([result], { type: 'model/gltf-binary' }), filename);
    return filename;
  } finally {
    disposeDetached(clone);
  }
}

/** Binary STL in millimetres, ready for Bambu Studio / Cura / Tinkercad. */
export function exportObjectAsStl(model: THREE.Object3D, fileBase: string): string {
  const clone = cloneForExport(model, true);
  try {
    const exporter = new STLExporter();
    const data = exporter.parse(clone, { binary: true });
    if (!(data instanceof DataView) || data.byteLength === 0) {
      throw new Error('STLExporter produced no binary data');
    }
    const filename = `${fileBase}.stl`;
    // Copy into a fresh ArrayBuffer so the Blob owns plain (non-shared) bytes.
    const bytes = new Uint8Array(
      data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer
    );
    downloadBlob(new Blob([bytes], { type: 'model/stl' }), filename);
    return filename;
  } finally {
    disposeDetached(clone);
  }
}

/**
 * User-uploaded models are stored as the exact original binary Blob in
 * IndexedDB — download those bytes untouched instead of re-exporting.
 */
export async function downloadOriginalAsset(
  asset: ProjectAsset,
  fileBase: string
): Promise<string> {
  const blob = await getAssetBlob(asset.id);
  const extension = asset.name.match(/\.[a-z0-9]+$/i)?.[0] ?? '';
  const filename = `${fileBase}${extension}`;
  if (blob) {
    downloadBlob(blob, filename);
    return filename;
  }
  if (asset.dataUrl) {
    const response = await fetch(asset.dataUrl);
    downloadBlob(await response.blob(), filename);
    return filename;
  }
  // Bundled models (FLL BIOGLOW `.io`) are served from `public/` untouched.
  if (asset.builtinUrl) {
    const response = await fetch(asset.builtinUrl);
    if (!response.ok) {
      throw new Error(`Bundled model ${asset.builtinUrl} failed to download (${response.status})`);
    }
    downloadBlob(await response.blob(), filename);
    return filename;
  }
  throw new Error('Original model bytes are not stored on this device');
}
