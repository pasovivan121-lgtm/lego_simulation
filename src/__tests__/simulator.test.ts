import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  computeWaypointKinematics,
  generateDeterministicWaypointPython,
} from '../ai/geminiCopilot';
import { computeRobotSpecs } from '../builder/partCatalog';
import { RapierPhysicsWorld } from '../physics/RapierPhysicsWorld';
import {
  createDefaultSpikeRobot,
  createFllBioGlowProject,
  createRoboticsForBulgariaProject,
} from '../projects/presets';
import {
  fieldMmToSceneMeters,
  headingDegToThreeYawRad,
  quaternionToHeadingDeg,
  sceneMetersToFieldMm,
} from '../scene/coordinates';
import { MatSensorSampler } from '../scene/MatSensorSampler';
import {
  fieldMmToMatUV,
  matUVToFieldMm,
  matUVToWorld,
  RFB_FIELD_MM,
} from '../projects/matMapping';

describe('Field & Robot 3D Coordinate Math', () => {
  it('round-trips field mm to Three.js scene meters accurately', () => {
    const [sx, sy, sz] = fieldMmToSceneMeters(150, 28, 150, 1400, 700);
    expect(sx).toBeCloseTo(-0.55, 5);
    expect(sy).toBeCloseTo(0.028, 5);
    expect(sz).toBeCloseTo(0.2, 5);

    const [fx, fy, fz] = sceneMetersToFieldMm(sx, sy, sz, 1400, 700);
    expect(fx).toBeCloseTo(150, 4);
    expect(fy).toBeCloseTo(28, 4);
    expect(fz).toBeCloseTo(150, 4);
  });

  it('maps clockwise Pybricks heading (0=East, +90=South, -90=North) consistently', () => {
    for (const h of [0, 45, 90, -90, -135, 179]) {
      const yaw = headingDegToThreeYawRad(h);
      const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
      const recovered = quaternionToHeadingDeg(q);
      expect(recovered).toBeCloseTo(h, 3);
    }
  });
});

describe('ColorSensor Optical Classifier', () => {
  it('accurately classifies LEGO competition colors from RGB values', () => {
    const classify = (r: number, g: number, b: number) => {
      const refl = Math.round(((0.2126 * r + 0.7152 * g + 0.0722 * b) / 255) * 100);
      const { h, s, v } = MatSensorSampler.rgbToHsv(r, g, b);
      return MatSensorSampler.classifyLegoColor(h, s, v, refl);
    };

    expect(classify(10, 10, 12)).toBe('BLACK');
    expect(classify(248, 250, 252)).toBe('WHITE');
    expect(classify(220, 38, 38)).toBe('RED');
    expect(classify(22, 163, 74)).toBe('GREEN');
    expect(classify(37, 99, 235)).toBe('BLUE');
    expect(classify(234, 179, 8)).toBe('YELLOW');
  });
});

