# AGENTS.md — BrickSim Studio Engineering Rules

Strict architectural, performance, and safety rules for all AI coding agents working on this repository (`React + TypeScript + Vite + Three.js + Rapier3D + Pyodide + Monaco Editor + Supabase + IndexedDB`).

---

## 1. Golden Rule: Audit First, Never Rewrite Working Code
- Always inspect existing files before editing.
- If a feature already exists and works, **leave it untouched**. Keep diffs minimal and strictly scoped to the task.
- Never install new npm packages if the functionality already exists in the current stack.

## 2. Protected Files & Assets (DO NOT OVERWRITE)
- `/public/mats/robotics-bg-2026.jpg` — **NEVER** replace, regenerate, or procedurally draw over the competition mat.
- `supabase/schema.sql` — Do not alter RLS policies or RPCs unless explicitly requested.
- `.env` — Never commit, log, or expose secrets. Never put `GEMINI_API_KEY` or `service_role` in any `VITE_*` variable.

## 3. Competition Mat & Coordinates (STRICT)
- Keep `matUVToWorld(u, v, heightY = 0)` locked to `1400 × 700 mm` (`u ∈ [0,1]` left->right, `v ∈ [0,1]` top->bottom) with zero mirroring or 180° rotation.
- Preserve custom mat upload (`PNG/JPG` stored as raw `Blob` in IndexedDB / Supabase Storage).

## 4. 3D Models & Three.js Performance Hygiene
- **Binary / Compressed Only:** Never decompress `.glb`, `.gltf` (Draco), or binary `.stl` models into raw JSON, text vertex arrays, or exploded geometry in state, IndexedDB, or Git. Always load via `GLTFLoader` (`DRACOLoader`) or binary `STLLoader` from `ArrayBuffer` / `Blob URL`.
- **Never apply Draco or lossy compression on export:** `.glb` downloads use `GLTFExporter` `{ binary: true }`, `.stl` downloads use `STLExporter` `{ binary: true }` scaled ×1000 to millimetres, and user-uploaded models download as the exact stored binary `Blob` (original file) instead of being re-exported.
- **Zero GC Spikes in Render/Physics Loops:** Never allocate `new THREE.Vector3()`, `new THREE.Quaternion()`, or `new THREE.Matrix4()` inside `requestAnimationFrame` or Rapier3D step loops — reuse module-level scratch objects.
- **Memory Cleanup:** Always call `.dispose()` on dynamically created geometries, materials, textures, and `URL.createObjectURL()` handles on unmount.

## 5. Dual Hardware Modes (Strictly Isolated)
- **LEGO SPIKE Competition Mode:**
  - Authentic LEGO Technic parts (`8 mm` pitch) and SPIKE Prime hardware only.
  - Sensors strictly limited to **Dual Color Sensors + Built-in Hub Gyro (IMU)**. Never add Ultrasonic or Force sensors to LEGO Mode.
  - Preserve calibrated Robotics for Bulgaria 2026/2027 mission prop `(u, v)` positions and rotations.
- **DIY Electronics / Tinkercad Mode:**
  - Supports Tinkercad `.glb`/`.stl` binary imports, Arduino Uno/Nano, ESP8266, ESP32/ESP32-S3, DC/Servo/Stepper motors, HC-SR04, TCRT5000, TCS34725, MPU6050, VL53L0X/LiDAR, visual pin-mapping, MicroPython/Arduino runner, and Live Serial Monitor.
- **Strict workspace swap:** switching mode swaps the whole workspace (robot / Technic palette / Pybricks HUD / code runtime / export formats) and persists each mode's build separately in IndexedDB — a switch never deletes or overwrites the other mode's LEGO robot or Arduino/ESP build. `.io` export is LEGO-only.

## 6. Field Object Keyboard Controls
- Selected field objects move via Arrow keys (`5 mm` normal, `1 mm` with `Shift`, `Y`-rotation with `Ctrl + Left/Right` or `[` / `]`), locked to `Y = 0` and immediately synced to Rapier3D.
- Never capture arrow keys when focus is inside Monaco Editor, `<input>`, `<textarea>`, `<select>`, or any modal dialog.

## 7. Auth, Local-First & Key Architecture
- **Local-First:** App must always boot directly into Local Mode (IndexedDB) with zero login wall.
- **Supabase (`src/lib/supabase.ts`, `src/auth/AuthScreen.tsx`, `src/auth/useTeamStore.ts`, `src/ui/TopNavbar.tsx`):**
  - Accept both legacy JWT (`eyJ...`) and `sb_publishable_...` keys.
  - Never silently disable Sign In / Sign Up buttons; always render clear inline errors (`role="alert"`) and log full errors to `console.error`.
- **AI Copilot:** Keep all LLM calls server-side in `/api/ai-copilot.ts`.

## 8. Definition of Done (Mandatory Before Replying)
1. Run `npm run build` (`tsc -b && vite build`) and confirm **0 TypeScript errors** and **0 bundle errors**.
2. Confirm no new console errors or broken physics/UI states were introduced.
3. Report concisely: what files changed, why, and the exact build result.