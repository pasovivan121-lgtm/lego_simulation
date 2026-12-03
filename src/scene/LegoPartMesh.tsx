import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoundedBox } from '@react-three/drei';
import { PART_CATALOG_MAP } from '../builder/partCatalog';
import { LegoPartCatalogId, ProjectAsset } from '../projects/types';
import { MM_TO_M } from './coordinates';
import { loadCustomAssetGroup } from './ModelImporter';
import { getAbsPlasticNormalTexture, getSensorSpotGlowTexture } from './pbrTextures';

// Shared vectors (allocating per material call would churn every re-render)
const ABS_NORMAL_SCALE = new THREE.Vector2(0.18, 0.18);
const RUBBER_NORMAL_SCALE = new THREE.Vector2(0.55, 0.55);

interface LegoPartMeshProps {
  catalogId: LegoPartCatalogId;
  color: string;
  hubLightColor?: string;
  ghost?: boolean;
  selected?: boolean;
  asset?: ProjectAsset;
  wheelSpinRad?: number;
  /** Local Y height (mm) of sensor above mat so projected LED spot touches mat surface cleanly */
  sensorHeightMm?: number;
  showProjectedSpot?: boolean;
  onClick?: (e: { stopPropagation: () => void }) => void;
}

/**
 * Reusable glossy LEGO ABS plastic MeshPhysicalMaterial props
 */
function absPlasticProps(color: string, ghost: boolean, selected: boolean) {
  return {
    color,
    roughness: 0.22,
    metalness: 0.02,
    clearcoat: 1.0,
    clearcoatRoughness: 0.12,
    envMapIntensity: 1.2,
    // Faint moulded-plastic grain so highlights break up like real ABS.
    normalMap: getAbsPlasticNormalTexture(),
    normalScale: ABS_NORMAL_SCALE,
    transparent: ghost,
    opacity: ghost ? 0.52 : 1.0,
    emissive: selected ? '#38bdf8' : '#000000',
    emissiveIntensity: selected ? 0.32 : 0,
  };
}

const TECHNIC_HOLE_RADIUS = 0.0024; // 4.8 mm axle hole

/** Genuine LEGO tooth counts — the mesh pitch radius is diameter / 2. */
const GEAR_TEETH: Partial<Record<LegoPartCatalogId, number>> = {
  'gear-12t': 12,
  'gear-16t': 16,
  'gear-20t': 20,
  'gear-24t': 24,
  'gear-36t': 36,
};

const AXLE_IDS: LegoPartCatalogId[] = [
  'axle-3m',
  'axle-4m',
  'axle-5m',
  'axle-6m',
  'axle-8m',
  'axle-10m',
  'axle-12m',
];

/** Rotation that aligns a Y-axis disc/torus with the given face normal. */
const FACE_ROTATION: Record<'x' | 'y' | 'z', [number, number, number]> = {
  x: [0, 0, Math.PI / 2],
  y: [0, 0, 0],
  z: [Math.PI / 2, 0, 0],
};

interface HoleInstance {
  position: [number, number, number];
  axis: 'x' | 'y' | 'z';
}

/**
 * Every Technic hole of a part in a single instanced draw call.
 * Real liftarms and frames are perforated at 8 mm pitch; a dark bore disc on the
 * face reads as a hole, and instancing keeps a 15M beam at one draw call instead
 * of thirty.
 */
const TechnicHoles: React.FC<{ holes: HoleInstance[]; radius?: number }> = ({
  holes,
  radius = TECHNIC_HOLE_RADIUS,
}) => {
  const ref = useRef<THREE.InstancedMesh>(null);
  const signature = holes.map((h) => `${h.position.join(',')}${h.axis}`).join('|');

  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const matrix = new THREE.Matrix4();
    const quat = new THREE.Quaternion();
    const pos = new THREE.Vector3();
    const euler = new THREE.Euler();
    const scale = new THREE.Vector3(1, 1, 1);

    holes.forEach((hole, i) => {
      const [rx, ry, rz] = FACE_ROTATION[hole.axis];
      euler.set(rx, ry, rz);
      quat.setFromEuler(euler);
      pos.set(hole.position[0], hole.position[1], hole.position[2]);
      matrix.compose(pos, quat, scale);
      mesh.setMatrixAt(i, matrix);
    });
    mesh.count = holes.length;
    mesh.instanceMatrix.needsUpdate = true;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature]);

  if (holes.length === 0) return null;

  return (
    <instancedMesh
      key={holes.length}
      ref={ref}
      args={[undefined, undefined, holes.length]}
      frustumCulled={false}
    >
      <cylinderGeometry args={[radius, radius, 0.0005, 14]} />
      <meshStandardMaterial color="#0a0e15" roughness={0.92} metalness={0.05} />
    </instancedMesh>
  );
};

