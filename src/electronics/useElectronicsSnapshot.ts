import { useEffect, useState } from 'react';
import { electronicsRuntime, ElectronicsSnapshot } from './runtime';

/** Subscribes a React view to the live hardware bridge (pins, serial, sensors). */
export function useElectronicsSnapshot(): ElectronicsSnapshot {
  const [snapshot, setSnapshot] = useState<ElectronicsSnapshot>(() =>
    electronicsRuntime.getSnapshot()
  );

  useEffect(() => {
    const unsubscribe = electronicsRuntime.subscribe(() => {
      setSnapshot(electronicsRuntime.getSnapshot());
    });
    return () => {
      unsubscribe();
    };
  }, []);

  return snapshot;
}
