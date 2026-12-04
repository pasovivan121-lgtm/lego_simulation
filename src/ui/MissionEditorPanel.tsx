import React, { useRef, useState } from 'react';
import { archiveUploadedFile } from '../lib/teamAssets';
import { TopDownAlignmentView } from './TopDownAlignmentView';
import {
  Box,
  Compass,
  Crosshair,
  FileUp,
  ImagePlus,
  Lock,
  Move,
  Plus,
  RotateCw,
  ShieldAlert,
  Sparkles,
  Trash2,
  Unlock,
} from 'lucide-react';
import {
  ColliderShapeType,
  MatFitMode,
  MissionModel,
  MissionPhysicsMode,
  PrimitivePropKind,
  ScoringRule,
  ScoringZone,
  ScoringZoneRole,
} from '../projects/types';
import { useProjectStore } from '../projects/useProjectStore';
import { readFileAsProjectAsset } from '../scene/ModelImporter';
import { DownloadModelMenu } from './DownloadModelMenu';
import { slugifyModelName } from '../export/modelExporters';

const PRIMITIVE_SPAWN_PRESETS: {
  kind: PrimitivePropKind;
  label: string;
  dims: [number, number, number];
  color: string;
  mass: number;
  mode: MissionPhysicsMode;
  collider: ColliderShapeType;
}[] = [
  {
    kind: 'cargo-cube',
    label: 'Cargo Cube (44mm)',
    dims: [44, 44, 44],
    color: '#22c55e',
    mass: 35,
    mode: 'dynamic',
    collider: 'box',
  },
  {
    kind: 'cylinder',
    label: 'Can / Cup (Ø52×70mm)',
    dims: [52, 70, 52],
    color: '#06b6d4',
    mass: 30,
    mode: 'dynamic',
    collider: 'cylinder',
  },
  {
    kind: 'ring',
    label: 'Mission Loop Ring',
    dims: [72, 72, 18],
    color: '#f59e0b',
    mass: 22,
    mode: 'dynamic',
    collider: 'cylinder',
  },
  {
    kind: 'lever',
    label: 'Hinged Switch Lever',
    dims: [92, 65, 50],
    color: '#eab308',
    mass: 48,
    mode: 'articulated',
    collider: 'box',
  },
  {
    kind: 'ramp',
    label: 'Drive-Over Ramp',
    dims: [200, 40, 120],
    color: '#3b82f6',
    mass: 240,
    mode: 'static',
    collider: 'trimesh',
  },
  {
    kind: 'wall',
    label: 'Guide Wall Barrier',
    dims: [180, 55, 20],
    color: '#64748b',
    mass: 160,
    mode: 'static',
    collider: 'box',
  },
  {
    kind: 'rfb-flower-waste',
    label: '6-Petal Recycling Flower',
    dims: [38, 6, 38],
    color: '#dc2626',
    mass: 5,
    mode: 'dynamic',
    collider: 'cylinder',
  },
  {
    kind: 'rfb-book-jenga',
    label: 'Library Book (Jenga 75×25×15)',
    dims: [75, 15, 25],
    color: '#cfa670',
    mass: 16,
    mode: 'dynamic',
    collider: 'box',
  },
  {
    kind: 'rfb-sponge',
    label: 'Dual-Layer Sponge',
    dims: [95, 30, 65],
    color: '#fde047',
    mass: 12,
    mode: 'dynamic',
    collider: 'box',
  },
  {
    kind: 'rfb-sharo-dog',
    label: 'Sharo (LEGO Dog)',
    dims: [32, 48, 64],
    color: '#18181b',
    mass: 28,
    mode: 'dynamic',
    collider: 'box',
  },
  {
    kind: 'rfb-wood-cube',
    label: 'Humanitarian Aid Cube (18 mm)',
    dims: [18, 18, 18],
    color: '#dfc195',
    mass: 6,
    mode: 'dynamic',
    collider: 'box',
  },
  {
    kind: 'rfb-actor',
    label: 'Actor (93×25×18)',
    dims: [93, 18, 25],
    color: '#2563eb',
    mass: 22,
    mode: 'dynamic',
    collider: 'box',
  },
  {
    kind: 'rfb-maca-cube',
    label: 'Maca Broth Cube (31×23×11)',
    dims: [31, 11, 23],
    color: '#facc15',
    mass: 12,
    mode: 'dynamic',
    collider: 'box',
  },
  {
    kind: 'rfb-camera-tape',
    label: 'Camera Tape Roll (58/26/19)',
    dims: [58, 19, 58],
    color: '#fef08a',
    mass: 28,
    mode: 'dynamic',
    collider: 'cylinder',
  },
  {
    kind: 'rfb-sap-cup',
    label: 'SAP Cup (hollow, 72/50/82)',
    dims: [72, 82, 72],
    color: '#f8fafc',
    mass: 15,
    mode: 'dynamic',
    collider: 'cylinder',
  },
  {
    kind: 'rfb-tree-cans',
    label: 'The Tree (2 × 330 ml cans)',
    dims: [116, 148, 58],
    color: '#dc2626',
    mass: 710,
    mode: 'dynamic',
    collider: 'convex-hull',
  },
  {
    kind: 'lego-flower',
    label: 'LEGO Flower (multi-part)',
    dims: [24, 32, 24],
    color: '#f472b6',
    mass: 4,
    mode: 'dynamic',
    collider: 'convex-hull',
  },
  {
    kind: 'lego-bush',
    label: 'LEGO Bush (multi-part)',
    dims: [32, 32, 32],
    color: '#15803d',
    mass: 7,
    mode: 'dynamic',
    collider: 'convex-hull',
  },
  {
    kind: 'lego-tree',
    label: 'LEGO Tree (multi-part)',
    dims: [40, 64, 40],
    color: '#15803d',
    mass: 14,
    mode: 'dynamic',
    collider: 'convex-hull',
  },
];

