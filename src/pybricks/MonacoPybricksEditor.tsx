import React, { useEffect, useRef, useState } from 'react';
import Editor, { loader, OnMount } from '@monaco-editor/react';
import * as monaco from 'monaco-editor';
import editorWorker from 'monaco-editor/esm/vs/editor/editor.worker?worker';
import {
  BookOpen,
  FileCode2,
  Plus,
  Terminal,
  Trash2,
  X,
} from 'lucide-react';
import { useProjectStore } from '../projects/useProjectStore';
import { pybricksRunner } from './PybricksRunner';

// Bundle Monaco 100% locally via Vite worker — NEVER fetch Monaco from an external CDN!
if (typeof self !== 'undefined') {
  (
    self as unknown as {
      MonacoEnvironment?: { getWorker: () => Worker };
    }
  ).MonacoEnvironment = {
    getWorker() {
      return new editorWorker();
    },
  };
}

loader.config({ monaco });

const PYBRICKS_COMPLETIONS = [
  {
    label: 'PrimeHub()',
    insertText: 'PrimeHub()',
    detail: 'pybricks.hubs.PrimeHub',
    documentation: 'LEGO SPIKE Prime Hub with 6-axis IMU gyro, 5x5 light matrix, and speaker.',
  },
  {
    label: 'Motor(Port.A)',
    insertText: 'Motor(Port.${1:A}, Direction.${2:CLOCKWISE})',
    detail: 'pybricks.pupdevices.Motor',
    documentation: 'SPIKE Angular Motor with integrated rotation encoder (deg) and speed control.',
  },
  {
    label: 'ColorSensor(Port.E)',
    insertText: 'ColorSensor(Port.${1:E})',
    detail: 'pybricks.pupdevices.ColorSensor',
    documentation: 'Optical mat sensor providing reflection(), color(), rgb(), and hsv().',
  },
  {
    label: 'ColorSensor(Port.E)',
    insertText: 'ColorSensor(Port.${1:E})',
    detail: 'pybricks.pupdevices.ColorSensor — the only external sensor',
    documentation: '3D raycast distance sensor returning distance in millimeters (0–2000 mm).',
  },
  {
    label: 'DriveBase(left, right, wheel_diameter, axle_track)',
    insertText:
      'DriveBase(${1:left_motor}, ${2:right_motor}, wheel_diameter=${3:56}, axle_track=${4:120})',
    detail: 'pybricks.robotics.DriveBase',
    documentation:
      'Precision differential drivetrain supporting straight(), turn(), curve(), drive(), and use_gyro(True).',
  },
  {
    label: 'robot.straight(distance_mm)',
    insertText: 'robot.straight(${1:300})',
    detail: 'DriveBase.straight(mm)',
    documentation: 'Drives straight for the given distance in millimeters (+ forward, - reverse).',
  },
  {
    label: 'robot.turn(angle_deg)',
    insertText: 'robot.turn(${1:90})',
    detail: 'DriveBase.turn(deg)',
    documentation: 'Turns in place by angle in degrees (+ clockwise right, - counter-clockwise left).',
  },
  {
    label: 'robot.curve(radius_mm, angle_deg)',
    insertText: 'robot.curve(${1:250}, ${2:90})',
    detail: 'DriveBase.curve(radius, angle)',
    documentation: 'Drives an arc of given radius (mm) and sweep angle (deg).',
  },
  {
    label: 'robot.use_gyro(True)',
    insertText: 'robot.use_gyro(${1:True})',
    detail: 'DriveBase.use_gyro(bool)',
    documentation: 'Enables closed-loop IMU gyro heading stabilization during straight() and turn().',
  },
  {
    label: 'hub.imu.heading()',
    insertText: 'hub.imu.heading()',
    detail: 'PrimeHub.imu.heading() -> float',
    documentation: 'Returns continuous robot heading in degrees (+ clockwise).',
  },
  {
    label: 'hub.imu.reset_heading(0)',
    insertText: 'hub.imu.reset_heading(${1:0})',
    detail: 'PrimeHub.imu.reset_heading(angle)',
    documentation: 'Resets the current IMU heading reference angle.',
  },
  {
    label: 'wait(ms)',
    insertText: 'wait(${1:100})',
    detail: 'pybricks.tools.wait(time_ms)',
    documentation: 'Pauses script execution for the specified simulation milliseconds.',
  },
  {
    label: 'StopWatch()',
    insertText: 'StopWatch()',
    detail: 'pybricks.tools.StopWatch',
    documentation: 'High-precision stopwatch timer with time(), reset(), pause(), and resume().',
  },
];

