let audioCtx = null;

function getAudioContext() {
  if (typeof window === "undefined") return null;
  const AudioContextClass = window.AudioContext || window.webkitAudioContext;
  if (!AudioContextClass) return null;

  if (!audioCtx) {
    audioCtx = new AudioContextClass();
  }
  if (audioCtx.state === "suspended") {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function playTone({
  frequency = 440,
  endFrequency = null,
  duration = 0.08,
  type = "sine",
  gain = 0.12,
  delay = 0,
}) {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    const startTime = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gainNode = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(frequency, startTime);
    if (endFrequency !== null) {
      osc.frequency.exponentialRampToValueAtTime(
        Math.max(20, endFrequency),
        startTime + duration
      );
    }

    gainNode.gain.setValueAtTime(0.0001, startTime);
    gainNode.gain.linearRampToValueAtTime(gain, startTime + 0.01);
    gainNode.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    osc.connect(gainNode);
    gainNode.connect(ctx.destination);

    osc.start(startTime);
    osc.stop(startTime + duration + 0.02);
  } catch {
    // Ignore audio errors on restricted devices
  }
}

export function playTick(enabled = true) {
  if (!enabled) return;
  playTone({
    frequency: 720,
    endFrequency: 480,
    duration: 0.045,
    type: "triangle",
    gain: 0.08,
  });
}

export function playSuccess(enabled = true) {
  if (!enabled) return;
  playTone({ frequency: 523.25, duration: 0.09, type: "sine", gain: 0.11, delay: 0 });
  playTone({
    frequency: 659.25,
    duration: 0.14,
    type: "sine",
    gain: 0.12,
    delay: 0.07,
  });
}

export function playTimerDone(enabled = true) {
  if (!enabled) return;
  playTone({ frequency: 587.33, duration: 0.12, type: "triangle", gain: 0.14, delay: 0 });
  playTone({
    frequency: 783.99,
    duration: 0.12,
    type: "triangle",
    gain: 0.14,
    delay: 0.12,
  });
  playTone({
    frequency: 1046.5,
    duration: 0.28,
    type: "triangle",
    gain: 0.16,
    delay: 0.24,
  });
}

export function playLevelUp(enabled = true) {
  if (!enabled) return;
  const notes = [523.25, 659.25, 783.99, 1046.5];
  notes.forEach((freq, index) => {
    playTone({
      frequency: freq,
      duration: index === notes.length - 1 ? 0.36 : 0.11,
      type: "triangle",
      gain: 0.14,
      delay: index * 0.09,
    });
  });
}

export function playPurchase(enabled = true) {
  if (!enabled) return;
  playTone({ frequency: 880, duration: 0.07, type: "sine", gain: 0.1, delay: 0 });
  playTone({
    frequency: 1174.66,
    duration: 0.16,
    type: "sine",
    gain: 0.12,
    delay: 0.06,
  });
}
