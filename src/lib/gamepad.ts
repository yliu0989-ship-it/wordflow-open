export interface StudyGamepadLike {
  connected: boolean;
  mapping: string;
  id: string;
  index: number;
  buttons: ReadonlyArray<{ value?: number; pressed?: boolean }>;
  vibrationActuator?: {
    playEffect?: (
      type: 'dual-rumble',
      params?: { duration?: number; startDelay?: number; strongMagnitude?: number; weakMagnitude?: number },
    ) => Promise<string>;
  } | null;
  hapticActuators?: ReadonlyArray<{ pulse?: (value: number, duration: number) => Promise<boolean> }>;
}

export type GamepadAction = 'known' | 'unknown' | 'speak';

// Standard Gamepad layout: A (DualSense ×) = 0, L2/LT = 6, R2/RT = 7.
export function selectStudyGamepad(
  pads: StudyGamepadLike[],
  previousIdentity = '',
): StudyGamepadLike | undefined {
  const standard = pads.filter((p) => p?.connected && p.mapping === 'standard' && p.buttons.length >= 8);
  return (
    standard.find((p) => `${p.index}:${p.id}` === previousIdentity) ||
    standard.find((p) => /flydigi|飞智/i.test(p.id)) ||
    standard[0]
  );
}

export function hasGamepadRumble(pad: StudyGamepadLike | null | undefined): boolean {
  return (
    !!pad &&
    (typeof pad.vibrationActuator?.playEffect === 'function' ||
      !!pad.hapticActuators?.some((a) => typeof a.pulse === 'function'))
  );
}

export function createGamepadReader() {
  let identity: string | null = null;
  let held = [false, false, false];
  let armed = false;
  return {
    reset() {
      identity = null;
      armed = false;
    },
    read(pad: StudyGamepadLike | null | undefined): GamepadAction | null {
      if (!pad?.connected || pad.mapping !== 'standard' || pad.buttons.length < 8) {
        this.reset();
        return null;
      }
      const key = `${pad.index}:${pad.id}`;
      if (key !== identity) {
        identity = key;
        held = [false, false, false];
        armed = false;
      }
      const next = [0, 6, 7].map((index, i) => {
        const button = pad.buttons[index];
        const value = Math.max(button.value || 0, button.pressed ? 1 : 0);
        return value >= (held[i] ? 0.2 : 0.55);
      });
      const edges = next.map((down, i) => down && !held[i]);
      held = next;
      if (!armed) {
        armed = next.every((down) => !down);
        return null;
      }
      if (next[1] && next[2]) return null;
      if (edges[1]) return 'unknown';
      if (edges[2]) return 'known';
      if (edges[0] && !next[1] && !next[2]) return 'speak';
      return null;
    },
  };
}

export async function rumbleKnown(pad: StudyGamepadLike): Promise<boolean> {
  try {
    const actuator = pad.vibrationActuator;
    if (typeof actuator?.playEffect === 'function') {
      try {
        const result = await actuator.playEffect('dual-rumble', {
          duration: 120,
          startDelay: 0,
          strongMagnitude: 0.45,
          weakMagnitude: 0.65,
        });
        if (result === 'complete' || result === 'preempted') return true;
      } catch {
        // Fallback to older pulse interface if supplied.
      }
    }
    const pulse = pad.hapticActuators?.find((a) => typeof a.pulse === 'function');
    return pulse?.pulse ? await pulse.pulse(0.5, 120) : false;
  } catch {
    return false;
  }
}
