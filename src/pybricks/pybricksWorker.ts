import { PYBRICKS_BOOTSTRAP_PYTHON } from './pybricksPythonSource';
import {
  CTRL_ABORT_FLAG,
  CTRL_PAUSE_FLAG,
   LegoPort,
  MainToWorkerMessage,
  portToIndex,
  TELEM_ANG_VEL,
  TELEM_CAD_DIR_BASE,
  TELEM_CS_COLOR_BASE,
  TELEM_CS_HSV_BASE,
  TELEM_CS_REFL_BASE,
  TELEM_CS_RGB_BASE,
  TELEM_FS_PRESS_BASE,
  TELEM_HEADING,
  TELEM_MOTOR_ANGLE_BASE,
  TELEM_MOTOR_SPEED_BASE,
  TELEM_MOTOR_STALL_BASE,
  TELEM_SIM_MS,
  TELEM_US_DIST_BASE,
  WorkerBridgeCommand,
  WorkerToMainMessage,
} from './sharedBridge';

interface PyodideInstance {
  runPython: (code: string) => unknown;
  runPythonAsync: (code: string) => Promise<unknown>;
  registerJsModule: (name: string, module: Record<string, unknown>) => void;
  setStdout: (options: { batched: (msg: string) => void }) => void;
  setStderr: (options: { batched: (msg: string) => void }) => void;
}

let pyodide: PyodideInstance | null = null;
let pyodideLoadingPromise: Promise<PyodideInstance> | null = null;

let ctrlInt32: Int32Array | null = null;
let telemF64: Float64Array | null = null;

// Fallback buffers when SharedArrayBuffer is unavailable
const fallbackF64 = new Float64Array(96);
let fallbackAborted = false;
let fallbackPaused = false;
let fallbackLocalStartMs = performance.now();

function post(msg: WorkerToMainMessage): void {
  self.postMessage(msg);
}

function postCmd(cmd: WorkerBridgeCommand): void {
  post({ type: 'cmd', cmd });
}

function readF64(index: number): number {
  if (telemF64) {
    return telemF64[index];
  }
  if (index === TELEM_SIM_MS) {
    return performance.now() - fallbackLocalStartMs;
  }
  return fallbackF64[index];
}

function isAborted(): boolean {
  if (ctrlInt32) {
    return Atomics.load(ctrlInt32, CTRL_ABORT_FLAG) === 1;
  }
  return fallbackAborted;
}

function isPaused(): boolean {
  if (ctrlInt32) {
    return Atomics.load(ctrlInt32, CTRL_PAUSE_FLAG) === 1;
  }
  return fallbackPaused;
}

function createBridgeModule() {
  return {
    check_abort: () => {
      if (isAborted()) {
        throw new Error('__BRICKSIM_ABORT__');
      }
      // Block cleanly while user pauses simulation
      while (isPaused() && !isAborted() && ctrlInt32) {
        Atomics.wait(ctrlInt32, CTRL_PAUSE_FLAG, 1, 25);
      }
      if (isAborted()) {
        throw new Error('__BRICKSIM_ABORT__');
      }
    },

    sim_time_ms: () => readF64(TELEM_SIM_MS),

    sleep_ms: (durationMs: number) => {
      const startSimMs = readF64(TELEM_SIM_MS);
      const targetSimMs = startSimMs + durationMs;

      if (ctrlInt32 && telemF64) {
        while (!isAborted()) {
          if (isPaused()) {
            Atomics.wait(ctrlInt32, CTRL_PAUSE_FLAG, 1, 20);
            continue;
          }
          const nowSim = telemF64[TELEM_SIM_MS];
          const remaining = targetSimMs - nowSim;
          if (remaining <= 0.5) break;
          Atomics.wait(ctrlInt32, CTRL_ABORT_FLAG, 0, Math.min(8, Math.max(1, Math.floor(remaining))));
        }
      } else {
        // Non-SAB synchronous fallback delay
        const wallEnd = performance.now() + durationMs;
        while (performance.now() < wallEnd && !fallbackAborted) {
          // spin-wait fallback only when SAB disabled
        }
      }

      if (isAborted()) {
        throw new Error('__BRICKSIM_ABORT__');
      }
    },

    imu_heading: () => readF64(TELEM_HEADING),
    imu_angular_velocity: () => readF64(TELEM_ANG_VEL),
    imu_reset: (angleDeg: number) => postCmd({ kind: 'imu_reset', angleDeg }),

    hub_light: (hexColor: string) => postCmd({ kind: 'hub_light', hexColor }),
    hub_beep: (frequencyHz: number, durationMs: number) =>
      postCmd({ kind: 'hub_beep', frequencyHz, durationMs }),

    cad_motor_dir: (port: string) => readF64(TELEM_CAD_DIR_BASE + portToIndex(port as LegoPort)),
    motor_angle: (port: string) => readF64(TELEM_MOTOR_ANGLE_BASE + portToIndex(port as LegoPort)),
    motor_speed: (port: string) => readF64(TELEM_MOTOR_SPEED_BASE + portToIndex(port as LegoPort)),
    motor_stalled: (port: string) =>
      readF64(TELEM_MOTOR_STALL_BASE + portToIndex(port as LegoPort)) > 0.5,

    motor_vel: (port: string, speedDegPerSec: number) =>
      postCmd({ kind: 'motor_vel', port: port as LegoPort, speedDegPerSec }),
    motor_target: (port: string, speedDegPerSec: number, targetAngleDeg: number) =>
      postCmd({
        kind: 'motor_target',
        port: port as LegoPort,
        speedDegPerSec,
        targetAngleDeg,
      }),
    motor_stop: (port: string, stopMode: 'coast' | 'brake' | 'hold') =>
      postCmd({ kind: 'motor_stop', port: port as LegoPort, stopMode }),
    motor_reset: (port: string, angleDeg: number) =>
      postCmd({ kind: 'motor_reset', port: port as LegoPort, angleDeg }),

    cs_reflection: (port: string) => readF64(TELEM_CS_REFL_BASE + portToIndex(port as LegoPort)),
    cs_color: (port: string) => readF64(TELEM_CS_COLOR_BASE + portToIndex(port as LegoPort)),
    cs_rgb: (port: string) => {
      const base = TELEM_CS_RGB_BASE + portToIndex(port as LegoPort) * 3;
      return [readF64(base), readF64(base + 1), readF64(base + 2)];
    },
    cs_hsv: (port: string) => {
      const base = TELEM_CS_HSV_BASE + portToIndex(port as LegoPort) * 3;
      return [readF64(base), readF64(base + 1), readF64(base + 2)];
    },


  };
}

