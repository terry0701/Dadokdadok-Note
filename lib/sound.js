let audioCtx = null;

export function unlockAudio() {
  if (typeof window === "undefined") return;
  try {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return;
    if (!audioCtx) {
      audioCtx = new AudioContextClass();
    }
    if (audioCtx.state === "suspended") {
      audioCtx.resume();
    }
    // iOS 무음 잠금 해제용 무음 버퍼 재생
    const buffer = audioCtx.createBuffer(1, 1, 22050);
    const source = audioCtx.createBufferSource();
    source.buffer = buffer;
    source.connect(audioCtx.destination);
    if (source.start) source.start(0);
  } catch {
    // ignore
  }
}

function scheduleNote(freq, startOffsetSec, durationSec, type = "sine", peakGain = 0.18) {
  if (typeof window === "undefined") return;
  try {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return;
    if (!audioCtx) audioCtx = new AudioContextClass();
    if (audioCtx.state === "suspended") audioCtx.resume();

    const now = audioCtx.currentTime + startOffsetSec;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(peakGain, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + durationSec);

    osc.connect(gain);
    gain.connect(audioCtx.destination);

    osc.start(now);
    osc.stop(now + durationSec + 0.02);
  } catch {
    // ignore
  }
}

// 1) 바코드 카메라 인식 순간 효과음 ('음 / 삑')
export function playScanBeep() {
  scheduleNote(740, 0, 0.09, "sine", 0.2);
}

// 2) 정상 처리 완료 시 효과음 ('디-리-링~' 3단 상승 차임벨)
export function playDiriringSound() {
  // C6 (1046.5Hz) -> E6 (1318.5Hz) -> G6 (1568.0Hz)
  scheduleNote(1046.5, 0.0, 0.11, "triangle", 0.2);
  scheduleNote(1318.5, 0.085, 0.12, "triangle", 0.22);
  scheduleNote(1568.0, 0.17, 0.26, "triangle", 0.24);
}

// 3) 중복/미검색 안내 효과음 ('부-웅')
export function playFailSound() {
  scheduleNote(330, 0.0, 0.12, "sawtooth", 0.11);
  scheduleNote(247, 0.11, 0.18, "sawtooth", 0.11);
}
