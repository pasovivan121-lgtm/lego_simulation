import React, { useEffect, useRef, useState } from 'react';
import { AlertTriangle, Check, Download, Loader2 } from 'lucide-react';
import { ProjectAsset, RobotBuild } from '../projects/types';
import {
  MODEL_FORMAT_LABELS,
  ModelFormat,
  downloadOriginalAsset,
  exportObjectAsGlb,
  exportObjectAsStl,
} from '../export/modelExporters';
import { exportRobotAsIo } from '../export/studioIoExporter';
import { getExportable } from '../export/sceneRegistry';

interface DownloadModelMenuProps {
  /** Registry key of the live Three.js model (`robot`, `mission:<id>`, `part:<id>`…). */
  targetKey: string;
  /** Clean filename base, e.g. `lego-spike-robot`. */
  fileBase: string;
  formats: ModelFormat[];
  /** Assembled LEGO robot, required for `.io`. */
  robot?: RobotBuild | null;
  /** Uploaded binary asset, enables the untouched original download. */
  asset?: ProjectAsset | null;
  label?: string;
  compact?: boolean;
  title?: string;
}

/**
 * Download Model menu: uncompressed `.glb`, binary millimetre `.stl`, BrickLink
 * Studio `.io` for LEGO robots, and the original uploaded bytes when available.
 */
export const DownloadModelMenu: React.FC<DownloadModelMenuProps> = ({
  targetKey,
  fileBase,
  formats,
  robot,
  asset,
  label,
  compact = false,
  title,
}) => {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<ModelFormat | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    window.addEventListener('mousedown', close);
    return () => window.removeEventListener('mousedown', close);
  }, [open]);

  const run = async (format: ModelFormat) => {
    setBusy(format);
    setError(null);
    setDone(null);
    try {
      let filename: string;
      if (format === 'io') {
        if (!robot) throw new Error('No LEGO robot to export');
        filename = await exportRobotAsIo(robot);
      } else if (format === 'original') {
        if (!asset) throw new Error('No uploaded model selected');
        filename = await downloadOriginalAsset(asset, fileBase);
      } else {
        const model = getExportable(targetKey);
        if (!model) {
          throw new Error('Model is not loaded in the 3D view yet');
        }
        filename =
          format === 'glb'
            ? await exportObjectAsGlb(model, fileBase)
            : exportObjectAsStl(model, fileBase);
      }
      setDone(filename);
      setOpen(false);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Export failed';
      console.error('[BrickSim] model export failed', err);
      setError(message);
    } finally {
      setBusy(null);
    }
  };

  const accessibleLabel = `Download ${label ?? 'model'}`;

  return (
    <div ref={rootRef} className="relative shrink-0">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        disabled={busy !== null}
        aria-label={accessibleLabel}
        title={title ?? 'Download this 3D model uncompressed'}
        className={`flex items-center gap-1 rounded-lg bg-ide-surface hover:bg-ide-hover text-slate-200 border border-ide-border font-semibold transition-colors ${
          compact ? 'p-1.5' : 'px-2 py-1.5 text-[11px]'
        }`}
      >
        {busy ? (
          <Loader2 className="w-3.5 h-3.5 animate-spin text-cyan-300" />
        ) : (
          <Download className="w-3.5 h-3.5 text-cyan-300" />
        )}
        {compact ? null : <span>{label ?? 'Download'}</span>}
      </button>

      {open ? (
        <div
          role="menu"
          className="absolute right-0 top-full mt-1 z-50 w-56 p-1 rounded-lg bg-ide-panel border border-ide-border shadow-2xl"
        >
          {formats.map((format) => (
            <button
              key={format}
              type="button"
              role="menuitem"
              onClick={() => void run(format)}
              className="w-full text-left px-2 py-1.5 rounded hover:bg-ide-hover text-[11px] font-semibold text-slate-200"
            >
              {MODEL_FORMAT_LABELS[format]}
            </button>
          ))}
        </div>
      ) : null}

      {done ? (
        <div className="absolute right-0 top-full mt-1 z-40 max-w-[220px] px-2 py-1 rounded bg-emerald-950/95 border border-emerald-500/60 text-emerald-200 text-[10px] font-mono truncate">
          <Check className="inline w-3 h-3 mr-1" />
          {done}
        </div>
      ) : null}

      {error ? (
        <div
          role="alert"
          className="absolute right-0 top-full mt-1 z-40 w-56 px-2 py-1 rounded bg-red-950/95 border border-red-500/60 text-red-200 text-[10px] leading-tight"
        >
          <AlertTriangle className="inline w-3 h-3 mr-1" />
          {error}
        </div>
      ) : null}
    </div>
  );
};
