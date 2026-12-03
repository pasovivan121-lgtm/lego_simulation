import React, { useEffect, useMemo, useState } from 'react';
import * as THREE from 'three';
import { RoundedBox } from '@react-three/drei';
import { MOUNT_MAP } from '../attachments/attachmentDefs';
import { AttachmentConfig, ProjectAsset } from '../projects/types';
import { MM_TO_M } from './coordinates';
import { loadCustomAssetGroup } from './ModelImporter';

export interface AttachmentMeshState {
  liftMm: number;
  gapMm: number;
  angleDeg: number;
  gateDeg: number;
  driving: boolean;
}

interface AttachmentMeshProps {
  cfg: AttachmentConfig;
  state?: AttachmentMeshState;
  asset?: ProjectAsset;
}

/**
 * Robot-local transform of an attachment mount socket.
 * The attachment's local -Z axis points out of the robot.
 */
export function attachmentLocalTransform(cfg: AttachmentConfig): {
  position: [number, number, number];
  rotation: [number, number, number];
} {
  const mount = MOUNT_MAP.get(cfg.mount) ?? MOUNT_MAP.get('front')!;
  const baseYaw =
    cfg.mount === 'rear'
      ? Math.PI
      : cfg.mount === 'left'
      ? Math.PI * 0.5
      : cfg.mount === 'right'
      ? -Math.PI * 0.5
      : 0;

  return {
    position: [
      (mount.posMm[0] + cfg.offsetMm[0]) * MM_TO_M,
      (mount.posMm[1] + cfg.offsetMm[1]) * MM_TO_M,
      (mount.posMm[2] + cfg.offsetMm[2]) * MM_TO_M,
    ],
    rotation: [
      THREE.MathUtils.degToRad(cfg.rotationDeg[0]),
      THREE.MathUtils.degToRad(cfg.rotationDeg[1]) + baseYaw,
      THREE.MathUtils.degToRad(cfg.rotationDeg[2]),
    ],
  };
}

const ABS = (color: string) => ({
  color,
  roughness: 0.28,
  clearcoat: 0.9,
  clearcoatRoughness: 0.15,
  metalness: 0.02,
});

const RUBBER = {
  color: '#111114',
  roughness: 0.95,
  metalness: 0.02,
};

const STEEL = {
  color: '#cbd5e1',
  roughness: 0.28,
  metalness: 0.85,
};