describe('V2 Official Competition Presets & Props', () => {
  it('pre-builds Robotics for Bulgaria 2026/2027 with official mat and all 28 mission props', () => {
    const rfb = createRoboticsForBulgariaProject();
    expect(rfb.table.widthMm).toBe(1400);
    expect(rfb.table.depthMm).toBe(700);
    expect(rfb.table.wallHeightMm).toBe(50);
    expect(rfb.table.matchDurationSec).toBe(120);
    expect(rfb.table.matDataUrl).toBe('/mats/robotics-bg-2026.jpg');
    expect(rfb.missionModels).toHaveLength(28);

    // Extra buildable LEGO models staged in the START base
    expect(rfb.missionModels.filter((m) => m.kind === 'lego-flower')).toHaveLength(4);
    expect(rfb.missionModels.filter((m) => m.kind === 'lego-bush')).toHaveLength(1);
    expect(rfb.missionModels.filter((m) => m.kind === 'lego-tree')).toHaveLength(1);

    // Strict 1:1 calibrated dimensions (mm)
    const dims = (id: string) => rfb.missionModels.find((m) => m.id === id)!.dimensionsMm;
    expect(dims('rfb-tree')).toEqual([116, 148, 58]);
    expect(dims('rfb-maca')).toEqual([31, 11, 23]);
    expect(dims('rfb-camera')).toEqual([58, 19, 58]);
    expect(dims('rfb-cup')).toEqual([72, 82, 72]);
    expect(dims('rfb-aid-1')).toEqual([18, 18, 18]);
    expect(dims('rfb-book-a')).toEqual([75, 15, 25]);
    expect(dims('rfb-actor-blue')).toEqual([93, 18, 25]);
    expect(dims('rfb-waste-red')).toEqual([38, 6, 38]);
    expect(dims('rfb-sponge')).toEqual([95, 30, 65]);
    expect(dims('rfb-sharo')).toEqual([32, 48, 64]);

    // Check Cyrillic Books А, Б, В, Г, Д
    const books = rfb.missionModels.filter((m) => m.kind === 'rfb-book-jenga');
    expect(books.map((b) => b.labelText).sort()).toEqual(['А', 'Б', 'В', 'Г', 'Д'].sort());

    // Check 5 Humanitarian Aid Cubes & 3 Recycling Flower Tokens
    expect(rfb.missionModels.filter((m) => m.kind === 'rfb-wood-cube')).toHaveLength(5);
    expect(rfb.missionModels.filter((m) => m.kind === 'rfb-flower-waste')).toHaveLength(3);

    const fll = createFllBioGlowProject();
    expect(fll.table.widthMm).toBe(2362);
    expect(fll.table.depthMm).toBe(1143);
    expect(fll.table.wallHeightMm).toBe(77);
    expect(fll.table.matchDurationSec).toBe(150);
  });

  it('computes default 4-motor / 2-sensor SPIKE Prime robot specs', () => {
    const robot = createDefaultSpikeRobot();
    const specs = computeRobotSpecs(robot.parts);
    expect(specs.wheelDiameterMm).toBe(56);
    expect(specs.axleTrackMm).toBe(120);
    expect(specs.totalMassGrams).toBeGreaterThan(600);
  });
});

describe('Waypoint Kinematics, 120Hz Rapier3D Physics & Official Scoring', () => {
  it('computes turn angles and distances across 3D mat waypoints', () => {
    const robot = createDefaultSpikeRobot([150, 150], 0);
    const legs = computeWaypointKinematics(robot, [
      { id: 'w1', label: 'WP1', xMm: 450, zMm: 150 },
      { id: 'w2', label: 'WP2', xMm: 450, zMm: 450 },
    ]);
    expect(legs).toHaveLength(2);
    expect(legs[0].turnDeg).toBeCloseTo(0, 1);
    expect(legs[0].distanceMm).toBe(300);
    expect(legs[1].turnDeg).toBeCloseTo(-90, 1);
    expect(legs[1].distanceMm).toBe(300);

    const py = generateDeterministicWaypointPython(robot, [
      { id: 'w1', label: 'WP1', xMm: 450, zMm: 150 },
    ]);
    expect(py).toContain('DriveBase');
    expect(py).toContain('robot.straight(300)');
  });

  it('keeps Maca resting stably on top of The Tree at start (0 initial score) and drives robot cleanly', async () => {
    const sampler = new MatSensorSampler();
    const physics = new RapierPhysicsWorld(sampler);
    const project = createRoboticsForBulgariaProject();

    await physics.rebuildFromProject(project);
    expect(physics.ready).toBe(true);

    // Step 0.5s idle: Tree stays inside Zone 3 outline and Maca rests stably on top -> 0 pts
    for (let i = 0; i < 30; i++) {
      physics.stepFrame(1 / 60, 1, true);
    }
    const idleSnap = physics.sampleTelemetry();
    expect(idleSnap.score).toBe(0);

    // Drive forward out of START base
    physics.commandMotorVelocity('A', 400);
    physics.commandMotorVelocity('B', 400);
    for (let i = 0; i < 30; i++) {
      physics.stepFrame(1 / 60, 1, true);
    }

    const drivenSnap = physics.sampleTelemetry();
    expect(drivenSnap.robotXMm).toBeGreaterThan(200);
  });

  it('scores +16 pts when Camera lens is rotated toward Theater Stage and +5 pts when Aid is in Cup', async () => {
    const sampler = new MatSensorSampler();
    const physics = new RapierPhysicsWorld(sampler);
    const project = createRoboticsForBulgariaProject();

    // Rotate Camera 180 deg around Y so lens faces Stage (1265, 595) and place Aid #1 inside Cup (640, 225)
    project.missionModels = project.missionModels.map((m) => {
      if (m.id === 'rfb-camera') {
        return { ...m, initialRotationDeg: [0, 180, 0], rotationDeg: [0, 180, 0] };
      }
      if (m.id === 'rfb-aid-1') {
        return { ...m, initialPositionMm: [640, 25, 225], positionMm: [640, 25, 225] };
      }
      return m;
    });

    await physics.rebuildFromProject(project);
    for (let i = 0; i < 15; i++) {
      physics.stepFrame(1 / 60, 1, true);
    }

    const snap = physics.sampleTelemetry();
    expect(snap.score).toBe(21); // +16 Camera + 5 Aid Cube #1
    expect(snap.activeRuleDescriptions.some((d) => d.includes('Camera rotated'))).toBe(true);
    expect(snap.activeRuleDescriptions.some((d) => d.includes('Humanitarian Aid'))).toBe(true);
  });
});

