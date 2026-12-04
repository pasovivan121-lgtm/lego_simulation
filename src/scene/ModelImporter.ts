import * as THREE from 'three';
import JSZip from 'jszip';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { STLLoader } from 'three/examples/jsm/loaders/STLLoader.js';
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js';
import { LDrawLoader } from 'three/examples/jsm/loaders/LDrawLoader.js';
import { ProjectAsset } from '../projects/types';
import { getAssetBytes, putAssetBlob } from '../projects/assetStore';
import { MM_TO_M } from './coordinates';

/**
 * Draco is configured once against the locally bundled decoder in `/draco/`.
 * Models stay compressed binary all the way into GPU buffers: the GLB ArrayBuffer
 * is handed straight to GLTFLoader, never unpacked into JSON or text vertices.
 */
let dracoLoader: DRACOLoader | null = null;
function getDracoLoader(): DRACOLoader {
  if (!dracoLoader) {
    dracoLoader = new DRACOLoader();
    dracoLoader.setDecoderPath('/draco/');
  }
  return dracoLoader;
}

/**
 * Reads an asset's bytes straight from the binary Blob store, falling back to a
 * legacy inline data URL for projects created before the blob pipeline.
 */
async function assetArrayBuffer(asset: ProjectAsset): Promise<ArrayBuffer> {
  const stored = await getAssetBytes(asset.id);
  if (stored) return stored;
  if (asset.dataUrl) return dataUrlToArrayBuffer(asset.dataUrl);
  // Models shipped in `public/` (the FLL BIOGLOW `.io` bundle) stream straight
  // from the same origin — localhost and Vercel serve the identical files.
  if (asset.builtinUrl) {
    const response = await fetch(asset.builtinUrl);
    if (!response.ok) {
      throw new Error(`Bundled model ${asset.builtinUrl} failed to load (${response.status})`);
    }
    return response.arrayBuffer();
  }
  throw new Error(`No binary payload stored for asset "${asset.name}"`);
}

