import React from 'react';
import {
  Bot,
  Boxes,
  ChevronDown,
  Code2,
  FolderKanban,
  Laptop,
  LogIn,
  MessageSquare,
  Pause,
  Play,
  RotateCcw,
  Square,
  Users,
  Wrench,
} from 'lucide-react';
import { AppWorkspaceMode } from '../projects/types';
import { useProjectStore } from '../projects/useProjectStore';
import { useTeamStore } from '../auth/useTeamStore';
import { pybricksRunner } from '../pybricks/PybricksRunner';

export const TopNavbar: React.FC = () => {
  const project = useProjectStore((s) => s.getActiveProject());
  const workspaceMode = useProjectStore((s) => s.workspaceMode);
  const setWorkspaceMode = useProjectStore((s) => s.setWorkspaceMode);
  const setShowProjectModal = useProjectStore((s) => s.setShowProjectModal);
  const showAiCopilot = useProjectStore((s) => s.showAiCopilot);
  const setShowAiCopilot = useProjectStore((s) => s.setShowAiCopilot);

  const teamConfigured = useTeamStore((s) => s.configured);
  const teamSession = useTeamStore((s) => s.session);
  const activeTeam = useTeamStore(
    (s) => s.teams.find((t) => t.id === s.activeTeamId) ?? null
  );
  const setShowTeamDashboard = useTeamStore((s) => s.setShowDashboard);
  const setShowTeamChat = useTeamStore((s) => s.setShowChat);
  const setShowAuth = useTeamStore((s) => s.setShowAuth);
  const showTeamChat = useTeamStore((s) => s.showChat);

  const simState = useProjectStore((s) => s.simState);
  const simSpeed = useProjectStore((s) => s.simSpeed);
  const setSimSpeed = useProjectStore((s) => s.setSimSpeed);
  const triggerResetRobot = useProjectStore((s) => s.triggerResetRobot);
  const triggerResetField = useProjectStore((s) => s.triggerResetField);

  const activeScript =
    project.scripts.find((s) => s.id === project.activeScriptId) || project.scripts[0];

  const handleRunOrResume = () => {
    if (workspaceMode === 'robot-builder') {
      setWorkspaceMode('simulator');
    }
    if (simState === 'paused') {
      pybricksRunner.setPaused(false);
    } else {
      pybricksRunner.startScript(activeScript.code, activeScript.name);
    }
  };

  return (
    <header className="min-h-[48px] shrink-0 bg-ide-panel border-b border-ide-border px-2.5 py-1.5 flex flex-wrap items-center justify-between gap-2 z-30">
      {/* LEFT: Brand & Multi-Project Workspace Switcher */}
      <div className="flex items-center gap-2 min-w-0">
        <div className="flex items-center gap-1.5 shrink-0">
          <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-amber-400 to-orange-600 flex items-center justify-center text-slate-950 font-black text-sm shadow">
            B
          </div>
          <span className="font-extrabold tracking-tight text-slate-100 hidden xl:inline text-sm">
            BrickSim <span className="text-amber-400">Studio</span>
          </span>
        </div>

        <button
          type="button"
          onClick={() => setShowProjectModal(true)}
          title="Switch between Robotics for Bulgaria 2026/2027, FLL BIOGLOW, or Custom Projects"
          className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-ide-surface hover:bg-ide-hover border border-ide-border text-xs font-semibold text-slate-200 max-w-[230px] sm:max-w-[290px]"
        >
          <FolderKanban className="w-3.5 h-3.5 text-amber-400 shrink-0" />
          <span className="truncate">{project.name}</span>
          <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
        </button>
      </div>

      {/* CENTER: Workspace Mode Switcher */}
      <div className="flex items-center gap-1 p-0.5 rounded-lg bg-ide-bg border border-ide-border shrink-0">
        {(
          [
            ['simulator', 'Pybricks IDE', Code2],
            ['mission-editor', 'Field & Props', Boxes],
            ['robot-builder', 'Robot CAD', Wrench],
          ] as [AppWorkspaceMode, string, React.ComponentType<{ className?: string }>][]
        ).map(([mode, label, Icon]) => {
          const active = workspaceMode === mode;
          return (
            <button
              key={mode}
              type="button"
              onClick={() => setWorkspaceMode(mode)}
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold transition-all ${
                active
                  ? 'bg-ide-surface text-amber-400 border border-amber-500/40 shadow'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden sm:inline">{label}</span>
            </button>
          );
        })}
      </div>

      {/* RIGHT: Simulation Playback Controls + AI Copilot (Zero Overflow) */}
      <div className="flex items-center gap-1.5 shrink-0">
        {simState === 'running' ? (
          <button
            type="button"
            onClick={() => pybricksRunner.setPaused(true)}
            title="Pause Simulation"
            className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold"
          >
            <Pause className="w-3.5 h-3.5 fill-current" />
            <span>Pause</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={handleRunOrResume}
            title={`Run ${activeScript.name} in Pyodide Python 3`}
            className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold shadow"
          >
            <Play className="w-3.5 h-3.5 fill-current" />
            <span>{simState === 'paused' ? 'Resume' : 'Run'}</span>
          </button>
        )}

        <button
          type="button"
          disabled={simState === 'stopped'}
          onClick={() => pybricksRunner.abortExecution()}
          title="Stop Python Script & Motors"
          className="p-1.5 rounded-lg bg-ide-surface hover:bg-red-950/60 disabled:opacity-40 text-red-400 border border-ide-border"
        >
          <Square className="w-3.5 h-3.5 fill-current" />
        </button>

        <button
          type="button"
          onClick={triggerResetRobot}
          title="Reset Robot to START Base (preserves moved mission props)"
          className="px-2 py-1.5 rounded-lg bg-ide-surface hover:bg-ide-hover text-slate-200 border border-ide-border text-[11px] font-semibold"
        >
          Base
        </button>

        <button
          type="button"
          onClick={triggerResetField}
          title="Reset Entire Field (resets all props, 2:00 timer, score & robot)"
          className="flex items-center gap-1 px-2 py-1.5 rounded-lg bg-ide-surface hover:bg-ide-hover text-slate-200 border border-ide-border text-[11px] font-semibold"
        >
          <RotateCcw className="w-3.5 h-3.5 text-cyan-400" />
          <span className="hidden lg:inline">Reset Field</span>
        </button>

        <div
          className="hidden md:flex items-center rounded-lg bg-ide-bg border border-ide-border p-0.5 text-[11px] font-mono"
          title="Physics & Pybricks Time Multiplier"
        >
          {([0.5, 1, 2] as const).map((spd) => (
            <button
              key={spd}
              type="button"
              onClick={() => setSimSpeed(spd)}
              className={`px-1.5 py-0.5 rounded ${
                simSpeed === spd
                  ? 'bg-cyan-600 text-white font-bold'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {spd}x
            </button>
          ))}
        </div>

        {teamConfigured && teamSession ? (
          <>
            <button
              type="button"
              onClick={() => setShowTeamDashboard(true)}
              title="Team dashboard: profile, invite code, members"
              className="flex items-center gap-1.5 px-2 py-1.5 rounded-lg bg-ide-surface hover:bg-ide-hover text-slate-200 border border-ide-border text-[11px] font-semibold max-w-[160px]"
            >
              <Users className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
              <span className="truncate">{activeTeam?.name ?? 'My Team'}</span>
            </button>
            <button
              type="button"
              onClick={() => setShowTeamChat(!showTeamChat)}
              title="Team help chat"
              className={`p-1.5 rounded-lg border transition-colors ${
                showTeamChat
                  ? 'bg-cyan-500 text-slate-950 border-cyan-400'
                  : 'bg-ide-surface hover:bg-ide-hover text-cyan-300 border-ide-border'
              }`}
            >
              <MessageSquare className="w-3.5 h-3.5" />
            </button>
          </>
        ) : (
          <div className="flex items-center gap-1.5">
            <div
              className="flex items-center gap-1 px-2 py-1.5 rounded-lg bg-ide-surface border border-ide-border"
              title="Everything is stored locally in IndexedDB on this computer"
            >
              <Laptop className="w-3.5 h-3.5 text-cyan-300" />
              <span className="text-[11px] font-semibold text-slate-300">Local Mode</span>
            </div>
            <button
              type="button"
              onClick={() => setShowAuth(true)}
              disabled={!teamConfigured}
              title={
                teamConfigured
                  ? 'Sign in to sync this project with your team (local projects are kept)'
                  : 'Team cloud is not configured in this build — Local Mode only'
              }
              className="flex items-center gap-1 px-2 py-1.5 rounded-lg bg-ide-surface hover:bg-ide-hover text-cyan-300 border border-cyan-500/30 text-[11px] font-semibold disabled:opacity-40 disabled:hover:bg-ide-surface"
            >
              <LogIn className="w-3.5 h-3.5" />
              <span className="hidden lg:inline">Sign In / Team Sync</span>
            </button>
            <button
              type="button"
              disabled
              title="Sign in to collaborate with a team"
              className="p-1.5 rounded-lg bg-ide-surface border border-ide-border text-slate-600 cursor-not-allowed"
            >
              <MessageSquare className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        <button
          type="button"
          onClick={() => setShowAiCopilot(!showAiCopilot)}
          title="Toggle AI Copilot (server-side Gemini via /api/ai-copilot)"
          className={`flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold border transition-colors ${
            showAiCopilot
              ? 'bg-amber-500 text-slate-950 border-amber-400'
              : 'bg-ide-surface hover:bg-ide-hover text-amber-300 border-amber-500/40'
          }`}
        >
          <Bot className="w-3.5 h-3.5" />
          <span className="hidden xl:inline">Copilot</span>
        </button>
      </div>
    </header>
  );
};
