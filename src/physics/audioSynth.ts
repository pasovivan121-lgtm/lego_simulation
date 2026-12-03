let audioCtx: AudioContext | null = null;

export function playHubBeep(frequencyHz = 500, durationMs = 100): void {
  if (typeof window === 'undefined') return;
  try {
    if (!audioCtx) {
      const AudioContextCtor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioContextCtor) return;
      audioCtx = new AudioContextCtor();
    }
    if (audioCtx.state === 'suspended') {
      void audioCtx.resume();
    }

    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(
      Math.max(80, Math.min(4000, frequencyHz)),
      audioCtx.currentTime
    );

    const durSec = Math.max(0.02, Math.min(2.0, durationMs / 1000));
    gain.gain.setValueAtTime(0.08, audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + durSec);

    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start();
    osc.stop(audioCtx.currentTime + durSec);
  } catch {
    // Ignore autoplay restrictions before user gesture
  }
}
