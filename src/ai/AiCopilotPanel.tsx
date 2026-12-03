import React, { useState } from 'react';
import {
  Activity,
  Bot,
  Check,
  MapPin,
  ShieldCheck,
  Route,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  analyzeRunWithGemini,
  computeWaypointKinematics,
  generateRouteWithGemini,
  summarizeRunTelemetry,
} from './geminiCopilot';
import { useProjectStore } from '../projects/useProjectStore';

export const AiCopilotPanel: React.FC = () => {
  const project = useProjectStore((s) => s.getActiveProject());
  const geminiModel = useProjectStore((s) => s.geminiModel);
  const setGeminiModel = useProjectStore((s) => s.setGeminiModel);
  const waypointClickMode = useProjectStore((s) => s.waypointClickMode);
  const setWaypointClickMode = useProjectStore((s) => s.setWaypointClickMode);
  const removeWaypoint = useProjectStore((s) => s.removeWaypoint);
  const clearWaypoints = useProjectStore((s) => s.clearWaypoints);
  const createScript = useProjectStore((s) => s.createScript);
  const updateScriptCode = useProjectStore((s) => s.updateScriptCode);
  const lastRunHistory = useProjectStore((s) => s.lastRunHistory);
  const setShowAiCopilot = useProjectStore((s) => s.setShowAiCopilot);

  const [tab, setTab] = useState<'route' | 'debugger'>('route');
  const [showKeyConfig, setShowKeyConfig] = useState(false);
  const [routePrompt, setRoutePrompt] = useState('');
  const [debugQuestion, setDebugQuestion] = useState('');
  const [loading, setLoading] = useState(false);
  const [outputText, setOutputText] = useState<string>('');
  const [generatedCode, setGeneratedCode] = useState<string | null>(null);
  const [appliedToast, setAppliedToast] = useState(false);

  const activeRobot =
    project.robots.find((r) => r.id === project.activeRobotId) || project.robots[0];
  const activeScript =
    project.scripts.find((s) => s.id === project.activeScriptId) || project.scripts[0];

  const legs = computeWaypointKinematics(activeRobot, project.waypoints);

  const handleGenerateRoute = async () => {
    setLoading(true);
    setAppliedToast(false);
    try {
      const res = await generateRouteWithGemini({
        model: geminiModel,
        project,
        robot: activeRobot,
        userPrompt: routePrompt,
      });
      setOutputText(res.explanation);
      setGeneratedCode(res.pythonCode);
    } catch (err) {
      setOutputText(
        `AI service error: ${err instanceof Error ? err.message : String(err)}`
      );
    } finally {
      setLoading(false);
    }
  };

  const handleAnalyzeRun = async () => {
    setLoading(true);
    setAppliedToast(false);
    try {
      const res = await analyzeRunWithGemini({
        model: geminiModel,
        code: activeScript.code,
        samples: lastRunHistory,
        userQuestion: debugQuestion,
      });
      setOutputText(res.analysisMarkdown);
      setGeneratedCode(res.suggestedCode);
    } catch (err) {
      setOutputText(
        `AI service error: ${err instanceof Error ? err.message : String(err)}`
      );
    } finally {
      setLoading(false);
    }
  };

  const handleApplyCode = (asNewTab: boolean) => {
    if (!generatedCode) return;
    if (asNewTab) {
      createScript(`ai_route_${project.scripts.length + 1}.py`, generatedCode);
    } else {
      updateScriptCode(activeScript.id, generatedCode);
    }
    setAppliedToast(true);
    setTimeout(() => setAppliedToast(false), 2200);
  };

  return (
    <div className="w-96 shrink-0 h-full flex flex-col bg-ide-panel border-l border-ide-border text-xs z-30">
      {/* Header */}
      <div className="flex items-center justify-between px-3 py-2.5 border-b border-ide-border bg-ide-bg">
        <div className="flex items-center gap-2 font-bold text-slate-100 text-sm">
          <Bot className="w-4 h-4 text-amber-400" />
          <span>Gemini AI Copilot</span>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setShowKeyConfig((v) => !v)}
            title="Server-side AI & model settings"
            className="p-1.5 rounded text-emerald-400 hover:bg-ide-hover"
          >
            <ShieldCheck className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => {
              setWaypointClickMode(false);
              setShowAiCopilot(false);
            }}
            className="p-1.5 rounded text-slate-400 hover:text-white hover:bg-ide-hover"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Server-side AI settings — no API key ever touches the browser */}
      {showKeyConfig ? (
        <div className="p-3 bg-ide-surface border-b border-ide-border space-y-2">
          <div className="flex items-start gap-2 p-2 rounded bg-emerald-500/10 border border-emerald-500/30">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
            <p className="text-[11px] text-emerald-200/90 leading-relaxed">
              Requests are proxied through <span className="font-mono">/api/ai-copilot</span> with
              your Supabase session. The Gemini key lives only in the server environment.
            </p>
          </div>
          <label className="block space-y-1">
            <span className="text-slate-400">Gemini 4 Model</span>
            <select
              value={geminiModel}
              onChange={(e) =>
                setGeminiModel(
                  e.target.value as
                    | 'gemini-4-hydrogen'
                    | 'gemini-4-argon'
                    | 'gemini-4-carbon'
                    | 'gemini-3.5-flash-lite'
                )
              }
              className="w-full px-2 py-1.5 rounded bg-ide-bg border border-ide-border text-slate-100 font-mono"
            >
              <option value="gemini-4-hydrogen">gemini-4-hydrogen (Balanced Fast)</option>
              <option value="gemini-4-argon">gemini-4-argon (Interactive Coding)</option>
              <option value="gemini-4-carbon">gemini-4-carbon (Max Frontier Reasoning)</option>
              <option value="gemini-3.5-flash-lite">gemini-3.5-flash-lite (Ultra-Fast)</option>
            </select>
          </label>
        </div>
      ) : null}

      {/* Tool Tabs */}
      <div className="grid grid-cols-2 p-1 bg-ide-bg border-b border-ide-border gap-1">
        <button
          type="button"
          onClick={() => setTab('route')}
          className={`flex items-center justify-center gap-1.5 py-1.5 rounded font-semibold ${
            tab === 'route'
              ? 'bg-ide-surface text-amber-400 border border-amber-500/40'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <Route className="w-3.5 h-3.5" />
          <span>3D Route &rarr; Code</span>
        </button>
        <button
          type="button"
          onClick={() => setTab('debugger')}
          className={`flex items-center justify-center gap-1.5 py-1.5 rounded font-semibold ${
            tab === 'debugger'
              ? 'bg-ide-surface text-cyan-400 border border-cyan-500/40'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <Activity className="w-3.5 h-3.5" />
          <span>PID & Run Debugger</span>
        </button>
      </div>

      {/* Body */}
      <div className="flex-1 overflow-y-auto p-3 space-y-3">
        {tab === 'route' ? (
          <>
            <div className="p-3 rounded-lg bg-ide-surface border border-ide-border space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-slate-200">
                  Mat Waypoints ({project.waypoints.length})
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setWaypointClickMode(!waypointClickMode)}
                    className={`flex items-center gap-1 px-2.5 py-1 rounded font-semibold transition-colors ${
                      waypointClickMode
                        ? 'bg-amber-500 text-slate-950 shadow'
                        : 'bg-ide-bg hover:bg-ide-hover text-amber-300 border border-amber-500/40'
                    }`}
                  >
                    <MapPin className="w-3.5 h-3.5" />
                    <span>{waypointClickMode ? 'Clicking Mat...' : 'Click Mat Waypoints'}</span>
                  </button>
                  {project.waypoints.length > 0 ? (
                    <button
                      type="button"
                      onClick={clearWaypoints}
                      title="Clear all waypoints"
                      className="p-1 rounded bg-ide-bg hover:bg-red-950/60 text-slate-400 hover:text-red-400 border border-ide-border"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  ) : null}
                </div>
              </div>

              {project.waypoints.length === 0 ? (
                <p className="text-[11px] text-slate-400 leading-relaxed">
                  Click <strong>&ldquo;Click Mat Waypoints&rdquo;</strong> above, then click target
                  mission points directly on the 3D mat (e.g., Launch &rarr; Cargo &rarr; Zone &rarr;
                  Launch).
                </p>
              ) : (
                <div className="space-y-1 max-h-36 overflow-y-auto">
                  {project.waypoints.map((wp, i) => {
                    const leg = legs[i];
                    return (
                      <div
                        key={wp.id}
                        className="flex items-center justify-between px-2 py-1 rounded bg-ide-bg border border-ide-border font-mono text-[11px]"
                      >
                        <span className="text-amber-300">
                          #{i + 1} ({wp.xMm}, {wp.zMm} mm)
                        </span>
                        {leg ? (
                          <span className="text-slate-400">
                            turn {leg.turnDeg}° • {leg.distanceMm}mm
                          </span>
                        ) : null}
                        <button
                          type="button"
                          onClick={() => removeWaypoint(wp.id)}
                          className="text-slate-500 hover:text-red-400"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}

              <textarea
                rows={2}
                placeholder="Optional note: e.g. Lower fork at WP1, lift 50° at WP2, release in Green Zone..."
                value={routePrompt}
                onChange={(e) => setRoutePrompt(e.target.value)}
                className="w-full p-2 rounded bg-ide-bg border border-ide-border text-slate-200 placeholder:text-slate-500"
              />

              <button
                type="button"
                disabled={loading || project.waypoints.length === 0}
                onClick={() => void handleGenerateRoute()}
                className="w-full flex items-center justify-center gap-1.5 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:opacity-40 text-slate-950 font-bold"
              >
                <Sparkles className="w-4 h-4" />
                <span>{loading ? 'Generating Pybricks Code...' : 'Generate Pybricks Route Code'}</span>
              </button>
            </div>
          </>
        ) : (
          <div className="p-3 rounded-lg bg-ide-surface border border-ide-border space-y-2.5">
            <div className="font-semibold text-slate-200">Last Run Telemetry Snapshot</div>
            <pre className="p-2 rounded bg-ide-bg border border-ide-border font-mono text-[10px] text-slate-300 whitespace-pre-wrap">
              {summarizeRunTelemetry(lastRunHistory)}
            </pre>

            <textarea
              rows={2}
              placeholder="Ask AI Debugger: e.g. Why did my PID oscillate on the S-curve?"
              value={debugQuestion}
              onChange={(e) => setDebugQuestion(e.target.value)}
              className="w-full p-2 rounded bg-ide-bg border border-ide-border text-slate-200 placeholder:text-slate-500"
            />

            <button
              type="button"
              disabled={loading}
              onClick={() => void handleAnalyzeRun()}
              className="w-full flex items-center justify-center gap-1.5 py-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 disabled:opacity-40 text-slate-950 font-bold"
            >
              <Activity className="w-4 h-4" />
              <span>{loading ? 'Analyzing Telemetry...' : 'Analyze Run & Suggest Gains'}</span>
            </button>
          </div>
        )}

        {/* AI Response & One-Click Code Injector */}
        {outputText || generatedCode ? (
          <div className="p-3 rounded-lg bg-ide-surface border border-cyan-500/40 space-y-2.5 select-text">
            {generatedCode ? (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => handleApplyCode(false)}
                  className="flex-1 flex items-center justify-center gap-1 py-1.5 rounded bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold"
                >
                  {appliedToast ? <Check className="w-3.5 h-3.5" /> : null}
                  <span>{appliedToast ? 'Applied!' : `Replace ${activeScript.name}`}</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleApplyCode(true)}
                  className="px-2.5 py-1.5 rounded bg-ide-bg hover:bg-ide-hover border border-ide-border text-cyan-300 font-semibold"
                >
                  + New Tab
                </button>
              </div>
            ) : null}

            {outputText ? (
              <div className="text-slate-300 whitespace-pre-wrap leading-relaxed text-[11px]">
                {outputText}
              </div>
            ) : null}

            {generatedCode ? (
              <pre className="p-2.5 rounded bg-[#090c12] border border-ide-border font-mono text-[11px] text-amber-200 overflow-x-auto">
                {generatedCode}
              </pre>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  );
};
