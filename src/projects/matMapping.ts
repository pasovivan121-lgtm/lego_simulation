/**
 * Single source of truth for the mat-image ↔ 3D-world mapping.
 *
 * Conventions (identical for props, scoring zones and colour sensors):
 *   u ∈ [0, 1]  left → right across the printed mat   (0 = left wall)
 *   v ∈ [0, 1]  top  → bottom down the printed mat    (0 = far wall, 1 = near wall)
 *
 * The mat image is NOT mirrored or rotated:
 *   - the black START arc is bottom-left   (u ≈ 0..0.22, v ≈ 0.58..1.0)
 *   - the purple Stage is top-right        (u ≈ 0.82..0.97, v ≈ 0.04..0.24)
 *
 * World/Three.js space is metres, centred on the mat:
 *   worldX = (u - 0.5) * width
 *   worldZ = (v - 0.5) * depth      (+Z = toward the bottom edge of the image)
 *   worldY = height above the vinyl
 *
 * Field space (used by mission models / physics / referee) is millimetres from
 * the bottom-left inner corner:
 *   fieldX = u * width
 *   fieldZ = (1 - v) * depth        (printed top = far wall = Z = depth)
 */

export const RFB_FIELD_MM = { widthMm: 1400, depthMm: 700 } as const;

export interface MatFieldSize {
  widthMm: number;
  depthMm: number;
}

const DEFAULT_SIZE: MatFieldSize = {
  widthMm: RFB_FIELD_MM.widthMm,
  depthMm: RFB_FIELD_MM.depthMm,
};

/**
 * The canonical helper: mat UV → Three.js world metres (centred on the table).
 * `matUVToFieldMm` is its millimetre projection (field space used by physics).
 */
export function matUVToWorld(
  u: number,
  v: number,
  heightY = 0,
  size: MatFieldSize = DEFAULT_SIZE
): [number, number, number] {
  return [
    (u - 0.5) * (size.widthMm / 1000),
    heightY,
    (v - 0.5) * (size.depthMm / 1000),
  ];
}

/**
 * Mat UV → field millimetres [X, Y(height), Z] from the bottom-left corner.
 *
 * Derived from `matUVToWorld`, so props, scoring zones and colour sensors all
 * flow through one formula: a millimetre is never computed independently.
 */
export function matUVToFieldMm(
  u: number,
  v: number,
  heightMm = 0,
  size: MatFieldSize = DEFAULT_SIZE
): [number, number, number] {
  const [worldX, , worldZ] = matUVToWorld(u, v, heightMm / 1000, size);
  return [
    worldX * 1000 + size.widthMm / 2,
    heightMm,
    size.depthMm / 2 - worldZ * 1000,
  ];
}

/** Field millimetres → mat UV (inverse of `matUVToFieldMm`). */
export function fieldMmToMatUV(
  xMm: number,
  zMm: number,
  size: MatFieldSize = DEFAULT_SIZE
): [number, number] {
  return [xMm / size.widthMm, 1 - zMm / size.depthMm];
}

/**
 * Rotation applied to a prop so its local +Z (the "front" axis, e.g. the black
 * lens marker on the tape roll) points along +v (down the printed mat).
 */
export const FRONT_TOWARD_PLUS_V_ROT_Y_DEG = 0;
