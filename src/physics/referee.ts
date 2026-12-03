import * as THREE from 'three';
import { MatchLogEntry, PrimitivePropKind, ScoringZone } from '../projects/types';

export interface RefereeModelState {
  id: string;
  kind: PrimitivePropKind;
  xMm: number;
  yMm: number;
  zMm: number;
  quat: { x: number; y: number; z: number; w: number };
  dimensionsMm: [number, number, number];
  labelText?: string;
}

export interface RefereeRobotState {
  xMm: number;
  zMm: number;
  headingDeg: number;
  halfWidthMm: number;
  halfLengthMm: number;
}

export interface RefereeInput {
  templateId: string;
  simTimeSec: number;
  robot: RefereeRobotState;
  models: RefereeModelState[];
  zones: ScoringZone[];
}

export interface RefereeResult {
  score: number;
  activeRules: string[];
  /** New events since the previous evaluation (already timestamped). */
  events: MatchLogEntry[];
  /** True when any part of the robot projects outside the START base. */
  outsideStartBase: boolean;
}

/**
 * Robotics for Bulgaria 2026/2027 field geometry (mm), derived from the same
 * mat UV mapping as the props (`matUVToFieldMm`).
 */
export const RFB = {
  startBaseRadiusMm: 312,
  treeCenter: [910, 427] as [number, number],
  treeOutlineToleranceMm: 52,
  // Cat owner circle: u 0.680, v 0.100
  macaOwnerZone: { x: 952, z: 630, r: 68 },
  // Stage: u 0.890, v 0.145 (220 x 140 mm printed area)
  stage: { x0: 1136, x1: 1356, z0: 529, z1: 669 },
  // New Park: u 0.885, v 0.720, 200 x 125 mm
  newPark: { x0: 1139, x1: 1339, z0: 134, z1: 259 },
  // Target squares on the far left: u 0.045 at v 0.100 (blue), 0.190 (green), 0.280 (red)
  recyclingSquares: [
    { id: 'blue', x0: 15, x1: 111, z0: 591, z1: 669 },
    { id: 'green', x0: 15, x1: 111, z0: 528, z1: 606 },
    { id: 'red', x0: 15, x1: 111, z0: 465, z1: 543 },
  ],
  sponge: { x: 511, z: 606 },
  bookLetters: ['А', 'Б', 'В', 'Г', 'Д'],
};

const inRect = (
  x: number,
  z: number,
  r: { x0: number; x1: number; z0: number; z1: number }
) => x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1;

const isInStartBase = (x: number, z: number, r = RFB.startBaseRadiusMm) =>
  x * x + z * z <= r * r;

const upY = (q: { x: number; y: number; z: number; w: number }): number =>
  new THREE.Vector3(0, 1, 0).applyQuaternion(new THREE.Quaternion(q.x, q.y, q.z, q.w)).y;

let eventSeq = 0;

/**
 * Live match referee: scores every official mission from real body poses and
 * logs each score change as a timestamped event. Stateless scoring with
 * rising-edge event detection, so re-evaluating never double counts.
 */
export class Referee {
  private fired = new Set<string>();
  private newParkEntered = false;
  private wasteEnteredStart = false;
  private sharoEnteredStart = false;
  private sharoLastAngle: number | null = null;
  private sharoCumulativeRad = 0;
  private launchedOutsideBase = false;

  public reset(): void {
    this.fired.clear();
    this.newParkEntered = false;
    this.wasteEnteredStart = false;
    this.sharoEnteredStart = false;
    this.sharoLastAngle = null;
    this.sharoCumulativeRad = 0;
    this.launchedOutsideBase = false;
  }

  /** True once the robot has been seen outside the START base at all. */
  public get hasLeftBase(): boolean {
    return this.launchedOutsideBase;
  }

