/**
 * Complete Python `pybricks` virtual package injected into Pyodide `sys.modules`.
 * Connects `PrimeHub`, `Motor`, `ColorSensor` (plus the hub's built-in IMU gyro),
 * `DriveBase`, `Port`, `Direction`, `Color`, `Stop`, `wait`, and `StopWatch`
 * to `_bricksim_bridge` inside the dedicated Web Worker.
 */
export const PYBRICKS_BOOTSTRAP_PYTHON = `
import sys
import types
import math
import _bricksim_bridge as _br

def _create_module(fullname):
    mod = types.ModuleType(fullname)
    sys.modules[fullname] = mod
    return mod

pybricks_pkg = _create_module("pybricks")
pybricks_pkg.__path__ = []

# ==========================================
# 1. pybricks.parameters
# ==========================================
parameters = _create_module("pybricks.parameters")
pybricks_pkg.parameters = parameters

class Port:
    A = "A"
    B = "B"
    C = "C"
    D = "D"
    E = "E"
    F = "F"

class Direction:
    CLOCKWISE = 1
    COUNTERCLOCKWISE = -1

class Stop:
    COAST = "coast"
    BRAKE = "brake"
    HOLD = "hold"
    NONE = "none"

class _ColorVal:
    def __init__(self, name, hex_code):
        self.name = name
        self.hex = hex_code
    def __repr__(self):
        return f"Color.{self.name}"
    def __eq__(self, other):
        if isinstance(other, _ColorVal):
            return self.name == other.name
        return False
    def __hash__(self):
        return hash(self.name)

class Color:
    NONE = _ColorVal("NONE", "#334155")
    BLACK = _ColorVal("BLACK", "#09090b")
    WHITE = _ColorVal("WHITE", "#f8fafc")
    RED = _ColorVal("RED", "#ef4444")
    GREEN = _ColorVal("GREEN", "#22c55e")
    BLUE = _ColorVal("BLUE", "#3b82f6")
    YELLOW = _ColorVal("YELLOW", "#facc15")
    CYAN = _ColorVal("CYAN", "#06b6d4")
    MAGENTA = _ColorVal("MAGENTA", "#ec4899")
    ORANGE = _ColorVal("ORANGE", "#f97316")

_CODE_TO_COLOR = {
    0: Color.NONE,
    1: Color.BLACK,
    2: Color.WHITE,
    3: Color.RED,
    4: Color.GREEN,
    5: Color.BLUE,
    6: Color.YELLOW,
}

parameters.Port = Port
parameters.Direction = Direction
parameters.Stop = Stop
parameters.Color = Color

# ==========================================
# 2. pybricks.tools
# ==========================================
tools = _create_module("pybricks.tools")
pybricks_pkg.tools = tools

def wait(time_ms):
    _br.check_abort()
    if time_ms <= 0:
        return
    _br.sleep_ms(float(time_ms))

class StopWatch:
    def __init__(self):
        self._start_ms = float(_br.sim_time_ms())
        self._paused_at = None
        self._accum_pause = 0.0

    def time(self):
        _br.check_abort()
        now = float(_br.sim_time_ms())
        if self._paused_at is not None:
            return int(max(0.0, self._paused_at - self._start_ms - self._accum_pause))
        return int(max(0.0, now - self._start_ms - self._accum_pause))

    def pause(self):
        if self._paused_at is None:
            self._paused_at = float(_br.sim_time_ms())

    def resume(self):
        if self._paused_at is not None:
            self._accum_pause += float(_br.sim_time_ms()) - self._paused_at
            self._paused_at = None

    def reset(self):
        self._start_ms = float(_br.sim_time_ms())
        self._accum_pause = 0.0
        if self._paused_at is not None:
            self._paused_at = self._start_ms

tools.wait = wait
tools.StopWatch = StopWatch

# ==========================================
# 3. pybricks.hubs
# ==========================================
hubs = _create_module("pybricks.hubs")
pybricks_pkg.hubs = hubs

class _IMU:
    def __init__(self):
        self._local_offset = 0.0

    def heading(self):
        _br.check_abort()
        return float(_br.imu_heading()) + self._local_offset

    def reset_heading(self, angle=0):
        _br.check_abort()
        raw = float(_br.imu_heading())
        self._local_offset = float(angle) - raw
        _br.imu_reset(float(angle))

    def angular_velocity(self):
        _br.check_abort()
        return float(_br.imu_angular_velocity())

class _HubLight:
    def on(self, color):
        _br.check_abort()
        hex_code = getattr(color, "hex", "#facc15")
        _br.hub_light(str(hex_code))

    def off(self):
        _br.check_abort()
        _br.hub_light("#1e293b")

class _HubSpeaker:
    def beep(self, frequency=500, duration=100):
        _br.check_abort()
        _br.hub_beep(float(frequency), float(duration))
        if duration > 0:
            _br.sleep_ms(min(float(duration), 1500.0))

class _HubDisplay:
    def char(self, ch):
        _br.check_abort()
    def number(self, num):
        _br.check_abort()
    def off(self):
        _br.check_abort()

class PrimeHub:
    def __init__(self):
        self.imu = _IMU()
        self.light = _HubLight()
        self.speaker = _HubSpeaker()
        self.display = _HubDisplay()

hubs.PrimeHub = PrimeHub

# ==========================================
# 4. pybricks.pupdevices
# ==========================================
pupdevices = _create_module("pybricks.pupdevices")
pybricks_pkg.pupdevices = pupdevices

class Motor:
    def __init__(self, port, positive_direction=Direction.CLOCKWISE, gears=None):
        self.port = str(port)
        self.positive_direction = int(positive_direction)
        self._offset = 0.0

    def _dir_sign(self):
        cad_dir = int(_br.cad_motor_dir(self.port))
        if cad_dir == 0:
            return 1.0
        return 1.0 if self.positive_direction == cad_dir else -1.0

    def angle(self):
        _br.check_abort()
        return float(_br.motor_angle(self.port)) * self._dir_sign() - self._offset

    def reset_angle(self, angle=None):
        _br.check_abort()
        target = 0.0 if angle is None else float(angle)
        raw = float(_br.motor_angle(self.port)) * self._dir_sign()
        self._offset = raw - target

    def speed(self):
        _br.check_abort()
        return float(_br.motor_speed(self.port)) * self._dir_sign()

    def stalled(self):
        _br.check_abort()
        return bool(_br.motor_stalled(self.port))

    def run(self, speed):
        _br.check_abort()
        _br.motor_vel(self.port, float(speed) * self._dir_sign())

    def dc(self, duty):
        self.run(float(duty) * 10.0)

    def stop(self):
        _br.check_abort()
        _br.motor_stop(self.port, "coast")

    def brake(self):
        _br.check_abort()
        _br.motor_stop(self.port, "brake")

    def hold(self):
        _br.check_abort()
        _br.motor_stop(self.port, "hold")

    def _apply_then(self, then):
        if then == Stop.COAST:
            self.stop()
        elif then == Stop.BRAKE:
            self.brake()
        elif then == Stop.HOLD:
            self.hold()

    def run_time(self, speed, time, then=Stop.HOLD, wait=True):
        _br.check_abort()
        self.run(speed)
        if wait and time > 0:
            _br.sleep_ms(float(time))
            self._apply_then(then)

    def run_angle(self, speed, rotation_angle, then=Stop.HOLD, wait=True):
        _br.check_abort()
        start = self.angle()
        target = start + float(rotation_angle)
        self.run_target(abs(float(speed)), target, then=then, wait=wait)

    def run_target(self, speed, target_angle, then=Stop.HOLD, wait=True):
        _br.check_abort()
        spd = max(20.0, abs(float(speed)))
        phys_target = (float(target_angle) + self._offset) * self._dir_sign()
        _br.motor_target(self.port, spd, phys_target)
        if wait:
            start_t = float(_br.sim_time_ms())
            est_ms = (abs(float(target_angle) - self.angle()) / spd) * 1000.0 + 800.0
            while abs(float(target_angle) - self.angle()) > 2.0:
                _br.check_abort()
                if float(_br.sim_time_ms()) - start_t > max(1000.0, est_ms):
                    break
                _br.sleep_ms(8.0)
            self._apply_then(then)

class ColorSensor:
    def __init__(self, port):
        self.port = str(port)

    def reflection(self):
        _br.check_abort()
        return int(round(float(_br.cs_reflection(self.port))))

    def color(self):
        _br.check_abort()
        code = int(_br.cs_color(self.port))
        return _CODE_TO_COLOR.get(code, Color.NONE)

    def rgb(self):
        _br.check_abort()
        vals = _br.cs_rgb(self.port)
        return (int(vals[0]), int(vals[1]), int(vals[2]))

    def hsv(self):
        _br.check_abort()
        vals = _br.cs_hsv(self.port)
        return (int(vals[0]), int(vals[1]), int(vals[2]))

# Competition hardware has exactly one external sensor type: the colour sensor.
# Distance and force sensors do not exist in this simulator, so they are absent
# from the runtime too (importing them raises ImportError, exactly like a build
# that has no such device plugged in).

pupdevices.Motor = Motor
pupdevices.ColorSensor = ColorSensor

# ==========================================
# 5. pybricks.robotics.DriveBase
# ==========================================
robotics = _create_module("pybricks.robotics")
pybricks_pkg.robotics = robotics

class DriveBase:
    def __init__(self, left_motor, right_motor, wheel_diameter, axle_track):
        self.left_motor = left_motor
        self.right_motor = right_motor
        self.wheel_diameter = max(20.0, float(wheel_diameter))
        self.axle_track = max(40.0, float(axle_track))
        self._straight_speed = 260.0
        self._straight_accel = 550.0
        self._turn_rate = 160.0
        self._turn_accel = 450.0
        self._gyro = False
        self._dist_offset = 0.0
        self._ang_offset = 0.0
        self.reset()

    def _mm_per_deg(self):
        return (math.pi * self.wheel_diameter) / 360.0

    def use_gyro(self, use_gyro=True):
        self._gyro = bool(use_gyro)

    def settings(self, straight_speed=None, straight_acceleration=None, turn_rate=None, turn_acceleration=None):
        if straight_speed is None and straight_acceleration is None and turn_rate is None and turn_acceleration is None:
            return (int(self._straight_speed), int(self._straight_accel), int(self._turn_rate), int(self._turn_accel))
        if straight_speed is not None:
            self._straight_speed = max(20.0, abs(float(straight_speed)))
        if straight_acceleration is not None:
            self._straight_accel = max(50.0, abs(float(straight_acceleration)))
        if turn_rate is not None:
            self._turn_rate = max(15.0, abs(float(turn_rate)))
        if turn_acceleration is not None:
            self._turn_accel = max(50.0, abs(float(turn_acceleration)))

    def _raw_distance(self):
        avg_deg = (self.left_motor.angle() + self.right_motor.angle()) * 0.5
        return avg_deg * self._mm_per_deg()

    def _raw_angle(self):
        if self._gyro:
            return float(_br.imu_heading())
        diff_mm = (self.left_motor.angle() - self.right_motor.angle()) * self._mm_per_deg()
        return math.degrees(diff_mm / self.axle_track)

    def distance(self):
        _br.check_abort()
        return float(self._raw_distance() - self._dist_offset)

    def angle(self):
        _br.check_abort()
        return float(self._raw_angle() - self._ang_offset)

    def state(self):
        mm_per_deg = self._mm_per_deg()
        v_l = self.left_motor.speed() * mm_per_deg
        v_r = self.right_motor.speed() * mm_per_deg
        spd = (v_l + v_r) * 0.5
        tr = math.degrees((v_l - v_r) / self.axle_track)
        return (self.distance(), spd, self.angle(), tr)

    def reset(self):
        self._dist_offset = self._raw_distance()
        self._ang_offset = self._raw_angle()

    def drive(self, speed, turn_rate):
        _br.check_abort()
        # Positive turn_rate = Clockwise right turn -> left wheel faster than right wheel!
        turn_rad_s = math.radians(float(turn_rate))
        diff_mm_s = turn_rad_s * (self.axle_track * 0.5)
        v_left_mm = float(speed) + diff_mm_s
        v_right_mm = float(speed) - diff_mm_s
        deg_per_mm = 1.0 / self._mm_per_deg()
        self.left_motor.run(v_left_mm * deg_per_mm)
        self.right_motor.run(v_right_mm * deg_per_mm)

    def stop(self):
        self.left_motor.stop()
        self.right_motor.stop()

    def brake(self):
        self.left_motor.brake()
        self.right_motor.brake()

    def _finish_stop(self, then):
        if then == Stop.NONE:
            return
        if then == Stop.COAST:
            self.stop()
        elif then == Stop.BRAKE:
            self.brake()
        else:
            self.left_motor.hold()
            self.right_motor.hold()

    def straight(self, distance, then=Stop.HOLD, wait=True):
        _br.check_abort()
        dist = float(distance)
        if abs(dist) < 0.5:
            self._finish_stop(then)
            return

        start_d = self.distance()
        target_d = start_d + dist
        hold_heading = float(_br.imu_heading())
        direction = 1.0 if dist >= 0 else -1.0
        max_spd = self._straight_speed

        if not wait:
            self.drive(direction * max_spd, 0.0)
            return

        start_ms = float(_br.sim_time_ms())
        timeout_ms = (abs(dist) / max(30.0, max_spd)) * 1000.0 + 2500.0
        cur_spd = 40.0

        while True:
            _br.check_abort()
            rem = (target_d - self.distance()) * direction
            if rem <= 2.0:
                break
            if float(_br.sim_time_ms()) - start_ms > timeout_ms:
                break

            # Trapezoidal speed ramp-up and smooth deceleration
            cur_spd = min(max_spd, cur_spd + self._straight_accel * 0.01)
            decel_spd = max(38.0, math.sqrt(max(0.0, 2.0 * self._straight_accel * rem)) * 0.72)
            cmd_spd = min(cur_spd, decel_spd) * direction

            turn_corr = 0.0
            if self._gyro:
                heading_err = hold_heading - float(_br.imu_heading())
                turn_corr = max(-90.0, min(90.0, heading_err * 3.2))

            self.drive(cmd_spd, turn_corr)
            _br.sleep_ms(8.0)

        self._finish_stop(then)

    def turn(self, angle, then=Stop.HOLD, wait=True):
        _br.check_abort()
        ang = float(angle)
        if abs(ang) < 0.4:
            self._finish_stop(then)
            return

        start_h = float(_br.imu_heading()) if self._gyro else self.angle()
        target_h = start_h + ang
        direction = 1.0 if ang >= 0 else -1.0
        max_tr = self._turn_rate

        if not wait:
            self.drive(0.0, direction * max_tr)
            return

        start_ms = float(_br.sim_time_ms())
        timeout_ms = (abs(ang) / max(20.0, max_tr)) * 1000.0 + 2200.0

        while True:
            _br.check_abort()
            cur_h = float(_br.imu_heading()) if self._gyro else self.angle()
            rem = (target_h - cur_h) * direction
            if rem <= 0.8:
                break
            if float(_br.sim_time_ms()) - start_ms > timeout_ms:
                break

            cmd_tr = max(22.0, min(max_tr, rem * 3.8)) * direction
            self.drive(0.0, cmd_tr)
            _br.sleep_ms(8.0)

        self._finish_stop(then)

    def curve(self, radius, angle, then=Stop.HOLD, wait=True):
        _br.check_abort()
        r = float(radius)
        ang = float(angle)
        if abs(r) < 1.0 or abs(ang) < 0.5:
            self.turn(ang, then=then, wait=wait)
            return

        arc_mm = abs(math.radians(ang) * r)
        spd = self._straight_speed * (1.0 if r >= 0 else -1.0)
        turn_sign = 1.0 if ang >= 0 else -1.0
        tr = math.degrees(abs(spd) / max(10.0, abs(r))) * turn_sign

        start_h = float(_br.imu_heading())
        target_h = start_h + ang
        start_ms = float(_br.sim_time_ms())
        timeout_ms = (arc_mm / max(30.0, abs(spd))) * 1000.0 + 2500.0

        self.drive(spd, tr)
        if not wait:
            return

        while True:
            _br.check_abort()
            cur_h = float(_br.imu_heading())
            if abs(target_h - cur_h) <= 1.5:
                break
            if float(_br.sim_time_ms()) - start_ms > timeout_ms:
                break
            _br.sleep_ms(8.0)

        self._finish_stop(then)

robotics.DriveBase = DriveBase
`;