async function ensurePyodideLoaded(): Promise<PyodideInstance> {
  if (pyodide) return pyodide;
  if (pyodideLoadingPromise) return pyodideLoadingPromise;

  pyodideLoadingPromise = (async () => {
    post({ type: 'status', message: 'Loading local Pyodide Python 3.12 WebAssembly runtime...' });
    let pyodideMod: {
      loadPyodide: (cfg: { indexURL: string }) => Promise<PyodideInstance>;
    };
    let indexURL = new URL('/pyodide/', self.location.href).href;

    try {
      // The runtime ships in /public and must be loaded by URL at runtime.
      // Building the specifier with new URL() keeps Vite from trying to resolve
      // or rewrite it as source (which fails for /public assets).
      const localUrl = new URL('pyodide.mjs', indexURL).href;
      pyodideMod = (await import(/* @vite-ignore */ localUrl)) as typeof pyodideMod;
    } catch (err) {
      post({
        type: 'status',
        message: `Local Pyodide unavailable (${err instanceof Error ? err.message : String(err)}), using CDN copy.`,
      });
      indexURL = 'https://cdn.jsdelivr.net/pyodide/v0.27.2/full/';
      pyodideMod = (await import(/* @vite-ignore */ `${indexURL}pyodide.mjs`)) as typeof pyodideMod;
    }

    const instance = await pyodideMod.loadPyodide({ indexURL });

    instance.setStdout({
      batched: (msg: string) => {
        post({ type: 'stdout', text: msg });
      },
    });
    instance.setStderr({
      batched: (msg: string) => {
        post({ type: 'stderr', text: msg });
      },
    });

    instance.registerJsModule('_bricksim_bridge', createBridgeModule());
    instance.runPython(PYBRICKS_BOOTSTRAP_PYTHON);

    pyodide = instance;
    post({ type: 'ready', runtime: 'pyodide' });
    return instance;
  })().catch((err) => {
    pyodideLoadingPromise = null;
    throw err;
  });

  return pyodideLoadingPromise;
}

function extractUserErrorLine(errText: string): number | undefined {
  // Match File "<exec>", line N or File "user_script.py", line N
  const matches = [...errText.matchAll(/File "(?:<exec>|[^"]*\.py)", line (\d+)/g)];
  if (matches.length > 0) {
    const last = matches[matches.length - 1];
    return parseInt(last[1], 10);
  }
  return undefined;
}

self.onmessage = async (ev: MessageEvent<MainToWorkerMessage>) => {
  const msg = ev.data;

  if (msg.type === 'init') {
    if (msg.sab) {
      ctrlInt32 = new Int32Array(msg.sab, 0, 16);
      telemF64 = new Float64Array(msg.sab, 64, 96);
    }
    try {
      await ensurePyodideLoaded();
    } catch (err) {
      post({
        type: 'stderr',
        text: `Pyodide load notice: ${err instanceof Error ? err.message : String(err)}`,
      });
    }
    return;
  }

  if (msg.type === 'snapshot_fallback') {
    fallbackF64.set(msg.f64);
    fallbackPaused = msg.paused;
    fallbackAborted = msg.aborted;
    return;
  }

  if (msg.type === 'run') {
    fallbackAborted = false;
    fallbackLocalStartMs = performance.now();

    try {
      const py = await ensurePyodideLoaded();
      // Re-run pybricks bootstrap to reset fresh IMU/StopWatch state per run
      py.runPython(PYBRICKS_BOOTSTRAP_PYTHON);

      // Execute user script with clean filename so tracebacks show exact line numbers
      const escapedCode = JSON.stringify(msg.code);
      const escapedName = JSON.stringify(msg.scriptName || 'main.py');
      await py.runPythonAsync(`
_user_globals = {"__name__": "__main__"}
exec(compile(${escapedCode}, ${escapedName}, "exec"), _user_globals)
`);
      post({ type: 'finished', success: true });
    } catch (err) {
      const text = err instanceof Error ? err.message : String(err);
      if (text.includes('__BRICKSIM_ABORT__')) {
        post({ type: 'finished', success: true });
        return;
      }
      const errorLine = extractUserErrorLine(text);
      post({ type: 'stderr', text, errorLine });
      post({
        type: 'finished',
        success: false,
        errorMessage: text,
        errorLine,
      });
    }
  }
};
