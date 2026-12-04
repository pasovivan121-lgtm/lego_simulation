import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { registerExportable, unregisterExportable } from '../export/sceneRegistry';

interface ExportableGroupProps {
  exportKey: string;
  children: React.ReactNode;
}

/**
 * Transparent wrapper that exposes a live scene-graph node to the Download Model
 * menu without changing any of its transforms, materials or physics.
 */
export const ExportableGroup: React.FC<ExportableGroupProps> = ({ exportKey, children }) => {
  const ref = useRef<THREE.Group>(null);

  useEffect(() => {
    const object = ref.current;
    if (!object) return;
    registerExportable(exportKey, object);
    return () => unregisterExportable(exportKey, object);
  }, [exportKey]);

  return <group ref={ref}>{children}</group>;
};
