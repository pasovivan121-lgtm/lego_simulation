import { computeRobotSpecs } from '../builder/partCatalog';
import {
  generateCustomBlankMat,
  generateFllBioGlowMat,
} from './defaultMats';
import { defaultAttachments } from '../attachments/attachmentDefs';
import {
  CompetitionProject,
  MissionModel,
  PythonScriptFile,
  RobotBuild,
  RobotPartInstance,
  RunPreset,
  ScoringZone,
} from './types';
import { matUVToFieldMm } from './matMapping';

export { buildOfficialRoboticsBgMissions } from './rfbMissions';
import { buildOfficialRoboticsBgMissions, RFB_LAYOUT_VERSION } from './rfbMissions';

/**
 * Official Robotics for Bulgaria scoring zones, anchored on the printed mat.
 * Every centre is derived with `matUVToFieldMm` so props and zones can never
 * drift apart again.
 */
export function buildRfbScoringZones(): ScoringZone[] {
  const stage = matUVToFieldMm(0.89, 0.145);
  const library = matUVToFieldMm(0.68, 0.91);
  const catOwner = matUVToFieldMm(0.68, 0.1);
  const newPark = matUVToFieldMm(0.885, 0.72);

  return [
    {
      id: 'zone-rfb-start',
      name: 'START Quarter-Circle Base',
      role: 'launch',
      shape: 'circle',
      centerMm: [0, 0],
      sizeMm: [624, 624],
      color: '#0ea5e9',
      rules: [],
    },
    {
      id: 'zone-rfb-stage',
      name: 'Theater Stage (Top-Right)',
      role: 'delivery',
      shape: 'rect',
      centerMm: [Math.round(stage[0]), Math.round(stage[2])],
      sizeMm: [220, 140],
      color: '#a855f7',
      rules: [],
    },
    {
      id: 'zone-rfb-library',
      name: 'Zone 7: Library Target Shelf',
      role: 'delivery',
      shape: 'rect',
      centerMm: [Math.round(library[0]), Math.round(library[2])],
      sizeMm: [230, 150],
      color: '#f59e0b',
      rules: [],
    },
    {
      id: 'zone-rfb-cat-owner',
      name: 'Zone 3: Cat Owner (Maca Target)',
      role: 'delivery',
      shape: 'circle',
      centerMm: [Math.round(catOwner[0]), Math.round(catOwner[2])],
      sizeMm: [136, 136],
      color: '#22c55e',
      rules: [],
    },
    {
      id: 'zone-rfb-new-park',
      name: 'Zone 10: New Park (No-Go Penalty)',
      role: 'penalty',
      shape: 'rect',
      centerMm: [Math.round(newPark[0]), Math.round(newPark[2])],
      sizeMm: [200, 125],
      color: '#ef4444',
      rules: [],
    },
  ];
}

