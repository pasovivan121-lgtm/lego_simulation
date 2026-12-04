import type * as THREE from 'three';

/**
 * Registry of live Three.js objects that the Download Model UI exports.
 *
 * R3F components (robot assembly, mission props, attachments, Robot CAD parts)
 * register the exact `Object3D` they render, so a download always exports the
 * live, uncompressed scene graph instead of rebuilding an approximation.
 */
const registry = new Map<string, THREE.Object3D[]>();

export function registerExportable(key: string, object: THREE.Object3D): void {
  const list = registry.get(key);
  if (!list) {
    registry.set(key, [object]);
    return;
  }
  if (!list.includes(object)) list.push(object);
}

export function unregisterExportable(key: string, object: THREE.Object3D): void {
  const list = registry.get(key);
  if (!list) return;
  const next = list.filter((entry) => entry !== object);
  if (next.length > 0) registry.set(key, next);
  else registry.delete(key);
}

export function getExportable(key: string): THREE.Object3D | null {
  const list = registry.get(key);
  if (!list || list.length === 0) return null;
  return list.find((entry) => entry.parent !== null) ?? list[0];
}
