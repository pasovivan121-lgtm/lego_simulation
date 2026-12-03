import { CompetitionProject, RobotBuild, RunTelemetrySample, WaypointNode } from '../projects/types';
import { getAccessToken, isSupabaseConfigured } from '../lib/supabase';

export interface RouteSegmentLeg {
  fromLabel: string;
  toLabel: string;
  turnDeg: number;
  distanceMm: number;
  endHeadingDeg: number;
}

/**
 * Computes exact leg-by-leg turn angles (+CW, -CCW) and straight distances (mm)
 * in our field coordinate convention:
 * - X: 0..widthMm (East +X -> heading 0°)
 * - Z: 0..depthMm (North +Z -> heading -90°, South -Z -> heading +90°)
 */
export function computeWaypointKinematics(
  robot: RobotBuild,
  waypoints: WaypointNode[]
): RouteSegmentLeg[] {
  const legs: RouteSegmentLeg[] = [];
  let curX = robot.spawnPositionMm[0];
  let curZ = robot.spawnPositionMm[1];
  let curHeading = robot.spawnHeadingDeg;
  let prevLabel = `Launch (${curX}, ${curZ})`;

  for (let i = 0; i < waypoints.length; i++) {
    const wp = waypoints[i];
    const dx = wp.xMm - curX;
    const dz = wp.zMm - curZ;
    const dist = Math.hypot(dx, dz);
    if (dist < 2) continue;

    // Heading 0° = +dx, Heading +90° (CW) = -dz -> atan2(-dz, dx)
    const targetHeading = (Math.atan2(-dz, dx) * 180) / Math.PI;
    let deltaTurn = targetHeading - curHeading;
    while (deltaTurn > 180) deltaTurn -= 360;
    while (deltaTurn < -180) deltaTurn += 360;

    legs.push({
      fromLabel: prevLabel,
      toLabel: `${wp.label} (${wp.xMm}, ${wp.zMm})`,
      turnDeg: Math.round(deltaTurn * 10) / 10,
      distanceMm: Math.round(dist),
      endHeadingDeg: Math.round(targetHeading * 10) / 10,
    });

    curX = wp.xMm;
    curZ = wp.zMm;
    curHeading = targetHeading;
    prevLabel = `${wp.label} (${wp.xMm}, ${wp.zMm})`;
  }

  return legs;
}

export function generateDeterministicWaypointPython(
  robot: RobotBuild,
  waypoints: WaypointNode[]
): string {
  const legs = computeWaypointKinematics(robot, waypoints);
  const leftPart = robot.parts.find((p) => p.role === 'left-drive');
  const rightPart = robot.parts.find((p) => p.role === 'right-drive');
  const attPart = robot.parts.find((p) => p.role === 'attachment-motor');

  const leftPort = leftPart?.port ?? 'A';
  const leftDir = leftPart?.direction ?? 'COUNTERCLOCKWISE';
  const rightPort = rightPart?.port ?? 'B';
  const rightDir = rightPart?.direction ?? 'CLOCKWISE';
  const attPort = attPart?.port ?? 'C';

  const lines: string[] = [
    'from pybricks.hubs import PrimeHub',
    'from pybricks.pupdevices import Motor',
    'from pybricks.parameters import Port, Direction, Color',
    'from pybricks.robotics import DriveBase',
    'from pybricks.tools import wait',
    '',
    'hub = PrimeHub()',
    `left_motor = Motor(Port.${leftPort}, Direction.${leftDir})`,
    `right_motor = Motor(Port.${rightPort}, Direction.${rightDir})`,
    `attachment = Motor(Port.${attPort})`,
    `robot = DriveBase(left_motor, right_motor, wheel_diameter=${robot.specs.wheelDiameterMm}, axle_track=${robot.specs.axleTrackMm})`,
    'robot.settings(straight_speed=280, straight_acceleration=550, turn_rate=160, turn_acceleration=450)',
    'robot.use_gyro(True)',
    '',
    'hub.light.on(Color.CYAN)',
    'hub.speaker.beep(660, 100)',
    `print("Executing ${legs.length}-leg Waypoint Route...")`,
    '',
  ];

  legs.forEach((leg, idx) => {
    lines.push(`# Leg ${idx + 1}: ${leg.fromLabel} -> ${leg.toLabel}`);
    if (Math.abs(leg.turnDeg) >= 0.5) {
      lines.push(`robot.turn(${leg.turnDeg})`);
    }
    lines.push(`robot.straight(${leg.distanceMm})`);
    lines.push('wait(80)');
    lines.push('');
  });

  lines.push('robot.stop()');
  lines.push('hub.light.on(Color.GREEN)');
  lines.push('hub.speaker.beep(880, 180)');
  lines.push('print("Route complete! Final IMU heading:", round(hub.imu.heading(), 1))');

  return lines.join('\n');
}

