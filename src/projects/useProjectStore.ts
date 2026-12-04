import { create } from 'zustand';
import { defaultAttachments } from '../attachments/attachmentDefs';
import type { ElectronicsConfig, HardwareMode } from '../electronics/hardwareTypes';
import { createDefaultElectronics } from '../electronics/defaults';
import { ELECTRONICS_TEMPLATES } from '../electronics/templates';
import { computeRobotSpecs } from '../builder/partCatalog';
import {
  buildOfficialRoboticsBgMissions,
  buildRfbScoringZones,
  createBlankCustomProject,
  createFllBioGlowProject,
  createRoboticsForBulgariaProject,
  defaultRunPresets,
} from './presets';
import { RFB_LAYOUT_VERSION } from './rfbMissions';
import { FLL_BIOGLOW_LAYOUT_VERSION, mergeFllBioglowLayout } from './fllBioglowModels';
import {
  deleteProjectFromDb,
  loadAllProjectsFromDb,
  saveActiveProjectIdToDb,
  saveProjectToDb,
} from './storage';
import {
  AppWorkspaceMode,
  AttachmentConfig,
  CameraViewMode,
  CompetitionProject,
  MissionModel,
  ProjectAsset,
  RobotBuild,
  RobotPartInstance,
  RunPreset,
  RunTelemetrySample,
  ScoringZone,
  TableConfig,
  TelemetrySnapshot,
  WaypointNode,
} from './types';

/** Where a base cargo item currently sits. */
export type CargoSlot = 'base' | 'mat' | 'gripper' | 'hopper' | 'fork';

export type SimulationRunState = 'stopped' | 'running' | 'paused';

interface ConsoleLogEntry {
  id: string;
  timestamp: string;
  level: 'info' | 'stdout' | 'stderr' | 'system';
  text: string;
}

interface SimulatorStoreState {
  hydrated: boolean;
  projects: CompetitionProject[];
  activeProjectId: string;
  workspaceMode: AppWorkspaceMode;
  /** LEGO SPIKE competition mode (strict) or DIY Arduino/ESP electronics sandbox. */
  hardwareMode: HardwareMode;
  cameraMode: CameraViewMode;
  showProjectModal: boolean;
  showAiCopilot: boolean;
  waypointClickMode: boolean;

  // Simulation playback & live telemetry
  simState: SimulationRunState;
  simSpeed: 0.5 | 1 | 2;
  resetRobotNonce: number;
  resetFieldNonce: number;
  telemetry: TelemetrySnapshot;
  pathTrailMm: [number, number][];
  lastRunHistory: RunTelemetrySample[];
  consoleLogs: ConsoleLogEntry[];

  // Editor / Scene selection state
  selectedMissionModelId: string | null;
  selectedScoringZoneId: string | null;
  transformGizmoMode: 'translate' | 'rotate';

  // Attachments & pre-run base staging
  baseSetupMode: boolean;
  cargoPlacement: Record<string, CargoSlot>;
  outsideStartBase: boolean;

  // AI settings (the API key itself lives only on the server: /api/ai-copilot)
  geminiModel: 'gemini-4-hydrogen' | 'gemini-4-argon' | 'gemini-4-carbon' | 'gemini-3.5-flash-lite';

  // Initialization & Project CRUD
  hydrateStore: () => Promise<void>;
  getActiveProject: () => CompetitionProject;
  switchProject: (projectId: string) => void;
  createFromTemplate: (
    template: 'rfb-2026' | 'fll-bioglow' | 'custom',
    name?: string,
    customDims?: { widthMm: number; depthMm: number; wallHeightMm: number; matchDurationSec: number }
  ) => void;
  duplicateProject: (projectId: string) => void;
  renameProject: (projectId: string, newName: string) => void;
  deleteProject: (projectId: string) => void;
  addImportedProject: (project: CompetitionProject) => void;
  /** Merge a whole backup (all projects) into IndexedDB without losing anything local. */
  restoreWorkspaceBackup: (
    projects: CompetitionProject[],
    activeProjectId: string | null
  ) => void;

  // UI & Camera Modes
  setWorkspaceMode: (mode: AppWorkspaceMode) => void;
  setHardwareMode: (mode: HardwareMode) => void;
  getElectronics: () => ElectronicsConfig;
  updateElectronics: (patch: Partial<ElectronicsConfig>) => void;
  addDiyComponent: (component: ElectronicsConfig['components'][number]) => void;
  updateDiyComponent: (id: string, patch: Partial<ElectronicsConfig['components'][number]>) => void;
  removeDiyComponent: (id: string) => void;
  applyElectronicsTemplate: (templateId: string) => void;
  /** Arrow-key nudge of the selected prop (Y stays locked to the mat plane). */
  nudgeSelectedMissionModel: (deltaXMm: number, deltaZMm: number, deltaRotDeg: number) => void;
  setCameraMode: (mode: CameraViewMode) => void;
  setShowProjectModal: (show: boolean) => void;
  setShowAiCopilot: (show: boolean) => void;
  setWaypointClickMode: (enabled: boolean) => void;

