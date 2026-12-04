import type { CompetitionProject, MissionModel, ProjectAsset } from './types';

/**
 * Permanently bundled FIRST LEGO League – BIOGLOW mission models.
 *
 * The BrickLink Studio `.io` files live in `public/models/fll-bioglow/`, so Vite
 * copies them into `dist/models/fll-bioglow/` and they load from the same origin
 * on localhost and on Vercel — no manual upload step, ever. This module is the
 * static manifest that ties those files to the FLL BIOGLOW preset; it is the
 * single place to add or re-order bundled models.
 *
 * Geometry is parsed with `loadCustomAssetGroup` (JSZip -> `model.ldr` ->
 * LDraw part synthesis at 0.0004 m per LDU with the inverted Y axis) and each
 * model keeps a Rapier box collider plus arrow-key nudge, "Save as Default
 * Layout" and `.io` / `.glb` / `.stl` downloads.
 */

export const FLL_BIOGLOW_MODELS_DIR = '/models/fll-bioglow';

/**
 * Official FIRST LEGO League – BIOGLOW printed mat (2362 × 1143 mm), shipped
 * verbatim in `public/mats/fll-bioglow.png`. It is used as-is: no mirroring, no
 * 180° rotation, no procedural drawing over the artwork.
 */
export const FLL_BIOGLOW_MAT_URL = '/mats/fll-bioglow.png';

/** Bumped when the bundled layout below changes, so saved projects pick it up. */
export const FLL_BIOGLOW_LAYOUT_VERSION = 2;

export interface FllBioglowModelSpec {
  /** File name inside `public/models/fll-bioglow/` */
  file: string;
  /** Display name shown in the mission-model list and download menus */
  name: string;
  /** Measured LDraw bounds [X, Y, Z] in millimetres (1 LDU = 0.4 mm) */
  dimensionsMm: [number, number, number];
  /** Uniform scale so the prop fits its grid slot on the 2362 × 1143 mm table */
  scale: number;
  /** Default field position [X, Z] in millimetres, measured from the inner corner */
  positionMm: [number, number];
  /** Exact stored file size in bytes */
  sizeBytes: number;
}

/**
 * Two rows across the far half of the table (z = 755 mm and z = 1020 mm), clear
 * of the launch areas and of the four procedural BIOGLOW props.
 */
export const FLL_BIOGLOW_MODEL_SPECS: FllBioglowModelSpec[] = [
  {
    file: 'bioglow-mission-1-map.io',
    name: 'BIOGLOW Mission Map',
    dimensionsMm: [109, 48, 87],
    scale: 1,
    positionMm: [430, 755],
    sizeBytes: 94698,
  },
  {
    file: 'bioglow-model2.io',
    name: 'BIOGLOW Model 2',
    dimensionsMm: [296, 258, 179],
    scale: 0.78,
    positionMm: [687, 755],
    sizeBytes: 269368,
  },
  {
    file: 'bioglow-model3-initial-state.io',
    name: 'BIOGLOW Model 3 — Initial State',
    dimensionsMm: [152, 105, 86],
    scale: 1,
    positionMm: [944, 755],
    sizeBytes: 319695,
  },
  {
    file: 'bioglow-model4.io',
    name: 'BIOGLOW Model 4',
    dimensionsMm: [159, 138, 165],
    scale: 1,
    positionMm: [1201, 755],
    sizeBytes: 1457681,
  },
  {
    file: 'bioglow-model5.io',
    name: 'BIOGLOW Model 5',
    dimensionsMm: [91, 137, 76],
    scale: 1,
    positionMm: [1458, 755],
    sizeBytes: 198288,
  },
  {
    file: 'bioglow-model6-initial-state.io',
    name: 'BIOGLOW Model 6 — Initial State',
    dimensionsMm: [225, 252, 228],
    scale: 1,
    positionMm: [1715, 755],
    sizeBytes: 1045576,
  },
  {
    file: 'bioglow-model7.io',
    name: 'BIOGLOW Model 7',
    dimensionsMm: [259, 290, 227],
    scale: 0.89,
    positionMm: [1972, 755],
    sizeBytes: 926688,
  },
  {
    file: 'bioglow-model9.io',
    name: 'BIOGLOW Model 9',
    dimensionsMm: [154, 122, 139],
    scale: 1,
    positionMm: [2229, 755],
    sizeBytes: 442161,
  },
  {
    file: 'bioglow-model10.io',
    name: 'BIOGLOW Model 10',
    dimensionsMm: [220, 241, 245],
    scale: 0.94,
    positionMm: [430, 1020],
    sizeBytes: 377754,
  },
  {
    file: 'bioglow-model11.io',
    name: 'BIOGLOW Model 11',
    dimensionsMm: [176, 111, 152],
    scale: 1,
    positionMm: [687, 1020],
    sizeBytes: 344613,
  },
  {
    file: 'bioglow-model12.io',
    name: 'BIOGLOW Model 12',
    dimensionsMm: [182, 131, 152],
    scale: 1,
    positionMm: [944, 1020],
    sizeBytes: 341612,
  },
  {
    file: 'bioglow-model13.io',
    name: 'BIOGLOW Model 13',
    dimensionsMm: [166, 110, 173],
    scale: 1,
    positionMm: [1201, 1020],
    sizeBytes: 536624,
  },
  {
    file: 'bioglow-model1-drone.io',
    name: 'BIOGLOW Model 1 — Drone',
    dimensionsMm: [841, 84, 294],
    scale: 0.27,
    positionMm: [1458, 1020],
    sizeBytes: 180062,
  },
  {
    file: 'bioglow-model8-snail.io',
    name: 'BIOGLOW Model 8 — Snail',
    dimensionsMm: [51, 201, 82],
    scale: 1,
    positionMm: [1715, 1020],
    sizeBytes: 132633,
  },
  {
    file: 'bioglow-model8-spider.io',
    name: 'BIOGLOW Model 8 — Spider',
    dimensionsMm: [42, 97, 120],
    scale: 1,
    positionMm: [1972, 1020],
    sizeBytes: 199814,
  },
];

