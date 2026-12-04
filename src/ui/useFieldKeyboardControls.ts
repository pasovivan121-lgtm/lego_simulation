import { useEffect } from 'react';
import { useProjectStore } from '../projects/useProjectStore';

// Only text-entry controls swallow arrows: after clicking a toolbar button the
// user still expects the keyboard to nudge the selected prop.
const EDITABLE_TAGS = new Set(['INPUT', 'TEXTAREA', 'SELECT', 'OPTION']);

/**
 * Arrow-key field navigation for the selected mission prop / Tinkercad object.
 *
 *   ←/→/↑/↓        move 5 mm on the mat plane (Y locked)
 *   Shift + arrow  fine 1 mm nudge
 *   Ctrl + ←/→     rotate 5° about Y
 *   [ / ]          rotate 5° about Y
 *   Shift + rotate 1°
 *   Escape         deselect
 *
 * Lives on `window` so it works identically in the 3D viewport and the
 * top-down alignment view, and bails out whenever the user is typing in the
 * Monaco editor, a form control or a modal dialog.
 */
export function useFieldKeyboardControls(): void {
  useEffect(() => {
    const isTypingTarget = (target: EventTarget | null): boolean => {
      const el = target as HTMLElement | null;
      if (!el) return false;
      if (EDITABLE_TAGS.has(el.tagName)) return true;
      if (el.isContentEditable) return true;
      if (el.closest('.monaco-editor, [data-keyboard-guard], [role="dialog"], [aria-modal="true"]')) {
        return true;
      }
      return document.querySelector('dialog[open]') !== null;
    };

    const onKeyDown = (ev: KeyboardEvent) => {
      const state = useProjectStore.getState();
      if (state.workspaceMode !== 'simulator' && state.workspaceMode !== 'mission-editor') return;
      if (isTypingTarget(ev.target)) return;
      if (ev.altKey) return;

      if (ev.key === 'Escape' && state.selectedMissionModelId) {
        state.selectMissionModel(null);
        ev.preventDefault();
        return;
      }
      if (!state.selectedMissionModelId) return;

      const fine = ev.shiftKey;
      const stepMm = fine ? 1 : 5;
      const stepDeg = fine ? 1 : 5;
      const rotateModifier = ev.ctrlKey || ev.metaKey;

      let handled = true;

      if (ev.key === '[' || ev.key === ']') {
        state.nudgeSelectedMissionModel(0, 0, ev.key === '[' ? -stepDeg : stepDeg);
      } else if (ev.key === 'ArrowLeft' && rotateModifier) {
        state.nudgeSelectedMissionModel(0, 0, -stepDeg);
      } else if (ev.key === 'ArrowRight' && rotateModifier) {
        state.nudgeSelectedMissionModel(0, 0, stepDeg);
      } else if (rotateModifier) {
        handled = false;
      } else if (ev.key === 'ArrowUp') {
        // Screen-up = away from the viewer = +fieldZ (toward the far wall).
        state.nudgeSelectedMissionModel(0, stepMm, 0);
      } else if (ev.key === 'ArrowDown') {
        state.nudgeSelectedMissionModel(0, -stepMm, 0);
      } else if (ev.key === 'ArrowLeft') {
        state.nudgeSelectedMissionModel(-stepMm, 0, 0);
      } else if (ev.key === 'ArrowRight') {
        state.nudgeSelectedMissionModel(stepMm, 0, 0);
      } else {
        handled = false;
      }

      if (handled) {
        ev.preventDefault();
        ev.stopPropagation();
      }
    };

    window.addEventListener('keydown', onKeyDown, { capture: true });
    return () => window.removeEventListener('keydown', onKeyDown, { capture: true });
  }, []);
}
