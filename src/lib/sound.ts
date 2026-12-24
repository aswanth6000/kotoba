let audioContext: AudioContext | null = null;

function context() {
  if (typeof window === "undefined") return null;
  const AudioContextClass = window.AudioContext;
  if (!AudioContextClass) return null;
  audioContext ??= new AudioContextClass();
  if (audioContext.state === "suspended") void audioContext.resume();
  return audioContext;
}

function tone(frequency: number, duration = 0.055, volume = 0.035, delay = 0) {
  const ctx = context();
  if (!ctx) return;
  const start = ctx.currentTime + delay;
  const oscillator = ctx.createOscillator();
  const gain = ctx.createGain();
  oscillator.type = "sine";
  oscillator.frequency.setValueAtTime(frequency, start);
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(volume, start + 0.008);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
  oscillator.connect(gain);
  gain.connect(ctx.destination);
  oscillator.start(start);
  oscillator.stop(start + duration + 0.01);
}

export function playKey(enabled: boolean) {
  if (enabled) tone(445, 0.035, 0.018);
}

export function playSubmit(enabled: boolean) {
  if (enabled) tone(285, 0.065, 0.03);
}

export function playReveal(enabled: boolean, marks: string[]) {
  if (!enabled) return;
  marks.forEach((mark, index) => {
    const base = mark === "correct" ? 620 : mark === "present" ? 475 : 330;
    tone(base, 0.06, 0.025, index * 0.055);
  });
}

export function playWin(enabled: boolean) {
  if (!enabled) return;
  [523, 659, 784].forEach((frequency, index) => tone(frequency, 0.16, 0.04, index * 0.14));
}
