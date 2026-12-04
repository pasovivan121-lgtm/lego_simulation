import { ColorSensorReading } from '../projects/types';
import { useProjectStore } from '../projects/useProjectStore';
import { sharedPhysics, sharedSampler } from '../physics/sharedWorld';
import { quaternionToHeadingDeg, sceneMetersToFieldMm } from '../scene/coordinates';

export interface RobotPoseMm {
  xMm: number;
  zMm: number;
  headingDeg: number;
}

/**
 * Live robot pose in field millimetres (single source of truth: the Rapier3D
 * chassis body, falling back to the authored spawn pose before physics boots).
 */
export function robotPoseMm(): RobotPoseMm {
  const project = useProjectStore.getState().getActiveProject();
  const robot = project.robots.find((r) => r.id === project.activeRobotId) || project.robots[0];
  if (!sharedPhysics.ready) {
    return {
      xMm: robot?.spawnPositionMm[0] ?? 150,
      zMm: robot?.spawnPositionMm[1] ?? 150,
      headingDeg: robot?.spawnHeadingDeg ?? 0,
    };
  }
  const state = sharedPhysics.getRenderState();
  const [x, , z] = sceneMetersToFieldMm(
    state.robotPosMeters[0],
    state.robotPosMeters[1],
    state.robotPosMeters[2],
    project.table.widthMm,
    project.table.depthMm
  );
  const q = state.robotQuat;
  return {
    xMm: x,
    zMm: z,
    headingDeg: quaternionToHeadingDeg({ x: q[0], y: q[1], z: q[2], w: q[3] }),
  };
}

/**
 * Robot-local millimetre offset -> field millimetres.
 * Local frame: +X right, −Z forward (matches the CAD convention in coordinates.ts).
 */
export function localToFieldMm(
  pose: RobotPoseMm,
  localXMm: number,
  localZMm: number
): [number, number] {
  const h = (pose.headingDeg * Math.PI) / 180;
  const fwdX = Math.cos(h);
  const fwdZ = -Math.sin(h);
  const rightX = -fwdZ;
  const rightZ = fwdX;
  const forwardMm = -localZMm; // local −Z is forward
  return [pose.xMm + fwdX * forwardMm + rightX * localXMm, pose.zMm + fwdZ * forwardMm + rightZ * localXMm];
}

interface AabbProp {
  cx: number;
  cz: number;
  hx: number;
  hz: number;
  heightMm: number;
}

function livePropAabbs(): AabbProp[] {
  const project = useProjectStore.getState().getActiveProject();
  const live = sharedPhysics.ready ? sharedPhysics.getRenderState().missionTransforms : {};
  return project.missionModels.map((model) => {
    const liveTf = live[model.id];
    let cx = model.positionMm[0];
    let cz = model.positionMm[2];
    let rotY = model.rotationDeg[1];
    if (liveTf) {
      const [x, , z] = sceneMetersToFieldMm(
        liveTf.positionMeters[0],
        liveTf.positionMeters[1],
        liveTf.positionMeters[2],
        project.table.widthMm,
        project.table.depthMm
      );
      cx = x;
      cz = z;
      const [qx, qy, qz, qw] = liveTf.quaternion;
      rotY = quaternionToHeadingDeg({ x: qx, y: qy, z: qz, w: qw });
    }
    const w = model.dimensionsMm[0] * model.scale * 0.5;
    const d = model.dimensionsMm[2] * model.scale * 0.5;
    const rad = (rotY * Math.PI) / 180;
    const c = Math.abs(Math.cos(rad));
    const s = Math.abs(Math.sin(rad));
    return {
      cx,
      cz,
      // Axis-aligned bounds of the rotated footprint: conservative, never tunnels.
      hx: Math.max(1, c * w + s * d),
      hz: Math.max(1, s * w + c * d),
      heightMm: model.dimensionsMm[1] * model.scale,
    };
  });
}