export const AttachmentMesh: React.FC<AttachmentMeshProps> = ({ cfg, state, asset }) => {
  const [customGroup, setCustomGroup] = useState<THREE.Group | null>(null);
  const scale = cfg.scalePct / 100;
  const widthM = cfg.widthMm * MM_TO_M * scale;
  const lengthM = cfg.lengthMm * MM_TO_M * scale;
  const liftM = (state?.liftMm ?? 0) * MM_TO_M;
  const gapM = (state?.gapMm ?? cfg.widthMm) * MM_TO_M;
  const angleRad = THREE.MathUtils.degToRad(state?.angleDeg ?? 0);
  const gateRad = THREE.MathUtils.degToRad(state?.gateDeg ?? 0);

  useEffect(() => {
    let mounted = true;
    if (cfg.kind === 'custom' && asset) {
      loadCustomAssetGroup(asset, '#f59e0b')
        .then((grp) => {
          if (mounted) setCustomGroup(grp);
        })
        .catch(() => {});
    }
    return () => {
      mounted = false;
    };
  }, [cfg.kind, asset]);

  const tf = useMemo(() => attachmentLocalTransform(cfg), [cfg]);

  const halfW = widthM * 0.5;
  const bladeH = Math.max(0.012, Math.min(0.045, lengthM * 0.22));

  return (
    <group
      position={tf.position}
      rotation={tf.rotation}
      scale={[scale, scale, scale]}
      // Attachments must never hijack clicks meant for the robot or the mat.
      raycast={() => null}
    >
      {/* Passive plow / pusher bumper */}
      {cfg.kind === 'plow' && (
        <group>
          {[
            { x: 0, z: -lengthM * 0.34, yaw: 0, w: halfW * 0.72 },
            { x: -halfW * 0.72, z: -lengthM * 0.2, yaw: 0.5, w: halfW * 0.42 },
            { x: halfW * 0.72, z: -lengthM * 0.2, yaw: -0.5, w: halfW * 0.42 },
          ].map((seg, i) => (
            <mesh key={i} position={[seg.x, 0, seg.z]} rotation={[0, seg.yaw, 0]} castShadow receiveShadow>
              <boxGeometry args={[seg.w * 2, bladeH * 2, 0.01]} />
              <meshPhysicalMaterial {...ABS('#f59e0b')} />
            </mesh>
          ))}
          {/* Rubber pushing lip */}
          <mesh position={[0, -bladeH * 0.9, -lengthM * 0.36]} castShadow>
            <boxGeometry args={[halfW * 1.4, 0.006, 0.012]} />
            <meshStandardMaterial {...RUBBER} />
          </mesh>
        </group>
      )}

      {/* Motorized lifting fork */}
      {cfg.kind === 'fork' && (
        <group position={[0, liftM, 0]}>
          {[-1, 1].map((side) => (
            <group key={side} position={[side * (halfW - 0.004), -0.006, 0]}>
              <RoundedBox
                args={[0.008, 0.007, lengthM * 0.9]}
                radius={0.0012}
                position={[0, 0, -lengthM * 0.45 - 0.002]}
                castShadow
                receiveShadow
              >
                <meshPhysicalMaterial {...ABS('#f59e0b')} />
              </RoundedBox>
              {/* Cargo guide fin */}
              <RoundedBox
                args={[0.0025, 0.02, lengthM * 0.7]}
                radius={0.0008}
                position={[side * 0.004, 0.012, -lengthM * 0.42]}
                castShadow
              >
                <meshPhysicalMaterial {...ABS('#334155')} />
              </RoundedBox>
            </group>
          ))}
          {/* Backrest */}
          <RoundedBox
            args={[widthM, 0.04, 0.006]}
            radius={0.0012}
            position={[0, 0.01, -0.002]}
            castShadow
            receiveShadow
          >
            <meshPhysicalMaterial {...ABS('#64748b')} />
          </RoundedBox>
          {/* Lift guide rails */}
          {[-1, 1].map((side) => (
            <mesh key={`rail-${side}`} position={[side * halfW * 0.86, 0.03, 0.004]} castShadow>
              <boxGeometry args={[0.004, 0.075, 0.004]} />
              <meshStandardMaterial {...STEEL} />
            </mesh>
          ))}
        </group>
      )}

      {/* Motorized dual-jaw gripper */}
      {cfg.kind === 'gripper' && (
        <group>
          {[-1, 1].map((side) => (
            <group key={side} position={[side * gapM * 0.5, 0, 0]}>
              <RoundedBox
                args={[0.007, 0.028, lengthM * 0.84]}
                radius={0.0012}
                position={[0, 0, -lengthM * 0.38]}
                castShadow
                receiveShadow
              >
                <meshPhysicalMaterial {...ABS('#0ea5e9')} />
              </RoundedBox>
              {/* Rubber grip pad */}
              <mesh position={[-side * 0.0045, 0, -lengthM * 0.38]} castShadow>
                <boxGeometry args={[0.003, 0.024, lengthM * 0.72]} />
                <meshStandardMaterial {...RUBBER} />
              </mesh>
            </group>
          ))}
          {/* Servo housing */}
          <RoundedBox
            args={[Math.max(0.03, gapM * 0.6), 0.03, 0.022]}
            radius={0.002}
            position={[0, 0.004, 0.004]}
            castShadow
          >
            <meshPhysicalMaterial {...ABS('#075985')} />
          </RoundedBox>
        </group>
      )}

      {/* Motorized rotary sweeper */}
      {cfg.kind === 'sweeper' && (
        <group rotation={[0, angleRad, 0]}>
          <mesh position={[0, 0, -lengthM * 0.5]} castShadow receiveShadow>
            <boxGeometry args={[0.008, 0.016, lengthM]} />
            <meshPhysicalMaterial {...ABS('#d946ef')} />
          </mesh>
          <mesh position={[0, -0.004, -lengthM]} castShadow>
            <boxGeometry args={[0.012, 0.05, 0.012]} />
            <meshStandardMaterial {...RUBBER} />
          </mesh>
          <mesh position={[0, 0.012, 0]} castShadow>
            <cylinderGeometry args={[0.01, 0.01, 0.004, 16]} />
            <meshStandardMaterial {...STEEL} />
          </mesh>
        </group>
      )}

      {/* Motorized cargo hopper with release gate */}
      {cfg.kind === 'hopper' && (
        <group>
          <RoundedBox
            args={[widthM, 0.008, lengthM]}
            radius={0.0012}
            position={[0, -0.012, -lengthM * 0.6]}
            castShadow
            receiveShadow
          >
            <meshPhysicalMaterial {...ABS('#1d4ed8')} />
          </RoundedBox>
          {[
            [-halfW, 0, -lengthM * 0.6, 0.006, lengthM],
            [halfW, 0, -lengthM * 0.6, 0.006, lengthM],
            [0, 0, -lengthM * 1.1, widthM, 0.006],
            [0, 0, -lengthM * 0.1, widthM, 0.006],
          ].map(([x, , z, w, d], i) => (
            <mesh key={i} position={[x as number, 0.011, z as number]} castShadow receiveShadow>
              <boxGeometry args={[w as number, 0.045, d as number]} />
              <meshPhysicalMaterial {...ABS('#1d4ed8')} />
            </mesh>
          ))}
          {/* Release gate hinged at the front lip */}
          <group position={[0, 0.012, -lengthM * 1.1]} rotation={[gateRad, 0, 0]}>
            <mesh position={[0, -0.012, 0]} castShadow>
              <boxGeometry args={[widthM * 0.96, 0.04, 0.006]} />
              <meshPhysicalMaterial {...ABS('#0ea5e9')} />
            </mesh>
          </group>
        </group>
      )}

      {/* Custom imported attachment */}
      {cfg.kind === 'custom' && (
        <group>
          {customGroup ? (
            <primitive object={customGroup} />
          ) : (
            <mesh castShadow receiveShadow>
              <boxGeometry args={[widthM, 0.06, lengthM]} />
              <meshPhysicalMaterial {...ABS('#f59e0b')} />
            </mesh>
          )}
          <mesh position={[0, 0, 0.004]} castShadow>
            <cylinderGeometry args={[0.012, 0.012, 0.008, 16]} />
            <meshStandardMaterial {...STEEL} />
          </mesh>
        </group>
      )}
    </group>
  );
};
