import {
  ComputedRobotSpecs,
  LegoPartCatalogId,
  PartRole,
  RobotPartInstance,
} from '../projects/types';

export interface LegoPartDefinition {
  id: LegoPartCatalogId;
  name: string;
  category: 'electronics' | 'beams' | 'wheels' | 'connectors';
  /** Bounding dimensions [widthX, heightY, lengthZ] in mm */
  sizeMm: [number, number, number];
  defaultColor: string;
  massGrams: number;
  supportsPort: boolean;
  defaultRole: PartRole;
  wheelDiameterMm?: number;
  /** Extra search text for the palette */
  tags?: string;
  description: string;
}

/**
 * The complete, closed palette of the simulator: every entry is a real LEGO
 * Technic / SPIKE Prime element. There are no generic primitives, no proxy
 * shapes and no third-party sensors — a build here can be built for real.
 *
 * Technic geometry follows the true 8 mm hole pitch and 8 mm beam height:
 * a 15M liftarm is 120 mm long with 15 holes, a 3L axle is 24 mm, and gear
 * diameters are the genuine LEGO values (12T Ø15.4 mm … 36T Ø45 mm).
 */
export const LEGO_PART_CATALOG: LegoPartDefinition[] = [
  // ---------------------------------------------------------------- SPIKE Prime
  {
    id: 'prime-hub',
    name: 'SPIKE Prime Hub',
    category: 'electronics',
    sizeMm: [56, 40, 88],
    defaultColor: '#facc15',
    massGrams: 205,
    supportsPort: false,
    defaultRole: 'none',
    tags: 'hub brick imu gyro 6 port A B C D E F light matrix',
    description: 'Programmable 6-port hub (A–F) with built-in 6-axis IMU gyro, 5×5 light matrix and speaker.',
  },
  {
    id: 'large-motor',
    name: 'Large Angular Motor',
    category: 'electronics',
    sizeMm: [40, 40, 80],
    defaultColor: '#06b6d4',
    massGrams: 105,
    supportsPort: true,
    defaultRole: 'attachment-motor',
    tags: 'motor 88013',
    description: 'High-torque SPIKE Prime angular motor (88013) with integrated 1° encoder.',
  },
  {
    id: 'medium-motor',
    name: 'Medium Angular Motor',
    category: 'electronics',
    sizeMm: [40, 40, 56],
    defaultColor: '#06b6d4',
    massGrams: 76,
    supportsPort: true,
    defaultRole: 'left-drive',
    tags: 'motor 88014 drive',
    description: 'Compact SPIKE Prime angular motor (88014) — the standard competition drive motor.',
  },
  {
    id: 'color-sensor',
    name: 'SPIKE Color Sensor',
    category: 'electronics',
    sizeMm: [24, 24, 32],
    defaultColor: '#f8fafc',
    massGrams: 22,
    supportsPort: true,
    defaultRole: 'color-sensor',
    tags: 'color sensor reflection rgb hsv line follower 37308',
    description: 'Optical colour sensor (37308): reflection(), color(), rgb() and hsv() from the printed mat.',
  },

  // ---------------------------------------------------------------- Wheels
  {
    id: 'wheel-56mm',
    name: 'SPIKE Wheel 56 × 28 mm',
    category: 'wheels',
    sizeMm: [28, 56, 56],
    defaultColor: '#1e293b',
    massGrams: 26,
    supportsPort: false,
    defaultRole: 'none',
    wheelDiameterMm: 56,
    tags: 'tire tyre rubber spoked 56145',
    description: 'Official 56 mm spoked SPIKE wheel with rubber tyre — the competition standard.',
  },
  {
    id: 'wheel-88mm',
    name: 'SPIKE Wheel 88 × 28 mm',
    category: 'wheels',
    sizeMm: [28, 88, 88],
    defaultColor: '#0f172a',
    massGrams: 44,
    supportsPort: false,
    defaultRole: 'none',
    wheelDiameterMm: 88,
    tags: 'tire tyre large',
    description: 'Large 88 mm spoked wheel with rubber tyre for high-speed gearing.',
  },
  {
    id: 'caster-ball',
    name: 'Technic Ball Caster (Steel)',
    category: 'wheels',
    sizeMm: [24, 24, 24],
    defaultColor: '#94a3b8',
    massGrams: 32,
    supportsPort: false,
    defaultRole: 'none',
    tags: 'caster ball wheel rear support 99948',
    description: 'Steel ball caster in a Technic holder — the low-friction rear pivot of a two-wheel drive.',
  },

  // ---------------------------------------------------------------- Frames & liftarms
  {
    id: 'frame-5x7',
    name: 'Technic Frame 5×7',
    category: 'beams',
    sizeMm: [40, 8, 56],
    defaultColor: '#d946ef',
    massGrams: 11,
    supportsPort: false,
    defaultRole: 'none',
    tags: 'liftarm frame open box 64179',
    description: 'Open Technic frame 5×7 (40 × 56 mm) with holes on all four sides.',
  },
  {
    id: 'frame-7x11',
    name: 'Technic Frame 7×11',
    category: 'beams',
    sizeMm: [56, 8, 88],
    defaultColor: '#06b6d4',
    massGrams: 19,
    supportsPort: false,
    defaultRole: 'none',
    tags: 'liftarm frame open box 39794 baseplate',
    description: 'Open Technic frame 7×11 (56 × 88 mm) — the rigid core of a box robot.',
  },
  {
    id: 'beam-3m',
    name: 'Technic Liftarm 3M',
    category: 'beams',
    sizeMm: [8, 8, 24],
    defaultColor: '#facc15',
    massGrams: 2,
    supportsPort: false,
    defaultRole: 'none',
    tags: 'beam liftarm 3 1x3',
    description: '3-module (24 mm) Technic liftarm with 3 cross holes.',
  },
  {
    id: 'beam-5m',
    name: 'Technic Liftarm 5M',
    category: 'beams',
    sizeMm: [8, 8, 40],
    defaultColor: '#3b82f6',
    massGrams: 3.2,
    supportsPort: false,
    defaultRole: 'none',
    tags: 'beam liftarm 5 1x5',
    description: '5-module (40 mm) Technic liftarm.',
  },
  {
    id: 'beam-7m',
    name: 'Technic Liftarm 7M',
    category: 'beams',
    sizeMm: [8, 8, 56],
    defaultColor: '#10b981',
    massGrams: 4.6,
    supportsPort: false,
    defaultRole: 'none',
    tags: 'beam liftarm 7 1x7',
    description: '7-module (56 mm) Technic liftarm.',
  },
  {
    id: 'beam-9m',
    name: 'Technic Liftarm 9M',
    category: 'beams',
    sizeMm: [8, 8, 72],
    defaultColor: '#f97316',
    massGrams: 6,
    supportsPort: false,
    defaultRole: 'none',
    tags: 'beam liftarm 9 1x9',
    description: '9-module (72 mm) Technic liftarm.',
  },
  {
    id: 'beam-11m',
    name: 'Technic Liftarm 11M',
    category: 'beams',
    sizeMm: [8, 8, 88],
    defaultColor: '#e2e8f0',
    massGrams: 7.4,
    supportsPort: false,
    defaultRole: 'none',
    tags: 'beam liftarm 11 1x11',
    description: '11-module (88 mm) Technic liftarm.',
  },
  {
    id: 'beam-13m',
    name: 'Technic Liftarm 13M',
    category: 'beams',
    sizeMm: [8, 8, 104],
    defaultColor: '#64748b',
    massGrams: 9,
    supportsPort: false,
    defaultRole: 'none',
    tags: 'beam liftarm 13 1x13',
    description: '13-module (104 mm) Technic liftarm.',
  },
  {
    id: 'beam-15m',
    name: 'Technic Liftarm 15M',
    category: 'beams',
    sizeMm: [8, 8, 120],
    defaultColor: '#ef4444',
    massGrams: 10.4,
    supportsPort: false,
    defaultRole: 'none',
    tags: 'beam liftarm 15 1x15 chassis rail',
    description: '15-module (120 mm) full-length chassis rail.',
  },
  {
    id: 'beam-l-3x5',
    name: 'Technic Liftarm L 3×5',
    category: 'beams',
    sizeMm: [24, 8, 40],
    defaultColor: '#f59e0b',
    massGrams: 4.4,
    supportsPort: false,
    defaultRole: 'none',
    tags: 'bent angled elbow l-shape liftarm 3x5',
    description: 'L-shaped (bent) 3×5 liftarm — the angled corner element for triangular braces.',
  },

  // ---------------------------------------------------------------- Pins, axles, bushings
  {
    id: 'pin-2m',
    name: 'Technic Friction Pin 2M (Black)',
    category: 'connectors',
    sizeMm: [8, 8, 16],
    defaultColor: '#18181b',
    massGrams: 0.5,
    supportsPort: false,
    defaultRole: 'none',
    tags: 'pin black friction connector 2780',
    description: 'Black 2M friction pin — holds two beams at an 8 mm pitch.',
  },
  {
    id: 'pin-3l-blue',
    name: 'Technic Pin 3L with Friction (Blue)',
    category: 'connectors',
    sizeMm: [8, 8, 24],
    defaultColor: '#2563eb',
    massGrams: 0.7,
    supportsPort: false,
    defaultRole: 'none',
    tags: 'blue 3l pin friction connector 6558',
    description: 'Blue 3L friction pin — the workhorse connector of every competition attachment.',
  },
  {
    id: 'pin-frictionless-3l',
    name: 'Technic Pin 3L Frictionless (Grey)',
    category: 'connectors',
    sizeMm: [8, 8, 24],
    defaultColor: '#94a3b8',
    massGrams: 0.6,
    supportsPort: false,
    defaultRole: 'none',
    tags: 'grey gray frictionless axle pin 3673',
    description: 'Grey frictionless pin — a free pivot for levers, gates and swinging arms.',
  },
  {
    id: 'axle-pin-2l',
    name: 'Technic Axle Pin 2L',
    category: 'connectors',
    sizeMm: [8, 8, 16],
    defaultColor: '#71717a',
    massGrams: 0.5,
    supportsPort: false,
    defaultRole: 'none',
    tags: 'axle pin 2l 3749 half cross',
    description: 'Axle-pin 2L: a cross-axle half joined to a friction pin.',
  },
  {
    id: 'connector-perp-3l',
    name: 'Technic Perpendicular Connector 3L',
    category: 'connectors',
    sizeMm: [8, 24, 16],
    defaultColor: '#a3a3a3',
    massGrams: 1.1,
    supportsPort: false,
    defaultRole: 'none',
    tags: 'perpendicular connector axle pin 10197 angle',
    description: 'Perpendicular axle connector 3L — turns a drive through 90°.',
  },
  {
    id: 'bushing-half',
    name: 'Technic Half Bushing',
    category: 'connectors',
    sizeMm: [8, 8, 4],
    defaultColor: '#a1a1aa',
    massGrams: 0.3,
    supportsPort: false,
    defaultRole: 'none',
    tags: 'bush half spacer 4265',
    description: 'Half bushing — a 4 mm spacer that keeps an axle from sliding out.',
  },
  {
    id: 'bushing-full',
    name: 'Technic Full Bushing',
    category: 'connectors',
    sizeMm: [8, 8, 8],
    defaultColor: '#a1a1aa',
    massGrams: 0.4,
    supportsPort: false,
    defaultRole: 'none',
    tags: 'bush full spacer 3713',
    description: 'Full bushing — 8 mm spacer / axle end stop.',
  },
  {
    id: 'axle-3m',
    name: 'Technic Cross Axle 3L',
    category: 'connectors',
    sizeMm: [6, 6, 24],
    defaultColor: '#dc2626',
    massGrams: 1.2,
    supportsPort: false,
    defaultRole: 'none',
    tags: 'axle 3 cross 4519',
    description: '3L (24 mm) cross-shaped Technic axle.',
  },
  {
    id: 'axle-4m',
    name: 'Technic Cross Axle 4L',
    category: 'connectors',
    sizeMm: [6, 6, 32],
    defaultColor: '#18181b',
    massGrams: 1.5,
    supportsPort: false,
    defaultRole: 'none',
    tags: 'axle 4 cross 3705',
    description: '4L (32 mm) cross-shaped Technic axle.',
  },
  {
    id: 'axle-5m',
    name: 'Technic Cross Axle 5L',
    category: 'connectors',
    sizeMm: [6, 6, 40],
    defaultColor: '#a1a1aa',
    massGrams: 1.8,
    supportsPort: false,
    defaultRole: 'none',
    tags: 'axle 5 cross 32073',
    description: '5L (40 mm) cross-shaped Technic axle.',
  },
  {
    id: 'axle-6m',
    name: 'Technic Cross Axle 6L',
    category: 'connectors',
    sizeMm: [6, 6, 48],
    defaultColor: '#dc2626',
    massGrams: 2.1,
    supportsPort: false,
    defaultRole: 'none',
    tags: 'axle 6 cross 3706',
    description: '6L (48 mm) cross axle — the standard wheel axle.',
  },
  {
    id: 'axle-8m',
    name: 'Technic Cross Axle 8L',
    category: 'connectors',
    sizeMm: [6, 6, 64],
    defaultColor: '#a1a1aa',
    massGrams: 2.8,
    supportsPort: false,
    defaultRole: 'none',
    tags: 'axle 8 cross 3707',
    description: '8L (64 mm) cross-shaped Technic axle.',
  },
  {
    id: 'axle-10m',
    name: 'Technic Cross Axle 10L',
    category: 'connectors',
    sizeMm: [6, 6, 80],
    defaultColor: '#a1a1aa',
    massGrams: 3.4,
    supportsPort: false,
    defaultRole: 'none',
    tags: 'axle 10 cross 3737',
    description: '10L (80 mm) cross-shaped Technic axle.',
  },
  {
    id: 'axle-12m',
    name: 'Technic Cross Axle 12L',
    category: 'connectors',
    sizeMm: [6, 6, 96],
    defaultColor: '#18181b',
    massGrams: 4,
    supportsPort: false,
    defaultRole: 'none',
    tags: 'axle 12 cross 3708',
    description: '12L (96 mm) cross-shaped Technic axle.',
  },

  // ---------------------------------------------------------------- Gears
  {
    id: 'gear-12t',
    name: 'Technic Gear 12 Tooth (Bevel)',
    category: 'connectors',
    sizeMm: [8, 15, 15],
    defaultColor: '#d4d4d8',
    massGrams: 2.4,
    supportsPort: false,
    defaultRole: 'none',
    tags: 'gear 12t bevel 32270 small',
    description: '12-tooth double-bevel gear (Ø15.4 mm) — the fast half of a 12T/20T pair.',
  },
  {
    id: 'gear-16t',
    name: 'Technic Gear 16 Tooth',
    category: 'connectors',
    sizeMm: [8, 20, 20],
    defaultColor: '#a1a1aa',
    massGrams: 3.4,
    supportsPort: false,
    defaultRole: 'none',
    tags: 'gear 16t spur 4019',
    description: '16-tooth spur gear (Ø20 mm).',
  },
  {
    id: 'gear-20t',
    name: 'Technic Bevel Gear 20 Tooth',
    category: 'connectors',
    sizeMm: [8, 25, 25],
    defaultColor: '#d4d4d8',
    massGrams: 4.6,
    supportsPort: false,
    defaultRole: 'none',
    tags: 'gear 20t bevel 32198',
    description: '20-tooth double-bevel gear (Ø25 mm) meshing with a 12T for a 1.67:1 reduction.',
  },
  {
    id: 'gear-24t',
    name: 'Technic Gear 24 Tooth',
    category: 'connectors',
    sizeMm: [8, 30, 30],
    defaultColor: '#71717a',
    massGrams: 6,
    supportsPort: false,
    defaultRole: 'none',
    tags: 'gear 24t spur 3648',
    description: '24-tooth spur gear (Ø30 mm).',
  },
  {
    id: 'gear-36t',
    name: 'Technic Spur Gear 36 Tooth',
    category: 'connectors',
    sizeMm: [8, 45, 45],
    defaultColor: '#18181b',
    massGrams: 10,
    supportsPort: false,
    defaultRole: 'none',
    tags: 'gear 36t spur 32498 turntable',
    description: '36-tooth spur gear (Ø45 mm) for high-torque lifts.',
  },
];