/**
 * 2D ray cast (field millimetres) against the table walls and every live prop.
 * Used by the HC-SR04, VL53L0X and limit-switch bridges.
 */
export function castRayMm(
  originXMm: number,
  originZMm: number,
  angleDeg: number,
  maxMm = 4000
): number {
  const project = useProjectStore.getState().getActiveProject();
  const rad = (angleDeg * Math.PI) / 180;
  const dx = Math.cos(rad);
  const dz = Math.sin(rad);
  let best = maxMm;

  // Walls (the birch frame around the vinyl mat).
  const wallTs: number[] = [];
  if (dx > 1e-6) wallTs.push((project.table.widthMm - originXMm) / dx);
  if (dx < -1e-6) wallTs.push((0 - originXMm) / dx);
  if (dz > 1e-6) wallTs.push((project.table.depthMm - originZMm) / dz);
  if (dz < -1e-6) wallTs.push((0 - originZMm) / dz);
  for (const t of wallTs) if (t > 0.5 && t < best) best = t;

  for (const prop of livePropAabbs()) {
    if (prop.heightMm < 6) continue;
    const minX = prop.cx - prop.hx;
    const maxX = prop.cx + prop.hx;
    const minZ = prop.cz - prop.hz;
    const maxZ = prop.cz + prop.hz;

    let tMin = -Infinity;
    let tMax = Infinity;
    let miss = false;
    for (const [o, d, lo, hi] of [
      [originXMm, dx, minX, maxX],
      [originZMm, dz, minZ, maxZ],
    ] as [number, number, number, number][]) {
      if (Math.abs(d) < 1e-6) {
        if (o < lo || o > hi) {
          miss = true;
          break;
        }
        continue;
      }
      let t1 = (lo - o) / d;
      let t2 = (hi - o) / d;
      if (t1 > t2) [t1, t2] = [t2, t1];
      tMin = Math.max(tMin, t1);
      tMax = Math.min(tMax, t2);
      if (tMin > tMax) {
        miss = true;
        break;
      }
    }
    if (miss) continue;
    const hit = tMin > 0 ? tMin : tMax > 0 ? 0 : Infinity;
    if (hit < best) best = hit;
  }

  return Math.round(best);
}

/** Optical sample of the printed mat under a field-mm point. */
export function sampleMatAt(xMm: number, zMm: number): ColorSensorReading {
  try {
    return sharedSampler.sampleSensor('A', xMm, zMm, 6);
  } catch {
    return {
      port: 'A',
      reflection: 0,
      r: 0,
      g: 0,
      b: 0,
      h: 0,
      s: 0,
      v: 0,
      color: 'NONE',
      worldXMm: Math.round(xMm),
      worldZMm: Math.round(zMm),
    };
  }
}

/** Full 360° VL53L0X sweep, clockwise, one entry per 15°. */
export function lidarScanMm(pose: RobotPoseMm, rays = 24): number[] {
  const out: number[] = [];
  for (let i = 0; i < rays; i++) {
    const fieldAngle = -pose.headingDeg + (i * 360) / rays; // heading grows clockwise
    out.push(castRayMm(pose.xMm, pose.zMm, fieldAngle, 2000));
  }
  return out;
}

/** Distance in cm to the nearest obstacle inside the robot footprint. */
export function nearestObstacleMm(pose: RobotPoseMm, halfWidthMm = 90, halfLengthMm = 100): number {
  const samples = [
    [0, -halfLengthMm],
    [-halfWidthMm, -halfLengthMm * 0.4],
    [halfWidthMm, -halfLengthMm * 0.4],
    [-halfWidthMm, halfLengthMm * 0.4],
    [halfWidthMm, halfLengthMm * 0.4],
  ];
  let best = Infinity;
  for (const [lx, lz] of samples) {
    const [wx, wz] = localToFieldMm(pose, lx, lz);
    best = Math.min(best, castRayMm(wx, wz, -pose.headingDeg, 300) + 0);
  }
  return Math.round(best);
}