  // Table & Mat actions
  updateTableConfig: (patch: Partial<TableConfig>) => void;

  // Mission Models & Assets
  selectMissionModel: (id: string | null) => void;
  setTransformGizmoMode: (mode: 'translate' | 'rotate') => void;
  addMissionModel: (model: MissionModel, asset?: ProjectAsset) => void;
  addAsset: (asset: ProjectAsset) => void;
  updateMissionModel: (id: string, patch: Partial<MissionModel>) => void;
  lockCurrentMissionLayout: () => void;
  deleteMissionModel: (id: string) => void;

  // Attachments
  upsertAttachment: (cfg: AttachmentConfig) => void;
  deleteAttachment: (id: string) => void;
  toggleAttachment: (id: string) => void;

  // Base staging & cargo
  setBaseSetupMode: (enabled: boolean) => void;
  setRobotSpawn: (positionMm: [number, number], headingDeg: number) => void;
  loadCargo: (modelId: string, slot: CargoSlot) => void;
  setOutsideStartBase: (outside: boolean) => void;

  // Run presets
  saveRunPreset: (name: string) => void;
  applyRunPreset: (id: string) => void;
  deleteRunPreset: (id: string) => void;

  // Scoring Zones
  selectScoringZone: (id: string | null) => void;
  addScoringZone: (zone: ScoringZone) => void;
  updateScoringZone: (id: string, patch: Partial<ScoringZone>) => void;
  deleteScoringZone: (id: string) => void;

  // Robot Builder actions
  updateActiveRobot: (patch: Partial<RobotBuild>) => void;
  setActiveRobotParts: (parts: RobotPartInstance[], asset?: ProjectAsset) => void;

  // Python Script actions
  setActiveScript: (scriptId: string) => void;
  updateScriptCode: (scriptId: string, code: string) => void;
  createScript: (name: string, initialCode?: string) => string;
  renameScript: (scriptId: string, newName: string) => void;
  deleteScript: (scriptId: string) => void;

  // Waypoints
  addWaypoint: (xMm: number, zMm: number) => void;
  removeWaypoint: (id: string) => void;
  clearWaypoints: () => void;

  // Simulation runtime controls
  setSimState: (state: SimulationRunState) => void;
  setSimSpeed: (speed: 0.5 | 1 | 2) => void;
  triggerResetRobot: () => void;
  triggerResetField: () => void;
  pushTelemetry: (snap: TelemetrySnapshot) => void;
  recordRunSample: (sample: RunTelemetrySample) => void;
  clearRunHistory: () => void;
  appendConsoleLog: (level: ConsoleLogEntry['level'], text: string) => void;
  clearConsoleLogs: () => void;

  /** Replace field-by-field content of the active project (used by team live sync). */
  replaceActiveProjectContent: (patch: Partial<CompetitionProject>) => void;

  // Gemini Settings
  setGeminiModel: (model: SimulatorStoreState['geminiModel']) => void;
}

const DEFAULT_TELEMETRY: TelemetrySnapshot = {
  timestampSec: 0,
  robotXMm: 150,
  robotZMm: 150,
  headingDeg: 0,
  angularVelocityDegPerSec: 0,
  linearSpeedMmPerSec: 0,
  hubLightColor: '#facc15',
  motors: {},
  colorSensors: {},
  score: 0,
  activeRuleDescriptions: [],
  matchTimeRemainingSec: 120,
};

const initialRfb = createRoboticsForBulgariaProject();
const initialFll = createFllBioGlowProject();

/** Rapid arrow-key nudges accumulate here and flush to IndexedDB once idle. */
let nudgeSaveTimer: ReturnType<typeof setTimeout> | null = null;

const roundMm = (value: number): number => Math.round(value * 10) / 10;

/**
 * One-time upgrade for projects saved before the 1:1 scale + attachment release:
 * rebuild the calibrated RFB props, mount the default attachments and drop the
 * legacy fixed fork part (the fork is an attachment now).
 */