export function createDefaultSpikeRobot(
  spawnPositionMm: [number, number] = [148, 138],
  spawnHeadingDeg = -14
): RobotBuild {
  // Robot local space: +X = Right, +Y = Up from mat, -Z = Forward, +Z = Rear
  const parts: RobotPartInstance[] = [
    {
      id: 'part-frame-base',
      catalogId: 'frame-7x11',
      name: 'Main Chassis Frame 7×11M',
      positionMm: [0, 20, 0],
      rotationDeg: [0, 0, 0],
      color: '#009fb7',
      massGrams: 24,
      role: 'none',
    },
    {
      id: 'part-hub',
      catalogId: 'prime-hub',
      name: 'SPIKE Prime Hub',
      positionMm: [0, 48, 6],
      rotationDeg: [0, 0, 0],
      color: '#facc15',
      massGrams: 205,
      role: 'none',
    },
    {
      id: 'part-motor-left',
      catalogId: 'medium-motor',
      name: 'Left Angular Drive Motor (Port A)',
      positionMm: [-32, 28, 0],
      rotationDeg: [0, 0, 0],
      color: '#009fb7',
      massGrams: 76,
      port: 'A',
      direction: 'COUNTERCLOCKWISE',
      role: 'left-drive',
    },
    {
      id: 'part-motor-right',
      catalogId: 'medium-motor',
      name: 'Right Angular Drive Motor (Port B)',
      positionMm: [32, 28, 0],
      rotationDeg: [0, 0, 0],
      color: '#009fb7',
      massGrams: 76,
      port: 'B',
      direction: 'CLOCKWISE',
      role: 'right-drive',
    },
    {
      id: 'part-wheel-left',
      catalogId: 'wheel-56mm',
      name: 'Left Spoked Wheel 56mm',
      positionMm: [-60, 28, 0],
      rotationDeg: [0, 0, 0],
      color: '#18181b',
      massGrams: 24,
      role: 'none',
    },
    {
      id: 'part-wheel-right',
      catalogId: 'wheel-56mm',
      name: 'Right Spoked Wheel 56mm',
      positionMm: [60, 28, 0],
      rotationDeg: [0, 0, 0],
      color: '#18181b',
      massGrams: 24,
      role: 'none',
    },
    {
      id: 'part-caster-rear',
      catalogId: 'caster-ball',
      name: 'Rear Steel Caster Pivot',
      positionMm: [0, 12, 48],
      rotationDeg: [0, 0, 0],
      color: '#009fb7',
      massGrams: 35,
      role: 'none',
    },
    {
      id: 'part-motor-front-att',
      catalogId: 'large-motor',
      name: 'Front Forklift Motor (Port C)',
      positionMm: [0, 32, -40],
      rotationDeg: [0, 0, 0],
      color: '#009fb7',
      massGrams: 105,
      port: 'C',
      direction: 'CLOCKWISE',
      role: 'attachment-motor',
    },
    {
      id: 'part-motor-aux-att',
      catalogId: 'medium-motor',
      name: 'Top Mechanism Motor (Port D)',
      positionMm: [0, 72, -32],
      rotationDeg: [0, 0, 0],
      color: '#d946ef',
      massGrams: 76,
      port: 'D',
      direction: 'CLOCKWISE',
      role: 'attachment-motor',
    },
    {
      id: 'part-fork-arm',
      catalogId: 'fork-arm',
      name: 'Motorized Attachment Fork',
      positionMm: [0, 16, -88],
      rotationDeg: [0, 0, 0],
      color: '#f59e0b',
      massGrams: 34,
      role: 'none',
    },
    {
      id: 'part-color-left',
      catalogId: 'color-sensor',
      name: 'Left Front Color Sensor (Port E)',
      positionMm: [-24, 16, -56],
      rotationDeg: [0, 0, 0],
      color: '#f8fafc',
      massGrams: 22,
      port: 'E',
      role: 'color-sensor',
    },
    {
      id: 'part-color-right',
      catalogId: 'color-sensor',
      name: 'Right Front Color Sensor (Port F)',
      positionMm: [24, 16, -56],
      rotationDeg: [0, 0, 0],
      color: '#f8fafc',
      massGrams: 22,
      port: 'F',
      role: 'color-sensor',
    },
    {
      id: 'part-ultrasonic',
      catalogId: 'ultrasonic-sensor',
      name: 'Ultrasonic Distance Sensor',
      positionMm: [0, 56, -64],
      rotationDeg: [0, 0, 0],
      color: '#f8fafc',
      massGrams: 28,
      role: 'distance-sensor',
    },
    {
      id: 'part-rail-left',
      catalogId: 'beam-15m',
      name: 'Left Technic Rail 15M',
      positionMm: [-72, 24, -8],
      rotationDeg: [0, 0, 0],
      color: '#facc15',
      massGrams: 10.5,
      role: 'none',
    },
    {
      id: 'part-rail-right',
      catalogId: 'beam-15m',
      name: 'Right Technic Rail 15M',
      positionMm: [72, 24, -8],
      rotationDeg: [0, 0, 0],
      color: '#facc15',
      massGrams: 10.5,
      role: 'none',
    },
  ];

  return {
    id: 'robot-spike-box-v2',
    name: 'SPIKE Prime Studio Competition Robot',
    spawnPositionMm,
    spawnHeadingDeg,
    parts,
    specs: computeRobotSpecs(parts),
  };
}

