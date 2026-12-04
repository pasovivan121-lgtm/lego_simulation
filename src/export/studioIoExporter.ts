import * as THREE from 'three';
import JSZip from 'jszip';
import { RobotBuild } from '../projects/types';
import { downloadBlob, slugifyModelName } from './modelExporters';

/**
 * BrickLink Studio `.io` exporter.
 *
 * A `.io` file is a ZIP archive holding an LDraw `model.ldr`. Only genuine LEGO
 * Technic / SPIKE Prime parts are emitted, so Studio opens the robot with real
 * parts and snap points instead of a triangle soup.
 */

/** 1 LEGO stud = 8 mm = 20 LDU, so millimetres -> LDU is × 2.5. */
const MM_TO_LDU = 2.5;

/** catalogId -> official LDraw part file. */
const LDRAW_PARTS: Record<string, string> = {
  'prime-hub': '67718.dat',
  'large-motor': '54675.dat',
  'medium-motor': '54696.dat',
  'color-sensor': '37308.dat',
  'wheel-56mm': '49295.dat',
  'wheel-88mm': '49295.dat',
  'beam-3m': '32523.dat',
  'beam-5m': '32316.dat',
  'beam-7m': '32524.dat',
  'beam-9m': '40490.dat',
  'beam-11m': '32525.dat',
  'beam-13m': '41239.dat',
  'beam-15m': '32278.dat',
  'frame-5x7': '64179.dat',
  'frame-7x11': '64178.dat',
  'pin-2m': '2780.dat',
  'pin-3l-blue': '6558.dat',
  'pin-frictionless-3l': '3673.dat',
  'axle-pin-2l': '3749.dat',
  'bushing-half': '3713.dat',
  'bushing-full': '6590.dat',
  'axle-3m': '4519.dat',
  'axle-4m': '3705.dat',
  'axle-5m': '32073.dat',
  'axle-6m': '3706.dat',
  'axle-8m': '3707.dat',
  'axle-10m': '3737.dat',
  'axle-12m': '3708.dat',
  'gear-12t': '32270.dat',
  'gear-16t': '94925.dat',
  'gear-20t': '32269.dat',
  'gear-24t': '3648.dat',
  'gear-36t': '32498.dat',
};

/** LEGO ABS hex -> standard LDraw colour code. */
const LDRAW_COLORS: { hex: string; code: number }[] = [
  { hex: '#facc15', code: 14 }, // Yellow
  { hex: '#f59e0b', code: 14 },
  { hex: '#f8fafc', code: 15 }, // White
  { hex: '#e2e8f0', code: 15 },
  { hex: '#18181b', code: 0 }, // Black
  { hex: '#0f172a', code: 0 },
  { hex: '#111827', code: 0 },
  { hex: '#a1a1aa', code: 71 }, // Light Bluish Gray
  { hex: '#a3a3a3', code: 71 },
  { hex: '#94a3b8', code: 71 },
  { hex: '#64748b', code: 72 }, // Dark Bluish Gray
  { hex: '#71717a', code: 72 },
  { hex: '#1e293b', code: 72 },
  { hex: '#dc2626', code: 4 }, // Red
  { hex: '#ef4444', code: 4 },
  { hex: '#2563eb', code: 1 }, // Blue
  { hex: '#3b82f6', code: 1 },
  { hex: '#10b981', code: 2 }, // Green
  { hex: '#06b6d4', code: 323 }, // Azure / Teal
  { hex: '#d946ef', code: 26 }, // Magenta
];

interface Rgb {
  r: number;
  g: number;
  b: number;
}

function hexToRgb(hex: string): Rgb | null {
  const match = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!match) return null;
  const value = Number.parseInt(match[1], 16);
  return { r: (value >> 16) & 255, g: (value >> 8) & 255, b: value & 255 };
}

