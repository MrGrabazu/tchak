import { useEffect } from 'react';
import type { Engine } from '../engine/types';
import { elementForMidiNote, parseMidiHit } from '../input/midiMap';
import {
  connectMidiInput,
  disconnectMidiInput,
  listMidiInputs,
  onMidiMessage,
} from '../platform/midi';
import { useAppStore } from '../store/context';
import { midiStore } from '../store/midiStore';
import { emitPad } from './padEvents';

/**
 * Pads struck together (kick + crash) arrive a few milliseconds apart: in step input, the
 * cursor moves on only after this long without a new hit, so they land on the same step.
 */
const CHORD_MS = 60;

const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** Scans the MIDI inputs plugged in. */
export async function refreshMidiDevices(): Promise<string[]> {
  try {
    const devices = await listMidiInputs();
    midiStore.getState().setDevices(devices);
    return devices;
  } catch (e) {
    midiStore.getState().setStatus('error', errorText(e));
    return [];
  }
}

/** Opens a device (and remembers it), or closes the current one with `null`. */
export async function openMidiDevice(device: string | null): Promise<void> {
  const midi = midiStore.getState();
  midi.setDevice(device);
  if (device === null) {
    midi.setStatus('off');
    await disconnectMidiInput().catch(() => {});
    return;
  }
  midi.setStatus('connecting');
  try {
    await connectMidiInput(device);
    midiStore.getState().setStatus('connected');
  } catch (e) {
    midiStore.getState().setStatus('error', errorText(e));
  }
}

/**
 * The electronic drum kit: each pad plays its sound, lights its row, and is recorded or
 * placed at the cursor, like the keyboard (see `useDrumKeys`), with the velocity played.
 * In learn mode the next pad struck is assigned to the element being learned.
 */
export function useMidiDrums(engine: Engine) {
  const store = useAppStore();

  // Reopen the device used last time. It stays open as long as the app runs (closing it on
  // unmount would race with the reopening of React's development double mount).
  useEffect(() => {
    const { device, status } = midiStore.getState();
    if (device && status === 'off') void openMidiDevice(device);
  }, []);

  // The native engine plays the pads itself: tell it which element each note plays, again
  // whenever the kit or the learned notes change.
  useEffect(() => {
    if (!engine.playsPads) return;
    let sentKit: unknown = null;
    let sentOverrides: unknown = null;
    const sync = () => {
      const kit = store.getState().history.present.kit;
      const { overrides } = midiStore.getState();
      if (kit === sentKit && overrides === sentOverrides) return;
      sentKit = kit;
      sentOverrides = overrides;
      engine.setPadElements(
        Array.from(
          { length: 128 },
          (_, note) => elementForMidiNote(note, kit, overrides)?.id ?? null,
        ),
      );
    };
    sync();
    const stopApp = store.subscribe(sync);
    const stopMidi = midiStore.subscribe(sync);
    return () => {
      stopApp();
      stopMidi();
    };
  }, [engine, store]);

  useEffect(() => {
    let advance: ReturnType<typeof setTimeout> | undefined;

    const stop = onMidiMessage((data, timeStamp, native) => {
      const hit = parseMidiHit(data);
      if (!hit) return;
      const midi = midiStore.getState();
      const s = store.getState();
      const kit = s.history.present.kit;

      if (midi.learning) {
        midi.setNote(hit.note, midi.learning);
      }
      const element = elementForMidiNote(hit.note, kit, midiStore.getState().overrides);
      midi.setLastHit({ ...hit, elementId: element?.id ?? null });
      if (!element) return;

      // The native engine has already played the pad and timed it on the audio clock;
      // otherwise the page plays it now.
      const heard = native?.played
        ? Promise.resolve(native.heardTick)
        : engine.strike(element.id, hit.velocity, timeStamp);
      emitPad(element.id);
      if (midi.learning) return;

      if (s.take) {
        void heard.then((tick) => {
          if (tick !== null) store.getState().recordHit(element.id, tick, hit.velocity);
        });
      } else if (s.stepMode) {
        s.stepHit(element.id, hit.velocity);
        clearTimeout(advance);
        if (s.autoAdvance) {
          advance = setTimeout(() => {
            if (store.getState().stepMode) store.getState().moveStepCursor(1);
          }, CHORD_MS);
        }
      }
    });
    return () => {
      stop();
      clearTimeout(advance);
    };
  }, [engine, store]);
}