function extractPythonCodeBlock(markdown: string): string | null {
  const match = markdown.match(/```(?:python|py)?\s*\n([\s\S]*?)```/i);
  return match ? match[1].trim() : null;
}

export type CopilotModel =
  | 'gemini-4-hydrogen'
  | 'gemini-4-argon'
  | 'gemini-4-carbon'
  | 'gemini-3.5-flash-lite';

/**
 * Calls our own serverless proxy. The Gemini key never leaves the server:
 * this sends only the signed-in user's Supabase access token.
 * Returns null when AI is unavailable (offline / signed out) so callers can
 * fall back to the deterministic local generator.
 */
async function callCopilot(params: {
  mode: 'route' | 'analyze';
  model: CopilotModel;
  systemInstruction: string;
  input: string;
}): Promise<string | null> {
  if (!isSupabaseConfigured) return null;
  const token = await getAccessToken();
  if (!token) return null;

  const response = await fetch('/api/ai-copilot', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify(params),
  });

  const payload = (await response.json().catch(() => ({}))) as { text?: string; error?: string };
  // No `/api` runtime (plain `vite dev`): fall back to local deterministic output.
  if (response.status === 404 || response.status === 501) return null;
  if (!response.ok) {
    throw new Error(payload.error || `AI service error (${response.status})`);
  }
  return typeof payload.text === 'string' ? payload.text : null;
}

export async function generateRouteWithGemini(params: {
  model: CopilotModel;
  project: CompetitionProject;
  robot: RobotBuild;
  userPrompt: string;
}): Promise<{ explanation: string; pythonCode: string }> {
  const { model, project, robot, userPrompt } = params;
  const fallbackCode = generateDeterministicWaypointPython(robot, project.waypoints);

  const legs = computeWaypointKinematics(robot, project.waypoints);
  const portSummary = robot.parts
    .filter((p) => p.port)
    .map((p) => `Port.${p.port}: ${p.name} (role=${p.role}, dir=${p.direction ?? 'CLOCKWISE'})`)
    .join('\n');

  const text = await callCopilot({
    mode: 'route',
    model,
    systemInstruction:
      'You are an expert FIRST LEGO League (FLL) and Robotics for Bulgaria Pybricks competition coach. ' +
      'Generate clean, deterministic, ready-to-run Pybricks v3 Python code for a LEGO SPIKE Prime robot. ' +
      'Always include a single ```python ... ``` code block using pybricks.hubs.PrimeHub, pybricks.pupdevices, pybricks.robotics.DriveBase, and robot.use_gyro(True). ' +
      'Heading convention: +angle in robot.turn(angle) is clockwise right, -angle is counter-clockwise left.',
    input: `Project: ${project.name} (${project.table.widthMm}x${project.table.depthMm} mm)
Robot Spawn: (${robot.spawnPositionMm[0]}, ${robot.spawnPositionMm[1]}) mm, Heading=${robot.spawnHeadingDeg} deg
DriveBase Specs: wheel_diameter=${robot.specs.wheelDiameterMm}, axle_track=${robot.specs.axleTrackMm}
Port Mapping:
${portSummary}

Computed Waypoint Legs:
${JSON.stringify(legs, null, 2)}

Mission Models on Field:
${project.missionModels.map((m) => `- ${m.name} at (${m.initialPositionMm[0]}, ${m.initialPositionMm[2]}) mm [${m.physicsMode}]`).join('\n')}

User Instructions: ${userPrompt || 'Drive smoothly through all waypoints and actuate attachments where helpful.'}

Provide a brief strategy summary followed by the complete \`\`\`python code block.`,
  });

  if (!text) {
    return {
      explanation:
        'Generated the exact kinematic Pybricks route locally. Sign in to a team to unlock AI mission synthesis on the server.',
      pythonCode: fallbackCode,
    };
  }

  return {
    explanation: text,
    pythonCode: extractPythonCodeBlock(text) ?? fallbackCode,
  };
}

