import {
  AttachmentConfig,
  AttachmentKind,
  AttachmentMotion,
  LegoPort,
  RobotMountId,
} from '../projects/types';

/**
 * Robot mount points in ROBOT-LOCAL millimetres.
 * Robot frame: +X = right, +Y = up from mat, -Z = forward (front bumper).
 * The default SPIKE chassis is ~152 mm wide x 176 mm long x 110 mm high.
 */
export const ROBOT_MOUNTS: {
  id: RobotMountId;
  label: string;
  posMm: [number, number, number];
  /** Local axis the attachment points out of */
  facing: [number, number, number];
}[] = [
  { id: 'front', label: 'Front', posMm: [0, 24, -88], facing: [0, 0, -1] },
  { id: 'rear', label: 'Rear', posMm: [0, 24, 88], facing: [0, 0, 1] },
  { id: 'left', label: 'Left', posMm: [-76, 24, 0], facing: [-1, 0, 0] },
  { id: 'right', label: 'Right', posMm: [76, 24, 0], facing: [1, 0, 0] },
  { id: 'top', label: 'Top', posMm: [0, 96, 0], facing: [0, 1, 0] },
];

export const MOUNT_MAP = new Map(ROBOT_MOUNTS.map((m) => [m.id, m]));

export interface AttachmentBlueprint {
  kind: AttachmentKind;
  label: string;
  motion: AttachmentMotion;
  description: string;
  defaultMount: RobotMountId;
  defaultPort: LegoPort | null;
  defaultWidthMm: number;
  defaultLengthMm: number;
  minAngleDeg: number;
  maxAngleDeg: number;
}

export const ATTACHMENT_BLUEPRINTS: AttachmentBlueprint[] = [
  {
    kind: 'plow',
    label: 'Passive Plow / Pusher',
    motion: 'passive',
    description:
      'Wide angled front blade. Pushes actors, books and recycling flowers without a motor port.',
    defaultMount: 'front',
    defaultPort: null,
    defaultWidthMm: 170,
    defaultLengthMm: 62,
    minAngleDeg: 0,
    maxAngleDeg: 0,
  },
  {
    kind: 'fork',
    label: 'Motorized Lifting Fork',
    motion: 'lift',
    description:
      'Dual-prong forklift that rises vertically (0–95 mm) to scoop cubes, books or knock Maca off the Tree.',
    defaultMount: 'front',
    defaultPort: 'C',
    defaultWidthMm: 132,
    defaultLengthMm: 92,
    minAngleDeg: 0,
    maxAngleDeg: 1584,
  },
  {
    kind: 'gripper',
    label: 'Motorized Dual-Jaw Gripper',
    motion: 'jaw',
    description:
      'Two synchronized pincers opening 20–68 mm to clamp 18 mm cubes, 25 mm Jenga books and Sharo.',
    defaultMount: 'front',
    defaultPort: 'C',
    defaultWidthMm: 68,
    defaultLengthMm: 66,
    minAngleDeg: 0,
    maxAngleDeg: 720,
  },
  {
    kind: 'sweeper',
    label: 'Motorized Rotary Sweeper',
    motion: 'pivot',
    description:
      'Side-mounted beam arm that swings about the vertical axis to spin the Camera or sweep waste.',
    defaultMount: 'right',
    defaultPort: 'C',
    defaultWidthMm: 96,
    defaultLengthMm: 24,
    minAngleDeg: -150,
    maxAngleDeg: 150,
  },
  {
    kind: 'hopper',
    label: 'Motorized Cargo Hopper',
    motion: 'gate',
    description:
      'Container holding up to 5 aid cubes or 3 flowers with a motorized release gate for accurate drops.',
    defaultMount: 'front',
    defaultPort: 'D',
    defaultWidthMm: 124,
    defaultLengthMm: 96,
    minAngleDeg: 0,
    maxAngleDeg: 540,
  },
  {
    kind: 'custom',
    label: 'Custom 3D Attachment',
    motion: 'pivot',
    description:
      'Import a .glb / .stl / .obj / .io / .ldr attachment, auto-fit a compound collider and bind it to a port.',
    defaultMount: 'front',
    defaultPort: 'C',
    defaultWidthMm: 60,
    defaultLengthMm: 80,
    minAngleDeg: -90,
    maxAngleDeg: 90,
  },
];

export const BLUEPRINT_MAP = new Map(ATTACHMENT_BLUEPRINTS.map((b) => [b.kind, b]));

/** Mechanism kinematics shared by the physics world and the 3D renderer. */
export const LIFT_MM_PER_DEG = 0.06;
export const MAX_LIFT_MM = 95;
export const JAW_MIN_MM = 20;
export const JAW_MAX_MM = 68;
export const JAW_DEG_TRAVEL = 720;
export const GATE_MAX_DEG = 100;

export const clampNum = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** Vertical lift in mm for a driven fork motor angle. */
export function liftMmForAngle(cfg: AttachmentConfig, angleDeg: number): number {
  return clampNum((angleDeg - cfg.minAngleDeg) * LIFT_MM_PER_DEG * cfg.gearRatio, 0, MAX_LIFT_MM);
}

/** Symmetric jaw opening in mm (68 mm open -> 20 mm closed over 720 motor degrees). */
export function jawGapMmForAngle(cfg: AttachmentConfig, angleDeg: number): number {
  const travel = (JAW_MAX_MM - JAW_MIN_MM) / JAW_DEG_TRAVEL;
  const open = clampNum(cfg.widthMm, JAW_MIN_MM, 90);
  return clampNum(open - angleDeg * travel, JAW_MIN_MM, open);
}

/** Release-gate opening in degrees (0 = closed, 100 = fully open). */
export function gateDegForAngle(cfg: AttachmentConfig, angleDeg: number): number {
  return clampNum(angleDeg * cfg.gearRatio * 0.185, 0, GATE_MAX_DEG);
}

let attachmentSeq = 0;

/** Per-kind vertical trim so blades/prongs sit at cargo height above the mat. */
const DEFAULT_OFFSET_MM: Partial<Record<AttachmentKind, [number, number, number]>> = {
  plow: [0, -14, 0],
  fork: [0, -10, 0],
  gripper: [0, -10, 0],
  sweeper: [0, -14, 0],
};

export function createAttachment(
  kind: AttachmentKind,
  mount?: RobotMountId,
  port?: LegoPort | null,
  name?: string
): AttachmentConfig {
  const bp = BLUEPRINT_MAP.get(kind)!;
  attachmentSeq += 1;
  return {
    id: `att-${kind}-${Date.now().toString(36)}-${attachmentSeq}`,
    name: name ?? bp.label,
    kind,
    mount: mount ?? bp.defaultMount,
    offsetMm: [...(DEFAULT_OFFSET_MM[kind] ?? [0, 0, 0])] as [number, number, number],
    rotationDeg: [0, 0, 0],
    scalePct: 100,
    widthMm: bp.defaultWidthMm,
    lengthMm: bp.defaultLengthMm,
    port: port === undefined ? bp.defaultPort : port,
    gearRatio: 1,
    minAngleDeg: bp.minAngleDeg,
    maxAngleDeg: bp.maxAngleDeg,
    enabled: true,
  };
}

/** Default robot ships with the lifting fork bolted to the front mount on Port C. */
export function defaultAttachments(): AttachmentConfig[] {
  const fork = createAttachment('fork', 'front', 'C', 'Front Lifting Fork (Port C)');
  fork.id = 'att-default-fork';
  return [fork];
}
