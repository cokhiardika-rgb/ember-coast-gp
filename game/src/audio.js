// All sound is generated in code with WebAudio: an engine hum that follows speed,
// countdown beeps and a lap chime. No audio files, no network. Audio only starts after
// a user gesture; headless screenshot runs never create it.

export function createAudio() {
  let ctx = null;
  let engine = null;
  let engineGain = null;
  let enabled = false;

  function ensure() {
    if (ctx) return true;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      ctx = new AC();
      engine = ctx.createOscillator();
      engine.type = 'sawtooth';
      engine.frequency.value = 55;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 420;
      engineGain = ctx.createGain();
      engineGain.gain.value = 0;
      engine.connect(filter);
      filter.connect(engineGain);
      engineGain.connect(ctx.destination);
      engine.start();
      enabled = true;
      return true;
    } catch {
      return false;
    }
  }

  function beep(freq, when, dur, gainValue) {
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0, when);
    gain.gain.linearRampToValueAtTime(gainValue, when + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, when + dur);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(when);
    osc.stop(when + dur + 0.05);
  }

  return {
    /** Call from a user gesture; resumes the context browsers start suspended. */
    unlock() {
      if (ensure() && ctx.state === 'suspended') ctx.resume().catch(() => {});
    },
    /** Engine pitch and volume follow the car's speed, 0..1. */
    engine(speed01) {
      if (!enabled || !ctx) return;
      const t = ctx.currentTime;
      engine.frequency.setTargetAtTime(52 + speed01 * 165, t, 0.06);
      engineGain.gain.setTargetAtTime(0.02 + speed01 * 0.05, t, 0.08);
    },
    engineOff() {
      if (!enabled || !ctx) return;
      engineGain.gain.setTargetAtTime(0, ctx.currentTime, 0.05);
    },
    countdown(final) {
      if (!ensure()) return;
      beep(final ? 880 : 440, ctx.currentTime, final ? 0.45 : 0.18, 0.16);
    },
    lap() {
      if (!ensure()) return;
      const t = ctx.currentTime;
      beep(660, t, 0.12, 0.14);
      beep(990, t + 0.11, 0.2, 0.14);
    },
    finish() {
      if (!ensure()) return;
      const t = ctx.currentTime;
      [523, 659, 784, 1047].forEach((f, i) => beep(f, t + i * 0.13, 0.22, 0.15));
    },
  };
}