/** Exact LDraw colour for an ABS hex, nearest palette entry otherwise. */
export function ldrawColorFor(hex: string): number {
  const rgb = hexToRgb(hex);
  if (!rgb) return 71;
  let best = LDRAW_COLORS[0];
  let bestDistance = Infinity;
  for (const entry of LDRAW_COLORS) {
    const candidate = hexToRgb(entry.hex);
    if (!candidate) continue;
    const distance =
      (candidate.r - rgb.r) ** 2 + (candidate.g - rgb.g) ** 2 + (candidate.b - rgb.b) ** 2;
    if (distance < bestDistance) {
      bestDistance = distance;
      best = entry;
    }
  }
  return best.code;
}

function ldu(value: number): string {
  const rounded = Math.round(value * 1000) / 1000;
  return Object.is(rounded, -0) ? '0' : `${rounded}`;
}

/**
 * LDraw rotation matrix (a b c d e f g h i).
 *
 * Three.js is Y-up; LDraw is Y-down with the same handedness flip on Z, so the
 * matrix is conjugated by diag(1, -1, -1) and the part is never upside-down.
 */
function ldrawMatrix(rotationDeg: [number, number, number]): number[] {
  const euler = new THREE.Euler(
    THREE.MathUtils.degToRad(rotationDeg[0]),
    THREE.MathUtils.degToRad(rotationDeg[1]),
    THREE.MathUtils.degToRad(rotationDeg[2])
  );
  const m = new THREE.Matrix4().makeRotationFromEuler(euler);
  const e = m.elements;
  return [
    e[0], -e[4], -e[8],
    -e[1], e[5], e[9],
    -e[2], -e[6], e[10],
  ];
}

/** Build the LDraw model for an assembled LEGO SPIKE robot. */
export function buildRobotLdr(robot: RobotBuild): { ldr: string; skipped: string[] } {
  const lines: string[] = [
    '0 BrickSim Studio — LEGO SPIKE Competition robot',
    '0 Name: model.ldr',
    '0 Author: BrickSim Studio',
    '0 !LDRAW_ORG Unofficial_Model',
    '0 !LICENSE Redistributable under CC BY 4.0 : see CAreadme.txt',
    '0 BFC CERTIFY CCW',
    '',
    '0 FILE model.ldr',
    '0 Name: model.ldr',
    '0 Author: BrickSim Studio',
    '0 !LDRAW_ORG Unofficial_Model',
    '0 BFC CERTIFY CCW',
  ];

  const skipped: string[] = [];
  for (const part of robot.parts) {
    const dat = LDRAW_PARTS[part.catalogId];
    if (!dat) {
      skipped.push(part.catalogId);
      continue;
    }
    const [x, y, z] = part.positionMm;
    const matrix = ldrawMatrix(part.rotationDeg);
    lines.push(
      `1 ${ldrawColorFor(part.color)} ${ldu(x * MM_TO_LDU)} ${ldu(-y * MM_TO_LDU)} ${ldu(
        -z * MM_TO_LDU
      )} ${matrix.map(ldu).join(' ')} ${dat}`
    );
  }

  lines.push('', '0 // BrickSim Studio — exported LEGO SPIKE robot');
  return { ldr: lines.join('\n'), skipped };
}

/** Package `model.ldr` into a BrickLink Studio `.io` ZIP archive. */
export async function exportRobotAsIo(robot: RobotBuild): Promise<string> {
  const { ldr, skipped } = buildRobotLdr(robot);
  if (skipped.length > 0) {
    console.warn(
      `[BrickSim] .io export skipped non-LDraw parts: ${[...new Set(skipped)].join(', ')}`
    );
  }
  const zip = new JSZip();
  zip.file('model.ldr', ldr);
  const blob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
  const filename = `${slugifyModelName(robot.name, 'lego-spike-robot')}.io`;
  downloadBlob(blob, filename);
  return filename;
}

/** Plain LDraw download for users who do not want the .io archive wrapper. */
export function downloadRobotAsLdr(robot: RobotBuild): string {
  const { ldr } = buildRobotLdr(robot);
  const filename = `${slugifyModelName(robot.name, 'lego-spike-robot')}.ldr`;
  downloadBlob(new Blob([ldr], { type: 'text/plain' }), filename);
  return filename;
}
