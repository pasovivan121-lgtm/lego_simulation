import * as THREE from 'three';

/**
 * Global coordinate & unit conventions:
 * - 1 Three.js / Rapier world unit = 1.0 meter (1 mm = 0.001 m).
 * - Field coordinates (mm): origin (0, 0) at Bottom-Left (South-West) inner corner of table.
 *   - fieldX: 0 (West/Left wall) -> widthMm (East/Right wall)  [maps to +sceneX]
 *   - fieldZ: 0 (South/Bottom wall) -> depthMm (North/Top wall) [maps to -sceneZ]
 *   - fieldY: 0 (Mat surface) -> up in mm                       [maps to +sceneY]
 * - Robot Local coordinates (mm): right-handed vehicle frame:
 *   - +X = Right side of robot
 *   - +Y = Up from mat surface
 *   - -Z = Forward (front bumper), +Z = Rear
 * - Robot Heading (degrees):
 *   - 0° = East (+fieldX)
 *   - +90° = South (-fieldZ) [Clockwise right turn]
 *   - -90° = North (+fieldZ) [Counter-clockwise left turn]
 *   - 180° = West (-fieldX)
 */

export const MM_TO_M = 0.001;
export const M_TO_MM = 1000;

export function fieldMmToSceneMeters(
  fieldXMm: number,
  fieldYMm: number,
  fieldZMm: number,
  tableWidthMm: number,
  tableDepthMm: number
): [number, number, number] {
  const sx = (fieldXMm - tableWidthMm * 0.5) * MM_TO_M;
  const sy = fieldYMm * MM_TO_M;
  const sz = (tableDepthMm * 0.5 - fieldZMm) * MM_TO_M;
  return [sx, sy, sz];
}

export function sceneMetersToFieldMm(
  sceneX: number,
  sceneY: number,
  sceneZ: number,
  tableWidthMm: number,
  tableDepthMm: number
): [number, number, number] {
  const fx = sceneX * M_TO_MM + tableWidthMm * 0.5;
  const fy = sceneY * M_TO_MM;
  const fz = tableDepthMm * 0.5 - sceneZ * M_TO_MM;
  return [fx, fy, fz];
}

/**
 * Converts continuous or wrapped heading (deg, 0=East, +CW) to Three.js Y-axis yaw (radians).
 */
export function headingDegToThreeYawRad(headingDeg: number): number {
  return -Math.PI * 0.5 - THREE.MathUtils.degToRad(headingDeg);
}

/**
 * Extracts wrapped heading in degrees (-180..180, 0=East, +CW) from a quaternion.
 */
export function quaternionToHeadingDeg(q: { x: number; y: number; z: number; w: number }): number {
  // Forward vector in robot local frame is (0, 0, -1)
  const v = new THREE.Vector3(0, 0, -1).applyQuaternion(
    new THREE.Quaternion(q.x, q.y, q.z, q.w)
  );
  // In scene space: East = (+1, 0, 0), South (CW +90°) = (0, 0, +1)
  const rad = Math.atan2(v.z, v.x);
  return THREE.MathUtils.radToDeg(rad);
}

/**
 * Transforms a robot-local mm offset [lx, ly, lz] into scene world meters given robot pose.
 */
export function robotLocalMmToSceneMeters(
  localMm: [number, number, number],
  robotBodyPos: { x: number; y: number; z: number },
  robotBodyRot: { x: number; y: number; z: number; w: number }
): [number, number, number] {
  const v = new THREE.Vector3(
    localMm[0] * MM_TO_M,
    localMm[1] * MM_TO_M,
    localMm[2] * MM_TO_M
  ).applyQuaternion(
    new THREE.Quaternion(robotBodyRot.x, robotBodyRot.y, robotBodyRot.z, robotBodyRot.w)
  );
  return [robotBodyPos.x + v.x, robotBodyPos.y + v.y, robotBodyPos.z + v.z];
}
