import { DiyComponentConfig, ElectronicsConfig, PinStateRow } from './hardwareTypes';
import { getBoard } from './boards';
import { getComponentDef } from './parts';
import { compileArduino, compileMicroPython, executeSketch } from './codeRunners';
import {
  castRayMm,
  lidarScanMm,
  localToFieldMm,
  nearestObstacleMm,
  robotPoseMm,
  sampleMatAt,
} from './sensors';
import { useProjectStore } from '../projects/useProjectStore';
import { sharedPhysics } from '../physics/sharedWorld';
import { LegoPort } from '../projects/types';

interface PinRuntimeState {
  mode: 'INPUT' | 'OUTPUT' | 'INPUT_PULLUP';
  digital: number;
  pwm: number;
}

export interface SerialLine {
  t: string;
  text: string;
}

export interface ElectronicsSnapshot {
  running: boolean;
  serial: SerialLine[];
  pins: PinStateRow[];
  readings: Record<string, number>;
  lidar: number[];
  driveSpeed: { left: number; right: number };
  servos: Record<string, number>;
  steppers: Record<string, number>;
  leds: Record<string, { on: boolean; brightness: number }>;
  buzzerHz: number;
  error: string | null;
  warnings: string[];
  compiledJs: string;
  elapsedMs: number;
}

const EMPTY_SNAPSHOT: ElectronicsSnapshot = {
  running: false,
  serial: [],
  pins: [],
  readings: {},
  lidar: [],
  driveSpeed: { left: 0, right: 0 },
  servos: {},
  steppers: {},
  leds: {},
  buzzerHz: 0,
  error: null,
  warnings: [],
  compiledJs: '',
  elapsedMs: 0,
};

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const round = (v: number, digits = 1) => Math.round(v * 10 ** digits) / 10 ** digits;

const DRIVE_PORTS: LegoPort[] = ['A', 'B'];

/**
 * Live hardware bridge for the DIY Electronics sandbox.
 *
 * One instance owns the pin state machine, samples the real Rapier3D field
 * (ultrasonic / LiDAR raycasts, mat reflectance, IMU) and relays PWM duty to
 * the physical drive joints. Sketches (Arduino C++ or MicroPython) run against
 * `buildBridge()` and never touch geometry or the network.
 */
export class ElectronicsRuntime {
  private config: ElectronicsConfig | null = null;
  private pins = new Map<string, PinRuntimeState>();
  private potValues: Record<string, number> = {};
  private readings: Record<string, number> = {};
  private sensorCache: Record<string, Record<string, number>> = {};
  private lidar: number[] = [];
  private serial: SerialLine[] = [];
  private servos: Record<string, number> = {};
  private steppers: Record<string, number> = {};
  private leds: Record<string, { on: boolean; brightness: number }> = {};
  private buzzerHz = 0;
  private driveSpeed = { left: 0, right: 0 };
  private warnings: string[] = [];
  private error: string | null = null;
  private compiledJs = '';
  private listeners = new Set<() => void>();
  private tickTimer: number | null = null;
  private startedAtMs = 0;
  private _running = false;

