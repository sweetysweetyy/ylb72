/** Browser-native audio; instantiated only after a user gesture. */
export function createMailChime() {
  let context: AudioContext | undefined;
  const unlock = () => {
    try {
      context ??= new AudioContext();
      if (context.state === 'suspended') void context.resume().catch(() => {});
    } catch { /* Audio may be unavailable or disabled by the browser. */ }
  };
  const play = () => {
    try {
      if (!context || context.state === 'closed') context = new AudioContext();
    } catch {
      return;
    }
    const audio = context;
    const ring = () => {
      if (audio.state !== 'running') return;
      [1318.51, 1975.53].forEach((frequency, index) => {
        const start = audio.currentTime + index * 0.12;
        const tone = audio.createOscillator();
        const volume = audio.createGain();
        tone.type = 'sine';
        tone.frequency.value = frequency;
        volume.gain.setValueAtTime(0, start);
        volume.gain.linearRampToValueAtTime(0.28, start + 0.015);
        volume.gain.exponentialRampToValueAtTime(0.0001, start + 1);
        tone.connect(volume);
        volume.connect(audio.destination);
        tone.onended = () => { tone.disconnect(); volume.disconnect(); };
        tone.start(start);
        tone.stop(start + 1.05);
      });
    };
    if (audio.state === 'suspended') void audio.resume().then(ring).catch(() => {});
    else ring();
  };
  return { unlock, play, close: () => { if (context && context.state !== 'closed') void context.close().catch(() => {}); } };
}