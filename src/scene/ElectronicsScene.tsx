import React, { useEffect, useMemo, useState } from 'react';
import * as THREE from 'three';
import { Html, Line } from '@react-three/drei';
import { useElectronicsSnapshot } from '../electronics/useElectronicsSnapshot';
import { getBoard } from '../electronics/boards';
import { getComponentDef } from '../electronics/parts';
import { DiyComponentConfig, ElectronicsConfig } from '../electronics/hardwareTypes';
import { ProjectAsset } from '../projects/types';
import { loadCustomAssetGroup } from './ModelImporter';
import { MM_TO_M } from './coordinates';

interface ElectronicsSceneProps {
  config: ElectronicsConfig;
  assets: Record<string, ProjectAsset>;
  /** Drive-wheel track from the active robot spec, so the DIY bench reads as a robot. */
  axleTrackMm?: number;
}

const DECK_Y = 0.115; // board sits on top of the SPIKE hub deck, metres
const WIRE_COLORS = ['#f87171', '#38bdf8', '#facc15', '#4ade80', '#c084fc', '#fb923c', '#22d3ee', '#f472b6'];

/**
 * 3D visual of the DIY bench: the selected microcontroller board, every wired
 * motor/sensor and colored jumper wires, rendered on the robot deck. The
 * layout mirrors the wiring inspector one-to-one.
 */
