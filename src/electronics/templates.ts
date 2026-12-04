import { BoardId, DiyComponentConfig, SketLanguage } from './hardwareTypes';
import { autoWire } from './wiring';

export interface BuiltTemplate {
  boardId: BoardId;
  components: DiyComponentConfig[];
  language: SketLanguage;
  arduinoSketch: string;
  micropythonSketch: string;
}

export interface ElectronicsTemplate {
  id: string;
  name: string;
  description: string;
  build: () => BuiltTemplate;
}

const stubPython = `# MicroPython sketch — switch the language toggle to "MicroPython" to edit/run this.
`;

/** Arduino Uno + L298N + HC-SR04 obstacle avoider. */
function buildUnoObstacleAvoider(): BuiltTemplate {
  const components = autoWire('arduino-uno', [
    { id: 'diy-motor-left', kind: 'tt-motor-l298n', name: 'Left TT Motor + L298N', mount: 'robot-left' },
    { id: 'diy-motor-right', kind: 'tt-motor-l298n', name: 'Right TT Motor + L298N', mount: 'robot-right' },
    { id: 'diy-sonar', kind: 'hc-sr04', name: 'HC-SR04 ultrasonic' },
  ]);
  const [left, right, sonar] = components;
  const p = (comp: DiyComponentConfig, role: string) => comp.pins[role] || 'D2';

  const arduinoSketch = `// Arduino Uno R3 + L298N + HC-SR04 — ultrasonic obstacle avoider
// Pins below are the live wiring in the Wiring inspector.

const int L_IN1 = ${p(left, 'in1')};
const int L_IN2 = ${p(left, 'in2')};
const int L_ENA = ${p(left, 'ena')};
const int R_IN1 = ${p(right, 'in1')};
const int R_IN2 = ${p(right, 'in2')};
const int R_ENA = ${p(right, 'ena')};
const int TRIG = ${p(sonar, 'trig')};
const int ECHO = ${p(sonar, 'echo')};

void setup() {
  Serial.begin(9600);
  pinMode(L_IN1, OUTPUT);
  pinMode(L_IN2, OUTPUT);
  pinMode(L_ENA, OUTPUT);
  pinMode(R_IN1, OUTPUT);
  pinMode(R_IN2, OUTPUT);
  pinMode(R_ENA, OUTPUT);
  pinMode(TRIG, OUTPUT);
  pinMode(ECHO, INPUT);
  Serial.println("Obstacle avoider ready");
}

long readDistanceCm() {
  digitalWrite(TRIG, LOW);
  delayMicroseconds(2);
  digitalWrite(TRIG, HIGH);
  delay(10);
  digitalWrite(TRIG, LOW);
  long echoUs = pulseIn(ECHO, HIGH, 30000);
  if (echoUs == 0) return 400;
  return echoUs / 58;
}

void forward(int speed) {
  digitalWrite(L_IN1, HIGH);
  digitalWrite(L_IN2, LOW);
  analogWrite(L_ENA, speed);
  digitalWrite(R_IN1, HIGH);
  digitalWrite(R_IN2, LOW);
  analogWrite(R_ENA, speed);
}

void turnLeft(int speed) {
  digitalWrite(L_IN1, LOW);
  digitalWrite(L_IN2, HIGH);
  analogWrite(L_ENA, speed);
  digitalWrite(R_IN1, HIGH);
  digitalWrite(R_IN2, LOW);
  analogWrite(R_ENA, speed);
}

void stopMotors() {
  analogWrite(L_ENA, 0);
  analogWrite(R_ENA, 0);
}

void loop() {
  long cm = readDistanceCm();
  Serial.print("Distance: ");
  Serial.print(cm);
  Serial.println(" cm");
  if (cm < 20) {
    stopMotors();
    delay(150);
    turnLeft(180);
    delay(400);
  } else {
    forward(180);
  }
  delay(50);
}
`;

  return {
    boardId: 'arduino-uno',
    components,
    language: 'arduino',
    arduinoSketch,
    micropythonSketch: stubPython,
  };
}

