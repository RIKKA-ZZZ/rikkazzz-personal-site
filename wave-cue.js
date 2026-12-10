(() => {
  const volume = 0.68;
  const cueUrl = './assets/audio/entry-wave.wav';

  window.createOpeningWaveCue = (video) => {
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    if (!AudioContext) return null;
    let context;
    try { context = new AudioContext(); } catch { return null; }

    let buffer;
    let origin;
    let current;
    let waiting = false;
    let disposed = false;

    function play() {
      if (disposed || waiting || video.paused || current || !buffer || origin === undefined || context.state !== 'running') return;

      const offset = Math.max(0, video.currentTime - origin);
      if (offset >= buffer.duration) return;

      const source = context.createBufferSource();
      const gain = context.createGain();
      source.buffer = buffer;
      source.connect(gain).connect(context.destination);
      const now = context.currentTime;
      gain.gain.setValueAtTime(0, now);
      gain.gain.linearRampToValueAtTime(volume, now + 0.012);
      current = { source, gain };
      source.onended = () => {
        source.disconnect();
        gain.disconnect();
        if (current?.source === source) current = undefined;
      };
      source.start(now, offset);
    }

    function fade() {
      if (!current) return;
      const { source, gain } = current;
      current = undefined;
      const now = context.currentTime;
      const end = now + 0.045;
      if (gain.gain.cancelAndHoldAtTime) gain.gain.cancelAndHoldAtTime(now);
      else {
        const level = gain.gain.value;
        gain.gain.cancelScheduledValues(now);
        gain.gain.setValueAtTime(level, now);
      }
      gain.gain.linearRampToValueAtTime(0, end);
      source.stop(end);
    }

    const close = () => context.close().catch(() => {});
    Promise.all([
      context.resume(),
      fetch(cueUrl).then(response => {
        if (!response.ok) throw new Error('Wave audio unavailable');
        return response.arrayBuffer();
      }).then(bytes => context.decodeAudioData(bytes)),
    ]).then(([, decoded]) => {
      if (disposed) return;
      buffer = decoded;
      play();
    }).catch(() => {});

    return {
      start() {
        origin = video.currentTime;
        play();
      },
      pause() {
        waiting = true;
        fade();
      },
      resume() {
        waiting = false;
        play();
      },
      dispose() {
        disposed = true;
        const playing = Boolean(current);
        fade();
        if (playing) setTimeout(close, 55);
        else close();
      },
    };
  };
})();
