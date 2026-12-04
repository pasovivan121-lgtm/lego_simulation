import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import {
  ATTACHMENT_BLUEPRINTS,
  BLUEPRINT_MAP,
  MOUNT_MAP,
  gateDegForAngle,
  jawGapMmForAngle,
  liftMmForAngle,
} from '../attachments/attachmentDefs';
import { PART_CATALOG_MAP } from '../builder/partCatalog';
import {
  AttachmentConfig,
  CompetitionProject,
  LegoPort,
  MatchLogEntry,
  MissionModel,
  MotorTelemetry,
  RobotBuild,
  ScoringZone,
  TelemetrySnapshot,
} from '../projects/types';
import {
  fieldMmToSceneMeters,
  headingDegToThreeYawRad,
  MM_TO_M,
  M_TO_MM,
  quaternionToHeadingDeg,
  robotLocalMmToSceneMeters,
  sceneMetersToFieldMm,
} from '../scene/coordinates';
import { MatSensorSampler } from '../scene/MatSensorSampler';
import { Referee, RefereeModelState } from './referee';

let rapierInitPromise: Promise<void> | null = null;

export function ensureRapierInitialized(): Promise<void> {
  if (!rapierInitPromise) {
    rapierInitPromise = RAPIER.init();
  }
  return rapierInitPromise;
}

export type MotorControlMode = 'coast' | 'brake' | 'hold' | 'velocity' | 'target';

export interface MotorChannelState {
  port: LegoPort;
  targetSpeedDegPerSec: number;
  targetAngleDeg: number;
  mode: MotorControlMode;
  encoderOffsetDeg: number;
  rawAngleDeg: number;
  actualSpeedDegPerSec: number;
  stalled: boolean;
}

export interface MissionBodyTransforms {
  positionMeters: [number, number, number];
  quaternion: [number, number, number, number];
  articulatedChildPos?: [number, number, number];
  articulatedChildQuat?: [number, number, number, number];
}

export interface AttachmentRenderState {
  liftMm: number;
  gapMm: number;
  angleDeg: number;
  gateDeg: number;
  driving: boolean;
}

export interface PhysicsRenderState {
  robotPosMeters: [number, number, number];
  robotQuat: [number, number, number, number];
  leftWheelAngleRad: number;
  rightWheelAngleRad: number;
  attachmentAngleRad: number;
  missionTransforms: Record<string, MissionBodyTransforms>;
  attachments: Record<string, AttachmentRenderState>;
}

interface AttachmentRuntime {
  cfg: AttachmentConfig;
  bodies: RAPIER.RigidBody[];
  joints: RAPIER.ImpulseJoint[];
  prismaticJoints: RAPIER.PrismaticImpulseJoint[];
  revoluteJoints: RAPIER.RevoluteImpulseJoint[];
  liftMm: number;
  gapMm: number;
  angleDeg: number;
  gateDeg: number;
  driving: boolean;
}

// Collision group bitmasks: upper 16 bits = membership, lower 16 bits = filter
const CG_ENV = (0x0001 << 16) | 0xffff;
const CG_CHASSIS = (0x0002 << 16) | (0x0001 | 0x0002);
const CG_ROBOT_MOVING = (0x0004 << 16) | 0x0001;

/**
 * Deterministic 120 Hz Rapier3D physics engine.
 *
 * Every prop, attachment and the robot itself is a real rigid body at strict
 * 1:1 scale (1 unit = 1 m, 1 mm = 0.001 units). Motors drive joints, joints
 * drive bodies, and tyre/blade friction moves the mass — nothing is teleported.
 */
export class RapierPhysicsWorld {
  public world!: RAPIER.World;
  public ready = false;
  /**
   * DIY electronics bench: lets LM298N/TB6612 PWM duty drive the wheels without
   * starting the competition match clock (scoring + timer stay frozen).
   */
  public benchDriveEnabled = false;

  private sampler: MatSensorSampler;
  private fixedDt = 1 / 120;
  private accumulator = 0;
  private simElapsedSec = 0;
  private matchRemainingSec = 120;

  private tableWidthMm = 1400;
  private tableDepthMm = 700;
  private activeRobotBuild!: RobotBuild;

  private chassisBody: RAPIER.RigidBody | null = null;
  private leftWheelBody: RAPIER.RigidBody | null = null;
  private rightWheelBody: RAPIER.RigidBody | null = null;
  private leftWheelJoint: RAPIER.RevoluteImpulseJoint | null = null;
  private rightWheelJoint: RAPIER.RevoluteImpulseJoint | null = null;

  private attachmentRuntimes: AttachmentRuntime[] = [];
  private projectAttachments: AttachmentConfig[] = [];

  private driveMotorFactor = 5000;
  private leftDrivePort: LegoPort = 'A';
  private rightDrivePort: LegoPort = 'B';
  private leftDriveSign = 1;
  private rightDriveSign = 1;

  private unwrappedHeadingDeg = 0;
  private lastWrappedHeadingDeg = 0;
  private headingOffsetDeg = 0;
  private hubLightColor = '#facc15';

  public motors: Record<LegoPort, MotorChannelState> = {
    A: this.makeDefaultMotor('A'),
    B: this.makeDefaultMotor('B'),
    C: this.makeDefaultMotor('C'),
    D: this.makeDefaultMotor('D'),
    E: this.makeDefaultMotor('E'),
    F: this.makeDefaultMotor('F'),
  };

  private missionBodies = new Map<
    string,
    {
      model: MissionModel;
      baseBody: RAPIER.RigidBody;
      movingBody?: RAPIER.RigidBody;
    }
  >();

  private scoringZones: ScoringZone[] = [];
  private projectModels: MissionModel[] = [];
  private projectTemplateId: CompetitionProject['templateId'] = 'custom';
  private rebuildCounter = 0;

  private referee = new Referee();
  private matchLog: MatchLogEntry[] = [];
  private launchPenalty = 0;
  private outsideStartBase = false;
  private wasRunning = false;
  private runStartedAtSec = 0;

  constructor(sampler: MatSensorSampler) {
    this.sampler = sampler;
  }

  private clearStaleBodyHandles(): void {
    this.chassisBody = null;
    this.leftWheelBody = null;
    this.rightWheelBody = null;
    this.leftWheelJoint = null;
    this.rightWheelJoint = null;
    this.attachmentRuntimes = [];
    this.missionBodies.clear();
  }

  private makeDefaultMotor(port: LegoPort): MotorChannelState {
    return {
      port,
      targetSpeedDegPerSec: 0,
      targetAngleDeg: 0,
      mode: 'hold',
      encoderOffsetDeg: 0,
      rawAngleDeg: 0,
      actualSpeedDegPerSec: 0,
      stalled: false,
    };
  }

  public async rebuildFromProject(project: CompetitionProject): Promise<void> {
    const myToken = ++this.rebuildCounter;
    this.ready = false;

    await ensureRapierInitialized();
    await this.sampler.updateFromTableConfig(project.table);

    if (myToken !== this.rebuildCounter) return;

    if (this.world) {
      this.world.free();
    }
    // Handles belonged to the freed world; using them makes the WASM panic.
    this.clearStaleBodyHandles();

    this.world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    this.world.timestep = this.fixedDt;
    this.world.numSolverIterations = 12;

    this.tableWidthMm = project.table.widthMm;
    this.tableDepthMm = project.table.depthMm;
    this.matchRemainingSec = project.table.matchDurationSec;
    this.simElapsedSec = 0;
    this.accumulator = 0;
    this.scoringZones = project.scoringZones;
    this.projectTemplateId = project.templateId;
    this.projectModels = project.missionModels;
    this.projectAttachments = project.attachments ?? [];
    this.referee.reset();
    this.matchLog = [];
    this.launchPenalty = 0;
    this.outsideStartBase = false;
    this.wasRunning = false;
    this.runStartedAtSec = 0;

    this.buildTableColliders(project);

    this.missionBodies.clear();
    for (const mm of project.missionModels) {
      this.spawnMissionModel(mm);
    }

    const robot = project.robots.find((r) => r.id === project.activeRobotId) || project.robots[0];
    this.activeRobotBuild = robot;
    this.spawnRobot(robot);
    this.buildImportedChassis(project);

    this.ready = true;
  }