export const ElectronicsScene: React.FC<ElectronicsSceneProps> = ({
  config,
  assets,
  axleTrackMm = 128,
}) => {
  const board = getBoard(config.boardId);
  const snapshot = useElectronicsSnapshot();

  const [chassisGroup, setChassisGroup] = useState<THREE.Group | null>(null);
  const chassisAsset = config.chassis ? assets[config.chassis.assetId] : undefined;

  useEffect(() => {
    let mounted = true;
    if (!chassisAsset) {
      setChassisGroup(null);
      return () => {
        mounted = false;
      };
    }
    loadCustomAssetGroup(chassisAsset, '#94a3b8')
      .then((group) => {
        if (mounted) setChassisGroup(group);
      })
      .catch(() => undefined);
    return () => {
      mounted = false;
    };
  }, [chassisAsset]);

  const boardSize = useMemo<[number, number, number]>(
    () => [
      board.sizeMm[0] * MM_TO_M,
      Math.max(0.006, board.sizeMm[2] * MM_TO_M),
      board.sizeMm[1] * MM_TO_M,
    ],
    [board]
  );

  const pinPositions = useMemo(() => {
    const positions = new Map<string, [number, number, number]>();
    const perRow = Math.ceil(board.pins.length / 2);
    const spacing = (boardSize[0] * 0.92) / Math.max(1, perRow);
    board.pins.forEach((p, index) => {
      const row = index < perRow ? 0 : 1;
      const col = index % perRow;
      positions.set(p.id, [
        -boardSize[0] * 0.46 + col * spacing,
        boardSize[1] * 0.5 + 0.004,
        row === 0 ? boardSize[2] * 0.46 : -boardSize[2] * 0.46,
      ]);
    });
    return positions;
  }, [board, boardSize]);

  const componentPlacement = useMemo(() => {
    const map = new Map<string, [number, number, number]>();
    config.components.forEach((comp, index) => {
      const hasOffset =
        comp.offsetMm[0] !== 0 || comp.offsetMm[1] !== 0 || comp.offsetMm[2] !== 0;
      if (hasOffset) {
        map.set(comp.id, [
          comp.offsetMm[0] * MM_TO_M,
          comp.offsetMm[1] * MM_TO_M,
          comp.offsetMm[2] * MM_TO_M,
        ]);
      } else {
        const side = comp.mount === 'robot-left' ? -1 : comp.mount === 'robot-right' ? 1 : 0;
        map.set(comp.id, [
          side !== 0 ? side * 0.085 : -0.075 + (index % 4) * 0.05,
          side !== 0 ? 0.03 : 0.062,
          0.055 + Math.floor(index / 4) * 0.03,
        ]);
      }
    });
    return map;
  }, [config.components]);

  const wires = useMemo(() => {
    const lines: { key: string; points: [number, number, number][]; color: string }[] = [];
    let colorIndex = 0;
    for (const comp of config.components) {
      const target = componentPlacement.get(comp.id);
      if (!target) continue;
      for (const pinId of Object.values(comp.pins)) {
        const from = pinPositions.get(pinId);
        if (!from) continue;
        lines.push({
          key: `${comp.id}-${pinId}`,
          points: [
            from,
            [from[0], from[1] + 0.012, from[2]],
            [target[0], from[1] + 0.018, target[2]],
            [target[0], target[1], target[2]],
          ],
          color: WIRE_COLORS[colorIndex++ % WIRE_COLORS.length],
        });
      }
    }
    return lines;
  }, [config.components, pinPositions, componentPlacement]);

  const lidarComp = config.components.find((c) => c.kind === 'vl53l0x');

  return (
    <group>
      {/* Imported Tinkercad chassis / enclosure shell */}
      {chassisGroup && config.chassis ? (
        <group
          position={[
            config.chassis.offsetMm[0] * MM_TO_M,
            config.chassis.offsetMm[1] * MM_TO_M,
            config.chassis.offsetMm[2] * MM_TO_M,
          ]}
          rotation={[0, THREE.MathUtils.degToRad(config.chassis.rotationDeg), 0]}
          scale={config.chassis.scalePct / 100}
        >
          <primitive object={chassisGroup} />
        </group>
      ) : null}

      {/* DIY workbench deck + TT drive motors, shown while no Tinkercad chassis is loaded */}
      {!chassisGroup ? (
        <group>
          <mesh position={[0, 0.1085, 0]} castShadow receiveShadow>
            <boxGeometry args={[0.15, 0.007, 0.19]} />
            <meshStandardMaterial color="#334155" roughness={0.65} metalness={0.25} />
          </mesh>
          {[-1, 1].map((side) => (
            <group key={side} position={[side * (axleTrackMm / 2000), 0.03, -0.02]}>
              <mesh castShadow>
                <boxGeometry args={[0.07, 0.022, 0.046]} />
                <meshStandardMaterial color="#f59e0b" roughness={0.5} metalness={0.3} />
              </mesh>
              <mesh
                position={[side * 0.018, -0.002, 0]}
                rotation={[0, 0, Math.PI / 2]}
                castShadow
              >
                <cylinderGeometry args={[0.028, 0.028, 0.026, 24]} />
                <meshStandardMaterial color="#111827" roughness={0.9} />
              </mesh>
            </group>
          ))}
        </group>
      ) : null}

      {/* Microcontroller board */}
      <group position={[0, DECK_Y, 0]}>
        <mesh castShadow receiveShadow>
          <boxGeometry args={boardSize} />
          <meshStandardMaterial color={board.color} roughness={0.55} metalness={0.15} />
        </mesh>
        {/* MCU + regulator + USB shells */}
        <mesh position={[0, boardSize[1] * 0.5 + 0.002, -boardSize[2] * 0.12]} castShadow>
          <boxGeometry args={[boardSize[0] * 0.22, 0.004, boardSize[2] * 0.4]} />
          <meshStandardMaterial color="#0f172a" roughness={0.4} metalness={0.35} />
        </mesh>
        <mesh position={[boardSize[0] * 0.42, boardSize[1] * 0.5 + 0.004, 0]} castShadow>
          <boxGeometry args={[boardSize[0] * 0.12, 0.009, boardSize[2] * 0.35]} />
          <meshStandardMaterial color="#94a3b8" roughness={0.3} metalness={0.7} />
        </mesh>

        {/* Pin headers */}
        {Array.from(pinPositions.entries()).map(([pinId, pos]) => {
          const state = snapshot.pins.find((p) => p.pin === pinId);
          const active = state && (state.value > 0 || state.pwmPercent > 0);
          return (
            <mesh key={pinId} position={pos} castShadow>
              <boxGeometry args={[0.0022, 0.006, 0.0022]} />
              <meshStandardMaterial
                color={active ? '#facc15' : '#cbd5e1'}
                emissive={active ? '#facc15' : '#000000'}
                emissiveIntensity={active ? 0.9 : 0}
                metalness={0.8}
                roughness={0.25}
              />
            </mesh>
          );
        })}

        <Html position={[0, 0.055, 0]} center distanceFactor={1.2}>
          <div className="px-1.5 py-0.5 rounded bg-slate-950/85 border border-amber-400/50 text-amber-200 font-mono text-[9px] whitespace-nowrap">
            {board.name}
            {board.badge ? ` · ${board.badge}` : ''}
          </div>
        </Html>
      </group>

      {/* Wired motors / sensors */}
      {config.components.map((comp: DiyComponentConfig) => {
        const def = getComponentDef(comp.kind);
        const pos = componentPlacement.get(comp.id);
        if (!pos) return null;
        const state = snapshot.leds[comp.id];
        return (
          <group key={comp.id} position={pos} rotation={[0, THREE.MathUtils.degToRad(comp.rotationDeg), 0]}>
            <mesh castShadow receiveShadow>
              <boxGeometry args={[def.sizeMm[0] * MM_TO_M, def.sizeMm[1] * MM_TO_M, def.sizeMm[2] * MM_TO_M]} />
              <meshStandardMaterial
                color={def.color}
                roughness={0.45}
                metalness={0.2}
                emissive={state?.on ? '#facc15' : '#000000'}
                emissiveIntensity={state?.on ? 0.8 : 0}
              />
            </mesh>
          </group>
        );
      })}

      {/* Colored jumper wires, board pin -> component */}
      {wires.map((wire) => (
        <Line
          key={wire.key}
          points={wire.points}
          color={wire.color}
          lineWidth={1.6}
          transparent
          opacity={0.9}
        />
      ))}

      {/* Optional 360° LiDAR laser fan from the VL53L0X */}
      {config.lidar3d && lidarComp && snapshot.lidar.length > 0
        ? (() => {
            const origin = componentPlacement.get(lidarComp.id) ?? [0, 0.07, 0.06];
            return snapshot.lidar.map((distanceMm, index) => {
              const angle = (index / snapshot.lidar.length) * Math.PI * 2;
              const lengthM = Math.max(0.02, (distanceMm / 1000) * 0.35);
              return (
                <Line
                  key={`lidar-${index}`}
                  points={[
                    [origin[0], origin[1], origin[2]],
                    [origin[0] + Math.cos(angle) * lengthM, origin[1], origin[2] + Math.sin(angle) * lengthM],
                  ]}
                  color="#f472b6"
                  lineWidth={1}
                  transparent
                  opacity={0.55}
                />
              );
            });
          })()
        : null}
    </group>
  );
};
