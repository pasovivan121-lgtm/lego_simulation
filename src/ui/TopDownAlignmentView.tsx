import React, { useMemo, useRef, useState } from 'react';
import { Check, Crosshair, Move, Save, X } from 'lucide-react';
import { useProjectStore } from '../projects/useProjectStore';
import { fieldMmToMatUV } from '../projects/matMapping';
import { MissionModel } from '../projects/types';

interface TopDownAlignmentViewProps {
  open: boolean;
  onClose: () => void;
}

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

/**
 * 2D mat planner: drag any prop on the printed mat in the X/Z plane only
 * (Y is locked). Positions are committed on pointer-up so IndexedDB is not
 * rewritten on every mouse move, and "Save as Default Layout" copies the tuned
 * poses into each prop's initial pose (what "Reset Field" restores).
 */
export const TopDownAlignmentView: React.FC<TopDownAlignmentViewProps> = ({ open, onClose }) => {
  const project = useProjectStore((s) => s.getActiveProject());
  const updateMissionModel = useProjectStore((s) => s.updateMissionModel);
  const selectMissionModel = useProjectStore((s) => s.selectMissionModel);
  const lockCurrentMissionLayout = useProjectStore((s) => s.lockCurrentMissionLayout);
  const selectedId = useProjectStore((s) => s.selectedMissionModelId);

  const surfaceRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{ id: string; offsetX: number; offsetZ: number } | null>(null);
  const [preview, setPreview] = useState<Record<string, [number, number]>>({});
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [savedAt, setSavedAt] = useState<number | null>(null);

  const width = project.table.widthMm;
  const depth = project.table.depthMm;
  const matSrc = project.table.matDataUrl;

  const models = project.missionModels;
  const selected = models.find((m) => m.id === selectedId) ?? null;

  const positioned = useMemo(
    () =>
      models.map((model) => {
        const [px, pz] = preview[model.id] ?? [model.positionMm[0], model.positionMm[2]];
        const [u, v] = fieldMmToMatUV(px, pz, { widthMm: width, depthMm: depth });
        return { model, px, pz, u, v };
      }),
    [models, preview, width, depth]
  );

  if (!open) return null;

  const toField = (clientX: number, clientY: number): [number, number] => {
    const rect = surfaceRef.current?.getBoundingClientRect();
    if (!rect) return [0, 0];
    const x = clamp(((clientX - rect.left) / rect.width) * width, 0, width);
    const z = clamp(depth - ((clientY - rect.top) / rect.height) * depth, 0, depth);
    return [x, z];
  };

  const handlePointerDown = (ev: React.PointerEvent, model: MissionModel) => {
    ev.stopPropagation();
    const rect = surfaceRef.current?.getBoundingClientRect();
    if (!rect) return;
    (ev.target as HTMLElement).setPointerCapture(ev.pointerId);
    const [px, pz] = preview[model.id] ?? [model.positionMm[0], model.positionMm[2]];
    const [fieldX, fieldZ] = toField(ev.clientX, ev.clientY);
    dragRef.current = { id: model.id, offsetX: px - fieldX, offsetZ: pz - fieldZ };
    setDraggingId(model.id);
    selectMissionModel(model.id);
    setSavedAt(null);
  };

  const handlePointerMove = (ev: React.PointerEvent) => {
    const drag = dragRef.current;
    if (!drag) return;
    const [fieldX, fieldZ] = toField(ev.clientX, ev.clientY);
    const model = models.find((m) => m.id === drag.id);
    if (!model) return;
    const halfX = model.dimensionsMm[0] * model.scale * 0.5;
    const halfZ = model.dimensionsMm[2] * model.scale * 0.5;
    const x = clamp(fieldX + drag.offsetX, halfX, width - halfX);
    const z = clamp(fieldZ + drag.offsetZ, halfZ, depth - halfZ);
    setPreview((prev) => ({ ...prev, [drag.id]: [x, z] }));
  };

  const handlePointerUp = () => {
    const drag = dragRef.current;
    if (!drag) return;
    const moved = preview[drag.id];
    if (moved) {
      const model = models.find((m) => m.id === drag.id);
      updateMissionModel(drag.id, {
        positionMm: [Math.round(moved[0] * 10) / 10, model?.positionMm[1] ?? 0, Math.round(moved[1] * 10) / 10],
      });
    }
    dragRef.current = null;
    setDraggingId(null);
    setPreview({});
  };

  return (
    <div className="fixed inset-0 z-[55] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-[1180px] max-h-[94vh] flex flex-col rounded-2xl bg-ide-panel border border-ide-border shadow-2xl overflow-hidden">
        <div className="px-4 py-2.5 border-b border-ide-border flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <h2 className="text-sm font-bold text-slate-100 flex items-center gap-1.5">
              <Crosshair className="w-4 h-4 text-amber-400" /> Top-Down Alignment View
            </h2>
            <p className="text-[10px] text-slate-500 truncate">
              Drag props on the printed mat — X/Z only, Y locked to 0 · {width} × {depth} mm
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                lockCurrentMissionLayout();
                setSavedAt(Date.now());
              }}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold"
              title="Copy the tuned positions into each prop's initial pose (Reset Field keeps them)"
            >
              {savedAt ? <Check className="w-3.5 h-3.5" /> : <Save className="w-3.5 h-3.5" />}
              Save as Default Layout
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg hover:bg-ide-hover text-slate-400"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 min-h-0 overflow-auto p-3 space-y-2">
          <div
            ref={surfaceRef}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            onClick={() => selectMissionModel(null)}
            className="relative w-full rounded-lg overflow-hidden border border-ide-border bg-slate-200 select-none touch-none"
            style={{
              aspectRatio: `${width} / ${depth}`,
              backgroundImage: matSrc ? `url(${matSrc})` : undefined,
              backgroundSize: '100% 100%',
              backgroundRepeat: 'no-repeat',
              backgroundColor: '#e2e8f0',
            }}
          >
            {/* 100 mm alignment grid */}
            <div
              className="absolute inset-0 pointer-events-none opacity-30"
              style={{
                backgroundImage:
                  'linear-gradient(to right, rgba(15,23,42,0.35) 1px, transparent 1px), linear-gradient(to bottom, rgba(15,23,42,0.35) 1px, transparent 1px)',
                backgroundSize: `${(100 / width) * 100}% ${(100 / depth) * 100}%`,
              }}
            />

            {/* Scoring zones */}
            {project.scoringZones.map((zone) => {
              const [u, v] = fieldMmToMatUV(zone.centerMm[0], zone.centerMm[1], {
                widthMm: width,
                depthMm: depth,
              });
              return (
                <div
                  key={zone.id}
                  className="absolute pointer-events-none border rounded-sm"
                  style={{
                    left: `${u * 100}%`,
                    top: `${v * 100}%`,
                    width: `${(zone.sizeMm[0] / width) * 100}%`,
                    height: `${(zone.sizeMm[1] / depth) * 100}%`,
                    transform: 'translate(-50%, -50%)',
                    borderColor: zone.color,
                    background: `${zone.color}18`,
                    borderRadius: zone.shape === 'circle' ? '999px' : '2px',
                  }}
                  title={zone.name}
                />
              );
            })}

            {/* Draggable props */}
            {positioned.map(({ model, px, pz, u, v }) => {
              const isSelected = model.id === selectedId;
              const wPct = (model.dimensionsMm[0] * model.scale) / width;
              const dPct = (model.dimensionsMm[2] * model.scale) / depth;
              const rotDeg = -model.rotationDeg[1];
              return (
                <div
                  key={model.id}
                  onPointerDown={(ev) => handlePointerDown(ev, model)}
                  // Keep the selection: the surface's onClick clears it, so a click
                  // on a prop must not bubble up (otherwise the ring + readout
                  // vanish the instant the prop is selected).
                  onClick={(ev) => ev.stopPropagation()}
                  className={`absolute flex items-center justify-center rounded-[2px] border text-[8px] font-bold cursor-grab active:cursor-grabbing ${
                    isSelected
                      ? 'border-amber-400 ring-2 ring-amber-400/60 z-10'
                      : 'border-slate-900/60'
                  } ${draggingId === model.id ? 'opacity-90' : ''}`}
                  style={{
                    left: `${u * 100}%`,
                    top: `${v * 100}%`,
                    width: `${Math.max(wPct * 100, 1.2)}%`,
                    height: `${Math.max(dPct * 100, 1.2)}%`,
                    transform: `translate(-50%, -50%) rotate(${rotDeg}deg)`,
                    background: `${model.color}cc`,
                    color: '#0f172a',
                    touchAction: 'none',
                  }}
                  title={`${model.name}\nX ${Math.round(px)} · Z ${Math.round(pz)} mm`}
                >
                  {model.labelText ?? ''}
                </div>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-400">
            <span className="flex items-center gap-1">
              <Move className="w-3 h-3" /> Drag, or click a prop then ← ↑ → ↓ (5 mm) · Shift = 1
              mm · Ctrl+←/→ or [ ] = 5° (Shift = 1°)
            </span>
            {selected ? (
              <span className="font-mono text-amber-300">
                {selected.name.split(':')[0]}: X {Math.round((preview[selected.id] ?? [selected.positionMm[0]])[0])} mm · Z{' '}
                {Math.round(
                  (preview[selected.id] ?? [0, selected.positionMm[2]])[1]
                )}{' '}
                mm · rotY {selected.rotationDeg[1]}°
              </span>
            ) : (
              <span>Click a prop to inspect its exact coordinates</span>
            )}
            {savedAt ? (
              <span className="text-emerald-400">Default layout saved — Reset Field now restores it.</span>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
};
