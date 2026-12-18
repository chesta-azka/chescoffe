'use client';

export const ADMIN_SOUND_STORAGE_KEY = 'chescoffe_admin_sound_enabled';

let sharedAudioContext: AudioContext | null = null;
let audioUnlockedByGesture = false;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!AudioCtx) return null;

  if (!sharedAudioContext) {
    sharedAudioContext = new AudioCtx();
  }
  return sharedAudioContext;
}

/**
 * Returns true if the browser Web Audio API context is currently running
 * and unlocked by a user interaction.
 */
export function isOrderAudioUnlocked(): boolean {
  if (typeof window === 'undefined') return false;
  if (sharedAudioContext && sharedAudioContext.state === 'running') {
    return true;
  }
  return audioUnlockedByGesture;
}

/**
 * Unlocks Web Audio API on an explicit user click (such as the top audio banner
 * or "Tes Suara" button) so future incoming orders can chime automatically.
 */
export async function unlockOrderAudio(): Promise<boolean> {
  try {
    const ctx = getAudioContext();
    if (!ctx) return false;
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }
    if (ctx.state === 'running') {
      audioUnlockedByGesture = true;
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export function loadAdminSoundEnabled(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    const raw = window.localStorage.getItem(ADMIN_SOUND_STORAGE_KEY);
    if (raw === null) return true;
    return raw !== 'false';
  } catch {
    return true;
  }
}

export function saveAdminSoundEnabled(enabled: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(ADMIN_SOUND_STORAGE_KEY, enabled ? 'true' : 'false');
  } catch {
    // Ignore localStorage unavailability
  }
}

/**
 * Plays a clear 2-tap F&B bell chime via Web Audio API (no external .mp3 files).
 * Safely unlocks suspended AudioContext when triggered from a user gesture ("Tes Suara").
 */
export function playNewOrderBeep(): boolean {
  try {
    const ctx = getAudioContext();
    if (!ctx) return false;

    if (ctx.state === 'suspended') {
      void ctx.resume().then(() => {
        if (ctx.state === 'running') {
          audioUnlockedByGesture = true;
        }
      });
    } else if (ctx.state === 'running') {
      audioUnlockedByGesture = true;
    }

    const now = ctx.currentTime;
    // Crisp 2-chime restaurant counter bell (A5 -> E6, repeated softly as 2nd tap)
    const notes = [
      { freq: 880, start: now, duration: 0.16, peak: 0.14 },
      { freq: 1318.51, start: now + 0.12, duration: 0.28, peak: 0.16 },
      { freq: 880, start: now + 0.42, duration: 0.14, peak: 0.11 },
      { freq: 1318.51, start: now + 0.54, duration: 0.3, peak: 0.14 },
    ];

    for (const note of notes) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(note.freq, note.start);

      gain.gain.setValueAtTime(0.0001, note.start);
      gain.gain.exponentialRampToValueAtTime(note.peak, note.start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, note.start + note.duration);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(note.start);
      osc.stop(note.start + note.duration + 0.02);
    }

    return true;
  } catch {
    return false;
  }
}

/**
 * Plays a distinct urgent alert tone via Web Audio API when an order enters
 * STOK_HABIS_REFUND or PERLU_CEK_ADMIN (late payment / manual admin intervention).
 */
export function playUrgentOrderAlarm(): boolean {
  try {
    const ctx = getAudioContext();
    if (!ctx) return false;

    if (ctx.state === 'suspended') {
      void ctx.resume();
    }

    const now = ctx.currentTime;
    const notes = [
      { freq: 987.77, start: now, duration: 0.14, peak: 0.18 },
      { freq: 783.99, start: now + 0.16, duration: 0.14, peak: 0.18 },
      { freq: 987.77, start: now + 0.34, duration: 0.14, peak: 0.18 },
      { freq: 783.99, start: now + 0.5, duration: 0.22, peak: 0.18 },
    ];

    for (const note of notes) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(note.freq, note.start);

      gain.gain.setValueAtTime(0.0001, note.start);
      gain.gain.exponentialRampToValueAtTime(note.peak, note.start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, note.start + note.duration);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(note.start);
      osc.stop(note.start + note.duration + 0.02);
    }

    return true;
  } catch {
    return false;
  }
}
