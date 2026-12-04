import React, { useState } from 'react';
import {
  Camera,
  ChevronDown,
  ChevronUp,
  Compass,
  Eye,
  Gauge,
  MapPin,
  Navigation,
  Timer,
  Trophy,
} from 'lucide-react';
import { CameraViewMode, LegoColorName } from '../projects/types';
import { useProjectStore } from '../projects/useProjectStore';

const LEGO_COLOR_BADGES: Record<LegoColorName, { bg: string; text: string }> = {
  NONE: { bg: '#334155', text: '#cbd5e1' },
  BLACK: { bg: '#09090b', text: '#f8fafc' },
  WHITE: { bg: '#f8fafc', text: '#09090b' },
  RED: { bg: '#dc2626', text: '#ffffff' },
  GREEN: { bg: '#16a34a', text: '#ffffff' },
  BLUE: { bg: '#2563eb', text: '#ffffff' },
  YELLOW: { bg: '#facc15', text: '#09090b' },
};

function formatCountdown(sec: number): string {
  const mins = Math.floor(sec / 60);
  const rem = Math.floor(sec % 60);
  return `${mins}:${rem.toString().padStart(2, '0')}`;
}

export const TelemetryHudOverlay: React.FC = () => {
  const telemetry = useProjectStore((s) => s.telemetry);
  const cameraMode = useProjectStore((s) => s.cameraMode);
  const setCameraMode = useProjectStore((s) => s.setCameraMode);
  const waypointClickMode = useProjectStore((s) => s.waypointClickMode);
  const setWaypointClickMode = useProjectStore((s) => s.setWaypointClickMode);
  const updateTableConfig = useProjectStore((s) => s.updateTableConfig);
  const showGridOverlay = useProjectStore((s) => s.getActiveProject().table.showGridOverlay);
  const hardwareMode = useProjectStore((s) => s.hardwareMode);

  // LEGO SPIKE competition widgets (hub LED, motor ports, colour sensors, match
  // timer and mission score) are meaningless for an Arduino/ESP bench.
  const isLego = hardwareMode === 'lego';

  const [showScoreDetails, setShowScoreDetails] = useState(true);

  const colorSensorEntries = isLego ? Object.values(telemetry.colorSensors) : [];
  const activeMotors = isLego
    ? ['A', 'B', 'C', 'D'].map((p) => telemetry.motors[p]).filter(Boolean)
    : [];

  return (
    <>
      {/* TOP-LEFT OVERLAY: 4 Studio Camera Presets, Grid & Waypoint Tools */}
      <div className="absolute top-3 left-3 right-3 z-20 flex flex-wrap items-start justify-between gap-2 pointer-events-none">
        <div className="pointer-events-auto flex flex-wrap items-center gap-1 p-1 rounded-xl bg-ide-panel/90 backdrop-blur-md border border-ide-border shadow-xl">
          {(
            [
              ['orbit', '3D Studio', Camera],
              ['top-down', 'Top-Down', Compass],
              ['follow-robot', 'Follow Robot', Navigation],
              ['first-person', 'First-Person', Eye],
            ] as [
              CameraViewMode,
              string,
              React.ComponentType<{ className?: string }>,
            ][]
          ).map(([mode, label, Icon]) => (
            <button
              key={mode}
              type="button"
              onClick={() => setCameraMode(mode)}
              title={`Switch to ${label} camera`}
              className={`flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-all ${
                cameraMode === mode
                  ? 'bg-cyan-600 text-white shadow'
                  : 'text-slate-400 hover:text-slate-100 hover:bg-ide-hover'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{label}</span>
            </button>
          ))}

          <div className="h-4 w-px bg-ide-border mx-0.5" />

          <button
            type="button"
            onClick={() => updateTableConfig({ showGridOverlay: !showGridOverlay })}
            title="Toggle 100mm Calibration Grid Overlay"
            className={`px-2 py-1 rounded-lg text-[11px] font-semibold transition-colors ${
              showGridOverlay
                ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Grid
          </button>

          <button
            type="button"
            onClick={() => setWaypointClickMode(!waypointClickMode)}
            title="Click waypoints on the 3D mat for AI Route Code Generation"
            className={`flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold transition-colors ${
              waypointClickMode
                ? 'bg-amber-500 text-slate-950 font-bold'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <MapPin className="w-3.5 h-3.5" />
            <span>Waypoints</span>
          </button>
        </div>

        {/* TOP-RIGHT OVERLAY: Match Timer & Live Mission Scoreboard (LEGO only) */}
        {isLego ? (
        <div className="pointer-events-auto flex flex-col items-end gap-1.5">
          <div className="flex items-center gap-3 px-3.5 py-1.5 rounded-xl bg-ide-panel/95 backdrop-blur-md border border-ide-border shadow-xl">
            <div className="flex items-center gap-1.5" title="Competition Match Countdown Timer">
              <Timer
                className={`w-4 h-4 ${
                  telemetry.matchTimeRemainingSec <= 15
                    ? 'text-red-400 animate-pulse'
                    : 'text-cyan-400'
                }`}
              />
              <span className="font-mono font-bold text-sm text-slate-100">
                {formatCountdown(telemetry.matchTimeRemainingSec)}
              </span>
            </div>

            <div className="h-4 w-px bg-ide-border" />

            <button
              type="button"
              onClick={() => setShowScoreDetails((v) => !v)}
              title="Toggle Live Mission Score Breakdown"
              className="flex items-center gap-1.5"
            >
              <Trophy className="w-4 h-4 text-amber-400" />
              <span
                className={`font-mono font-extrabold text-sm ${
                  telemetry.score < 0 ? 'text-red-400' : 'text-amber-400'
                }`}
              >
                {telemetry.score} pts
              </span>
              {telemetry.activeRuleDescriptions.length > 0 ? (
                showScoreDetails ? (
                  <ChevronUp className="w-3.5 h-3.5 text-slate-400" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
                )
              ) : null}
            </button>
          </div>

          {showScoreDetails && telemetry.activeRuleDescriptions.length > 0 ? (
            <div className="flex flex-col items-end gap-1 max-w-xs">
              {telemetry.activeRuleDescriptions.map((desc, idx) => {
                const isPenalty = desc.includes('(-');
                return (
                  <div
                    key={idx}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold shadow backdrop-blur-md border ${
                      isPenalty
                        ? 'bg-red-950/90 border-red-500/50 text-red-200'
                        : 'bg-emerald-950/90 border-emerald-500/50 text-emerald-300'
                    }`}
                  >
                    {isPenalty ? '⚠ ' : '✓ '}
                    {desc}
                  </div>
                );
              })}
            </div>
          ) : null}
        </div>
        ) : null}
      </div>

      {/* BOTTOM OVERLAY: Live Robot Pose, IMU Gyro, Motors & Optical Color Sensors */}
      <div className="absolute bottom-3 left-3 right-3 z-20 flex flex-wrap items-end justify-between gap-2 pointer-events-none">
        {/* Pose + Motors */}
        <div className="pointer-events-auto flex flex-wrap items-center gap-2.5 px-3 py-1.5 rounded-xl bg-ide-panel/90 backdrop-blur-md border border-ide-border shadow-xl text-[11px] font-mono">
          <div className="flex items-center gap-1.5" title="Field Coordinates">
            {isLego ? (
              <span
                className="w-2.5 h-2.5 rounded-full border border-white/40"
                style={{
                  backgroundColor: telemetry.hubLightColor,
                  boxShadow: `0 0 8px ${telemetry.hubLightColor}`,
                }}
              />
            ) : null}
            <span className="text-slate-400">X,Z:</span>
            <span className="text-slate-100 font-bold">
              ({telemetry.robotXMm}, {telemetry.robotZMm}) mm
            </span>
          </div>

          <div className="flex items-center gap-1" title="PrimeHub built-in IMU gyro heading (hub.imu.heading())">
            <Compass className="w-3.5 h-3.5 text-amber-400" />
            <span className="text-amber-300 font-bold">{telemetry.headingDeg.toFixed(1)}°</span>
          </div>

          <div className="flex items-center gap-1" title="DriveBase odometry speed (mm/s)">
            <Gauge className="w-3.5 h-3.5 text-cyan-400" />
            <span className="text-cyan-300">{telemetry.linearSpeedMmPerSec} mm/s</span>
          </div>

          {activeMotors.length > 0 ? (
            <div className="flex items-center gap-2 pl-1 border-l border-ide-border">
              {activeMotors.map((m) => (
                <div key={m.port} className="flex items-center gap-0.5">
                  <span className="text-slate-400">{m.port}:</span>
                  <span className={m.stalled ? 'text-red-400 font-bold' : 'text-slate-200'}>
                    {Math.round(m.angleDeg)}°
                  </span>
                </div>
              ))}
            </div>
          ) : null}
        </div>

        {/* Live ColorSensor Optical Bars */}
        {colorSensorEntries.length > 0 ? (
          <div className="pointer-events-auto flex flex-wrap items-center gap-2.5 px-3 py-1.5 rounded-xl bg-ide-panel/90 backdrop-blur-md border border-ide-border shadow-xl text-[11px] font-mono">
            {colorSensorEntries.map((cs) => {
              const badge = LEGO_COLOR_BADGES[cs.color];
              return (
                <div key={cs.port} className="flex items-center gap-1.5">
                  <span className="text-slate-400 font-bold">CS.{cs.port}</span>
                  <div
                    className="w-14 h-2.5 rounded-full bg-slate-800 overflow-hidden border border-slate-700"
                    title={`Port ${cs.port} Reflection: ${cs.reflection}% | RGB(${cs.r},${cs.g},${cs.b})`}
                  >
                    <div
                      className="h-full bg-gradient-to-r from-cyan-500 to-amber-300 transition-all duration-75"
                      style={{ width: `${cs.reflection}%` }}
                    />
                  </div>
                  <span className="text-slate-200 w-7 text-right">{cs.reflection}%</span>
                  <span
                    className="px-1.5 py-0.2 rounded text-[10px] font-bold border border-white/20"
                    style={{ backgroundColor: badge.bg, color: badge.text }}
                  >
                    {cs.color}
                  </span>
                </div>
              );
            })}
          </div>
        ) : null}
      </div>
    </>
  );
};