export function createStarterScripts(isFll = false): PythonScriptFile[] {
  const now = Date.now();
  const mainCode = isFll
    ? `from pybricks.hubs import PrimeHub
from pybricks.pupdevices import Motor, ColorSensor
from pybricks.parameters import Port, Direction, Color, Stop
from pybricks.robotics import DriveBase
from pybricks.tools import wait

hub = PrimeHub()
left_motor = Motor(Port.A, Direction.COUNTERCLOCKWISE)
right_motor = Motor(Port.B, Direction.CLOCKWISE)
fork_motor = Motor(Port.C)
left_sensor = ColorSensor(Port.E)
right_sensor = ColorSensor(Port.F)

robot = DriveBase(left_motor, right_motor, wheel_diameter=56, axle_track=120)
robot.settings(straight_speed=320, straight_acceleration=600, turn_rate=180, turn_acceleration=500)
robot.use_gyro(True)

hub.light.on(Color.CYAN)
hub.speaker.beep(660, 120)
print("Starting FLL BIOGLOW Run 1...")

fork_motor.run_target(400, 0)
robot.straight(440)
robot.turn(-90)
robot.straight(620)

fork_motor.run_angle(500, 55)
robot.turn(90)
robot.straight(520)

fork_motor.run_angle(500, -55)
hub.light.on(Color.GREEN)
hub.speaker.beep(880, 200)
wait(200)

robot.straight(-280)
robot.stop()
print("Run 1 Complete! Final Heading:", round(hub.imu.heading(), 1), "deg")
`
    : `from pybricks.hubs import PrimeHub
from pybricks.pupdevices import Motor, ColorSensor
from pybricks.parameters import Port, Direction, Color, Stop
from pybricks.robotics import DriveBase
from pybricks.tools import wait

# Robotics for Bulgaria 2026/2027 — Run 1: Humanitarian Aid & Maca Rescue
hub = PrimeHub()
left_motor = Motor(Port.A, Direction.COUNTERCLOCKWISE)
right_motor = Motor(Port.B, Direction.CLOCKWISE)
fork_motor = Motor(Port.C)
left_sensor = ColorSensor(Port.E)
right_sensor = ColorSensor(Port.F)

robot = DriveBase(left_motor, right_motor, wheel_diameter=56, axle_track=120)
robot.settings(straight_speed=270, straight_acceleration=520, turn_rate=150, turn_acceleration=420)
robot.use_gyro(True)

hub.light.on(Color.CYAN)
hub.speaker.beep(660, 100)
print("Launching from START -> Zone 5 Humanitarian Container & Zone 3 Tree...")

# 1. Exit black START arc onto the competition field toward Zone 5 SAP Cup
fork_motor.run_target(450, 15)
robot.straight(490)
print("Left sensor reflection:", left_sensor.reflection(), "% | Color:", left_sensor.color())

# 2. Turn Northeast toward Zone 3 (The Tree & Maca at X=910, Z=430)
robot.turn(-32)
fork_motor.run_target(500, 55)
robot.straight(310)

# 3. Gently stop 45-55mm in front of The Tree (+10 pts end-of-match proximity!)
hub.light.on(Color.GREEN)
hub.speaker.beep(880, 180)
robot.stop()
print("Parked cleanly near Tree! Heading:", round(hub.imu.heading(), 1), "deg")
`;

  const pidFollowerCode = `from pybricks.hubs import PrimeHub
from pybricks.pupdevices import Motor, ColorSensor
from pybricks.parameters import Port, Direction, Color
from pybricks.robotics import DriveBase
from pybricks.tools import wait, StopWatch

# Official Mat Optical PID Line Follower
hub = PrimeHub()
left_motor = Motor(Port.A, Direction.COUNTERCLOCKWISE)
right_motor = Motor(Port.B, Direction.CLOCKWISE)
line_sensor = ColorSensor(Port.E)
right_sensor = ColorSensor(Port.F)

robot = DriveBase(left_motor, right_motor, wheel_diameter=56, axle_track=120)
timer = StopWatch()

# Drive across the black START zone white border onto the main black track
hub.light.on(Color.YELLOW)
robot.use_gyro(True)
robot.straight(155)
robot.use_gyro(False)

TARGET_REFLECTION = 46.0
KP = 1.45
KI = 0.003
KD = 0.52
BASE_SPEED = 155

integral = 0.0
last_error = 0.0
timer.reset()

print("Tracking black line on /mats/robotics-bg-2026.jpg ...")

while timer.time() < 6500:
    refl = line_sensor.reflection()
    error = refl - TARGET_REFLECTION
    integral = max(-220.0, min(220.0, integral + error))
    derivative = error - last_error
    last_error = error

    turn_rate = KP * error + KI * integral + KD * derivative
    robot.drive(BASE_SPEED, turn_rate)
    wait(10)

robot.stop()
hub.light.on(Color.GREEN)
hub.speaker.beep(784, 160)
print("Line follow finished! Final pos reflection:", line_sensor.reflection(), "%")
`;

  const cameraStageCode = `from pybricks.hubs import PrimeHub
from pybricks.pupdevices import Motor
from pybricks.parameters import Port, Direction, Color
from pybricks.robotics import DriveBase
from pybricks.tools import wait

# Zone 9 Camera & Zone 1 Recycling Strategy Template
hub = PrimeHub()
left = Motor(Port.A, Direction.COUNTERCLOCKWISE)
right = Motor(Port.B, Direction.CLOCKWISE)
fork = Motor(Port.C)
robot = DriveBase(left, right, wheel_diameter=56, axle_track=120)
robot.use_gyro(True)

hub.light.on(Color.MAGENTA)
print("Navigating north toward Zone 1 Recycling Flowers...")
robot.turn(-72)
robot.straight(330)
fork.run_angle(500, 45)
wait(200)
robot.turn(-95)
robot.straight(135)
fork.run_angle(500, -45)
robot.straight(-90)
robot.stop()
hub.speaker.beep(880, 150)
`;

  return [
    { id: 'script-main', name: 'main_mission.py', code: mainCode, updatedAt: now },
    { id: 'script-pid', name: 'pid_line_follower.py', code: pidFollowerCode, updatedAt: now },
    { id: 'script-recycle', name: 'recycling_run.py', code: cameraStageCode, updatedAt: now },
  ];
}