/** ESP32-S3 + 5-channel TCRT5000 IR line follower. */
function buildEsp32LineFollower(): BuiltTemplate {
  const components = autoWire('esp32-s3', [
    { id: 'diy-ir-array', kind: 'tcrt5000-array', name: '5-ch IR array' },
    { id: 'diy-motor-left', kind: 'tt-motor-tb6612', name: 'Left TT Motor + TB6612', mount: 'robot-left' },
    { id: 'diy-motor-right', kind: 'tt-motor-tb6612', name: 'Right TT Motor + TB6612', mount: 'robot-right' },
  ]);
  const [ir, left, right] = components;
  const ip = (comp: DiyComponentConfig, role: string) => comp.pins[role] || 'GPIO1';
  const pinNumber = (pinId: string): string => pinId.replace(/^(GPIO|D|A)/, '') || '1';
  const p = (comp: DiyComponentConfig, role: string) => pinNumber(ip(comp, role));

  const micropythonSketch = `# ESP32-S3 + 5-channel TCRT5000 IR line follower (MicroPython)
from machine import Pin, ADC, PWM
import time

ir1 = ADC(Pin(${p(ir, 'out1')}))
ir2 = ADC(Pin(${p(ir, 'out2')}))
ir3 = ADC(Pin(${p(ir, 'out3')}))
ir4 = ADC(Pin(${p(ir, 'out4')}))
ir5 = ADC(Pin(${p(ir, 'out5')}))

left_in1 = Pin(${p(left, 'ain1')}, Pin.OUT)
left_in2 = Pin(${p(left, 'ain2')}, Pin.OUT)
left_pwm = PWM(Pin(${p(left, 'pwma')}), 1000)

right_in1 = Pin(${p(right, 'ain1')}, Pin.OUT)
right_in2 = Pin(${p(right, 'ain2')}, Pin.OUT)
right_pwm = PWM(Pin(${p(right, 'pwma')}), 1000)

BASE_SPEED = 700

def drive(left_duty, right_duty):
    left_in1.value(1)
    left_in2.value(0)
    left_pwm.duty(left_duty)
    right_in1.value(1)
    right_in2.value(0)
    right_pwm.duty(right_duty)

while True:
    a = ir1.read()
    b = ir2.read()
    c = ir3.read()
    d = ir4.read()
    e = ir5.read()
    average = (a + b + c + d + e) / 5
    print("IR", a, b, c, d, e, "avg", average)
    if c > average + 120:
        drive(BASE_SPEED, BASE_SPEED)
        print("centred on the line")
    elif a > b:
        drive(BASE_SPEED / 4, BASE_SPEED)
        print("steer left")
    else:
        drive(BASE_SPEED, BASE_SPEED / 4)
        print("steer right")
    time.sleep_ms(120)
`;

  return {
    boardId: 'esp32-s3',
    components,
    language: 'micropython',
    arduinoSketch: `// Arduino C++ sketch — flip the language toggle to "Arduino C++" to use this board this way.
`,
    micropythonSketch,
  };
}

/** ESP8266 + SG90 servo + VL53L0X ToF scanner. */
function buildEsp8266LidarScanner(): BuiltTemplate {
  const components = autoWire('esp8266', [
    { id: 'diy-servo', kind: 'servo-sg90', name: 'SG90 sweep servo' },
    { id: 'diy-tof', kind: 'vl53l0x', name: 'VL53L0X ToF ranger' },
  ]);
  const [servo, tof] = components;
  const pinNumber = (pinId: string): string => pinId.replace(/^(GPIO|D|A)/, '') || '0';

  const micropythonSketch = `# ESP8266 + SG90 servo + VL53L0X ToF scanner (MicroPython)
from machine import Pin, PWM, I2C
import time

servo = PWM(Pin(${pinNumber(servo.pins.signal || 'D0')}), 50)
i2c = I2C(0, 0, 0)  # simulated bus: scanner and IMU/colour parts live on it
print("I2C devices:", i2c.scan())

angle = 0
direction = 15

while True:
    raw = i2c.readfrom(42, 2)
    distance = raw[0] | (raw[1] << 8)
    print("ToF", distance, "mm at", angle, "deg")
    if distance < 300:
        print("obstacle close")
    angle = angle + direction
    if angle > 180:
        direction = -15
    if angle < 0:
        direction = 15
    servo.duty(30 + angle)
    time.sleep_ms(200)
`;

  return {
    boardId: 'esp8266',
    components,
    language: 'micropython',
    arduinoSketch: `// Arduino C++ sketch — flip the language toggle to "Arduino C++" to use this board this way.
`,
    micropythonSketch,
  };
}

export const ELECTRONICS_TEMPLATES: ElectronicsTemplate[] = [
  {
    id: 'uno-l298n-sonar',
    name: 'Arduino Uno + L298N + HC-SR04',
    description: 'Obstacle avoider: PWM H-bridge drive and an ultrasonic ranger with a live serial trace.',
    build: buildUnoObstacleAvoider,
  },
  {
    id: 'esp32-ir-follower',
    name: 'ESP32-S3 + 5-Channel IR Follower',
    description: 'Reads five TCRT5000 channels off the printed mat and steers the TB6612 drive.',
    build: buildEsp32LineFollower,
  },
  {
    id: 'esp8266-servo-lidar',
    name: 'ESP8266 + Servo + LiDAR Scanner',
    description: 'Sweeps an SG90 while sampling the VL53L0X time-of-flight ranger over I²C.',
    build: buildEsp8266LidarScanner,
  },
];
