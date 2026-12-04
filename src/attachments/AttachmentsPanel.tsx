import React, { useEffect, useRef, useState } from 'react';
import { archiveUploadedFile } from '../lib/teamAssets';
import {
  Boxes,
  ChevronDown,
  Gamepad2,
  Plus,
  Trash2,
  Upload,
  Wrench,
  Zap,
} from 'lucide-react';
import {
  ATTACHMENT_BLUEPRINTS,
  BLUEPRINT_MAP,
  ROBOT_MOUNTS,
  createAttachment,
} from './attachmentDefs';
import { sharedPhysics } from '../physics/sharedWorld';
import { DownloadModelMenu } from '../ui/DownloadModelMenu';
import { slugifyModelName } from '../export/modelExporters';
import {
  AttachmentConfig,
  AttachmentKind,
  LegoPort,
  ProjectAsset,
  RobotMountId,
} from '../projects/types';
import { useProjectStore } from '../projects/useProjectStore';

const PORTS: (LegoPort | 'none')[] = ['none', 'A', 'B', 'C', 'D', 'E', 'F'];

type AttachmentLiveMap = Record<
  string,
  { liftMm: number; gapMm: number; angleDeg: number; gateDeg: number; driving: boolean }
>;

// Stable empty reference: a fresh `{}` inside a zustand selector would make
// useSyncExternalStore re-render forever.
const EMPTY_ATTACHMENT_STATE: AttachmentLiveMap = {};

const SliderRow: React.FC<{
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  onChange: (v: number) => void;
}> = ({ label, value, min, max, step = 1, unit = '', onChange }) => (
  <label className="block">
    <div className="flex items-center justify-between text-[10px] text-slate-400 mb-0.5">
      <span>{label}</span>
      <span className="font-mono text-slate-200">
        {Math.round(value * 10) / 10}
        {unit}
      </span>
    </div>
    <input
      type="range"
      min={min}
      max={max}
      step={step}
      value={value}
      onChange={(e) => onChange(Number(e.target.value))}
      className="w-full accent-amber-400 h-1.5"
    />
  </label>
);

