import React, { useEffect, useMemo, useState } from 'react';
import * as THREE from 'three';
import { RoundedBox } from '@react-three/drei';
import { MissionModel, ProjectAsset } from '../projects/types';
import { MM_TO_M } from './coordinates';
import { loadCustomAssetGroup } from './ModelImporter';
import {
  getBirchPlywoodTexture,
  getJengaBookLetterTexture,
  getSpongeFoamTexture,
} from './pbrTextures';

interface MissionMeshItemProps {
  model: MissionModel;
  asset?: ProjectAsset;
  selected: boolean;
  onArticulatedGroupRef?: (el: THREE.Group | null) => void;
  onSelect: () => void;
}

export const MissionMeshItem: React.FC<MissionMeshItemProps> = ({
  model,
  asset,
  selected,
  onArticulatedGroupRef,
  onSelect,
}) => {
  const [customGroup, setCustomGroup] = useState<THREE.Group | null>(null);

  useEffect(() => {
    let mounted = true;
    if (model.kind === 'custom-mesh' && asset) {
      loadCustomAssetGroup(asset, model.color)
        .then((grp) => {
          if (mounted) setCustomGroup(grp);
        })
        .catch(() => {});
    }
    return () => {
      mounted = false;
    };
  }, [model.kind, asset, model.color]);

  const woodTex = useMemo(() => getBirchPlywoodTexture(1, 1), []);
  const spongeTex = useMemo(() => getSpongeFoamTexture(), []);
  const bookTex = useMemo(
    () => (model.labelText ? getJengaBookLetterTexture(model.labelText) : null),
    [model.labelText]
  );

  const hx = Math.max(0.004, model.dimensionsMm[0] * model.scale * MM_TO_M * 0.5);
  const hy = Math.max(0.004, model.dimensionsMm[1] * model.scale * MM_TO_M * 0.5);
  const hz = Math.max(0.004, model.dimensionsMm[2] * model.scale * MM_TO_M * 0.5);

  const rampGeometry = useMemo(() => {
    if (model.kind !== 'ramp') return null;
    const geo = new THREE.BufferGeometry();
    const vertices = new Float32Array([
      -hx, 0, -hz,
      hx, 0, -hz,
      hx, 0, hz,
      -hx, 0, hz,
      -hx * 0.35, hy * 2, -hz,
      hx * 0.35, hy * 2, -hz,
      hx * 0.35, hy * 2, hz,
      -hx * 0.35, hy * 2, hz,
    ]);
    const indices = [
      0, 4, 7, 0, 7, 3,
      1, 2, 6, 1, 6, 5,
      4, 5, 6, 4, 6, 7,
      0, 1, 5, 0, 5, 4,
      3, 7, 6, 3, 6, 2,
      0, 3, 2, 0, 2, 1,
    ];
    geo.setAttribute('position', new THREE.BufferAttribute(vertices, 3));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  }, [model.kind, hx, hy, hz]);

  const emissive = selected ? '#38bdf8' : '#000000';
  const emissiveIntensity = selected ? 0.38 : 0;

  const handleClick = (e: { stopPropagation: () => void }) => {
    e.stopPropagation();
    onSelect();
  };

  // ==================== CUSTOM UPLOADED MESH (.glb / .io / .ldr / .stl) ====================
  if (model.kind === 'custom-mesh' && customGroup) {
    return (
      <group scale={model.scale} onClick={handleClick}>
        <primitive object={customGroup} />
        {selected ? (
          <mesh>
            <boxGeometry args={[hx * 2.05, hy * 2.05, hz * 2.05]} />
            <meshBasicMaterial color="#38bdf8" wireframe />
          </mesh>
        ) : null}
      </group>
    );
  }

  // ==================== ZONE 3: THE TREE (2 TAPED RED SODA CANS + PLATFORM) ====================
  if (model.kind === 'rfb-tree-cans') {
    const canR = 0.029; // 58 mm diameter 330 ml can
    const canH = 0.146; // 146 mm tall
    // Two cans SIDE BY SIDE: centres 58 mm apart -> 116 x 58 mm footprint.
    const apart = canR;
    return (
      <group onClick={handleClick}>
        {[-apart, apart].map((cx, idx) => (
          <group key={idx} position={[cx, -0.001, 0]}>
            {/* Glossy Crimson Aluminum Body */}
            <mesh castShadow receiveShadow>
              <cylinderGeometry args={[canR, canR, canH * 0.88, 32]} />
              <meshPhysicalMaterial
                color="#dc2626"
                metalness={0.78}
                roughness={0.16}
                clearcoat={1.0}
                clearcoatRoughness={0.08}
                envMapIntensity={1.4}
                emissive={emissive}
                emissiveIntensity={emissiveIntensity}
              />
            </mesh>
            {/* Brushed Silver Tapered Top & Bottom Rims */}
            <mesh position={[0, canH * 0.46, 0]} castShadow>
              <cylinderGeometry args={[canR * 0.86, canR, canH * 0.08, 32]} />
              <meshStandardMaterial color="#e2e8f0" metalness={0.92} roughness={0.18} />
            </mesh>
            <mesh position={[0, -canH * 0.46, 0]} castShadow>
              <cylinderGeometry args={[canR, canR * 0.88, canH * 0.08, 32]} />
              <meshStandardMaterial color="#e2e8f0" metalness={0.92} roughness={0.18} />
            </mesh>
          </group>
        ))}

        {/* Silver/Black Duct Tape Band Joining the Two Cans */}
        <mesh position={[0, 0, 0]} rotation={[0, 0, Math.PI * 0.5]}>
          <cylinderGeometry args={[canR * 1.015, canR * 1.015, canH * 2, 32, 1, true]} />
          <meshPhysicalMaterial
            color="#334155"
            roughness={0.35}
            clearcoat={0.6}
            side={THREE.DoubleSide}
            transparent
            opacity={0.55}
          />
        </mesh>

        {/* 2 mm White Cardboard Template Platform on Top of Both Cans */}
        <RoundedBox
          args={[hx * 2, 0.002, hz * 2]}
          radius={0.0008}
          position={[0, hy - 0.001, 0]}
          castShadow
          receiveShadow
        >
          <meshStandardMaterial color="#f8fafc" roughness={0.65} />
        </RoundedBox>
      </group>
    );
  }

  // ==================== TEAM-BUILT LEGO PLANT MODELS ====================
  if (model.kind === 'lego-flower' || model.kind === 'lego-bush' || model.kind === 'lego-tree') {
    const stemH = model.kind === 'lego-flower' ? hy * 0.9 : hy * 0.5;
    const leafColor = model.color;
    const accent = model.accentColor ?? '#fde047';
    const stud = (y: number, r: number) => (
      <mesh position={[0, y, 0]} castShadow>
        <cylinderGeometry args={[r, r, 0.0016, 16]} />
        <meshStandardMaterial color={leafColor} roughness={0.35} />
      </mesh>
    );
    return (
      <group onClick={handleClick}>
        {model.kind === 'lego-tree' ? (
          <>
            {/* Brown trunk */}
            <mesh position={[0, -hy + hy * 0.55, 0]} castShadow receiveShadow>
              <cylinderGeometry args={[hx * 0.22, hx * 0.28, hy * 1.1, 12]} />
              <meshStandardMaterial color={accent} roughness={0.55} />
            </mesh>
            {/* Layered green foliage bricks */}
            {[0, 1, 2].map((i) => (
              <mesh
                key={i}
                position={[0, -hy + hy * (1.02 + i * 0.36), 0]}
                castShadow
                receiveShadow
              >
                <cylinderGeometry args={[hx * (0.95 - i * 0.2), hx * (0.95 - i * 0.2), hy * 0.34, 14]} />
                <meshStandardMaterial color={leafColor} roughness={0.4} />
              </mesh>
            ))}
            {stud(hy - 0.0004, hx * 0.34)}
          </>
        ) : model.kind === 'lego-bush' ? (
          <>
            {/* Base plate + two offset leaf layers */}
            <RoundedBox
              args={[hx * 2, hy * 0.28, hz * 2]}
              radius={0.0015}
              position={[0, -hy + hy * 0.14, 0]}
              castShadow
              receiveShadow
            >
              <meshStandardMaterial color={accent} roughness={0.5} />
            </RoundedBox>
            <RoundedBox
              args={[hx * 1.7, hy * 0.4, hz * 1.7]}
              radius={0.0018}
              position={[0, -hy + hy * 0.46, 0]}
              castShadow
            >
              <meshStandardMaterial color={leafColor} roughness={0.42} />
            </RoundedBox>
            <RoundedBox
              args={[hx * 1.1, hy * 0.36, hz * 1.1]}
              radius={0.0018}
              position={[hx * 0.08, -hy + hy * 0.82, -hz * 0.08]}
              castShadow
            >
              <meshStandardMaterial color={leafColor} roughness={0.42} />
            </RoundedBox>
            {stud(hy - 0.0004, hx * 0.26)}
          </>
        ) : (
          <>
            {/* Green stem + two leaves + 4-petal bloom */}
            <mesh position={[0, -hy + stemH * 0.5, 0]} castShadow>
              <cylinderGeometry args={[hx * 0.11, hx * 0.11, stemH, 10]} />
              <meshStandardMaterial color="#22c55e" roughness={0.45} />
            </mesh>
            {[-1, 1].map((s) => (
              <mesh
                key={s}
                position={[s * hx * 0.34, -hy + stemH * 0.62, 0]}
                rotation={[0, 0, s * 0.7]}
                castShadow
              >
                <boxGeometry args={[hx * 0.5, 0.0022, hz * 0.24]} />
                <meshStandardMaterial color="#16a34a" roughness={0.45} />
              </mesh>
            ))}
            {[0, 1, 2, 3, 4].map((i) => {
              const ang = (i / 5) * Math.PI * 2;
              return (
                <mesh
                  key={i}
                  position={[
                    Math.cos(ang) * hx * 0.42,
                    -hy + stemH + hy * 0.12,
                    Math.sin(ang) * hz * 0.42,
                  ]}
                  castShadow
                >
                  <cylinderGeometry args={[hx * 0.3, hx * 0.3, 0.0028, 14]} />
                  <meshStandardMaterial color={leafColor} roughness={0.3} />
                </mesh>
              );
            })}
            <mesh position={[0, -hy + stemH + hy * 0.16, 0]} castShadow>
              <cylinderGeometry args={[hx * 0.24, hx * 0.24, 0.004, 16]} />
              <meshStandardMaterial color={accent} roughness={0.25} />
            </mesh>
          </>
        )}
      </group>
    );
  }

  // ==================== ZONE 3: MACA (31x23mm YELLOW BROTH CUBE) ====================
  if (model.kind === 'rfb-maca-cube') {
    return (
      <group onClick={handleClick}>
        <RoundedBox
          args={[hx * 2, hy * 2, hz * 2]}
          radius={0.002}
          smoothness={2}
          castShadow
          receiveShadow
        >
          <meshPhysicalMaterial
            color="#facc15"
            metalness={0.25}
            roughness={0.28}
            clearcoat={0.85}
            emissive={emissive}
            emissiveIntensity={emissiveIntensity}
          />
        </RoundedBox>
        {/* Subtle Red/Gold Wrapper Stripe */}
        <mesh position={[0, hy + 0.0004, 0]} rotation={[-Math.PI * 0.5, 0, 0]}>
          <planeGeometry args={[hx * 1.3, hz * 0.55]} />
          <meshStandardMaterial color="#dc2626" roughness={0.35} />
        </mesh>
      </group>
    );
  }

  // ==================== ZONE 9: CAMERA (TRANSLUCENT TAPE ROLL + BLACK LENS MARKER) ====================
  if (model.kind === 'rfb-camera-tape') {
    const outerR = Math.max(hx, hz); // 29 mm radius (58 mm outer diameter)
    const innerR = outerR * (26 / 58); // 26 mm inner hole
    const tapeH = hy * 2;            // 19 mm height

    return (
      <group onClick={handleClick}>
        {/* Inner Kraft Cardboard Spool Core */}
        <mesh castShadow receiveShadow>
          <cylinderGeometry args={[innerR, innerR, tapeH * 0.98, 32, 1, true]} />
          <meshStandardMaterial
            color="#d6b88d"
            roughness={0.78}
            side={THREE.DoubleSide}
          />
        </mesh>

        {/* Outer Glossy Translucent Polypropylene Adhesive Tape Ring */}
        <mesh castShadow receiveShadow>
          <cylinderGeometry args={[outerR, outerR, tapeH, 36, 1, true]} />
          <meshPhysicalMaterial
            color="#fef9c3"
            roughness={0.12}
            metalness={0.02}
            transmission={0.55}
            thickness={0.014}
            transparent
            opacity={0.82}
            clearcoat={1.0}
            clearcoatRoughness={0.08}
            side={THREE.DoubleSide}
            emissive={emissive}
            emissiveIntensity={emissiveIntensity}
          />
        </mesh>

        {/* Top & Bottom Translucent Annular Tape Faces */}
        {[tapeH * 0.5, -tapeH * 0.5].map((yPos, idx) => (
          <mesh
            key={idx}
            position={[0, yPos, 0]}
            rotation={[idx === 0 ? -Math.PI * 0.5 : Math.PI * 0.5, 0, 0]}
            receiveShadow
          >
            <ringGeometry args={[innerR, outerR, 36]} />
            <meshPhysicalMaterial
              color="#fef08a"
              roughness={0.16}
              transparent
              opacity={0.76}
              clearcoat={1.0}
            />
          </mesh>
        ))}

        {/* CRISP BLACK MARKER LINE ("LENS") pointing along local +Z */}
        {/* Top radial marker bar */}
        <mesh position={[0, tapeH * 0.5 + 0.0008, (innerR + outerR) * 0.5]}>
          <boxGeometry args={[0.0055, 0.0016, outerR - innerR + 0.003]} />
          <meshStandardMaterial color="#09090b" roughness={0.3} />
        </mesh>
        {/* Front vertical outer-rim lens stripe */}
        <mesh position={[0, 0, outerR + 0.0008]}>
          <boxGeometry args={[0.006, tapeH * 1.02, 0.002]} />
          <meshStandardMaterial color="#09090b" roughness={0.3} />
        </mesh>
      </group>
    );
  }

  // ==================== ZONE 5: WHITE TAPERED SAP HUMANITARIAN CONTAINER CUP ====================
  if (model.kind === 'rfb-sap-cup') {
    const topR = Math.max(hx, hz);      // 36 mm radius (Ø72 mm rim)
    const botR = topR * (50 / 72);      // 25 mm radius (Ø50 mm base)
    const cupH = hy * 2;                // 82 mm height

    return (
      <group onClick={handleClick}>
        {/* Open-Top Tapered White Polypropylene Cup Wall */}
        <mesh castShadow receiveShadow>
          <cylinderGeometry args={[topR, botR, cupH, 36, 1, true]} />
          <meshPhysicalMaterial
            color="#f8fafc"
            roughness={0.28}
            clearcoat={0.65}
            clearcoatRoughness={0.2}
            side={THREE.DoubleSide}
            emissive={emissive}
            emissiveIntensity={emissiveIntensity}
          />
        </mesh>
        {/* Rolled Lip Rim Torus at Top */}
        <mesh position={[0, cupH * 0.5, 0]} rotation={[Math.PI * 0.5, 0, 0]} castShadow>
          <torusGeometry args={[topR, 0.0022, 12, 36]} />
          <meshPhysicalMaterial color="#ffffff" roughness={0.22} clearcoat={0.8} />
        </mesh>
        {/* Solid Cup Bottom Disk */}
        <mesh position={[0, -cupH * 0.5 + 0.002, 0]}>
          <cylinderGeometry args={[botR * 0.98, botR * 0.98, 0.004, 32]} />
          <meshStandardMaterial color="#f1f5f9" roughness={0.4} />
        </mesh>
      </group>
    );
  }

  // ==================== ZONES 6: WOODEN HUMANITARIAN AID CUBE ====================
  if (model.kind === 'rfb-wood-cube') {
    return (
      <RoundedBox
        args={[hx * 2, hy * 2, hz * 2]}
        radius={0.0022}
        smoothness={2}
        castShadow
        receiveShadow
        onClick={handleClick}
      >
        <meshStandardMaterial
          map={woodTex}
          color="#f3dcb8"
          roughness={0.58}
          metalness={0.02}
          emissive={emissive}
          emissiveIntensity={emissiveIntensity}
        />
      </RoundedBox>
    );
  }

  // ==================== ZONE 7: LIBRARY BOOK JENGA BLOCK (А, Б, В, Г, Д) ====================
  if (model.kind === 'rfb-book-jenga') {
    return (
      <group onClick={handleClick}>
        <RoundedBox
          args={[hx * 2, hy * 2, hz * 2]}
          radius={0.0016}
          smoothness={2}
          castShadow
          receiveShadow
        >
          <meshStandardMaterial
            map={woodTex}
            color="#e7c697"
            roughness={0.52}
            emissive={emissive}
            emissiveIntensity={emissiveIntensity}
          />
        </RoundedBox>
        {/* Crisp Printed Cyrillic Letter Plate on Front/Top Largest Faces */}
        {bookTex ? (
          <>
            <mesh position={[0, hy + 0.0004, 0]} rotation={[-Math.PI * 0.5, 0, 0]}>
              <planeGeometry args={[hx * 1.88, hz * 1.88]} />
              <meshStandardMaterial map={bookTex} roughness={0.48} />
            </mesh>
            <mesh position={[hx + 0.0004, 0, 0]} rotation={[0, Math.PI * 0.5, 0]}>
              <planeGeometry args={[hz * 1.85, hy * 1.85]} />
              <meshStandardMaterial map={bookTex} roughness={0.48} />
            </mesh>
            <mesh position={[-hx - 0.0004, 0, 0]} rotation={[0, -Math.PI * 0.5, 0]}>
              <planeGeometry args={[hz * 1.85, hy * 1.85]} />
              <meshStandardMaterial map={bookTex} roughness={0.48} />
            </mesh>
          </>
        ) : null}
      </group>
    );
  }

  // ==================== ZONES 2: ACTORS (JENGA BLOCK + COLORED WOODEN CUBE TOP) ====================
  if (model.kind === 'rfb-actor') {
    // Jenga block glued END-TO-END with an 18 mm colour cube: 93 x 25 x 18 mm, lying flat.
    const jengaHalfL = 0.0375;
    const cubeHalf = 0.009;
    return (
      <group onClick={handleClick}>
        <RoundedBox
          args={[jengaHalfL * 2, 0.015, hz * 2]}
          radius={0.0016}
          position={[-hx + jengaHalfL, -hy + 0.0075, 0]}
          castShadow
          receiveShadow
        >
          <meshStandardMaterial
            map={woodTex}
            color="#e5c391"
            roughness={0.55}
            emissive={emissive}
            emissiveIntensity={emissiveIntensity}
          />
        </RoundedBox>
        {/* Colored Wooden Cube block at the far end */}
        <RoundedBox
          args={[cubeHalf * 2, cubeHalf * 2, hz * 2]}
          radius={0.0016}
          position={[hx - cubeHalf, 0, 0]}
          castShadow
          receiveShadow
        >
          <meshPhysicalMaterial
            color={model.accentColor || model.color}
            roughness={0.32}
            clearcoat={0.7}
            emissive={emissive}
            emissiveIntensity={emissiveIntensity}
          />
        </RoundedBox>
      </group>
    );
  }

  // ==================== ZONE 1: 6-PETAL FLOWER RECYCLING WASTE TOKEN ====================
  if (model.kind === 'rfb-flower-waste') {
    const flowerR = Math.max(hx, hz); // ~24 mm radius (Ø48 mm)
    const petalR = flowerR * 0.38;
    const ringR = flowerR * 0.56;
    const thick = hy * 2;             // ~12 mm thick

    return (
      <group onClick={handleClick}>
        {/* Central LEGO Disc Hub */}
        <mesh castShadow receiveShadow>
          <cylinderGeometry args={[petalR * 1.05, petalR * 1.05, thick, 24]} />
          <meshPhysicalMaterial
            color={model.color}
            roughness={0.2}
            clearcoat={1.0}
            clearcoatRoughness={0.1}
            emissive={emissive}
            emissiveIntensity={emissiveIntensity}
          />
        </mesh>
        {/* Raised Center Axle Stud */}
        <mesh position={[0, thick * 0.5 + 0.0015, 0]} castShadow>
          <cylinderGeometry args={[petalR * 0.45, petalR * 0.45, 0.003, 18]} />
          <meshPhysicalMaterial color="#f8fafc" roughness={0.25} clearcoat={1.0} />
        </mesh>
        {/* 6 Rounded Glossy Petals */}
        {[0, 1, 2, 3, 4, 5].map((i) => {
          const ang = (i * Math.PI) / 3;
          return (
            <mesh
              key={i}
              position={[Math.cos(ang) * ringR, 0, Math.sin(ang) * ringR]}
              castShadow
              receiveShadow
            >
              <cylinderGeometry args={[petalR, petalR, thick * 0.94, 20]} />
              <meshPhysicalMaterial
                color={model.color}
                roughness={0.2}
                clearcoat={1.0}
                clearcoatRoughness={0.1}
                emissive={emissive}
                emissiveIntensity={emissiveIntensity}
              />
            </mesh>
          );
        })}
      </group>
    );
  }

  // ==================== ZONE 4: DUAL-LAYER KITCHEN SPONGE (SCOURING SIDE DOWN) ====================
  if (model.kind === 'rfb-sponge') {
    const totalH = hy * 2;
    const greenH = totalH * 0.2;  // 6 mm dark-green scouring pad
    const yellowH = totalH * 0.8; // 24 mm yellow foam

    return (
      <group onClick={handleClick}>
        {/* Bottom Dark-Green Fibrous Scouring Pad (Scouring Side Down!) */}
        <RoundedBox
          args={[hx * 2, greenH, hz * 2]}
          radius={0.0018}
          position={[0, -hy + greenH * 0.5, 0]}
          castShadow
          receiveShadow
        >
          <meshStandardMaterial
            color="#14532d"
            roughness={0.96}
            metalness={0.0}
            emissive={emissive}
            emissiveIntensity={emissiveIntensity}
          />
        </RoundedBox>
        {/* Top Porous Yellow Foam Layer */}
        <RoundedBox
          args={[hx * 2, yellowH, hz * 2]}
          radius={0.003}
          position={[0, -hy + greenH + yellowH * 0.5, 0]}
          castShadow
          receiveShadow
        >
          <meshStandardMaterial
            map={spongeTex}
            color="#fde047"
            roughness={0.86}
            metalness={0.0}
            emissive={emissive}
            emissiveIntensity={emissiveIntensity}
          />
        </RoundedBox>
      </group>
    );
  }

  // ==================== ZONE 8: SHARO (MULTI-PART LEGO DOG MODEL) ====================
  if (model.kind === 'rfb-sharo-dog') {
    const absBlack = {
      color: '#18181b',
      roughness: 0.22,
      clearcoat: 1.0,
      clearcoatRoughness: 0.12,
      emissive,
      emissiveIntensity,
    };
    const absWhite = {
      color: '#f8fafc',
      roughness: 0.22,
      clearcoat: 1.0,
      clearcoatRoughness: 0.12,
    };

    return (
      <group onClick={handleClick}>
        {/* 4 LEGO Brick Legs */}
        {[
          [-0.012, -hy + 0.011, -0.018],
          [0.012, -hy + 0.011, -0.018],
          [-0.012, -hy + 0.011, 0.018],
          [0.012, -hy + 0.011, 0.018],
        ].map(([lx, ly, lz], i) => (
          <RoundedBox
            key={i}
            args={[0.011, 0.022, 0.013]}
            radius={0.0012}
            position={[lx, ly, lz]}
            castShadow
            receiveShadow
          >
            <meshPhysicalMaterial {...absBlack} />
          </RoundedBox>
        ))}

        {/* Main LEGO Torso + White Spotted Belly */}
        <RoundedBox
          args={[0.034, 0.022, 0.054]}
          radius={0.002}
          position={[0, -hy + 0.03, 0]}
          castShadow
          receiveShadow
        >
          <meshPhysicalMaterial {...absBlack} />
        </RoundedBox>
        <RoundedBox
          args={[0.035, 0.01, 0.022]}
          radius={0.0012}
          position={[0, -hy + 0.026, -0.016]}
          castShadow
        >
          <meshPhysicalMaterial {...absWhite} />
        </RoundedBox>

        {/* Raised LEGO Dog Head & Snout facing -Z */}
        <RoundedBox
          args={[0.03, 0.024, 0.026]}
          radius={0.002}
          position={[0, -hy + 0.05, -0.022]}
          castShadow
        >
          <meshPhysicalMaterial {...absBlack} />
        </RoundedBox>
        <RoundedBox
          args={[0.02, 0.013, 0.018]}
          radius={0.0015}
          position={[0, -hy + 0.045, -0.039]}
          castShadow
        >
          <meshPhysicalMaterial {...absWhite} />
        </RoundedBox>
        {/* Black LEGO Stud Nose */}
        <mesh position={[0, -hy + 0.053, -0.045]} castShadow>
          <cylinderGeometry args={[0.0035, 0.0035, 0.003, 16]} />
          <meshPhysicalMaterial {...absBlack} />
        </mesh>
        {/* Expressive LEGO Eyes */}
        {[-0.0085, 0.0085].map((ex, i) => (
          <mesh key={i} position={[ex, -hy + 0.055, -0.0355]}>
            <sphereGeometry args={[0.0034, 14, 14]} />
            <meshStandardMaterial color="#ffffff" roughness={0.2} />
          </mesh>
        ))}
        {/* Pointed LEGO Ears */}
        {[-0.01, 0.01].map((ex, i) => (
          <RoundedBox
            key={i}
            args={[0.007, 0.014, 0.008]}
            radius={0.001}
            position={[ex, -hy + 0.067, -0.018]}
            castShadow
          >
            <meshPhysicalMaterial {...absBlack} />
          </RoundedBox>
        ))}
        {/* Wagging LEGO Tail */}
        <RoundedBox
          args={[0.007, 0.022, 0.008]}
          radius={0.001}
          position={[0, -hy + 0.046, 0.028]}
          rotation={[-0.45, 0, 0]}
          castShadow
        >
          <meshPhysicalMaterial {...absBlack} />
        </RoundedBox>
      </group>
    );
  }

  // ==================== RAMP / CYLINDER / RING / LEVER / CUBES ====================
  if (model.kind === 'ramp' && rampGeometry) {
    return (
      <mesh geometry={rampGeometry} castShadow receiveShadow onClick={handleClick}>
        <meshPhysicalMaterial
          color={model.color}
          roughness={0.35}
          clearcoat={0.6}
          emissive={emissive}
          emissiveIntensity={emissiveIntensity}
        />
      </mesh>
    );
  }

  if (model.kind === 'cylinder') {
    return (
      <mesh castShadow receiveShadow onClick={handleClick}>
        <cylinderGeometry args={[Math.max(hx, hz), Math.max(hx, hz), hy * 2, 32]} />
        <meshPhysicalMaterial
          color={model.color}
          roughness={0.24}
          clearcoat={0.9}
          emissive={emissive}
          emissiveIntensity={emissiveIntensity}
        />
      </mesh>
    );
  }

  if (model.kind === 'ring') {
    return (
      <mesh castShadow receiveShadow onClick={handleClick}>
        <torusGeometry args={[Math.max(hx, hy) * 0.78, Math.max(0.006, hz * 0.6), 20, 36]} />
        <meshPhysicalMaterial
          color={model.color}
          roughness={0.22}
          clearcoat={1.0}
          emissive={emissive}
          emissiveIntensity={emissiveIntensity}
        />
      </mesh>
    );
  }

  if (model.kind === 'lever' || model.kind === 'bioglow-coral' || model.kind === 'gate') {
    return (
      <group onClick={handleClick}>
        <RoundedBox args={[hx * 1.1, 0.02, hz * 1.1]} radius={0.002} castShadow receiveShadow>
          <meshPhysicalMaterial
            color="#334155"
            roughness={0.35}
            clearcoat={0.8}
            emissive={emissive}
            emissiveIntensity={emissiveIntensity}
          />
        </RoundedBox>
        <group ref={onArticulatedGroupRef} position={[0, hy * 0.65, 0]}>
          <RoundedBox
            args={[hx * 1.8, Math.max(0.014, hy * 0.85), hz * 0.85]}
            radius={0.002}
            castShadow
            receiveShadow
          >
            <meshPhysicalMaterial
              color={model.color}
              roughness={0.22}
              clearcoat={1.0}
              emissive={model.kind === 'bioglow-coral' ? '#ec4899' : emissive}
              emissiveIntensity={model.kind === 'bioglow-coral' ? 0.35 : emissiveIntensity}
            />
          </RoundedBox>
          {model.kind === 'bioglow-coral' ? (
            <mesh position={[0, hy * 0.55, 0]}>
              <dodecahedronGeometry args={[hx * 0.45, 0]} />
              <meshStandardMaterial
                color="#22d3ee"
                emissive="#22d3ee"
                emissiveIntensity={0.95}
                roughness={0.2}
              />
            </mesh>
          ) : null}
        </group>
      </group>
    );
  }

  return (
    <group onClick={handleClick}>
      <RoundedBox
        args={[hx * 2, hy * 2, hz * 2]}
        radius={0.0022}
        smoothness={2}
        castShadow
        receiveShadow
      >
        <meshPhysicalMaterial
          color={model.color}
          roughness={0.22}
          clearcoat={1.0}
          clearcoatRoughness={0.12}
          emissive={emissive}
          emissiveIntensity={emissiveIntensity}
        />
      </RoundedBox>
      {model.kind === 'cargo-cube' ? (
        <mesh position={[0, hy + 0.002, 0]} castShadow>
          <cylinderGeometry args={[hx * 0.48, hx * 0.48, 0.004, 20]} />
          <meshPhysicalMaterial color={model.color} roughness={0.22} clearcoat={1.0} />
        </mesh>
      ) : null}
    </group>
  );
};