/** LEGO-assembled props are a Technic-palette feature, never offered in the DIY workspace. */
const LEGO_ONLY_PROP_KINDS = new Set<PrimitivePropKind>([
  'lego-flower',
  'lego-bush',
  'lego-tree',
]);

export const MissionEditorPanel: React.FC = () => {
  const project = useProjectStore((s) => s.getActiveProject());
  const hardwareMode = useProjectStore((s) => s.hardwareMode);
  const updateTableConfig = useProjectStore((s) => s.updateTableConfig);
  const selectedModelId = useProjectStore((s) => s.selectedMissionModelId);
  const selectMissionModel = useProjectStore((s) => s.selectMissionModel);
  const transformGizmoMode = useProjectStore((s) => s.transformGizmoMode);
  const setTransformGizmoMode = useProjectStore((s) => s.setTransformGizmoMode);
  const addMissionModel = useProjectStore((s) => s.addMissionModel);
  const updateMissionModel = useProjectStore((s) => s.updateMissionModel);
  const lockCurrentMissionLayout = useProjectStore((s) => s.lockCurrentMissionLayout);
  const deleteMissionModel = useProjectStore((s) => s.deleteMissionModel);

  const selectedZoneId = useProjectStore((s) => s.selectedScoringZoneId);
  const selectScoringZone = useProjectStore((s) => s.selectScoringZone);
  const addScoringZone = useProjectStore((s) => s.addScoringZone);
  const updateScoringZone = useProjectStore((s) => s.updateScoringZone);
  const deleteScoringZone = useProjectStore((s) => s.deleteScoringZone);
  const updateActiveRobot = useProjectStore((s) => s.updateActiveRobot);

  const [activeTab, setActiveTab] = useState<'field' | 'models' | 'zones'>('models');
  const [uploadingModel, setUploadingModel] = useState(false);
  const [showTopDown, setShowTopDown] = useState(false);

  const matInputRef = useRef<HTMLInputElement | null>(null);
  const modelInputRef = useRef<HTMLInputElement | null>(null);

  const activeRobot =
    project.robots.find((r) => r.id === project.activeRobotId) || project.robots[0];

  const selectedModel = project.missionModels.find((m) => m.id === selectedModelId) ?? null;
  const selectedZone = project.scoringZones.find((z) => z.id === selectedZoneId) ?? null;

  const handleMatImageUpload = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      updateTableConfig({ matDataUrl: String(reader.result) });
    };
    reader.readAsDataURL(file);
    // Shared copy for the team workspace: {team_id}/{project_id}/{filename}
    archiveUploadedFile(file, file.name, project.id);
  };

  const handleSpawnPreset = (preset: (typeof PRIMITIVE_SPAWN_PRESETS)[number]) => {
    const cx = Math.round(project.table.widthMm * 0.5);
    const cz = Math.round(project.table.depthMm * 0.5);
    const cy = preset.kind === 'ramp' || preset.mode === 'articulated' ? 0 : Math.round(preset.dims[1] * 0.5);

    const model: MissionModel = {
      id: `mm-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: preset.label,
      kind: preset.kind,
      positionMm: [cx, cy, cz],
      rotationDeg: preset.kind === 'ring' ? [90, 0, 0] : [0, 0, 0],
      initialPositionMm: [cx, cy, cz],
      initialRotationDeg: preset.kind === 'ring' ? [90, 0, 0] : [0, 0, 0],
      dimensionsMm: [...preset.dims],
      scale: 1,
      color: preset.color,
      massGrams: preset.mass,
      friction: 0.48,
      restitution: 0.1,
      physicsMode: preset.mode,
      colliderType: preset.collider,
      articulation:
        preset.mode === 'articulated'
          ? { jointType: 'hinge', axis: 'z', minLimit: -60, maxLimit: 60 }
          : undefined,
      locked: false,
    };
    addMissionModel(model);
  };

  const handleModelFilesImport = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setUploadingModel(true);
    try {
      for (const file of Array.from(files)) {
        // LEGO/Studio formats stay out of the DIY workspace (drag-drop guard).
        if (hardwareMode === 'diy' && /\.(io|ldr|mpd)$/i.test(file.name)) continue;
        const { asset, inferredDimensionsMm } = await readFileAsProjectAsset(file);
        const cx = Math.round(project.table.widthMm * 0.5);
        const cz = Math.round(project.table.depthMm * 0.5);
        const model: MissionModel = {
          id: `mm-imp-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
          name: file.name.replace(/\.[^.]+$/, ''),
          kind: 'custom-mesh',
          positionMm: [cx, 0, cz],
          rotationDeg: [0, 0, 0],
          initialPositionMm: [cx, 0, cz],
          initialRotationDeg: [0, 0, 0],
          dimensionsMm: inferredDimensionsMm,
          scale: 1,
          color: '#f59e0b',
          massGrams: 65,
          friction: 0.5,
          restitution: 0.1,
          physicsMode: 'static',
          colliderType: 'box',
          locked: false,
          assetId: asset.id,
          assetFormat: asset.format === 'image' ? undefined : asset.format,
        };
        addMissionModel(model, asset);
      }
    } finally {
      setUploadingModel(false);
    }
  };

  const handleAddScoringZone = (role: ScoringZoneRole) => {
    const colorMap: Record<ScoringZoneRole, string> = {
      launch: '#0ea5e9',
      delivery: '#22c55e',
      bonus: '#eab308',
      penalty: '#ef4444',
    };
    const defaultPts = role === 'penalty' ? -10 : 20;
    const newZone: ScoringZone = {
      id: `zone-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      name: `${role.charAt(0).toUpperCase() + role.slice(1)} Zone`,
      role,
      shape: 'rect',
      centerMm: [Math.round(project.table.widthMm * 0.5), Math.round(project.table.depthMm * 0.5)],
      sizeMm: [220, 180],
      color: colorMap[role],
      rules: [
        {
          id: `rule-${Date.now()}`,
          description:
            role === 'penalty'
              ? 'Robot touches Penalty Zone (-10 pts)'
              : 'Cargo delivered inside Zone (+20 pts)',
          triggerType: role === 'penalty' ? 'robot_in_zone' : 'any_cargo_in_zone',
          points: defaultPts,
        },
      ],
    };
    addScoringZone(newZone);
  };

  return (
    <div className="flex flex-col h-full bg-ide-panel border-l border-ide-border text-xs">
      {/* Sub-navigation Tabs */}
      <div className="grid grid-cols-3 border-b border-ide-border bg-ide-bg p-1 gap-1">
        <button
          type="button"
          onClick={() => setActiveTab('field')}
          className={`py-1.5 rounded font-semibold transition-colors ${
            activeTab === 'field'
              ? 'bg-ide-surface text-amber-400 border border-amber-500/40'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          Field & Mat
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('models')}
          className={`py-1.5 rounded font-semibold transition-colors ${
            activeTab === 'models'
              ? 'bg-ide-surface text-cyan-400 border border-cyan-500/40'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          3D Missions ({project.missionModels.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('zones')}
          className={`py-1.5 rounded font-semibold transition-colors ${
            activeTab === 'zones'
              ? 'bg-ide-surface text-emerald-400 border border-emerald-500/40'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          Zones & Rules ({project.scoringZones.length})
        </button>
      </div>

      <TopDownAlignmentView open={showTopDown} onClose={() => setShowTopDown(false)} />

      <div className="flex-1 overflow-y-auto p-3 space-y-4">
        {/* ================= TAB 1: FIELD & MAT SETTINGS ================= */}
        {activeTab === 'field' ? (
          <>
            <div className="p-3 rounded-lg bg-ide-surface border border-ide-border space-y-2">
              <div className="font-semibold text-slate-200 flex items-center gap-1.5">
                <Crosshair className="w-4 h-4 text-cyan-400" />
                <span>Exact Prop Alignment</span>
              </div>
              <p className="text-[11px] text-slate-400 leading-relaxed">
                Every prop is placed from the printed mat via{' '}
                <code className="text-amber-300">matUVToFieldMm(u, v)</code>. Nudge anything on the
                flat mat view and lock the result as the default layout.
              </p>
              <button
                type="button"
                onClick={() => setShowTopDown(true)}
                className="w-full flex items-center justify-center gap-1.5 py-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold"
              >
                <Crosshair className="w-4 h-4" />
                <span>Top-Down Alignment View</span>
              </button>
            </div>
            <div className="space-y-2.5 p-3 rounded-lg bg-ide-surface border border-ide-border">
              <div className="font-semibold text-slate-200 flex items-center gap-1.5">
                <Compass className="w-4 h-4 text-amber-400" />
                <span>Parametric Table Dimensions (mm)</span>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <label className="space-y-1">
                  <span className="text-slate-400">Table Width (mm)</span>
                  <input
                    type="number"
                    min={400}
                    max={5000}
                    value={project.table.widthMm}
                    onChange={(e) =>
                      updateTableConfig({ widthMm: Math.max(400, Number(e.target.value) || 1400) })
                    }
                    className="w-full px-2 py-1.5 rounded bg-ide-bg border border-ide-border text-slate-100 font-mono"
                  />
                </label>

                <label className="space-y-1">
                  <span className="text-slate-400">Table Depth (mm)</span>
                  <input
                    type="number"
                    min={400}
                    max={4000}
                    value={project.table.depthMm}
                    onChange={(e) =>
                      updateTableConfig({ depthMm: Math.max(400, Number(e.target.value) || 700) })
                    }
                    className="w-full px-2 py-1.5 rounded bg-ide-bg border border-ide-border text-slate-100 font-mono"
                  />
                </label>

                <label className="space-y-1">
                  <span className="text-slate-400">Border Wall Height (mm)</span>
                  <input
                    type="number"
                    min={15}
                    max={250}
                    value={project.table.wallHeightMm}
                    onChange={(e) =>
                      updateTableConfig({ wallHeightMm: Math.max(15, Number(e.target.value) || 50) })
                    }
                    className="w-full px-2 py-1.5 rounded bg-ide-bg border border-ide-border text-slate-100 font-mono"
                  />
                </label>

                <label className="space-y-1">
                  <span className="text-slate-400">Wall Thickness (mm)</span>
                  <input
                    type="number"
                    min={10}
                    max={100}
                    value={project.table.wallThicknessMm}
                    onChange={(e) =>
                      updateTableConfig({
                        wallThicknessMm: Math.max(10, Number(e.target.value) || 18),
                      })
                    }
                    className="w-full px-2 py-1.5 rounded bg-ide-bg border border-ide-border text-slate-100 font-mono"
                  />
                </label>

                <label className="space-y-1">
                  <span className="text-slate-400">Match Timer (sec)</span>
                  <input
                    type="number"
                    min={30}
                    max={600}
                    value={project.table.matchDurationSec}
                    onChange={(e) =>
                      updateTableConfig({
                        matchDurationSec: Math.max(30, Number(e.target.value) || 120),
                      })
                    }
                    className="w-full px-2 py-1.5 rounded bg-ide-bg border border-ide-border text-slate-100 font-mono"
                  />
                </label>

                <label className="space-y-1">
                  <span className="text-slate-400">Grid Overlay Step (mm)</span>
                  <div className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={project.table.showGridOverlay}
                      onChange={(e) => updateTableConfig({ showGridOverlay: e.target.checked })}
                      className="rounded accent-cyan-500"
                    />
                    <input
                      type="number"
                      min={20}
                      max={500}
                      value={project.table.gridStepMm}
                      onChange={(e) =>
                        updateTableConfig({
                          gridStepMm: Math.max(20, Number(e.target.value) || 100),
                        })
                      }
                      className="w-full px-2 py-1.5 rounded bg-ide-bg border border-ide-border text-slate-100 font-mono"
                    />
                  </div>
                </label>
              </div>
            </div>

            {/* Robot Base Spawn Configuration */}
            <div className="space-y-2.5 p-3 rounded-lg bg-ide-surface border border-ide-border">
              <div className="font-semibold text-slate-200 flex items-center gap-1.5">
                <Crosshair className="w-4 h-4 text-cyan-400" />
                <span>Robot Launch Spawn Pose</span>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <label className="space-y-1">
                  <span className="text-slate-400">Spawn X (mm)</span>
                  <input
                    type="number"
                    value={activeRobot.spawnPositionMm[0]}
                    onChange={(e) =>
                      updateActiveRobot({
                        spawnPositionMm: [
                          Number(e.target.value) || 150,
                          activeRobot.spawnPositionMm[1],
                        ],
                      })
                    }
                    className="w-full px-2 py-1 rounded bg-ide-bg border border-ide-border text-slate-100 font-mono"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-slate-400">Spawn Z (mm)</span>
                  <input
                    type="number"
                    value={activeRobot.spawnPositionMm[1]}
                    onChange={(e) =>
                      updateActiveRobot({
                        spawnPositionMm: [
                          activeRobot.spawnPositionMm[0],
                          Number(e.target.value) || 150,
                        ],
                      })
                    }
                    className="w-full px-2 py-1 rounded bg-ide-bg border border-ide-border text-slate-100 font-mono"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-slate-400">Heading (°)</span>
                  <input
                    type="number"
                    value={activeRobot.spawnHeadingDeg}
                    onChange={(e) =>
                      updateActiveRobot({ spawnHeadingDeg: Number(e.target.value) || 0 })
                    }
                    className="w-full px-2 py-1 rounded bg-ide-bg border border-ide-border text-slate-100 font-mono"
                  />
                </label>
              </div>
            </div>

            {/* Custom Mat Upload & Calibration */}
            <div
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                const f = e.dataTransfer.files[0];
                if (f) handleMatImageUpload(f);
              }}
              className="space-y-3 p-3 rounded-lg bg-ide-surface border border-dashed border-cyan-500/40"
            >
              <div className="flex items-center justify-between">
                <span className="font-semibold text-slate-200 flex items-center gap-1.5">
                  <ImagePlus className="w-4 h-4 text-cyan-400" />
                  <span>Custom Mat Texture & Sensor Calibration</span>
                </span>
                <button
                  type="button"
                  onClick={() => matInputRef.current?.click()}
                  className="px-2.5 py-1 rounded bg-cyan-600 hover:bg-cyan-500 text-white font-semibold"
                >
                  Upload Mat
                </button>
                <input
                  ref={matInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleMatImageUpload(f);
                  }}
                />
              </div>

              <p className="text-[11px] text-slate-400 leading-relaxed">
                Drag & drop any high-res <code className="text-slate-200">PNG / JPG / WebP</code>{' '}
                competition mat. The offscreen optical canvas automatically updates all virtual{' '}
                <code className="text-cyan-300">ColorSensor</code> reflections and RGB/HSV values!
              </p>

              <div className="grid grid-cols-2 gap-2">
                <label className="space-y-1">
                  <span className="text-slate-400">Fit / Scaling Mode</span>
                  <select
                    value={project.table.matFitMode}
                    onChange={(e) =>
                      updateTableConfig({ matFitMode: e.target.value as MatFitMode })
                    }
                    className="w-full px-2 py-1.5 rounded bg-ide-bg border border-ide-border text-slate-100"
                  >
                    <option value="fit">Fit Aspect Ratio</option>
                    <option value="stretch">Stretch to Walls</option>
                    <option value="calibrated">Calibrated Wall Offset</option>
                  </select>
                </label>

                <label className="space-y-1">
                  <span className="text-slate-400">Mat Rotation</span>
                  <select
                    value={project.table.matRotationDeg}
                    onChange={(e) =>
                      updateTableConfig({
                        matRotationDeg: Number(e.target.value) as 0 | 90 | 180 | 270,
                      })
                    }
                    className="w-full px-2 py-1.5 rounded bg-ide-bg border border-ide-border text-slate-100"
                  >
                    <option value={0}>0° (Standard)</option>
                    <option value={90}>90° Clockwise</option>
                    <option value={180}>180° Flipped</option>
                    <option value={270}>270° Counter-CW</option>
                  </select>
                </label>

                <label className="space-y-1">
                  <span className="text-slate-400">Margin / Offset X (mm)</span>
                  <input
                    type="number"
                    value={project.table.matMarginXMm}
                    onChange={(e) =>
                      updateTableConfig({ matMarginXMm: Number(e.target.value) || 0 })
                    }
                    className="w-full px-2 py-1 rounded bg-ide-bg border border-ide-border text-slate-100 font-mono"
                  />
                </label>

                <label className="space-y-1">
                  <span className="text-slate-400">Margin / Offset Z (mm)</span>
                  <input
                    type="number"
                    value={project.table.matMarginZMm}
                    onChange={(e) =>
                      updateTableConfig({ matMarginZMm: Number(e.target.value) || 0 })
                    }
                    className="w-full px-2 py-1 rounded bg-ide-bg border border-ide-border text-slate-100 font-mono"
                  />
                </label>
              </div>
            </div>
          </>
        ) : null}

        {/* ================= TAB 2: 3D MISSION MODELS & SCENE EDITOR ================= */}
        {activeTab === 'models' ? (
          <>
            {/* Custom 3D File Importer */}
            <div
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                void handleModelFilesImport(e.dataTransfer.files);
              }}
              className="p-3 rounded-lg bg-ide-surface border border-dashed border-amber-500/40 space-y-2"
            >
              <div className="flex items-center justify-between">
                <span className="font-semibold text-slate-200 flex items-center gap-1.5">
                  <FileUp className="w-4 h-4 text-amber-400" />
                  <span>Import 3D Mission Model</span>
                </span>
                <button
                  type="button"
                  disabled={uploadingModel}
                  onClick={() => modelInputRef.current?.click()}
                  className="px-2.5 py-1 rounded bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold"
                >
                  {uploadingModel
                    ? 'Loading...'
                    : hardwareMode === 'lego'
                      ? 'Upload .io / .ldr / .glb / .stl'
                      : 'Upload .glb / .stl / .obj'}
                </button>
                <input
                  ref={modelInputRef}
                  type="file"
                  multiple
                  accept={
                    hardwareMode === 'lego'
                      ? '.glb,.gltf,.stl,.obj,.ldr,.mpd,.io'
                      : '.glb,.gltf,.stl,.obj'
                  }
                  className="hidden"
                  onChange={(e) => void handleModelFilesImport(e.target.files)}
                />
              </div>
              <p className="text-[11px] text-slate-400">
                {hardwareMode === 'lego' ? (
                  <>
                    Supports BrickLink Studio <code className="text-amber-300">.io</code>, LDraw{' '}
                    <code className="text-amber-300">.ldr</code>,{' '}
                    <code className="text-slate-200">.glb/.gltf</code>,{' '}
                    <code className="text-slate-200">.stl</code>, and{' '}
                    <code className="text-slate-200">.obj</code>.
                  </>
                ) : (
                  <>
                    Tinkercad-ready <code className="text-slate-200">.glb/.gltf</code>,{' '}
                    <code className="text-slate-200">.stl</code>, and{' '}
                    <code className="text-slate-200">.obj</code> — no LEGO formats in DIY mode.
                  </>
                )}
              </p>
            </div>

            {/* Quick-Spawn Parametric Props */}
            <div className="space-y-2">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Quick-Spawn Parametric Mission Props
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {PRIMITIVE_SPAWN_PRESETS.filter(
                  (preset) => hardwareMode === 'lego' || !LEGO_ONLY_PROP_KINDS.has(preset.kind)
                ).map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => handleSpawnPreset(preset)}
                    className="flex items-center gap-2 px-2.5 py-2 rounded bg-ide-surface hover:bg-ide-hover border border-ide-border text-left text-slate-200 transition-colors"
                  >
                    <span
                      className="w-3 h-3 rounded-sm shrink-0"
                      style={{ backgroundColor: preset.color }}
                    />
                    <span className="truncate">{preset.label}</span>
                  </button>
                ))}
              </div>
            </div>

            {/* Gizmo Mode & Lock Starting Layout */}
            <div className="flex items-center justify-between gap-2 p-2 rounded bg-ide-bg border border-ide-border">
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setTransformGizmoMode('translate')}
                  title="Translate Gizmo"
                  className={`flex items-center gap-1 px-2 py-1 rounded ${
                    transformGizmoMode === 'translate'
                      ? 'bg-cyan-600 text-white'
                      : 'text-slate-400 hover:bg-ide-hover'
                  }`}
                >
                  <Move className="w-3.5 h-3.5" />
                  <span>Move</span>
                </button>
                <button
                  type="button"
                  onClick={() => setTransformGizmoMode('rotate')}
                  title="Rotate Gizmo"
                  className={`flex items-center gap-1 px-2 py-1 rounded ${
                    transformGizmoMode === 'rotate'
                      ? 'bg-cyan-600 text-white'
                      : 'text-slate-400 hover:bg-ide-hover'
                  }`}
                >
                  <RotateCw className="w-3.5 h-3.5" />
                  <span>Rotate</span>
                </button>
              </div>

              <button
                type="button"
                onClick={lockCurrentMissionLayout}
                title="Save current positions as Reset Field starting coordinates"
                className="flex items-center gap-1 px-2 py-1 rounded bg-ide-surface hover:bg-ide-hover text-amber-300 border border-amber-500/30"
              >
                <Lock className="w-3.5 h-3.5" />
                <span>Save Reset Pose</span>
              </button>
            </div>

            {/* Placed Models List */}
            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Scene Mission Objects
              </div>
              {project.missionModels.length === 0 ? (
                <div className="text-slate-500 italic py-2">
                  No mission models placed yet. Spawn a prop or upload a 3D file above.
                </div>
              ) : (
                <div className="space-y-1 max-h-40 overflow-y-auto pr-1">
                  {project.missionModels.map((m) => (
                    <div
                      key={m.id}
                      onClick={() => selectMissionModel(m.id)}
                      className={`flex items-center justify-between px-2.5 py-1.5 rounded cursor-pointer border ${
                        m.id === selectedModelId
                          ? 'bg-cyan-950/50 border-cyan-500/60 text-cyan-200'
                          : 'bg-ide-surface border-ide-border text-slate-300 hover:bg-ide-hover'
                      }`}
                    >
                      <div className="flex items-center gap-2 truncate">
                        <Box className="w-3.5 h-3.5 shrink-0" style={{ color: m.color }} />
                        <span className="truncate font-medium">{m.name}</span>
                        <span className="text-[10px] px-1.5 py-0.2 rounded bg-ide-bg text-slate-400">
                          {m.physicsMode}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={(ev) => {
                          ev.stopPropagation();
                          deleteMissionModel(m.id);
                        }}
                        className="text-slate-500 hover:text-red-400 p-0.5"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Selected Model Physics & Transform Inspector */}
            {selectedModel ? (
              <div className="p-3 rounded-lg bg-ide-surface border border-cyan-500/40 space-y-2.5">
                <div className="flex items-center justify-between">
                  <input
                    type="text"
                    value={selectedModel.name}
                    onChange={(e) =>
                      updateMissionModel(selectedModel.id, { name: e.target.value })
                    }
                    className="font-semibold bg-ide-bg px-2 py-1 rounded border border-ide-border text-slate-100 w-44"
                  />
                  <div className="flex items-center gap-1.5">
                    <DownloadModelMenu
                      targetKey={`mission:${selectedModel.id}`}
                      fileBase={`mission-${slugifyModelName(selectedModel.name, 'prop')}`}
                      formats={
                        selectedModel.assetId ? ['glb', 'stl', 'original'] : ['glb', 'stl']
                      }
                      asset={
                        selectedModel.assetId
                          ? project.assets[selectedModel.assetId]
                          : undefined
                      }
                      compact
                      label={`mission model ${selectedModel.name}`}
                      title="Download this field prop uncompressed (.glb / .stl)"
                    />
                    <input
                      type="color"
                      value={selectedModel.color}
                      onChange={(e) =>
                        updateMissionModel(selectedModel.id, { color: e.target.value })
                      }
                      className="w-6 h-6 rounded cursor-pointer bg-transparent border-0"
                    />
                    <button
                      type="button"
                      title={selectedModel.locked ? 'Unlock Gizmo' : 'Lock Position'}
                      onClick={() =>
                        updateMissionModel(selectedModel.id, { locked: !selectedModel.locked })
                      }
                      className="p-1.5 rounded bg-ide-bg border border-ide-border text-slate-300"
                    >
                      {selectedModel.locked ? (
                        <Lock className="w-3.5 h-3.5 text-amber-400" />
                      ) : (
                        <Unlock className="w-3.5 h-3.5 text-emerald-400" />
                      )}
                    </button>
                  </div>
                </div>

                {/* Coordinates X, Y, Z & Snap to Mat */}
                <div className="grid grid-cols-3 gap-2">
                  {(['X', 'Y', 'Z'] as const).map((axis, idx) => (
                    <label key={axis} className="space-y-0.5">
                      <span className="text-slate-400">{axis} (mm)</span>
                      <input
                        type="number"
                        value={selectedModel.initialPositionMm[idx]}
                        onChange={(e) => {
                          const next: [number, number, number] = [
                            ...selectedModel.initialPositionMm,
                          ];
                          next[idx] = Number(e.target.value) || 0;
                          updateMissionModel(selectedModel.id, {
                            positionMm: next,
                            initialPositionMm: next,
                          });
                        }}
                        className="w-full px-1.5 py-1 rounded bg-ide-bg border border-ide-border font-mono text-slate-100"
                      />
                    </label>
                  ))}
                </div>

                {/* Dimensions W, H, D */}
                <div className="grid grid-cols-3 gap-2">
                  {(['Width', 'Height', 'Depth'] as const).map((lbl, idx) => (
                    <label key={lbl} className="space-y-0.5">
                      <span className="text-slate-400">{lbl} (mm)</span>
                      <input
                        type="number"
                        min={8}
                        value={selectedModel.dimensionsMm[idx]}
                        onChange={(e) => {
                          const next: [number, number, number] = [...selectedModel.dimensionsMm];
                          next[idx] = Math.max(8, Number(e.target.value) || 20);
                          updateMissionModel(selectedModel.id, { dimensionsMm: next });
                        }}
                        className="w-full px-1.5 py-1 rounded bg-ide-bg border border-ide-border font-mono text-slate-100"
                      />
                    </label>
                  ))}
                </div>

                {/* Physics Mode & Collider Type */}
                <div className="grid grid-cols-2 gap-2">
                  <label className="space-y-0.5">
                    <span className="text-slate-400">Physics Mode</span>
                    <select
                      value={selectedModel.physicsMode}
                      onChange={(e) =>
                        updateMissionModel(selectedModel.id, {
                          physicsMode: e.target.value as MissionPhysicsMode,
                        })
                      }
                      className="w-full px-2 py-1 rounded bg-ide-bg border border-ide-border text-slate-100"
                    >
                      <option value="static">Static (Velcroed)</option>
                      <option value="dynamic">Dynamic (Pushable)</option>
                      <option value="articulated">Articulated (Hinge/Slider)</option>
                    </select>
                  </label>

                  <label className="space-y-0.5">
                    <span className="text-slate-400">Collider Shape</span>
                    <select
                      value={selectedModel.colliderType}
                      onChange={(e) =>
                        updateMissionModel(selectedModel.id, {
                          colliderType: e.target.value as ColliderShapeType,
                        })
                      }
                      className="w-full px-2 py-1 rounded bg-ide-bg border border-ide-border text-slate-100"
                    >
                      <option value="box">Box</option>
                      <option value="cylinder">Cylinder</option>
                      <option value="convex-hull">ConvexHull</option>
                      <option value="trimesh">Trimesh</option>
                    </select>
                  </label>
                </div>

                {/* Mass, Friction, Restitution */}
                <div className="grid grid-cols-3 gap-2">
                  <label className="space-y-0.5">
                    <span className="text-slate-400">Mass (g)</span>
                    <input
                      type="number"
                      min={1}
                      value={selectedModel.massGrams}
                      onChange={(e) =>
                        updateMissionModel(selectedModel.id, {
                          massGrams: Math.max(1, Number(e.target.value) || 25),
                        })
                      }
                      className="w-full px-1.5 py-1 rounded bg-ide-bg border border-ide-border font-mono text-slate-100"
                    />
                  </label>
                  <label className="space-y-0.5">
                    <span className="text-slate-400">Friction</span>
                    <input
                      type="number"
                      step="0.05"
                      min={0}
                      max={2}
                      value={selectedModel.friction}
                      onChange={(e) =>
                        updateMissionModel(selectedModel.id, {
                          friction: Math.max(0, Number(e.target.value) || 0.4),
                        })
                      }
                      className="w-full px-1.5 py-1 rounded bg-ide-bg border border-ide-border font-mono text-slate-100"
                    />
                  </label>
                  <label className="space-y-0.5">
                    <span className="text-slate-400">Bounce</span>
                    <input
                      type="number"
                      step="0.05"
                      min={0}
                      max={1}
                      value={selectedModel.restitution}
                      onChange={(e) =>
                        updateMissionModel(selectedModel.id, {
                          restitution: Math.max(0, Number(e.target.value) || 0.1),
                        })
                      }
                      className="w-full px-1.5 py-1 rounded bg-ide-bg border border-ide-border font-mono text-slate-100"
                    />
                  </label>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    const snapY =
                      selectedModel.kind === 'ramp' || selectedModel.physicsMode === 'articulated'
                        ? 0
                        : Math.round(selectedModel.dimensionsMm[1] * 0.5);
                    const next: [number, number, number] = [
                      selectedModel.initialPositionMm[0],
                      snapY,
                      selectedModel.initialPositionMm[2],
                    ];
                    updateMissionModel(selectedModel.id, {
                      positionMm: next,
                      initialPositionMm: next,
                    });
                  }}
                  className="w-full py-1.5 rounded bg-ide-bg hover:bg-ide-hover border border-ide-border text-cyan-300 font-medium"
                >
                  Snap Flush to Mat Surface (Y = {selectedModel.kind === 'ramp' ? 0 : Math.round(selectedModel.dimensionsMm[1] * 0.5)} mm)
                </button>
              </div>
            ) : null}
          </>
        ) : null}

        {/* ================= TAB 3: SCORING ZONES & LIVE RULE BUILDER ================= */}
        {activeTab === 'zones' ? (
          <>
            <div className="grid grid-cols-3 gap-1.5">
              <button
                type="button"
                onClick={() => handleAddScoringZone('delivery')}
                className="flex items-center justify-center gap-1 py-1.5 rounded bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/40 text-emerald-300 font-semibold"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Delivery</span>
              </button>
              <button
                type="button"
                onClick={() => handleAddScoringZone('bonus')}
                className="flex items-center justify-center gap-1 py-1.5 rounded bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-amber-300 font-semibold"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Bonus</span>
              </button>
              <button
                type="button"
                onClick={() => handleAddScoringZone('penalty')}
                className="flex items-center justify-center gap-1 py-1.5 rounded bg-red-600/20 hover:bg-red-600/30 border border-red-500/40 text-red-300 font-semibold"
              >
                <ShieldAlert className="w-3.5 h-3.5" />
                <span>Penalty</span>
              </button>
            </div>

            <div className="space-y-1.5">
              {project.scoringZones.map((z) => (
                <div
                  key={z.id}
                  onClick={() => selectScoringZone(z.id)}
                  className={`flex items-center justify-between px-2.5 py-2 rounded cursor-pointer border ${
                    z.id === selectedZoneId
                      ? 'bg-emerald-950/40 border-emerald-500/60 text-emerald-200'
                      : 'bg-ide-surface border-ide-border text-slate-300 hover:bg-ide-hover'
                  }`}
                >
                  <div className="flex items-center gap-2 truncate">
                    <span
                      className="w-3 h-3 rounded-full shrink-0"
                      style={{ backgroundColor: z.color }}
                    />
                    <span className="truncate font-medium">{z.name}</span>
                    <span className="text-[10px] text-slate-400 font-mono">
                      ({z.rules.length} rules)
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={(ev) => {
                      ev.stopPropagation();
                      deleteScoringZone(z.id);
                    }}
                    className="text-slate-500 hover:text-red-400"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>

            {selectedZone ? (
              <div className="p-3 rounded-lg bg-ide-surface border border-emerald-500/40 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <input
                    type="text"
                    value={selectedZone.name}
                    onChange={(e) =>
                      updateScoringZone(selectedZone.id, { name: e.target.value })
                    }
                    className="flex-1 px-2 py-1 rounded bg-ide-bg border border-ide-border text-slate-100 font-semibold"
                  />
                  <select
                    value={selectedZone.shape}
                    onChange={(e) =>
                      updateScoringZone(selectedZone.id, {
                        shape: e.target.value as 'rect' | 'circle',
                      })
                    }
                    className="px-2 py-1 rounded bg-ide-bg border border-ide-border text-slate-200"
                  >
                    <option value="rect">Rectangle</option>
                    <option value="circle">Circle</option>
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <label className="space-y-0.5">
                    <span className="text-slate-400">Center X (mm)</span>
                    <input
                      type="number"
                      value={selectedZone.centerMm[0]}
                      onChange={(e) =>
                        updateScoringZone(selectedZone.id, {
                          centerMm: [Number(e.target.value) || 0, selectedZone.centerMm[1]],
                        })
                      }
                      className="w-full px-2 py-1 rounded bg-ide-bg border border-ide-border font-mono text-slate-100"
                    />
                  </label>
                  <label className="space-y-0.5">
                    <span className="text-slate-400">Center Z (mm)</span>
                    <input
                      type="number"
                      value={selectedZone.centerMm[1]}
                      onChange={(e) =>
                        updateScoringZone(selectedZone.id, {
                          centerMm: [selectedZone.centerMm[0], Number(e.target.value) || 0],
                        })
                      }
                      className="w-full px-2 py-1 rounded bg-ide-bg border border-ide-border font-mono text-slate-100"
                    />
                  </label>
                  <label className="space-y-0.5">
                    <span className="text-slate-400">
                      {selectedZone.shape === 'circle' ? 'Diameter (mm)' : 'Width X (mm)'}
                    </span>
                    <input
                      type="number"
                      min={40}
                      value={selectedZone.sizeMm[0]}
                      onChange={(e) =>
                        updateScoringZone(selectedZone.id, {
                          sizeMm: [Math.max(40, Number(e.target.value) || 100), selectedZone.sizeMm[1]],
                        })
                      }
                      className="w-full px-2 py-1 rounded bg-ide-bg border border-ide-border font-mono text-slate-100"
                    />
                  </label>
                  <label className="space-y-0.5">
                    <span className="text-slate-400">Depth Z (mm)</span>
                    <input
                      type="number"
                      min={40}
                      value={selectedZone.sizeMm[1]}
                      onChange={(e) =>
                        updateScoringZone(selectedZone.id, {
                          sizeMm: [selectedZone.sizeMm[0], Math.max(40, Number(e.target.value) || 100)],
                        })
                      }
                      className="w-full px-2 py-1 rounded bg-ide-bg border border-ide-border font-mono text-slate-100"
                    />
                  </label>
                </div>

                {/*Zone Scoring Rules */}
                <div className="space-y-2 pt-1 border-t border-ide-border">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-slate-300">Live Scoring Rules</span>
                    <button
                      type="button"
                      onClick={() => {
                        const nr: ScoringRule = {
                          id: `rule-${Date.now()}`,
                          description: 'Cargo delivered (+20 pts)',
                          triggerType: 'any_cargo_in_zone',
                          points: 20,
                        };
                        updateScoringZone(selectedZone.id, {
                          rules: [...selectedZone.rules, nr],
                        });
                      }}
                      className="text-emerald-400 hover:text-emerald-300 font-semibold flex items-center gap-0.5"
                    >
                      <Plus className="w-3.5 h-3.5" /> Add Rule
                    </button>
                  </div>

                  {selectedZone.rules.map((rule, rIdx) => (
                    <div
                      key={rule.id}
                      className="p-2 rounded bg-ide-bg border border-ide-border space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-1.5">
                        <input
                          type="text"
                          value={rule.description}
                          onChange={(e) => {
                            const next = [...selectedZone.rules];
                            next[rIdx] = { ...rule, description: e.target.value };
                            updateScoringZone(selectedZone.id, { rules: next });
                          }}
                          className="flex-1 px-1.5 py-0.5 rounded bg-ide-surface border border-ide-border text-slate-200"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            updateScoringZone(selectedZone.id, {
                              rules: selectedZone.rules.filter((r) => r.id !== rule.id),
                            });
                          }}
                          className="text-slate-500 hover:text-red-400"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      <div className="grid grid-cols-2 gap-1.5">
                        <select
                          value={rule.triggerType}
                          onChange={(e) => {
                            const next = [...selectedZone.rules];
                            next[rIdx] = {
                              ...rule,
                              triggerType: e.target.value as ScoringRule['triggerType'],
                            };
                            updateScoringZone(selectedZone.id, { rules: next });
                          }}
                          className="px-1.5 py-1 rounded bg-ide-surface border border-ide-border text-slate-200"
                        >
                          <option value="any_cargo_in_zone">Any Cargo in Zone</option>
                          <option value="object_in_zone">Specific Object in Zone</option>
                          <option value="robot_in_zone">Robot Touches Zone</option>
                        </select>

                        <input
                          type="number"
                          value={rule.points}
                          onChange={(e) => {
                            const next = [...selectedZone.rules];
                            next[rIdx] = { ...rule, points: Number(e.target.value) || 0 };
                            updateScoringZone(selectedZone.id, { rules: next });
                          }}
                          className="px-1.5 py-1 rounded bg-ide-surface border border-ide-border font-mono text-amber-300"
                          placeholder="Points (+20 / -10)"
                        />
                      </div>

                      {rule.triggerType === 'object_in_zone' ? (
                        <select
                          value={rule.targetModelId ?? ''}
                          onChange={(e) => {
                            const next = [...selectedZone.rules];
                            next[rIdx] = { ...rule, targetModelId: e.target.value };
                            updateScoringZone(selectedZone.id, { rules: next });
                          }}
                          className="w-full px-1.5 py-1 rounded bg-ide-surface border border-ide-border text-slate-200"
                        >
                          <option value="">Select Mission Object...</option>
                          {project.missionModels.map((m) => (
                            <option key={m.id} value={m.id}>
                              {m.name}
                            </option>
                          ))}
                        </select>
                      ) : null}
                    </div>
                  ))}
                </div>
              </div>
            ) : null}
          </>
        ) : null}
      </div>
    </div>
  );
};
