import React, { useEffect, useRef, useState } from 'react';
import { ClipboardList, Flag, Radio } from 'lucide-react';
import { MatchLogEntry } from '../projects/types';
import { sharedPhysics } from '../physics/sharedWorld';
import { useProjectStore } from '../projects/useProjectStore';

const fmt = (tSec: number) => {
  const total = Math.max(0, Math.round(tSec));
  const m = Math.floor(total / 60);
  const sec = total % 60;
  return `${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
};

/**
 * Live referee: polls the physics world for score events as they happen and
 * shows every mission / penalty with its timestamp.
 */
export const MatchLogPanel: React.FC = () => {
  const telemetry = useProjectStore((s) => s.telemetry);
  const [entries, setEntries] = useState<MatchLogEntry[]>([]);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const tick = () => setEntries([...sharedPhysics.getMatchLog()]);
    tick();
    const id = window.setInterval(tick, 250);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    listRef.current?.scrollTo({ top: 0 });
  }, [entries.length]);

  return (
    <div className="h-full overflow-y-auto bg-ide-panel text-slate-200 p-3 space-y-2">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-1.5">
          <ClipboardList className="w-4 h-4 text-emerald-400" />
          <h2 className="text-xs font-bold uppercase tracking-wide text-slate-100">Live Match Log</h2>
        </div>
        <span className="flex items-center gap-1 text-[10px] font-mono text-emerald-300">
          <Radio className="w-3 h-3 animate-pulse" /> {telemetry.score} pts
        </span>
      </div>

      <div className="grid grid-cols-3 gap-1.5 text-center">
        <div className="rounded-md bg-ide-bg border border-ide-border py-1">
          <div className="text-[9px] text-slate-500 uppercase">Clock</div>
          <div className="font-mono text-[13px] text-cyan-300">
            {fmt(telemetry.matchTimeRemainingSec)}
          </div>
        </div>
        <div className="rounded-md bg-ide-bg border border-ide-border py-1">
          <div className="text-[9px] text-slate-500 uppercase">Score</div>
          <div className="font-mono text-[13px] text-emerald-300">{telemetry.score}</div>
        </div>
        <div className="rounded-md bg-ide-bg border border-ide-border py-1">
          <div className="text-[9px] text-slate-500 uppercase">Penalty</div>
          <div className="font-mono text-[13px] text-red-300">
            {sharedPhysics.getLaunchPenalty() * -1}
          </div>
        </div>
      </div>

      {telemetry.activeRuleDescriptions.length > 0 ? (
        <div className="rounded-md border border-emerald-500/30 bg-emerald-500/5 px-2 py-1.5">
          <div className="text-[9px] uppercase text-emerald-400 mb-0.5">Scoring now</div>
          <ul className="space-y-0.5">
            {telemetry.activeRuleDescriptions.map((d) => (
              <li key={d} className="text-[10px] text-slate-300">
                • {d}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <div ref={listRef} className="space-y-1 max-h-[55vh] overflow-y-auto">
        {entries.length === 0 ? (
          <p className="text-[10px] text-slate-500 italic flex items-center gap-1">
            <Flag className="w-3 h-3" /> Press Run and the referee will log every mission and
            penalty live.
          </p>
        ) : null}
        {entries
          .slice()
          .reverse()
          .map((e) => (
            <div
              key={e.id}
              className={`flex items-start gap-1.5 rounded border px-1.5 py-1 ${
                e.points >= 0
                  ? 'border-emerald-500/25 bg-emerald-500/5'
                  : 'border-red-500/30 bg-red-500/10'
              }`}
            >
              <span className="font-mono text-[9px] text-slate-500 mt-0.5">[{fmt(e.tSec)}]</span>
              <span className="text-[10px] flex-1 leading-snug">{e.text}</span>
              <span
                className={`font-mono text-[10px] font-bold ${
                  e.points >= 0 ? 'text-emerald-300' : 'text-red-300'
                }`}
              >
                {e.points >= 0 ? '+' : ''}
                {e.points}
              </span>
            </div>
          ))}
      </div>
    </div>
  );
};