  private edge(
    key: string,
    active: boolean,
    tSec: number,
    text: string,
    points: number,
    events: MatchLogEntry[]
  ): boolean {
    if (!active) return false;
    if (this.fired.has(key)) return true;
    this.fired.add(key);
    events.push({
      id: `ev-${key}-${++eventSeq}`,
      tSec: Math.round(tSec * 10) / 10,
      text,
      points,
    });
    return true;
  }

  public evaluate(input: RefereeInput): RefereeResult {
    const events: MatchLogEntry[] = [];
    const activeRules: string[] = [];
    let score = 0;
    const t = input.simTimeSec;

    const coords = new Map<string, RefereeModelState>();
    for (const m of input.models) coords.set(m.id, m);

    const robot = input.robot;
    const robotCorners: [number, number][] = [
      [robot.xMm - robot.halfWidthMm, robot.zMm - robot.halfLengthMm],
      [robot.xMm + robot.halfWidthMm, robot.zMm - robot.halfLengthMm],
      [robot.xMm - robot.halfWidthMm, robot.zMm + robot.halfLengthMm],
      [robot.xMm + robot.halfWidthMm, robot.zMm + robot.halfLengthMm],
    ];
    const outsideStartBase = robotCorners.some(([cx, cz]) => !isInStartBase(cx, cz));
    if (outsideStartBase) this.launchedOutsideBase = true;

    // ---------- Generic user-defined scoring zone rules ----------
    for (const zone of input.zones) {
      for (const rule of zone.rules) {
        if (rule.triggerType === 'robot_in_zone') {
          const dx = robot.xMm - zone.centerMm[0];
          const dz = robot.zMm - zone.centerMm[1];
          const inside =
            zone.shape === 'circle'
              ? dx * dx + dz * dz <= (zone.sizeMm[0] * 0.5) ** 2
              : Math.abs(dx) <= zone.sizeMm[0] * 0.5 && Math.abs(dz) <= zone.sizeMm[1] * 0.5;
          if (inside) {
            score += rule.points;
            activeRules.push(rule.description);
            this.edge(
              `zone-${zone.id}-${rule.id}`,
              true,
              t,
              rule.description,
              rule.points,
              events
            );
          }
        } else if (rule.triggerType === 'object_in_zone' && rule.targetModelId) {
          const mc = coords.get(rule.targetModelId);
          if (!mc) continue;
          const dx = mc.xMm - zone.centerMm[0];
          const dz = mc.zMm - zone.centerMm[1];
          const inside =
            zone.shape === 'circle'
              ? dx * dx + dz * dz <= (zone.sizeMm[0] * 0.5) ** 2
              : Math.abs(dx) <= zone.sizeMm[0] * 0.5 && Math.abs(dz) <= zone.sizeMm[1] * 0.5;
          if (inside) {
            score += rule.points;
            activeRules.push(rule.description);
            this.edge(
              `zone-${zone.id}-${rule.id}`,
              true,
              t,
              rule.description,
              rule.points,
              events
            );
          }
        } else if (rule.triggerType === 'any_cargo_in_zone') {
          for (const mc of coords.values()) {
            const dx = mc.xMm - zone.centerMm[0];
            const dz = mc.zMm - zone.centerMm[1];
            const inside =
              zone.shape === 'circle'
                ? dx * dx + dz * dz <= (zone.sizeMm[0] * 0.5) ** 2
                : Math.abs(dx) <= zone.sizeMm[0] * 0.5 && Math.abs(dz) <= zone.sizeMm[1] * 0.5;
            if (inside && mc.id !== 'rfb-cup') {
              score += rule.points;
              activeRules.push(rule.description);
              this.edge(
                `zone-${zone.id}-${rule.id}`,
                true,
                t,
                rule.description,
                rule.points,
                events
              );
              break;
            }
          }
        }
      }
    }

    if (input.templateId === 'rfb-2026') {
      // ---------- Zone 10: no-go penalty ----------
      if (inRect(robot.xMm, robot.zMm, RFB.newPark)) {
        this.newParkEntered = true;
      }
      if (this.newParkEntered) {
        score -= 10;
        activeRules.push('New Park entered (-10 pts)');
        this.edge(
          'new-park-entered',
          true,
          t,
          'Robot entered the New Park (-10 pts)',
          -10,
          events
        );
      }

      // ---------- Zone 3: The Tree, Maca ----------
      const tree = coords.get('rfb-tree');
      const maca = coords.get('rfb-maca');
      if (tree) {
        const drift = Math.hypot(tree.xMm - RFB.treeCenter[0], tree.zMm - RFB.treeCenter[1]);
        const tipped = upY(tree.quat) < 0.82;
        if (drift > RFB.treeOutlineToleranceMm || tipped) {
          score -= 40;
          activeRules.push('Tree uprooted (-40 pts)');
          this.edge(
            'tree-uprooted',
            true,
            t,
            tipped ? 'Tree tipped over (-40 pts)' : 'Tree pushed out of its outline (-40 pts)',
            -40,
            events
          );
        }

        const gap = Math.max(
          0,
          Math.hypot(robot.xMm - tree.xMm, robot.zMm - tree.zMm) -
            58 -
            Math.max(robot.halfWidthMm, robot.halfLengthMm)
        );
        if (gap >= 40 && gap <= 60) {
          score += 10;
          activeRules.push('Rest under the Tree 40–60 mm (+10 pts)');
          this.edge(
            'rest-under-tree',
            true,
            t,
            'Robot resting under the Tree, 40–60 mm (+10 pts)',
            10,
            events
          );
        }
      }

      if (maca && tree) {
        const distToTree = Math.hypot(maca.xMm - tree.xMm, maca.zMm - tree.zMm);
        const rescued = maca.yMm < 120 || distToTree > 60;
        const ownerDist = Math.hypot(
          maca.xMm - RFB.macaOwnerZone.x,
          maca.zMm - RFB.macaOwnerZone.z
        );
        if (ownerDist <= RFB.macaOwnerZone.r) {
          score += 15;
          activeRules.push('Maca returned to its owner (+15 pts)');
          this.edge(
            'maca-owner',
            true,
            t,
            'Maca returned to its owner (+15 pts)',
            15,
            events
          );
        } else if (rescued) {
          score += 10;
          activeRules.push('Maca knocked off the Tree (+10 pts)');
          this.edge(
            'maca-off-tree',
            true,
            t,
            'Maca knocked off the Tree (+10 pts)',
            10,
            events
          );
        }
      }

      // ---------- Zone 9 & 2: Camera and Actors ----------
      const camera = coords.get('rfb-camera');
      const actorIds = ['rfb-actor-blue', 'rfb-actor-red', 'rfb-actor-brown'];
      let actorsOnStage = 0;
      for (const id of actorIds) {
        const a = coords.get(id);
        if (a && inRect(a.xMm, a.zMm, RFB.stage)) actorsOnStage++;
      }
      if (actorsOnStage > 0) {
        const pts = Math.min(30, actorsOnStage * 10);
        score += pts;
        activeRules.push(`${actorsOnStage} actor(s) on stage (+${pts} pts)`);
        this.edge(
          `actors-stage-${actorsOnStage}`,
          true,
          t,
          `${actorsOnStage} actor(s) delivered to the stage (+${pts} pts)`,
          pts,
          events
        );
      }

      if (camera) {
        const lens = new THREE.Vector3(0, 0, 1).applyQuaternion(
          new THREE.Quaternion(camera.quat.x, camera.quat.y, camera.quat.z, camera.quat.w)
        );
        const lensFieldX = lens.x;
        const lensFieldZ = -lens.z;
        const toStageX = (RFB.stage.x0 + RFB.stage.x1) * 0.5 - camera.xMm;
        const toStageZ = (RFB.stage.z0 + RFB.stage.z1) * 0.5 - camera.zMm;
        const mag =
          Math.hypot(toStageX, toStageZ) * Math.hypot(lensFieldX, lensFieldZ) || 1e-6;
        const cosAng = (lensFieldX * toStageX + lensFieldZ * toStageZ) / mag;
        if (cosAng >= Math.cos(THREE.MathUtils.degToRad(36))) {
          if (actorsOnStage > 0) {
            score += 33;
            activeRules.push('Camera aimed at stage with an actor (+33 pts)');
            this.edge(
              'camera-facing-actor',
              true,
              t,
              'Camera rotated toward the stage, actor present (+33 pts)',
              33,
              events
            );
          } else {
            score += 16;
            activeRules.push('Camera rotated toward stage (+16 pts)');
            this.edge(
              'camera-facing',
              true,
              t,
              'Camera rotated toward the stage (+16 pts)',
              16,
              events
            );
          }
        }
      }

      // ---------- Zone 5: Humanitarian aid cup ----------
      const cup = coords.get('rfb-cup');
      if (cup) {
        let aidInCup = 0;
        let contaminated = false;
        for (const [id, mc] of coords.entries()) {
          if (id === 'rfb-cup') continue;
          const horiz = Math.hypot(mc.xMm - cup.xMm, mc.zMm - cup.zMm);
          if (horiz > 58) continue;
          const insideHeight = mc.yMm > cup.yMm - 40 && mc.yMm < cup.yMm + 70;
          if (!insideHeight) continue;
          if (id.startsWith('rfb-aid-')) aidInCup++;
          else if (mc.kind !== 'rfb-maca-cube') contaminated = true;
        }
        if (aidInCup > 0) {
          const pts = Math.min(25, aidInCup * 5);
          score += pts;
          activeRules.push(`${aidInCup} Humanitarian Aid cube(s) in the cup (+${pts} pts)`);
          this.edge(
            `aid-in-cup-${aidInCup}`,
            true,
            t,
            `${aidInCup} humanitarian aid cube(s) in the cup (+${pts} pts)`,
            pts,
            events
          );
        }
        if (contaminated) {
          score -= 10;
          activeRules.push('Cup contaminated (-10 pts)');
          this.edge(
            'cup-contaminated',
            true,
            t,
            'Cup contaminated by a non-aid object (-10 pts)',
            -10,
            events
          );
        }
      }

      // ---------- Zone 1: recycling flowers ----------
      const waste = ['rfb-waste-red', 'rfb-waste-green', 'rfb-waste-blue']
        .map((id) => coords.get(id))
        .filter(Boolean) as RefereeModelState[];
      for (const w of waste) {
        if (isInStartBase(w.xMm, w.zMm)) this.wasteEnteredStart = true;
      }
      if (!this.wasteEnteredStart) {
        let sorted = 0;
        for (const w of waste) {
          const square = RFB.recyclingSquares.find((s) => w.id.endsWith(s.id));
          if (square && inRect(w.xMm, w.zMm, square)) sorted++;
        }
        if (sorted === 3) {
          score += 34;
          activeRules.push('All 3 recycling flowers sorted (+34 pts)');
          this.edge(
            'waste-all',
            true,
            t,
            'All 3 recycling flowers sorted (+34 pts)',
            34,
            events
          );
        } else if (sorted > 0) {
          const pts = sorted * 11;
          score += pts;
          activeRules.push(`${sorted}/3 recycling flowers sorted (+${pts} pts)`);
          this.edge(
            `waste-${sorted}`,
            true,
            t,
            `${sorted}/3 recycling flowers sorted (+${pts} pts)`,
            pts,
            events
          );
        }
      }

      // ---------- Zone 4: LEGO flowers planted on the sponge ----------
      const sponge = coords.get('rfb-sponge');
      if (sponge) {
        const onSponge = [...coords.values()].filter(
          (m) =>
            m.kind === 'lego-flower' &&
            Math.abs(m.xMm - sponge.xMm) <= 58 &&
            Math.abs(m.zMm - sponge.zMm) <= 44 &&
            m.yMm > sponge.yMm + 4
        ).length;
        if (onSponge > 0) {
          const pts = Math.min(15, onSponge * 5);
          score += pts;
          activeRules.push(`${onSponge} flower(s) planted on the sponge (+${pts} pts)`);
          this.edge(
            `sponge-flowers-${onSponge}`,
            true,
            t,
            `${onSponge} LEGO flower(s) planted on the sponge (+${pts} pts)`,
            pts,
            events
          );
        }
      }

      // ---------- Zone 10: New Park plants ----------
      let parkFlowers = 0;
      let parkBush = false;
      let parkTree = false;
      for (const m of coords.values()) {
        if (!inRect(m.xMm, m.zMm, RFB.newPark)) continue;
        if (m.kind === 'lego-flower') parkFlowers++;
        else if (m.kind === 'lego-bush') parkBush = true;
        else if (m.kind === 'lego-tree') parkTree = true;
      }
      if (parkFlowers > 0 || parkBush || parkTree) {
        const pts =
          Math.min(4, parkFlowers) * 3 + (parkBush ? 5 : 0) + (parkTree ? 7 : 0);
        score += pts;
        activeRules.push(`New Park planted (+${pts} pts)`);
        this.edge(
          'new-park-plants',
          true,
          t,
          `New Park planted: ${parkFlowers} flower(s)${parkBush ? ', bush' : ''}${
            parkTree ? ', tree' : ''
          } (+${pts} pts)`,
          pts,
          events
        );
      }

      // ---------- Zone 7: library books standing in alphabetical order ----------
      const standing = [...coords.values()]
        .filter(
          (m) =>
            m.kind === 'rfb-book-jenga' &&
            m.labelText &&
            upY(m.quat) > 0.82 &&
            m.yMm > 30 &&
            !isInStartBase(m.xMm, m.zMm)
        )
        .sort((a, b) => a.xMm - b.xMm);
      let orderedPrefix = 0;
      for (let i = 0; i < standing.length; i++) {
        if (standing[i].labelText === RFB.bookLetters[orderedPrefix]) orderedPrefix++;
        else break;
      }
      if (orderedPrefix > 0) {
        const pts = orderedPrefix >= 3 ? 20 : orderedPrefix === 2 ? 12 : 9;
        score += pts;
        activeRules.push(`${orderedPrefix} book(s) standing in order (+${pts} pts)`);
        this.edge(
          `books-ordered-${orderedPrefix}`,
          true,
          t,
          `${orderedPrefix} library book(s) standing in alphabetical order (+${pts} pts)`,
          pts,
          events
        );
      }

      // ---------- Zone 8: Sharo loops the Tree and returns to shelter ----------
      const sharo = coords.get('rfb-sharo');
      if (sharo && tree) {
        if (isInStartBase(sharo.xMm, sharo.zMm)) this.sharoEnteredStart = true;
        const ang = Math.atan2(sharo.zMm - tree.zMm, sharo.xMm - tree.xMm);
        if (this.sharoLastAngle !== null) {
          let dAng = ang - this.sharoLastAngle;
          if (dAng > Math.PI) dAng -= Math.PI * 2;
          if (dAng < -Math.PI) dAng += Math.PI * 2;
          this.sharoCumulativeRad += dAng;
        }
        this.sharoLastAngle = ang;
        if (
          !this.sharoEnteredStart &&
          Math.abs(this.sharoCumulativeRad) >= THREE.MathUtils.degToRad(300)
        ) {
          score += 20;
          activeRules.push('Sharo looped around the Tree (+20 pts)');
          this.edge(
            'sharo-loop',
            true,
            t,
            'Sharo completed the loop around the Tree (+20 pts)',
            20,
            events
          );
        }
      }
    }

    return {
      score,
      activeRules,
      events,
      outsideStartBase,
    };
  }
}
