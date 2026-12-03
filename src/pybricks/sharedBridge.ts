import { LegoColorName, LegoPort, RobotBuild, TelemetrySnapshot } from '../projects/types';
export type { LegoPort };

export const PORTS_LIST: readonly LegoPort[] = ['A', 'B', 'C', 'D', 'E', 'F'];

export function portToIndex(port: LegoPort): number {
  return Math.max(0, PORTS_LIST.indexOf(port));
}

export const COLOR_CODE_MAP: Record<LegoColorName, number> = {
  NONE: 0,
  BLACK: 1,
  WHITE: 2,
  RED: 3,
  GREEN: 4,
  BLUE: 5,
  YELLOW: 6,
};

// Int32Array indices (16 ints = 64 bytes at offset 0)
export const CTRL_ABORT_FLAG = 0;
export const CTRL_PAUSE_FLAG = 1;

// Float64Array indices (96 floats = 768 bytes at offset 64)
export const TELEM_SIM_MS = 0;
export const TELEM_ROBOT_X = 1;
export const TELEM_ROBOT_Z = 2;
export const TELEM_HEADING = 3;
export const TELEM_ANG_VEL = 4;
export const TELEM_MOTOR_ANGLE_BASE = 5;   // 5..10
export const TELEM_MOTOR_SPEED_BASE = 11;  // 11..16
export const TELEM_MOTOR_STALL_BASE = 17;  // 17..22
export const TELEM_CS_REFL_BASE = 23;      // 23..28
export const TELEM_CS_COLOR_BASE = 29;     // 29..34
export const TELEM_CS_RGB_BASE = 35;       // 35..52 (3 per port)
export const TELEM_CS_HSV_BASE = 53;       // 53..70 (3 per port)
export const TELEM_US_DIST_BASE = 71;      // 71..76
export const TELEM_FS_PRESS_BASE = 77;     // 77..82
export const TELEM_CAD_DIR_BASE = 83;      // 83..88 (+1 CW, -1 CCW)

export const SAB_BYTE_LENGTH = 1024;

export type WorkerBridgeCommand =
  | { kind: 'motor_vel'; port: LegoPort; speedDegPerSec: number }
  | { kind: 'motor_target'; port: LegoPort; speedDegPerSec: number; targetAngleDeg: number }
  | { kind: 'motor_stop'; port: LegoPort; stopMode: 'coast' | 'brake' | 'hold' }
  | { kind: 'motor_reset'; port: LegoPort; angleDeg: number }
  | { kind: 'imu_reset'; angleDeg: number }
  | { kind: 'hub_light'; hexColor: string }
  | { kind: 'hub_beep'; frequencyHz: number; durationMs: number };

export type MainToWorkerMessage =
  | { type: 'init'; sab: SharedArrayBuffer | null }
  | { type: 'run'; code: string; scriptName: string }
  | { type: 'snapshot_fallback'; f64: number[]; paused: boolean; aborted: boolean };

export type WorkerToMainMessage =
  | { type: 'ready'; runtime: 'pyodide' }
  | { type: 'status'; message: string }
  | { type: 'stdout'; text: string }
  | { type: 'stderr'; text: string; errorLine?: number }
  | { type: 'cmd'; cmd: WorkerBridgeCommand }
  | { type: 'finished'; success: boolean; errorMessage?: string; errorLine?: number };

export function writeTelemetryToFloatArray(
  out: Float64Array | number[],
  snap: TelemetrySnapshot,
  robot?: RobotBuild
): void {
  out[TELEM_SIM_MS] = snap.timestampSec * 1000;
  out[TELEM_ROBOT_X] = snap.robotXMm;
  out[TELEM_ROBOT_Z] = snap.robotZMm;
  out[TELEM_HEADING] = snap.headingDeg;
  out[TELEM_ANG_VEL] = snap.angularVelocityDegPerSec;

  for (let i = 0; i < 6; i++) {
    const p = PORTS_LIST[i];
    const m = snap.motors[p];
    out[TELEM_MOTOR_ANGLE_BASE + i] = m ? m.angleDeg : 0;
    out[TELEM_MOTOR_SPEED_BASE + i] = m ? m.speedDegPerSec : 0;
    out[TELEM_MOTOR_STALL_BASE + i] = m && m.stalled ? 1 : 0;

    const cs = snap.colorSensors[p];
    out[TELEM_CS_REFL_BASE + i] = cs ? cs.reflection : 50;
    out[TELEM_CS_COLOR_BASE + i] = cs ? COLOR_CODE_MAP[cs.color] : 0;
    out[TELEM_CS_RGB_BASE + i * 3] = cs ? cs.r : 0;
    out[TELEM_CS_RGB_BASE + i * 3 + 1] = cs ? cs.g : 0;
    out[TELEM_CS_RGB_BASE + i * 3 + 2] = cs ? cs.b : 0;

    out[TELEM_CS_HSV_BASE + i * 3] = cs ? cs.h : 0;
    out[TELEM_CS_HSV_BASE + i * 3 + 1] = cs ? cs.s : 0;
    out[TELEM_CS_HSV_BASE + i * 3 + 2] = cs ? cs.v : 0;

    const cadPart = robot?.parts.find((part) => part.port === p);
    out[TELEM_CAD_DIR_BASE + i] = cadPart?.direction === 'COUNTERCLOCKWISE' ? -1 : 1;
  }
}
