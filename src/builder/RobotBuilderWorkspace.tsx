import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, ThreeEvent } from '@react-three/fiber';
import { Environment, Grid, Html, Lightformer, OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import {
  Cpu,
  FileUp,
  Layers,
  Play,
  RotateCcw,
  RotateCw,
  Trash2,
} from 'lucide-react';
import {
  LEGO_PART_CATALOG,
  LegoPartDefinition,
  PART_CATALOG_MAP,
} from './partCatalog';
import { createDefaultSpikeRobot } from '../projects/presets';
import {
  LegoPartCatalogId,
  LegoPort,
  PartRole,
  PortDirection,
  RobotPartInstance,
} from '../projects/types';
import { useProjectStore } from '../projects/useProjectStore';
import { MM_TO_M, M_TO_MM } from '../scene/coordinates';
import { LegoPartMesh } from '../scene/LegoPartMesh';
import { readFileAsProjectAsset } from '../scene/ModelImporter';
import { DownloadModelMenu } from '../ui/DownloadModelMenu';
import { ExportableGroup } from '../export/ExportableGroup';
import { registerExportable, unregisterExportable } from '../export/sceneRegistry';

const LEGO_SWATCHES = [
  '#facc15', // SPIKE Yellow
  '#06b6d4', // SPIKE Cyan
  '#d946ef', // SPIKE Magenta
  '#f8fafc', // White
  '#1e293b', // Black/Dark Tire
  '#ef4444', // Red
  '#22c55e', // Green
  '#3b82f6', // Blue
  '#f97316', // Orange
  '#94a3b8', // Technic Light Bluish Gray
];

function snapTo8mm(valMm: number): number {
  return Math.round(valMm / 8) * 8;
}

function snapToPlate3_2mm(valMm: number): number {
  return Math.round((valMm / 3.2)) * 3.2;
}

export const RobotBuilderWorkspace: React.FC = () => {
  const project = useProjectStore((s) => s.getActiveProject());
  const hardwareMode = useProjectStore((s) => s.hardwareMode);
  const setActiveRobotParts = useProjectStore((s) => s.setActiveRobotParts);
  const setWorkspaceMode = useProjectStore((s) => s.setWorkspaceMode);
  const triggerResetField = useProjectStore((s) => s.triggerResetField);

  const activeRobot =
    project.robots.find((r) => r.id === project.activeRobotId) || project.robots[0];

  const [categoryFilter, setCategoryFilter] = useState<
    'all' | LegoPartDefinition['category']
  >('all');
  const [placingCatalogId, setPlacingCatalogId] = useState<LegoPartCatalogId | null>(null);
  const [ghostPosMm, setGhostPosMm] = useState<[number, number, number]>([0, 16, 0]);
  const [ghostYawDeg, setGhostYawDeg] = useState<number>(0);
  const [ghostPitchDeg, setGhostPitchDeg] = useState<number>(0);
  const partGroupRefs = useRef<Record<string, THREE.Group | null>>({});
  const [selectedPartId, setSelectedPartId] = useState<string | null>(
    activeRobot.parts[0]?.id ?? null
  );
  const [showComGizmo, setShowComGizmo] = useState(true);

  const cadFileInputRef = useRef<HTMLInputElement | null>(null);

  const selectedPart = useMemo(
    () => activeRobot.parts.find((p) => p.id === selectedPartId) ?? null,
    [activeRobot.parts, selectedPartId]
  );

  // Live exports: register the assembled LEGO robot and every placed part so the
  // Download Model menu exports the exact uncompressed meshes seen in 3D.
  useEffect(() => {
    const registered: [string, THREE.Object3D][] = [];
    for (const part of activeRobot.parts) {
      const group = partGroupRefs.current[part.id];
      if (!group) continue;
      for (const key of [`part:${part.id}`, `part-catalog:${part.catalogId}`]) {
        registerExportable(key, group);
        registered.push([key, group]);
      }
    }
    return () => registered.forEach(([key, group]) => unregisterExportable(key, group));
  }, [activeRobot.parts]);

  // Keyboard shortcuts: R to rotate 90°, F to flip pitch 90°, Delete to remove, Escape to cancel ghost
  useEffect(() => {
    const onKeyDown = (ev: KeyboardEvent) => {
      const tag = (ev.target as HTMLElement | null)?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'select' || tag === 'textarea') return;

      if (ev.key === 'r' || ev.key === 'R') {
        ev.preventDefault();
        if (placingCatalogId) {
          setGhostYawDeg((prev) => (prev + 90) % 360);
        } else if (selectedPart) {
          const nextParts = activeRobot.parts.map((p) =>
            p.id === selectedPart.id
              ? {
                  ...p,
                  rotationDeg: [
                    p.rotationDeg[0],
                    (p.rotationDeg[1] + 90) % 360,
                    p.rotationDeg[2],
                  ] as [number, number, number],
                }
              : p
          );
          setActiveRobotParts(nextParts);
        }
      } else if (ev.key === 'f' || ev.key === 'F') {
        ev.preventDefault();
        if (placingCatalogId) {
          setGhostPitchDeg((prev) => (prev + 90) % 360);
        } else if (selectedPart) {
          const nextParts = activeRobot.parts.map((p) =>
            p.id === selectedPart.id
              ? {
                  ...p,
                  rotationDeg: [
                    (p.rotationDeg[0] + 90) % 360,
                    p.rotationDeg[1],
                    p.rotationDeg[2],
                  ] as [number, number, number],
                }
              : p
          );
          setActiveRobotParts(nextParts);
        }
      } else if (ev.key === 'Escape') {
        setPlacingCatalogId(null);
      } else if ((ev.key === 'Delete' || ev.key === 'Backspace') && selectedPart && !placingCatalogId) {
        const remaining = activeRobot.parts.filter((p) => p.id !== selectedPart.id);
        setActiveRobotParts(remaining);
        setSelectedPartId(remaining[0]?.id ?? null);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [placingCatalogId, selectedPart, activeRobot.parts, setActiveRobotParts]);

  const filteredCatalog = useMemo(() => {
    if (categoryFilter === 'all') return LEGO_PART_CATALOG;
    return LEGO_PART_CATALOG.filter((p) => p.category === categoryFilter);
  }, [categoryFilter]);

  const handlePointerMoveSnap = (ev: ThreeEvent<PointerEvent>) => {
    if (!placingCatalogId) return;
    ev.stopPropagation();
    const def = PART_CATALOG_MAP.get(placingCatalogId);
    const halfH = (def?.sizeMm[1] ?? 16) * 0.5;

    const rawXMm = ev.point.x * M_TO_MM;
    const rawYMm = Math.max(0, ev.point.y * M_TO_MM);
    const rawZMm = ev.point.z * M_TO_MM;

    const snappedX = snapTo8mm(rawXMm);
    const snappedZ = snapTo8mm(rawZMm);
    const snappedY = Number(
      Math.max(halfH, snapToPlate3_2mm(rawYMm + halfH)).toFixed(1)
    );

    setGhostPosMm([snappedX, snappedY, snappedZ]);
  };

  const handlePlaceGhostPart = (ev: ThreeEvent<MouseEvent>) => {
    if (!placingCatalogId) return;
    ev.stopPropagation();
    const def = PART_CATALOG_MAP.get(placingCatalogId);
    if (!def) return;

    // Auto-pick unused port if part supports a port
    const usedPorts = new Set(activeRobot.parts.map((p) => p.port).filter(Boolean));
    const freePort = (['A', 'B', 'C', 'D', 'E', 'F'] as LegoPort[]).find(
      (p) => !usedPorts.has(p)
    );

    const newPart: RobotPartInstance = {
      id: `part-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      catalogId: def.id,
      name: def.name,
      positionMm: [...ghostPosMm],
      rotationDeg: [ghostPitchDeg, ghostYawDeg, 0],
      color: def.defaultColor,
      massGrams: def.massGrams,
      port: def.supportsPort ? freePort : undefined,
      direction: def.supportsPort ? 'CLOCKWISE' : undefined,
      role: def.defaultRole,
    };

    setActiveRobotParts([...activeRobot.parts, newPart]);
    setSelectedPartId(newPart.id);
  };

  const updateSelectedPart = (patch: Partial<RobotPartInstance>) => {
    if (!selectedPart) return;
    const next = activeRobot.parts.map((p) =>
      p.id === selectedPart.id ? { ...p, ...patch } : p
    );
    setActiveRobotParts(next);
  };

  const handleImportStudioRobot = async (file: File) => {
    const { asset } = await readFileAsProjectAsset(file);
    const newPart: RobotPartInstance = {
      id: `part-io-${Date.now()}`,
      catalogId: 'imported-assembly',
      name: file.name.replace(/\.[^.]+$/, ''),
      positionMm: [0, 0, 0],
      rotationDeg: [0, 0, 0],
      color: '#f59e0b',
      massGrams: 180,
      role: 'none',
      assetId: asset.id,
      assetFormat: asset.format === 'image' ? undefined : asset.format,
    };
    setActiveRobotParts([...activeRobot.parts, newPart], asset);
    setSelectedPartId(newPart.id);
  };

  const handleTestOnField = () => {
    triggerResetField();
    setWorkspaceMode('simulator');
  };

  const com = activeRobot.specs.centerOfMassMm;

  return (
    <div className="flex h-full w-full bg-ide-bg text-xs">
      {/* LEFT PANEL: Modular LEGO SPIKE Prime / Technic Part Library */}
      <div className="w-72 shrink-0 flex flex-col bg-ide-panel border-r border-ide-border">
        <div className="p-3 border-b border-ide-border space-y-2">
          <div className="flex items-center justify-between">
            <span className="font-bold text-slate-100 flex items-center gap-1.5 text-sm">
              <Layers className="w-4 h-4 text-amber-400" />
              <span>LEGO CAD Library</span>
            </span>
            <button
              type="button"
              onClick={() => cadFileInputRef.current?.click()}
              title="Import BrickLink Studio .io / .ldr / .glb"
              className="flex items-center gap-1 px-2 py-1 rounded bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-[11px]"
            >
              <FileUp className="w-3.5 h-3.5" />
              <span>Import .io</span>
            </button>
            <input
              ref={cadFileInputRef}
              type="file"
              accept=".io,.ldr,.mpd,.glb,.gltf,.stl"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void handleImportStudioRobot(f);
              }}
            />
          </div>

          {/* Category Pills */}
          <div className="flex flex-wrap gap-1">
            {(
              [
                ['all', 'All'],
                ['electronics', 'SPIKE Hub/Motors'],
                ['wheels', 'Wheels'],
                ['beams', 'Technic'],
                ['connectors', 'Gears/Pins/Axles'],
              ] as const
            ).map(([cat, lbl]) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className={`px-2 py-0.5 rounded text-[11px] font-medium ${
                  categoryFilter === cat
                    ? 'bg-cyan-600 text-white'
                    : 'bg-ide-surface text-slate-400 hover:text-slate-200'
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>
        </div>

        {/* Part Cards */}
        <div className="flex-1 overflow-y-auto p-2 space-y-1.5">
          {filteredCatalog.map((item) => {
            const active = placingCatalogId === item.id;
            return (
              <div key={item.id} className="relative">
              <button
                type="button"
                onClick={() => setPlacingCatalogId(active ? null : item.id)}
                className={`w-full text-left p-2.5 rounded-lg border transition-all ${
                  active
                    ? 'bg-amber-500/15 border-amber-400 text-amber-200 shadow'
                    : 'bg-ide-surface hover:bg-ide-hover border-ide-border text-slate-200'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-semibold flex items-center gap-2">
                    <span
                      className="w-3 h-3 rounded-sm shrink-0"
                      style={{ backgroundColor: item.defaultColor }}
                    />
                    {item.name}
                  </span>
                  <span className="text-[10px] font-mono text-slate-400">{item.massGrams}g</span>
                </div>
                <p className="text-[11px] text-slate-400 mt-1 pr-6 line-clamp-2">
                  {item.description}
                </p>
              </button>
              {/* Individual part download, next to the 8 mm snap card */}
              <div className="absolute bottom-1 right-1 z-10">
                <DownloadModelMenu
                  targetKey={`part-catalog:${item.id}`}
                  fileBase={`lego-${item.id}`}
                  formats={['glb', 'stl']}
                  compact
                  label={`LEGO part ${item.name}`}
                  title="Download this LEGO Technic part uncompressed (.glb / .stl)"
                />
              </div>
              </div>
            );
          })}
        </div>

        {/* Snapping Shortcut Hint Footer */}
        <div className="p-2.5 bg-ide-bg border-t border-ide-border text-[11px] text-slate-400 space-y-1">
          <div>
            <strong className="text-amber-400">8 mm Technic Pitch Snap:</strong> Click a part, move
            cursor on grid, click to snap.
          </div>
          <div>
            Press <kbd className="px-1 py-0.5 bg-ide-surface rounded text-slate-200">R</kbd> for 90°
            Yaw • <kbd className="px-1 py-0.5 bg-ide-surface rounded text-slate-200">F</kbd> for 90°
            Flip • <kbd className="px-1 py-0.5 bg-ide-surface rounded text-slate-200">Esc</kbd> cancel
          </div>
        </div>
      </div>

      {/* CENTER VIEWPORT: 3D Interactive LEGO CAD Stage */}
      <div className="flex-1 relative bg-[#090d16]">
        {/* Top Floating CAD Status Bar */}
        <div className="absolute top-3 left-3 right-3 z-20 flex items-center justify-between pointer-events-none">
          <div className="pointer-events-auto flex items-center gap-2 px-3 py-1.5 rounded-lg bg-ide-panel/90 backdrop-blur border border-ide-border shadow">
            <span className="text-slate-300 font-semibold">{activeRobot.name}</span>
            <span className="text-slate-500">|</span>
            <span className="text-cyan-400 font-mono">
              8mm Hole Grid × 3.2mm Plate Snap
            </span>
            {placingCatalogId ? (
              <span className="ml-2 px-2 py-0.5 rounded bg-amber-500 text-slate-950 font-bold">
                Placing: {PART_CATALOG_MAP.get(placingCatalogId)?.name} ({ghostPosMm.join(', ')} mm)
              </span>
            ) : null}
          </div>

          <div className="pointer-events-auto flex items-center gap-2">
            <DownloadModelMenu
              targetKey="robot"
              fileBase="lego-spike-robot"
              formats={hardwareMode === 'lego' ? ['glb', 'stl', 'io'] : ['glb', 'stl']}
              robot={activeRobot}
              label="Download Robot"
              title={
                hardwareMode === 'lego'
                  ? 'Download the assembled LEGO SPIKE robot uncompressed (.glb / .stl) or as BrickLink Studio .io'
                  : 'Download the DIY robot uncompressed (.glb / .stl)'
              }
            />

            <button
              type="button"
              onClick={() => setShowComGizmo((v) => !v)}
              className={`px-2.5 py-1.5 rounded-lg border font-medium ${
                showComGizmo
                  ? 'bg-fuchsia-950/70 border-fuchsia-500/60 text-fuchsia-300'
                  : 'bg-ide-panel/90 border-ide-border text-slate-400'
              }`}
            >
              CoM Gizmo: {showComGizmo ? 'ON' : 'OFF'}
            </button>

            <button
              type="button"
              onClick={() => {
                const defRobot = createDefaultSpikeRobot(
                  activeRobot.spawnPositionMm,
                  activeRobot.spawnHeadingDeg
                );
                setActiveRobotParts(defRobot.parts);
                setSelectedPartId(defRobot.parts[0]?.id ?? null);
              }}
              title="Restore Default 4-Motor Competition Robot"
              className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-ide-panel/90 hover:bg-ide-hover border border-ide-border text-slate-300"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset Default Build</span>
            </button>

            <button
              type="button"
              onClick={handleTestOnField}
              className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold shadow-lg"
            >
              <Play className="w-4 h-4 fill-current" />
              <span>Test on Field</span>
            </button>
          </div>
        </div>

        <Canvas
          shadows={{ type: THREE.PCFSoftShadowMap }}
          dpr={[1, 2]}
          gl={{
            antialias: true,
            toneMapping: THREE.ACESFilmicToneMapping,
            toneMappingExposure: 1.1,
          }}
          camera={{ position: [0.22, 0.2, 0.24], fov: 42, near: 0.005, far: 10 }}
        >
          <color attach="background" args={['#080c14']} />
          <Environment resolution={256} frames={1}>
            <Lightformer
              form="rect"
              intensity={2.4}
              color="#f8fafc"
              position={[0, 1.5, 0]}
              rotation={[Math.PI * 0.5, 0, 0]}
              scale={[2, 2, 1]}
            />
            <Lightformer
              form="rect"
              intensity={1.4}
              color="#fef3c7"
              position={[1.2, 0.9, 1.0]}
              target={[0, 0, 0]}
              scale={[1.5, 1, 1]}
            />
          </Environment>
          <ambientLight intensity={0.45} />
          <directionalLight position={[0.4, 0.8, 0.5]} intensity={1.45} castShadow />
          <hemisphereLight args={['#e2e8f0', '#1e293b', 0.4]} />

          <OrbitControls makeDefault minDistance={0.08} maxDistance={1.2} />

          {/* Invisible 8mm Raycast Build Plate at Y=0 */}
          <mesh
            rotation={[-Math.PI * 0.5, 0, 0]}
            position={[0, 0, 0]}
            receiveShadow
            onPointerMove={handlePointerMoveSnap}
            onClick={handlePlaceGhostPart}
          >
            <planeGeometry args={[0.48, 0.48]} />
            <meshStandardMaterial color="#0f172a" transparent opacity={0.65} />
          </mesh>

          {/* 8 mm LEGO Technic Grid (cellSize = 0.008m, sectionSize = 5M = 0.040m) */}
          <Grid
            position={[0, 0.0004, 0]}
            args={[0.48, 0.48]}
            cellSize={0.008}
            cellThickness={0.7}
            cellColor="#1e3a5f"
            sectionSize={0.04}
            sectionThickness={1.2}
            sectionColor="#0ea5e9"
            fadeDistance={1.2}
          />

          {/* Forward (-Z) Orientation Indicator */}
          <Html position={[0, 0.004, -0.15]} center>
            <div className="px-2 py-0.5 rounded bg-cyan-500/20 border border-cyan-500/50 text-cyan-300 font-mono text-[10px] pointer-events-none">
              ▲ FRONT (-Z)
            </div>
          </Html>

          {/* Placed Robot Parts (registered for the Download Model menu) */}
          <ExportableGroup exportKey="robot">
          {activeRobot.parts.map((part) => {
            const asset = part.assetId ? project.assets[part.assetId] : undefined;
            return (
              <group
                key={part.id}
                ref={(el) => {
                  partGroupRefs.current[part.id] = el;
                }}
                position={[
                  part.positionMm[0] * MM_TO_M,
                  part.positionMm[1] * MM_TO_M,
                  part.positionMm[2] * MM_TO_M,
                ]}
                rotation={[
                  THREE.MathUtils.degToRad(part.rotationDeg[0]),
                  THREE.MathUtils.degToRad(part.rotationDeg[1]),
                  THREE.MathUtils.degToRad(part.rotationDeg[2]),
                ]}
                onPointerMove={handlePointerMoveSnap}
              >
                <LegoPartMesh
                  catalogId={part.catalogId}
                  color={part.color}
                  selected={part.id === selectedPartId && !placingCatalogId}
                  asset={asset}
                  onClick={(e) => {
                    if (placingCatalogId) {
                      handlePlaceGhostPart(e as unknown as ThreeEvent<MouseEvent>);
                      return;
                    }
                    e.stopPropagation();
                    setSelectedPartId(part.id);
                  }}
                />
                {part.port ? (
                  <Html position={[0, 0.028, 0]} center>
                    <div className="px-1.5 py-0.2 rounded bg-slate-900/90 border border-amber-400/70 text-amber-300 font-mono font-bold text-[10px] pointer-events-none">
                      Port {part.port}
                    </div>
                  </Html>
                ) : null}
              </group>
            );
          })}
          </ExportableGroup>

          {/* Translucent 8mm Snapping Ghost Preview */}
          {placingCatalogId ? (
            <group
              position={[
                ghostPosMm[0] * MM_TO_M,
                ghostPosMm[1] * MM_TO_M,
                ghostPosMm[2] * MM_TO_M,
              ]}
              rotation={[
                THREE.MathUtils.degToRad(ghostPitchDeg),
                THREE.MathUtils.degToRad(ghostYawDeg),
                0,
              ]}
            >
              <ExportableGroup exportKey={`part-catalog:${placingCatalogId}`}>
                <LegoPartMesh
                  catalogId={placingCatalogId}
                  color={PART_CATALOG_MAP.get(placingCatalogId)?.defaultColor ?? '#38bdf8'}
                  ghost
                />
              </ExportableGroup>
            </group>
          ) : null}

          {/* 3D Center of Mass (CoM) Gizmo */}
          {showComGizmo ? (
            <group position={[com[0] * MM_TO_M, com[1] * MM_TO_M, com[2] * MM_TO_M]}>
              <mesh>
                <sphereGeometry args={[0.008, 20, 20]} />
                <meshStandardMaterial
                  color="#ec4899"
                  emissive="#ec4899"
                  emissiveIntensity={0.9}
                />
              </mesh>
              <Html position={[0, 0.016, 0]} center>
                <div className="px-1.5 py-0.5 rounded bg-fuchsia-950/90 border border-fuchsia-400 text-fuchsia-200 font-mono text-[10px] whitespace-nowrap pointer-events-none">
                  CoM ({com[0]}, {com[1]}, {com[2]} mm)
                </div>
              </Html>
            </group>
          ) : null}
        </Canvas>
      </div>

      {/* RIGHT PANEL: Computed DriveBase Specs & Port A–F Kinematic Binding */}
      <div className="w-80 shrink-0 flex flex-col bg-ide-panel border-l border-ide-border overflow-y-auto p-3 space-y-4">
        {/* Auto-Computed Robot Physics Card */}
        <div className="p-3 rounded-lg bg-ide-surface border border-ide-border space-y-2">
          <div className="font-bold text-slate-100 flex items-center gap-1.5">
            <Cpu className="w-4 h-4 text-cyan-400" />
            <span>Computed DriveBase Specs</span>
          </div>

          <div className="grid grid-cols-2 gap-2 font-mono">
            <div className="p-2 rounded bg-ide-bg border border-ide-border">
              <div className="text-[10px] text-slate-400">Total Mass</div>
              <div className="text-sm font-bold text-amber-400">
                {activeRobot.specs.totalMassGrams} g
              </div>
            </div>
            <div className="p-2 rounded bg-ide-bg border border-ide-border">
              <div className="text-[10px] text-slate-400">Wheel Diameter</div>
              <div className="text-sm font-bold text-cyan-300">
                {activeRobot.specs.wheelDiameterMm} mm
              </div>
            </div>
            <div className="p-2 rounded bg-ide-bg border border-ide-border">
              <div className="text-[10px] text-slate-400">Axle Track</div>
              <div className="text-sm font-bold text-emerald-400">
                {activeRobot.specs.axleTrackMm} mm
              </div>
            </div>
            <div className="p-2 rounded bg-ide-bg border border-ide-border">
              <div className="text-[10px] text-slate-400">Footprint (W×L)</div>
              <div className="text-sm font-bold text-slate-200">
                {activeRobot.specs.chassisWidthMm}×{activeRobot.specs.chassisLengthMm}
              </div>
            </div>
          </div>

          <div className="p-2 rounded bg-[#090c12] border border-ide-border font-mono text-[11px] text-cyan-300 select-all">
            DriveBase(left, right, wheel_diameter={activeRobot.specs.wheelDiameterMm}, axle_track=
            {activeRobot.specs.axleTrackMm})
          </div>
        </div>

        {/* Selected Part Inspector & Port Assignment */}
        {selectedPart ? (
          <div className="p-3 rounded-lg bg-ide-surface border border-cyan-500/40 space-y-3">
            <div className="flex items-center justify-between">
              <input
                type="text"
                value={selectedPart.name}
                onChange={(e) => updateSelectedPart({ name: e.target.value })}
                className="font-semibold bg-ide-bg px-2 py-1 rounded border border-ide-border text-slate-100 w-52"
              />
              <DownloadModelMenu
                targetKey={`part:${selectedPart.id}`}
                fileBase={`lego-${selectedPart.catalogId}`}
                formats={['glb', 'stl']}
                compact
                label={`LEGO part ${selectedPart.name}`}
                title="Download this LEGO Technic part uncompressed (.glb / .stl)"
              />
              <button
                type="button"
                title="Delete Part"
                onClick={() => {
                  const remaining = activeRobot.parts.filter((p) => p.id !== selectedPart.id);
                  setActiveRobotParts(remaining);
                  setSelectedPartId(remaining[0]?.id ?? null);
                }}
                className="p-1.5 rounded bg-red-950/50 hover:bg-red-900/60 text-red-400 border border-red-500/30"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Port A-F, Role, and Direction */}
            <div className="grid grid-cols-2 gap-2">
              <label className="space-y-1">
                <span className="text-slate-400">Hub Port (A–F)</span>
                <select
                  value={selectedPart.port ?? ''}
                  onChange={(e) =>
                    updateSelectedPart({
                      port: (e.target.value || undefined) as LegoPort | undefined,
                    })
                  }
                  className="w-full px-2 py-1.5 rounded bg-ide-bg border border-ide-border text-amber-300 font-mono font-bold"
                >
                  <option value="">Unassigned</option>
                  {(['A', 'B', 'C', 'D', 'E', 'F'] as LegoPort[]).map((p) => (
                    <option key={p} value={p}>
                      Port.{p}
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1">
                <span className="text-slate-400">Kinematic Role</span>
                <select
                  value={selectedPart.role}
                  onChange={(e) =>
                    updateSelectedPart({ role: e.target.value as PartRole })
                  }
                  className="w-full px-2 py-1.5 rounded bg-ide-bg border border-ide-border text-slate-100"
                >
                  <option value="none">Structural / Passive</option>
                  <option value="left-drive">Left Drive Motor</option>
                  <option value="right-drive">Right Drive Motor</option>
                  <option value="attachment-motor">Attachment Motor</option>
                  <option value="color-sensor">Color Sensor</option>
                </select>
                <p className="text-[10px] text-slate-500 pt-0.5">
                  Legal sensors: colour sensor + hub IMU gyro only.
                </p>
              </label>
            </div>

            {selectedPart.port ? (
              <label className="block space-y-1">
                <span className="text-slate-400">Physical Mounting Polarity</span>
                <select
                  value={selectedPart.direction ?? 'CLOCKWISE'}
                  onChange={(e) =>
                    updateSelectedPart({ direction: e.target.value as PortDirection })
                  }
                  className="w-full px-2 py-1.5 rounded bg-ide-bg border border-ide-border text-slate-200 font-mono"
                >
                  <option value="CLOCKWISE">Direction.CLOCKWISE</option>
                  <option value="COUNTERCLOCKWISE">Direction.COUNTERCLOCKWISE</option>
                </select>
              </label>
            ) : null}

            {/* 8mm Grid Position Controls */}
            <div className="grid grid-cols-3 gap-2">
              {(['X (8mm)', 'Y (3.2mm)', 'Z (8mm)'] as const).map((lbl, idx) => (
                <label key={lbl} className="space-y-0.5">
                  <span className="text-[10px] text-slate-400">{lbl}</span>
                  <input
                    type="number"
                    step={idx === 1 ? 3.2 : 8}
                    value={selectedPart.positionMm[idx]}
                    onChange={(e) => {
                      const next: [number, number, number] = [...selectedPart.positionMm];
                      next[idx] = Number(e.target.value) || 0;
                      updateSelectedPart({ positionMm: next });
                    }}
                    className="w-full px-1.5 py-1 rounded bg-ide-bg border border-ide-border font-mono text-slate-100"
                  />
                </label>
              ))}
            </div>

            {/* Quick 90° Rotate Buttons */}
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  updateSelectedPart({
                    rotationDeg: [
                      selectedPart.rotationDeg[0],
                      (selectedPart.rotationDeg[1] + 90) % 360,
                      selectedPart.rotationDeg[2],
                    ],
                  })
                }
                className="flex-1 flex items-center justify-center gap-1 py-1.5 rounded bg-ide-bg hover:bg-ide-hover border border-ide-border text-slate-200"
              >
                <RotateCw className="w-3.5 h-3.5 text-cyan-400" />
                <span>Yaw +90° (R)</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  updateSelectedPart({
                    rotationDeg: [
                      (selectedPart.rotationDeg[0] + 90) % 360,
                      selectedPart.rotationDeg[1],
                      selectedPart.rotationDeg[2],
                    ],
                  })
                }
                className="flex-1 flex items-center justify-center gap-1 py-1.5 rounded bg-ide-bg hover:bg-ide-hover border border-ide-border text-slate-200"
              >
                <RotateCw className="w-3.5 h-3.5 text-amber-400" />
                <span>Tilt +90° (F)</span>
              </button>
            </div>

            {/* LEGO Color Swatches */}
            <div className="space-y-1">
              <span className="text-slate-400">LEGO Element Color</span>
              <div className="flex flex-wrap gap-1.5">
                {LEGO_SWATCHES.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    onClick={() => updateSelectedPart({ color: hex })}
                    className={`w-5 h-5 rounded-full border ${
                      selectedPart.color === hex
                        ? 'border-white scale-110 ring-2 ring-cyan-400'
                        : 'border-slate-700'
                    }`}
                    style={{ backgroundColor: hex }}
                  />
                ))}
              </div>
            </div>
          </div>
        ) : null}

        {/* Robot Assembly Parts List */}
        <div className="space-y-1.5">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Robot Assembly ({activeRobot.parts.length} parts)
          </div>
          <div className="space-y-1 max-h-56 overflow-y-auto pr-1">
            {activeRobot.parts.map((p) => (
              <div
                key={p.id}
                onClick={() => {
                  setPlacingCatalogId(null);
                  setSelectedPartId(p.id);
                }}
                className={`flex items-center justify-between px-2.5 py-1.5 rounded cursor-pointer border ${
                  p.id === selectedPartId
                    ? 'bg-cyan-950/50 border-cyan-500/60 text-cyan-200'
                    : 'bg-ide-surface border-ide-border text-slate-300 hover:bg-ide-hover'
                }`}
              >
                <span className="truncate flex items-center gap-1.5">
                  <span
                    className="w-2.5 h-2.5 rounded-sm shrink-0"
                    style={{ backgroundColor: p.color }}
                  />
                  {p.name}
                </span>
                {p.port ? (
                  <span className="px-1.5 py-0.2 rounded bg-amber-500/20 text-amber-300 font-mono font-bold text-[10px]">
                    {p.port}
                  </span>
                ) : null}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