function migrateProject(project: CompetitionProject): CompetitionProject {
  let upgraded: CompetitionProject = project;

  if (upgraded.attachments === undefined) {
    upgraded = {
      ...upgraded,
      attachments: defaultAttachments(),
      runPresets: upgraded.runPresets ?? defaultRunPresets(),
    };
  }

  // Layout v2: props & zones rebuilt from the printed mat outlines
  // (`matUVToFieldMm`). One-time upgrade so existing IndexedDB projects land
  // on the exact printed positions too.
  if (upgraded.templateId === 'rfb-2026' && (upgraded.layoutVersion ?? 1) < RFB_LAYOUT_VERSION) {
    upgraded = {
      ...upgraded,
      missionModels: buildOfficialRoboticsBgMissions(),
      scoringZones: buildRfbScoringZones(),
      layoutVersion: RFB_LAYOUT_VERSION,
    };
  }

  // FLL BIOGLOW: add the permanently bundled `.io` mission models to projects
  // saved before the bundle existed. Props the team already moved are kept.
  if (
    upgraded.templateId === 'fll-bioglow' &&
    (upgraded.layoutVersion ?? 0) < FLL_BIOGLOW_LAYOUT_VERSION
  ) {
    upgraded = mergeFllBioglowLayout(upgraded);
  }

  return upgraded;
}

