import { unlockScanAudio } from "./scanFeedback";

const trackedContexts = new Set();
let masterCtx = null;
let trackerInstalled = false;
let persistentAudioPool = null;
let audioPoolUnlocked = false;
let watchdogTimers = [];

function setIosPlaybackSession() {
  if (typeof navigator === "undefined") return;
  try {
    if (navigator.audioSession && navigator.audioSession.type !== "playback") {
      navigator.audioSession.type = "playback";
    }
  } catch {
    // ignore
  }
}

function triggerHaptic(pattern) {
  if (typeof navigator === "undefined") return;
  try {
    if (typeof navigator.vibrate === "function") {
      navigator.vibrate(pattern);
    }
  } catch {
    // ignore
  }
}

function buildRichWavDataUri(notes, sampleRate = 24000) {
  const totalSec = notes.reduce((mx, n) => Math.max(mx, n.start + n.dur), 0.08) + 0.03;
  const numSamples = Math.ceil(totalSec * sampleRate);
  const floatBuf = new Float32Array(numSamples);

  for (const n of notes) {
    const startIdx = Math.floor(n.start * sampleRate);
    const len = Math.floor(n.dur * sampleRate);
    const vol = n.vol ?? 0.85;
    for (let i = 0; i < len && startIdx + i < numSamples; i++) {
      const t = i / sampleRate;
      const attack = Math.min(1, i / (0.004 * sampleRate));
      const release = Math.min(1, (len - i) / (0.022 * sampleRate));
      const env = attack * release;
      const fundamental = Math.sin(2 * Math.PI * n.freq * t);
      const harmonic2 = Math.sin(2 * Math.PI * (n.freq * 2) * t) * 0.28;
      const subHarm = Math.sin(2 * Math.PI * (n.freq * 0.5) * t) * 0.15;
      floatBuf[startIdx + i] += (fundamental + harmonic2 + subHarm) * vol * env;
    }
  }

  const pcm = new Int16Array(numSamples);
  for (let i = 0; i < numSamples; i++) {
    const clamped = Math.max(-0.98, Math.min(0.98, floatBuf[i]));
    pcm[i] = Math.round(clamped * 32767);
  }

  const byteRate = sampleRate * 2;
  const dataSize = numSamples * 2;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  const writeStr = (offset, str) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeStr(0, "RIFF");
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, "WAVE");
  writeStr(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, "data");
  view.setUint32(40, dataSize, true);

  for (let i = 0; i < numSamples; i++) {
    view.setInt16(44 + i * 2, pcm[i], true);
  }

  let binary = "";
  const bytes = new Uint8Array(buffer);
  const chunk = 8192;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
  }
  return `data:audio/wav;base64,${btoa(binary)}`;
}

function ensurePersistentAudioPool() {
  if (typeof window === "undefined") return null;
  if (persistentAudioPool) return persistentAudioPool;

  try {
    const createEl = (uri) => {
      const a = new Audio(uri);
      a.preload = "auto";
      a.playsInline = true;
      a.setAttribute("playsinline", "true");
      a.volume = 1.0;
      return a;
    };

    persistentAudioPool = {
      beep: createEl(
        buildRichWavDataUri([
          { freq: 2150, start: 0.0, dur: 0.095, vol: 0.88 },
        ])
      ),
      success: createEl(
        buildRichWavDataUri([
          { freq: 1046.5, start: 0.0, dur: 0.085, vol: 0.82 },
          { freq: 1318.5, start: 0.075, dur: 0.085, vol: 0.85 },
          { freq: 1567.98, start: 0.15, dur: 0.19, vol: 0.92 },
        ])
      ),
      fail: createEl(
        buildRichWavDataUri([
          { freq: 310, start: 0.0, dur: 0.13, vol: 0.88 },
          { freq: 220, start: 0.14, dur: 0.21, vol: 0.9 },
        ])
      ),
    };
  } catch {
    persistentAudioPool = null;
  }
  return persistentAudioPool;
}

