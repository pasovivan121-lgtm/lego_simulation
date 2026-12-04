/**
 * DIY Electronics / Tinkercad sandbox types.
 *
 * This module is deliberately dependency-free so `projects/types.ts` can import
 * it without creating a cycle: the strict LEGO SPIKE competition mode and the
 * Arduino/ESP sandbox share one project schema.
 */

/** Top-level hardware playground: strict competition rules vs. free prototyping. */
export type HardwareMode = 'lego' | 'diy';

export type BoardId = 'arduino-uno' | 'arduino-nano' | 'esp8266' | 'esp32-s3';

export type PinCapability =
  | 'digital'
  | 'pwm'
  | 'analog'
  | 'i2c-sda'
  | 'i2c-scl'
  | 'power'
  | 'gnd';

export interface BoardPin {
  /** Stable pin id used in wiring + generated PRIMER code, e.g. `D9`, `GPIO12`. */
  id: string;
  /** Printable label on the physical board silkscreen. */
  label: string;
  caps: PinCapability[];
  /** ADC channel index when the pin can be read with `analogRead`. */
  analogChannel?: number;
}

export interface BoardDefinition {
  id: BoardId;
  name: string;
  mcu: string;
  /** Logic level, e.g. `5V logic` for the Uno or `3.3V logic` for the ESP32. */
  logic: string;
  badge?: string;
  /** Physical PCB size in millimetres (used by the 3D visual + collider). */
  sizeMm: [number, number, number];
  color: string;
  pins: BoardPin[];
  note: string;
}

export type DiyComponentKind =
  | 'tt-motor-l298n'
  | 'tt-motor-tb6612'
  | 'servo-sg90'
  | 'servo-mg996r'
  | 'stepper-nema17'
  | 'stepper-28byj48'
  | 'led'
  | 'buzzer'
  | 'hc-sr04'
  | 'tcrt5000'
  | 'tcrt5000-array'
  | 'tcs34725'
  | 'mpu6050'
  | 'vl53l0x'
  | 'limit-switch'
  | 'potentiometer';

export type ComponentCategory = 'Motor' | 'Sensor' | 'Output' | 'Input';

export interface ComponentRole {
  /** Role key used in `DiyComponentConfig.pins`, e.g. `in1`, `trig`, `sda`. */
  key: string;
  label: string;
  /** Cheapest capability that satisfies this role (auto-wiring picks a free pin). */
  want: PinCapability;
}

export interface ComponentDefinition {
  kind: DiyComponentKind;
  label: string;
  category: ComponentCategory;
  roles: ComponentRole[];
  description: string;
  color: string;
  sizeMm: [number, number, number];
  /** What the Rapier3D bridge does with it (shown in the wiring inspector). */
  physics: string;
  /** Simulated I²C address, when the part is an I²C device. */
  i2cAddress?: number;
}

/** Where a DIY part is bolted: robot deck or the bench beside the field. */
export type DiyMount = 'robot-top' | 'robot-left' | 'robot-right' | 'bench';

export interface DiyComponentConfig {
  id: string;
  kind: DiyComponentKind;
  name: string;
  /** role key -> board pin id */
  pins: Record<string, string>;
  mount: DiyMount;
  /** Robot-local (or bench) offset in millimetres. */
  offsetMm: [number, number, number];
  rotationDeg: number;
  /** Manual parameters (potentiometer wiper, servo horn limits...). */
  params?: Record<string, number>;
}

/** A Tinkercad chassis/enclosure imported as a compressed binary asset. */
export interface TinkercadChassisConfig {
  assetId: string;
  name: string;
  /** Uniform scale in percent (100 = model as authored). */
  scalePct: number;
  offsetMm: [number, number, number];
  rotationDeg: number;
  /** Generated Rapier3D collider: box or convex hull of the bounding volume. */
  collider: 'box' | 'convex-hull';
  /** Measured bounding box, in millimetres (used for the collider). */
  dimensionsMm: [number, number, number];
  format: 'glb' | 'gltf' | 'stl';
}

export type SketLanguage = 'arduino' | 'micropython';

export interface ElectronicsConfig {
  boardId: BoardId;
  components: DiyComponentConfig[];
  chassis: TinkercadChassisConfig | null;
  language: SketLanguage;
  arduinoSketch: string;
  micropythonSketch: string;
  /** Show the 360° VL53L0X scan rays in the 3D scene. */
  lidar3d: boolean;
}

export interface PinConflict {
  pin: string;
  owners: string[];
}

export interface PinStateRow {
  pin: string;
  label: string;
  mode: 'INPUT' | 'OUTPUT' | 'INPUT_PULLUP' | 'PWM' | 'unused';
  value: number;
  pwmPercent: number;
  source: string;
}
