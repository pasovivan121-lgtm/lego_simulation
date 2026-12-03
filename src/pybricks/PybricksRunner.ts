import { playHubBeep } from '../physics/audioSynth';
import { RapierPhysicsWorld } from '../physics/RapierPhysicsWorld';
import { LegoPort, RobotBuild, TelemetrySnapshot } from '../projects/types';
import { useProjectStore } from '../projects/useProjectStore';
import {
  CTRL_ABORT_FLAG,
  CTRL_PAUSE_FLAG,
  SAB_BYTE_LENGTH,
  WorkerBridgeCommand,
  WorkerToMainMessage,
  writeTelemetryToFloatArray,
} from './sharedBridge';

/**
 * Main-thread coordinator managing the Pyodide Web Worker, SharedArrayBuffer
 * zero-copy telemetry synchronization, and physics command dispatch.
 */
class PybricksRunnerController {
  private worker: Worker | null = null;
  private sab: SharedArrayBuffer | null = null;
  private ctrlInt32: Int32Array | null = null;
  private telemF64: Float64Array | null = null;
  private fallbackBuf: number[] = new Array<number>(96).fill(0);

  private physicsWorld: RapierPhysicsWorld | null = null;
  public workerReady = false;
  public lastErrorLine: number | null = null;
  public lastErrorMessage: string | null = null;
  private errorListeners = new Set<(line: number | null, msg: string | null) => void>();

  public attachPhysicsWorld(world: RapierPhysicsWorld | null): void {
    this.physicsWorld = world;
  }

  public onEditorErrorChange(cb: (line: number | null, msg: string | null) => void): () => void {
    this.errorListeners.add(cb);
    return () => {
      this.errorListeners.delete(cb);
    };
  }

  private notifyError(line: number | null, msg: string | null): void {
    this.lastErrorLine = line;
    this.lastErrorMessage = msg;
    for (const cb of this.errorListeners) {
      cb(line, msg);
    }
  }

  public initWorker(): void {
    if (this.worker || typeof Worker === 'undefined') return;

    if (typeof SharedArrayBuffer !== 'undefined' && window.crossOriginIsolated) {
      this.sab = new SharedArrayBuffer(SAB_BYTE_LENGTH);
      this.ctrlInt32 = new Int32Array(this.sab, 0, 16);
      this.telemF64 = new Float64Array(this.sab, 64, 96);
    }

    this.worker = new Worker(new URL('./pybricksWorker.ts', import.meta.url), {
      type: 'module',
    });

    this.worker.onmessage = (ev: MessageEvent<WorkerToMainMessage>) => {
      this.handleWorkerMessage(ev.data);
    };

    this.worker.postMessage({ type: 'init', sab: this.sab });
  }

  private handleWorkerMessage(msg: WorkerToMainMessage): void {
    const store = useProjectStore.getState();

    switch (msg.type) {
      case 'ready':
        this.workerReady = true;
        store.appendConsoleLog('system', 'Pyodide Python 3.12 + pybricks v3.5 bridge ready.');
        break;

      case 'status':
        store.appendConsoleLog('info', msg.message);
        break;

      case 'stdout':
        store.appendConsoleLog('stdout', msg.text);
        break;

      case 'stderr':
        store.appendConsoleLog('stderr', msg.text);
        if (msg.errorLine) {
          this.notifyError(msg.errorLine, msg.text);
        }
        break;

      case 'cmd':
        this.executeBridgeCommand(msg.cmd);
        break;

      case 'finished':
        this.stopAllMotors();
        if (store.simState === 'running') {
          store.setSimState('stopped');
        }
        if (msg.success) {
          store.appendConsoleLog('system', 'Program finished cleanly.');
        } else if (msg.errorLine) {
          this.notifyError(msg.errorLine, msg.errorMessage ?? 'Python execution error');
        }
        break;
    }
  }

