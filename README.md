# BrickSim Studio V2 — Photorealistic 3D LEGO Robotics Simulator, CAD Builder & Pybricks IDE

A studio-grade in-browser **3D LEGO SPIKE Prime / Technic Robotics Simulator**, **Pre-Built Official Competition Arena**, **8 mm Snapping CAD Robot Builder**, and **Zero-Hang Local Pybricks (Python 3)** IDE built with **React 18, TypeScript, Vite, Tailwind CSS, Three.js (`@react-three/fiber` + `@react-three/drei`), Rapier3D (`@dimforge/rapier3d-compat`), locally-bundled Monaco Editor, Pyodide Web Workers, Zustand + IndexedDB, and Gemini 4 (`@google/genai`)**.

---

## V2 Studio Highlights

1. **Photorealistic Studio HDRI & PBR Rendering (`/src/scene`)**
   - `ACESFilmicToneMapping` (`toneMappingExposure = 1.1`), `PCFSoftShadowMap` (`2048×2048` with tuned bias), procedural Studio Softbox HDRI `<Environment>` + `<Lightformer>` reflections, and grounding `<ContactShadows>`.
   - **Vinyl Mat (`/mats/robotics-bg-2026.jpg`)**: Rendered at `anisotropy = 16`, `roughness = 0.42`, `metalness = 0.05` with subtle vinyl clearcoat sheen and paired 1:1 with the 2800 px offscreen optical `ColorSensor` canvas.
   - **Wooden Table Frame**: Beveled birch/pine plywood border walls (`1400×700×50 mm` for Robotics for Bulgaria; `2362×1143×77 mm` for FLL BIOGLOW).
   - **Detailed LEGO ABS Plastic Robot**: `MeshPhysicalMaterial` (`clearcoat: 1.0`, `clearcoatRoughness: 0.12`, `roughness: 0.22`) SPIKE Prime Hub with individual 5×5 glowing LED pixels, teal/white angular motors, 6-spoke wheels with matte rubber tread rings (`roughness: 0.88`), chrome steel caster ball, motorized front fork, and 2 front `ColorSensor`s projecting **visible glowing white LED light spots onto the mat**.

2. **Pre-Built Official Field: "Robotics for Bulgaria 2026/2027" (`1400×700 mm`)**
   - Ready immediately on launch with all **22 official props** across Zones 1–10 and live rule-accurate scoring:
     - **Zone 1 (Recycling Waste):** 3 randomized 6-petal flower tokens (Red, Green, Blue) sorted onto far-left squares without entering START (`+34 pts`).
     - **Zone 2 & 9 (Actors & Camera):** Translucent glossy tape roll ring with black marker "lens" + 3 wooden Jenga Actors (Blue, Red, Brown cube tops); rotating Camera toward the upper-right Theater Stage scores `+16 pts` (`+33 pts` with an Actor on Stage).
     - **Zone 3 (The Tree & Maca):** Two glossy metallic red 330 ml cans taped vertically + white cardboard platform + `31×23 mm` yellow Maca broth cube (`-40 pts` if Tree leaves outline, `+10 pts` Maca off tree, `+5 pts` returned to owner, `+10 pts` robot `40–60 mm` proximity).
     - **Zone 4 (Flower Pot):** Dual-layer yellow foam + dark-green scouring pad kitchen sponge (scouring side down).
     - **Zones 5 & 6 (Humanitarian Aid):** Hollow open-top white tapered SAP cup + 5 wooden cubes (`3` on field, `2` in START; `+5 pts` each up to `+25 pts`, `-10 pts` if contaminated).
     - **Zone 7 (Library Books):** 5 wooden Jenga blocks with crisp canvas-rendered Cyrillic letters **А, Б, В, Г, Д** (`2` on field, `3` in START).
     - **Zone 8 & 10 (Sharo & New Park):** Multi-part LEGO brick dog (`+20 pts` for looping around the Tree without entering START) & New Park no-go zone (`-10 pts` if robot enters).
   - Also includes **FIRST LEGO League (FLL) – BIOGLOW (`2362×1143 mm`, 2:30 timer)** and custom project workspaces.

3. **Zero-Hang Local Monaco + Pyodide Web Worker Pybricks IDE (`/src/pybricks`)**
   - Bundles `monaco-editor` and its Web Worker 100% locally via `loader.config({ monaco })` (zero CDN requests).
   - Executes real Python 3 inside a Web Worker synchronized via `SharedArrayBuffer` (`COOP: same-origin`, `COEP: credentialless`) with full `pybricks` API support.

---

## Quick Start

```bash
npm install
npm run dev
```
