const IS_DEV = typeof __DEV__ !== 'undefined' && Boolean(__DEV__);

function getNowMs() {
  if (typeof global !== 'undefined' && global.performance && typeof global.performance.now === 'function') {
    return global.performance.now();
  }
  return Date.now();
}

export function perfMark() {
  if (!IS_DEV) return 0;
  return getNowMs();
}

export function perfMeasure(label, startMs, meta) {
  if (!IS_DEV || !startMs) return 0;
  const durationMs = Math.round((getNowMs() - startMs) * 100) / 100;
  if (meta !== undefined) {
    console.log(`[Perf] ${label}: ${durationMs}ms`, meta);
  } else {
    console.log(`[Perf] ${label}: ${durationMs}ms`);
  }
  return durationMs;
}

export function perfLog(event, meta) {
  if (!IS_DEV) return;
  if (meta !== undefined) {
    console.log(`[Perf] ${event}`, meta);
  } else {
    console.log(`[Perf] ${event}`);
  }
}