export function defaultRunPresets(): RunPreset[] {
  const now = Date.now();
  const base = (id: string, name: string, cargo: RunPreset['cargo']): RunPreset => ({
    id,
    name,
    spawnPositionMm: [130, 130],
    spawnHeadingDeg: -14,
    attachmentIds: ['att-default-fork'],
    cargo,
    scriptId: 'script-main',
    createdAt: now,
  });
  return [
    base('run-preset-1', 'Run 1: Recycling + Sponge', {
      'rfb-waste-red': 'base',
      'rfb-waste-green': 'base',
      'rfb-waste-blue': 'base',
      'lego-flower-1': 'base',
    }),
    base('run-preset-2', 'Run 2: Humanitarian Aid + Camera', {
      'rfb-aid-4': 'hopper',
      'rfb-aid-5': 'hopper',
      'rfb-book-v': 'base',
    }),
    base('run-preset-3', 'Run 3: New Park + Rest under Tree', {
      'lego-flower-2': 'gripper',
      'lego-bush-1': 'hopper',
      'lego-tree-1': 'hopper',
    }),
  ];
}

export function createRoboticsForBulgariaProject(customName?: string): CompetitionProject {
  const now = Date.now();
  const id = `proj-rfb-${now}-${Math.random().toString(36).slice(2, 6)}`;
  // 152 x 176 mm chassis: its far corner must stay inside the 312 mm START arc.
  const robot = createDefaultSpikeRobot([130, 130], -14);
  const scripts = createStarterScripts(false);

  return {
    id,
    name: customName || 'Robotics for Bulgaria 2026/2027 (1400×700 mm)',
    templateId: 'rfb-2026',
    description:
      'Official 1400 × 700 mm mat (/mats/robotics-bg-2026.jpg), 50 mm birch walls, 2:00 timer, and all 8 pre-built official missions.',
    createdAt: now,
    updatedAt: now,
    table: {
      widthMm: 1400,
      depthMm: 700,
      wallHeightMm: 50,
      wallThicknessMm: 18,
      matchDurationSec: 120,
      dualLaunchAreas: false,
      showGridOverlay: false,
      gridStepMm: 100,
      matDataUrl: '/mats/robotics-bg-2026.jpg',
      matFitMode: 'stretch',
      matRotationDeg: 0,
      matMarginXMm: 0,
      matMarginZMm: 0,
    },
    missionModels: buildOfficialRoboticsBgMissions(),
    scoringZones: buildRfbScoringZones(),
    layoutVersion: RFB_LAYOUT_VERSION,
    robots: [robot],
    activeRobotId: robot.id,
    scripts,
    activeScriptId: scripts[0].id,
    waypoints: [],
    assets: {},
    attachments: defaultAttachments(),
    runPresets: defaultRunPresets(),
  };
}