function dataUrlToArrayBuffer(dataUrl: string): ArrayBuffer {
  const comma = dataUrl.indexOf(',');
  const base64 = comma >= 0 ? dataUrl.slice(comma + 1) : dataUrl;
  const bin = atob(base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes.buffer;
}

function dataUrlToText(dataUrl: string): string {
  const buf = dataUrlToArrayBuffer(dataUrl);
  return new TextDecoder('utf-8').decode(buf);
}

// Standard LEGO LDraw color palette for `.ldr` and BrickLink Studio `.io` files
const LDRAW_COLOR_MAP: Record<number, string> = {
  0: '#18181b',  // Black
  1: '#2563eb',  // Blue
  2: '#16a34a',  // Green
  3: '#06b6d4',  // Dark Turquoise / SPIKE Cyan
  4: '#dc2626',  // Red
  5: '#db2777',  // Dark Pink / SPIKE Magenta
  6: '#78350f',  // Brown
  7: '#9ca3af',  // Light Gray
  8: '#4b5563',  // Dark Gray
  14: '#facc15', // Yellow
  15: '#f8fafc', // White
  25: '#f97316', // Orange
  71: '#cbd5e1', // Light Bluish Gray
  72: '#475569', // Dark Bluish Gray
  322: '#22d3ee',// Medium Azure
};

/**
 * Fallback procedural LDraw Brick/Part synthesizer when external LDraw library subparts
 * aren't bundled locally (e.g., BrickLink Studio `.io` files referencing `32524.dat`, etc.).
 * Ensures every `.io` and `.ldr` file renders recognizable colored 3D LEGO geometry immediately!
 */
function parseLdrawTextToGroup(ldrText: string, fallbackColor = '#f59e0b'): THREE.Group {
  const group = new THREE.Group();
  const lines = ldrText.split(/\r?\n/);

  // LDraw units (LDU): 1 LDU = 0.4 mm -> 0.0004 meters, and LDraw Y is inverted (-Y is up)
  const LDU_TO_M = 0.4 * MM_TO_M;

  let partCount = 0;
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line.startsWith('1 ')) continue;
    const tokens = line.split(/\s+/);
    if (tokens.length < 15) continue;

    const colorCode = parseInt(tokens[1], 10);
    const x = parseFloat(tokens[2]) * LDU_TO_M;
    const y = -parseFloat(tokens[3]) * LDU_TO_M;
    const z = parseFloat(tokens[4]) * LDU_TO_M;

    const a = parseFloat(tokens[5]);
    const b = parseFloat(tokens[6]);
    const c = parseFloat(tokens[7]);
    const d = parseFloat(tokens[8]);
    const e = parseFloat(tokens[9]);
    const f = parseFloat(tokens[10]);
    const g = parseFloat(tokens[11]);
    const h = parseFloat(tokens[12]);
    const i = parseFloat(tokens[13]);
    const partFile = tokens.slice(14).join(' ').toLowerCase();

    if ([x, y, z, a, b, c, d, e, f, g, h, i].some((n) => Number.isNaN(n))) continue;

    const hex = LDRAW_COLOR_MAP[colorCode] ?? fallbackColor;
    const mat = new THREE.MeshStandardMaterial({
      color: hex,
      roughness: 0.32,
      metalness: 0.08,
    });

    // Infer approximate brick/beam/wheel geometry from common LDraw part IDs
    let geo: THREE.BufferGeometry;
    if (partFile.includes('wheel') || partFile.includes('tyre') || partFile.includes('55982') || partFile.includes('39367')) {
      geo = new THREE.CylinderGeometry(0.028, 0.028, 0.014, 24);
      geo.rotateZ(Math.PI * 0.5);
    } else if (partFile.includes('32524') || partFile.includes('liftarm') || partFile.includes('32316')) {
      geo = new THREE.BoxGeometry(0.008, 0.008, 0.056);
    } else if (partFile.includes('32525') || partFile.includes('40490')) {
      geo = new THREE.BoxGeometry(0.008, 0.008, 0.072);
    } else {
      geo = new THREE.BoxGeometry(0.016, 0.0096, 0.024);
    }

    const mesh = new THREE.Mesh(geo, mat);
    const rotMat = new THREE.Matrix4().set(
      a, b, c, 0,
      -d, -e, -f, 0,
      g, h, i, 0,
      0, 0, 0, 1
    );
    mesh.quaternion.setFromRotationMatrix(rotMat);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
    partCount++;
  }

  // Also try Three.js LDrawLoader if raw triangle/quad lines (types 3 & 4) are embedded
  if (partCount === 0) {
    try {
      const loader = new LDrawLoader();
      loader.parse(ldrText, '', (parsedGroup: THREE.Group) => {
        parsedGroup.scale.set(LDU_TO_M, -LDU_TO_M, LDU_TO_M);
        group.add(parsedGroup);
      });
    } catch {
      // Fallback block if empty
    }
  }

  if (group.children.length === 0) {
    const fallbackMesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.06, 0.04, 0.06),
      new THREE.MeshStandardMaterial({ color: fallbackColor, roughness: 0.35 })
    );
    fallbackMesh.castShadow = true;
    group.add(fallbackMesh);
  }

  // Center X/Z and place bottom at Y=0
  const box = new THREE.Box3().setFromObject(group);
  if (!box.isEmpty()) {
    const center = new THREE.Vector3();
    box.getCenter(center);
    for (const child of group.children) {
      child.position.x -= center.x;
      child.position.z -= center.z;
      child.position.y -= box.min.y;
    }
  }

  return group;
}

const modelCache = new Map<string, THREE.Group>();

/**
 * Loads `.glb`, `.gltf`, `.stl`, `.obj`, `.ldr`, and BrickLink Studio `.io` (ZIP) assets
 * into normalized Three.js Groups scaled in meters.
 */
