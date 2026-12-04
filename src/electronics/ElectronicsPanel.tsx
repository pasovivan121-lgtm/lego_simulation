import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Boxes,
  Cpu,
  Play,
  Plus,
  Square,
  Trash2,
  Upload,
  Usb,
  Wand2,
  Zap,
} from 'lucide-react';
import { BOARDS, getBoard, ioPinsOf } from './boards';
import { COMPONENT_LIST, getComponentDef } from './parts';
import { autoWire, autoWireOne, findCapabilityProblems, findPinConflicts } from './wiring';
import {
  BoardId,
  DiyComponentConfig,
  DiyComponentKind,
  DiyMount,
  SketLanguage,
} from './hardwareTypes';
import { ELECTRONICS_TEMPLATES } from './templates';
import { createDefaultElectronics } from './defaults';
import { electronicsRuntime } from './runtime';
import { useElectronicsSnapshot } from './useElectronicsSnapshot';
import { useProjectStore } from '../projects/useProjectStore';
import { readFileAsProjectAsset } from '../scene/ModelImporter';

type PanelTab = 'wiring' | 'code' | 'monitor';

const MOUNTS: { id: DiyMount; label: string }[] = [
  { id: 'robot-top', label: 'Deck' },
  { id: 'robot-left', label: 'Left drive' },
  { id: 'robot-right', label: 'Right drive' },
  { id: 'bench', label: 'Bench' },
];