const readFileAsAsset = (file: File): Promise<ProjectAsset> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const ext = file.name.split('.').pop()?.toLowerCase() ?? 'glb';
      const format =
        ext === 'gltf' ? 'gltf' : ext === 'stl' ? 'stl' : ext === 'obj' ? 'obj' : ext === 'io' ? 'io' : ext === 'ldr' ? 'ldr' : 'glb';
      resolve({
        id: `asset-att-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name: file.name,
        format,
        mimeType: file.type || 'application/octet-stream',
        dataUrl: String(reader.result),
        sizeBytes: file.size,
      });
    };
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });

/**
 * Attachment mounting studio: swap passive & active attachments between the
 * robot's five Technic mount points, fine tune them, bind motor ports and test
 * the mechanism live before writing any Python.
 */
export const AttachmentsPanel: React.FC = () => {
  const project = useProjectStore((s) => s.getActiveProject());
  const upsertAttachment = useProjectStore((s) => s.upsertAttachment);
  const deleteAttachment = useProjectStore((s) => s.deleteAttachment);
  const toggleAttachment = useProjectStore((s) => s.toggleAttachment);
  const addAsset = useProjectStore((s) => s.addAsset);
  const attachmentsState = useProjectStore(
    (s) => s.telemetry.attachments ?? EMPTY_ATTACHMENT_STATE
  );

  const attachments = project.attachments ?? [];
  const [selectedId, setSelectedId] = useState<string | null>(attachments[0]?.id ?? null);
  const [addOpen, setAddOpen] = useState(false);
  const [manual, setManual] = useState(0);
  const fileRef = useRef<HTMLInputElement>(null);
  const manualRef = useRef(0);

  const selected = attachments.find((a) => a.id === selectedId) ?? null;

  useEffect(() => {
    if (!selectedId && attachments.length > 0) setSelectedId(attachments[0].id);
  }, [attachments, selectedId]);

  // Q/E drive attachment #1, R/F drive attachment #2 (hold to move, release to hold).
  useEffect(() => {
    const activePorts = attachments.filter((a) => a.enabled && a.port);
    const down = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;
      const key = e.key.toLowerCase();
      const map: Record<string, [number, number]> = { q: [0, 1], e: [0, -1], r: [1, 1], f: [1, -1] };
      const hit = map[key];
      if (!hit) return;
      const att = activePorts[hit[0]];
      if (!att?.port) return;
      e.preventDefault();
      sharedPhysics.manualDrive(att.port, hit[1] * 420);
    };
    const up = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase();
      if (!['q', 'e', 'r', 'f'].includes(key)) return;
      for (const att of activePorts) {
        if (att.port) sharedPhysics.manualDrive(att.port, 0);
      }
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
    };
  }, [attachments]);

  const patch = (p: Partial<AttachmentConfig>) => {
    if (!selected) return;
    upsertAttachment({ ...selected, ...p });
  };

  const addNew = (kind: AttachmentKind) => {
    const cfg = createAttachment(kind);
    upsertAttachment(cfg);
    setSelectedId(cfg.id);
    setAddOpen(false);
  };

  const handleImport = async (file: File | undefined) => {
    if (!file || !selected) return;
    const asset = await readFileAsAsset(file);
    addAsset(asset);
    archiveUploadedFile(file, file.name, project.id);
    patch({ assetId: asset.id, assetFormat: asset.format as AttachmentConfig['assetFormat'] });
  };

  const live = selected ? attachmentsState[selected.id] : undefined;
  const bp = selected ? BLUEPRINT_MAP.get(selected.kind) : null;
  const isActive = Boolean(selected?.port);

  return (
    <div className="h-full overflow-y-auto bg-ide-panel text-slate-200 p-3 space-y-3">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-1.5">
          <Wrench className="w-4 h-4 text-amber-400" />
          <h2 className="text-xs font-bold uppercase tracking-wide text-slate-100">
            Attachments
          </h2>
        </div>
        <div className="relative">
          <button
            type="button"
            onClick={() => setAddOpen((v) => !v)}
            className="flex items-center gap-1 px-2 py-1 rounded-md bg-amber-500 hover:bg-amber-400 text-slate-950 text-[11px] font-bold"
          >
            <Plus className="w-3 h-3" /> Add
            <ChevronDown className="w-3 h-3" />
          </button>
          {addOpen ? (
            <div className="absolute right-0 mt-1 w-64 z-40 rounded-lg border border-ide-border bg-ide-surface shadow-xl p-1">
              {ATTACHMENT_BLUEPRINTS.map((b) => (
                <button
                  key={b.kind}
                  type="button"
                  onClick={() => addNew(b.kind)}
                  className="w-full text-left px-2 py-1.5 rounded hover:bg-ide-hover"
                >
                  <div className="text-[11px] font-semibold text-slate-100">{b.label}</div>
                  <div className="text-[10px] text-slate-400 leading-tight">{b.description}</div>
                </button>
              ))}
            </div>
          ) : null}
        </div>
      </div>

      {/* Mounted list */}
      <div className="space-y-1">
        {attachments.length === 0 ? (
          <p className="text-[11px] text-slate-500 italic">
            No attachment mounted. Add a plow, fork, gripper, sweeper or hopper.
          </p>
        ) : null}
        {attachments.map((att) => {
          const blueprint = BLUEPRINT_MAP.get(att.kind);
          const isSel = att.id === selectedId;
          return (
            <div
              key={att.id}
              className={`rounded-lg border px-2 py-1.5 cursor-pointer transition-colors ${
                isSel
                  ? 'border-amber-500/60 bg-amber-500/10'
                  : 'border-ide-border bg-ide-bg hover:bg-ide-hover'
              }`}
              onClick={() => setSelectedId(att.id)}
            >
              <div className="flex items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={att.enabled}
                  onChange={(e) => {
                    e.stopPropagation();
                    toggleAttachment(att.id);
                  }}
                  className="accent-emerald-500 w-3 h-3"
                  title="Mount / unmount on the robot"
                />
                <span className="text-[11px] font-semibold truncate flex-1">{att.name}</span>
                <span className="text-[9px] uppercase px-1 rounded bg-slate-700/60 text-slate-300">
                  {att.mount}
                </span>
                {att.port ? (
                  <span className="text-[9px] font-mono px-1 rounded bg-emerald-600/30 text-emerald-300">
                    {att.port}
                  </span>
                ) : (
                  <span className="text-[9px] px-1 rounded bg-slate-600/40 text-slate-400">pas</span>
                )}
                <DownloadModelMenu
                  targetKey={`attachment:${att.id}`}
                  fileBase={`lego-attachment-${slugifyModelName(att.name, att.kind)}`}
                  formats={['glb', 'stl']}
                  compact
                  label={`attachment ${att.name}`}
                  title="Download this LEGO attachment uncompressed (.glb / .stl)"
                />
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    deleteAttachment(att.id);
                    if (selectedId === att.id) setSelectedId(null);
                  }}
                  className="text-slate-500 hover:text-red-400"
                  title="Remove this attachment"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
              <div className="text-[9px] text-slate-500 truncate">
                {blueprint?.label} · {att.widthMm}×{att.lengthMm} mm
              </div>
            </div>
          );
        })}
      </div>

      {selected ? (
        <div className="space-y-2.5 border-t border-ide-border pt-2.5">
          <div className="flex items-center gap-1.5">
            <Boxes className="w-3.5 h-3.5 text-cyan-400" />
            <input
              value={selected.name}
              onChange={(e) => patch({ name: e.target.value })}
              className="flex-1 bg-ide-bg border border-ide-border rounded px-1.5 py-1 text-[11px]"
            />
          </div>

          {/* Mount + port */}
          <div className="grid grid-cols-2 gap-2">
            <label className="block text-[10px] text-slate-400">
              Mount point
              <select
                value={selected.mount}
                onChange={(e) => patch({ mount: e.target.value as RobotMountId })}
                className="mt-0.5 w-full bg-ide-bg border border-ide-border rounded px-1 py-1 text-[11px] text-slate-100"
              >
                {ROBOT_MOUNTS.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-[10px] text-slate-400">
              Motor port
              <select
                value={selected.port ?? 'none'}
                onChange={(e) =>
                  patch({ port: e.target.value === 'none' ? null : (e.target.value as LegoPort) })
                }
                className="mt-0.5 w-full bg-ide-bg border border-ide-border rounded px-1 py-1 text-[11px] text-slate-100"
              >
                {PORTS.map((p) => (
                  <option key={p} value={p}>
                    {p === 'none' ? 'Passive (no motor)' : `Port.${p}`}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {/* Position + rotation */}
          <div className="grid grid-cols-1 gap-1.5">
            <SliderRow label="Offset X" value={selected.offsetMm[0]} min={-120} max={120} unit=" mm" onChange={(v) => patch({ offsetMm: [v, selected.offsetMm[1], selected.offsetMm[2]] })} />
            <SliderRow label="Offset Y" value={selected.offsetMm[1]} min={-60} max={140} unit=" mm" onChange={(v) => patch({ offsetMm: [selected.offsetMm[0], v, selected.offsetMm[2]] })} />
            <SliderRow label="Offset Z" value={selected.offsetMm[2]} min={-120} max={120} unit=" mm" onChange={(v) => patch({ offsetMm: [selected.offsetMm[0], selected.offsetMm[1], v] })} />
          </div>
          <div className="grid grid-cols-1 gap-1.5">
            <SliderRow label="Pitch (X)" value={selected.rotationDeg[0]} min={-90} max={90} unit="°" onChange={(v) => patch({ rotationDeg: [v, selected.rotationDeg[1], selected.rotationDeg[2]] })} />
            <SliderRow label="Yaw (Y)" value={selected.rotationDeg[1]} min={-180} max={180} unit="°" onChange={(v) => patch({ rotationDeg: [selected.rotationDeg[0], v, selected.rotationDeg[2]] })} />
            <SliderRow label="Roll (Z)" value={selected.rotationDeg[2]} min={-90} max={90} unit="°" onChange={(v) => patch({ rotationDeg: [selected.rotationDeg[0], selected.rotationDeg[1], v] })} />
          </div>

          {/* Size */}
          <div className="grid grid-cols-1 gap-1.5">
            <SliderRow label="Scale" value={selected.scalePct} min={50} max={200} unit="%" onChange={(v) => patch({ scalePct: v })} />
            <SliderRow label="Width" value={selected.widthMm} min={10} max={200} unit=" mm" onChange={(v) => patch({ widthMm: v })} />
            <SliderRow label="Length" value={selected.lengthMm} min={10} max={220} unit=" mm" onChange={(v) => patch({ lengthMm: v })} />
          </div>

          {/* Active mechanism tuning */}
          {bp && bp.motion !== 'passive' ? (
            <div className="rounded-lg bg-ide-bg border border-ide-border p-2 space-y-1.5">
              <div className="flex items-center gap-1 text-[10px] font-semibold text-emerald-300">
                <Zap className="w-3 h-3" /> Motor mechanism
              </div>
              <SliderRow label="Gear ratio" value={selected.gearRatio} min={1} max={5} step={0.1} unit=":1" onChange={(v) => patch({ gearRatio: v })} />
              <SliderRow label="Min angle stop" value={selected.minAngleDeg} min={-1440} max={0} step={5} unit="°" onChange={(v) => patch({ minAngleDeg: v })} />
              <SliderRow label="Max angle stop" value={selected.maxAngleDeg} min={0} max={2880} step={5} unit="°" onChange={(v) => patch({ maxAngleDeg: v })} />
              <div className="text-[9px] text-slate-500">
                {selected.kind === 'fork' && `Lift ${live?.liftMm ?? 0} mm of 95 mm`}
                {selected.kind === 'gripper' && `Jaw opening ${live?.gapMm ?? selected.widthMm} mm`}
                {selected.kind === 'hopper' && `Gate open ${live?.gateDeg ?? 0}°`}
                {(selected.kind === 'sweeper' || selected.kind === 'custom') &&
                  `Arm angle ${live?.angleDeg ?? 0}°`}
              </div>

              {/* Manual test */}
              <div className="pt-1 border-t border-ide-border">
                <div className="flex items-center gap-1 text-[10px] text-slate-400 mb-1">
                  <Gamepad2 className="w-3 h-3" /> Manual test
                  <span className="ml-auto font-mono text-slate-300">{manual}°/s</span>
                </div>
                <input
                  type="range"
                  min={-420}
                  max={420}
                  step={10}
                  value={manual}
                  disabled={!isActive}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    setManual(v);
                    manualRef.current = v;
                    if (selected.port) sharedPhysics.manualDrive(selected.port, v);
                  }}
                  onPointerUp={() => {
                    setManual(0);
                    if (selected.port) sharedPhysics.manualDrive(selected.port, 0);
                  }}
                  className="w-full accent-emerald-400 h-1.5 disabled:opacity-40"
                />
                <p className="text-[9px] text-slate-500 mt-1">
                  Hold Q / E to drive attachment 1, R / F for attachment 2.
                </p>
              </div>
            </div>
          ) : null}

          {/* Custom attachment import */}
          <div className="rounded-lg bg-ide-bg border border-ide-border p-2 space-y-1.5">
            <div className="flex items-center gap-1 text-[10px] font-semibold text-cyan-300">
              <Upload className="w-3 h-3" /> Custom 3D attachment
            </div>
            <input
              ref={fileRef}
              type="file"
              accept=".glb,.gltf,.stl,.obj,.io,.ldr"
              className="hidden"
              onChange={(e) => void handleImport(e.target.files?.[0])}
            />
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="w-full px-2 py-1.5 rounded bg-ide-surface hover:bg-ide-hover border border-ide-border text-[10px] font-semibold"
            >
              Import .glb / .stl / .obj / .io / .ldr
            </button>
            <p className="text-[9px] text-slate-500">
              A convex compound collider is auto-fitted from the bounding box and the model is bound
              to {selected.port ? `Port.${selected.port}` : 'no port'}.
            </p>
          </div>
        </div>
      ) : null}
    </div>
  );
};