export function createFllBioGlowProject(customName?: string): CompetitionProject {
  const now = Date.now();
  const id = `proj-fll-${now}-${Math.random().toString(36).slice(2, 6)}`;
  const robot = createDefaultSpikeRobot([210, 220], 0);
  const scripts = createStarterScripts(true);

  return {
    id,
    name: customName || 'FIRST LEGO League – BIOGLOW (2362×1143 mm)',
    templateId: 'fll-bioglow',
    description:
      'Standard FLL competition table (93 × 45 in / 2362 × 1143 mm), 77 mm birch walls, 2:30 match timer & dual launch areas.',
    createdAt: now,
    updatedAt: now,
    table: {
      widthMm: 2362,
      depthMm: 1143,
      wallHeightMm: 77,
      wallThicknessMm: 38,
      matchDurationSec: 150,
      dualLaunchAreas: true,
      showGridOverlay: false,
      gridStepMm: 100,
      matDataUrl: generateFllBioGlowMat(),
      matFitMode: 'stretch',
      matRotationDeg: 0,
      matMarginXMm: 0,
      matMarginZMm: 0,
    },
    missionModels: [
      {
        id: 'fll-specimen-1',
        name: 'Bioluminescent Plankton Sample',
        kind: 'cylinder',
        positionMm: [625, 30, 560],
        rotationDeg: [0, 0, 0],
        initialPositionMm: [625, 30, 560],
        initialRotationDeg: [0, 0, 0],
        dimensionsMm: [48, 60, 48],
        scale: 1,
        color: '#22d3ee',
        massGrams: 30,
        friction: 0.45,
        restitution: 0.1,
        physicsMode: 'dynamic',
        colliderType: 'cylinder',
        locked: false,
      },
      {
        id: 'fll-coral-nursery',
        name: 'M04 Coral Reef Activator',
        kind: 'bioglow-coral',
        positionMm: [1181, 0, 571],
        rotationDeg: [0, 0, 0],
        initialPositionMm: [1181, 0, 571],
        initialRotationDeg: [0, 0, 0],
        dimensionsMm: [140, 95, 110],
        scale: 1,
        color: '#ec4899',
        massGrams: 60,
        friction: 0.5,
        restitution: 0.15,
        physicsMode: 'articulated',
        colliderType: 'box',
        articulation: {
          jointType: 'hinge',
          axis: 'x',
          minLimit: -55,
          maxLimit: 55,
        },
        locked: false,
      },
      {
        id: 'fll-trench-cube',
        name: 'Deep Sea Mineral Core',
        kind: 'cargo-cube',
        positionMm: [1735, 24, 580],
        rotationDeg: [0, 0, 0],
        initialPositionMm: [1735, 24, 580],
        initialRotationDeg: [0, 0, 0],
        dimensionsMm: [48, 48, 48],
        scale: 1,
        color: '#a855f7',
        massGrams: 40,
        friction: 0.45,
        restitution: 0.1,
        physicsMode: 'dynamic',
        colliderType: 'box',
        locked: false,
      },
      {
        id: 'fll-research-ramp',
        name: 'Submersible Dock Ramp',
        kind: 'ramp',
        positionMm: [1181, 0, 220],
        rotationDeg: [0, 0, 0],
        initialPositionMm: [1181, 0, 220],
        initialRotationDeg: [0, 0, 0],
        dimensionsMm: [220, 42, 130],
        scale: 1,
        color: '#0284c7',
        massGrams: 250,
        friction: 0.7,
        restitution: 0.05,
        physicsMode: 'static',
        colliderType: 'trimesh',
        locked: true,
      },
    ],
    scoringZones: [
      {
        id: 'fll-left-launch',
        name: 'Left Home / Launch Area',
        role: 'launch',
        shape: 'circle',
        centerMm: [180, 180],
        sizeMm: [420, 420],
        color: '#2563eb',
        rules: [
          {
            id: 'fll-return-left',
            description: 'Equipment returned to Left Launch (+10 pts)',
            triggerType: 'robot_in_zone',
            points: 10,
          },
        ],
      },
      {
        id: 'fll-bioreactor-zone',
        name: 'Bio-Reactor Chamber (Green)',
        role: 'delivery',
        shape: 'rect',
        centerMm: [1181, 1000],
        sizeMm: [242, 160],
        color: '#16a34a',
        rules: [
          {
            id: 'fll-reactor-delivery',
            description: 'Sample delivered to Bio-Reactor (+30 pts)',
            triggerType: 'any_cargo_in_zone',
            points: 30,
          },
        ],
      },
      {
        id: 'fll-specimen-zone',
        name: 'Luminescent Lab (Yellow)',
        role: 'delivery',
        shape: 'rect',
        centerMm: [625, 965],
        sizeMm: [210, 150],
        color: '#eab308',
        rules: [
          {
            id: 'fll-specimen-score',
            description: 'Plankton Sample in Luminescent Lab (+20 pts)',
            triggerType: 'object_in_zone',
            targetModelId: 'fll-specimen-1',
            points: 20,
          },
        ],
      },
      {
        id: 'fll-trench-zone',
        name: 'Deep Trench Research Station (Blue)',
        role: 'delivery',
        shape: 'rect',
        centerMm: [1735, 965],
        sizeMm: [210, 150],
        color: '#2563eb',
        rules: [
          {
            id: 'fll-trench-score',
            description: 'Mineral Core in Deep Trench Station (+25 pts)',
            triggerType: 'object_in_zone',
            targetModelId: 'fll-trench-cube',
            points: 25,
          },
        ],
      },
    ],
    robots: [robot],
    activeRobotId: robot.id,
    scripts,
    activeScriptId: scripts[0].id,
    waypoints: [],
    assets: {},
    attachments: defaultAttachments(),
    runPresets: defaultRunPresets(),
  };
}