function getOrCreateMasterContext() {
  if (typeof window === "undefined") return null;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  if (!masterCtx || masterCtx.state === "closed") {
    try {
      masterCtx = new AC();
      trackedContexts.add(masterCtx);
    } catch {
      return null;
    }
  }
  return masterCtx;
}

function playSilentTickOnContext(ctx) {
  if (!ctx || ctx.state === "closed") return;
  try {
    const buf = ctx.createBuffer(1, 1, 22050);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.connect(ctx.destination);
    src.start(0);
  } catch {
    // ignore
  }
}

function synthesizeWebAudioTone(notes) {
  const ctx = getOrCreateMasterContext();
  if (!ctx || ctx.state !== "running") return false;
  try {
    const baseNow = ctx.currentTime;
    for (const n of notes) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = n.type || "triangle";
      osc.frequency.setValueAtTime(n.freq, baseNow + n.start);

      const peak = n.vol ?? 0.65;
      gain.gain.setValueAtTime(0.0001, baseNow + n.start);
      gain.gain.linearRampToValueAtTime(peak, baseNow + n.start + 0.006);
      gain.gain.exponentialRampToValueAtTime(
        0.0001,
        baseNow + n.start + n.dur
      );

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(baseNow + n.start);
      osc.stop(baseNow + n.start + n.dur + 0.015);
    }
    return true;
  } catch {
    return false;
  }
}

function playPersistentHtmlAudio(kind) {
  const pool = ensurePersistentAudioPool();
  const target = pool?.[kind];
  if (!target) return false;
  try {
    target.pause();
    target.currentTime = 0;
    target.muted = false;
    target.volume = 1.0;
    const p = target.play();
    if (p && typeof p.catch === "function") {
      p.catch(() => {});
    }
    return true;
  } catch {
    return false;
  }
}

async function wakeAllContexts() {
  setIosPlaybackSession();
  getOrCreateMasterContext();
  const promises = [];

  for (const ctx of Array.from(trackedContexts)) {
    if (!ctx || ctx.state === "closed") {
      trackedContexts.delete(ctx);
      continue;
    }
    if (ctx.state !== "running") {
      try {
        const p = ctx.resume?.();
        if (p && typeof p.then === "function") {
          promises.push(p.catch(() => {}));
        }
      } catch {
        // ignore
      }
    }
  }

  if (promises.length > 0) {
    await Promise.race([
      Promise.all(promises),
      new Promise((resolve) => setTimeout(resolve, 90)),
    ]);
  }
  return Boolean(masterCtx && masterCtx.state === "running");
}

export function schedulePostCameraAudioWake() {
  if (typeof window === "undefined") return;
  watchdogTimers.forEach((t) => clearTimeout(t));
  watchdogTimers = [250, 700, 1400, 2500].map((ms) =>
    setTimeout(() => {
      wakeAllContexts();
    }, ms)
  );
}

export function installBarcodeAudioTracker() {
  if (typeof window === "undefined" || trackerInstalled) return;
  trackerInstalled = true;

  const OrigAC = window.AudioContext || window.webkitAudioContext;
  if (OrigAC && !OrigAC.__dadokTracked) {
    const WrappedAC = function (...args) {
      const inst = new OrigAC(...args);
      trackedContexts.add(inst);
      return inst;
    };
    WrappedAC.prototype = OrigAC.prototype;
    WrappedAC.__dadokTracked = true;
    try {
      Object.setPrototypeOf(WrappedAC, OrigAC);
    } catch {
      // ignore
    }
    if (window.AudioContext) window.AudioContext = WrappedAC;
    if (window.webkitAudioContext) window.webkitAudioContext = WrappedAC;
  }

  const onUserGesture = () => {
    unlockAllBarcodeAudio(false);
  };

  window.addEventListener("touchstart", onUserGesture, {
    passive: true,
    capture: true,
  });
  window.addEventListener("touchend", onUserGesture, {
    passive: true,
    capture: true,
  });
  window.addEventListener("click", onUserGesture, {
    passive: true,
    capture: true,
  });
}

