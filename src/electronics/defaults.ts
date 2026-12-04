import { ElectronicsConfig } from './hardwareTypes';
import { ELECTRONICS_TEMPLATES } from './templates';

/**
 * A brand-new DIY bench: Arduino Uno + L298N + HC-SR04, fully wired with
 * conflict-free pins, so switching to DIY mode always lands on a working setup.
 */
export function createDefaultElectronics(): ElectronicsConfig {
  const built = ELECTRONICS_TEMPLATES[0].build();
  return {
    boardId: built.boardId,
    components: built.components,
    chassis: null,
    language: built.language,
    arduinoSketch: built.arduinoSketch,
    micropythonSketch: built.micropythonSketch,
    lidar3d: true,
  };
}