describe('Printed Mat UV ↔ Field mm ↔ Three.js metres', () => {
  it('keeps the mat unmirrored: image top-left is left/far, bottom-right is right/near', () => {
    const topLeft = matUVToWorld(0, 0);
    expect(topLeft[0]).toBeCloseTo(-0.7, 5);
    expect(topLeft[2]).toBeCloseTo(-0.35, 5);

    const bottomRight = matUVToWorld(1, 1);
    expect(bottomRight[0]).toBeCloseTo(0.7, 5);
    expect(bottomRight[2]).toBeCloseTo(0.35, 5);

    // START arc lives bottom-left of the printed image.
    const start = matUVToWorld(0.11, 0.79);
    expect(start[0]).toBeLessThan(0);
    expect(start[2]).toBeGreaterThan(0);

    // Purple Stage lives top-right.
    const stage = matUVToWorld(0.89, 0.145);
    expect(stage[0]).toBeGreaterThan(0);
    expect(stage[2]).toBeLessThan(0);
  });

  it('agrees with field millimetres for every prop and zone (no flipped axes)', () => {
    const rfb = createRoboticsForBulgariaProject();
    for (const model of rfb.missionModels) {
      const [u, v] = fieldMmToMatUV(model.initialPositionMm[0], model.initialPositionMm[2], RFB_FIELD_MM);
      const world = matUVToWorld(u, v, model.initialPositionMm[1] / 1000, RFB_FIELD_MM);
      const viaField = fieldMmToSceneMeters(
        model.initialPositionMm[0],
        model.initialPositionMm[1],
        model.initialPositionMm[2],
        RFB_FIELD_MM.widthMm,
        RFB_FIELD_MM.depthMm
      );
      expect(world[0]).toBeCloseTo(viaField[0], 6);
      expect(world[1]).toBeCloseTo(viaField[1], 6);
      expect(world[2]).toBeCloseTo(viaField[2], 6);
      // round trip
      const [u2, v2] = fieldMmToMatUV(matUVToFieldMm(u, v)[0], matUVToFieldMm(u, v)[2], RFB_FIELD_MM);
      expect(u2).toBeCloseTo(u, 6);
      expect(v2).toBeCloseTo(v, 6);
    }
  });

  it('places the calibrated props on their printed outlines', () => {
    const rfb = createRoboticsForBulgariaProject();
    const uvOf = (id: string) => {
      const model = rfb.missionModels.find((m) => m.id === id)!;
      const [u, v] = fieldMmToMatUV(model.initialPositionMm[0], model.initialPositionMm[2], RFB_FIELD_MM);
      return [+u.toFixed(3), +v.toFixed(3)];
    };

    expect(uvOf('rfb-waste-blue')).toEqual([0.153, 0.1]);
    expect(uvOf('rfb-waste-red')).toEqual([0.153, 0.19]);
    expect(uvOf('rfb-waste-green')).toEqual([0.153, 0.28]);
    expect(uvOf('rfb-actor-blue')).toEqual([0.28, 0.22]);
    expect(uvOf('rfb-actor-red')).toEqual([0.555, 0.51]);
    expect(uvOf('rfb-actor-brown')).toEqual([0.935, 0.91]);
    expect(uvOf('rfb-tree')).toEqual([0.65, 0.39]);
    expect(uvOf('rfb-maca')).toEqual([0.65, 0.39]);
    expect(uvOf('rfb-sponge')).toEqual([0.365, 0.135]);
    expect(uvOf('rfb-cup')).toEqual([0.458, 0.68]);
    expect(uvOf('rfb-aid-1')).toEqual([0.225, 0.36]);
    expect(uvOf('rfb-aid-2')).toEqual([0.555, 0.12]);
    expect(uvOf('rfb-aid-3')).toEqual([0.755, 0.745]);
    expect(uvOf('rfb-aid-4')).toEqual([0.165, 0.87]);
    expect(uvOf('rfb-aid-5')).toEqual([0.185, 0.87]);
    expect(uvOf('rfb-book-a')).toEqual([0.372, 0.89]);
    expect(uvOf('rfb-book-b')).toEqual([0.84, 0.5]);
    expect(uvOf('rfb-book-v')).toEqual([0.095, 0.84]);
    expect(uvOf('rfb-book-d')).toEqual([0.145, 0.84]);
    expect(uvOf('rfb-sharo')).toEqual([0.352, 0.46]);
    expect(uvOf('rfb-camera')).toEqual([0.89, 0.405]);

    // Rotations and the Maca stacking on the Tree's cardboard platform.
    const tree = rfb.missionModels.find((m) => m.id === 'rfb-tree')!;
    const maca = rfb.missionModels.find((m) => m.id === 'rfb-maca')!;
    expect(tree.initialRotationDeg[1]).toBe(-45);
    expect(maca.initialRotationDeg[1]).toBe(-45);
    expect(tree.initialPositionMm[1] - tree.dimensionsMm[1] / 2).toBeCloseTo(0, 5);
    expect(maca.initialPositionMm[1] - maca.dimensionsMm[1] / 2).toBeCloseTo(148, 5);

    // Scoring zones use the same mapping (centres are stored as whole mm,
    // so allow the half-millimetre rounding of the printed outline).
    const zone = (id: string) => {
      const z = rfb.scoringZones.find((s) => s.id === id)!;
      return fieldMmToMatUV(z.centerMm[0], z.centerMm[1], RFB_FIELD_MM);
    };
    const [stageU, stageV] = zone('zone-rfb-stage');
    expect(stageU).toBeCloseTo(0.89, 3);
    expect(stageV).toBeCloseTo(0.145, 2);
    const [catU, catV] = zone('zone-rfb-cat-owner');
    expect(catU).toBeCloseTo(0.68, 3);
    expect(catV).toBeCloseTo(0.1, 3);
    const [libU, libV] = zone('zone-rfb-library');
    expect(libU).toBeCloseTo(0.68, 3);
    expect(libV).toBeCloseTo(0.91, 3);
    const [parkU, parkV] = zone('zone-rfb-new-park');
    expect(parkU).toBeCloseTo(0.885, 3);
    expect(parkV).toBeCloseTo(0.72, 3);

    // START base: printed black arc, bottom-left, radius 312 mm.
    const start = rfb.scoringZones.find((s) => s.id === 'zone-rfb-start')!;
    expect(start.centerMm).toEqual([0, 0]);
    expect(start.sizeMm[0]).toBe(624);
  });
});