  private executeBridgeCommand(cmd: WorkerBridgeCommand): void {
    if (!this.physicsWorld) return;
    switch (cmd.kind) {
      case 'motor_vel':
        this.physicsWorld.commandMotorVelocity(cmd.port, cmd.speedDegPerSec);
        break;
      case 'motor_target':
        this.physicsWorld.commandMotorTarget(cmd.port, cmd.speedDegPerSec, cmd.targetAngleDeg);
        break;
      case 'motor_stop':
        this.physicsWorld.commandMotorStop(cmd.port, cmd.stopMode);
        break;
      case 'motor_reset':
        this.physicsWorld.resetMotorEncoder(cmd.port, cmd.angleDeg);
        break;
      case 'imu_reset':
        this.physicsWorld.resetImuHeading(cmd.angleDeg);
        break;
      case 'hub_light':
        this.physicsWorld.setHubLightColor(cmd.hexColor);
        break;
      case 'hub_beep':
        playHubBeep(cmd.frequencyHz, cmd.durationMs);
        break;
    }
  }

  private stopAllMotors(): void {
    if (!this.physicsWorld) return;
    (['A', 'B', 'C', 'D', 'E', 'F'] as LegoPort[]).forEach((p) => {
      this.physicsWorld?.commandMotorStop(p, 'brake');
    });
  }

  public syncTelemetryToWorker(snap: TelemetrySnapshot, robot?: RobotBuild): void {
    if (this.telemF64) {
      writeTelemetryToFloatArray(this.telemF64, snap, robot);
    } else if (this.worker) {
      writeTelemetryToFloatArray(this.fallbackBuf, snap, robot);
      const state = useProjectStore.getState().simState;
      this.worker.postMessage({
        type: 'snapshot_fallback',
        f64: this.fallbackBuf,
        paused: state === 'paused',
        aborted: state === 'stopped',
      });
    }
  }

  public startScript(code: string, scriptName: string): void {
    this.initWorker();
    this.notifyError(null, null);

    const store = useProjectStore.getState();
    store.clearRunHistory();
    store.appendConsoleLog('system', `▶ Running ${scriptName}...`);

    // Immediately push current telemetry & CAD motor directions before worker starts
    if (this.physicsWorld?.ready) {
      const activeProj = store.getActiveProject();
      const activeRobot =
        activeProj.robots.find((r) => r.id === activeProj.activeRobotId) || activeProj.robots[0];
      this.syncTelemetryToWorker(this.physicsWorld.sampleTelemetry(), activeRobot);
    }

    if (this.ctrlInt32) {
      Atomics.store(this.ctrlInt32, CTRL_ABORT_FLAG, 0);
      Atomics.store(this.ctrlInt32, CTRL_PAUSE_FLAG, 0);
      Atomics.notify(this.ctrlInt32, CTRL_ABORT_FLAG);
      Atomics.notify(this.ctrlInt32, CTRL_PAUSE_FLAG);
    }

    store.setSimState('running');
    this.worker?.postMessage({ type: 'run', code, scriptName });
  }

  public setPaused(paused: boolean): void {
    const store = useProjectStore.getState();
    if (this.ctrlInt32) {
      Atomics.store(this.ctrlInt32, CTRL_PAUSE_FLAG, paused ? 1 : 0);
      Atomics.notify(this.ctrlInt32, CTRL_PAUSE_FLAG);
    }
    store.setSimState(paused ? 'paused' : 'running');
  }

  public abortExecution(): void {
    if (this.ctrlInt32) {
      Atomics.store(this.ctrlInt32, CTRL_ABORT_FLAG, 1);
      Atomics.store(this.ctrlInt32, CTRL_PAUSE_FLAG, 0);
      Atomics.notify(this.ctrlInt32, CTRL_ABORT_FLAG);
      Atomics.notify(this.ctrlInt32, CTRL_PAUSE_FLAG);
    } else if (this.worker) {
      // Non-SAB fallback: terminate & re-init worker so Stop is always instant
      this.worker.terminate();
      this.worker = null;
      this.workerReady = false;
      this.initWorker();
    }
    this.stopAllMotors();
    useProjectStore.getState().setSimState('stopped');
  }
}

export const pybricksRunner = new PybricksRunnerController();
