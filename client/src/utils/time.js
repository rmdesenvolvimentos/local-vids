export function formatTime(seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) return '00:00.0';
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  const tenths = Math.floor((seconds % 1) * 10);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${tenths}`;
}

export function computeSceneTimings(scenes) {
  let cursor = 0;
  return scenes.map((s, idx) => {
    const start = cursor;
    const dur = Math.max(0.4, Number(s.duration) || 3.5);
    const end = start + dur;
    cursor = end;
    return { ...s, index: idx, start, end, duration: dur };
  });
}

export function findSceneAtTime(timedScenes, time) {
  if (!timedScenes || timedScenes.length === 0) return null;
  // Binary search for fast lookup even with 1000+ scenes
  let lo = 0;
  let hi = timedScenes.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const s = timedScenes[mid];
    if (time < s.start) hi = mid - 1;
    else if (time >= s.end) lo = mid + 1;
    else return s;
  }
  return timedScenes[timedScenes.length - 1];
}
