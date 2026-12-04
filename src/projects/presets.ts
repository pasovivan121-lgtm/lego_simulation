import { computeRobotSpecs } from '../builder/partCatalog';
import { generateCustomBlankMat } from './defaultMats';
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
import {
  buildFllBioglowMissionModels,
  fllBioglowAssets,
  FLL_BIOGLOW_LAYOUT_VERSION,
  FLL_BIOGLOW_MAT_URL,
} from './fllBioglowModels';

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
    // ---------- RIGID TECHNIC CHASSIS (8 mm pitch: 15M rails, 9M cross beams) ----------
    {
      id: 'part-rail-left',
      catalogId: 'beam-15m',
      name: 'Left 15M Chassis Rail',
      positionMm: [-32, 24, -4],
      rotationDeg: [0, 0, 0],
      color: '#ef4444',
      massGrams: 10.4,
      role: 'none',
    },
    {
      id: 'part-rail-right',
      catalogId: 'beam-15m',
      name: 'Right 15M Chassis Rail',
      positionMm: [32, 24, -4],
      rotationDeg: [0, 0, 0],
      color: '#ef4444',
      massGrams: 10.4,
      role: 'none',
    },
    {
      id: 'part-cross-front',
      catalogId: 'beam-9m',
      name: 'Front 9M Cross Beam',
      positionMm: [0, 24, -58],
      rotationDeg: [0, 90, 0],
      color: '#f97316',
      massGrams: 6,
      role: 'none',
    },
    {
      id: 'part-cross-rear',
      catalogId: 'beam-9m',
      name: 'Rear 9M Cross Beam',
      positionMm: [0, 24, 48],
      rotationDeg: [0, 90, 0],
      color: '#f97316',
      massGrams: 6,
      role: 'none',
    },
    {
      id: 'part-frame-core',
      catalogId: 'frame-7x11',
      name: '7×11 Technic Frame (Rigid Core)',
      positionMm: [0, 20, -6],
      rotationDeg: [0, 0, 0],
      color: '#06b6d4',
      massGrams: 19,
      role: 'none',
    },
    {
      id: 'part-brace-left',
      catalogId: 'beam-l-3x5',
      name: 'Left L 3×5 Corner Brace',
      positionMm: [-32, 14, -58],
      rotationDeg: [0, 0, 0],
      color: '#f59e0b',
      massGrams: 4.4,
      role: 'none',
    },
    {
      id: 'part-brace-right',
      catalogId: 'beam-l-3x5',
      name: 'Right L 3×5 Corner Brace',
      positionMm: [32, 14, -58],
      rotationDeg: [0, 180, 0],
      color: '#f59e0b',
      massGrams: 4.4,
      role: 'none',
    },

    // ---------- PINS THAT HOLD THE FRAME TOGETHER ----------
    {
      id: 'part-pin-fl',
      catalogId: 'pin-3l-blue',
      name: 'Blue 3L Pin (Front Left)',
      positionMm: [-36, 24, -50],
      rotationDeg: [0, 0, 90],
      color: '#2563eb',
      massGrams: 0.7,
      role: 'none',
    },
    {
      id: 'part-pin-fr',
      catalogId: 'pin-3l-blue',
      name: 'Blue 3L Pin (Front Right)',
      positionMm: [36, 24, -50],
      rotationDeg: [0, 0, 90],
      color: '#2563eb',
      massGrams: 0.7,
      role: 'none',
    },
    {
      id: 'part-pin-rl',
      catalogId: 'pin-3l-blue',
      name: 'Blue 3L Pin (Rear Left)',
      positionMm: [-36, 24, 40],
      rotationDeg: [0, 0, 90],
      color: '#2563eb',
      massGrams: 0.7,
      role: 'none',
    },
    {
      id: 'part-pin-rr',
      catalogId: 'pin-3l-blue',
      name: 'Blue 3L Pin (Rear Right)',
      positionMm: [36, 24, 40],
      rotationDeg: [0, 0, 90],
      color: '#2563eb',
      massGrams: 0.7,
      role: 'none',
    },
    {
      id: 'part-pin-hub-1',
      catalogId: 'pin-2m',
      name: 'Black Friction Pin (Hub Front)',
      positionMm: [-16, 20, -34],
      rotationDeg: [0, 0, 0],
      color: '#18181b',
      massGrams: 0.5,
      role: 'none',
    },
    {
      id: 'part-pin-hub-2',
      catalogId: 'pin-2m',
      name: 'Black Friction Pin (Hub Rear)',
      positionMm: [16, 20, -34],
      rotationDeg: [0, 0, 0],
      color: '#18181b',
      massGrams: 0.5,
      role: 'none',
    },

    // ---------- SPIKE PRIME ELECTRONICS ----------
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
      positionMm: [-20, 28, 0],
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
      positionMm: [20, 28, 0],
      rotationDeg: [0, 0, 0],
      color: '#009fb7',
      massGrams: 76,
      port: 'B',
      direction: 'CLOCKWISE',
      role: 'right-drive',
    },
    {
      id: 'part-motor-fork',
      catalogId: 'large-motor',
      name: 'Front Attachment Motor (Port C)',
      positionMm: [0, 32, -40],
      rotationDeg: [0, 0, 0],
      color: '#009fb7',
      massGrams: 105,
      port: 'C',
      direction: 'CLOCKWISE',
      role: 'attachment-motor',
    },
    {
      id: 'part-motor-aux',
      catalogId: 'medium-motor',
      name: 'Auxiliary Mechanism Motor (Port D)',
      positionMm: [0, 70, 0],
      rotationDeg: [0, 0, 0],
      color: '#009fb7',
      massGrams: 76,
      port: 'D',
      direction: 'CLOCKWISE',
      role: 'attachment-motor',
    },
    {
      id: 'part-color-left',
      catalogId: 'color-sensor',
      name: 'Left Front Color Sensor (Port E)',
      positionMm: [-24, 16, -62],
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
      positionMm: [24, 16, -62],
      rotationDeg: [0, 0, 0],
      color: '#f8fafc',
      massGrams: 22,
      port: 'F',
      role: 'color-sensor',
    },

    // ---------- DRIVETRAIN: WHEELS, AXLES, BUSHINGS, GEAR PAIR ----------
    {
      id: 'part-wheel-left',
      catalogId: 'wheel-56mm',
      name: 'Left SPIKE Wheel 56×28',
      positionMm: [-64, 28, 0],
      rotationDeg: [0, 0, 0],
      color: '#18181b',
      massGrams: 26,
      role: 'none',
    },
    {
      id: 'part-wheel-right',
      catalogId: 'wheel-56mm',
      name: 'Right SPIKE Wheel 56×28',
      positionMm: [64, 28, 0],
      rotationDeg: [0, 0, 0],
      color: '#18181b',
      massGrams: 26,
      role: 'none',
    },
    {
      id: 'part-axle-left',
      catalogId: 'axle-6m',
      name: 'Left Wheel Cross Axle 6L',
      positionMm: [-42, 28, 0],
      rotationDeg: [0, 0, 90],
      color: '#dc2626',
      massGrams: 2.1,
      role: 'none',
    },
    {
      id: 'part-axle-right',
      catalogId: 'axle-6m',
      name: 'Right Wheel Cross Axle 6L',
      positionMm: [42, 28, 0],
      rotationDeg: [0, 0, 90],
      color: '#dc2626',
      massGrams: 2.1,
      role: 'none',
    },
    {
      id: 'part-bush-left',
      catalogId: 'bushing-full',
      name: 'Left Axle Bushing',
      positionMm: [-53, 28, 0],
      rotationDeg: [0, 0, 90],
      color: '#a1a1aa',
      massGrams: 0.4,
      role: 'none',
    },
    {
      id: 'part-bush-right',
      catalogId: 'bushing-full',
      name: 'Right Axle Bushing',
      positionMm: [53, 28, 0],
      rotationDeg: [0, 0, 90],
      color: '#a1a1aa',
      massGrams: 0.4,
      role: 'none',
    },
    {
      id: 'part-gear-12t',
      catalogId: 'gear-12t',
      name: '12T Bevel Gear (Fork Drive)',
      positionMm: [-16, 32, -58],
      rotationDeg: [0, 0, 90],
      color: '#d4d4d8',
      massGrams: 2.4,
      role: 'none',
    },
    {
      id: 'part-gear-20t',
      catalogId: 'gear-20t',
      name: '20T Bevel Gear (Meshes 12T)',
      positionMm: [-16, 32, -38],
      rotationDeg: [0, 0, 90],
      color: '#d4d4d8',
      massGrams: 4.6,
      role: 'none',
    },
    {
      id: 'part-axle-gear-1',
      catalogId: 'axle-4m',
      name: 'Fork Drive Cross Axle 4L',
      positionMm: [-16, 32, -58],
      rotationDeg: [0, 0, 90],
      color: '#18181b',
      massGrams: 1.5,
      role: 'none',
    },
    {
      id: 'part-axle-gear-2',
      catalogId: 'axle-4m',
      name: 'Lift Cross Axle 4L',
      positionMm: [-16, 32, -38],
      rotationDeg: [0, 0, 90],
      color: '#18181b',
      massGrams: 1.5,
      role: 'none',
    },
    {
      id: 'part-caster-rear',
      catalogId: 'caster-ball',
      name: 'Rear Ball Caster',
      positionMm: [0, 12, 60],
      rotationDeg: [0, 0, 0],
      color: '#009fb7',
      massGrams: 32,
      role: 'none',
    },
    {
      id: 'part-bumper-front',
      catalogId: 'beam-9m',
      name: 'Front 9M Bumper Beam',
      positionMm: [0, 12, -70],
      rotationDeg: [0, 90, 0],
      color: '#f97316',
      massGrams: 6,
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

  const header = `from pybricks.hubs import PrimeHub
from pybricks.pupdevices import Motor, ColorSensor
from pybricks.parameters import Port, Direction, Color
from pybricks.robotics import DriveBase
from pybricks.tools import wait

hub = PrimeHub()
left_motor = Motor(Port.A, Direction.COUNTERCLOCKWISE)
right_motor = Motor(Port.B, Direction.CLOCKWISE)
fork_motor = Motor(Port.C)
aux_motor = Motor(Port.D)
left_cs = ColorSensor(Port.E)
right_cs = ColorSensor(Port.F)

robot = DriveBase(left_motor, right_motor, wheel_diameter=56, axle_track=128)
robot.settings(straight_speed=300, straight_acceleration=600, turn_rate=170, turn_acceleration=480)

# Odometry + gyro is the ONLY navigation source. No distance sensors exist on
# this robot: heading comes from hub.imu, position from the DriveBase encoders.
robot.use_gyro(True)

BLACK = 16
EDGE = 45
WHITE = 85


def both_on_black(slack=6):
    return left_cs.reflection() <= BLACK + slack and right_cs.reflection() <= BLACK + slack


def square_on_line(speed=150, limit=260):
    """Drive until both colour sensors sit on the black line: the robot is square."""
    for _ in range(limit):
        if both_on_black():
            break
        l = left_cs.reflection()
        r = right_cs.reflection()
        robot.drive(speed, (l - r) * 1.1)
        wait(10)
    robot.stop()


def follow_line(cycles, speed=180, kp=1.5, kd=0.55, target=EDGE):
    """Dual-sensor PID line follower: error is left minus right reflection."""
    last = 0.0
    for _ in range(cycles):
        error = left_cs.reflection() - right_cs.reflection()
        derivative = error - last
        last = error
        robot.drive(speed, kp * error + kd * derivative)
        wait(10)
    robot.stop()


def drive_until_color(color, speed=170, limit=320):
    """Straight run that stops the moment both sensors see the target colour."""
    for _ in range(limit):
        if left_cs.color() == color and right_cs.color() == color:
            break
        robot.drive(speed, 0)
        wait(10)
    robot.stop()


print("Sensors: ColorSensor E/F + hub IMU gyro only")
`;

  const run1 = `${header}
# ============================================================
# RUN 1 - Humanitarian Aid cubes and the SAP container
# ============================================================
${isFll ? '# FLL BIOGLOW table (2362 x 1143 mm)' : '# Robotics for Bulgaria 2026/2027 (1400 x 700 mm)'}
hub.light.on(Color.CYAN)
hub.speaker.beep(660, 120)

# Line-square against the black border of the START arc, then reset odometry
square_on_line()
robot.straight(40)

# Leg 1: PID along the line toward the aid cubes
follow_line(55)
robot.turn(-8)

# Leg 2: approach the SAP container, fork lowered to scoop height
fork_motor.run_target(420, 12)
robot.straight(240)

# Leg 3: lift the cube into the cup
fork_motor.run_angle(500, 55)
wait(120)
robot.straight(120)
fork_motor.run_angle(480, -40)

# Leg 4: reverse out on the line and park in the base
robot.straight(-150)
robot.turn(96)
follow_line(40)
robot.straight(-90)
robot.stop()

hub.light.on(Color.GREEN)
hub.speaker.beep(880, 180)
print("Run 1 complete. Heading:", hub.imu.heading(), "deg | Left:", left_cs.reflection(), "%")
`;

  const run2 = `${header}
# ============================================================
# RUN 2 - Recycling flowers, sorted by colour
# ============================================================
hub.light.on(Color.YELLOW)

# Square on the border line first so every later turn is gyro-accurate
square_on_line()
robot.straight(30)

# Approach the three flower circles (blue / red / green, top-left of the mat)
robot.turn(-14)
follow_line(48)

# Read the colour of the token in front of the forks
print("Token color:", left_cs.color(), "RGB:", left_cs.rgb())
if left_cs.color() == Color.BLUE:
    robot.turn(18)
elif left_cs.color() == Color.RED:
    robot.turn(4)
else:
    robot.turn(-10)

# Push the token into its matching recycling square
fork_motor.run_angle(360, 20)
robot.straight(170)
fork_motor.run_angle(360, -20)
robot.straight(-120)

# Return to the black line and follow it home
robot.turn(150)
square_on_line(150)
follow_line(35)
robot.straight(-110)
robot.stop()

hub.light.on(Color.GREEN)
hub.speaker.beep(784, 160)
print("Run 2 complete. Heading:", hub.imu.heading(), "deg")
`;

  const run3 = `${header}
# ============================================================
# RUN 3 - Library books, alphabetically squared on the shelf
# ============================================================
hub.light.on(Color.MAGENTA)

square_on_line()
robot.straight(50)

# Cross the mat on the line, then line-square against the library shelf edge
follow_line(38)
robot.turn(90)
follow_line(30)
square_on_line(140)

# Slide the book into the shelf, then back out without disturbing it
fork_motor.run_target(400, 0)
robot.straight(150)
fork_motor.run_angle(420, 35)
wait(120)
robot.straight(-60)

# Gyro turn back onto the main line and return to base
robot.turn(-88)
square_on_line(150)
follow_line(30)
robot.straight(-120)
robot.stop()

hub.light.on(Color.GREEN)
hub.speaker.beep(698, 170)
print("Run 3 complete. Heading:", hub.imu.heading(), "deg | Tokens:", left_cs.color())
`;

  const run4 = `${header}
# ============================================================
# RUN 4 - Camera, Sharo and the New Park finish
# ============================================================
hub.light.on(Color.ORANGE)

square_on_line()
robot.straight(60)

# Long diagonal run: PID keeps the two sensors straddling the black line
follow_line(70, 200)
robot.turn(-40)
robot.straight(210)

# Rotate the camera tape roll with the sweeper arm
aux_motor.run_angle(500, 180)
wait(120)
aux_motor.run_angle(500, -180)

# Drop into the New Park zone and stop inside the outline
robot.turn(35)
follow_line(26)
robot.straight(90)
robot.stop()

hub.light.on(Color.GREEN)
hub.speaker.beep(880, 220)
print("Run 4 complete. Heading:", hub.imu.heading(), "deg | Right:", right_cs.reflection(), "%")
`;

  return [
    { id: 'script-run1', name: 'run1_aid.py', code: run1, updatedAt: now },
    { id: 'script-run2', name: 'run2_recycling.py', code: run2, updatedAt: now },
    { id: 'script-run3', name: 'run3_library.py', code: run3, updatedAt: now },
    { id: 'script-run4', name: 'run4_park.py', code: run4, updatedAt: now },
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
      // Official printed BIOGLOW mat served from public/mats/fll-bioglow.png —
      // upright and unmirrored (Red/Yellow launch bottom-left, BIOGLOW bottom-right).
      matDataUrl: FLL_BIOGLOW_MAT_URL,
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
      // Permanently bundled BrickLink Studio `.io` mission models served from
      // /models/fll-bioglow/ — loaded automatically, never uploaded by hand.
      ...buildFllBioglowMissionModels(),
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
    assets: { ...fllBioglowAssets() },
    attachments: defaultAttachments(),
    runPresets: defaultRunPresets(),
    layoutVersion: FLL_BIOGLOW_LAYOUT_VERSION,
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
