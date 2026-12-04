import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, ThreeEvent, useFrame, useThree } from '@react-three/fiber';
import {
  ContactShadows,
  Environment,
  Grid,
  Html,
  Lightformer,
  Line,
  OrbitControls,
  RoundedBox,
  TransformControls,
} from '@react-three/drei';
import * as THREE from 'three';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import { sharedPhysics, sharedSampler } from '../physics/sharedWorld';

type AttachmentLiveMap = Record<
  string,
  { liftMm: number; gapMm: number; angleDeg: number; gateDeg: number; driving: boolean }
>;

// Stable empty reference so the zustand selector never returns a new object.
const EMPTY_ATTACHMENT_STATE: AttachmentLiveMap = {};
import { CompetitionProject, MissionModel } from '../projects/types';
import { useProjectStore } from '../projects/useProjectStore';
import { pybricksRunner } from '../pybricks/PybricksRunner';
import {
  fieldMmToSceneMeters,
  headingDegToThreeYawRad,
  MM_TO_M,
  sceneMetersToFieldMm,
} from './coordinates';
import { AttachmentMesh } from './AttachmentMesh';
import { ElectronicsScene } from './ElectronicsScene';
import { ExportableGroup } from '../export/ExportableGroup';
import { registerExportable, unregisterExportable } from '../export/sceneRegistry';
import { LegoPartMesh } from './LegoPartMesh';
import { MissionMeshItem } from './MissionMeshItem';
import { getBirchPlywoodTexture } from './pbrTextures';

interface SceneContentProps {
  project: CompetitionProject;
}

/**
 * Glowing mat-plane selection ring + live coordinate readout for the selected
 * prop. Reads the world transform every frame so it tracks physics exactly.
 */
const PropSelectionRing: React.FC<{
  active: boolean;
  radiusM: number;
  matOffsetY: number;
  xMm: number;
  zMm: number;
  rotYDeg: number;
}> = ({ active, radiusM, matOffsetY, xMm, zMm, rotYDeg }) => {
  if (!active) return null;

  return (
    <group position={[0, matOffsetY, 0]}>
      <mesh rotation={[-Math.PI * 0.5, 0, 0]} position={[0, 0.0018, 0]}>      
        <ringGeometry args={[radiusM, radiusM + 0.007, 48]} />
        <meshBasicMaterial
          color="#38bdf8"
          transparent
          opacity={0.9}
          side={THREE.DoubleSide}
          depthWrite={false}
        />
      </mesh>
      <mesh rotation={[-Math.PI * 0.5, 0, 0]} position={[0, 0.0016, 0]}>
        <ringGeometry args={[radiusM + 0.011, radiusM + 0.0125, 48]} />
        <meshBasicMaterial
          color="#f59e0b"
          transparent
          opacity={0.55}
          side={THREE.DoubleSide}
          depthWrite={false}
        />
      </mesh>
      <Html position={[0, 0.075, 0]} center distanceFactor={1.4}>
        <div className="px-1.5 py-0.5 rounded bg-slate-950/90 border border-cyan-400/60 text-cyan-100 font-mono text-[10px] whitespace-nowrap shadow">
          X {Math.round(xMm)} mm · Z {Math.round(zMm)} mm · Rot {Math.round(rotYDeg)}°
        </div>
      </Html>
    </group>
  );
};