export const PART_CATALOG_MAP = new Map<LegoPartCatalogId, LegoPartDefinition>(
  LEGO_PART_CATALOG.map((p) => [p.id, p])
);

/** Parts a competition robot may legitimately contain (used to prune legacy saves). */
export function isKnownCatalogId(id: string): id is LegoPartCatalogId {
  return PART_CATALOG_MAP.has(id as LegoPartCatalogId);
}

/**
 * Automatically computes total mass, 3D Center of Mass, wheel diameter, and axle track
 * from the robot's modular parts list.
 */
export function computeRobotSpecs(parts: RobotPartInstance[]): ComputedRobotSpecs {
  if (parts.length === 0) {
    return {
      totalMassGrams: 650,
      centerOfMassMm: [0, 35, 0],
      wheelDiameterMm: 56,
      axleTrackMm: 120,
      chassisWidthMm: 136,
      chassisLengthMm: 160,
      chassisHeightMm: 88,
    };
  }

  let totalMass = 0;
  let wx = 0;
  let wy = 0;
  let wz = 0;

  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  let maxY = 40;

  const wheelXs: number[] = [];
  let wheelDiameter = 56;

  for (const part of parts) {
    const def = PART_CATALOG_MAP.get(part.catalogId);
    const mass = Math.max(0.5, part.massGrams || def?.massGrams || 10);
    totalMass += mass;
    wx += part.positionMm[0] * mass;
    wy += part.positionMm[1] * mass;
    wz += part.positionMm[2] * mass;

    const halfW = (def?.sizeMm[0] ?? 24) * 0.5;
    const halfH = (def?.sizeMm[1] ?? 24) * 0.5;
    const halfL = (def?.sizeMm[2] ?? 24) * 0.5;

    minX = Math.min(minX, part.positionMm[0] - halfW);
    maxX = Math.max(maxX, part.positionMm[0] + halfW);
    minZ = Math.min(minZ, part.positionMm[2] - halfL);
    maxZ = Math.max(maxZ, part.positionMm[2] + halfL);
    maxY = Math.max(maxY, part.positionMm[1] + halfH);

    if (def?.wheelDiameterMm) {
      wheelDiameter = Math.max(wheelDiameter, def.wheelDiameterMm);
      wheelXs.push(part.positionMm[0]);
    }
  }

  let axleTrackMm = 120;
  if (wheelXs.length >= 2) {
    const leftMost = Math.min(...wheelXs);
    const rightMost = Math.max(...wheelXs);
    const span = Math.abs(rightMost - leftMost);
    if (span >= 40) {
      axleTrackMm = Math.round(span);
    }
  }

  return {
    totalMassGrams: Math.round(totalMass),
    centerOfMassMm: [
      Math.round((wx / totalMass) * 10) / 10,
      Math.round((wy / totalMass) * 10) / 10,
      Math.round((wz / totalMass) * 10) / 10,
    ],
    wheelDiameterMm: wheelDiameter,
    axleTrackMm,
    chassisWidthMm: Math.max(88, Math.round(maxX - minX)),
    chassisLengthMm: Math.max(112, Math.round(maxZ - minZ)),
    chassisHeightMm: Math.max(56, Math.round(maxY)),
  };
}