  get running(): boolean {
    return this._running;
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private notify(): void {
    this.listeners.forEach((l) => l());
  }

  getSnapshot(): ElectronicsSnapshot {
    if (!this.config) return EMPTY_SNAPSHOT;
    return {
      running: this._running,
      serial: this.serial,
      pins: this.buildPinRows(),
      readings: this.readings,
      lidar: this.lidar,
      driveSpeed: this.driveSpeed,
      servos: this.servos,
      steppers: this.steppers,
      leds: this.leds,
      buzzerHz: this.buzzerHz,
      error: this.error,
      warnings: this.warnings,
      compiledJs: this.compiledJs,
      elapsedMs: this._running ? Math.round(performance.now() - this.startedAtMs) : 0,
    };
  }

  setPotValue(componentId: string, value: number): void {
    this.potValues[componentId] = clamp(Math.round(value), 0, 1023);
    this.refreshSensors();
    this.notify();
  }

  private log(text: string): void {
    const stamp = new Date().toLocaleTimeString();
    this.serial = [...this.serial.slice(-249), { t: stamp, text }];
  }

  private pinFor(pinId: string): PinRuntimeState {
    let state = this.pins.get(pinId);
    if (!state) {
      state = { mode: 'INPUT', digital: 0, pwm: 0 };
      this.pins.set(pinId, state);
    }
    return state;
  }

  private resolvePinId(raw: unknown): string {
    if (raw && typeof raw === 'object' && '__pinId' in raw) {
      return String((raw as { __pinId: string }).__pinId);
    }
    if (typeof raw === 'string') return raw;
    if (typeof raw === 'number' && this.config) {
      const board = getBoard(this.config.boardId);
      if (board.id === 'arduino-uno' || board.id === 'arduino-nano') {
        if (raw >= 14) return `A${raw - 14}`;
        return `D${raw}`;
      }
      if (board.id === 'esp8266') return raw === 17 ? 'A0' : `D${raw}`;
      return `GPIO${raw}`;
    }
    return String(raw ?? '');
  }

  private buildPinRows(): PinStateRow[] {
    if (!this.config) return [];
    const board = getBoard(this.config.boardId);
    const rows: PinStateRow[] = [];
    for (const [pinId, state] of this.pins.entries()) {
      const owner = this.ownerOf(pinId);
      const boardPin = board.pins.find((p) => p.id === pinId);
      rows.push({
        pin: pinId,
        label: boardPin?.label ?? pinId,
        mode:
          state.mode === 'OUTPUT'
            ? state.pwm > 0 && state.pwm < 255
              ? 'PWM'
              : 'OUTPUT'
            : state.mode,
        value: state.digital,
        pwmPercent: Math.round((state.pwm / 255) * 100),
        source: owner ? `${owner.component.name} · ${owner.role}` : '—',
      });
    }
    return rows.sort((a, b) => a.pin.localeCompare(b.pin, undefined, { numeric: true }));
  }

  private ownerOf(pinId: string): { component: DiyComponentConfig; role: string } | null {
    if (!this.config) return null;
    for (const component of this.config.components) {
      for (const [role, pin] of Object.entries(component.pins)) {
        if (pin === pinId) return { component, role };
      }
    }
    return null;
  }

  private componentsOfKind(...kinds: DiyComponentConfig['kind'][]): DiyComponentConfig[] {
    if (!this.config) return [];
    return this.config.components.filter((c) => kinds.includes(c.kind));
  }

  /** Analog value (0–1023) behind a physical pin. */
  private analogValueForPin(pinId: string): number {
    const owner = this.ownerOf(pinId);
    if (!owner) return 0;
    const cache = this.sensorCache[owner.component.id] ?? {};
    if (owner.component.kind === 'potentiometer') return cache.value ?? 512;
    if (owner.component.kind === 'tcrt5000') return cache.value ?? Math.round(((cache.reflection ?? 0) / 100) * 1023);
    if (owner.component.kind === 'tcrt5000-array') {
      const idx = /^out(\d)$/.exec(owner.role)?.[1] ?? '1';
      return cache[`value${idx}`] ?? 0;
    }
    if (owner.component.kind === 'hc-sr04') return cache.distanceCm ?? 0;
    return 0;
  }

  private digitalValueForPin(pinId: string): number {
    const owner = this.ownerOf(pinId);
    if (owner) {
      const cache = this.sensorCache[owner.component.id] ?? {};
      if (owner.component.kind === 'limit-switch') return cache.pressed ? 1 : 0;
      if (owner.component.kind === 'hc-sr04' && owner.role === 'echo') return 1;
    }
    return this.pinFor(pinId).digital;
  }

  /** Sensor sweep: runs even at 20 Hz while the sketch is executing. */
  refreshSensors(): void {
    const cfg = this.config;
    if (!cfg) return;
    const pose = robotPoseMm();
    const telemetry = useProjectStore.getState().telemetry;
    const readings: Record<string, number> = {};
    let lidar: number[] = [];

    const put = (componentId: string, key: string, value: number, shortKey?: string) => {
      readings[`${componentId}.${key}`] = value;
      this.sensorCache[componentId] = this.sensorCache[componentId] ?? {};
      this.sensorCache[componentId][key] = value;
      if (shortKey) {
        readings[`${componentId}.${shortKey}`] = value;
        this.sensorCache[componentId][shortKey] = value;
      }
    };

    for (const comp of cfg.components) {
      switch (comp.kind) {
        case 'hc-sr04': {
          const [wx, wz] = localToFieldMm(pose, 0, -40);
          const mm = castRayMm(wx, wz, -pose.headingDeg, 4000);
          put(comp.id, 'distanceCm', round(clamp(mm / 10, 2, 400), 1));
          put(comp.id, 'distanceMm', mm);
          break;
        }
        case 'tcrt5000': {
          const [wx, wz] = localToFieldMm(pose, 0, -50);
          const sample = sampleMatAt(wx, wz);
          put(comp.id, 'reflection', sample.reflection);
          put(comp.id, 'value', Math.round((sample.reflection / 100) * 1023));
          break;
        }
        case 'tcrt5000-array': {
          const spacing = comp.params?.spacingMm ?? 12;
          for (let i = 0; i < 5; i++) {
            const lateral = (i - 2) * spacing;
            const [wx, wz] = localToFieldMm(pose, lateral, -55);
            const sample = sampleMatAt(wx, wz);
            put(comp.id, `ch${i + 1}`, sample.reflection);
            put(comp.id, `value${i + 1}`, Math.round((sample.reflection / 100) * 1023));
          }
          break;
        }
        case 'tcs34725': {
          const [wx, wz] = localToFieldMm(pose, 0, -30);
          const sample = sampleMatAt(wx, wz);
          put(comp.id, 'r', sample.r);
          put(comp.id, 'g', sample.g);
          put(comp.id, 'b', sample.b);
          put(comp.id, 'h', sample.h);
          put(comp.id, 's', sample.s);
          put(comp.id, 'v', sample.v);
          put(comp.id, 'reflection', sample.reflection);
          break;
        }
        case 'mpu6050': {
          put(comp.id, 'yaw', round(pose.headingDeg, 1));
          put(comp.id, 'pitch', 0);
          put(comp.id, 'roll', 0);
          put(comp.id, 'gyroZ', round(telemetry.angularVelocityDegPerSec, 1));
          put(comp.id, 'speedMmps', round(telemetry.linearSpeedMmPerSec, 1));
          break;
        }
        case 'vl53l0x': {
          lidar = lidarScanMm(pose, 24);
          put(comp.id, 'distanceMm', lidar[0] ?? 0);
          put(comp.id, 'distanceCm', round((lidar[0] ?? 0) / 10, 1));
          break;
        }
        case 'limit-switch': {
          const distance = nearestObstacleMm(pose);
          put(comp.id, 'distanceMm', distance);
          put(comp.id, 'pressed', distance < 30 ? 1 : 0);
          break;
        }
        case 'potentiometer': {
          const value = this.potValues[comp.id] ?? comp.params?.potValue ?? 512;
          this.potValues[comp.id] = value;
          put(comp.id, 'value', value);
          break;
        }
        default:
          break;
      }
    }

    this.readings = readings;
    this.lidar = lidar;
  }

  private motorSpeedDegPerSec(comp: DiyComponentConfig): number {
    const forwardPin = comp.pins.in1 ?? comp.pins.ain1;
    const reversePin = comp.pins.in2 ?? comp.pins.ain2;
    const enablePin = comp.pins.ena ?? comp.pins.pwma;
    const forward = forwardPin ? this.digitalValueForPin(forwardPin) : 0;
    const reverse = reversePin ? this.digitalValueForPin(reversePin) : 0;
    const duty = enablePin ? this.pinFor(enablePin).pwm : forward || reverse ? 255 : 0;
    const direction = forward && !reverse ? 1 : reverse && !forward ? -1 : 0;
    return direction * (duty / 255) * 900;
  }

  private applyActuators(): void {
    const cfg = this.config;
    if (!cfg) return;

    const motors = this.componentsOfKind('tt-motor-l298n', 'tt-motor-tb6612');
    let left = 0;
    let right = 0;
    motors.forEach((motor, index) => {
      const speed = this.motorSpeedDegPerSec(motor);
      const side =
        motor.mount === 'robot-left'
          ? 'left'
          : motor.mount === 'robot-right'
          ? 'right'
          : index === 0
          ? 'left'
          : 'right';
      if (side === 'left') left = speed;
      else right = speed;
    });
    this.driveSpeed = { left, right };

    if (motors.length > 0 && sharedPhysics.ready) {
      sharedPhysics.benchDriveEnabled = this._running;
      sharedPhysics.manualDrive(DRIVE_PORTS[0], left);
      sharedPhysics.manualDrive(DRIVE_PORTS[1], right);
    }

    // Stepper step-pin edges integrate into a mechanical angle.
    for (const stepper of this.componentsOfKind('stepper-nema17', 'stepper-28byj48')) {
      const cache = this.sensorCache[stepper.id] ?? {};
      const stepPin = stepper.pins.step ?? stepper.pins.in1;
      if (!stepPin) continue;
      const level = this.pinFor(stepPin).digital;
      const previous = cache.__lastStep ?? 0;
      if (level === 1 && previous === 0) {
        const dirPin = stepper.pins.dir;
        const direction = dirPin && this.digitalValueForPin(dirPin) ? -1 : 1;
        const stepDeg = stepper.kind === 'stepper-nema17' ? 1.8 : 360 / 2048;
        this.steppers[stepper.id] = round((this.steppers[stepper.id] ?? 0) + direction * stepDeg, 1);
      }
      cache.__lastStep = level;
      this.sensorCache[stepper.id] = cache;
    }

    // LED / buzzer status for the HUD.
    for (const led of this.componentsOfKind('led')) {
      const pin = led.pins.anode;
      const state = pin ? this.pinFor(pin) : { digital: 0, pwm: 0, mode: 'INPUT' as const };
      this.leds[led.id] = {
        on: state.digital > 0 || state.pwm > 0,
        brightness: Math.round((state.pwm / 255) * 100),
      };
    }
    const buzzer = this.componentsOfKind('buzzer')[0];
    if (buzzer && buzzer.pins.signal) {
      const state = this.pinFor(buzzer.pins.signal);
      this.buzzerHz = state.digital ? 440 : 0;
    }
  }

  private sleep(ms: number, scale = 1): Promise<void> {
    const total = clamp(ms * scale, 1, 2000);
    return new Promise((resolve, reject) => {
      const started = performance.now();
      const tick = () => {
        if (!this._running) {
          reject(new Error('Sketch stopped'));
          return;
        }
        if (performance.now() - started >= total) {
          resolve();
          return;
        }
        window.setTimeout(tick, 8);
      };
      window.setTimeout(tick, Math.min(8, total));
    });
  }

  private idle(): Promise<void> {
    return new Promise((resolve) => window.setTimeout(resolve, 0));
  }

  // ---------------------------------------------------------------------
  // Hardware bridge exposed to generated sketch code
  // ---------------------------------------------------------------------
  private buildBridge(): Record<string, unknown> {
    const rt = this;

    // Board pin ids are valid sketch identifiers (D9, A4, GPIO12, …), just like
    // the silkscreen labels, so `digitalWrite(D9, HIGH)` compiles as expected.
    const pinAliases: Record<string, string> = {};
    if (rt.config) {
      for (const p of getBoard(rt.config.boardId).pins) pinAliases[p.id] = p.id;
    }

    const makePin = (rawPin: unknown, mode = 'OUTPUT') => {
      const pinId = rt.resolvePinId(rawPin);
      rt.pinFor(pinId).mode = mode === 'IN' || mode === 'INPUT' ? 'INPUT' : mode === 'PULL_UP' ? 'INPUT_PULLUP' : 'OUTPUT';
      return {
        __pinId: pinId,
        value: (v?: number) => {
          if (v === undefined) return rt.digitalValueForPin(pinId);
          rt.digitalWrite(pinId, v ? 1 : 0);
          return v;
        },
        on: () => rt.digitalWrite(pinId, 1),
        off: () => rt.digitalWrite(pinId, 0),
        toggle: () => rt.digitalWrite(pinId, rt.digitalValueForPin(pinId) ? 0 : 1),
      };
    };

    const makePwm = (rawPin: unknown) => {
      const pinId = rt.resolvePinId(rawPin);
      return {
        freq: (hz: number) => {
          rt.pinFor(pinId).mode = 'OUTPUT';
          rt.dutyHz[pinId] = hz;
        },
        duty: (duty: number) => rt.analogWrite(pinId, Math.round((clamp(duty, 0, 1023) / 1023) * 255)),
        duty_u16: (duty: number) => rt.analogWrite(pinId, Math.round((clamp(duty, 0, 65535) / 65535) * 255)),
        deinit: () => rt.analogWrite(pinId, 0),
      };
    };

    const makeAdc = (rawPin: unknown) => {
      const pinId = rt.resolvePinId(rawPin);
      return {
        read: () => rt.analogRead(pinId),
        read_u16: () => Math.round((rt.analogRead(pinId) / 1023) * 65535),
        atten: () => undefined,
      };
    };

    const makeI2c = () => ({
      scan: () => rt.i2cAddresses(),
      readfrom: (addr: number, n = 8) => rt.i2cRead(addr, n),
      readfrom_mem: (addr: number, _reg: number, n = 8) => rt.i2cRead(addr, n),
      writeto: () => undefined,
      writeto_mem: () => undefined,
    });

    const makeServo = () => {
      let pinId = '';
      const key = `servo-${Math.random().toString(36).slice(2, 7)}`;
      return {
        attach: (rawPin: unknown, min?: number, max?: number) => {
          pinId = rt.resolvePinId(rawPin);
          rt.servoLimits[key] = [min ?? 0, max ?? 180];
        },
        write: (deg: number) => {
          if (!pinId) return;
          const [lo, hi] = rt.servoLimits[key] ?? [0, 180];
          const angle = clamp(deg, lo, hi);
          rt.servos[key] = angle;
          rt.pinFor(pinId).mode = 'OUTPUT';
          rt.pinFor(pinId).pwm = Math.round((angle / 180) * 255);
          rt.pinFor(pinId).digital = 1;
        },
        writeMicroseconds: (us: number) => {
          if (!pinId) return;
          const angle = clamp(((us - 500) / 2000) * 180, 0, 180);
          rt.servos[key] = angle;
          rt.pinFor(pinId).pwm = Math.round((angle / 180) * 255);
        },
        read: () => rt.servos[key] ?? 0,
        detach: () => {
          if (pinId) rt.pinFor(pinId).pwm = 0;
        },
      };
    };

    return {
      ...pinAliases,
      HIGH: 1,
      LOW: 0,
      INPUT: 'INPUT',
      OUTPUT: 'OUTPUT',
      INPUT_PULLUP: 'INPUT_PULLUP',
      LED_BUILTIN: rt.config ? getBoard(rt.config.boardId).pins[13]?.id ?? 'D13' : 'D13',
      PI: Math.PI,

      pinMode: (pin: unknown, mode: string) => {
        rt.pinFor(rt.resolvePinId(pin)).mode =
          mode === 'INPUT' ? 'INPUT' : mode === 'INPUT_PULLUP' ? 'INPUT_PULLUP' : 'OUTPUT';
      },
      digitalWrite: (pin: unknown, value: number) => rt.digitalWrite(rt.resolvePinId(pin), value ? 1 : 0),
      digitalRead: (pin: unknown) => rt.digitalValueForPin(rt.resolvePinId(pin)),
      analogWrite: (pin: unknown, value: number) => rt.analogWrite(rt.resolvePinId(pin), value),
      analogRead: (pin: unknown) => rt.analogValueForPin(rt.resolvePinId(pin)),
      tone: (pin: unknown, hz: number) => {
        rt.buzzerHz = hz;
        rt.analogWrite(rt.resolvePinId(pin), 128);
      },
      noTone: (pin: unknown) => {
        rt.buzzerHz = 0;
        rt.analogWrite(rt.resolvePinId(pin), 0);
      },

      __delay: (ms: number) => rt.sleep(ms),
      __delayMicros: (us: number) => rt.sleep(us / 1000),
      __idle: () => rt.idle(),
      __aborted: () => !rt._running,
      millis: () => Math.round(performance.now() - rt.startedAtMs),
      micros: () => Math.round((performance.now() - rt.startedAtMs) * 1000),
      __millis: () => Math.round(performance.now() - rt.startedAtMs),

      __pulseIn: async (pin: unknown) => {
        const pinId = rt.resolvePinId(pin);
        const owner = rt.ownerOf(pinId);
        if (owner?.component.kind === 'hc-sr04') {
          const cm = rt.sensorCache[owner.component.id]?.distanceCm ?? 0;
          if (cm <= 2 || cm >= 400) return 0;
          return Math.round(cm * 58);
        }
        if (owner?.component.kind === 'vl53l0x') {
          const mm = rt.sensorCache[owner.component.id]?.distanceMm ?? 0;
          return Math.round((mm / 10) * 58);
        }
        return 0;
      },

      __map: (v: number, inMin: number, inMax: number, outMin: number, outMax: number) =>
        inMax === inMin ? outMin : ((v - inMin) * (outMax - outMin)) / (inMax - inMin) + outMin,
      __constrain: (v: number, lo: number, hi: number) => clamp(v, lo, hi),
      min: (...args: number[]) => Math.min(...args),
      max: (...args: number[]) => Math.max(...args),
      abs: (v: number) => Math.abs(v),
      sqrt: (v: number) => Math.sqrt(v),
      pow: (a: number, b: number) => a ** b,
      round: (v: number) => Math.round(v),
      floor: (v: number) => Math.floor(v),
      ceil: (v: number) => Math.ceil(v),
      random: (lo = 0, hi = 32767) => Math.floor(Math.random() * (hi - lo)) + lo,
      randomSeed: () => undefined,
      String: (v: unknown) => String(v),
      str: (v: unknown) => String(v),
      int: (v: unknown) => Math.trunc(Number(v)),
      float: (v: unknown) => Number(v),
      bool: (v: unknown) => Boolean(v),

      __print: (...args: unknown[]) => rt.log(args.map((a) => String(a)).join(' ')),
      __serialBegin: (baud: number) => rt.log(`[Serial @ ${baud} baud]`),
      __serialPrint: (v: unknown) => rt.log(String(v)),
      __serialPrintln: (v: unknown) => rt.log(String(v)),
      __serialAvailable: () => 0,
      __serialRead: () => -1,

      __servo: makeServo,
      __pin: makePin,
      __pwm: makePwm,
      __adc: makeAdc,
      __i2c: makeI2c,
      __sleepMs: (ms: number) => rt.sleep(ms),
      __sleepUs: (us: number) => rt.sleep(us / 1000),
      __sleepSec: (s: number) => rt.sleep(s * 1000),
    };
  }

  private dutyHz: Record<string, number> = {};
  private servoLimits: Record<string, [number, number]> = {};

  private i2cAddresses(): number[] {
    const addrs = new Set<number>();
    for (const comp of this.config?.components ?? []) {
      const def = getComponentDef(comp.kind);
      if (def.i2cAddress) addrs.add(def.i2cAddress);
    }
    return Array.from(addrs);
  }

  private i2cRead(addr: number, length: number): Uint8Array {
    const bytes = new Uint8Array(Math.max(1, length));
    const comp = (this.config?.components ?? []).find(
      (c) => getComponentDef(c.kind).i2cAddress === addr
    );
    if (!comp) return bytes;
    const cache = this.sensorCache[comp.id] ?? {};
    const push16 = (offset: number, value: number) => {
      const v = Math.max(0, Math.min(65535, Math.round(value)));
      if (offset + 1 < bytes.length) {
        bytes[offset] = v & 0xff;
        bytes[offset + 1] = (v >> 8) & 0xff;
      }
    };
    if (comp.kind === 'tcs34725') {
      push16(0, (cache.reflection ?? 0) * 10);
      push16(2, (cache.r ?? 0) * 10);
      push16(4, (cache.g ?? 0) * 10);
      push16(6, (cache.b ?? 0) * 10);
    } else if (comp.kind === 'mpu6050') {
      push16(0, (cache.yaw ?? 0) * 100);
      push16(2, (cache.pitch ?? 0) * 100);
      push16(4, (cache.roll ?? 0) * 100);
      push16(6, (cache.gyroZ ?? 0) * 100);
    } else if (comp.kind === 'vl53l0x') {
      push16(0, cache.distanceMm ?? 0);
    }
    return bytes;
  }

  public digitalWrite(pinId: string, value: number): void {
    const state = this.pinFor(pinId);
    state.mode = 'OUTPUT';
    state.digital = value ? 1 : 0;
    state.pwm = value ? 255 : 0;
  }

  public analogWrite(pinId: string, duty: number): void {
    const state = this.pinFor(pinId);
    const clamped = clamp(Math.round(duty), 0, 255);
    state.mode = 'OUTPUT';
    state.pwm = clamped;
    state.digital = clamped > 0 ? 1 : 0;
  }

  public analogRead(pinId: string): number {
    return clamp(Math.round(this.analogValueForPin(pinId)), 0, 1023);
  }

  public async start(config: ElectronicsConfig): Promise<void> {
    this.stop();
    this.config = config;
    this.pins.clear();
    this.serial = [];
    this.readings = {};
    this.sensorCache = {};
    this.servos = {};
    this.steppers = {};
    this.leds = {};
    this.buzzerHz = 0;
    this.error = null;
    this.warnings = [];
    this.compiledJs = '';
    this.potValues = {};
    for (const comp of config.components) {
      if (comp.params?.potValue !== undefined) this.potValues[comp.id] = comp.params.potValue;
    }

    this.refreshSensors();
    this._running = true;
    this.startedAtMs = performance.now();
    this.log(
      `Boot ${getBoard(config.boardId).name} · ${
        config.language === 'arduino' ? 'Arduino C++' : 'MicroPython'
      } sketch`
    );

    this.tickTimer = window.setInterval(() => {
      if (!this._running) return;
      this.refreshSensors();
      this.applyActuators();
      this.notify();
    }, 60);

    const compiled =
      config.language === 'arduino'
        ? compileArduino(config.arduinoSketch)
        : compileMicroPython(config.micropythonSketch);
    this.warnings = compiled.warnings;
    this.compiledJs = compiled.js;
    compiled.warnings.forEach((w) => this.log(`⚠ ${w}`));
    this.notify();

    try {
      await executeSketch(compiled.js, this.buildBridge());
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      if (!/Sketch stopped/.test(message)) {
        this.error = message;
        this.log(`⛔ ${message}`);
      }
    } finally {
      if (this._running) {
        this.log('Sketch finished.');
        this._running = false;
      }
      if (this.tickTimer !== null) {
        window.clearInterval(this.tickTimer);
        this.tickTimer = null;
      }
      if (sharedPhysics.ready) {
        sharedPhysics.benchDriveEnabled = false;
        sharedPhysics.manualDrive(DRIVE_PORTS[0], 0);
        sharedPhysics.manualDrive(DRIVE_PORTS[1], 0);
      }
      this.driveSpeed = { left: 0, right: 0 };
      this.notify();
    }
  }

  public stop(): void {
    this._running = false;
    if (this.tickTimer !== null) {
      window.clearInterval(this.tickTimer);
      this.tickTimer = null;
    }
    if (sharedPhysics.ready) {
      sharedPhysics.benchDriveEnabled = false;
      sharedPhysics.manualDrive(DRIVE_PORTS[0], 0);
      sharedPhysics.manualDrive(DRIVE_PORTS[1], 0);
    }
    this.driveSpeed = { left: 0, right: 0 };
    this.notify();
  }
}

export const electronicsRuntime = new ElectronicsRuntime();