export async function loadCustomAssetGroup(
  asset: ProjectAsset,
  tintColor = '#f59e0b'
): Promise<THREE.Group> {
  const cached = modelCache.get(asset.id);
  if (cached) {
    return cached.clone(true);
  }

  const group = new THREE.Group();
  const ext = asset.format;

  if (ext === 'glb' || ext === 'gltf') {
    const loader = new GLTFLoader();
    loader.setDRACOLoader(getDracoLoader());
    const buf = await assetArrayBuffer(asset);
    const gltf = await new Promise<{ scene: THREE.Group }>((resolve, reject) => {
      loader.parse(buf, '', (res) => resolve(res), (err) => reject(err));
    });
    gltf.scene.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        obj.castShadow = true;
        obj.receiveShadow = true;
      }
    });
    group.add(gltf.scene);
  } else if (ext === 'stl') {
    const loader = new STLLoader();
    // Binary STL: parsed straight from the ArrayBuffer, normals computed on demand.
    const geo = loader.parse(await assetArrayBuffer(asset));
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(
      geo,
      new THREE.MeshStandardMaterial({ color: tintColor, roughness: 0.38, metalness: 0.1 })
    );
    // STL files exported from CAD are typically in millimeters -> scale by 0.001 if large
    geo.computeBoundingBox();
    if (geo.boundingBox) {
      const span = geo.boundingBox.max.x - geo.boundingBox.min.x;
      if (span > 2.5) {
        mesh.scale.setScalar(MM_TO_M);
      }
    }
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
  } else if (ext === 'obj') {
    const loader = new OBJLoader();
    const objGroup = loader.parse(new TextDecoder('utf-8').decode(await assetArrayBuffer(asset)));
    objGroup.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        const m = child as THREE.Mesh;
        m.material = new THREE.MeshStandardMaterial({
          color: tintColor,
          roughness: 0.4,
          metalness: 0.1,
        });
        m.castShadow = true;
        m.receiveShadow = true;
      }
    });
    const box = new THREE.Box3().setFromObject(objGroup);
    if (!box.isEmpty() && box.max.x - box.min.x > 2.5) {
      objGroup.scale.setScalar(MM_TO_M);
    }
    group.add(objGroup);
  } else if (ext === 'ldr') {
    const ldrText = new TextDecoder('utf-8').decode(await assetArrayBuffer(asset));
    group.add(parseLdrawTextToGroup(ldrText, tintColor));
  } else if (ext === 'io') {
    // BrickLink Studio `.io` files are ZIP archives containing `model.ldr` / `model2.ldr`
    const zip = await JSZip.loadAsync(await assetArrayBuffer(asset));
    const ldrEntry =
      zip.file('model.ldr') ||
      zip.file('model2.ldr') ||
      Object.values(zip.files).find((f) => f.name.endsWith('.ldr') || f.name.endsWith('.mpd'));
    if (ldrEntry) {
      const ldrText = await ldrEntry.async('string');
      group.add(parseLdrawTextToGroup(ldrText, tintColor));
    } else {
      const fallback = new THREE.Mesh(
        new THREE.BoxGeometry(0.08, 0.05, 0.08),
        new THREE.MeshStandardMaterial({ color: tintColor })
      );
      group.add(fallback);
    }
  }

  // Normalize origin to center X/Z, bottom Y=0
  const bbox = new THREE.Box3().setFromObject(group);
  if (!bbox.isEmpty()) {
    const c = new THREE.Vector3();
    bbox.getCenter(c);
    const wrapper = new THREE.Group();
    group.position.set(-c.x, -bbox.min.y, -c.z);
    wrapper.add(group);
    modelCache.set(asset.id, wrapper);
    return wrapper.clone(true);
  }

  modelCache.set(asset.id, group);
  return group.clone(true);
}

export async function readFileAsProjectAsset(file: File): Promise<{
  asset: ProjectAsset;
  inferredDimensionsMm: [number, number, number];
}> {
  const lower = file.name.toLowerCase();
  let format: ProjectAsset['format'] = 'glb';
  if (lower.endsWith('.gltf')) format = 'gltf';
  else if (lower.endsWith('.stl')) format = 'stl';
  else if (lower.endsWith('.obj')) format = 'obj';
  else if (lower.endsWith('.ldr') || lower.endsWith('.mpd')) format = 'ldr';
  else if (lower.endsWith('.io')) format = 'io';

  const asset: ProjectAsset = {
    id: `asset-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name: file.name,
    format,
    mimeType: file.type || 'application/octet-stream',
    // Geometry is stored as a raw binary Blob: nothing is base64-encoded into
    // the project record or IndexedDB JSON.
    dataUrl: '',
    blobStored: true,
    sizeBytes: file.size,
  };
  await putAssetBlob(asset.id, file, {
    name: file.name,
    format,
    mimeType: asset.mimeType,
  });

  let dimsMm: [number, number, number] = [80, 60, 80];
  try {
    const grp = await loadCustomAssetGroup(asset);
    const box = new THREE.Box3().setFromObject(grp);
    if (!box.isEmpty()) {
      const size = new THREE.Vector3();
      box.getSize(size);
      dimsMm = [
        Math.max(16, Math.round(size.x * 1000)),
        Math.max(16, Math.round(size.y * 1000)),
        Math.max(16, Math.round(size.z * 1000)),
      ];
    }
  } catch {
    // Keep default fallback dimensions
  }

  return { asset, inferredDimensionsMm: dimsMm };
}