export function unlockAllBarcodeAudio(withCameraWatchdog = true) {
  if (typeof window === "undefined") return;
  installBarcodeAudioTracker();
  setIosPlaybackSession();

  try {
    unlockScanAudio?.();
  } catch {
    // ignore
  }

  const ctx = getOrCreateMasterContext();
  if (ctx) {
    if (ctx.state !== "running") {
      try {
        ctx.resume?.()?.catch?.(() => {});
      } catch {
        // ignore
      }
    }
    playSilentTickOnContext(ctx);
  }

  for (const c of Array.from(trackedContexts)) {
    if (!c || c.state === "closed") {
      trackedContexts.delete(c);
      continue;
    }
    if (c.state !== "running") {
      try {
        c.resume?.()?.catch?.(() => {});
      } catch {
        // ignore
      }
    }
  }

  const pool = ensurePersistentAudioPool();
  if (pool && !audioPoolUnlocked) {
    audioPoolUnlocked = true;
    Object.values(pool).forEach((aud) => {
      try {
        aud.muted = true;
        const p = aud.play();
        if (p && typeof p.then === "function") {
          p.then(() => {
            aud.pause();
            aud.currentTime = 0;
            aud.muted = false;
            aud.volume = 1.0;
          }).catch(() => {
            aud.muted = false;
            audioPoolUnlocked = false;
          });
        } else {
          aud.pause();
          aud.currentTime = 0;
          aud.muted = false;
        }
      } catch {
        audioPoolUnlocked = false;
      }
    });
  }

  if (withCameraWatchdog) {
    schedulePostCameraAudioWake();
  }
}

async function waitAfterBeep(sinceBeepAt, minGapMs = 170) {
  if (!sinceBeepAt) return;
  const elapsed = Date.now() - sinceBeepAt;
  if (elapsed < minGapMs) {
    await new Promise((resolve) => setTimeout(resolve, minGapMs - elapsed));
  }
}

// 1) 바코드 인식 즉시 울리는 선명한 고음 "띡!"
export async function triggerScanBeep() {
  const ts = Date.now();
  triggerHaptic(35);
  await wakeAllContexts();

  synthesizeWebAudioTone([
    { freq: 2150, start: 0.0, dur: 0.09, vol: 0.55, type: "sine" },
    { freq: 1075, start: 0.0, dur: 0.09, vol: 0.25, type: "triangle" },
  ]);
  playPersistentHtmlAudio("beep");
  return ts;
}

// 2) 정상 처리(조회 성공 · 대출 등록 · 반납 완료) 시 울리는 경쾌한 "띠리링~!"
export async function triggerScanSuccess(sinceBeepAt = 0) {
  await waitAfterBeep(sinceBeepAt, 175);
  triggerHaptic([40, 45, 70]);
  await wakeAllContexts();

  synthesizeWebAudioTone([
    { freq: 1046.5, start: 0.0, dur: 0.085, vol: 0.52, type: "triangle" },
    { freq: 1318.5, start: 0.075, dur: 0.085, vol: 0.56, type: "triangle" },
    { freq: 1567.98, start: 0.15, dur: 0.19, vol: 0.65, type: "triangle" },
  ]);
  playPersistentHtmlAudio("success");
}

// 3) 미등록/중복/미대출 도서 경고 시 울리는 저음 버저 "부우- 부우-"
export async function triggerScanFail(sinceBeepAt = 0) {
  await waitAfterBeep(sinceBeepAt, 175);
  triggerHaptic([80, 60, 120]);
  await wakeAllContexts();

  synthesizeWebAudioTone([
    { freq: 310, start: 0.0, dur: 0.13, vol: 0.6, type: "sawtooth" },
    { freq: 220, start: 0.14, dur: 0.21, vol: 0.65, type: "sawtooth" },
  ]);
  playPersistentHtmlAudio("fail");
}

if (typeof window !== "undefined") {
  installBarcodeAudioTracker();
}
