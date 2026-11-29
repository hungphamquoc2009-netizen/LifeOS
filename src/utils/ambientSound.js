let ambientCtx = null;
let activeNodes = null;
let currentMode = "off";
let currentVolume = 0.25;

function getAudioContext() {
  if (typeof window === "undefined") return null;
  const AudioContextClass = window.AudioContext || window.webkitAudioContext;
  if (!AudioContextClass) return null;
  if (!ambientCtx) {
    ambientCtx = new AudioContextClass();
  }
  if (ambientCtx.state === "suspended") {
    ambientCtx.resume().catch(() => {});
  }
  return ambientCtx;
}

export function isAmbientSupported() {
  if (typeof window === "undefined") return false;
  return Boolean(window.AudioContext || window.webkitAudioContext);
}

function createNoiseBuffer(ctx, mode) {
  const sampleRate = ctx.sampleRate || 44100;
  const length = sampleRate * 2;
  const buffer = ctx.createBuffer(1, length, sampleRate);
  const output = buffer.getChannelData(0);

  if (mode === "brown") {
    let lastOut = 0;
    for (let i = 0; i < length; i += 1) {
      const white = Math.random() * 2 - 1;
      lastOut = (lastOut + 0.02 * white) / 1.02;
      output[i] = Math.max(-1, Math.min(1, lastOut * 3.5));
    }
    return buffer;
  }

  // Pink-weighted noise for gentle rain synthesis.
  let b0 = 0;
  let b1 = 0;
  let b2 = 0;
  for (let i = 0; i < length; i += 1) {
    const white = Math.random() * 2 - 1;
    b0 = 0.99765 * b0 + white * 0.099046;
    b1 = 0.963 * b1 + white * 0.2965164;
    b2 = 0.57 * b2 + white * 1.0526913;
    output[i] = Math.max(-1, Math.min(1, (b0 + b1 + b2 + white * 0.1848) * 0.18));
  }
  return buffer;
}

export function stopAmbientSound() {
  currentMode = "off";
  if (!activeNodes) return;
  try {
    activeNodes.source.stop();
  } catch {
    // Ignore stop errors if source has already finished.
  }
  try {
    activeNodes.source.disconnect();
    activeNodes.filter.disconnect();
    activeNodes.gain.disconnect();
  } catch {
    // Ignore disconnect errors on restricted contexts.
  }
  activeNodes = null;
}

export function setAmbientVolume(volume) {
  const safe = Math.max(0, Math.min(1, Number(volume) || 0));
  currentVolume = safe;
  if (activeNodes && ambientCtx) {
    activeNodes.gain.gain.setTargetAtTime(safe * 0.35, ambientCtx.currentTime, 0.02);
  }
}

export function startAmbientSound(mode, volume = currentVolume) {
  if (mode !== "rain" && mode !== "brown") {
    stopAmbientSound();
    return false;
  }
  const safeVolume = Math.max(0, Math.min(1, Number(volume) || 0));
  currentVolume = safeVolume;

  if (currentMode === mode && activeNodes) {
    setAmbientVolume(safeVolume);
    return true;
  }

  stopAmbientSound();
  try {
    const ctx = getAudioContext();
    if (!ctx) return false;
    const source = ctx.createBufferSource();
    source.buffer = createNoiseBuffer(ctx, mode);
    source.loop = true;

    const filter = ctx.createBiquadFilter();
    if (mode === "rain") {
      filter.type = "bandpass";
      filter.frequency.value = 1100;
      filter.Q.value = 0.65;
    } else {
      filter.type = "lowpass";
      filter.frequency.value = 340;
      filter.Q.value = 0.5;
    }

    const gain = ctx.createGain();
    gain.gain.value = safeVolume * 0.35;

    source.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    source.start(0);

    activeNodes = { source, filter, gain };
    currentMode = mode;
    return true;
  } catch {
    activeNodes = null;
    currentMode = "off";
    return false;
  }
}
