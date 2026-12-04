import type { ElectronicsConfig, HardwareMode } from '../electronics/hardwareTypes';

export type { ElectronicsConfig, HardwareMode };

export type AppWorkspaceMode = 'simulator' | 'mission-editor' | 'robot-builder';

export type CameraViewMode = 'orbit' | 'top-down' | 'follow-robot' | 'first-person';

export type MatFitMode = 'fit' | 'stretch' | 'calibrated';

export interface TableConfig {
  widthMm: number;        // e.g. 1400 or 2362
  depthMm: number;        // e.g. 700 or 1143
  wallHeightMm: number;   // e.g. 50 or 77
  wallThicknessMm: number;// e.g. 18 or 38
  matchDurationSec: number; // e.g. 120 or 150
  dualLaunchAreas: boolean;
  showGridOverlay: boolean;
  gridStepMm: number;     // e.g. 100
  matDataUrl: string | null;
  matFitMode: MatFitMode;
  matRotationDeg: 0 | 90 | 180 | 270;
  matMarginXMm: number;
  matMarginZMm: number;
}

export type MissionPhysicsMode = 'static' | 'dynamic' | 'articulated';
export type ColliderShapeType = 'box' | 'cylinder' | 'convex-hull' | 'trimesh';
export type PrimitivePropKind =
  | 'box'
  | 'cylinder'
  | 'ring'
  | 'ramp'
  | 'lever'
  | 'gate'
  | 'wall'
  | 'cargo-cube'
  | 'bioglow-coral'
  | 'rfb-tree-cans'
  | 'rfb-maca-cube'
  | 'rfb-camera-tape'
  | 'rfb-sap-cup'
  | 'rfb-wood-cube'
  | 'rfb-book-jenga'
  | 'rfb-actor'
  | 'rfb-flower-waste'
  | 'rfb-sponge'
  | 'rfb-sharo-dog'
  | 'lego-flower'
  | 'lego-bush'
  | 'lego-tree'
  | 'custom-mesh';

export type RobotMountId = 'front' | 'rear' | 'left' | 'right' | 'top';

export type AttachmentKind = 'plow' | 'fork' | 'gripper' | 'sweeper' | 'hopper' | 'custom';

export type AttachmentMotion = 'passive' | 'lift' | 'jaw' | 'pivot' | 'gate';

/** A swappable attachment bolted to one of the robot's five Technic mount points. */
export interface AttachmentConfig {
  id: string;
  name: string;
  kind: AttachmentKind;
  mount: RobotMountId;
  /** Fine X/Y/Z offset from the mount point, in mm */
  offsetMm: [number, number, number];
  /** Pitch (X), Yaw (Y), Roll (Z) in degrees */
  rotationDeg: [number, number, number];
  /** Uniform scale in percent (50..200) */
  scalePct: number;
  /** Attachment width in mm (gripper opening / plow width / hopper width) */
  widthMm: number;
  /** Attachment forward reach in mm */
  lengthMm: number;
  /** Motor port for active attachments (null for passive ones) */
  port: LegoPort | null;
  /** Motor-to-mechanism gear ratio (1..5) */
  gearRatio: number;
  /** Minimum motor angle stop in degrees */
  minAngleDeg: number;
  /** Maximum motor angle stop in degrees */
  maxAngleDeg: number;
  /** Optional imported 3D model used instead of the built-in mesh */
  assetId?: string;
  assetFormat?: 'glb' | 'gltf' | 'stl' | 'obj' | 'ldr' | 'io';
  enabled: boolean;
}

/** One saved pre-run setup: robot placement, mounted attachment, cargo & script. */
export interface RunPreset {
  id: string;
  name: string;
  spawnPositionMm: [number, number];
  spawnHeadingDeg: number;
  attachmentIds: string[];
  /** modelId -> where the item starts (mat/base/loaded container) */
  cargo: Record<string, 'base' | 'mat' | 'gripper' | 'hopper' | 'fork'>;
  scriptId: string;
  createdAt: number;
}

export interface MatchLogEntry {
  id: string;
  tSec: number;
  text: string;
  points: number;
}

export interface ArticulationConfig {
  jointType: 'hinge' | 'slider';
  axis: 'x' | 'y' | 'z';
  minLimit: number; // deg for hinge, mm for slider
  maxLimit: number;
}