  /**
   * Tinkercad / CAD chassis import: adds a generated collider (box or convex
   * hull of the measured bounding volume) to the robot chassis so the imported
   * shell actually collides with props in Rapier3D.
   */
  private buildImportedChassis(project: CompetitionProject): void {
    const cfg = project.electronics?.chassis;
    if (!cfg || !this.chassisBody || !this.world) return;
    const scale = Math.max(0.2, Math.min(5, cfg.scalePct / 100));
    const hx = Math.max(0.004, (cfg.dimensionsMm[0] * MM_TO_M * scale) / 2);
    const hy = Math.max(0.004, (cfg.dimensionsMm[1] * MM_TO_M * scale) / 2);
    const hz = Math.max(0.004, (cfg.dimensionsMm[2] * MM_TO_M * scale) / 2);

    let desc: RAPIER.ColliderDesc;
    if (cfg.collider === 'convex-hull') {
      const points = new Float32Array([
        -hx, 0, -hz, hx, 0, -hz, hx, 0, hz, -hx, 0, hz,
        -hx, hy * 2, -hz, hx, hy * 2, -hz, hx, hy * 2, hz, -hx, hy * 2, hz,
      ]);
      desc = RAPIER.ColliderDesc.convexHull(points) ?? RAPIER.ColliderDesc.cuboid(hx, hy, hz);
    } else {
      desc = RAPIER.ColliderDesc.cuboid(hx, hy, hz);
    }

    this.world.createCollider(
      desc
        .setTranslation(cfg.offsetMm[0] * MM_TO_M, hy + cfg.offsetMm[1] * MM_TO_M, cfg.offsetMm[2] * MM_TO_M)
        .setFriction(0.6)
        .setRestitution(0.02)
        .setMass(0.08)
        .setCollisionGroups(CG_CHASSIS),
      this.chassisBody
    );
  }

  /**
   * Instant, clean relocation of one mission prop / Tinkercad object.
   * Zeroes linear + angular velocity and wakes the body so nudging the object
   * with the arrow keys never explodes the simulation.
   */
  public repositionMissionModel(
    id: string,
    positionMm: [number, number, number],
    rotationDeg: [number, number, number]
  ): void {
    const entry = this.missionBodies.get(id);
    if (!entry || !this.ready || !this.world) return;

    const [sx, sy, sz] = fieldMmToSceneMeters(
      positionMm[0],
      positionMm[1],
      positionMm[2],
      this.tableWidthMm,
      this.tableDepthMm
    );
    const quat = new THREE.Quaternion().setFromEuler(
      new THREE.Euler(
        THREE.MathUtils.degToRad(rotationDeg[0]),
        THREE.MathUtils.degToRad(rotationDeg[1]),
        THREE.MathUtils.degToRad(rotationDeg[2]),
        'XYZ'
      )
    );
    const hy = Math.max(0.004, (entry.model.dimensionsMm[1] * entry.model.scale * MM_TO_M) / 2);

    const targets: { body: RAPIER.RigidBody; y: number }[] = entry.movingBody
      ? [
          { body: entry.baseBody, y: sy + 0.01 },
          { body: entry.movingBody, y: sy + Math.max(0.028, hy * 0.75) },
        ]
      : [{ body: entry.baseBody, y: sy }];

    for (const { body, y } of targets) {
      body.setTranslation({ x: sx, y, z: sz }, true);
      body.setRotation({ x: quat.x, y: quat.y, z: quat.z, w: quat.w }, true);
      if (body.isDynamic()) {
        body.setLinvel({ x: 0, y: 0, z: 0 }, true);
        body.setAngvel({ x: 0, y: 0, z: 0 }, true);
      }
      body.wakeUp();
    }

    entry.model = { ...entry.model, positionMm, rotationDeg };
  }

  private buildTableColliders(project: CompetitionProject): void {
    const wM = project.table.widthMm * MM_TO_M;
    const dM = project.table.depthMm * MM_TO_M;
    const wallHM = project.table.wallHeightMm * MM_TO_M;
    const wallTM = project.table.wallThicknessMm * MM_TO_M;

    const tableBody = this.world.createRigidBody(RAPIER.RigidBodyDesc.fixed());

    const floorHalfH = 0.025;
    this.world.createCollider(
      RAPIER.ColliderDesc.cuboid(wM * 0.5 + wallTM, floorHalfH, dM * 0.5 + wallTM)
        .setTranslation(0, -floorHalfH, 0)
        .setFriction(0.9)
        .setRestitution(0.0)
        .setCollisionGroups(CG_ENV),
      tableBody
    );

    const wallSpecs: [number, number, number, number, number, number][] = [
      [wM * 0.5 + wallTM, wallHM * 0.5, wallTM * 0.5, 0, wallHM * 0.5, -(dM * 0.5 + wallTM * 0.5)],
      [wM * 0.5 + wallTM, wallHM * 0.5, wallTM * 0.5, 0, wallHM * 0.5, dM * 0.5 + wallTM * 0.5],
      [wallTM * 0.5, wallHM * 0.5, dM * 0.5, -(wM * 0.5 + wallTM * 0.5), wallHM * 0.5, 0],
      [wallTM * 0.5, wallHM * 0.5, dM * 0.5, wM * 0.5 + wallTM * 0.5, wallHM * 0.5, 0],
    ];
    for (const [hx, hy, hz, tx, ty, tz] of wallSpecs) {
      this.world.createCollider(
        RAPIER.ColliderDesc.cuboid(hx, hy, hz)
          .setTranslation(tx, ty, tz)
          .setFriction(0.35)
          .setRestitution(0.05)
          .setCollisionGroups(CG_ENV),
        tableBody
      );
    }
  }

