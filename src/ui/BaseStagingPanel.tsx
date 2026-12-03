import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Box,
  Crosshair,
  RotateCw,
  Save,
  Trash2,
  Upload,
} from 'lucide-react';
import { CargoSlot, useProjectStore } from '../projects/useProjectStore';

const SLOT_LABEL: Record<CargoSlot, string> = {
  base: 'Base',
  mat: 'Mat',
  gripper: 'Grip',
  hopper: 'Hop',
  fork: 'Fork',
};

const SLOT_ICON: Record<Exclude<CargoSlot, 'base'>, string> = {
  mat: 'Mat',
  gripper: 'Grip',
  hopper: 'Hop',
  fork: 'Fork',
};

/**
 * Pre-run "Base Setup Mode": stage the robot inside the START base, load cargo
 * straight into the gripper / hopper / fork, and save reusable run presets.
 */
export const BaseStagingPanel: React.FC = () => {
  const project = useProjectStore((s) => s.getActiveProject());
  const baseSetupMode = useProjectStore((s) => s.baseSetupMode);
  const setBaseSetupMode = useProjectStore((s) => s.setBaseSetupMode);
  const setRobotSpawn = useProjectStore((s) => s.setRobotSpawn);
  const outsideStartBase = useProjectStore((s) => s.outsideStartBase);
  const cargoPlacement = useProjectStore((s) => s.cargoPlacement);
  const loadCargo = useProjectStore((s) => s.loadCargo);
  const saveRunPreset = useProjectStore((s) => s.saveRunPreset);
  const applyRunPreset = useProjectStore((s) => s.applyRunPreset);
  const deleteRunPreset = useProjectStore((s) => s.deleteRunPreset);
  const simState = useProjectStore((s) => s.simState);
  const telemetry = useProjectStore((s) => s.telemetry);

  const robot = project.robots.find((r) => r.id === project.activeRobotId) || project.robots[0];
  const [presetName, setPresetName] = useState('');

  const cargoItems = useMemo(
    () =>
      project.missionModels.filter(
        (m) =>
          m.id.startsWith('rfb-aid-') ||
          m.id.startsWith('rfb-book-') ||
          m.id.startsWith('rfb-waste-') ||
          m.kind === 'lego-flower' ||
          m.kind === 'lego-bush' ||
          m.kind === 'lego-tree'
      ),
    [project.missionModels]
  );

  const baseDistance = Math.hypot(robot.spawnPositionMm[0], robot.spawnPositionMm[1]);
  const locked = simState === 'running';

  return (
    <div className="h-full overflow-y-auto bg-ide-panel text-slate-200 p-3 space-y-3">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-1.5">
          <Crosshair className="w-4 h-4 text-cyan-400" />
          <h2 className="text-xs font-bold uppercase tracking-wide text-slate-100">
            Base Setup Mode
          </h2>
        </div>
        <button
          type="button"
          onClick={() => setBaseSetupMode(!baseSetupMode)}
          className={`px-2 py-1 rounded-md text-[11px] font-bold border ${
            baseSetupMode
              ? 'bg-cyan-500 text-slate-950 border-cyan-400'
              : 'bg-ide-surface border-ide-border text-cyan-300 hover:bg-ide-hover'
          }`}
        >
          {baseSetupMode ? 'Staging ON' : 'Staging OFF'}
        </button>
      </div>

      <p className="text-[10px] text-slate-400 leading-snug">
        Drag the robot on the mat inside the black START arc, or fine tune it here. The launch
        penalty is applied if any part of the robot or its attachments leaves the base.
      </p>

      {outsideStartBase ? (
        <div className="flex items-start gap-1.5 rounded-md border border-red-500/50 bg-red-500/10 px-2 py-1.5 text-[10px] text-red-300">
          <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
          <span>
            Robot projects outside the START boundary — a <b>-10 pts</b> launch penalty will be
            logged when the run starts.
          </span>
        </div>
      ) : (
        <div className="rounded-md border border-emerald-500/40 bg-emerald-500/10 px-2 py-1.5 text-[10px] text-emerald-300">
          Inside START base ({Math.round(baseDistance)} mm from the corner).
        </div>
      )}

      {/* Robot placement */}
      <div className="space-y-1.5">
        <label className="block">
          <div className="flex justify-between text-[10px] text-slate-400">
            <span>Robot X</span>
            <span className="font-mono text-slate-200">{Math.round(robot.spawnPositionMm[0])} mm</span>
          </div>
          <input
            type="range"
            min={30}
            max={380}
            step={1}
            disabled={locked}
            value={robot.spawnPositionMm[0]}
            onChange={(e) =>
              setRobotSpawn([Number(e.target.value), robot.spawnPositionMm[1]], robot.spawnHeadingDeg)
            }
            className="w-full accent-cyan-400 h-1.5"
          />
        </label>
        <label className="block">
          <div className="flex justify-between text-[10px] text-slate-400">
            <span>Robot Z</span>
            <span className="font-mono text-slate-200">{Math.round(robot.spawnPositionMm[1])} mm</span>
          </div>
          <input
            type="range"
            min={30}
            max={380}
            step={1}
            disabled={locked}
            value={robot.spawnPositionMm[1]}
            onChange={(e) =>
              setRobotSpawn([robot.spawnPositionMm[0], Number(e.target.value)], robot.spawnHeadingDeg)
            }
            className="w-full accent-cyan-400 h-1.5"
          />
        </label>
        <label className="block">
          <div className="flex justify-between text-[10px] text-slate-400">
            <span>Heading</span>
            <span className="font-mono text-slate-200">{Math.round(robot.spawnHeadingDeg)}°</span>
          </div>
          <input
            type="range"
            min={-180}
            max={180}
            step={1}
            disabled={locked}
            value={robot.spawnHeadingDeg}
            onChange={(e) => setRobotSpawn(robot.spawnPositionMm, Number(e.target.value))}
            className="w-full accent-cyan-400 h-1.5"
          />
        </label>
        <div className="flex gap-1">
          {[-15, -5, 5, 15].map((d) => (
            <button
              key={d}
              type="button"
              disabled={locked}
              onClick={() => setRobotSpawn(robot.spawnPositionMm, robot.spawnHeadingDeg + d)}
              className="flex-1 flex items-center justify-center gap-0.5 px-1 py-1 rounded bg-ide-surface hover:bg-ide-hover border border-ide-border text-[10px] font-mono disabled:opacity-40"
            >
              <RotateCw className="w-2.5 h-2.5" />
              {d > 0 ? `+${d}` : d}
            </button>
          ))}
        </div>
      </div>

      {/* Cargo loading */}
      <div className="border-t border-ide-border pt-2 space-y-1">
        <div className="flex items-center gap-1 text-[10px] font-semibold text-slate-300">
          <Box className="w-3 h-3" /> Cargo ({cargoItems.length} base items)
        </div>
        <div className="max-h-56 overflow-y-auto space-y-1 pr-1">
          {cargoItems.map((m) => {
            const slot = cargoPlacement[m.id] ?? 'base';
            return (
              <div
                key={m.id}
                className="rounded border border-ide-border bg-ide-bg px-1.5 py-1"
              >
                <div className="flex items-center gap-1">
                  <span className="text-[10px] truncate flex-1">{m.name}</span>
                  <span className="text-[9px] font-mono text-cyan-300">{SLOT_LABEL[slot]}</span>
                </div>
                <div className="flex gap-1 mt-1">
                  {(Object.keys(SLOT_ICON) as Exclude<CargoSlot, 'base'>[]).map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => loadCargo(m.id, s)}
                      className="flex-1 px-1 py-0.5 rounded bg-ide-surface hover:bg-cyan-600 hover:text-slate-950 border border-ide-border text-[9px] font-semibold"
                      title={
                        s === 'mat'
                          ? 'Place on the mat in front of the robot'
                          : `Load directly into the ${s}`
                      }
                    >
                      {SLOT_ICON[s]}
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Run presets */}
      <div className="border-t border-ide-border pt-2 space-y-1">
        <div className="flex items-center gap-1 text-[10px] font-semibold text-slate-300">
          <Save className="w-3 h-3" /> Run presets
        </div>
        <div className="flex gap-1">
          <input
            value={presetName}
            onChange={(e) => setPresetName(e.target.value)}
            placeholder="Run 1: Recycling + Sponge"
            className="flex-1 bg-ide-bg border border-ide-border rounded px-1.5 py-1 text-[10px]"
          />
          <button
            type="button"
            onClick={() => {
              saveRunPreset(presetName);
              setPresetName('');
            }}
            className="px-2 py-1 rounded bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-[10px] font-bold"
          >
            Save
          </button>
        </div>
        <div className="space-y-1">
          {(project.runPresets ?? []).map((preset) => (
            <div
              key={preset.id}
              className="flex items-center gap-1 rounded border border-ide-border bg-ide-bg px-1.5 py-1"
            >
              <span className="text-[10px] truncate flex-1">{preset.name}</span>
              <span className="text-[9px] font-mono text-slate-500">
                ({preset.spawnPositionMm[0]},{preset.spawnPositionMm[1]})
              </span>
              <button
                type="button"
                onClick={() => applyRunPreset(preset.id)}
                className="p-0.5 rounded hover:bg-emerald-600/30 text-emerald-300"
                title="Apply this preset"
              >
                <ArrowRight className="w-3 h-3" />
              </button>
              <button
                type="button"
                onClick={() => deleteRunPreset(preset.id)}
                className="p-0.5 rounded hover:bg-red-600/30 text-slate-500 hover:text-red-400"
                title="Delete preset"
              >
                <Trash2 className="w-3 h-3" />
              </button>
            </div>
          ))}
          {(project.runPresets ?? []).length === 0 ? (
            <p className="text-[10px] text-slate-500 italic">No presets saved yet.</p>
          ) : null}
        </div>
      </div>

      <div className="rounded-md bg-ide-bg border border-ide-border px-2 py-1.5 text-[9px] text-slate-500">
        Live: ({telemetry.robotXMm}, {telemetry.robotZMm}) mm · {telemetry.headingDeg}° ·{' '}
        {telemetry.score} pts
      </div>
    </div>
  );
};
