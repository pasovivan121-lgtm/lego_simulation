import React, { useRef, useState } from 'react';
import {
  Archive,
  CheckCircle2,
  Copy,
  Download,
  FileJson,
  FolderUp,
  Pencil,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import {
  exportProjectAsJson,
  exportProjectAsZip,
  exportWorkspaceBackup,
  importProjectFromFile,
  importWorkspaceBackup,
} from '../projects/storage';
import { CompetitionProject } from '../projects/types';
import { useProjectStore } from '../projects/useProjectStore';

function triggerDownloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export const ProjectDashboardModal: React.FC = () => {
  const show = useProjectStore((s) => s.showProjectModal);
  const setShow = useProjectStore((s) => s.setShowProjectModal);
  const projects = useProjectStore((s) => s.projects);
  const activeProjectId = useProjectStore((s) => s.activeProjectId);
  const switchProject = useProjectStore((s) => s.switchProject);
  const createFromTemplate = useProjectStore((s) => s.createFromTemplate);
  const duplicateProject = useProjectStore((s) => s.duplicateProject);
  const renameProject = useProjectStore((s) => s.renameProject);
  const deleteProject = useProjectStore((s) => s.deleteProject);
  const addImportedProject = useProjectStore((s) => s.addImportedProject);
  const restoreWorkspaceBackup = useProjectStore((s) => s.restoreWorkspaceBackup);

  const [customName, setCustomName] = useState('Custom Arena 2026');
  const [customWidth, setCustomWidth] = useState(1600);
  const [customDepth, setCustomDepth] = useState(900);
  const [customWall, setCustomWall] = useState(50);
  const [customTimer, setCustomTimer] = useState(120);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState('');
  const [importError, setImportError] = useState<string | null>(null);
  const [backupBusy, setBackupBusy] = useState(false);
  const [backupMsg, setBackupMsg] = useState<string | null>(null);

  const importInputRef = useRef<HTMLInputElement | null>(null);
  const backupInputRef = useRef<HTMLInputElement | null>(null);

  if (!show) return null;

  const handleExportZip = async (proj: CompetitionProject) => {
    const blob = await exportProjectAsZip(proj);
    const safe = proj.name.replace(/[^a-zA-Z0-9_-]/g, '_');
    triggerDownloadBlob(blob, `${safe}.zip`);
  };

  const handleExportJson = (proj: CompetitionProject) => {
    const blob = exportProjectAsJson(proj);
    const safe = proj.name.replace(/[^a-zA-Z0-9_-]/g, '_');
    triggerDownloadBlob(blob, `${safe}.json`);
  };

  const handleBackupDownload = async () => {
    setBackupBusy(true);
    setBackupMsg(null);
    try {
      const blob = await exportWorkspaceBackup(projects, activeProjectId);
      const stamp = new Date().toISOString().slice(0, 10);
      triggerDownloadBlob(blob, `bricksim-local-backup-${stamp}.zip`);
      setBackupMsg(`Saved all ${projects.length} local project(s) to your Downloads folder.`);
    } catch (err) {
      setBackupMsg(`Backup failed: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setBackupBusy(false);
    }
  };

  const handleBackupImport = async (file: File) => {
    setBackupBusy(true);
    setBackupMsg(null);
    try {
      const restored = await importWorkspaceBackup(file);
      restoreWorkspaceBackup(restored.projects, restored.activeProjectId);
      setBackupMsg(`Restored ${restored.projects.length} project(s) into this browser.`);
    } catch (err) {
      setBackupMsg(`Backup error: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setBackupBusy(false);
    }
  };

  const handleImportFile = async (file: File) => {
    setImportError(null);
    try {
      const imported = await importProjectFromFile(file);
      addImportedProject(imported);
      setShow(false);
    } catch (err) {
      setImportError(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-4xl max-h-[88vh] flex flex-col rounded-xl bg-ide-panel border border-ide-border shadow-2xl overflow-hidden text-xs">
        {/* Modal Header */}
        <div className="flex items-center justify-between px-5 py-3.5 bg-ide-bg border-b border-ide-border">
          <div>
            <h2 className="text-base font-bold text-slate-100">
              Multi-Project Competition Workspace
            </h2>
            <p className="text-slate-400 text-xs">
              Each project independently stores its table dimensions, mat texture, 3D missions, CAD
              robots, and Pybricks scripts in IndexedDB.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={backupBusy}
              onClick={() => void handleBackupDownload()}
              title="Download every local project (mat, models, robots, scripts) as one .zip"
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-semibold"
            >
              <Download className="w-4 h-4" />
              <span>Download Local Backup</span>
            </button>
            <button
              type="button"
              disabled={backupBusy}
              onClick={() => backupInputRef.current?.click()}
              title="Restore a BrickSim backup (.zip or .json) — merges with local projects"
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-ide-surface hover:bg-ide-hover disabled:opacity-50 border border-ide-border text-slate-200 font-semibold"
            >
              <Archive className="w-4 h-4" />
              <span>Import Backup</span>
            </button>
            <input
              ref={backupInputRef}
              type="file"
              accept=".zip,.json"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void handleBackupImport(f);
                e.target.value = '';
              }}
            />
            <button
              type="button"
              onClick={() => importInputRef.current?.click()}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white font-semibold"
            >
              <FolderUp className="w-4 h-4" />
              <span>Import .zip / .json</span>
            </button>
            <input
              ref={importInputRef}
              type="file"
              accept=".zip,.json"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void handleImportFile(f);
              }}
            />
            <button
              type="button"
              onClick={() => setShow(false)}
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-ide-hover"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {importError ? (
          <div className="px-5 py-2 bg-red-950/70 border-b border-red-500/40 text-red-300">
            Import Error: {importError}
          </div>
        ) : null}

        {backupMsg ? (
          <div className="px-5 py-2 bg-emerald-950/40 border-b border-emerald-500/30 text-emerald-300">
            {backupMsg}
          </div>
        ) : null}

        <div className="flex-1 overflow-y-auto p-5 space-y-6">
          {/* Built-in Competition Templates */}
          <div className="space-y-2.5">
            <h3 className="text-xs font-bold uppercase tracking-wider text-amber-400">
              Create New Competition Project from Template
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {/* Template 1: Robotics for Bulgaria */}
              <div className="p-3.5 rounded-xl bg-ide-surface border border-ide-border flex flex-col justify-between space-y-3">
                <div>
                  <div className="font-bold text-sm text-slate-100">
                    Robotics for Bulgaria (2026/2027)
                  </div>
                  <div className="font-mono text-[11px] text-cyan-400 mt-0.5">
                    1400 × 700 mm • Wall 50 mm • Timer 2:00
                  </div>
                  <p className="text-slate-400 mt-1.5 leading-relaxed">
                    Includes official 1400×700 mm line-following & sorting mat, dynamic cargo cubes,
                    articulated solar lever, and scoring zones.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    createFromTemplate('rfb-2026');
                    setShow(false);
                  }}
                  className="w-full flex items-center justify-center gap-1.5 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold"
                >
                  <Plus className="w-4 h-4" />
                  <span>Create Robotics for Bulgaria</span>
                </button>
              </div>

              {/* Template 2: FIRST LEGO League BIOGLOW */}
              <div className="p-3.5 rounded-xl bg-ide-surface border border-ide-border flex flex-col justify-between space-y-3">
                <div>
                  <div className="font-bold text-sm text-slate-100">
                    FIRST LEGO League – BIOGLOW
                  </div>
                  <div className="font-mono text-[11px] text-emerald-400 mt-0.5">
                    2362 × 1143 mm (93×45 in) • Wall 77 mm • 2:30
                  </div>
                  <p className="text-slate-400 mt-1.5 leading-relaxed">
                    Full FLL competition table with dual quarter-circle launch areas, Coral Reef
                    activator, submersible ramp, and Bio-Reactor zones.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    createFromTemplate('fll-bioglow');
                    setShow(false);
                  }}
                  className="w-full flex items-center justify-center gap-1.5 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold"
                >
                  <Plus className="w-4 h-4" />
                  <span>Create FLL BIOGLOW</span>
                </button>
              </div>

              {/* Template 3: Blank Custom Project */}
              <div className="p-3.5 rounded-xl bg-ide-surface border border-ide-border flex flex-col justify-between space-y-2.5">
                <div className="space-y-2">
                  <div className="font-bold text-sm text-slate-100">Blank Custom Project</div>
                  <input
                    type="text"
                    value={customName}
                    onChange={(e) => setCustomName(e.target.value)}
                    placeholder="Project Name"
                    className="w-full px-2 py-1 rounded bg-ide-bg border border-ide-border text-slate-100"
                  />
                  <div className="grid grid-cols-2 gap-1.5 font-mono">
                    <label>
                      <span className="text-[10px] text-slate-400">Width (mm)</span>
                      <input
                        type="number"
                        value={customWidth}
                        onChange={(e) => setCustomWidth(Number(e.target.value) || 1600)}
                        className="w-full px-1.5 py-1 rounded bg-ide-bg border border-ide-border text-slate-100"
                      />
                    </label>
                    <label>
                      <span className="text-[10px] text-slate-400">Depth (mm)</span>
                      <input
                        type="number"
                        value={customDepth}
                        onChange={(e) => setCustomDepth(Number(e.target.value) || 900)}
                        className="w-full px-1.5 py-1 rounded bg-ide-bg border border-ide-border text-slate-100"
                      />
                    </label>
                    <label>
                      <span className="text-[10px] text-slate-400">Wall (mm)</span>
                      <input
                        type="number"
                        value={customWall}
                        onChange={(e) => setCustomWall(Number(e.target.value) || 50)}
                        className="w-full px-1.5 py-1 rounded bg-ide-bg border border-ide-border text-slate-100"
                      />
                    </label>
                    <label>
                      <span className="text-[10px] text-slate-400">Timer (s)</span>
                      <input
                        type="number"
                        value={customTimer}
                        onChange={(e) => setCustomTimer(Number(e.target.value) || 120)}
                        className="w-full px-1.5 py-1 rounded bg-ide-bg border border-ide-border text-slate-100"
                      />
                    </label>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    createFromTemplate('custom', customName, {
                      widthMm: customWidth,
                      depthMm: customDepth,
                      wallHeightMm: customWall,
                      matchDurationSec: customTimer,
                    });
                    setShow(false);
                  }}
                  className="w-full flex items-center justify-center gap-1.5 py-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold"
                >
                  <Plus className="w-4 h-4" />
                  <span>Create Custom Field</span>
                </button>
              </div>
            </div>
          </div>

          {/* Saved Projects List */}
          <div className="space-y-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
              Saved Workspace Projects ({projects.length})
            </h3>
            <div className="space-y-2">
              {projects.map((p) => {
                const isActive = p.id === activeProjectId;
                return (
                  <div
                    key={p.id}
                    className={`flex flex-wrap items-center justify-between gap-3 p-3 rounded-xl border transition-colors ${
                      isActive
                        ? 'bg-cyan-950/30 border-cyan-500/60'
                        : 'bg-ide-surface border-ide-border hover:bg-ide-hover'
                    }`}
                  >
                    <div
                      className="flex items-center gap-3 cursor-pointer flex-1 min-w-[220px]"
                      onClick={() => {
                        switchProject(p.id);
                        setShow(false);
                      }}
                    >
                      <CheckCircle2
                        className={`w-5 h-5 shrink-0 ${
                          isActive ? 'text-cyan-400' : 'text-slate-600'
                        }`}
                      />
                      <div className="min-w-0">
                        {editingId === p.id ? (
                          <form
                            onSubmit={(ev) => {
                              ev.preventDefault();
                              renameProject(p.id, editingName);
                              setEditingId(null);
                            }}
                            onClick={(ev) => ev.stopPropagation()}
                          >
                            <input
                              type="text"
                              autoFocus
                              value={editingName}
                              onChange={(e) => setEditingName(e.target.value)}
                              onBlur={() => {
                                renameProject(p.id, editingName);
                                setEditingId(null);
                              }}
                              className="px-2 py-0.5 rounded bg-ide-bg border border-cyan-400 text-slate-100 font-bold text-sm"
                            />
                          </form>
                        ) : (
                          <div className="font-bold text-sm text-slate-100 truncate">{p.name}</div>
                        )}
                        <div className="text-[11px] text-slate-400 font-mono">
                          {p.table.widthMm}×{p.table.depthMm} mm • {p.missionModels.length} missions
                          • {p.scripts.length} Python scripts
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingId(p.id);
                          setEditingName(p.name);
                        }}
                        title="Rename Project"
                        className="p-1.5 rounded bg-ide-bg hover:bg-ide-hover border border-ide-border text-slate-300"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => duplicateProject(p.id)}
                        title="Duplicate Project"
                        className="p-1.5 rounded bg-ide-bg hover:bg-ide-hover border border-ide-border text-slate-300"
                      >
                        <Copy className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleExportZip(p)}
                        title="Export Full Project Archive (.zip)"
                        className="flex items-center gap-1 px-2 py-1.5 rounded bg-ide-bg hover:bg-ide-hover border border-ide-border text-amber-300 font-semibold"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>.ZIP</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleExportJson(p)}
                        title="Export Single-File Project (.json)"
                        className="flex items-center gap-1 px-2 py-1.5 rounded bg-ide-bg hover:bg-ide-hover border border-ide-border text-cyan-300 font-semibold"
                      >
                        <FileJson className="w-3.5 h-3.5" />
                        <span>.JSON</span>
                      </button>
                      {projects.length > 1 ? (
                        <button
                          type="button"
                          onClick={() => deleteProject(p.id)}
                          title="Delete Project"
                          className="p-1.5 rounded bg-ide-bg hover:bg-red-950/60 border border-ide-border text-slate-400 hover:text-red-400"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      ) : null}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