let studioSetupDone = false;

export const MonacoPybricksEditor: React.FC = () => {
  const project = useProjectStore((s) => s.getActiveProject());
  const setActiveScript = useProjectStore((s) => s.setActiveScript);
  const updateScriptCode = useProjectStore((s) => s.updateScriptCode);
  const createScript = useProjectStore((s) => s.createScript);
  const deleteScript = useProjectStore((s) => s.deleteScript);
  const consoleLogs = useProjectStore((s) => s.consoleLogs);
  const clearConsoleLogs = useProjectStore((s) => s.clearConsoleLogs);

  const [showTemplatesMenu, setShowTemplatesMenu] = useState(false);
  const [newFilePrompt, setNewFilePrompt] = useState(false);
  const [newFileName, setNewFileName] = useState('');
  const [consoleHeightPx, setConsoleHeightPx] = useState(155);

  const editorRef = useRef<monaco.editor.IStandaloneCodeEditor | null>(null);
  const monacoRef = useRef<typeof monaco | null>(null);
  const consoleEndRef = useRef<HTMLDivElement | null>(null);

  const activeScript =
    project.scripts.find((s) => s.id === project.activeScriptId) || project.scripts[0];

  useEffect(() => {
    consoleEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [consoleLogs.length]);

  useEffect(() => {
    return pybricksRunner.onEditorErrorChange((line, message) => {
      const editor = editorRef.current;
      const m = monacoRef.current;
      if (!editor || !m) return;
      const model = editor.getModel();
      if (!model) return;

      if (line && message) {
        m.editor.setModelMarkers(model, 'pybricks-runtime', [
          {
            startLineNumber: line,
            startColumn: 1,
            endLineNumber: line,
            endColumn: model.getLineMaxColumn(Math.min(line, model.getLineCount())),
            message,
            severity: m.MarkerSeverity.Error,
          },
        ]);
      } else {
        m.editor.setModelMarkers(model, 'pybricks-runtime', []);
      }
    });
  }, []);

  const handleEditorMount: OnMount = (editor, m) => {
    editorRef.current = editor;
    monacoRef.current = m;

    if (!studioSetupDone) {
      studioSetupDone = true;

      m.editor.defineTheme('bricksim-studio-dark', {
        base: 'vs-dark',
        inherit: true,
        rules: [
          { token: 'keyword', foreground: '38bdf8', fontStyle: 'bold' },
          { token: 'string', foreground: 'fbbf24' },
          { token: 'number', foreground: '34d399' },
          { token: 'comment', foreground: '64748b', fontStyle: 'italic' },
        ],
        colors: {
          'editor.background': '#0d121c',
          'editor.lineHighlightBackground': '#172033',
          'editorLineNumber.foreground': '#475569',
          'editorLineNumber.activeForeground': '#f59e0b',
        },
      });

      m.languages.registerCompletionItemProvider('python', {
        provideCompletionItems: (model, position) => {
          const word = model.getWordUntilPosition(position);
          const range = {
            startLineNumber: position.lineNumber,
            endLineNumber: position.lineNumber,
            startColumn: word.startColumn,
            endColumn: word.endColumn,
          };

          return {
            suggestions: PYBRICKS_COMPLETIONS.map((item) => ({
              label: item.label,
              kind: m.languages.CompletionItemKind.Snippet,
              insertText: item.insertText,
              insertTextRules: m.languages.CompletionItemInsertTextRule.InsertAsSnippet,
              detail: item.detail,
              documentation: item.documentation,
              range,
            })),
          };
        },
      });
    }

    m.editor.setTheme('bricksim-studio-dark');
  };

  const handleCreateScriptSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newFileName.trim()) return;
    createScript(newFileName.trim());
    setNewFileName('');
    setNewFilePrompt(false);
  };

  const insertStarterSnippet = (kind: 'pid' | 'gyro-square' | 'forklift') => {
    setShowTemplatesMenu(false);
    const wd = project.robots[0]?.specs.wheelDiameterMm ?? 56;
    const at = project.robots[0]?.specs.axleTrackMm ?? 120;

    if (kind === 'pid') {
      createScript(
        'adaptive_pid.py',
        `from pybricks.hubs import PrimeHub
from pybricks.pupdevices import Motor, ColorSensor
from pybricks.parameters import Port, Direction, Color
from pybricks.robotics import DriveBase
from pybricks.tools import wait, StopWatch

hub = PrimeHub()
left = Motor(Port.A, Direction.COUNTERCLOCKWISE)
right = Motor(Port.B, Direction.CLOCKWISE)
sensor = ColorSensor(Port.E)
robot = DriveBase(left, right, wheel_diameter=${wd}, axle_track=${at})

# Drive out of black START arc onto the white/black line border
robot.use_gyro(True)
robot.straight(155)
robot.use_gyro(False)

KP, KI, KD = 1.45, 0.003, 0.52
integral, prev_err = 0.0, 0.0
watch = StopWatch()

while watch.time() < 6000:
    err = sensor.reflection() - 46
    integral = max(-200, min(200, integral + err))
    turn = KP * err + KI * integral + KD * (err - prev_err)
    prev_err = err
    robot.drive(155, turn)
    wait(10)

robot.stop()
`
      );
    } else if (kind === 'gyro-square') {
      createScript(
        'gyro_precision.py',
        `from pybricks.hubs import PrimeHub
from pybricks.pupdevices import Motor
from pybricks.parameters import Port, Direction, Color
from pybricks.robotics import DriveBase

hub = PrimeHub()
left = Motor(Port.A, Direction.COUNTERCLOCKWISE)
right = Motor(Port.B, Direction.CLOCKWISE)
robot = DriveBase(left, right, wheel_diameter=${wd}, axle_track=${at})
robot.use_gyro(True)

hub.light.on(Color.CYAN)
for _ in range(4):
    robot.straight(240)
    robot.turn(-90)
hub.speaker.beep(880, 150)
`
      );
    } else {
      createScript(
        'maca_and_aid.py',
        `from pybricks.hubs import PrimeHub
from pybricks.pupdevices import Motor
from pybricks.parameters import Port, Direction, Color
from pybricks.robotics import DriveBase
from pybricks.tools import wait

hub = PrimeHub()
left = Motor(Port.A, Direction.COUNTERCLOCKWISE)
right = Motor(Port.B, Direction.CLOCKWISE)
fork = Motor(Port.C)
robot = DriveBase(left, right, wheel_diameter=${wd}, axle_track=${at})
robot.use_gyro(True)

fork.run_target(400, 0)
robot.straight(480)
fork.run_angle(500, 50)
wait(250)
robot.straight(-220)
fork.run_angle(500, -50)
`
      );
    }
  };

  return (
    <div className="flex flex-col h-full bg-[#0d121c] border-l border-ide-border">
      {/* Script Tabs Bar */}
      <div className="flex items-center justify-between px-2 py-1 bg-ide-panel border-b border-ide-border gap-1">
        <div className="flex items-center gap-1 overflow-x-auto py-0.5 min-w-0">
          {project.scripts.map((s) => {
            const active = s.id === activeScript.id;
            return (
              <div
                key={s.id}
                onClick={() => setActiveScript(s.id)}
                className={`group flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-medium cursor-pointer transition-colors shrink-0 ${
                  active
                    ? 'bg-ide-surface text-amber-400 border border-amber-500/40'
                    : 'text-slate-400 hover:text-slate-200 hover:bg-ide-hover border border-transparent'
                }`}
              >
                <FileCode2 className="w-3.5 h-3.5 shrink-0 text-cyan-400" />
                <span>{s.name}</span>
                {project.scripts.length > 1 ? (
                  <button
                    type="button"
                    title="Delete Python file"
                    onClick={(ev) => {
                      ev.stopPropagation();
                      deleteScript(s.id);
                    }}
                    className="opacity-0 group-hover:opacity-100 hover:text-red-400 ml-0.5"
                  >
                    <X className="w-3 h-3" />
                  </button>
                ) : null}
              </div>
            );
          })}

          {newFilePrompt ? (
            <form onSubmit={handleCreateScriptSubmit} className="flex items-center gap-1 ml-1">
              <input
                type="text"
                autoFocus
                placeholder="run_2.py"
                value={newFileName}
                onChange={(e) => setNewFileName(e.target.value)}
                onBlur={() => {
                  if (!newFileName.trim()) setNewFilePrompt(false);
                }}
                className="w-24 px-1.5 py-0.5 text-xs rounded bg-ide-bg border border-cyan-500/60 text-slate-100 focus:outline-none"
              />
            </form>
          ) : (
            <button
              type="button"
              onClick={() => setNewFilePrompt(true)}
              title="New Python Script (.py)"
              className="p-1 rounded text-slate-400 hover:text-white hover:bg-ide-hover shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* Starter Snippets Dropdown */}
        <div className="relative shrink-0">
          <button
            type="button"
            onClick={() => setShowTemplatesMenu((v) => !v)}
            title="Insert Pybricks Starter Template"
            className="flex items-center gap-1 px-2 py-1 rounded text-[11px] font-medium bg-ide-surface hover:bg-ide-hover text-slate-300 border border-ide-border"
          >
            <BookOpen className="w-3.5 h-3.5 text-amber-400" />
            <span>Templates</span>
          </button>
          {showTemplatesMenu ? (
            <div className="absolute right-0 mt-1 w-56 rounded-lg bg-ide-panel border border-ide-border shadow-xl z-40 py-1 text-xs">
              <button
                type="button"
                onClick={() => insertStarterSnippet('pid')}
                className="w-full text-left px-3 py-2 hover:bg-ide-hover text-slate-200"
              >
                Official Mat PID Line Follower
              </button>
              <button
                type="button"
                onClick={() => insertStarterSnippet('gyro-square')}
                className="w-full text-left px-3 py-2 hover:bg-ide-hover text-slate-200"
              >
                Gyro Straight & 90° Square
              </button>
              <button
                type="button"
                onClick={() => insertStarterSnippet('forklift')}
                className="w-full text-left px-3 py-2 hover:bg-ide-hover text-slate-200"
              >
                Aid & Forklift Actuator Run
              </button>
            </div>
          ) : null}
        </div>
      </div>

      {/* Locally-Bundled Monaco Code Editor */}
      <div className="flex-1 min-h-0 relative">
        <Editor
          height="100%"
          language="python"
          theme="bricksim-studio-dark"
          path={activeScript.id}
          value={activeScript.code}
          onChange={(val) => updateScriptCode(activeScript.id, val ?? '')}
          onMount={handleEditorMount}
          options={{
            fontSize: 13,
            fontFamily: "'JetBrains Mono', 'Fira Code', monospace",
            minimap: { enabled: false },
            scrollBeyondLastLine: false,
            automaticLayout: true,
            tabSize: 4,
            insertSpaces: true,
            padding: { top: 10, bottom: 10 },
            lineNumbersMinChars: 3,
            suggestOnTriggerCharacters: true,
            smoothScrolling: true,
            cursorBlinking: 'smooth',
          }}
        />
      </div>

      {/* Resizable Python Console Output */}
      <div
        style={{ height: consoleHeightPx }}
        className="flex flex-col bg-[#080b11] border-t border-ide-border shrink-0"
      >
        <div
          onMouseDown={(ev) => {
            const startY = ev.clientY;
            const startH = consoleHeightPx;
            const onMove = (me: MouseEvent) => {
              const delta = startY - me.clientY;
              setConsoleHeightPx(Math.max(85, Math.min(340, startH + delta)));
            };
            const onUp = () => {
              window.removeEventListener('mousemove', onMove);
              window.removeEventListener('mouseup', onUp);
            };
            window.addEventListener('mousemove', onMove);
            window.addEventListener('mouseup', onUp);
          }}
          className="flex items-center justify-between px-3 py-1.5 bg-ide-panel border-b border-ide-border cursor-ns-resize"
        >
          <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            <Terminal className="w-3.5 h-3.5 text-emerald-400" />
            <span>Pybricks Terminal • Local Monaco + Pyodide Worker</span>
          </div>
          <button
            type="button"
            onClick={clearConsoleLogs}
            title="Clear Console"
            className="text-slate-500 hover:text-slate-200 p-0.5 rounded"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-3 py-2 font-mono text-xs space-y-1 select-text">
          {consoleLogs.map((entry) => (
            <div
              key={entry.id}
              className={`leading-relaxed break-words ${
                entry.level === 'stderr'
                  ? 'text-red-400'
                  : entry.level === 'system'
                  ? 'text-cyan-400'
                  : entry.level === 'info'
                  ? 'text-amber-300'
                  : 'text-slate-200'
              }`}
            >
              <span className="text-slate-600 mr-2">[{entry.timestamp}]</span>
              <span>{entry.text}</span>
            </div>
          ))}
          <div ref={consoleEndRef} />
        </div>
      </div>
    </div>
  );
};
