import { useEffect } from 'react';
import type { Engine } from '../engine/types';
import { elementForKey, levelFromModifiers } from '../input/keys';
import { beatTicks, gridStep } from '../model';
import { currentPattern } from '../store/appStore';
import { useAppStore } from '../store/context';
import { emitPad } from './padEvents';
import { isTextField } from './useShortcuts';

/**
 * The computer keyboard as a drum kit.
 *
 * A drum key always plays its sound. Then, depending on the mode:
 * - recording: the hit is recorded where it was heard (`Engine.strike`);
 * - step input: the hit is placed at the cursor; the cursor moves on when every drum key is
 *   released, so keys pressed together (kick + crash) land on the same step.
 *
 * Keys are physical positions (`KeyboardEvent.code`). Shift = accent, Alt = ghost.
 * Ctrl (and AltGr, which is Ctrl+Alt) is left to the shortcuts.
 */
export function useDrumKeys(engine: Engine) {
  const store = useAppStore();

  useEffect(() => {
    /** Drum keys held down in step input. */
    const held = new Set<string>();

    const stepKey = (e: KeyboardEvent): boolean => {
      const s = store.getState();
      const pattern = currentPattern(s);
      const beatCells = Math.max(
        1,
        Math.round(beatTicks(pattern.timeSignature) / gridStep(pattern.gridDivision)),
      );
      switch (e.code) {
        case 'ArrowLeft':
          s.moveStepCursor(e.shiftKey ? -beatCells : -1);
          return true;
        case 'ArrowRight':
          s.moveStepCursor(e.shiftKey ? beatCells : 1);
          return true;
        case 'Home':
          s.setStepCursor(0);
          return true;
        case 'End':
          s.setStepCursor(-1);
          return true;
        case 'Delete':
          s.clearStep();
          return true;
        case 'Backspace':
          s.moveStepCursor(-1);
          s.clearStep();
          return true;
        case 'Escape':
          s.setStepMode(false);
          return true;
        default:
          return false;
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (isTextField(e.target) || e.ctrlKey || e.metaKey) return;
      const s = store.getState();

      if (s.stepMode && stepKey(e)) {
        e.preventDefault();
        return;
      }

      const element = elementForKey(s.history.present.kit, e.code);
      if (!element) return;
      // Also stops Alt from reaching the window menu, and letters from searching in a select.
      e.preventDefault();
      if (e.repeat) return;

      const level = levelFromModifiers(e);
      // Plays the sound; resolves to the tick heard when the key was pressed.
      const heard = engine.strike(element.id, level, e.timeStamp);
      emitPad(element.id);

      if (s.take) {
        void heard.then((tick) => {
          if (tick !== null) store.getState().recordHit(element.id, tick, level);
        });
      } else if (s.stepMode) {
        s.stepHit(element.id, level);
        held.add(e.code);
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      // A lone Alt press would otherwise move the focus to the window menu.
      if (e.key === 'Alt') e.preventDefault();
      if (!held.delete(e.code) || held.size > 0) return;
      const s = store.getState();
      if (s.stepMode && s.autoAdvance) s.moveStepCursor(1);
    };

    const onBlur = () => held.clear();

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [engine, store]);
}