export const LegoPartMesh: React.FC<LegoPartMeshProps> = ({
  catalogId,
  color,
  hubLightColor = '#facc15',
  ghost = false,
  selected = false,
  asset,
  wheelSpinRad = 0,
  sensorHeightMm = 16,
  showProjectedSpot = false,
  onClick,
}) => {
  const [importedGroup, setImportedGroup] = useState<THREE.Group | null>(null);

  useEffect(() => {
    let active = true;
    if (catalogId === 'imported-assembly' && asset) {
      loadCustomAssetGroup(asset, color)
        .then((g) => {
          if (active) setImportedGroup(g);
        })
        .catch(() => {});
    }
    return () => {
      active = false;
    };
  }, [catalogId, asset, color]);

  const spotTex = useMemo(() => getSensorSpotGlowTexture(), []);

  const def = PART_CATALOG_MAP.get(catalogId);
  const [wMm, hMm, lMm] = def?.sizeMm ?? [24, 24, 24];
  const w = wMm * MM_TO_M;
  const h = hMm * MM_TO_M;
  const l = lMm * MM_TO_M;

  // Cross-axle profile (two 4.7 × 1.7 mm arms) extruded along the axle axis
  const axleGeometry = useMemo(() => {
    if (!AXLE_IDS.includes(catalogId)) return null;
    const arm = 0.00235;
    const web = 0.00085;
    const shape = new THREE.Shape();
    shape.moveTo(-web, -arm);
    shape.lineTo(web, -arm);
    shape.lineTo(web, -web);
    shape.lineTo(arm, -web);
    shape.lineTo(arm, web);
    shape.lineTo(web, web);
    shape.lineTo(web, arm);
    shape.lineTo(-web, arm);
    shape.lineTo(-web, web);
    shape.lineTo(-arm, web);
    shape.lineTo(-arm, -web);
    shape.lineTo(-web, -web);
    shape.closePath();
    const geo = new THREE.ExtrudeGeometry(shape, { depth: l, bevelEnabled: false, steps: 1 });
    geo.translate(0, 0, -l * 0.5);
    geo.computeVertexNormals();
    return geo;
  }, [catalogId, l]);

  if (catalogId === 'imported-assembly' && importedGroup) {
    return (
      <group onClick={onClick}>
        <primitive object={importedGroup} />
      </group>
    );
  }

  // ==================== 1. LEGO SPIKE PRIME HUB ====================
  if (catalogId === 'prime-hub') {
    return (
      <group onClick={onClick}>
        {/* Yellow ABS Lower Shell with chamfered edges */}
        <RoundedBox
          args={[w, h * 0.68, l]}
          radius={0.003}
          smoothness={3}
          position={[0, -h * 0.14, 0]}
          castShadow
          receiveShadow
        >
          <meshPhysicalMaterial {...absPlasticProps(color, ghost, selected)} />
        </RoundedBox>

        {/* Crisp White ABS Upper Shell */}
        <RoundedBox
          args={[w * 0.98, h * 0.34, l * 0.98]}
          radius={0.003}
          smoothness={3}
          position={[0, h * 0.32, 0]}
          castShadow
          receiveShadow
        >
          <meshPhysicalMaterial {...absPlasticProps('#f8fafc', ghost, selected)} />
        </RoundedBox>

        {/* Moulded Parting Seam between the two shells */}
        <mesh position={[0, -h * 0.145, 0]}>
          <boxGeometry args={[w * 1.004, 0.0011, l * 1.004]} />
          <meshStandardMaterial color="#8a6d0b" roughness={0.55} />
        </mesh>

        {/* Four moulded screw bosses on the top shell */}
        {[
          [-1, -1],
          [1, -1],
          [-1, 1],
          [1, 1],
        ].map(([sx, sz], i) => (
          <mesh
            key={`boss-${i}`}
            position={[sx * w * 0.36, h * 0.485, sz * l * 0.36]}
            castShadow
          >
            <cylinderGeometry args={[0.0032, 0.0036, 0.0034, 14]} />
            <meshPhysicalMaterial {...absPlasticProps('#d7dde5', ghost, selected)} />
          </mesh>
        ))}

        {/* Side Recessed LPF2 Port Sockets (Ports A–F) */}
        {[-0.026, 0, 0.026].map((zOff, i) => (
          <React.Fragment key={i}>
            <mesh position={[-w * 0.502, -h * 0.08, zOff]}>
              <boxGeometry args={[0.002, 0.011, 0.013]} />
              <meshStandardMaterial color="#334155" roughness={0.6} />
            </mesh>
            <mesh position={[w * 0.502, -h * 0.08, zOff]}>
              <boxGeometry args={[0.002, 0.011, 0.013]} />
              <meshStandardMaterial color="#334155" roughness={0.6} />
            </mesh>
          </React.Fragment>
        ))}

        {/* Glowing 5×5 Individual Pixel LED Matrix */}
        <group position={[0, h * 0.495, -l * 0.08]}>
          {[-2, -1, 0, 1, 2].map((row) =>
            [-2, -1, 0, 1, 2].map((col) => {
              // Smiley / active pattern lit in hubLightColor
              const lit =
                (row === -1 && (col === -1 || col === 1)) ||
                (row === 1 && (col === -2 || col === 2)) ||
                (row === 2 && col >= -1 && col <= 1);
              return (
                <mesh
                  key={`${row}-${col}`}
                  position={[col * 0.0062, 0, row * 0.0062]}
                  rotation={[-Math.PI * 0.5, 0, 0]}
                >
                  <planeGeometry args={[0.0046, 0.0046]} />
                  <meshStandardMaterial
                    color={lit ? hubLightColor : '#e2e8f0'}
                    emissive={lit ? hubLightColor : hubLightColor}
                    emissiveIntensity={lit ? 2.1 : 0.22}
                  />
                </mesh>
              );
            })
          )}
        </group>

        {/* Illuminated Center Power Button + Left/Right Nav Buttons & Bluetooth Button */}
        <mesh position={[0, h * 0.495, l * 0.31]}>
          <cylinderGeometry args={[0.0072, 0.0072, 0.003, 24]} />
          <meshStandardMaterial
            color="#f8fafc"
            emissive={hubLightColor}
            emissiveIntensity={1.2}
          />
        </mesh>
        <mesh position={[w * 0.32, h * 0.495, -l * 0.36]}>
          <cylinderGeometry args={[0.004, 0.004, 0.0025, 16]} />
          <meshStandardMaterial color="#e2e8f0" emissive="#38bdf8" emissiveIntensity={0.9} />
        </mesh>
      </group>
    );
  }

  // ==================== 2. SPIKE TEAL/WHITE ANGULAR MOTORS ====================
  if (catalogId === 'large-motor' || catalogId === 'medium-motor') {
    const hubZ = catalogId === 'large-motor' ? -l * 0.26 : 0;
    return (
      <group onClick={onClick}>
        {/* White ABS Motor Body */}
        <RoundedBox
          args={[w * 0.96, h * 0.62, l * 0.98]}
          radius={0.0025}
          smoothness={3}
          position={[0, -h * 0.16, 0]}
          castShadow
          receiveShadow
        >
          <meshPhysicalMaterial {...absPlasticProps('#f8fafc', ghost, selected)} />
        </RoundedBox>

        {/* SPIKE Teal ABS Upper Housing */}
        <RoundedBox
          args={[w * 0.98, h * 0.38, l]}
          radius={0.0025}
          smoothness={3}
          position={[0, h * 0.28, 0]}
          castShadow
          receiveShadow
        >
          <meshPhysicalMaterial {...absPlasticProps(color, ghost, selected)} />
        </RoundedBox>

        {/* Dark-Grey Rotary Output Hub Discs (Left & Right faces) with 4 pin holes */}
        <mesh
          position={[0, 0.002, hubZ]}
          rotation={[0, 0, Math.PI * 0.5]}
          castShadow
        >
          <cylinderGeometry args={[0.0145, 0.0145, w * 1.08, 24]} />
          <meshPhysicalMaterial
            {...absPlasticProps('#475569', ghost, selected)}
            roughness={0.32}
          />
        </mesh>
        {/* Cross-axle center slot cap */}
        <mesh position={[0, 0.002, hubZ]} rotation={[0, 0, Math.PI * 0.5]}>
          <cylinderGeometry args={[0.0045, 0.0045, w * 1.11, 12]} />
          <meshStandardMaterial color="#0f172a" roughness={0.8} />
        </mesh>

        {/* Rear LPF2 socket: black boot, strain relief and cable stub */}
        <mesh position={[0, -0.004, l * 0.5 + 0.0022]} castShadow>
          <boxGeometry args={[0.011, 0.0085, 0.0044]} />
          <meshStandardMaterial color="#18181b" roughness={0.78} />
        </mesh>
        <mesh position={[0, -0.004, l * 0.5 + 0.0056]} rotation={[Math.PI * 0.5, 0, 0]} castShadow>
          <cylinderGeometry args={[0.0018, 0.0026, 0.0042, 12]} />
          <meshStandardMaterial color="#111114" roughness={0.85} />
        </mesh>

        {/* Moulded cable-guide ribs along the housing sides */}
        {[-1, 1].map((sign) => (
          <mesh key={`rib-${sign}`} position={[sign * w * 0.49, -h * 0.05, l * 0.18]}>
            <boxGeometry args={[0.0016, h * 0.2, l * 0.28]} />
            <meshStandardMaterial color="#e2e8f0" roughness={0.35} />
          </mesh>
        ))}
      </group>
    );
  }

  // ==================== 3. SPOKED SPIKE WHEELS WITH MATTE TREAD RINGS ====================
  if (catalogId === 'wheel-56mm' || catalogId === 'wheel-88mm') {
    const radius = (def?.wheelDiameterMm ?? 56) * 0.5 * MM_TO_M;
    const rimRadius = radius * 0.72;
    const rimColor = catalogId === 'wheel-88mm' ? '#06b6d4' : '#009fb7';
    const treadCount = catalogId === 'wheel-88mm' ? 24 : 18;

    return (
      <group rotation={[wheelSpinRad, 0, 0]} onClick={onClick}>
        {/* Outer Matte Rubber Tire carcass (roughness = 0.88) */}
        <mesh castShadow receiveShadow rotation={[0, 0, Math.PI * 0.5]}>
          <cylinderGeometry args={[radius, radius, w, 36, 1, true]} />
          <meshStandardMaterial
            color="#18181b"
            roughness={0.88}
            metalness={0.02}
            normalMap={getAbsPlasticNormalTexture()}
            normalScale={RUBBER_NORMAL_SCALE}
            side={THREE.DoubleSide}
            transparent={ghost}
            opacity={ghost ? 0.55 : 1}
          />
        </mesh>

        {/* Rounded Rubber Shoulders where the tread wraps onto the sidewall */}
        {[-w * 0.5, w * 0.5].map((xSide, idx) => (
          <mesh key={`shoulder-${idx}`} position={[xSide, 0, 0]} rotation={[0, Math.PI * 0.5, 0]}>
            <torusGeometry args={[radius - 0.0022, 0.0026, 10, 32]} />
            <meshStandardMaterial color="#141416" roughness={0.9} metalness={0.02} />
          </mesh>
        ))}

        {/* Left & Right Rubber Tire Sidewalls (annular rings) */}
        {[-w * 0.5, w * 0.5].map((xSide, idx) => (
          <mesh
            key={idx}
            position={[xSide, 0, 0]}
            rotation={[0, idx === 0 ? -Math.PI * 0.5 : Math.PI * 0.5, 0]}
            castShadow
          >
            <ringGeometry args={[rimRadius * 0.96, radius, 36]} />
            <meshStandardMaterial color="#1e293b" roughness={0.88} />
          </mesh>
        ))}

        {/* Circumferential & Lateral Tread Grooves / Lugs */}
        {[-w * 0.24, 0, w * 0.24].map((xRing, idx) => (
          <mesh key={idx} position={[xRing, 0, 0]} rotation={[0, Math.PI * 0.5, 0]}>
            <torusGeometry args={[radius * 0.996, 0.0009, 8, 36]} />
            <meshStandardMaterial color="#09090b" roughness={0.92} />
          </mesh>
        ))}
        {Array.from({ length: treadCount }).map((_, i) => {
          const ang = (i / treadCount) * Math.PI * 2;
          return (
            <mesh
              key={i}
              position={[0, Math.cos(ang) * radius, Math.sin(ang) * radius]}
              rotation={[ang, 0, 0]}
            >
              <boxGeometry args={[w * 0.96, 0.0016, 0.0028]} />
              <meshStandardMaterial color="#0f172a" roughness={0.9} />
            </mesh>
          );
        })}

        {/* Glossy ABS Outer Rim Barrel */}
        <mesh rotation={[0, 0, Math.PI * 0.5]}>
          <cylinderGeometry args={[rimRadius, rimRadius, w * 0.9, 32, 1, true]} />
          <meshPhysicalMaterial
            {...absPlasticProps(rimColor, ghost, selected)}
            side={THREE.DoubleSide}
          />
        </mesh>

        {/* 6 Crisp Radial ABS Wheel Spokes + Center Axle Hub */}
        {[0, 1, 2].map((sIdx) => (
          <mesh
            key={sIdx}
            rotation={[(sIdx * Math.PI) / 3, 0, 0]}
            castShadow
          >
            <boxGeometry args={[w * 0.72, rimRadius * 1.92, 0.0038]} />
            <meshPhysicalMaterial {...absPlasticProps(rimColor, ghost, selected)} />
          </mesh>
        ))}

        {/* Center Axle Boss */}
        <mesh rotation={[0, 0, Math.PI * 0.5]}>
          <cylinderGeometry args={[radius * 0.24, radius * 0.24, w * 0.94, 20]} />
          <meshPhysicalMaterial {...absPlasticProps('#f8fafc', ghost, selected)} />
        </mesh>
      </group>
    );
  }

  // ==================== 4. SPIKE COLOR SENSOR + GLOWING MAT SPOT ====================
  if (catalogId === 'color-sensor') {
    const dropDistM = Math.max(0.004, (sensorHeightMm - 1.2) * MM_TO_M);
    return (
      <group onClick={onClick}>
        {/* White ABS Upper Sensor Body */}
        <RoundedBox
          args={[w, h * 0.65, l]}
          radius={0.002}
          smoothness={2}
          position={[0, h * 0.16, 0]}
          castShadow
          receiveShadow
        >
          <meshPhysicalMaterial {...absPlasticProps('#f8fafc', ghost, selected)} />
        </RoundedBox>
        {/* Black ABS Optical Shroud */}
        <RoundedBox
          args={[w * 0.96, h * 0.36, l * 0.96]}
          radius={0.002}
          smoothness={2}
          position={[0, -h * 0.32, 0]}
          castShadow
        >
          <meshPhysicalMaterial {...absPlasticProps('#18181b', ghost, selected)} />
        </RoundedBox>

        {/* Glowing White Optical Ring Lens facing down */}
        <mesh position={[0, -h * 0.51, -0.002]}>
          <cylinderGeometry args={[0.0068, 0.0068, 0.0025, 20]} />
          <meshStandardMaterial
            color="#ffffff"
            emissive="#ffffff"
            emissiveIntensity={2.5}
          />
        </mesh>

        {/* Dark IR receiver window beside the LED */}
        <mesh position={[0, -h * 0.5, 0.0068]} rotation={[-Math.PI * 0.5, 0, 0]}>
          <planeGeometry args={[0.0055, 0.0042]} />
          <meshPhysicalMaterial
            color="#0b1220"
            roughness={0.08}
            metalness={0.1}
            clearcoat={1}
            emissive="#1e3a8a"
            emissiveIntensity={0.25}
          />
        </mesh>

        {/* LPF2 cable socket on the rear face */}
        <mesh position={[0, -h * 0.02, l * 0.5 + 0.0014]}>
          <boxGeometry args={[0.009, 0.0062, 0.0028]} />
          <meshStandardMaterial color="#18181b" roughness={0.8} />
        </mesh>

        {/* Projected Glowing White LED Spot on the Competition Mat! */}
        {showProjectedSpot && !ghost ? (
          <group position={[0, -dropDistM, -0.002]}>
            <mesh rotation={[-Math.PI * 0.5, 0, 0]}>
              <planeGeometry args={[0.034, 0.034]} />
              <meshBasicMaterial
                map={spotTex}
                transparent
                opacity={0.92}
                depthWrite={false}
                blending={THREE.AdditiveBlending}
              />
            </mesh>
            <pointLight color="#f0f9ff" intensity={0.08} distance={0.075} decay={2} />
          </group>
        ) : null}
      </group>
    );
  }

  // ==================== 6. REAR STEEL CASTER BALL ====================
  if (catalogId === 'caster-ball') {
    return (
      <group onClick={onClick}>
        <mesh castShadow position={[0, 0.005, 0]}>
          <cylinderGeometry args={[0.0125, 0.0135, 0.014, 24]} />
          <meshPhysicalMaterial {...absPlasticProps('#009fb7', ghost, selected)} />
        </mesh>
        <mesh castShadow position={[0, -0.002, 0]}>
          <sphereGeometry args={[0.0098, 28, 28]} />
          <meshStandardMaterial
            color="#e2e8f0"
            metalness={0.96}
            roughness={0.07}
            envMapIntensity={1.5}
          />
        </mesh>
      </group>
    );
  }

  // ==================== 8. TECHNIC FRAMES ====================
  if (catalogId === 'frame-5x7' || catalogId === 'frame-7x11') {
    const rail = 0.008;
    // Perforated side rails at the same 8 mm pitch as a real Technic frame.
    const frameHoles: HoleInstance[] = [];
    for (let i = 0; i < Math.round(lMm / 8); i++) {
      const zOff = (-lMm * 0.5 + 4 + i * 8) * MM_TO_M;
      // Bores open on the OUTER faces of the ±X side rails
      frameHoles.push({ position: [-w * 0.5 - 0.0002, 0, zOff], axis: 'x' });
      frameHoles.push({ position: [w * 0.5 + 0.0002, 0, zOff], axis: 'x' });
    }
    return (
      <group onClick={onClick}>
        <RoundedBox
          args={[w, h, rail]}
          radius={0.0014}
          position={[0, 0, -l * 0.5 + rail * 0.5]}
          castShadow
          receiveShadow
        >
          <meshPhysicalMaterial {...absPlasticProps(color, ghost, selected)} />
        </RoundedBox>
        <RoundedBox
          args={[w, h, rail]}
          radius={0.0014}
          position={[0, 0, l * 0.5 - rail * 0.5]}
          castShadow
          receiveShadow
        >
          <meshPhysicalMaterial {...absPlasticProps(color, ghost, selected)} />
        </RoundedBox>
        <RoundedBox
          args={[rail, h, l - rail * 2]}
          radius={0.0014}
          position={[-w * 0.5 + rail * 0.5, 0, 0]}
          castShadow
          receiveShadow
        >
          <meshPhysicalMaterial {...absPlasticProps(color, ghost, selected)} />
        </RoundedBox>
        <RoundedBox
          args={[rail, h, l - rail * 2]}
          radius={0.0014}
          position={[w * 0.5 - rail * 0.5, 0, 0]}
          castShadow
          receiveShadow
        >
          <meshPhysicalMaterial {...absPlasticProps(color, ghost, selected)} />
        </RoundedBox>

        {!ghost ? <TechnicHoles holes={frameHoles} /> : null}
      </group>
    );
  }

  // ==================== 9. GEARS (real tooth count, pitch, bore & lightening holes) ====================
  const gearTeethCount = GEAR_TEETH[catalogId];
  if (gearTeethCount) {
    const teeth = gearTeethCount;
    const isBevel = catalogId === 'gear-12t' || catalogId === 'gear-20t';
    const pitchRadius = h * 0.5;
    const toothHeight = pitchRadius * 0.15;
    const rootRadius = pitchRadius - toothHeight * 0.35;
    const toothWidth = (Math.PI * 2 * pitchRadius) / teeth / 2.4;
    // A bevelled gear tapers toward its rim; a spur gear is a flat slab.
    const slab = w * 0.86;

    return (
      <group onClick={onClick}>
        {/* Body slab (axis along X, matching the Technic cross-hole) */}
        <mesh castShadow receiveShadow rotation={[0, 0, Math.PI * 0.5]}>
          <cylinderGeometry args={[rootRadius, rootRadius, slab, 32]} />
          <meshPhysicalMaterial {...absPlasticProps(color, ghost, selected)} />
        </mesh>

        {/* Individual teeth around the perimeter */}
        {Array.from({ length: teeth }).map((_, i) => {
          const ang = (i / teeth) * Math.PI * 2;
          return (
            <mesh
              key={i}
              position={[0, Math.cos(ang) * (pitchRadius - toothHeight * 0.5), Math.sin(ang) * (pitchRadius - toothHeight * 0.5)]}
              rotation={[ang, 0, 0]}
              castShadow
            >
              <boxGeometry args={[slab, toothHeight, toothWidth]} />
              <meshPhysicalMaterial {...absPlasticProps(color, ghost, selected)} />
            </mesh>
          );
        })}

        {/* Bevelled face on the 20T bevel gear so it mates against a 12T drive */}
        {isBevel ? (
          <mesh position={[slab * 0.34, 0, 0]} rotation={[0, 0, Math.PI * 0.5]} castShadow>
            <cylinderGeometry args={[rootRadius * 0.86, rootRadius, w * 0.28, 28]} />
            <meshPhysicalMaterial {...absPlasticProps(color, ghost, selected)} />
          </mesh>
        ) : null}

        {/* Axle bore and lightening holes, drawn on the actual slab faces */}
        {[slab * 0.5 + 0.0002, -slab * 0.5 - 0.0002].map((xFace, face) => {
          const faceHoles: HoleInstance[] = [
            { position: [xFace, 0, 0], axis: 'x' },
          ];
          const lighteningCount = isBevel ? 0 : 6;
          for (let i = 0; i < lighteningCount; i++) {
            const ang = (i / lighteningCount) * Math.PI * 2 + Math.PI / lighteningCount;
            faceHoles.push({
              position: [xFace, Math.cos(ang) * rootRadius * 0.62, Math.sin(ang) * rootRadius * 0.62],
              axis: 'x',
            });
          }
          return (
            <React.Fragment key={`faces-${face}`}>
              <TechnicHoles holes={[faceHoles[0]]} radius={TECHNIC_HOLE_RADIUS * 0.72} />
              {lighteningCount > 0 ? (
                <TechnicHoles holes={faceHoles.slice(1)} radius={rootRadius * 0.16} />
              ) : null}
            </React.Fragment>
          );
        })}
      </group>
    );
  }

  // ==================== 9c. BUSHINGS ====================
  if (catalogId === 'bushing-half' || catalogId === 'bushing-full') {
    const thickness = catalogId === 'bushing-half' ? 0.004 : 0.008;
    return (
      <group onClick={onClick}>
        <mesh rotation={[Math.PI * 0.5, 0, 0]} castShadow receiveShadow>
          <cylinderGeometry args={[0.0042, 0.0042, thickness, 18]} />
          <meshPhysicalMaterial {...absPlasticProps(color, ghost, selected)} roughness={0.4} />
        </mesh>
        <mesh rotation={[Math.PI * 0.5, 0, 0]}>
          <cylinderGeometry args={[0.0024, 0.0024, thickness * 1.04, 12]} />
          <meshStandardMaterial color="#0a0e15" roughness={0.9} />
        </mesh>
      </group>
    );
  }

  // ==================== 9d. AXLE-PIN 2L & PERPENDICULAR CONNECTOR ====================
  if (catalogId === 'axle-pin-2l') {
    return (
      <group onClick={onClick}>
        <mesh position={[0, 0, -l * 0.24]} rotation={[Math.PI * 0.5, 0, 0]} castShadow>
          <cylinderGeometry args={[TECHNIC_HOLE_RADIUS, TECHNIC_HOLE_RADIUS, l * 0.5, 16]} />
          <meshPhysicalMaterial {...absPlasticProps(color, ghost, selected)} roughness={0.45} />
        </mesh>
        <mesh position={[0, 0, l * 0.26]} rotation={[Math.PI * 0.5, 0, 0]} castShadow>
          <cylinderGeometry args={[0.0034, 0.0034, 0.0028, 16]} />
          <meshPhysicalMaterial {...absPlasticProps('#18181b', ghost, selected)} roughness={0.45} />
        </mesh>
      </group>
    );
  }

  if (catalogId === 'connector-perp-3l') {
    return (
      <group onClick={onClick}>
        <RoundedBox args={[0.008, 0.008, l * 0.9]} radius={0.0012} castShadow receiveShadow>
          <meshPhysicalMaterial {...absPlasticProps(color, ghost, selected)} roughness={0.42} />
        </RoundedBox>
        <mesh rotation={[Math.PI * 0.5, 0, 0]} position={[0, h * 0.42, 0]} castShadow>
          <cylinderGeometry args={[0.0048, 0.0048, h * 0.7, 16]} />
          <meshPhysicalMaterial {...absPlasticProps(color, ghost, selected)} roughness={0.42} />
        </mesh>
        {!ghost ? (
          <TechnicHoles
            holes={[
              { position: [0, h * 0.82, 0], axis: 'y' },
              { position: [0, 0, -l * 0.3], axis: 'x' },
              { position: [0, 0, l * 0.3], axis: 'x' },
            ]}
            radius={TECHNIC_HOLE_RADIUS * 0.85}
          />
        ) : null}
      </group>
    );
  }

  // ==================== 9e. BENT (L-SHAPED) 3x5 LIFTARM ====================
  if (catalogId === 'beam-l-3x5') {
    const longArm = 0.040;
    const shortArm = 0.024;
    const lHoles: HoleInstance[] = [];
    for (let i = 0; i < 5; i++) {
      lHoles.push({ position: [0, 0, (-longArm * 0.5 + 0.004 + i * 0.008)], axis: 'x' });
    }
    for (let i = 1; i < 3; i++) {
      lHoles.push({ position: [-shortArm * 0.5 + 0.004 + i * 0.008, 0, longArm * 0.5 - 0.004], axis: 'z' });
    }
    return (
      <group onClick={onClick}>
        <RoundedBox
          args={[0.008, 0.008, longArm - 0.008]}
          radius={0.0016}
          position={[0, 0, 0.004]}
          castShadow
          receiveShadow
        >
          <meshPhysicalMaterial {...absPlasticProps(color, ghost, selected)} />
        </RoundedBox>
        <RoundedBox
          args={[shortArm, 0.008, 0.008]}
          radius={0.0016}
          position={[-0.008, 0, longArm * 0.5 - 0.004]}
          castShadow
          receiveShadow
        >
          <meshPhysicalMaterial {...absPlasticProps(color, ghost, selected)} />
        </RoundedBox>
        {!ghost ? <TechnicHoles holes={lHoles} radius={TECHNIC_HOLE_RADIUS * 0.9} /> : null}
      </group>
    );
  }

  // ==================== 10. TECHNIC LIFTARMS ====================
  const modulesCount = Math.max(1, Math.round(lMm / 8));
  const isBeam = catalogId.startsWith('beam-');

  if (isBeam) {
    const holePitchZ: HoleInstance[] = [];
    for (let i = 0; i < modulesCount; i++) {
      const zOff = (-lMm * 0.5 + 4 + i * 8) * MM_TO_M;
      holePitchZ.push({ position: [w * 0.5 + 0.0002, 0, zOff], axis: 'x' });
      holePitchZ.push({ position: [-w * 0.5 - 0.0002, 0, zOff], axis: 'x' });
    }

    return (
      <group onClick={onClick}>
        <RoundedBox
          args={[w, h, Math.max(h, l - h)]}
          radius={0.0016}
          smoothness={2}
          castShadow
          receiveShadow
        >
          <meshPhysicalMaterial {...absPlasticProps(color, ghost, selected)} />
        </RoundedBox>
        {/* Rounded liftarm ends: semicircular caps, the real liftarm silhouette */}
        {[-1, 1].map((sign) => (
          <mesh
            key={`end-${sign}`}
            position={[0, 0, sign * (l * 0.5 - h * 0.5)]}
            rotation={[0, 0, Math.PI * 0.5]}
            castShadow
            receiveShadow
          >
            <cylinderGeometry args={[h * 0.5, h * 0.5, w, 24]} />
            <meshPhysicalMaterial {...absPlasticProps(color, ghost, selected)} />
          </mesh>
        ))}
        {!ghost ? <TechnicHoles holes={holePitchZ} /> : null}
      </group>
    );
  }

  // ==================== 11. CROSS AXLE ====================
  if (AXLE_IDS.includes(catalogId) && axleGeometry) {
    return (
      <mesh geometry={axleGeometry} castShadow receiveShadow onClick={onClick}>
        <meshPhysicalMaterial {...absPlasticProps(color, ghost, selected)} />
      </mesh>
    );
  }

  // ==================== 12. FRICTION PIN ====================
  if (
    catalogId === 'pin-2m' ||
    catalogId === 'pin-3l-blue' ||
    catalogId === 'pin-frictionless-3l'
  ) {
    return (
      <group onClick={onClick}>
        <mesh rotation={[Math.PI * 0.5, 0, 0]} castShadow receiveShadow>
          <cylinderGeometry args={[TECHNIC_HOLE_RADIUS, TECHNIC_HOLE_RADIUS, l * 0.96, 18]} />
          <meshPhysicalMaterial {...absPlasticProps(color, ghost, selected)} roughness={0.42} />
        </mesh>
        {/* Mushroom head and the friction ridge rings either side */}
        <mesh position={[0, 0, l * 0.44]} rotation={[Math.PI * 0.5, 0, 0]} castShadow>
          <cylinderGeometry args={[0.0034, 0.0034, 0.0028, 18]} />
          <meshPhysicalMaterial {...absPlasticProps(color, ghost, selected)} roughness={0.42} />
        </mesh>
        {(catalogId === 'pin-2m' ? [-l * 0.22, l * 0.22] : []).map((zOff, i) => (
          <mesh key={i} position={[0, 0, zOff]} rotation={[Math.PI * 0.5, 0, 0]}>
            <torusGeometry args={[TECHNIC_HOLE_RADIUS * 0.99, 0.0005, 6, 18]} />
            <meshStandardMaterial color="#0f172a" roughness={0.7} />
          </mesh>
        ))}
      </group>
    );
  }

  // ==================== 13. GENERIC MOUNDED PART / BUMPER ====================
  return (
    <group onClick={onClick}>
      <RoundedBox args={[w, h, l]} radius={0.0016} smoothness={2} castShadow receiveShadow>
        <meshPhysicalMaterial {...absPlasticProps(color, ghost, selected)} />
      </RoundedBox>
    </group>
  );
};