export const useProjectStore = create<SimulatorStoreState>((set, get) => {
  const mutateActiveProject = (updater: (proj: CompetitionProject) => CompetitionProject) => {
    const { projects, activeProjectId } = get();
    const updatedProjects = projects.map((p) => {
      if (p.id !== activeProjectId) return p;
      const next = updater(p);
      const stamped = { ...next, updatedAt: Date.now() };
      void saveProjectToDb(stamped);
      return stamped;
    });
    set({ projects: updatedProjects });
  };

  return {
    hydrated: false,
    projects: [initialRfb, initialFll],
    activeProjectId: initialRfb.id,
    workspaceMode: 'simulator',
    hardwareMode: initialRfb.hardwareMode ?? 'lego',
    cameraMode: 'orbit',
    showProjectModal: false,
    showAiCopilot: false,
    waypointClickMode: false,

    simState: 'stopped',
    simSpeed: 1,
    resetRobotNonce: 0,
    resetFieldNonce: 0,
    telemetry: DEFAULT_TELEMETRY,
    pathTrailMm: [],
    lastRunHistory: [],
    consoleLogs: [
      {
        id: 'boot-1',
        timestamp: new Date().toLocaleTimeString(),
        level: 'system',
        text: 'BrickSim Studio ready — Rapier3D 120Hz Physics + Pyodide Python 3 Bridge initialized.',
      },
    ],

    selectedMissionModelId: null,
    selectedScoringZoneId: null,
    transformGizmoMode: 'translate',

    baseSetupMode: false,
    cargoPlacement: {},
    outsideStartBase: false,

    geminiModel: 'gemini-4-hydrogen',

    hydrateStore: async () => {
      const { projects: dbProjects, activeProjectId: dbActiveId } = await loadAllProjectsFromDb();
      if (dbProjects.length > 0) {
        const migrated = dbProjects.map(migrateProject);
        const changed = migrated.some((p, i) => p !== dbProjects[i]);
        if (changed) {
          await Promise.all(migrated.map((p) => saveProjectToDb(p)));
        }
        const validActive =
          dbActiveId && migrated.some((p) => p.id === dbActiveId)
            ? dbActiveId
            : migrated[0].id;
        set({
          projects: migrated,
          activeProjectId: validActive,
          hardwareMode:
            migrated.find((p) => p.id === validActive)?.hardwareMode ?? 'lego',
          hydrated: true,
        });
      } else {
        const p1 = createRoboticsForBulgariaProject();
        const p2 = createFllBioGlowProject();
        await Promise.all([saveProjectToDb(p1), saveProjectToDb(p2)]);
        await saveActiveProjectIdToDb(p1.id);
        set({
          projects: [p1, p2],
          activeProjectId: p1.id,
          hardwareMode: p1.hardwareMode ?? 'lego',
          hydrated: true,
        });
      }
    },

    getActiveProject: () => {
      const { projects, activeProjectId } = get();
      return projects.find((p) => p.id === activeProjectId) || projects[0];
    },

    switchProject: (projectId) => {
      const { projects } = get();
      const target = projects.find((p) => p.id === projectId);
      if (!target) return;
      void saveActiveProjectIdToDb(projectId);
      set((s) => ({
        activeProjectId: projectId,
        hardwareMode: target.hardwareMode ?? 'lego',
        simState: 'stopped',
        selectedMissionModelId: null,
        selectedScoringZoneId: null,
        pathTrailMm: [],
        resetFieldNonce: s.resetFieldNonce + 1,
      }));
    },

    createFromTemplate: (template, name, customDims) => {
      let proj: CompetitionProject;
      if (template === 'rfb-2026') {
        proj = createRoboticsForBulgariaProject(name);
      } else if (template === 'fll-bioglow') {
        proj = createFllBioGlowProject(name);
      } else {
        proj = createBlankCustomProject(
          name || 'Custom Competition Field',
          customDims?.widthMm ?? 1600,
          customDims?.depthMm ?? 900,
          customDims?.wallHeightMm ?? 50,
          customDims?.matchDurationSec ?? 120
        );
      }
      void saveProjectToDb(proj);
      void saveActiveProjectIdToDb(proj.id);
      set((s) => ({
        projects: [proj, ...s.projects],
        activeProjectId: proj.id,
        simState: 'stopped',
        pathTrailMm: [],
        resetFieldNonce: s.resetFieldNonce + 1,
      }));
    },

    duplicateProject: (projectId) => {
      const target = get().projects.find((p) => p.id === projectId);
      if (!target) return;
      const now = Date.now();
      const copy: CompetitionProject = structuredClone(target);
      copy.id = `proj-dup-${now}-${Math.random().toString(36).slice(2, 6)}`;
      copy.name = `${target.name} (Copy)`;
      copy.createdAt = now;
      copy.updatedAt = now;
      void saveProjectToDb(copy);
      void saveActiveProjectIdToDb(copy.id);
      set((s) => ({
        projects: [copy, ...s.projects],
        activeProjectId: copy.id,
      }));
    },

    renameProject: (projectId, newName) => {
      const trimmed = newName.trim();
      if (!trimmed) return;
      set((s) => ({
        projects: s.projects.map((p) => {
          if (p.id !== projectId) return p;
          const updated = { ...p, name: trimmed, updatedAt: Date.now() };
          void saveProjectToDb(updated);
          return updated;
        }),
      }));
    },

    deleteProject: (projectId) => {
      const { projects, activeProjectId } = get();
      if (projects.length <= 1) return; // Always keep at least 1 workspace project
      const remaining = projects.filter((p) => p.id !== projectId);
      void deleteProjectFromDb(projectId);
      const nextActive = activeProjectId === projectId ? remaining[0].id : activeProjectId;
      void saveActiveProjectIdToDb(nextActive);
      set({
        projects: remaining,
        activeProjectId: nextActive,
        simState: 'stopped',
      });
    },

    addImportedProject: (project) => {
      void saveProjectToDb(project);
      void saveActiveProjectIdToDb(project.id);
      set((s) => ({
        projects: [project, ...s.projects],
        activeProjectId: project.id,
        simState: 'stopped',
        pathTrailMm: [],
        resetFieldNonce: s.resetFieldNonce + 1,
      }));
    },

    restoreWorkspaceBackup: (incoming, preferredActiveId) => {
      const merged = new Map(get().projects.map((p) => [p.id, p] as const));
      for (const project of incoming) merged.set(project.id, project);
      const projects = Array.from(merged.values()).sort((a, b) => b.updatedAt - a.updatedAt);
      for (const project of projects) void saveProjectToDb(project);

      const activeProjectId =
        preferredActiveId && merged.has(preferredActiveId)
          ? preferredActiveId
          : projects[0]?.id ?? get().activeProjectId;
      if (activeProjectId) void saveActiveProjectIdToDb(activeProjectId);

      set((s) => ({
        projects,
        activeProjectId,
        simState: 'stopped',
        pathTrailMm: [],
        resetFieldNonce: s.resetFieldNonce + 1,
      }));
    },

    setWorkspaceMode: (workspaceMode) => set({ workspaceMode }),

    setHardwareMode: (mode) => {
      set({ hardwareMode: mode });
      // Both builds are stored side by side in the project record, so a mode
      // switch only flips a flag. The LEGO robot (p.robots) and the DIY
      // Arduino/ESP build (p.electronics) are both written back untouched —
      // the first visit to DIY persists its default build so it survives a
      // round trip through LEGO mode and an IndexedDB reload.
      mutateActiveProject((p) => {
        if (mode === 'diy' && !p.electronics) {
          return { ...p, hardwareMode: mode, electronics: createDefaultElectronics() };
        }
        return { ...p, hardwareMode: mode };
      });
    },

    getElectronics: () => get().getActiveProject().electronics ?? createDefaultElectronics(),

    updateElectronics: (patch) => {
      const current = get().getActiveProject().electronics ?? createDefaultElectronics();
      mutateActiveProject((p) => ({ ...p, electronics: { ...current, ...patch } }));
    },

    addDiyComponent: (component) => {
      const current = get().getActiveProject().electronics ?? createDefaultElectronics();
      mutateActiveProject((p) => ({
        ...p,
        electronics: { ...current, components: [...current.components, component] },
      }));
    },

    updateDiyComponent: (id, patch) => {
      const current = get().getActiveProject().electronics ?? createDefaultElectronics();
      mutateActiveProject((p) => ({
        ...p,
        electronics: {
          ...current,
          components: current.components.map((c) => (c.id === id ? { ...c, ...patch } : c)),
        },
      }));
    },

    removeDiyComponent: (id) => {
      const current = get().getActiveProject().electronics ?? createDefaultElectronics();
      mutateActiveProject((p) => ({
        ...p,
        electronics: {
          ...current,
          components: current.components.filter((c) => c.id !== id),
        },
      }));
    },

    applyElectronicsTemplate: (templateId) => {
      const template = ELECTRONICS_TEMPLATES.find((t) => t.id === templateId);
      if (!template) return;
      const built = template.build();
      const current = get().getActiveProject().electronics ?? createDefaultElectronics();
      mutateActiveProject((p) => ({
        ...p,
        electronics: {
          ...current,
          boardId: built.boardId,
          components: built.components,
          language: built.language,
          arduinoSketch: built.arduinoSketch,
          micropythonSketch: built.micropythonSketch,
        },
      }));
    },

    nudgeSelectedMissionModel: (deltaXMm, deltaZMm, deltaRotDeg) => {
      const { selectedMissionModelId, projects, activeProjectId } = get();
      if (!selectedMissionModelId) return;
      const project = projects.find((p) => p.id === activeProjectId);
      if (!project) return;
      const target = project.missionModels.find((m) => m.id === selectedMissionModelId);
      if (!target || target.locked) return;

      const x = Math.max(0, Math.min(project.table.widthMm, target.positionMm[0] + deltaXMm));
      const z = Math.max(0, Math.min(project.table.depthMm, target.positionMm[2] + deltaZMm));
      let rotY = (target.rotationDeg[1] + deltaRotDeg) % 360;
      if (rotY > 180) rotY -= 360;
      if (rotY <= -180) rotY += 360;

      const nextProject = {
        ...project,
        updatedAt: Date.now(),
        missionModels: project.missionModels.map((m) =>
          m.id !== target.id
            ? m
            : {
                ...m,
                // Y is never touched: props stay exactly on the mat plane.
                positionMm: [roundMm(x), m.positionMm[1], roundMm(z)] as [number, number, number],
                rotationDeg: [m.rotationDeg[0], roundMm(rotY), m.rotationDeg[2]] as [
                  number,
                  number,
                  number
                ],
              }
        ),
      };

      set({ projects: projects.map((p) => (p.id === nextProject.id ? nextProject : p)) });

      if (nudgeSaveTimer) clearTimeout(nudgeSaveTimer);
      nudgeSaveTimer = setTimeout(() => {
        nudgeSaveTimer = null;
        void saveProjectToDb(get().getActiveProject());
      }, 220);
    },
    setCameraMode: (cameraMode) => set({ cameraMode }),
    setShowProjectModal: (showProjectModal) => set({ showProjectModal }),
    setShowAiCopilot: (showAiCopilot) => set({ showAiCopilot }),
    setWaypointClickMode: (waypointClickMode) => set({ waypointClickMode }),

    updateTableConfig: (patch) => {
      mutateActiveProject((p) => ({
        ...p,
        table: { ...p.table, ...patch },
      }));
    },

    selectMissionModel: (id) =>
      set({ selectedMissionModelId: id, selectedScoringZoneId: id ? null : get().selectedScoringZoneId }),

    setTransformGizmoMode: (transformGizmoMode) => set({ transformGizmoMode }),

    addMissionModel: (model, asset) => {
      mutateActiveProject((p) => ({
        ...p,
        missionModels: [...p.missionModels, model],
        assets: asset ? { ...p.assets, [asset.id]: asset } : p.assets,
      }));
      set({ selectedMissionModelId: model.id });
    },

    addAsset: (asset) => {
      mutateActiveProject((p) => ({ ...p, assets: { ...p.assets, [asset.id]: asset } }));
    },

    updateMissionModel: (id, patch) => {
      mutateActiveProject((p) => ({
        ...p,
        missionModels: p.missionModels.map((m) => (m.id === id ? { ...m, ...patch } : m)),
      }));
    },

    lockCurrentMissionLayout: () => {
      mutateActiveProject((p) => ({
        ...p,
        missionModels: p.missionModels.map((m) => ({
          ...m,
          initialPositionMm: [...m.positionMm] as [number, number, number],
          initialRotationDeg: [...m.rotationDeg] as [number, number, number],
        })),
      }));
    },

    deleteMissionModel: (id) => {
      mutateActiveProject((p) => ({
        ...p,
        missionModels: p.missionModels.filter((m) => m.id !== id),
      }));
      if (get().selectedMissionModelId === id) {
        set({ selectedMissionModelId: null });
      }
    },

    upsertAttachment: (cfg) => {
      mutateActiveProject((p) => {
        const list = p.attachments ?? [];
        const exists = list.some((a) => a.id === cfg.id);
        return {
          ...p,
          attachments: exists
            ? list.map((a) => (a.id === cfg.id ? cfg : a))
            : [...list, cfg],
        };
      });
      set((s) => ({ resetRobotNonce: s.resetRobotNonce + 1 }));
    },

    deleteAttachment: (id) => {
      mutateActiveProject((p) => ({
        ...p,
        attachments: (p.attachments ?? []).filter((a) => a.id !== id),
      }));
      set((s) => ({ resetRobotNonce: s.resetRobotNonce + 1 }));
    },

    toggleAttachment: (id) => {
      mutateActiveProject((p) => ({
        ...p,
        attachments: (p.attachments ?? []).map((a) =>
          a.id === id ? { ...a, enabled: !a.enabled } : a
        ),
      }));
      set((s) => ({ resetRobotNonce: s.resetRobotNonce + 1 }));
    },

    setBaseSetupMode: (baseSetupMode) => set({ baseSetupMode }),

    setRobotSpawn: (positionMm, headingDeg) => {
      const proj = get().getActiveProject();
      const robotId = proj.activeRobotId;
      mutateActiveProject((p) => ({
        ...p,
        robots: p.robots.map((r) =>
          r.id === robotId
            ? { ...r, spawnPositionMm: positionMm, spawnHeadingDeg: headingDeg }
            : r
        ),
      }));
      set((s) => ({ resetRobotNonce: s.resetRobotNonce + 1 }));
    },

    setOutsideStartBase: (outsideStartBase) => set({ outsideStartBase }),

    loadCargo: (modelId, slot) => {
      const proj = get().getActiveProject();
      const robot = proj.robots.find((r) => r.id === proj.activeRobotId) || proj.robots[0];
      const model = proj.missionModels.find((m) => m.id === modelId);
      if (!model || !robot) return;

      const headingRad = (robot.spawnHeadingDeg * Math.PI) / 180;
      // Field +X is East; heading grows clockwise toward -Z (South).
      const fwdX = Math.cos(headingRad);
      const fwdZ = -Math.sin(headingRad);
      const rightX = -fwdZ;
      const rightZ = fwdX;

      const stackIndex = Object.values(get().cargoPlacement).filter((s) => s === slot).length;
      const lateral = slot === 'base' || slot === 'mat' ? 0 : (stackIndex % 3) * 22 - 22;

      let forwardMm = 300;
      let yMm = model.dimensionsMm[1] * 0.5 + 0.5;
      if (slot === 'gripper') {
        forwardMm = 96;
        yMm = 28;
      } else if (slot === 'hopper') {
        forwardMm = 62;
        yMm = 64 + stackIndex * 20;
      } else if (slot === 'fork') {
        forwardMm = 108;
        yMm = 14;
      }

      const x = Math.max(
        14,
        Math.min(proj.table.widthMm - 14, robot.spawnPositionMm[0] + fwdX * forwardMm + rightX * lateral)
      );
      const z = Math.max(
        14,
        Math.min(proj.table.depthMm - 14, robot.spawnPositionMm[1] + fwdZ * forwardMm + rightZ * lateral)
      );
      const pos: [number, number, number] = [Math.round(x), Math.round(yMm), Math.round(z)];

      mutateActiveProject((p) => ({
        ...p,
        missionModels: p.missionModels.map((m) =>
          m.id === modelId
            ? {
                ...m,
                positionMm: pos,
                initialPositionMm: pos,
                rotationDeg: [0, 0, 0],
                initialRotationDeg: [0, 0, 0],
              }
            : m
        ),
      }));
      set((s) => ({
        cargoPlacement: { ...s.cargoPlacement, [modelId]: slot },
        resetFieldNonce: s.resetFieldNonce + 1,
      }));
    },

    saveRunPreset: (name) => {
      const proj = get().getActiveProject();
      const robot = proj.robots.find((r) => r.id === proj.activeRobotId) || proj.robots[0];
      const preset: RunPreset = {
        id: `run-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name: name.trim() || `Run ${(proj.runPresets ?? []).length + 1}`,
        spawnPositionMm: [...robot.spawnPositionMm] as [number, number],
        spawnHeadingDeg: robot.spawnHeadingDeg,
        attachmentIds: (proj.attachments ?? []).filter((a) => a.enabled).map((a) => a.id),
        cargo: { ...get().cargoPlacement },
        scriptId: proj.activeScriptId,
        createdAt: Date.now(),
      };
      mutateActiveProject((p) => ({ ...p, runPresets: [...(p.runPresets ?? []), preset] }));
    },

    applyRunPreset: (id) => {
      const proj = get().getActiveProject();
      const preset = (proj.runPresets ?? []).find((r) => r.id === id);
      if (!preset) return;

      const round = (n: number) => Math.round(n);
      mutateActiveProject((p) => {
        const robot = p.robots.find((r) => r.id === p.activeRobotId) || p.robots[0];
        const headingRad = (preset.spawnHeadingDeg * Math.PI) / 180;
        const fwdX = Math.cos(headingRad);
        const fwdZ = -Math.sin(headingRad);

        const nextModels = p.missionModels.map((m) => {
          const slot = preset.cargo[m.id];
          if (!slot || slot === 'base') return m;
          const forwardMm = slot === 'gripper' ? 96 : slot === 'hopper' ? 62 : slot === 'fork' ? 108 : 300;
          const yMm = slot === 'gripper' ? 28 : slot === 'hopper' ? 64 : slot === 'fork' ? 14 : m.dimensionsMm[1] * 0.5 + 0.5;
          const pos: [number, number, number] = [
            round(preset.spawnPositionMm[0] + fwdX * forwardMm),
            round(yMm),
            round(preset.spawnPositionMm[1] + fwdZ * forwardMm),
          ];
          return {
            ...m,
            positionMm: pos,
            initialPositionMm: pos,
            rotationDeg: [0, 0, 0] as [number, number, number],
            initialRotationDeg: [0, 0, 0] as [number, number, number],
          };
        });

        return {
          ...p,
          robots: p.robots.map((r) =>
            r.id === robot.id
              ? {
                  ...r,
                  spawnPositionMm: preset.spawnPositionMm,
                  spawnHeadingDeg: preset.spawnHeadingDeg,
                }
              : r
          ),
          attachments: (p.attachments ?? []).map((a) => ({
            ...a,
            enabled: preset.attachmentIds.includes(a.id),
          })),
          missionModels: nextModels,
          activeScriptId: preset.scriptId || p.activeScriptId,
        };
      });
      set((s) => ({
        cargoPlacement: { ...preset.cargo },
        resetFieldNonce: s.resetFieldNonce + 1,
        simState: 'stopped',
      }));
    },

    deleteRunPreset: (id) => {
      mutateActiveProject((p) => ({
        ...p,
        runPresets: (p.runPresets ?? []).filter((r) => r.id !== id),
      }));
    },

    selectScoringZone: (id) =>
      set({ selectedScoringZoneId: id, selectedMissionModelId: id ? null : get().selectedMissionModelId }),

    addScoringZone: (zone) => {
      mutateActiveProject((p) => ({
        ...p,
        scoringZones: [...p.scoringZones, zone],
      }));
      set({ selectedScoringZoneId: zone.id });
    },

    updateScoringZone: (id, patch) => {
      mutateActiveProject((p) => ({
        ...p,
        scoringZones: p.scoringZones.map((z) => (z.id === id ? { ...z, ...patch } : z)),
      }));
    },

    deleteScoringZone: (id) => {
      mutateActiveProject((p) => ({
        ...p,
        scoringZones: p.scoringZones.filter((z) => z.id !== id),
      }));
      if (get().selectedScoringZoneId === id) {
        set({ selectedScoringZoneId: null });
      }
    },

    updateActiveRobot: (patch) => {
      mutateActiveProject((p) => ({
        ...p,
        robots: p.robots.map((r) => (r.id === p.activeRobotId ? { ...r, ...patch } : r)),
      }));
    },

    setActiveRobotParts: (parts, asset) => {
      const specs = computeRobotSpecs(parts);
      mutateActiveProject((p) => ({
        ...p,
        robots: p.robots.map((r) =>
          r.id === p.activeRobotId ? { ...r, parts, specs } : r
        ),
        assets: asset ? { ...p.assets, [asset.id]: asset } : p.assets,
      }));
    },

    setActiveScript: (scriptId) => {
      mutateActiveProject((p) => ({ ...p, activeScriptId: scriptId }));
    },

    updateScriptCode: (scriptId, code) => {
      mutateActiveProject((p) => ({
        ...p,
        scripts: p.scripts.map((s) =>
          s.id === scriptId ? { ...s, code, updatedAt: Date.now() } : s
        ),
      }));
    },

    createScript: (name, initialCode) => {
      const cleanName = name.endsWith('.py') ? name : `${name}.py`;
      const id = `script-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
      const defaultCode =
        initialCode ??
        `from pybricks.hubs import PrimeHub
from pybricks.pupdevices import Motor
from pybricks.parameters import Port, Direction, Color
from pybricks.robotics import DriveBase

hub = PrimeHub()
left = Motor(Port.A, Direction.COUNTERCLOCKWISE)
right = Motor(Port.B, Direction.CLOCKWISE)
robot = DriveBase(left, right, wheel_diameter=56, axle_track=120)
robot.use_gyro(True)

hub.light.on(Color.CYAN)
robot.straight(300)
`;
      mutateActiveProject((p) => ({
        ...p,
        scripts: [...p.scripts, { id, name: cleanName, code: defaultCode, updatedAt: Date.now() }],
        activeScriptId: id,
      }));
      return id;
    },

    renameScript: (scriptId, newName) => {
      const trimmed = newName.trim();
      if (!trimmed) return;
      const finalName = trimmed.endsWith('.py') ? trimmed : `${trimmed}.py`;
      mutateActiveProject((p) => ({
        ...p,
        scripts: p.scripts.map((s) => (s.id === scriptId ? { ...s, name: finalName } : s)),
      }));
    },

    deleteScript: (scriptId) => {
      const activeProj = get().getActiveProject();
      if (activeProj.scripts.length <= 1) return;
      const remaining = activeProj.scripts.filter((s) => s.id !== scriptId);
      const nextId =
        activeProj.activeScriptId === scriptId ? remaining[0].id : activeProj.activeScriptId;
      mutateActiveProject((p) => ({
        ...p,
        scripts: remaining,
        activeScriptId: nextId,
      }));
    },

    addWaypoint: (xMm, zMm) => {
      mutateActiveProject((p) => {
        const idx = p.waypoints.length + 1;
        const wp: WaypointNode = {
          id: `wp-${Date.now()}-${idx}`,
          label: idx === 1 ? 'Start / WP1' : `WP${idx}`,
          xMm: Math.round(xMm),
          zMm: Math.round(zMm),
        };
        return { ...p, waypoints: [...p.waypoints, wp] };
      });
    },

    removeWaypoint: (id) => {
      mutateActiveProject((p) => ({
        ...p,
        waypoints: p.waypoints.filter((w) => w.id !== id),
      }));
    },

    clearWaypoints: () => {
      mutateActiveProject((p) => ({ ...p, waypoints: [] }));
    },

    setSimState: (simState) => set({ simState }),
    setSimSpeed: (simSpeed) => set({ simSpeed }),

    triggerResetRobot: () =>
      set((s) => ({
        simState: 'stopped',
        pathTrailMm: [],
        resetRobotNonce: s.resetRobotNonce + 1,
      })),

    triggerResetField: () =>
      set((s) => ({
        simState: 'stopped',
        pathTrailMm: [],
        resetFieldNonce: s.resetFieldNonce + 1,
      })),

    pushTelemetry: (snap) =>
      set((s) => {
        const trail = s.pathTrailMm;
        const last = trail[trail.length - 1];
        let nextTrail = trail;
        if (
          s.simState === 'running' &&
          (!last || Math.hypot(snap.robotXMm - last[0], snap.robotZMm - last[1]) >= 12)
        ) {
          nextTrail = trail.length > 900 ? [...trail.slice(-899), [snap.robotXMm, snap.robotZMm]] : [...trail, [snap.robotXMm, snap.robotZMm]];
        }
        return { telemetry: snap, pathTrailMm: nextTrail };
      }),

    recordRunSample: (sample) =>
      set((s) => ({
        lastRunHistory:
          s.lastRunHistory.length > 600
            ? [...s.lastRunHistory.slice(-599), sample]
            : [...s.lastRunHistory, sample],
      })),

    clearRunHistory: () => set({ lastRunHistory: [], pathTrailMm: [] }),

    appendConsoleLog: (level, text) =>
      set((s) => ({
        consoleLogs: [
          ...s.consoleLogs.slice(-249),
          {
            id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            timestamp: new Date().toLocaleTimeString(),
            level,
            text,
          },
        ],
      })),

    clearConsoleLogs: () => set({ consoleLogs: [] }),

    replaceActiveProjectContent: (patch) => {
      mutateActiveProject((p) => ({ ...p, ...patch, id: p.id, createdAt: p.createdAt }));
    },

    setGeminiModel: (geminiModel) => set({ geminiModel }),
  };
});