  // ==================== MISSION PROPS ====================
  private spawnMissionModel(mm: MissionModel): void {
    const [sx, sy, sz] = fieldMmToSceneMeters(
      mm.initialPositionMm[0],
      mm.initialPositionMm[1],
      mm.initialPositionMm[2],
      this.tableWidthMm,
      this.tableDepthMm
    );

    const euler = new THREE.Euler(
      THREE.MathUtils.degToRad(mm.initialRotationDeg[0]),
      THREE.MathUtils.degToRad(mm.initialRotationDeg[1]),
      THREE.MathUtils.degToRad(mm.initialRotationDeg[2]),
      'XYZ'
    );
    const quat = new THREE.Quaternion().setFromEuler(euler);

    const hx = Math.max(0.004, (mm.dimensionsMm[0] * mm.scale * MM_TO_M) / 2);
    const hy = Math.max(0.004, (mm.dimensionsMm[1] * mm.scale * MM_TO_M) / 2);
    const hz = Math.max(0.004, (mm.dimensionsMm[2] * mm.scale * MM_TO_M) / 2);
    const massKg = Math.max(0.002, mm.massGrams * 0.001);
    const friction = mm.friction;
    // Real competition props are wood / paper / plastic: they never bounce.
    const restitution = Math.min(0.08, mm.restitution);

    if (mm.physicsMode === 'articulated') {
      const baseDesc = RAPIER.RigidBodyDesc.fixed()
        .setTranslation(sx, sy + 0.01, sz)
        .setRotation({ x: quat.x, y: quat.y, z: quat.z, w: quat.w });
      const baseBody = this.world.createRigidBody(baseDesc);
      this.world.createCollider(
        RAPIER.ColliderDesc.cuboid(hx * 0.55, 0.01, hz * 0.55)
          .setFriction(0.7)
          .setCollisionGroups(CG_ENV),
        baseBody
      );

      const pivotHeight = Math.max(0.028, hy * 0.75);
      const movingBody = this.world.createRigidBody(
        RAPIER.RigidBodyDesc.dynamic()
          .setTranslation(sx, sy + pivotHeight, sz)
          .setRotation({ x: quat.x, y: quat.y, z: quat.z, w: quat.w })
          .setLinearDamping(1.2)
          .setAngularDamping(2.0)
          .setCcdEnabled(true)
          .setCanSleep(false)
      );

      this.world.createCollider(
        RAPIER.ColliderDesc.cuboid(hx * 0.9, Math.max(0.008, hy * 0.45), hz * 0.45)
          .setMass(massKg)
          .setFriction(friction)
          .setRestitution(restitution)
          .setCollisionGroups(CG_ENV),
        movingBody
      );

      const axisName = mm.articulation?.axis ?? 'z';
      const axisVec =
        axisName === 'x'
          ? { x: 1, y: 0, z: 0 }
          : axisName === 'y'
          ? { x: 0, y: 1, z: 0 }
          : { x: 0, y: 0, z: 1 };

      if (mm.articulation?.jointType === 'slider') {
        const jData = RAPIER.JointData.prismatic(
          { x: 0, y: pivotHeight - 0.01, z: 0 },
          { x: 0, y: 0, z: 0 },
          axisVec
        );
        jData.limitsEnabled = true;
        jData.limits = [
          (mm.articulation.minLimit ?? -40) * MM_TO_M,
          (mm.articulation.maxLimit ?? 40) * MM_TO_M,
        ];
        this.world.createImpulseJoint(jData, baseBody, movingBody, true);
      } else {
        const jData = RAPIER.JointData.revolute(
          { x: 0, y: pivotHeight - 0.01, z: 0 },
          { x: 0, y: -0.012, z: 0 },
          axisVec
        );
        jData.limitsEnabled = true;
        jData.limits = [
          THREE.MathUtils.degToRad(mm.articulation?.minLimit ?? -60),
          THREE.MathUtils.degToRad(mm.articulation?.maxLimit ?? 60),
        ];
        this.world.createImpulseJoint(jData, baseBody, movingBody, true);
      }

      this.missionBodies.set(mm.id, { model: mm, baseBody, movingBody });
      return;
    }

    const isDynamic = mm.physicsMode === 'dynamic';
    const bodyDesc = isDynamic
      ? RAPIER.RigidBodyDesc.dynamic()
          .setLinearDamping(0.9)
          .setAngularDamping(mm.kind === 'rfb-camera-tape' ? 0.04 : 1.2)
          // Continuous collision detection: fast forks and claws never tunnel.
          .setCcdEnabled(true)
          .setCanSleep(false)
      : RAPIER.RigidBodyDesc.fixed();

    const centerY = mm.kind === 'ramp' ? sy : Math.max(hy, sy);
    bodyDesc.setTranslation(sx, centerY, sz);
    bodyDesc.setRotation({ x: quat.x, y: quat.y, z: quat.z, w: quat.w });

    const body = this.world.createRigidBody(bodyDesc);

    // ---------- Hollow tapered SAP cup: ring wall + floor so cubes stay inside ----------
    if (mm.kind === 'rfb-sap-cup') {
      const topR = Math.max(hx, hz);
      const botR = topR * (50 / 72);
      const wallThickness = 0.0016;
      const midR = (topR + botR) * 0.5;

      this.world.createCollider(
        RAPIER.ColliderDesc.cylinder(0.002, botR * 0.985)
          .setTranslation(0, -hy + 0.002, 0)
          .setFriction(friction)
          .setRestitution(0)
          .setMass(massKg * 0.35)
          .setCollisionGroups(CG_ENV),
        body
      );

      const staves = 16;
      const chord = (2 * Math.PI * midR) / staves;
      for (let i = 0; i < staves; i++) {
        const ang = (i / staves) * Math.PI * 2;
        const rotQ = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -ang);
        this.world.createCollider(
          RAPIER.ColliderDesc.cuboid(wallThickness * 0.5, hy * 0.98, chord * 0.56)
            .setTranslation(Math.cos(ang) * midR, 0, Math.sin(ang) * midR)
            .setRotation({ x: rotQ.x, y: rotQ.y, z: rotQ.z, w: rotQ.w })
            .setFriction(friction)
            .setRestitution(0)
            .setMass((massKg * 0.65) / staves)
            .setCollisionGroups(CG_ENV),
          body
        );
      }
      this.missionBodies.set(mm.id, { model: mm, baseBody: body });
      return;
    }

    // ---------- The Tree: two 330 ml cans side by side + cardboard platform ----------
    if (mm.kind === 'rfb-tree-cans') {
      const canR = 0.029; // 58 mm diameter
      const canHalfH = 0.073; // 146 mm tall
      const apart = 0.029; // centres 58 mm apart -> 116 x 58 mm footprint
      for (const side of [-1, 1]) {
        this.world.createCollider(
          RAPIER.ColliderDesc.cylinder(canHalfH, canR)
            .setTranslation(side * apart, -0.001, 0)
            .setFriction(friction)
            .setRestitution(0)
            .setMass(massKg * 0.49)
            .setCollisionGroups(CG_ENV),
          body
        );
      }
      // Flat white cardboard platform, 2 mm thick, on top of both cans.
      this.world.createCollider(
        RAPIER.ColliderDesc.cuboid(hx, 0.001, hz)
          .setTranslation(0, hy - 0.001, 0)
          .setFriction(0.62)
          .setRestitution(0)
          .setMass(massKg * 0.02)
          .setCollisionGroups(CG_ENV),
        body
      );
      this.missionBodies.set(mm.id, { model: mm, baseBody: body });
      return;
    }

    let colDesc: RAPIER.ColliderDesc;
    if (mm.kind === 'ramp' || mm.colliderType === 'trimesh') {
      const vertices = new Float32Array([
        -hx, 0, -hz, hx, 0, -hz, hx, 0, hz, -hx, 0, hz,
        -hx * 0.35, hy * 2, -hz, hx * 0.35, hy * 2, -hz,
        hx * 0.35, hy * 2, hz, -hx * 0.35, hy * 2, hz,
      ]);
      const indices = new Uint32Array([
        0, 4, 7, 0, 7, 3, 1, 2, 6, 1, 6, 5, 4, 5, 6, 4, 6, 7,
        0, 1, 5, 0, 5, 4, 3, 7, 6, 3, 6, 2, 0, 3, 2, 0, 2, 1,
      ]);
      colDesc = RAPIER.ColliderDesc.trimesh(vertices, indices);
    } else if (
      mm.colliderType === 'cylinder' ||
      mm.kind === 'cylinder' ||
      mm.kind === 'ring' ||
      mm.kind === 'rfb-camera-tape' ||
      mm.kind === 'rfb-flower-waste'
    ) {
      colDesc = RAPIER.ColliderDesc.cylinder(hy, Math.max(hx, hz));
    } else if (mm.colliderType === 'convex-hull') {
      const pts = new Float32Array([
        -hx, -hy, -hz, hx, -hy, -hz, hx, hy, -hz, -hx, hy, -hz,
        -hx, -hy, hz, hx, -hy, hz, hx, hy, hz, -hx, hy, hz,
      ]);
      colDesc = RAPIER.ColliderDesc.convexHull(pts) ?? RAPIER.ColliderDesc.cuboid(hx, hy, hz);
    } else {
      colDesc = RAPIER.ColliderDesc.cuboid(hx, hy, hz);
    }

    colDesc
      .setFriction(friction)
      .setRestitution(restitution)
      .setCollisionGroups(CG_ENV);

    if (isDynamic) colDesc.setMass(massKg);