export interface MissionModel {
  id: string;
  name: string;
  kind: PrimitivePropKind;
  /** Field coordinates in mm from bottom-left inner corner (X: 0..width, Z: 0..depth), Y: height above mat in mm */
  positionMm: [number, number, number];
  /** Euler rotation in degrees [pitchX, yawY, rollZ] */
  rotationDeg: [number, number, number];
  /** Locked initial position for Reset Field */
  initialPositionMm: [number, number, number];
  initialRotationDeg: [number, number, number];
  /** Parametric bounding dimensions [widthX, heightY, depthZ] in mm */
  dimensionsMm: [number, number, number];
  scale: number;
  color: string;
  massGrams: number;
  friction: number;
  restitution: number;
  physicsMode: MissionPhysicsMode;
  colliderType: ColliderShapeType;
  articulation?: ArticulationConfig;
  locked: boolean;
  /** Optional text/letter decal (e.g. Cyrillic 'А', 'Б', 'В', 'Г', 'Д') or secondary accent color */
  labelText?: string;
  accentColor?: string;
  /** Optional key referencing binary/text 3D asset in project assets store (.glb, .stl, .obj, .io, .ldr) */
  assetId?: string;
  assetFormat?: 'glb' | 'gltf' | 'stl' | 'obj' | 'ldr' | 'io';
}

export type ScoringZoneShape = 'rect' | 'circle';
export type ScoringZoneRole = 'launch' | 'delivery' | 'penalty' | 'bonus';

export interface ScoringRule {
  id: string;
  description: string;
  triggerType: 'object_in_zone' | 'robot_in_zone' | 'any_cargo_in_zone';
  targetModelId?: string; // specific MissionModel.id if triggerType === 'object_in_zone'
  points: number;         // positive for score, negative for penalty
}

export interface ScoringZone {
  id: string;
  name: string;
  role: ScoringZoneRole;
  shape: ScoringZoneShape;
  /** Center position on mat in field mm [X, Z] */
  centerMm: [number, number];
  /** [widthX, depthZ] in mm for rect; [radius*2, radius*2] for circle */
  sizeMm: [number, number];
  color: string;
  rules: ScoringRule[];
}

export type LegoPort = 'A' | 'B' | 'C' | 'D' | 'E' | 'F';
export type PortDirection = 'CLOCKWISE' | 'COUNTERCLOCKWISE';
/**
 * Only the two legal competition sensors exist: optical colour sensors and the
 * hub's built-in gyro (which is part of `prime-hub`, not a separate part).
 */
export type PartRole =
  | 'none'
  | 'left-drive'
  | 'right-drive'
  | 'attachment-motor'
  | 'color-sensor';

/** Closed palette of real LEGO Technic / SPIKE Prime elements. */
export type LegoPartCatalogId =
  | 'prime-hub'
  | 'large-motor'
  | 'medium-motor'
  | 'color-sensor'
  | 'beam-3m'
  | 'beam-5m'
  | 'beam-7m'
  | 'beam-9m'
  | 'beam-11m'
  | 'beam-13m'
  | 'beam-15m'
  | 'beam-l-3x5'
  | 'frame-5x7'
  | 'frame-7x11'
  | 'wheel-56mm'
  | 'wheel-88mm'
  | 'caster-ball'
  | 'pin-2m'
  | 'pin-3l-blue'
  | 'pin-frictionless-3l'
  | 'axle-pin-2l'
  | 'connector-perp-3l'
  | 'bushing-half'
  | 'bushing-full'
  | 'axle-3m'
  | 'axle-4m'
  | 'axle-5m'
  | 'axle-6m'
  | 'axle-8m'
  | 'axle-10m'
  | 'axle-12m'
  | 'gear-12t'
  | 'gear-16t'
  | 'gear-20t'
  | 'gear-24t'
  | 'gear-36t'
  | 'imported-assembly';

export interface RobotPartInstance {
  id: string;
  catalogId: LegoPartCatalogId;
  name: string;
  /** Robot-local coordinates in mm (X: right+, Y: up+ from ground, Z: forward- / back+ or forward+) */
  positionMm: [number, number, number];
  rotationDeg: [number, number, number];
  color: string;
  massGrams: number;
  port?: LegoPort;
  direction?: PortDirection;
  role: PartRole;
  /** Optional imported 3D asset reference (.io / .ldr / .glb) */
  assetId?: string;
  assetFormat?: 'glb' | 'gltf' | 'stl' | 'obj' | 'ldr' | 'io';
}

