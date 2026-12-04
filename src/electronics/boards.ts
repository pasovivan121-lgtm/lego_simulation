import { BoardDefinition, BoardId, BoardPin, PinCapability } from './hardwareTypes';

const pin = (
  id: string,
  caps: PinCapability[] = ['digital'],
  analogChannel?: number
): BoardPin => ({ id, label: id, caps, analogChannel });

const power = (id: string, label: string): BoardPin => ({
  id,
  label,
  caps: ['power'],
});

const ground = (index: number): BoardPin => ({
  id: `GND${index}`,
  label: 'GND',
  caps: ['gnd'],
});

function digitalRange(
  prefix: string,
  from: number,
  to: number,
  pwmPins: number[] = [],
  extra: Record<number, PinCapability[]> = {}
): BoardPin[] {
  const out: BoardPin[] = [];
  for (let i = from; i <= to; i++) {
    const caps: PinCapability[] = ['digital'];
    if (pwmPins.includes(i)) caps.push('pwm');
    if (extra[i]) caps.push(...extra[i]);
    out.push(pin(`${prefix}${i}`, caps));
  }
  return out;
}

/** Arduino Uno R3: D0–D13 (PWM 3,5,6,9,10,11), A0–A5, I²C on A4/A5, 5V logic. */
const ARDUINO_UNO: BoardDefinition = {
  id: 'arduino-uno',
  name: 'Arduino Uno R3',
  mcu: 'ATmega328P @ 16 MHz',
  logic: '5V logic',
  sizeMm: [68.6, 53.4, 18],
  color: '#0f766e',
  pins: [
    ...digitalRange('D', 0, 13, [3, 5, 6, 9, 10, 11]),
    pin('A0', ['analog', 'digital'], 0),
    pin('A1', ['analog', 'digital'], 1),
    pin('A2', ['analog', 'digital'], 2),
    pin('A3', ['analog', 'digital'], 3),
    pin('A4', ['analog', 'digital', 'i2c-sda'], 4),
    pin('A5', ['analog', 'digital', 'i2c-scl'], 5),
    power('5V', '5V'),
    power('3V3', '3.3V'),
    ground(1),
    ground(2),
  ],
  note: 'analogWrite() works on D3, D5, D6, D9, D10, D11 · I²C on A4 (SDA) / A5 (SCL)',
};

/** Arduino Nano: compact form factor, D2–D13, A0–A7. */
const ARDUINO_NANO: BoardDefinition = {
  id: 'arduino-nano',
  name: 'Arduino Nano',
  mcu: 'ATmega328P @ 16 MHz',
  logic: '5V logic',
  sizeMm: [45, 18, 18],
  color: '#134e4a',
  pins: [
    ...digitalRange('D', 2, 13, [3, 5, 6, 9, 10, 11]),
    pin('A0', ['analog', 'digital'], 0),
    pin('A1', ['analog', 'digital'], 1),
    pin('A2', ['analog', 'digital'], 2),
    pin('A3', ['analog', 'digital'], 3),
    pin('A4', ['analog', 'digital', 'i2c-sda'], 4),
    pin('A5', ['analog', 'digital', 'i2c-scl'], 5),
    pin('A6', ['analog', 'digital'], 6),
    pin('A7', ['analog', 'digital'], 7),
    power('5V', '5V'),
    power('3V3', '3.3V'),
    ground(1),
    ground(2),
  ],
  note: 'A6/A7 are analog-only inputs on the Nano · PWM on D3, D5, D6, D9, D10, D11',
};

/** ESP8266 NodeMCU / Wemos D1 mini: D0–D8, A0, 3.3V logic, Wi-Fi. */
const ESP8266: BoardDefinition = {
  id: 'esp8266',
  name: 'ESP8266 (NodeMCU)',
  mcu: 'ESP8266EX @ 80 MHz',
  logic: '3.3V logic',
  badge: 'Wi-Fi',
  sizeMm: [49, 26, 12],
  color: '#1e3a8a',
  pins: [
    pin('D0', ['digital', 'pwm']),
    pin('D1', ['digital', 'pwm', 'i2c-scl']),
    pin('D2', ['digital', 'pwm', 'i2c-sda']),
    pin('D3', ['digital', 'pwm']),
    pin('D4', ['digital', 'pwm']),
    pin('D5', ['digital', 'pwm']),
    pin('D6', ['digital', 'pwm']),
    pin('D7', ['digital', 'pwm']),
    pin('D8', ['digital', 'pwm']),
    pin('A0', ['analog'], 0),
    power('3V3', '3.3V'),
    ground(1),
    ground(2),
  ],
  note: '3.3V only — never feed 5V into a GPIO · I²C on D2 (SDA) / D1 (SCL)',
};

/** ESP32-S3 DevKit: dual-core, GPIO0–GPIO39, LEDC PWM, I²C, Wi-Fi + BLE. */
const ESP32_S3: BoardDefinition = {
  id: 'esp32-s3',
  name: 'ESP32-S3 DevKit',
  mcu: 'ESP32-S3 dual-core Xtensa LX7 @ 240 MHz',
  logic: '3.3V logic',
  badge: 'Wi-Fi + BLE',
  sizeMm: [63, 25.5, 13],
  color: '#7c2d12',
  pins: [
    ...digitalRange('GPIO', 0, 21, [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21], {
      1: ['analog'],
      2: ['analog'],
      3: ['analog'],
      4: ['analog'],
      5: ['analog'],
      6: ['analog'],
      7: ['analog'],
      8: ['analog', 'i2c-sda'],
      9: ['analog', 'i2c-scl'],
      10: ['analog'],
    }),
    ...[35, 36, 37, 38, 39].map((gpio) => pin(`GPIO${gpio}`, ['digital', 'pwm'])),
    power('3V3', '3.3V'),
    ground(1),
    ground(2),
    ground(3),
  ],
  note: 'LEDC PWM on every GPIO · ADC1 on GPIO1–GPIO10 · I²C on GPIO8 (SDA) / GPIO9 (SCL)',
};

export const BOARDS: BoardDefinition[] = [ARDUINO_UNO, ARDUINO_NANO, ESP8266, ESP32_S3];

export const BOARD_MAP: Map<BoardId, BoardDefinition> = new Map(
  BOARDS.map((b) => [b.id, b])
);

export function getBoard(id: BoardId): BoardDefinition {
  return BOARD_MAP.get(id) ?? ARDUINO_UNO;
}

export function findPin(boardId: BoardId, pinId: string): BoardPin | undefined {
  return getBoard(boardId).pins.find((p) => p.id === pinId);
}

/** Digital pin ids only (what a sketch can drive/sense), for the wiring pickers. */
export function ioPinsOf(boardId: BoardId, want?: PinCapability): BoardPin[] {
  const board = getBoard(boardId);
  const io = board.pins.filter(
    (p) => !p.caps.includes('power') && !p.caps.includes('gnd')
  );
  return want ? io.filter((p) => p.caps.includes(want)) : io;
}

export const PASSIVE_PINS = (boardId: BoardId): BoardPin[] =>
  getBoard(boardId).pins.filter(
    (p) => p.caps.includes('power') || p.caps.includes('gnd')
  );