export function summarizeRunTelemetry(samples: RunTelemetrySample[]): string {
  if (samples.length === 0) {
    return 'No run telemetry recorded yet (run a simulation first).';
  }
  const first = samples[0];
  const last = samples[samples.length - 1];
  const stallCount = samples.filter((s) => s.stalled).length;

  let zeroCrossings = 0;
  let minRefl = 100;
  let maxRefl = 0;
  for (let i = 0; i < samples.length; i++) {
    const r = samples[i].leftReflection;
    minRefl = Math.min(minRefl, r);
    maxRefl = Math.max(maxRefl, r);
    if (i > 0) {
      const prevErr = samples[i - 1].leftReflection - 50;
      const curErr = r - 50;
      if ((prevErr < 0 && curErr >= 0) || (prevErr >= 0 && curErr < 0)) {
        zeroCrossings++;
      }
    }
  }

  return [
    `Duration: ${first.t.toFixed(1)}s -> ${last.t.toFixed(1)}s (${samples.length} samples)`,
    `Start Pose: (${first.x}, ${first.z}) mm @ ${first.heading.toFixed(1)}°`,
    `End Pose: (${last.x}, ${last.z}) mm @ ${last.heading.toFixed(1)}°`,
    `Line Sensor Reflection Range: [${minRefl}%, ${maxRefl}%], 50%-Edge Crossings (Oscillations): ${zeroCrossings}`,
    `Detected Motor Stall Samples: ${stallCount}`,
  ].join('\n');
}

export async function analyzeRunWithGemini(params: {
  model: CopilotModel;
  code: string;
  samples: RunTelemetrySample[];
  userQuestion?: string;
}): Promise<{ analysisMarkdown: string; suggestedCode: string | null }> {
  const { model, code, samples, userQuestion } = params;
  const summary = summarizeRunTelemetry(samples);

  const text = await callCopilot({
    mode: 'analyze',
    model,
    systemInstruction:
      'You are a senior LEGO SPIKE Prime / Pybricks robotics control-systems engineer. ' +
      "Analyze the telemetry summary and Python script from the user's last simulation run. " +
      'Diagnose heading drift, PID line-follower oscillations, overshoots, or stalls, recommend specific Kp/Ki/Kd gains or motion fixes, and include an improved ```python ... ``` block if code changes help.',
    input: `Telemetry Summary:
${summary}

Sampled Trajectory Tail (last 15 points):
${JSON.stringify(samples.slice(-15))}

Active Python Script:
\`\`\`python
${code}
\`\`\`

User Question: ${userQuestion || 'Analyze this run and suggest PID / navigation improvements.'}`,
  });

  if (!text) {
    const stallSamples = samples.filter((s) => s.stalled).length;
    const localDiag = [
      '### Local Telemetry Diagnostic (offline)',
      summary,
      '',
      stallSamples > 3
        ? '- **Stall Warning:** Robot chassis stalled against a wall or static model. Reduce `straight()` distance by 15–25 mm or lower speed near obstacles.'
        : '- **Traction & Motion:** Zero major stalls detected.',
      '- **PID Tuning Tip:** If line-following oscillates across the black/white edge, reduce `KP` by ~20% (e.g., `1.35`) and increase `KD` to `0.55–0.70` to damp overshoot. Sign in to a team for full server-side AI analysis.',
    ].join('\n');
    return { analysisMarkdown: localDiag, suggestedCode: null };
  }

  return { analysisMarkdown: text, suggestedCode: extractPythonCodeBlock(text) };
}