    this.world.createCollider(colDesc, body);
    this.missionBodies.set(mm.id, { model: mm, baseBody: body });
  }

  // ==================== ROBOT + ATTACHMENTS ====================
  public spawnRobot(robot: RobotBuild): void {
    this.removeRobotBodies();

    (['A', 'B', 'C', 'D', 'E', 'F'] as LegoPort[]).forEach((p) => {
      this.motors[p] = this.makeDefaultMotor(p);
    });

    this.leftDrivePort = 'A';
    this.rightDrivePort = 'B';
    this.leftDriveSign = 1;
    this.rightDriveSign = 1;

    for (const part of robot.parts) {
      if (part.role === 'left-drive' && part.port) this.leftDrivePort = part.port;
      else if (part.role === 'right-drive' && part.port) this.rightDrivePort = part.port;
    }

    const wheelRadiusM = robot.specs.wheelDiameterMm * 0.5 * MM_TO_M;
    const halfTrackM = robot.specs.axleTrackMm * 0.5 * MM_TO_M;

    const [spawnX, , spawnZ] = fieldMmToSceneMeters(
      robot.spawnPositionMm[0],
      0,
      robot.spawnPositionMm[1],
      this.tableWidthMm,
      this.tableDepthMm
    );

    const yawRad = headingDegToThreeYawRad(robot.spawnHeadingDeg);
    const spawnQuat = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yawRad);

    this.unwrappedHeadingDeg = robot.spawnHeadingDeg;
    this.lastWrappedHeadingDeg = robot.spawnHeadingDeg;
    this.headingOffsetDeg = 0;

    const chassis = this.world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(spawnX, 0.002, spawnZ)
        .setRotation({ x: spawnQuat.x, y: spawnQuat.y, z: spawnQuat.z, w: spawnQuat.w })
        .setLinearDamping(0.35)
        .setAngularDamping(0.8)
        .setCcdEnabled(true)
        .setCanSleep(false)
    );
    this.chassisBody = chassis;

    for (const part of robot.parts) {
      if (
        part.catalogId === 'wheel-56mm' ||
        part.catalogId === 'wheel-88mm'
      ) {
        continue;
      }
      const def = PART_CATALOG_MAP.get(part.catalogId);
      const sx = Math.max(0.006, ((def?.sizeMm[0] ?? 24) * MM_TO_M) / 2);
      const sy = Math.max(0.006, ((def?.sizeMm[1] ?? 24) * MM_TO_M) / 2);
      const sz = Math.max(0.006, ((def?.sizeMm[2] ?? 24) * MM_TO_M) / 2);

      const px = part.positionMm[0] * MM_TO_M;
      const py =
        part.catalogId === 'caster-ball'
          ? Math.max(0.012, part.positionMm[1] * MM_TO_M)
          : Math.max(sy + 0.01, part.positionMm[1] * MM_TO_M);
      const pz = part.positionMm[2] * MM_TO_M;

      if (part.catalogId === 'caster-ball') {
        this.world.createCollider(
          RAPIER.ColliderDesc.ball(0.0098)
            .setTranslation(px, py - 0.002, pz)
            .setFriction(0.0)
            .setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min)
            .setRestitution(0.0)
            .setMass(0.04)
            .setCollisionGroups(CG_CHASSIS),
          chassis
        );
      } else {
        this.world.createCollider(
          RAPIER.ColliderDesc.cuboid(sx, sy, sz)
            .setTranslation(px, py, pz)
            .setFriction(0.2)
            .setRestitution(0.02)
            .setMass(Math.max(0.005, part.massGrams * 0.001))
            .setCollisionGroups(CG_CHASSIS),
          chassis
        );
      }
    }

    // Frictionless glide pads so a 2-wheel + caster robot cannot tip over.
    for (const sign of [-1, 1]) {
      this.world.createCollider(
        RAPIER.ColliderDesc.ball(0.01)
          .setTranslation(0, 0.01, sign * 0.052)
          .setFriction(0.0)
          .setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min)
          .setMass(0.02)
          .setCollisionGroups(CG_CHASSIS),
        chassis
      );
    }

    const wheelRotFix = new THREE.Quaternion().setFromAxisAngle(
      new THREE.Vector3(0, 0, 1),
      Math.PI * 0.5
    );

    const buildAlignedWheel = (sideSign: -1 | 1) => {
      const localOffset = new THREE.Vector3(sideSign * halfTrackM, wheelRadiusM - 0.002, 0)
        .applyQuaternion(spawnQuat);

      const wBody = this.world.createRigidBody(
        RAPIER.RigidBodyDesc.dynamic()
          .setTranslation(spawnX + localOffset.x, 0.002 + localOffset.y, spawnZ + localOffset.z)
          .setRotation({ x: spawnQuat.x, y: spawnQuat.y, z: spawnQuat.z, w: spawnQuat.w })
          .setAngularDamping(0.4)
          .setCcdEnabled(true)
          .setCanSleep(false)
      );

      this.world.createCollider(
        RAPIER.ColliderDesc.cylinder(0.014, wheelRadiusM)
          .setRotation({
            x: wheelRotFix.x,
            y: wheelRotFix.y,
            z: wheelRotFix.z,
            w: wheelRotFix.w,
          })
          .setFriction(1.65)
          .setFrictionCombineRule(RAPIER.CoefficientCombineRule.Max)
          .setRestitution(0.0)
          .setMass(0.045)
          .setCollisionGroups(CG_ROBOT_MOVING),
        wBody
      );

      const jData = RAPIER.JointData.revolute(
        { x: sideSign * halfTrackM, y: wheelRadiusM - 0.002, z: 0 },
        { x: 0, y: 0, z: 0 },
        { x: 1, y: 0, z: 0 }
      );
      const joint = this.world.createImpulseJoint(jData, chassis, wBody, false) as
        RAPIER.RevoluteImpulseJoint;
      joint.configureMotorVelocity(0, 6.0);
      return { wBody, joint };
    };

    const leftW = buildAlignedWheel(-1);
    const rightW = buildAlignedWheel(1);
    this.leftWheelBody = leftW.wBody;
    this.leftWheelJoint = leftW.joint;
    this.rightWheelBody = rightW.wBody;
    this.rightWheelJoint = rightW.joint;

    this.buildAttachments(chassis, spawnQuat);
    this.evaluateReferee();
  }

  private removeRobotBodies(): void {
    if (!this.world) return;
    for (const rt of this.attachmentRuntimes) {
      for (const b of rt.bodies) {
        try {
          this.world.removeRigidBody(b);
        } catch {
          /* body already gone */
        }
      }
    }
    this.attachmentRuntimes = [];
    const removable = [this.leftWheelBody, this.rightWheelBody, this.chassisBody];
    for (const b of removable) {
      if (!b) continue;
      try {
        this.world.removeRigidBody(b);
      } catch {
        /* body already gone */
      }
    }
    this.leftWheelBody = null;
    this.rightWheelBody = null;
    this.chassisBody = null;
    this.leftWheelJoint = null;
    this.rightWheelJoint = null;
  }

  /** Robot-local transform of an attachment's mount socket. */
  private mountTransform(cfg: AttachmentConfig): { pos: THREE.Vector3; quat: THREE.Quaternion } {
    const mount = MOUNT_MAP.get(cfg.mount) ?? MOUNT_MAP.get('front')!;
    const pos = new THREE.Vector3(
      (mount.posMm[0] + cfg.offsetMm[0]) * MM_TO_M,
      (mount.posMm[1] + cfg.offsetMm[1]) * MM_TO_M,
      (mount.posMm[2] + cfg.offsetMm[2]) * MM_TO_M
    );
    const baseYaw =
      cfg.mount === 'rear'
        ? Math.PI
        : cfg.mount === 'left'
        ? Math.PI * 0.5
        : cfg.mount === 'right'
        ? -Math.PI * 0.5
        : 0;
    const euler = new THREE.Euler(
      THREE.MathUtils.degToRad(cfg.rotationDeg[0]),
      THREE.MathUtils.degToRad(cfg.rotationDeg[1]) + baseYaw,
      THREE.MathUtils.degToRad(cfg.rotationDeg[2]),
      'YXZ'
    );
    return { pos, quat: new THREE.Quaternion().setFromEuler(euler) };
  }

  private buildAttachments(chassis: RAPIER.RigidBody, spawnQuat: THREE.Quaternion): void {
    this.attachmentRuntimes = [];
    const enabled = this.projectAttachments.filter((a) => a.enabled);

    for (const cfg of enabled) {
      const bp = BLUEPRINT_MAP.get(cfg.kind) ?? ATTACHMENT_BLUEPRINTS[0];
      const scale = cfg.scalePct / 100;
      const { pos: mountPos, quat: mountQuat } = this.mountTransform(cfg);
      const widthM = cfg.widthMm * MM_TO_M * scale;
      const lengthM = cfg.lengthMm * MM_TO_M * scale;

      if (bp.motion === 'passive' && cfg.kind === 'plow') {
        // Curved pusher blade: three angled slabs welded to the chassis.
        const halfW = widthM * 0.5;
        const bladeH = Math.max(0.012, Math.min(0.045, lengthM * 0.22));
        const segments: { x: number; z: number; yaw: number; w: number }[] = [
          { x: 0, z: -lengthM * 0.34, yaw: 0, w: halfW * 0.72 },
          { x: -halfW * 0.72, z: -lengthM * 0.2, yaw: 0.5, w: halfW * 0.42 },
          { x: halfW * 0.72, z: -lengthM * 0.2, yaw: -0.5, w: halfW * 0.42 },
        ];
        for (const seg of segments) {
          const localOffset = new THREE.Vector3(seg.x, 0, seg.z).applyQuaternion(mountQuat);
          const worldPos = mountPos.clone().add(localOffset);
          const q = mountQuat.clone().multiply(
            new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), seg.yaw)
          );
          this.world.createCollider(
            RAPIER.ColliderDesc.cuboid(seg.w, bladeH, 0.005)
              .setTranslation(worldPos.x, worldPos.y, worldPos.z)
              .setRotation({ x: q.x, y: q.y, z: q.z, w: q.w })
              .setFriction(0.55)
              .setRestitution(0.02)
              .setMass(0.05)
              .setCollisionGroups(CG_CHASSIS),
            chassis
          );
        }
        this.attachmentRuntimes.push({
          cfg,
          bodies: [],
          joints: [],
          prismaticJoints: [],
          revoluteJoints: [],
          liftMm: 0,
          gapMm: 0,
          angleDeg: 0,
          gateDeg: 0,
          driving: false,
        });
        continue;
      }

      const worldMountPos = mountPos.clone().applyQuaternion(spawnQuat);
      const worldMountQuat = spawnQuat.clone().multiply(mountQuat);
      const chassisPos = chassis.translation();
      const bodyOrigin = new THREE.Vector3(
        chassisPos.x + worldMountPos.x,
        chassisPos.y + worldMountPos.y,
        chassisPos.z + worldMountPos.z
      );
      const rot = { x: worldMountQuat.x, y: worldMountQuat.y, z: worldMountQuat.z, w: worldMountQuat.w };

      const newBody = (massKg: number, damping = 1.0) =>
        this.world.createRigidBody(
          RAPIER.RigidBodyDesc.dynamic()
            .setTranslation(bodyOrigin.x, bodyOrigin.y, bodyOrigin.z)
            .setRotation(rot)
            .setLinearDamping(damping)
            .setAngularDamping(2.2)
            .setCcdEnabled(true)
            .setCanSleep(false)
        );

      const bodies: RAPIER.RigidBody[] = [];
      const joints: RAPIER.ImpulseJoint[] = [];
      const prismaticJoints: RAPIER.PrismaticImpulseJoint[] = [];
      const revoluteJoints: RAPIER.RevoluteImpulseJoint[] = [];

      const worldAxis = (localAxis: THREE.Vector3) => {
        const v = localAxis.clone().applyQuaternion(worldMountQuat);
        return { x: v.x, y: v.y, z: v.z };
      };
      const anchorLocal = { x: mountPos.x, y: mountPos.y, z: mountPos.z };

      if (cfg.kind === 'fork') {
        const body = newBody(0.05);
        bodies.push(body);
        const prongHalfW = 0.004;
        const prongHalfH = 0.0035;
        const prongHalfL = lengthM * 0.45;
        for (const side of [-1, 1]) {
          this.world.createCollider(
            RAPIER.ColliderDesc.cuboid(prongHalfW, prongHalfH, prongHalfL)
              .setTranslation(side * (widthM * 0.5 - prongHalfW), -0.006, -prongHalfL - 0.002)
              .setFriction(0.75)
              .setRestitution(0.02)
              .setMass(0.018)
              .setCollisionGroups(CG_ROBOT_MOVING),
            body
          );
        }
        // Backrest that stops cargo sliding through the fork
        this.world.createCollider(
          RAPIER.ColliderDesc.cuboid(widthM * 0.5, 0.02, 0.003)
            .setTranslation(0, 0.01, -0.002)
            .setFriction(0.5)
            .setMass(0.014)
            .setCollisionGroups(CG_ROBOT_MOVING),
          body
        );
        const jData = RAPIER.JointData.prismatic(anchorLocal, { x: 0, y: 0, z: 0 }, worldAxis(new THREE.Vector3(0, 1, 0)));
        jData.limitsEnabled = true;
        jData.limits = [0, 0.095];
        const joint = this.world.createImpulseJoint(jData, chassis, body, true) as
          RAPIER.PrismaticImpulseJoint;
        joints.push(joint);
        prismaticJoints.push(joint);
        this.attachmentRuntimes.push({
          cfg, bodies, joints, prismaticJoints, revoluteJoints,
          liftMm: 0, gapMm: 0, angleDeg: 0, gateDeg: 0, driving: false,
        });
        continue;
      }

      if (cfg.kind === 'gripper') {
        const isGripper = true;
        const jaws: RAPIER.RigidBody[] = [];
        for (const side of [-1, 1]) {
          const body = newBody(0.03);
          jaws.push(body);
          const halfLen = lengthM * 0.42;
          this.world.createCollider(
            RAPIER.ColliderDesc.cuboid(0.0035, 0.014, halfLen)
              .setTranslation(0, 0, -halfLen * 0.9)
              .setFriction(0.9)
              .setRestitution(0.0)
              .setMass(0.018)
              .setCollisionGroups(CG_ROBOT_MOVING),
            body
          );
          // Rubber grip pad on the inner face
          this.world.createCollider(
            RAPIER.ColliderDesc.cuboid(0.0016, 0.012, halfLen * 0.85)
              .setTranslation(-side * 0.0045, 0, -halfLen * 0.9)
              .setFriction(1.15)
              .setRestitution(0)
              .setMass(0.004)
              .setCollisionGroups(CG_ROBOT_MOVING),
            body
          );
          const jData = RAPIER.JointData.prismatic(
            anchorLocal,
            { x: 0, y: 0, z: 0 },
            worldAxis(new THREE.Vector3(1, 0, 0))
          );
          const openHalf = (isGripper ? cfg.widthMm : 30) * 0.5 * MM_TO_M;
          jData.limitsEnabled = true;
          jData.limits = [side < 0 ? -openHalf : 0, side < 0 ? 0 : openHalf];
          const joint = this.world.createImpulseJoint(jData, chassis, body, true) as
            RAPIER.PrismaticImpulseJoint;
          joints.push(joint);
          prismaticJoints.push(joint);
        }
        bodies.push(...jaws);
        this.attachmentRuntimes.push({
          cfg, bodies, joints, prismaticJoints, revoluteJoints,
          liftMm: 0,
          gapMm: isGripper ? cfg.widthMm : 30,
          angleDeg: 0,
          gateDeg: 0,
          driving: false,
        });
        continue;
      }

      if (cfg.kind === 'custom') {
        const body = newBody(0.06);
        bodies.push(body);
        this.world.createCollider(
          RAPIER.ColliderDesc.cuboid(widthM * 0.5, 0.03, lengthM * 0.5)
            .setTranslation(0, 0, -lengthM * 0.5)
            .setFriction(0.6)
            .setRestitution(0.02)
            .setMass(0.06)
            .setCollisionGroups(CG_ROBOT_MOVING),
          body
        );
        const jData = RAPIER.JointData.revolute(
          anchorLocal,
          { x: 0, y: 0, z: 0 },
          worldAxis(new THREE.Vector3(0, 1, 0))
        );
        jData.limitsEnabled = true;
        jData.limits = [
          THREE.MathUtils.degToRad(cfg.minAngleDeg),
          THREE.MathUtils.degToRad(cfg.maxAngleDeg),
        ];
        const joint = this.world.createImpulseJoint(jData, chassis, body, true) as
          RAPIER.RevoluteImpulseJoint;
        joints.push(joint);
        revoluteJoints.push(joint);
        this.attachmentRuntimes.push({
          cfg, bodies, joints, prismaticJoints, revoluteJoints,
          liftMm: 0, gapMm: 0, angleDeg: 0, gateDeg: 0, driving: false,
        });
        continue;
      }

      if (cfg.kind === 'sweeper') {
        const body = newBody(0.06);
        bodies.push(body);
        const armLen = lengthM;
        this.world.createCollider(
          RAPIER.ColliderDesc.cuboid(0.004, 0.008, armLen * 0.5)
            .setTranslation(0, 0, -armLen * 0.5)
            .setFriction(0.8)
            .setRestitution(0.02)
            .setMass(0.05)
            .setCollisionGroups(CG_ROBOT_MOVING),
          body
        );
        this.world.createCollider(
          RAPIER.ColliderDesc.cuboid(0.006, 0.026, 0.006)
            .setTranslation(0, -0.004, -armLen)
            .setFriction(0.9)
            .setMass(0.01)
            .setCollisionGroups(CG_ROBOT_MOVING),
          body
        );
        const jData = RAPIER.JointData.revolute(
          anchorLocal,
          { x: 0, y: 0, z: 0 },
          worldAxis(new THREE.Vector3(0, 1, 0))
        );
        jData.limitsEnabled = true;
        jData.limits = [
          THREE.MathUtils.degToRad(cfg.minAngleDeg),
          THREE.MathUtils.degToRad(cfg.maxAngleDeg),
        ];
        const joint = this.world.createImpulseJoint(jData, chassis, body, true) as
          RAPIER.RevoluteImpulseJoint;
        joints.push(joint);
        revoluteJoints.push(joint);
        this.attachmentRuntimes.push({
          cfg, bodies, joints, prismaticJoints, revoluteJoints,
          liftMm: 0, gapMm: 0, angleDeg: 0, gateDeg: 0, driving: false,
        });
        continue;
      }

      if (cfg.kind === 'hopper') {
        // Container welded to the robot: floor + 4 walls, open top.
        const halfW = widthM * 0.5;
        const halfL = lengthM * 0.5;
        const wallH = 0.045;
        const floorLocal = new THREE.Vector3(0, -0.012, -halfL * 0.6).applyQuaternion(mountQuat);
        const floorPos = mountPos.clone().add(floorLocal);
        this.world.createCollider(
          RAPIER.ColliderDesc.cuboid(halfW, 0.004, halfL)
            .setTranslation(floorPos.x, floorPos.y, floorPos.z)
            .setRotation({ x: mountQuat.x, y: mountQuat.y, z: mountQuat.z, w: mountQuat.w })
            .setFriction(0.6)
            .setMass(0.03)
            .setCollisionGroups(CG_CHASSIS),
          chassis
        );
        const walls: [number, number, number, number, number, number][] = [
          [halfW, wallH * 0.5, 0.004, 0, wallH * 0.5 - 0.012, -halfL * 1.1],
          [0.004, wallH * 0.5, halfL, -halfW, wallH * 0.5 - 0.012, -halfL * 0.6],
          [0.004, wallH * 0.5, halfL, halfW, wallH * 0.5 - 0.012, -halfL * 0.6],
        ];
        for (const [w, h, d, x, y, z] of walls) {
          const localOffset = new THREE.Vector3(x, y, z).applyQuaternion(mountQuat);
          const worldPos = mountPos.clone().add(localOffset);
          const q = mountQuat.clone();
          this.world.createCollider(
            RAPIER.ColliderDesc.cuboid(w, h, d)
              .setTranslation(worldPos.x, worldPos.y, worldPos.z)
              .setRotation({ x: q.x, y: q.y, z: q.z, w: q.w })
              .setFriction(0.4)
              .setMass(0.01)
              .setCollisionGroups(CG_CHASSIS),
            chassis
          );
        }

        // Motorized release gate hinged at the front lip. The body is spawned ON
        // its hinge so the joint does not yank it into place on the first step.
        const gateLocal = mountPos
          .clone()
          .add(new THREE.Vector3(0, wallH * 0.3, -lengthM * 1.1).applyQuaternion(mountQuat));
        const gateWorld = gateLocal.clone().applyQuaternion(spawnQuat).add(
          new THREE.Vector3(chassisPos.x, chassisPos.y, chassisPos.z)
        );
        const gateBody = this.world.createRigidBody(
          RAPIER.RigidBodyDesc.dynamic()
            .setTranslation(gateWorld.x, gateWorld.y, gateWorld.z)
            .setRotation(rot)
            .setLinearDamping(1.0)
            .setAngularDamping(2.2)
            .setCcdEnabled(true)
            .setCanSleep(false)
        );
        bodies.push(gateBody);
        this.world.createCollider(
          RAPIER.ColliderDesc.cuboid(halfW * 0.96, wallH * 0.45, 0.0035)
            .setTranslation(0, -wallH * 0.2, 0)
            .setFriction(0.3)
            .setMass(0.018)
            .setCollisionGroups(CG_ROBOT_MOVING),
          gateBody
        );
        const jData = RAPIER.JointData.revolute(
          { x: gateLocal.x, y: gateLocal.y, z: gateLocal.z },
          { x: 0, y: 0, z: 0 },
          worldAxis(new THREE.Vector3(1, 0, 0))
        );
        jData.limitsEnabled = true;
        jData.limits = [0, THREE.MathUtils.degToRad(110)];
        const joint = this.world.createImpulseJoint(jData, chassis, gateBody, true) as
          RAPIER.RevoluteImpulseJoint;
        joints.push(joint);
        revoluteJoints.push(joint);
        this.attachmentRuntimes.push({
          cfg, bodies, joints, prismaticJoints, revoluteJoints,
          liftMm: 0, gapMm: 0, angleDeg: 0, gateDeg: 0, driving: false,
        });
      }
    }
  }

  // ==================== MOTOR / SENSOR API ====================
  public setHubLightColor(hex: string): void {
    this.hubLightColor = hex;
  }

  public resetImuHeading(newAngleDeg = 0): void {
    this.headingOffsetDeg = newAngleDeg - this.unwrappedHeadingDeg;
  }

  public getImuHeadingDeg(): number {
    return this.unwrappedHeadingDeg + this.headingOffsetDeg;
  }

  public commandMotorVelocity(port: LegoPort, speedDegPerSec: number): void {
    const ch = this.motors[port];
    ch.mode = 'velocity';
    ch.targetSpeedDegPerSec = speedDegPerSec;
  }

  public commandMotorTarget(port: LegoPort, speedDegPerSec: number, targetAngleDeg: number): void {
    const ch = this.motors[port];
    ch.mode = 'target';
    ch.targetSpeedDegPerSec = Math.max(15, Math.abs(speedDegPerSec));
    ch.targetAngleDeg = targetAngleDeg + ch.encoderOffsetDeg;
  }

  public commandMotorStop(port: LegoPort, stopMode: 'coast' | 'brake' | 'hold'): void {
    const ch = this.motors[port];
    ch.mode = stopMode;
    ch.targetSpeedDegPerSec = 0;
    if (stopMode === 'hold') ch.targetAngleDeg = ch.rawAngleDeg;
  }

  public resetMotorEncoder(port: LegoPort, angleDeg = 0): void {
    const ch = this.motors[port];
    ch.encoderOffsetDeg = ch.rawAngleDeg - angleDeg;
  }

  /** Manual test hook used by the Attachments panel sliders & Q/E/R/F keys. */
  public manualDrive(port: LegoPort, speedDegPerSec: number): void {
    if (Math.abs(speedDegPerSec) < 1) {
      this.commandMotorStop(port, 'hold');
    } else {
      this.commandMotorVelocity(port, speedDegPerSec);
    }
  }

  public getMatchLog(): MatchLogEntry[] {
    return this.matchLog;
  }

  public getLaunchPenalty(): number {
    return this.launchPenalty;
  }

  public isOutsideStartBase(): boolean {
    return this.outsideStartBase;
  }

  /**
   * Advances the simulation by a real frame delta, running fixed 120 Hz substeps.
   */
  /** True when a manual attachment command is waiting (bench test mode). */
  private hasAttachmentDemand(): boolean {
    return this.attachmentRuntimes.some((rt) => {
      const port = rt.cfg.port;
      if (!port) return false;
      const ch = this.motors[port];
      if (ch.mode === 'coast' || ch.mode === 'brake') return false;
      if (ch.mode === 'velocity') return Math.abs(ch.targetSpeedDegPerSec) > 1;
      return Math.abs(ch.targetAngleDeg - ch.rawAngleDeg) > 0.8;
    });
  }

  public stepFrame(realDeltaSec: number, simSpeed: number, isRunning: boolean): void {
    if (!this.ready || !this.chassisBody) return;

    // Bench mode: before Run, the attachment sliders / Q-E-R-F keys still move
    // the real mechanism, but the match clock and the drive motors stay idle.
    const benchMode = !isRunning && this.hasAttachmentDemand();

    if (!isRunning) {
      this.leftWheelJoint?.configureMotorVelocity(0, 8.0);
      this.rightWheelJoint?.configureMotorVelocity(0, 8.0);
      this.wasRunning = false;
      if (!benchMode && !this.benchDriveEnabled) {
        for (const rt of this.attachmentRuntimes) rt.driving = false;
        return;
      }
    } else if (!this.wasRunning) {
      this.onRunStarted();
      this.wasRunning = true;
    }

    const clampedDelta = Math.min(0.05, realDeltaSec) * simSpeed;
    this.accumulator += clampedDelta;

    let substeps = 0;
    while (this.accumulator >= this.fixedDt && substeps < 10) {
      this.stepSinglePhysicsTick(this.fixedDt);
      this.accumulator -= this.fixedDt;
      if (isRunning) {
        this.simElapsedSec += this.fixedDt;
        this.matchRemainingSec = Math.max(0, this.matchRemainingSec - this.fixedDt);
      }
      substeps++;
    }
  }

  private onRunStarted(): void {
    this.runStartedAtSec = this.simElapsedSec;
    this.evaluateReferee();
    if (this.outsideStartBase) {
      this.launchPenalty = -10;
      this.pushLog('Robot projects outside the START base (-10 pts)', -10);
    } else {
      this.launchPenalty = 0;
    }
  }

  private pushLog(text: string, points: number): void {
    this.matchLog = [
      ...this.matchLog.slice(-199),
      {
        id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        tSec: Math.round(this.simElapsedSec * 10) / 10,
        text,
        points,
      },
    ];
  }

  private stepSinglePhysicsTick(dt: number): void {
    if (!this.chassisBody) return;

    // 1. Resolve each motor channel into a commanded angular velocity.
    const demands: Record<string, number> = {};
    for (const port of ['A', 'B', 'C', 'D', 'E', 'F'] as LegoPort[]) {
      const ch = this.motors[port];
      let desiredDegPerSec = 0;
      if (ch.mode === 'velocity') {
        desiredDegPerSec = ch.targetSpeedDegPerSec;
      } else if (ch.mode === 'target') {
        const err = ch.targetAngleDeg - ch.rawAngleDeg;
        if (Math.abs(err) <= 0.8) {
          ch.rawAngleDeg = ch.targetAngleDeg;
          desiredDegPerSec = 0;
        } else {
          const pSpeed = err * 12;
          desiredDegPerSec = Math.max(
            -ch.targetSpeedDegPerSec,
            Math.min(ch.targetSpeedDegPerSec, pSpeed)
          );
        }
      } else if (ch.mode === 'hold') {
        const err = ch.targetAngleDeg - ch.rawAngleDeg;
        desiredDegPerSec = Math.max(-360, Math.min(360, err * 10));
      }
      demands[port] = desiredDegPerSec;
    }

    // 2. Drive wheels.
    if (this.leftWheelJoint) {
      const ch = this.motors[this.leftDrivePort];
      const radPerSec = -THREE.MathUtils.degToRad(demands[this.leftDrivePort] * this.leftDriveSign);
      this.leftWheelJoint.configureMotorVelocity(
        radPerSec,
        ch.mode === 'coast' ? 0.1 : this.driveMotorFactor
      );
      ch.rawAngleDeg += demands[this.leftDrivePort] * dt;
      ch.actualSpeedDegPerSec = demands[this.leftDrivePort];
    }
    if (this.rightWheelJoint) {
      const ch = this.motors[this.rightDrivePort];
      const radPerSec = -THREE.MathUtils.degToRad(
        demands[this.rightDrivePort] * this.rightDriveSign
      );
      this.rightWheelJoint.configureMotorVelocity(
        radPerSec,
        ch.mode === 'coast' ? 0.1 : this.driveMotorFactor
      );
      ch.rawAngleDeg += demands[this.rightDrivePort] * dt;
      ch.actualSpeedDegPerSec = demands[this.rightDrivePort];
    }

    // 3. Drive every mounted attachment motor.
    for (const rt of this.attachmentRuntimes) {
      const port = rt.cfg.port;
      if (!port) continue;
      const ch = this.motors[port];
      const demand = demands[port] ?? 0;
      rt.driving = ch.mode !== 'coast' && Math.abs(demand) > 1;

      const nextAngle = Math.max(
        rt.cfg.minAngleDeg,
        Math.min(rt.cfg.maxAngleDeg, rt.angleDeg + demand * dt)
      );
      const moved = Math.abs(nextAngle - rt.angleDeg) > 1e-6;
      rt.angleDeg = nextAngle;
      ch.rawAngleDeg = nextAngle;
      ch.actualSpeedDegPerSec = moved ? demand : 0;

      // Coasting means the mechanism is free: no motor stiffness at all.
      const coasting = ch.mode === 'coast';

      if (rt.cfg.kind === 'fork') {
        rt.liftMm = liftMmForAngle(rt.cfg, rt.angleDeg);
        for (const j of rt.prismaticJoints) {
          j.configureMotorPosition(rt.liftMm * MM_TO_M, coasting ? 0 : 1800, 90);
        }
      } else if (rt.cfg.kind === 'gripper') {
        rt.gapMm = jawGapMmForAngle(rt.cfg, rt.angleDeg);
        const half = (rt.gapMm * 0.5) * MM_TO_M;
        rt.prismaticJoints.forEach((j, idx) => {
          j.configureMotorPosition(idx === 0 ? -half : half, coasting ? 0 : 1200, 60);
        });
      } else if (rt.cfg.kind === 'sweeper') {
        for (const j of rt.revoluteJoints) {
          j.configureMotorPosition(
            THREE.MathUtils.degToRad(rt.angleDeg),
            coasting ? 0 : 30,
            4
          );
        }
      } else if (rt.cfg.kind === 'hopper') {
        rt.gateDeg = gateDegForAngle(rt.cfg, rt.angleDeg);
        for (const j of rt.revoluteJoints) {
          j.configureMotorPosition(
            THREE.MathUtils.degToRad(rt.gateDeg),
            coasting ? 0 : 12,
            2
          );
        }
      } else if (rt.cfg.kind === 'custom') {
        for (const j of rt.revoluteJoints) {
          j.configureMotorPosition(
            THREE.MathUtils.degToRad(rt.angleDeg),
            coasting ? 0 : 25,
            3
          );
        }
      }
    }

    // 4. Step the world: motors drive joints, friction drives the chassis.
    this.world.step();

    const postRot = this.chassisBody.rotation();
    const wrapped = quaternionToHeadingDeg(postRot);
    let deltaHeading = wrapped - this.lastWrappedHeadingDeg;
    if (deltaHeading > 180) deltaHeading -= 360;
    if (deltaHeading < -180) deltaHeading += 360;
    this.unwrappedHeadingDeg += deltaHeading;
    this.lastWrappedHeadingDeg = wrapped;

    const postLin = this.chassisBody.linvel();
    const wheelCircMm = Math.PI * this.activeRobotBuild.specs.wheelDiameterMm;
    const leftDegPerSec = Math.abs(this.motors[this.leftDrivePort].actualSpeedDegPerSec);
    const rightDegPerSec = Math.abs(this.motors[this.rightDrivePort].actualSpeedDegPerSec);
    const commandedSpeedMmPerSec = (((leftDegPerSec + rightDegPerSec) * 0.5) / 360) * wheelCircMm;
    const actualSpeedMmPerSec = Math.hypot(postLin.x, postLin.z) * M_TO_MM;
    const isChassisBlocked =
      commandedSpeedMmPerSec > 60 && actualSpeedMmPerSec < commandedSpeedMmPerSec * 0.18;
    this.motors[this.leftDrivePort].stalled = isChassisBlocked;
    this.motors[this.rightDrivePort].stalled = isChassisBlocked;
  }

  // ==================== TELEMETRY / REFEREE ====================
  private refereeModels(): RefereeModelState[] {
    const out: RefereeModelState[] = [];
    for (const [id, entry] of this.missionBodies.entries()) {
      const b = entry.movingBody ?? entry.baseBody;
      const p = b.translation();
      const q = b.rotation();
      const [mx, my, mz] = sceneMetersToFieldMm(
        p.x,
        p.y,
        p.z,
        this.tableWidthMm,
        this.tableDepthMm
      );
      out.push({
        id,
        kind: entry.model.kind,
        xMm: mx,
        yMm: my,
        zMm: mz,
        quat: { x: q.x, y: q.y, z: q.z, w: q.w },
        dimensionsMm: entry.model.dimensionsMm,
        labelText: entry.model.labelText,
      });
    }
    return out;
  }

  private evaluateReferee(): { score: number; activeRules: string[] } {
    if (!this.chassisBody) return { score: 0, activeRules: [] };
    const pos = this.chassisBody.translation();
    const [fieldXMm, , fieldZMm] = sceneMetersToFieldMm(
      pos.x,
      pos.y,
      pos.z,
      this.tableWidthMm,
      this.tableDepthMm
    );
    const specs = this.activeRobotBuild.specs;
    const result = this.referee.evaluate({
      templateId: this.projectTemplateId,
      simTimeSec: this.simElapsedSec - this.runStartedAtSec,
      robot: {
        xMm: fieldXMm,
        zMm: fieldZMm,
        headingDeg: this.getImuHeadingDeg(),
        halfWidthMm: Math.max(76, specs.chassisWidthMm * 0.5),
        halfLengthMm: Math.max(88, specs.chassisLengthMm * 0.5),
      },
      models: this.refereeModels(),
      zones: this.scoringZones,
    });

    this.outsideStartBase = result.outsideStartBase;
    if (result.events.length > 0) {
      this.matchLog = [...this.matchLog, ...result.events].slice(-200);
    }

    return {
      score: result.score + this.launchPenalty,
      activeRules: result.activeRules,
    };
  }

  public sampleTelemetry(): TelemetrySnapshot {
    if (!this.ready || !this.chassisBody) {
      return {
        timestampSec: 0,
        robotXMm: 150,
        robotZMm: 150,
        headingDeg: 0,
        angularVelocityDegPerSec: 0,
        linearSpeedMmPerSec: 0,
        hubLightColor: this.hubLightColor,
        motors: {},
        colorSensors: {},
        score: 0,
        activeRuleDescriptions: [],
        matchTimeRemainingSec: this.matchRemainingSec,
        attachments: {},
      };
    }

    const pos = this.chassisBody.translation();
    const rot = this.chassisBody.rotation();
    const lin = this.chassisBody.linvel();
    const ang = this.chassisBody.angvel();

    const [fieldXMm, , fieldZMm] = sceneMetersToFieldMm(
      pos.x,
      pos.y,
      pos.z,
      this.tableWidthMm,
      this.tableDepthMm
    );

    // The only external sensors on a legal competition robot are colour sensors;
    // heading comes from the hub's built-in IMU.
    const colorSensors: TelemetrySnapshot['colorSensors'] = {};

    for (const part of this.activeRobotBuild.parts) {
      if (part.catalogId !== 'color-sensor') continue;
      const port = part.port ?? 'E';
      const [wx, , wz] = robotLocalMmToSceneMeters(part.positionMm, pos, rot);
      const [sxMm, , szMm] = sceneMetersToFieldMm(
        wx,
        0,
        wz,
        this.tableWidthMm,
        this.tableDepthMm
      );
      colorSensors[port] = this.sampler.sampleSensor(port, sxMm, szMm, 4);
    }

    const motorSnap: Record<string, MotorTelemetry> = {};
    for (const port of ['A', 'B', 'C', 'D', 'E', 'F'] as LegoPort[]) {
      const ch = this.motors[port];
      const assignedPart = this.activeRobotBuild.parts.find((p) => p.port === port);
      const attachment = this.projectAttachments.find((a) => a.enabled && a.port === port);
      motorSnap[port] = {
        port,
        role: assignedPart?.role ?? (attachment ? 'attachment-motor' : 'none'),
        angleDeg: Math.round((ch.rawAngleDeg - ch.encoderOffsetDeg) * 10) / 10,
        speedDegPerSec: Math.round(ch.actualSpeedDegPerSec),
        stalled: ch.stalled,
      };
    }

    const { score, activeRules } = this.evaluateReferee();

    const attachments: NonNullable<TelemetrySnapshot['attachments']> = {};
    for (const rt of this.attachmentRuntimes) {
      attachments[rt.cfg.id] = {
        liftMm: Math.round(rt.liftMm * 10) / 10,
        gapMm: Math.round(rt.gapMm * 10) / 10,
        angleDeg: Math.round(rt.angleDeg * 10) / 10,
        gateDeg: Math.round(rt.gateDeg * 10) / 10,
        driving: rt.driving,
      };
    }

    return {
      timestampSec: Math.round(this.simElapsedSec * 100) / 100,
      robotXMm: Math.round(fieldXMm),
      robotZMm: Math.round(fieldZMm),
      headingDeg: Math.round(this.getImuHeadingDeg() * 10) / 10,
      angularVelocityDegPerSec: Math.round(-THREE.MathUtils.radToDeg(ang.y) * 10) / 10,
      linearSpeedMmPerSec: Math.round(Math.hypot(lin.x, lin.z) * M_TO_MM),
      hubLightColor: this.hubLightColor,
      motors: motorSnap,
      colorSensors,
      score,
      activeRuleDescriptions: activeRules,
      matchTimeRemainingSec: Math.max(0, Math.round(this.matchRemainingSec * 10) / 10),
      attachments,
    };
  }

  public getRenderState(): PhysicsRenderState {
    if (!this.ready || !this.chassisBody) {
      return {
        robotPosMeters: [0, 0, 0],
        robotQuat: [0, 0, 0, 1],
        leftWheelAngleRad: 0,
        rightWheelAngleRad: 0,
        attachmentAngleRad: 0,
        missionTransforms: {},
        attachments: {},
      };
    }

    const rp = this.chassisBody.translation();
    const rq = this.chassisBody.rotation();

    const missionTransforms: Record<string, MissionBodyTransforms> = {};
    for (const [id, entry] of this.missionBodies.entries()) {
      const bp = entry.baseBody.translation();
      const bq = entry.baseBody.rotation();
      const item: MissionBodyTransforms = {
        positionMeters: [bp.x, bp.y, bp.z],
        quaternion: [bq.x, bq.y, bq.z, bq.w],
      };
      if (entry.movingBody) {
        const mp = entry.movingBody.translation();
        const mq = entry.movingBody.rotation();
        item.articulatedChildPos = [mp.x, mp.y, mp.z];
        item.articulatedChildQuat = [mq.x, mq.y, mq.z, mq.w];
      }
      missionTransforms[id] = item;
    }

    const attachments: Record<string, AttachmentRenderState> = {};
    for (const rt of this.attachmentRuntimes) {
      attachments[rt.cfg.id] = {
        liftMm: rt.liftMm,
        gapMm: rt.gapMm,
        angleDeg: rt.angleDeg,
        gateDeg: rt.gateDeg,
        driving: rt.driving,
      };
    }

    const primary = this.attachmentRuntimes[0];

    return {
      robotPosMeters: [rp.x, rp.y, rp.z],
      robotQuat: [rq.x, rq.y, rq.z, rq.w],
      leftWheelAngleRad: -THREE.MathUtils.degToRad(this.motors[this.leftDrivePort].rawAngleDeg),
      rightWheelAngleRad: -THREE.MathUtils.degToRad(this.motors[this.rightDrivePort].rawAngleDeg),
      attachmentAngleRad: primary ? THREE.MathUtils.degToRad(primary.angleDeg) : 0,
      missionTransforms,
      attachments,
    };
  }
}