export function createBlankCustomProject(
  customName = 'Custom Robotics Field',
  widthMm = 1600,
  depthMm = 900,
  wallHeightMm = 50,
  matchDurationSec = 120
): CompetitionProject {
  const now = Date.now();
  const id = `proj-custom-${now}-${Math.random().toString(36).slice(2, 6)}`;
  const robot = createDefaultSpikeRobot([160, 160], 0);
  const scripts = createStarterScripts(false);

  return {
    id,
    name: customName,
    templateId: 'custom',
    description: `Custom ${widthMm} × ${depthMm} mm robotics table with ${wallHeightMm} mm border walls.`,
    createdAt: now,
    updatedAt: now,
    table: {
      widthMm,
      depthMm,
      wallHeightMm,
      wallThicknessMm: 18,
      matchDurationSec,
      dualLaunchAreas: false,
      showGridOverlay: true,
      gridStepMm: 100,
      matDataUrl: generateCustomBlankMat(widthMm, depthMm),
      matFitMode: 'fit',
      matRotationDeg: 0,
      matMarginXMm: 0,
      matMarginZMm: 0,
    },
    missionModels: [],
    scoringZones: [
      {
        id: 'custom-launch',
        name: 'Launch Base',
        role: 'launch',
        shape: 'rect',
        centerMm: [145, 145],
        sizeMm: [280, 280],
        color: '#0ea5e9',
        rules: [],
      },
    ],
    robots: [robot],
    activeRobotId: robot.id,
    scripts,
    activeScriptId: scripts[0].id,
    waypoints: [],
    assets: {},
    attachments: defaultAttachments(),
    runPresets: defaultRunPresets(),
  };
}