export interface ComputedRobotSpecs {
  totalMassGrams: number;
  centerOfMassMm: [number, number, number];
  wheelDiameterMm: number;
  axleTrackMm: number;
  chassisWidthMm: number;
  chassisLengthMm: number;
  chassisHeightMm: number;
}

export interface RobotBuild {
  id: string;
  name: string;
  /** Spawn position on mat in field mm [X, Z] and initial heading in degrees (0 = East +X, 90 = South, -90 = North, or 0 = North +Z) */
  spawnPositionMm: [number, number];
  spawnHeadingDeg: number;
  parts: RobotPartInstance[];
  specs: ComputedRobotSpecs;
}

export interface PythonScriptFile {
  id: string;
  name: string;
  code: string;
  updatedAt: number;
}

export interface ProjectAsset {
  id: string;
  name: string;
  format: 'glb' | 'gltf' | 'stl' | 'obj' | 'ldr' | 'io' | 'image';
  mimeType: string;
  /**
   * Optional inline payload. Uploaded 3D models are stored as raw binary
   * `Blob`s in the asset store (`assetStore.ts`) instead, so this stays empty
   * for them — geometry is never exploded into JSON or base64 in IndexedDB.
   */
  dataUrl: string;
  /** True when the bytes live in the binary asset store rather than `dataUrl`. */
  blobStored?: boolean;
  sizeBytes: number;
  /**
   * Same-origin URL of a model shipped in `public/` (e.g. the FLL BIOGLOW
   * `.io` bundle). Used when no blob is stored, so bundled models load on every
   * visit without an upload.
   */
  builtinUrl?: string;
}

export interface WaypointNode {
  id: string;
  label: string;
  xMm: number;
  zMm: number;
  actionNote?: string;
}

export interface CompetitionProject {
  id: string;
  name: string;
  templateId: 'rfb-2026' | 'fll-bioglow' | 'custom';
  description: string;
  createdAt: number;
  updatedAt: number;
  table: TableConfig;
  missionModels: MissionModel[];
  scoringZones: ScoringZone[];
  robots: RobotBuild[];
  activeRobotId: string;
  scripts: PythonScriptFile[];
  activeScriptId: string;
  waypoints: WaypointNode[];
  assets: Record<string, ProjectAsset>;
  /** Swappable mission attachments (optional for projects saved before this feature) */
  attachments?: AttachmentConfig[];
  /** Saved pre-run base staging setups */
  runPresets?: RunPreset[];
  /** Version of the calibrated default prop layout baked into this project */
  layoutVersion?: number;
  /** LEGO SPIKE competition rules vs. the DIY Arduino/ESP sandbox (default: lego) */
  hardwareMode?: HardwareMode;
  /** Tinkercad chassis, boards, motors, sensors and sketch for the DIY sandbox */
  electronics?: ElectronicsConfig;
}

export type LegoColorName =
  | 'NONE'
  | 'BLACK'
  | 'WHITE'
  | 'RED'
  | 'GREEN'
  | 'BLUE'
  | 'YELLOW';

export interface ColorSensorReading {
  port: LegoPort;
  reflection: number; // 0..100
  r: number;          // 0..100
  g: number;          // 0..100
  b: number;          // 0..100
  h: number;          // 0..359
  s: number;          // 0..100
  v: number;          // 0..100
  color: LegoColorName;
  worldXMm: number;
  worldZMm: number;
}

export interface MotorTelemetry {
  port: LegoPort;
  role: PartRole;
  angleDeg: number;
  speedDegPerSec: number;
  stalled: boolean;
}

export interface TelemetrySnapshot {
  timestampSec: number;
  robotXMm: number;
  robotZMm: number;
  headingDeg: number;
  angularVelocityDegPerSec: number;
  linearSpeedMmPerSec: number;
  hubLightColor: string;
  motors: Record<string, MotorTelemetry>;
  colorSensors: Record<string, ColorSensorReading>;
  score: number;
  activeRuleDescriptions: string[];
  matchTimeRemainingSec: number;
  /** Live mechanism state of each mounted attachment (for the UI sliders) */
  attachments?: Record<
    string,
    { liftMm: number; gapMm: number; angleDeg: number; gateDeg: number; driving: boolean }
  >;
}

export interface RunTelemetrySample {
  t: number;
  x: number;
  z: number;
  heading: number;
  leftSpeed: number;
  rightSpeed: number;
  leftReflection: number;
  rightReflection: number;
  stalled: boolean;
}