export const FLL_BIOGLOW_ASSET_PREFIX = 'fll-bioglow-builtin-';

/** Stable asset id for a bundled file, so saved projects keep resolving it. */
export function fllBioglowAssetId(file: string): string {
  return `${FLL_BIOGLOW_ASSET_PREFIX}${file.replace(/\.io$/i, '')}`;
}

/**
 * Project assets pointing at the bundled files. `builtinUrl` tells
 * `loadCustomAssetGroup` to stream the bytes from the bundle instead of the
 * IndexedDB blob store, so nothing has to be uploaded per project.
 */
export function fllBioglowAssets(): Record<string, ProjectAsset> {
  const assets: Record<string, ProjectAsset> = {};
  for (const spec of FLL_BIOGLOW_MODEL_SPECS) {
    assets[fllBioglowAssetId(spec.file)] = {
      id: fllBioglowAssetId(spec.file),
      name: spec.file,
      format: 'io',
      mimeType: 'application/zip',
      dataUrl: '',
      blobStored: false,
      sizeBytes: spec.sizeBytes,
      builtinUrl: `${FLL_BIOGLOW_MODELS_DIR}/${spec.file}`,
    };
  }
  return assets;
}

/** Mission models for the bundled files, sitting flat on the mat (Y = 0). */
export function buildFllBioglowMissionModels(): MissionModel[] {
  return FLL_BIOGLOW_MODEL_SPECS.map((spec) => ({
    id: `fll-builtin-${spec.file.replace(/\.io$/i, '')}`,
    name: spec.name,
    kind: 'custom-mesh',
    positionMm: [spec.positionMm[0], 0, spec.positionMm[1]] as [number, number, number],
    rotationDeg: [0, 0, 0] as [number, number, number],
    initialPositionMm: [spec.positionMm[0], 0, spec.positionMm[1]] as [number, number, number],
    initialRotationDeg: [0, 0, 0] as [number, number, number],
    dimensionsMm: [...spec.dimensionsMm] as [number, number, number],
    scale: spec.scale,
    color: '#22d3ee',
    massGrams: 150,
    friction: 0.5,
    restitution: 0.05,
    // Competition mission models stay where they are placed, but they keep a
    // real Rapier collider so the robot pushes against them and the arrow keys
    // can still nudge them.
    physicsMode: 'static',
    colliderType: 'box',
    locked: false,
    assetId: fllBioglowAssetId(spec.file),
    assetFormat: 'io',
  }));
}

/**
 * Adds any bundled model (and its asset) that a previously saved FLL BIOGLOW
 * project is missing. Existing props — including moves the team saved — are
 * never replaced or removed.
 */
export function mergeFllBioglowLayout(project: CompetitionProject): CompetitionProject {
  const existingIds = new Set(project.missionModels.map((model) => model.id));
  const missing = buildFllBioglowMissionModels().filter((model) => !existingIds.has(model.id));

  // Older FLL projects shipped a procedurally drawn canvas instead of the
  // printed mat. Swap it for the official image exactly once (the layout
  // version above), always upright and unstretched in aspect terms.
  const table = project.table.matDataUrl?.startsWith('data:')
    ? {
        ...project.table,
        matDataUrl: FLL_BIOGLOW_MAT_URL,
        matRotationDeg: 0 as const,
        matFitMode: 'stretch' as const,
      }
    : project.table;

  return {
    ...project,
    table,
    missionModels: missing.length ? [...project.missionModels, ...missing] : project.missionModels,
    assets: { ...fllBioglowAssets(), ...project.assets },
    layoutVersion: FLL_BIOGLOW_LAYOUT_VERSION,
  };
}