const SceneContent: React.FC<SceneContentProps> = ({ project }) => {
  const { camera, gl } = useThree();
  const orbitRef = useRef<OrbitControlsImpl | null>(null);

  const workspaceMode = useProjectStore((s) => s.workspaceMode);
  const hardwareMode = useProjectStore((s) => s.hardwareMode);
  const cameraMode = useProjectStore((s) => s.cameraMode);
  const simState = useProjectStore((s) => s.simState);
  const simSpeed = useProjectStore((s) => s.simSpeed);
  const resetRobotNonce = useProjectStore((s) => s.resetRobotNonce);
  const resetFieldNonce = useProjectStore((s) => s.resetFieldNonce);
  const selectedMissionModelId = useProjectStore((s) => s.selectedMissionModelId);
  const selectMissionModel = useProjectStore((s) => s.selectMissionModel);
  const transformGizmoMode = useProjectStore((s) => s.transformGizmoMode);
  const updateMissionModel = useProjectStore((s) => s.updateMissionModel);
  const waypointClickMode = useProjectStore((s) => s.waypointClickMode);
  const addWaypoint = useProjectStore((s) => s.addWaypoint);
  const pathTrailMm = useProjectStore((s) => s.pathTrailMm);
  const hubLightColor = useProjectStore((s) => s.telemetry.hubLightColor);
  const attachmentLive = useProjectStore(
    (s) => s.telemetry.attachments ?? EMPTY_ATTACHMENT_STATE
  );
  const baseSetupMode = useProjectStore((s) => s.baseSetupMode);
  const setRobotSpawn = useProjectStore((s) => s.setRobotSpawn);
  const setOutsideStartBase = useProjectStore((s) => s.setOutsideStartBase);

  const [matTexture, setMatTexture] = useState<THREE.CanvasTexture | null>(null);
  const [draggingGizmo, setDraggingGizmo] = useState(false);

  const woodLongTex = useMemo(() => getBirchPlywoodTexture(5, 1), []);
  const woodShortTex = useMemo(() => getBirchPlywoodTexture(3, 1), []);

  const robotGroupRef = useRef<THREE.Group>(null);
  // Base Setup Mode: drag the robot inside the START base, commit on pointer up.
  const [dragPos, setDragPos] = useState<[number, number] | null>(null);
  const dragPosRef = useRef<[number, number] | null>(null);
  dragPosRef.current = dragPos;
  const leftWheelRef = useRef<THREE.Group>(null);
  const rightWheelRef = useRef<THREE.Group>(null);
  const forkArmRef = useRef<THREE.Group>(null);

  const missionGroupRefs = useRef<Record<string, THREE.Group | null>>({});
  const articulatedChildRefs = useRef<Record<string, THREE.Group | null>>({});
  const [selectedObject, setSelectedObject] = useState<THREE.Group | null>(null);

  // Live exports: the Download Model menu exports the exact objects rendered
  // here, never a rebuilt or re-compressed approximation.
  useEffect(() => {
    const robot = robotGroupRef.current;
    if (!robot) return;
    registerExportable('robot', robot);
    return () => unregisterExportable('robot', robot);
  }, []);

  useEffect(() => {
    const registered: [string, THREE.Object3D][] = [];
    for (const mm of project.missionModels) {
      const group = missionGroupRefs.current[mm.id];
      if (!group) continue;
      const key = `mission:${mm.id}`;
      registerExportable(key, group);
      registered.push([key, group]);
    }
    return () => registered.forEach(([key, group]) => unregisterExportable(key, group));
  }, [project.missionModels]);

  const lastHudPushMs = useRef(0);
  const lastSampleRecordMs = useRef(0);

  const activeRobot =
    project.robots.find((r) => r.id === project.activeRobotId) || project.robots[0];

  useEffect(() => {
    pybricksRunner.attachPhysicsWorld(sharedPhysics);
    pybricksRunner.initWorker();
    return () => {
      pybricksRunner.attachPhysicsWorld(null);
    };
  }, []);

  // Commit a base-staging drag once the mouse/finger is released.
  useEffect(() => {
    if (!dragPos) return;
    const commit = () => {
      const finalPos = dragPosRef.current;
      if (finalPos) {
        setRobotSpawn(
          [Math.round(finalPos[0]), Math.round(finalPos[1])],
          activeRobot.spawnHeadingDeg
        );
      }
      setDragPos(null);
    };
    window.addEventListener('pointerup', commit);
    window.addEventListener('pointercancel', commit);
    return () => {
      window.removeEventListener('pointerup', commit);
      window.removeEventListener('pointercancel', commit);
    };
  }, [dragPos, activeRobot.spawnHeadingDeg, setRobotSpawn]);

  // Live launch-penalty warning: does any robot corner leave the START arc?
  useEffect(() => {
    const halfW = Math.max(76, activeRobot.specs.chassisWidthMm * 0.5);
    const halfL = Math.max(88, activeRobot.specs.chassisLengthMm * 0.5);
    const h = THREE.MathUtils.degToRad(activeRobot.spawnHeadingDeg);
    const fx = Math.cos(h);
    const fz = -Math.sin(h);
    const rx = fz;
    const rz = -fx;
    const [bx, bz] = activeRobot.spawnPositionMm;
    const outside = [
      [-halfW, -halfL],
      [halfW, -halfL],
      [-halfW, halfL],
      [halfW, halfL],
    ].some(([lx, lz]) => {
      const x = bx + rx * lx + -fx * lz;
      const z = bz + rz * lx + -fz * lz;
      return Math.hypot(x, z) > 312;
    });
    setOutsideStartBase(outside);
  }, [activeRobot.spawnPositionMm, activeRobot.spawnHeadingDeg, activeRobot.specs, setOutsideStartBase]);

  const rebuildDepsKey = useMemo(() => {
    return JSON.stringify({
      projectId: project.id,
      table: {
        w: project.table.widthMm,
        d: project.table.depthMm,
        wh: project.table.wallHeightMm,
        wt: project.table.wallThicknessMm,
        fit: project.table.matFitMode,
        rot: project.table.matRotationDeg,
        mx: project.table.matMarginXMm,
        mz: project.table.matMarginZMm,
        matTail: project.table.matDataUrl?.slice(-48) ?? 'none',
      },
      missions: project.missionModels.map((m) => ({
        id: m.id,
        ip: m.initialPositionMm,
        ir: m.initialRotationDeg,
        dim: m.dimensionsMm,
        sc: m.scale,
        pm: m.physicsMode,
        ct: m.colliderType,
        mass: m.massGrams,
        fr: m.friction,
        re: m.restitution,
      })),
      zones: project.scoringZones,
      robotId: activeRobot.id,
      robotSpawn: activeRobot.spawnPositionMm,
      robotHeading: activeRobot.spawnHeadingDeg,
      robotPartsCount: activeRobot.parts.length,
      robotMass: activeRobot.specs.totalMassGrams,
      attachments: (project.attachments ?? []).map((a) => ({ ...a })),
      // A newly imported Tinkercad chassis needs a fresh Rapier3D collider.
      chassis: project.electronics?.chassis
        ? {
            id: project.electronics.chassis.assetId,
            scale: project.electronics.chassis.scalePct,
            offset: project.electronics.chassis.offsetMm,
            rot: project.electronics.chassis.rotationDeg,
            collider: project.electronics.chassis.collider,
            dims: project.electronics.chassis.dimensionsMm,
          }
        : null,
      resetFieldNonce,
    });
  }, [project, activeRobot, resetFieldNonce]);

  useEffect(() => {
    let cancelled = false;
    pybricksRunner.abortExecution();

    sharedPhysics.rebuildFromProject(project).then(() => {
      if (cancelled) return;
      const canvas = sharedSampler.getCanvas();
      if (canvas) {
        const tex = new THREE.CanvasTexture(canvas);
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.anisotropy = Math.min(16, gl.capabilities.getMaxAnisotropy());
        tex.minFilter = THREE.LinearMipmapLinearFilter;
        tex.magFilter = THREE.LinearFilter;
        tex.generateMipmaps = true;
        tex.needsUpdate = true;
        setMatTexture((prev) => {
          prev?.dispose();
          return tex;
        });
      }
      const snap = sharedPhysics.sampleTelemetry();
      useProjectStore.getState().pushTelemetry(snap);
      pybricksRunner.syncTelemetryToWorker(snap, activeRobot);
    });

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rebuildDepsKey, gl]);

  // Reset ONLY the robot back to Launch Base
  useEffect(() => {
    if (resetRobotNonce === 0 || !sharedPhysics.ready) return;
    pybricksRunner.abortExecution();
    sharedPhysics.spawnRobot(activeRobot);
    const snap = sharedPhysics.sampleTelemetry();
    useProjectStore.getState().pushTelemetry(snap);
    pybricksRunner.syncTelemetryToWorker(snap, activeRobot);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resetRobotNonce]);

  // Camera view presets: 3D Studio ('orbit'), Top-Down ('top-down'), Follow Robot ('follow-robot'), First-Person ('first-person')
  useEffect(() => {
    const dM = project.table.depthMm * MM_TO_M;
    const wM = project.table.widthMm * MM_TO_M;

    // Frame the entire mat (robot starts in the START base near a corner, so a
    // camera that only covers the middle of the field hides it completely).
    const persp = camera as THREE.PerspectiveCamera;
    const vFovRad = THREE.MathUtils.degToRad(persp.fov || 42);
    const aspect = Math.max(0.25, persp.aspect || 1);
    const hFovRad = 2 * Math.atan(Math.tan(vFovRad * 0.5) * aspect);
    const margin = 1.14;
    const fitDistWidth = (wM * 0.5 * margin) / Math.tan(hFovRad * 0.5);
    const fitDistDepth = (dM * 0.5 * margin) / Math.tan(vFovRad * 0.5);

    if (cameraMode === 'top-down') {
      camera.position.set(0, Math.max(fitDistWidth, fitDistDepth) * 1.02, 0.0001);
      camera.lookAt(0, 0, 0);
      if (orbitRef.current) {
        orbitRef.current.target.set(0, 0, 0);
        orbitRef.current.update();
      }
    } else if (cameraMode === 'orbit') {
      // 3D studio view: raised isometric angle, distance fitted to the field.
      const dist = Math.max(fitDistWidth, fitDistDepth) * 1.02;
      const elevation = THREE.MathUtils.degToRad(40);
      camera.position.set(0, Math.sin(elevation) * dist, Math.cos(elevation) * dist);
      camera.lookAt(0, 0, 0);
      if (orbitRef.current) {
        orbitRef.current.target.set(0, 0, 0);
        orbitRef.current.update();
      }
    }
  }, [cameraMode, camera, project.table.widthMm, project.table.depthMm]);

  useFrame((_, delta) => {
    if (!sharedPhysics.ready) return;

    const liveState = useProjectStore.getState();
    const isRunning = liveState.simState === 'running';
    sharedPhysics.stepFrame(delta, liveState.simSpeed, isRunning);

    const renderState = sharedPhysics.getRenderState();

    if (robotGroupRef.current && !dragPosRef.current) {
      robotGroupRef.current.position.set(...renderState.robotPosMeters);
      robotGroupRef.current.quaternion.set(...renderState.robotQuat);
    }
    if (leftWheelRef.current) {
      leftWheelRef.current.rotation.x = renderState.leftWheelAngleRad;
    }
    if (rightWheelRef.current) {
      rightWheelRef.current.rotation.x = renderState.rightWheelAngleRad;
    }
    if (forkArmRef.current) {
      forkArmRef.current.rotation.x = renderState.attachmentAngleRad;
    }

    // Follow Robot Camera (smooth isometric studio tracking)
    if (cameraMode === 'follow-robot') {
      const rPos = new THREE.Vector3(...renderState.robotPosMeters);
      const rQuat = new THREE.Quaternion(...renderState.robotQuat);
      const chaseOffset = new THREE.Vector3(0, 0.38, 0.42).applyQuaternion(rQuat);
      const lookAhead = new THREE.Vector3(0, 0.03, -0.14).applyQuaternion(rQuat).add(rPos);
      camera.position.lerp(rPos.clone().add(chaseOffset), 0.14);
      camera.lookAt(lookAhead);
    } else if (cameraMode === 'first-person') {
      // First-Person Hood / Sensor View
      const rPos = new THREE.Vector3(...renderState.robotPosMeters);
      const rQuat = new THREE.Quaternion(...renderState.robotQuat);
      const camOffset = new THREE.Vector3(0, 0.095, -0.035).applyQuaternion(rQuat);
      const lookTarget = new THREE.Vector3(0, 0.02, -0.45).applyQuaternion(rQuat).add(rPos);
      camera.position.lerp(rPos.clone().add(camOffset), 0.35);
      camera.lookAt(lookTarget);
    }

    for (const mm of project.missionModels) {
      if (draggingGizmo && mm.id === selectedMissionModelId) continue;
      const tf = renderState.missionTransforms[mm.id];
      const grp = missionGroupRefs.current[mm.id];
      if (tf && grp) {
        grp.position.set(...tf.positionMeters);
        grp.quaternion.set(...tf.quaternion);
      }
      if (tf?.articulatedChildPos && tf?.articulatedChildQuat && grp) {
        const childGrp = articulatedChildRefs.current[mm.id];
        if (childGrp) {
          const basePos = new THREE.Vector3(...tf.positionMeters);
          const baseQuatInv = new THREE.Quaternion(...tf.quaternion).invert();
          const relPos = new THREE.Vector3(...tf.articulatedChildPos)
            .sub(basePos)
            .applyQuaternion(baseQuatInv);
          const relQuat = baseQuatInv
            .clone()
            .multiply(new THREE.Quaternion(...tf.articulatedChildQuat));
          childGrp.position.copy(relPos);
          childGrp.quaternion.copy(relQuat);
        }
      }
    }

    const snap = sharedPhysics.sampleTelemetry();
    pybricksRunner.syncTelemetryToWorker(snap, activeRobot);

    const nowMs = performance.now();
    if (nowMs - lastHudPushMs.current >= 50) {
      lastHudPushMs.current = nowMs;
      useProjectStore.getState().pushTelemetry(snap);
    }

    if (isRunning && nowMs - lastSampleRecordMs.current >= 100) {
      lastSampleRecordMs.current = nowMs;
      const csPorts = Object.values(snap.colorSensors);
      useProjectStore.getState().recordRunSample({
        t: snap.timestampSec,
        x: snap.robotXMm,
        z: snap.robotZMm,
        heading: snap.headingDeg,
        leftSpeed: snap.motors.A?.speedDegPerSec ?? 0,
        rightSpeed: snap.motors.B?.speedDegPerSec ?? 0,
        leftReflection: csPorts[0]?.reflection ?? 50,
        rightReflection: csPorts[1]?.reflection ?? 50,
        stalled: Boolean(snap.motors.A?.stalled || snap.motors.B?.stalled),
      });
    }
  });

  const tableW = project.table.widthMm * MM_TO_M;
  const tableD = project.table.depthMm * MM_TO_M;
  const wallH = project.table.wallHeightMm * MM_TO_M;
  const wallT = project.table.wallThicknessMm * MM_TO_M;

  const handleMatPointerMove = (ev: ThreeEvent<PointerEvent>) => {
    if (!dragPosRef.current) return;
    const [fx, , fz] = sceneMetersToFieldMm(
      ev.point.x,
      ev.point.y,
      ev.point.z,
      project.table.widthMm,
      project.table.depthMm
    );
    // Keep the whole footprint inside the START arc (radius 312 mm).
    const r = Math.hypot(fx, fz);
    const scale = r > 300 ? 300 / r : 1;
    setDragPos([
      Math.max(10, Math.min(project.table.widthMm - 10, fx * scale)),
      Math.max(10, Math.min(project.table.depthMm - 10, fz * scale)),
    ]);
  };

  const handleMatClick = (ev: ThreeEvent<MouseEvent>) => {
    if (waypointClickMode) {
      ev.stopPropagation();
      const [fx, , fz] = sceneMetersToFieldMm(
        ev.point.x,
        ev.point.y,
        ev.point.z,
        project.table.widthMm,
        project.table.depthMm
      );
      addWaypoint(
        Math.max(0, Math.min(project.table.widthMm, fx)),
        Math.max(0, Math.min(project.table.depthMm, fz))
      );
      return;
    }

    if (workspaceMode === 'mission-editor') {
      selectMissionModel(null);
    }
  };

  const trailPoints = useMemo(() => {
    if (pathTrailMm.length < 2) return null;
    return pathTrailMm.map(([xMm, zMm]) =>
      fieldMmToSceneMeters(xMm, 2.5, zMm, project.table.widthMm, project.table.depthMm)
    );
  }, [pathTrailMm, project.table.widthMm, project.table.depthMm]);

  const waypointLinePoints = useMemo(() => {
    if (project.waypoints.length === 0) return null;
    const pts: [number, number, number][] = [
      fieldMmToSceneMeters(
        activeRobot.spawnPositionMm[0],
        4,
        activeRobot.spawnPositionMm[1],
        project.table.widthMm,
        project.table.depthMm
      ),
    ];
    for (const wp of project.waypoints) {
      pts.push(
        fieldMmToSceneMeters(wp.xMm, 4, wp.zMm, project.table.widthMm, project.table.depthMm)
      );
    }
    return pts;
  }, [project.waypoints, activeRobot.spawnPositionMm, project.table.widthMm, project.table.depthMm]);

  const selectedModel: MissionModel | undefined = project.missionModels.find(
    (m) => m.id === selectedMissionModelId
  );

  // Arrow-key nudges change the project state: mirror every change into the
  // Rapier3D rigid body immediately (velocities zeroed, body woken).
  const selectedPoseKey = selectedModel
    ? `${selectedModel.positionMm.join(',')}|${selectedModel.rotationDeg.join(',')}`
    : '';
  useEffect(() => {
    if (!selectedModel || !sharedPhysics.ready) return;
    sharedPhysics.repositionMissionModel(
      selectedModel.id,
      selectedModel.positionMm,
      selectedModel.rotationDeg
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedPoseKey]);

  useEffect(() => {
    if (selectedMissionModelId) {
      setSelectedObject(missionGroupRefs.current[selectedMissionModelId] ?? null);
    } else {
      setSelectedObject(null);
    }
  }, [selectedMissionModelId, project.missionModels]);

  return (
    <>
      <color attach="background" args={['#0c111b']} />
      <fog attach="fog" args={['#0c111b', 3.8, 9.5]} />

      {/* Procedural Studio Softbox HDRI Environment (Zero external network fetch, instant clearcoat reflections!) */}
      <Environment resolution={512} frames={1}>
        <color attach="background" args={['#111827']} />
        {/* Main Overhead Studio Softbox */}
        <Lightformer
          form="rect"
          intensity={2.4}
          color="#f8fafc"
          position={[0, 3.2, 0]}
          rotation={[Math.PI * 0.5, 0, 0]}
          scale={[3.4, 1.8, 1]}
        />
        {/* Warm Key Rim Softbox */}
        <Lightformer
          form="rect"
          intensity={1.5}
          color="#fef3c7"
          position={[2.4, 1.8, 1.6]}
          target={[0, 0, 0]}
          scale={[2.0, 1.2, 1]}
        />
        {/* Cool Cyan Fill Softbox */}
        <Lightformer
          form="rect"
          intensity={1.2}
          color="#e0f2fe"
          position={[-2.4, 1.6, -1.4]}
          target={[0, 0, 0]}
          scale={[2.0, 1.2, 1]}
        />
      </Environment>

      {/* Studio Key Directional Light with 2048x2048 PCFSoftShadowMap & Tuned Bias */}
      <directionalLight
        position={[1.35, 2.65, 1.45]}
        intensity={1.55}
        color="#fffbeb"
        castShadow
        shadow-mapSize-width={2048}
        shadow-mapSize-height={2048}
        shadow-bias={-0.00025}
        shadow-normalBias={0.012}
        shadow-camera-near={0.2}
        shadow-camera-far={7.5}
        shadow-camera-left={-1.55}
        shadow-camera-right={1.55}
        shadow-camera-top={1.1}
        shadow-camera-bottom={-1.1}
      />
      <hemisphereLight args={['#f1f5f9', '#1e293b', 0.42]} />

      {/* Grounding Studio Contact Shadows */}
      <ContactShadows
        position={[0, 0.0009, 0]}
        opacity={0.34}
        scale={Math.max(tableW, tableD) * 1.35}
        blur={1.9}
        far={0.28}
        resolution={512}
        frames={1}
        color="#020617"
      />

      <OrbitControls
        ref={orbitRef}
        makeDefault
        enabled={
          !draggingGizmo && cameraMode !== 'first-person' && cameraMode !== 'follow-robot'
        }
        enableRotate={cameraMode !== 'top-down'}
        enableDamping
        dampingFactor={0.08}
        maxPolarAngle={Math.PI * 0.485}
        minDistance={0.18}
        maxDistance={4.8}
      />

      {/* Studio Floor Backdrop Grid */}
      <mesh rotation={[-Math.PI * 0.5, 0, 0]} position={[0, -0.055, 0]} receiveShadow>
        <planeGeometry args={[12, 12]} />
        <meshStandardMaterial color="#0b0f18" roughness={0.92} metalness={0.08} />
      </mesh>

      {/* Competition Table Frame, Birch Plywood Walls & Printed Vinyl Mat */}
      <group>
        {/* Brushed Dark Aluminum Under-Chassis Support Table */}
        <RoundedBox
          args={[tableW + wallT * 2.2, 0.042, tableD + wallT * 2.2]}
          radius={0.004}
          position={[0, -0.022, 0]}
          receiveShadow
        >
          <meshStandardMaterial color="#1e293b" roughness={0.55} metalness={0.45} />
        </RoundedBox>

        {/* Printed Competition Vinyl Mat (roughness=0.42, metalness=0.05, anisotropy=16) */}
        <mesh
          rotation={[-Math.PI * 0.5, 0, 0]}
          position={[0, 0.0005, 0]}
          receiveShadow
          onClick={handleMatClick}
          onPointerMove={handleMatPointerMove}
        >
          <planeGeometry args={[tableW, tableD]} />
          {matTexture ? (
            <meshPhysicalMaterial
              map={matTexture}
              roughness={0.42}
              metalness={0.05}
              clearcoat={0.16}
              clearcoatRoughness={0.42}
              envMapIntensity={0.65}
            />
          ) : (
            <meshStandardMaterial color="#f8fafc" roughness={0.5} />
          )}
        </mesh>

        {/* 4 Beveled Birch/Pine Plywood Border Walls */}
        {/* North Wall */}
        <RoundedBox
          args={[tableW + wallT * 2, wallH, wallT]}
          radius={0.0022}
          smoothness={3}
          position={[0, wallH * 0.5, -(tableD * 0.5 + wallT * 0.5)]}
          castShadow
          receiveShadow
        >
          <meshStandardMaterial
            map={woodLongTex}
            color="#e7cda3"
            roughness={0.58}
            metalness={0.02}
          />
        </RoundedBox>
        {/* South Wall */}
        <RoundedBox
          args={[tableW + wallT * 2, wallH, wallT]}
          radius={0.0022}
          smoothness={3}
          position={[0, wallH * 0.5, tableD * 0.5 + wallT * 0.5]}
          castShadow
          receiveShadow
        >
          <meshStandardMaterial
            map={woodLongTex}
            color="#e7cda3"
            roughness={0.58}
            metalness={0.02}
          />
        </RoundedBox>
        {/* West Wall */}
        <RoundedBox
          args={[wallT, wallH, tableD]}
          radius={0.0022}
          smoothness={3}
          position={[-(tableW * 0.5 + wallT * 0.5), wallH * 0.5, 0]}
          castShadow
          receiveShadow
        >
          <meshStandardMaterial
            map={woodShortTex}
            color="#e7cda3"
            roughness={0.58}
            metalness={0.02}
          />
        </RoundedBox>
        {/* East Wall */}
        <RoundedBox
          args={[wallT, wallH, tableD]}
          radius={0.0022}
          smoothness={3}
          position={[tableW * 0.5 + wallT * 0.5, wallH * 0.5, 0]}
          castShadow
          receiveShadow
        >
          <meshStandardMaterial
            map={woodShortTex}
            color="#e7cda3"
            roughness={0.58}
            metalness={0.02}
          />
        </RoundedBox>
      </group>

      {/* Optional Millimeter Grid Overlay */}
      {project.table.showGridOverlay ? (
        <Grid
          position={[0, 0.0016, 0]}
          args={[tableW, tableD]}
          cellSize={project.table.gridStepMm * MM_TO_M}
          cellThickness={0.7}
          cellColor="#38bdf8"
          sectionSize={project.table.gridStepMm * 5 * MM_TO_M}
          sectionThickness={1.2}
          sectionColor="#f59e0b"
          fadeDistance={6}
        />
      ) : null}

      {/* Trigger Scoring Zones Overlay (visible in Mission Editor mode so printed vinyl stays 100% clean in Simulator mode!) */}
      {workspaceMode === 'mission-editor'
        ? project.scoringZones.map((zone) => {
            const [zx, , zz] = fieldMmToSceneMeters(
              zone.centerMm[0],
              0,
              zone.centerMm[1],
              project.table.widthMm,
              project.table.depthMm
            );
            const zw = zone.sizeMm[0] * MM_TO_M;
            const zd = zone.sizeMm[1] * MM_TO_M;
            return (
              <group key={zone.id} position={[zx, 0.002, zz]}>
                <mesh rotation={[-Math.PI * 0.5, 0, 0]}>
                  {zone.shape === 'circle' ? (
                    <circleGeometry args={[zw * 0.5, 36]} />
                  ) : (
                    <planeGeometry args={[zw, zd]} />
                  )}
                  <meshBasicMaterial
                    color={zone.color}
                    transparent
                    opacity={0.25}
                    depthWrite={false}
                  />
                </mesh>
              </group>
            );
          })
        : null}

      {/* 3D Mission Models */}
      {project.missionModels.map((mm) => {
        const [ix, iy, iz] = fieldMmToSceneMeters(
          mm.initialPositionMm[0],
          mm.initialPositionMm[1],
          mm.initialPositionMm[2],
          project.table.widthMm,
          project.table.depthMm
        );
        const asset = mm.assetId ? project.assets[mm.assetId] : undefined;
        return (
          <group
            key={mm.id}
            ref={(el) => {
              missionGroupRefs.current[mm.id] = el;
            }}
            position={[ix, iy, iz]}
            rotation={[
              THREE.MathUtils.degToRad(mm.initialRotationDeg[0]),
              THREE.MathUtils.degToRad(mm.initialRotationDeg[1]),
              THREE.MathUtils.degToRad(mm.initialRotationDeg[2]),
            ]}
          >
            <MissionMeshItem
              model={mm}
              asset={asset}
              selected={mm.id === selectedMissionModelId}
              onArticulatedGroupRef={(val) => {
                articulatedChildRefs.current[mm.id] = val;
              }}
              onSelect={() => selectMissionModel(mm.id)}
            />
            <PropSelectionRing
              active={mm.id === selectedMissionModelId}
              radiusM={Math.max(
                0.032,
                Math.max(mm.dimensionsMm[0], mm.dimensionsMm[2]) * mm.scale * MM_TO_M * 0.62
              )}
              matOffsetY={-mm.positionMm[1] * MM_TO_M + 0.001}
              xMm={mm.positionMm[0]}
              zMm={mm.positionMm[2]}
              rotYDeg={mm.rotationDeg[1]}
            />
          </group>
        );
      })}

      {/* TransformControls Gizmo for Mission Editor */}
      {workspaceMode === 'mission-editor' &&
      selectedModel &&
      !selectedModel.locked &&
      selectedObject ? (
        <TransformControls
          object={selectedObject}
          mode={transformGizmoMode}
          onMouseDown={() => setDraggingGizmo(true)}
          onMouseUp={() => {
            setDraggingGizmo(false);
            const obj = selectedObject;
            if (!obj || !selectedModel) return;
            const [fx, fy, fz] = sceneMetersToFieldMm(
              obj.position.x,
              obj.position.y,
              obj.position.z,
              project.table.widthMm,
              project.table.depthMm
            );
            const clampedPos: [number, number, number] = [
              Math.round(Math.max(10, Math.min(project.table.widthMm - 10, fx))),
              Math.max(0, Math.round(fy)),
              Math.round(Math.max(10, Math.min(project.table.depthMm - 10, fz))),
            ];
            const rotDeg: [number, number, number] = [
              Math.round(THREE.MathUtils.radToDeg(obj.rotation.x)),
              Math.round(THREE.MathUtils.radToDeg(obj.rotation.y)),
              Math.round(THREE.MathUtils.radToDeg(obj.rotation.z)),
            ];
            updateMissionModel(selectedModel.id, {
              positionMm: clampedPos,
              initialPositionMm: clampedPos,
              rotationDeg: rotDeg,
              initialRotationDeg: rotDeg,
            });
          }}
        />
      ) : null}

      {/* Live 3D Robot Path Trail */}
      {trailPoints ? (
        <Line points={trailPoints} color="#22d3ee" lineWidth={2.5} transparent opacity={0.85} />
      ) : null}

      {/* AI Copilot Waypoint Flags */}
      {waypointLinePoints ? (
        <Line
          points={waypointLinePoints}
          color="#f59e0b"
          lineWidth={2.5}
          dashed
          dashSize={0.03}
          gapSize={0.015}
        />
      ) : null}

      {project.waypoints.map((wp, idx) => {
        const [wx, , wz] = fieldMmToSceneMeters(
          wp.xMm,
          0,
          wp.zMm,
          project.table.widthMm,
          project.table.depthMm
        );
        return (
          <group key={wp.id} position={[wx, 0, wz]}>
            <mesh position={[0, 0.035, 0]}>
              <cylinderGeometry args={[0.0025, 0.0025, 0.07, 12]} />
              <meshStandardMaterial color="#f59e0b" />
            </mesh>
            <mesh position={[0, 0.07, 0]}>
              <sphereGeometry args={[0.01, 16, 16]} />
              <meshStandardMaterial color="#f59e0b" emissive="#f59e0b" emissiveIntensity={0.8} />
            </mesh>
            <Html position={[0, 0.095, 0]} center>
              <div className="px-1.5 py-0.5 rounded bg-amber-500 text-slate-950 font-mono font-bold text-[10px] whitespace-nowrap shadow">
                #{idx + 1} ({wp.xMm},{wp.zMm})
              </div>
            </Html>
          </group>
        );
      })}

      {/* Photorealistic 3D SPIKE Prime Robot Assembly */}
      <group
        ref={robotGroupRef}
        position={
          dragPos
            ? fieldMmToSceneMeters(
                dragPos[0],
                2,
                dragPos[1],
                project.table.widthMm,
                project.table.depthMm
              )
            : fieldMmToSceneMeters(
                activeRobot.spawnPositionMm[0],
                2,
                activeRobot.spawnPositionMm[1],
                project.table.widthMm,
                project.table.depthMm
              )
        }
        rotation={[0, headingDegToThreeYawRad(activeRobot.spawnHeadingDeg), 0]}
        onPointerDown={(e) => {
          if (!baseSetupMode || simState === 'running') return;
          e.stopPropagation();
          setDragPos([...activeRobot.spawnPositionMm]);
        }}
        onPointerMove={handleMatPointerMove}
      >
        {/* LEGO SPIKE robot assembly — hidden while the DIY workbench is active */}
        {hardwareMode === 'lego'
          ? activeRobot.parts.map((part) => {
          const px = part.positionMm[0] * MM_TO_M;
          const py = part.positionMm[1] * MM_TO_M;
          const pz = part.positionMm[2] * MM_TO_M;
          const rx = THREE.MathUtils.degToRad(part.rotationDeg[0]);
          const ry = THREE.MathUtils.degToRad(part.rotationDeg[1]);
          const rz = THREE.MathUtils.degToRad(part.rotationDeg[2]);
          const asset = part.assetId ? project.assets[part.assetId] : undefined;

          const isLeftWheel =
            (part.catalogId === 'wheel-56mm' || part.catalogId === 'wheel-88mm') &&
            part.positionMm[0] < 0;
          const isRightWheel =
            (part.catalogId === 'wheel-56mm' || part.catalogId === 'wheel-88mm') &&
            part.positionMm[0] >= 0;
          if (isLeftWheel) {
            return (
              <group key={part.id} position={[px, py, pz]} rotation={[rx, ry, rz]}>
                <group ref={leftWheelRef}>
                  <LegoPartMesh catalogId={part.catalogId} color={part.color} />
                </group>
              </group>
            );
          }

          if (isRightWheel) {
            return (
              <group key={part.id} position={[px, py, pz]} rotation={[rx, ry, rz]}>
                <group ref={rightWheelRef}>
                  <LegoPartMesh catalogId={part.catalogId} color={part.color} />
                </group>
              </group>
            );
          }

          return (
            <group key={part.id} position={[px, py, pz]} rotation={[rx, ry, rz]}>
              <LegoPartMesh
                catalogId={part.catalogId}
                color={part.color}
                hubLightColor={hubLightColor}
                asset={asset}
                showProjectedSpot={part.catalogId === 'color-sensor'}
                sensorHeightMm={part.positionMm[1]}
              />
            </group>
          );
        })
          : null}

        {/* DIY ELECTRONICS BENCH: imported chassis, microcontroller board, parts & wires */}
        {hardwareMode === 'diy' && project.electronics ? (
          <ElectronicsScene
            config={project.electronics}
            assets={project.assets}
            axleTrackMm={activeRobot.specs.axleTrackMm}
          />
        ) : null}

        {/* MODULAR ATTACHMENTS (LEGO-only accessories) */}
        {hardwareMode === 'lego'
          ? (project.attachments ?? [])
              .filter((a) => a.enabled)
              .map((att) => (
                <ExportableGroup key={att.id} exportKey={`attachment:${att.id}`}>
                  <AttachmentMesh
                    cfg={att}
                    state={attachmentLive[att.id]}
                    asset={att.assetId ? project.assets[att.assetId] : undefined}
                  />
                </ExportableGroup>
              ))
          : null}
      </group>
    </>
  );
};

export const SimulationViewport: React.FC = () => {
  const project = useProjectStore((s) => s.getActiveProject());

  return (
    <div className="w-full h-full relative bg-[#0c111b]">
      <Canvas
        shadows={{ type: THREE.PCFSoftShadowMap }}
        dpr={[1, 2]}
        gl={{
          antialias: true,
          toneMapping: THREE.ACESFilmicToneMapping,
          toneMappingExposure: 1.1,
          powerPreference: 'high-performance',
        }}
        camera={{ position: [0, 0.92, 0.82], fov: 42, near: 0.015, far: 18 }}
      >
        <SceneContent project={project} />
      </Canvas>
    </div>
  );
};
