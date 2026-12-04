import React, { useEffect, useState } from 'react';
import { CircuitBoard, ClipboardList, Code2, Crosshair, Loader2, X, Wrench } from 'lucide-react';
import { AiCopilotPanel } from './ai/AiCopilotPanel';
import { AuthScreen } from './auth/AuthScreen';
import { useTeamStore } from './auth/useTeamStore';
import { AttachmentsPanel } from './attachments/AttachmentsPanel';
import { RobotBuilderWorkspace } from './builder/RobotBuilderWorkspace';
import { ElectronicsPanel } from './electronics/ElectronicsPanel';
import { electronicsRuntime } from './electronics/runtime';
import { useProjectStore } from './projects/useProjectStore';
import { MonacoPybricksEditor } from './pybricks/MonacoPybricksEditor';
import { SimulationViewport } from './scene/SimulationViewport';
import { BaseStagingPanel } from './ui/BaseStagingPanel';
import { MatchLogPanel } from './ui/MatchLogPanel';
import { MissionEditorPanel } from './ui/MissionEditorPanel';
import { ProjectDashboardModal } from './ui/ProjectDashboardModal';
import { TeamChatPanel } from './ui/TeamChatPanel';
import { TeamDashboardModal } from './ui/TeamDashboardModal';
import { TelemetryHudOverlay } from './ui/TelemetryHudOverlay';
import { TopNavbar } from './ui/TopNavbar';
import { useFieldKeyboardControls } from './ui/useFieldKeyboardControls';

type RightTab = 'code' | 'attachments' | 'base' | 'log' | 'electronics';

const RIGHT_TABS: { id: RightTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'code', label: 'Pybricks', icon: Code2 },
  { id: 'electronics', label: 'Electronics', icon: CircuitBoard },
  { id: 'attachments', label: 'Attachments', icon: Wrench },
  { id: 'base', label: 'Base Setup', icon: Crosshair },
  { id: 'log', label: 'Match Log', icon: ClipboardList },
];