export const ElectronicsPanel: React.FC = () => {
  const project = useProjectStore((s) => s.getActiveProject());
  const updateElectronics = useProjectStore((s) => s.updateElectronics);
  const addDiyComponent = useProjectStore((s) => s.addDiyComponent);
  const updateDiyComponent = useProjectStore((s) => s.updateDiyComponent);
  const removeDiyComponent = useProjectStore((s) => s.removeDiyComponent);
  const applyElectronicsTemplate = useProjectStore((s) => s.applyElectronicsTemplate);
  const addAsset = useProjectStore((s) => s.addAsset);

  const config = project.electronics ?? createDefaultElectronics();
  const board = getBoard(config.boardId);
  const snapshot = useElectronicsSnapshot();

  const [tab, setTab] = useState<PanelTab>('wiring');
  const [newKind, setNewKind] = useState<DiyComponentKind>('tt-motor-l298n');
  const [arduinoDraft, setArduinoDraft] = useState(config.arduinoSketch);
  const [pythonDraft, setPythonDraft] = useState(config.micropythonSketch);
  const [importError, setImportError] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);

  // Templates / external edits replace the sketches: pull them into the editors.
  useEffect(() => {
    setArduinoDraft(config.arduinoSketch);
  }, [config.arduinoSketch]);
  useEffect(() => {
    setPythonDraft(config.micropythonSketch);
  }, [config.micropythonSketch]);

  // Debounced persistence so typing in the editor does not hammer IndexedDB.
  useEffect(() => {
    if (arduinoDraft === config.arduinoSketch) return;
    const timer = setTimeout(() => updateElectronics({ arduinoSketch: arduinoDraft }), 450);
    return () => clearTimeout(timer);
  }, [arduinoDraft, config.arduinoSketch, updateElectronics]);
  useEffect(() => {
    if (pythonDraft === config.micropythonSketch) return;
    const timer = setTimeout(() => updateElectronics({ micropythonSketch: pythonDraft }), 450);
    return () => clearTimeout(timer);
  }, [pythonDraft, config.micropythonSketch, updateElectronics]);

  useEffect(() => () => electronicsRuntime.stop(), []);

  const conflicts = useMemo(() => findPinConflicts(config.components), [config.components]);
  const problems = useMemo(
    () => findCapabilityProblems(config.boardId, config.components),
    [config.boardId, config.components]
  );

  const activeSketch = config.language === 'arduino' ? arduinoDraft : pythonDraft;

  const handleBoardChange = (boardId: BoardId) => {
    const rewired = autoWire(
      boardId,
      config.components.map((c) => ({ id: c.id, kind: c.kind, name: c.name, mount: c.mount }))
    );
    updateElectronics({ boardId, components: rewired });
  };

  const handleAddComponent = () => {
    const def = getComponentDef(newKind);
    const id = `diy-${newKind}-${Date.now().toString(36)}`;
    const pins = autoWireOne(config.boardId, newKind, config.components, id);
    const component: DiyComponentConfig = {
      id,
      kind: newKind,
      name: def.label,
      pins,
      mount: def.category === 'Motor' ? 'robot-top' : 'robot-top',
      offsetMm: [0, 0, 0],
      rotationDeg: 0,
      params:
        newKind === 'potentiometer'
          ? { potValue: 512 }
          : newKind === 'tcrt5000-array'
          ? { spacingMm: 12 }
          : undefined,
    };
    addDiyComponent(component);
  };

  const handleRun = () => {
    void electronicsRuntime.start({
      ...config,
      arduinoSketch: arduinoDraft,
      micropythonSketch: pythonDraft,
    });
  };

  const handleChassisImport = async (files: FileList | null) => {
    const file = files?.[0];
    if (!file) return;
    if (!/\.(glb|gltf|stl)$/i.test(file.name)) {
      setImportError('Tinkercad exports must be binary .glb, .gltf or .stl');
      return;
    }
    setImporting(true);
    setImportError(null);
    try {
      const { asset, inferredDimensionsMm } = await readFileAsProjectAsset(file);
      addAsset(asset);
      updateElectronics({
        chassis: {
          assetId: asset.id,
          name: file.name,
          scalePct: 100,
          offsetMm: [0, 0, 0],
          rotationDeg: 0,
          collider: 'box',
          dimensionsMm: inferredDimensionsMm,
          format: asset.format === 'stl' ? 'stl' : asset.format === 'gltf' ? 'gltf' : 'glb',
        },
      });
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'Import failed');
    } finally {
      setImporting(false);
    }
  };

  const potentiometers = config.components.filter((c) => c.kind === 'potentiometer');
  const sensorComponents = config.components.filter((c) => {
    const def = getComponentDef(c.kind);
    return def.category === 'Sensor' || def.category === 'Input';
  });

  const setLanguage = (language: SketLanguage) => updateElectronics({ language });

  return (
    <div className="h-full flex flex-col bg-ide-panel text-slate-200 min-h-0">
      {/* HEADER */}
      <div className="shrink-0 px-2.5 py-2 border-b border-ide-border flex flex-wrap items-center gap-1.5">
        <div className="flex items-center gap-1.5 mr-auto min-w-0">
          <Cpu className="w-4 h-4 text-amber-400 shrink-0" />
          <span className="text-xs font-bold truncate">DIY Electronics</span>
          <span className="text-[10px] text-slate-500 truncate hidden xl:inline">
            {board.name} · {board.logic}
          </span>
        </div>

        {snapshot.running ? (
          <button
            type="button"
            onClick={() => electronicsRuntime.stop()}
            className="flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-red-500 hover:bg-red-400 text-slate-950 text-[11px] font-bold"
          >
            <Square className="w-3 h-3 fill-current" /> Stop
          </button>
        ) : (
          <button
            type="button"
            onClick={handleRun}
            className="flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-[11px] font-bold"
          >
            <Play className="w-3 h-3 fill-current" /> Run sketch
          </button>
        )}
      </div>

      {/* TABS */}
      <div className="shrink-0 flex items-center gap-0.5 px-1.5 py-1 border-b border-ide-border">
        {(
          [
            ['wiring', 'Wiring', Zap],
            ['code', 'Code', Usb],
            ['monitor', 'Serial & Pins', Boxes],
          ] as [PanelTab, string, React.ComponentType<{ className?: string }>][]
        ).map(([id, label, Icon]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`flex items-center gap-1 px-2 py-1 rounded text-[11px] font-semibold ${
              tab === id
                ? 'bg-ide-surface text-amber-400 border border-amber-500/40'
                : 'text-slate-400 hover:text-slate-200 border border-transparent'
            }`}
          >
            <Icon className="w-3 h-3" />
            {label}
          </button>
        ))}
        <span
          className={`ml-auto text-[10px] font-mono px-1.5 py-0.5 rounded ${
            snapshot.running ? 'bg-emerald-500/20 text-emerald-300' : 'bg-slate-800 text-slate-400'
          }`}
        >
          {snapshot.running ? `${(snapshot.elapsedMs / 1000).toFixed(1)}s` : 'idle'}
        </span>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto p-2.5 space-y-2.5">
        {(conflicts.length > 0 || problems.length > 0) && tab !== 'monitor' ? (
          <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-2 py-1.5 space-y-0.5">
            {conflicts.map((c) => (
              <div key={c.pin} className="flex items-start gap-1 text-[11px] text-amber-200">
                <AlertTriangle className="w-3 h-3 mt-0.5 shrink-0" />
                <span>
                  Pin conflict on <b>{c.pin}</b>: {c.owners.join(' + ')}
                </span>
              </div>
            ))}
            {problems.map((p) => (
              <div key={p} className="flex items-start gap-1 text-[11px] text-amber-200">
                <AlertTriangle className="w-3 h-3 mt-0.5 shrink-0" />
                <span>{p}</span>
              </div>
            ))}
          </div>
        ) : null}

        {snapshot.error ? (
          <div className="rounded-lg border border-red-500/40 bg-red-500/10 px-2 py-1.5 text-[11px] text-red-200 font-mono whitespace-pre-wrap">
            {snapshot.error}
          </div>
        ) : null}

        {/* ============== WIRING TAB ============== */}
        {tab === 'wiring' ? (
          <>
            <section className="rounded-lg border border-ide-border bg-ide-surface/60 p-2 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold text-slate-300">Microcontroller board</span>
                <select
                  value={config.boardId}
                  onChange={(e) => handleBoardChange(e.target.value as BoardId)}
                  className="bg-ide-bg border border-ide-border rounded px-1.5 py-1 text-[11px]"
                >
                  {BOARDS.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
              </div>
              <p className="text-[10px] text-slate-400">
                {board.mcu} · {board.logic}
                {board.badge ? ` · ${board.badge}` : ''}
              </p>
              <p className="text-[10px] text-cyan-300/80 font-mono">{board.note}</p>
            </section>

            <section className="rounded-lg border border-ide-border bg-ide-surface/60 p-2 space-y-1.5">
              <div className="flex items-center gap-1.5">
                <span className="text-[11px] font-bold text-slate-300 mr-auto">
                  Components ({config.components.length})
                </span>
                <select
                  value={newKind}
                  onChange={(e) => setNewKind(e.target.value as DiyComponentKind)}
                  className="bg-ide-bg border border-ide-border rounded px-1 py-1 text-[10px] max-w-[150px]"
                >
                  {COMPONENT_LIST.map((def) => (
                    <option key={def.kind} value={def.kind}>
                      {def.label}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={handleAddComponent}
                  className="flex items-center gap-0.5 px-1.5 py-1 rounded bg-amber-500 hover:bg-amber-400 text-slate-950 text-[10px] font-bold"
                >
                  <Plus className="w-3 h-3" /> Add
                </button>
              </div>

              {config.components.length === 0 ? (
                <p className="text-[10px] text-slate-500">No hardware yet — add a motor or sensor.</p>
              ) : null}

              <div className="space-y-1.5">
                {config.components.map((comp) => {
                  const def = getComponentDef(comp.kind);
                  const pins = ioPinsOf(config.boardId);
                  return (
                    <div
                      key={comp.id}
                      className="rounded border border-ide-border bg-ide-bg/60 px-1.5 py-1 space-y-1"
                    >
                      <div className="flex items-center gap-1">
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ background: def.color }}
                        />
                        <span className="text-[10px] font-semibold truncate mr-auto">
                          {comp.name}
                        </span>
                        <select
                          value={comp.mount}
                          onChange={(e) =>
                            updateDiyComponent(comp.id, { mount: e.target.value as DiyMount })
                          }
                          className="bg-ide-surface border border-ide-border rounded px-1 py-0.5 text-[9px]"
                          title="Mount point"
                        >
                          {MOUNTS.map((m) => (
                            <option key={m.id} value={m.id}>
                              {m.label}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          title="Auto-assign free pins"
                          onClick={() =>
                            updateDiyComponent(comp.id, {
                              pins: autoWireOne(config.boardId, comp.kind, config.components, comp.id),
                            })
                          }
                          className="p-0.5 rounded hover:bg-ide-hover text-cyan-300"
                        >
                          <Wand2 className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          title="Remove component"
                          onClick={() => removeDiyComponent(comp.id)}
                          className="p-0.5 rounded hover:bg-red-950/60 text-red-400"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                      <div className="flex flex-wrap gap-1">
                        {def.roles.map((role) => (
                          <label
                            key={role.key}
                            className="flex items-center gap-1 text-[9px] text-slate-400"
                          >
                            <span className="font-mono text-slate-300">{role.label}</span>
                            <select
                              value={comp.pins[role.key] ?? ''}
                              onChange={(e) =>
                                updateDiyComponent(comp.id, {
                                  pins: { ...comp.pins, [role.key]: e.target.value },
                                })
                              }
                              className="bg-ide-surface border border-ide-border rounded px-1 py-0.5 text-[9px] font-mono"
                            >
                              <option value="">—</option>
                              {pins.map((p) => (
                                <option key={p.id} value={p.id}>
                                  {p.label}
                                </option>
                              ))}
                            </select>
                          </label>
                        ))}
                      </div>
                      <p className="text-[9px] text-slate-500">{def.physics}</p>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* TINKERCAD CHASSIS IMPORT */}
            <section className="rounded-lg border border-ide-border bg-ide-surface/60 p-2 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold text-slate-300">Tinkercad chassis import</span>
                <label className="flex items-center gap-1 px-1.5 py-1 rounded bg-cyan-600 hover:bg-cyan-500 text-white text-[10px] font-bold cursor-pointer">
                  <Upload className="w-3 h-3" />
                  {importing ? 'Reading…' : '.glb / .stl'}
                  <input
                    type="file"
                    accept=".glb,.gltf,.stl"
                    className="hidden"
                    onChange={(e) => void handleChassisImport(e.target.files)}
                  />
                </label>
              </div>
              <p className="text-[9px] text-slate-500">
                Stored as a raw binary Blob in IndexedDB (never decompressed JSON). Scale is
                auto-detected from mm → m; a Rapier3D collider is generated from the measured bounds.
              </p>

              {importError ? (
                <p className="text-[10px] text-red-300">{importError}</p>
              ) : null}

              {config.chassis ? (
                <div className="space-y-1 rounded border border-ide-border bg-ide-bg/60 p-1.5">
                  <div className="flex items-center gap-1">
                    <span className="text-[10px] truncate mr-auto">{config.chassis.name}</span>
                    <button
                      type="button"
                      onClick={() => updateElectronics({ chassis: null })}
                      className="p-0.5 rounded hover:bg-red-950/60 text-red-400"
                      title="Remove chassis"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 text-[9px] text-slate-400">
                    <label className="flex items-center gap-1">
                      Scale %
                      <input
                        type="number"
                        min={10}
                        max={500}
                        value={config.chassis.scalePct}
                        onChange={(e) =>
                          updateElectronics({
                            chassis: { ...config.chassis!, scalePct: Number(e.target.value) },
                          })
                        }
                        className="w-14 bg-ide-surface border border-ide-border rounded px-1 py-0.5 font-mono"
                      />
                    </label>
                    <label className="flex items-center gap-1">
                      Collider
                      <select
                        value={config.chassis.collider}
                        onChange={(e) =>
                          updateElectronics({
                            chassis: {
                              ...config.chassis!,
                              collider: e.target.value as 'box' | 'convex-hull',
                            },
                          })
                        }
                        className="bg-ide-surface border border-ide-border rounded px-1 py-0.5"
                      >
                        <option value="box">Box</option>
                        <option value="convex-hull">Convex hull</option>
                      </select>
                    </label>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 text-[9px] text-slate-400">
                    {(['X', 'Y', 'Z'] as const).map((axis, idx) => (
                      <label key={axis} className="flex items-center gap-1">
                        {axis} offset
                        <input
                          type="number"
                          value={config.chassis!.offsetMm[idx]}
                          onChange={(e) => {
                            const next = [...config.chassis!.offsetMm] as [number, number, number];
                            next[idx] = Number(e.target.value);
                            updateElectronics({ chassis: { ...config.chassis!, offsetMm: next } });
                          }}
                          className="w-14 bg-ide-surface border border-ide-border rounded px-1 py-0.5 font-mono"
                        />
                      </label>
                    ))}
                  </div>
                  <p className="text-[9px] text-slate-500 font-mono">
                    Bounds {config.chassis.dimensionsMm.map((v) => Math.round(v)).join(' × ')} mm
                  </p>
                </div>
              ) : null}
            </section>
          </>
        ) : null}

        {/* ============== CODE TAB ============== */}
        {tab === 'code' ? (
          <>
            <div className="flex flex-wrap items-center gap-1.5">
              <div className="flex rounded-md overflow-hidden border border-ide-border">
                {(
                  [
                    ['arduino', 'Arduino C++'],
                    ['micropython', 'MicroPython'],
                  ] as [SketLanguage, string][]
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setLanguage(id)}
                    className={`px-2 py-1 text-[10px] font-semibold ${
                      config.language === id
                        ? 'bg-amber-500 text-slate-950'
                        : 'bg-ide-surface text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <span className="text-[10px] text-slate-500 ml-auto">{activeSketch.split('\n').length} lines</span>
            </div>

            <div className="flex flex-wrap gap-1">
              {ELECTRONICS_TEMPLATES.map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  title={tpl.description}
                  onClick={() => applyElectronicsTemplate(tpl.id)}
                  className="px-1.5 py-1 rounded border border-ide-border bg-ide-surface hover:bg-ide-hover text-[10px] text-slate-300"
                >
                  {tpl.name}
                </button>
              ))}
            </div>

            <textarea
              spellCheck={false}
              value={activeSketch}
              onChange={(e) =>
                config.language === 'arduino'
                  ? setArduinoDraft(e.target.value)
                  : setPythonDraft(e.target.value)
              }
              className="w-full h-[46vh] min-h-[240px] bg-[#0b1020] border border-ide-border rounded-lg p-2 font-mono text-[11px] leading-relaxed text-slate-200 outline-none focus:border-amber-500/50 resize-y"
            />

            {snapshot.warnings.length > 0 ? (
              <div className="rounded border border-amber-500/30 bg-amber-500/10 p-1.5 space-y-0.5">
                {snapshot.warnings.map((w) => (
                  <p key={w} className="text-[10px] text-amber-200">
                    ⚠ {w}
                  </p>
                ))}
              </div>
            ) : null}

            <p className="text-[10px] text-slate-500">
              Supported: pinMode, digitalWrite/Read, analogWrite/Read, Servo, Serial, delay,
              pulseIn, map, constrain (C++) · machine.Pin/PWM/ADC/I2C, time.sleep_ms (Python).
            </p>
          </>
        ) : null}

        {/* ============== MONITOR TAB ============== */}
        {tab === 'monitor' ? (
          <>
            <section className="rounded-lg border border-ide-border bg-[#0b1020] p-2">
              <div className="flex items-center justify-between mb-1">
                <span className="text-[11px] font-bold text-slate-300">Serial monitor</span>
                <span className="text-[10px] text-slate-500">{snapshot.serial.length} lines</span>
              </div>
              <div className="h-40 overflow-y-auto font-mono text-[10px] leading-tight space-y-0.5">
                {snapshot.serial.length === 0 ? (
                  <p className="text-slate-600">Run a sketch to see Serial.println() output…</p>
                ) : (
                  snapshot.serial.map((line, idx) => (
                    <p key={`${line.t}-${idx}`} className="text-emerald-300/90">
                      <span className="text-slate-600">{line.t} </span>
                      {line.text}
                    </p>
                  ))
                )}
              </div>
            </section>

            <section className="rounded-lg border border-ide-border bg-ide-surface/60 p-2">
              <span className="text-[11px] font-bold text-slate-300">Pin state</span>
              <div className="mt-1 max-h-44 overflow-y-auto">
                <table className="w-full text-[10px] font-mono">
                  <thead className="text-slate-500">
                    <tr>
                      <th className="text-left font-normal">Pin</th>
                      <th className="text-left font-normal">Mode</th>
                      <th className="text-right font-normal">Value</th>
                      <th className="text-right font-normal">PWM</th>
                    </tr>
                  </thead>
                  <tbody>
                    {snapshot.pins.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="text-slate-600 py-1">
                          No pin has been addressed yet.
                        </td>
                      </tr>
                    ) : (
                      snapshot.pins.map((p) => (
                        <tr key={p.pin} className="border-t border-ide-border/50">
                          <td className="text-cyan-300">{p.label}</td>
                          <td className="text-slate-400">{p.mode}</td>
                          <td className="text-right text-slate-200">{p.value ? 'HIGH' : 'LOW'}</td>
                          <td className="text-right text-amber-300">{p.pwmPercent}%</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </section>

            <section className="rounded-lg border border-ide-border bg-ide-surface/60 p-2 space-y-1">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold text-slate-300">Sensor telemetry</span>
                <label className="flex items-center gap-1 text-[10px] text-slate-400">
                  <input
                    type="checkbox"
                    checked={config.lidar3d}
                    onChange={(e) => updateElectronics({ lidar3d: e.target.checked })}
                  />
                  3D laser
                </label>
              </div>
              {sensorComponents.length === 0 ? (
                <p className="text-[10px] text-slate-500">No sensors wired.</p>
              ) : (
                sensorComponents.map((comp) => {
                  const prefix = `${comp.id}.`;
                  const entries = Object.entries(snapshot.readings).filter(([k]) =>
                    k.startsWith(prefix)
                  );
                  return (
                    <div key={comp.id} className="text-[10px]">
                      <p className="text-slate-300 font-semibold">{comp.name}</p>
                      <p className="font-mono text-cyan-300/90">
                        {entries.length === 0
                          ? '—'
                          : entries
                              .map(([k, v]) => `${k.slice(prefix.length)}=${Math.round(v * 10) / 10}`)
                              .join('  ')}
                      </p>
                    </div>
                  );
                })
              )}

              {potentiometers.map((pot) => (
                <label key={pot.id} className="flex items-center gap-2 text-[10px] text-slate-400">
                  {pot.name}
                  <input
                    type="range"
                    min={0}
                    max={1023}
                    value={snapshot.readings[`${pot.id}.value`] ?? pot.params?.potValue ?? 512}
                    onChange={(e) => electronicsRuntime.setPotValue(pot.id, Number(e.target.value))}
                    className="flex-1 accent-amber-400"
                  />
                  <span className="font-mono text-amber-300 w-10 text-right">
                    {Math.round(snapshot.readings[`${pot.id}.value`] ?? 0)}
                  </span>
                </label>
              ))}

              <div className="grid grid-cols-2 gap-x-2 gap-y-0.5 pt-1 text-[10px] font-mono text-slate-400">
                <span>Left PWM drive</span>
                <span className="text-right text-amber-300">
                  {Math.round(snapshot.driveSpeed.left)} °/s
                </span>
                <span>Right PWM drive</span>
                <span className="text-right text-amber-300">
                  {Math.round(snapshot.driveSpeed.right)} °/s
                </span>
                {Object.entries(snapshot.servos).map(([key, angle]) => (
                  <React.Fragment key={key}>
                    <span>Servo {key.slice(-4)}</span>
                    <span className="text-right text-cyan-300">{Math.round(angle)}°</span>
                  </React.Fragment>
                ))}
                {Object.entries(snapshot.steppers).map(([key, angle]) => (
                  <React.Fragment key={key}>
                    <span>Stepper {key.slice(-4)}</span>
                    <span className="text-right text-cyan-300">{Math.round(angle)}°</span>
                  </React.Fragment>
                ))}
                {Object.entries(snapshot.leds).map(([key, led]) => (
                  <React.Fragment key={key}>
                    <span>LED {key.slice(-4)}</span>
                    <span className="text-right text-amber-300">
                      {led.on ? `${led.brightness}%` : 'off'}
                    </span>
                  </React.Fragment>
                ))}
              </div>
            </section>
          </>
        ) : null}
      </div>
    </div>
  );
};