export const App: React.FC = () => {
  const hydrateStore = useProjectStore((s) => s.hydrateStore);
  const workspaceMode = useProjectStore((s) => s.workspaceMode);
  const hardwareMode = useProjectStore((s) => s.hardwareMode);
  const showAiCopilot = useProjectStore((s) => s.showAiCopilot);

  // Arrow-key prop nudging works in the 3D viewport and the top-down planner.
  useFieldKeyboardControls();

  // Team workspace session (only enforced once Supabase env vars are present)
  const teamReady = useTeamStore((s) => s.ready);
  const teamSession = useTeamStore((s) => s.session);
  const activeTeamId = useTeamStore((s) => s.activeTeamId);
  const initializeTeam = useTeamStore((s) => s.initialize);
  const syncProjectToTeam = useTeamStore((s) => s.syncProjectToTeam);

  // Resizable split ratio (% width of left 3D viewport)
  const [viewportWidthPct, setViewportWidthPct] = useState<number>(58);
  const [rightTab, setRightTab] = useState<RightTab>('code');
  const [showAttachmentsDrawer, setShowAttachmentsDrawer] = useState(false);

  useEffect(() => {
    void hydrateStore();
  }, [hydrateStore]);

  useEffect(() => {
    void initializeTeam();
  }, [initializeTeam]);

  // DIY opens the electronics bench when it enters the simulator; LEGO mode
  // restores the Pybricks runtime. Robot CAD and every shared tab stay open.
  useEffect(() => {
    if (hardwareMode === 'diy') {
      setRightTab((current) => (current === 'code' || current === 'attachments' ? 'electronics' : current));
    } else {
      setRightTab((current) => (current === 'electronics' ? 'code' : current));
      // Leaving DIY halts the Arduino/ESP runtime so a running sketch can never
      // keep driving the robot behind the LEGO SPIKE competition view.
      electronicsRuntime.stop();
    }
  }, [hardwareMode]);

  // Push the active project (field, props, robot, code) to the team workspace
  const projectUpdatedAt = useProjectStore((s) => s.getActiveProject().updatedAt);
  useEffect(() => {
    if (!teamSession || !activeTeamId) return;
    syncProjectToTeam(useProjectStore.getState().getActiveProject());
  }, [projectUpdatedAt, activeTeamId, teamSession, syncProjectToTeam]);

  const handleSplitDragStart = (ev: React.MouseEvent) => {
    ev.preventDefault();
    const onMove = (moveEv: MouseEvent) => {
      const pct = (moveEv.clientX / Math.max(1, window.innerWidth)) * 100;
      setViewportWidthPct(Math.max(28, Math.min(76, pct)));
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  if (!teamReady) {
    return (
      <div className="w-screen h-screen flex items-center justify-center bg-ide-bg text-slate-400 gap-2 text-sm">
        <Loader2 className="w-4 h-4 animate-spin" /> Connecting to your team workspace…
      </div>
    );
  }

  return (
    <div className="flex flex-col w-screen h-screen bg-ide-bg text-slate-100 overflow-hidden">
      <TopNavbar />

      <main className="flex-1 flex min-h-0 relative">
        {workspaceMode === 'robot-builder' ? (
          <RobotBuilderWorkspace />
        ) : (
          <>
            {/* LEFT PANE: 3D Competition Table, Rapier Physics & Live Telemetry HUD */}
            <div
              style={{ width: `${viewportWidthPct}%` }}
              className="h-full relative min-w-[280px]"
            >
              <SimulationViewport />
              <TelemetryHudOverlay />
            </div>

            {/* RESIZABLE SPLIT DIVIDER */}
            <div
              onMouseDown={handleSplitDragStart}
              title="Drag to resize 3D Simulator and Editor panes"
              className="w-1.5 h-full bg-ide-border hover:bg-amber-400 cursor-col-resize transition-colors shrink-0 z-20"
            />

            {/* RIGHT PANE: Pybricks IDE, Attachments studio, Base staging or Match log */}
            <div className="flex-1 h-full min-w-[300px] flex flex-col min-h-0">
              {workspaceMode === 'simulator' ? (
                <>
                  <div className="shrink-0 flex items-center gap-0.5 px-1.5 py-1 bg-ide-panel border-b border-ide-border">
                    {RIGHT_TABS.filter((t) =>
                      hardwareMode === 'diy'
                        ? t.id !== 'code' && t.id !== 'attachments'
                        : t.id !== 'electronics'
                    ).map(({ id, label, icon: Icon }) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => setRightTab(id)}
                        className={`flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-semibold transition-colors ${
                          rightTab === id
                            ? 'bg-ide-surface text-amber-400 border border-amber-500/40'
                            : 'text-slate-400 hover:text-slate-200 border border-transparent'
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5" />
                        <span className="hidden md:inline">{label}</span>
                      </button>
                    ))}
                  </div>
                  <div className="flex-1 min-h-0">
                    {rightTab === 'code' && hardwareMode === 'lego' ? <MonacoPybricksEditor /> : null}
                    {rightTab === 'electronics' && hardwareMode === 'diy' ? (
                      <ElectronicsPanel />
                    ) : null}
                    {rightTab === 'attachments' && hardwareMode === 'lego' ? (
                      <AttachmentsPanel />
                    ) : null}
                    {rightTab === 'base' ? <BaseStagingPanel /> : null}
                    {rightTab === 'log' ? <MatchLogPanel /> : null}
                  </div>
                </>
              ) : (
                <MissionEditorPanel />
              )}
            </div>
          </>
        )}

        {/* ATTACHMENT STUDIO ALSO AVAILABLE FROM THE ROBOT CAD WORKSPACE (LEGO ONLY) */}
        {workspaceMode === 'robot-builder' && hardwareMode === 'lego' ? (
          <>
            <button
              type="button"
              onClick={() => setShowAttachmentsDrawer(true)}
              className="absolute bottom-4 right-4 z-40 flex items-center gap-1.5 px-3 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold shadow-lg"
            >
              <Wrench className="w-4 h-4" /> Attachments
            </button>
            {showAttachmentsDrawer ? (
              <div className="absolute inset-y-0 right-0 z-50 w-[340px] max-w-[90vw] bg-ide-panel border-l border-ide-border shadow-2xl">
                <button
                  type="button"
                  onClick={() => setShowAttachmentsDrawer(false)}
                  className="absolute top-1.5 right-1.5 z-10 p-1 rounded hover:bg-ide-hover text-slate-400"
                >
                  <X className="w-4 h-4" />
                </button>
                <AttachmentsPanel />
              </div>
            ) : null}
          </>
        ) : null}

        {/* OPTIONAL GEMINI AI COPILOT DRAWER */}
        {showAiCopilot ? <AiCopilotPanel /> : null}
      </main>

      <ProjectDashboardModal />
      <TeamDashboardModal />
      <TeamChatPanel />
      {/* Optional sign-in modal — never shown on launch */}
      <AuthScreen />
    </div>
  );
};

export default App;
