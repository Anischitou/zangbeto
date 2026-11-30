export function createPerformanceMeter(button) {
  const samples = [];
  let lastRefresh = 0,
    meter = null,
    density = 1.26,
    lastChange = 0;
  const fixed = new URLSearchParams(location.search).has("fixed");
  let wanted = Math.min(window.devicePixelRatio || 1, density);
  button.addEventListener("click", () => {
    const details = document.getElementById("perfReadout");
    details.hidden = !details.hidden;
    button.setAttribute("aria-expanded", String(!details.hidden));
  });

  function reset(now = 0) {
    samples.length = 0;
    meter = null;
    lastRefresh = lastChange = now;
  }

  function add(now, elapsed, updateMs) {
    if (!(elapsed > 0 && elapsed < 1600)) return;
    samples.push([now, elapsed, updateMs]);
    while (samples.length > 1 && samples[0][0] < now - 5500) samples.shift();
    if (now - lastRefresh < 400 || samples.length < 4) return;
    lastRefresh = now;
    const durations = samples.map((frame) => frame[1]).sort((a, b) => a - b);
    const sum = durations.reduce((a, b) => a + b, 0);
    meter = {
      fps: Math.round((durations.length * 10000) / sum) / 10,
      p95Ms: Math.round(durations[Math.floor((durations.length - 1) * 0.95)]),
      medianMs: Math.round(durations[Math.floor(durations.length / 2)]),
      cpuMs:
        Math.round(
          (samples.reduce((acc, f) => acc + f[2], 0) / samples.length) * 10,
        ) / 10,
      frames: durations.length,
      resolution: wanted,
    };
    window.beninMetrics = meter;
    button.textContent = Math.round(meter.fps) + " FPS";
    document.getElementById("perfReadout").textContent =
      "p95 " + meter.p95Ms + " ms · ×" + wanted.toFixed(2);
    if (fixed || now - lastChange < 3200 || sum < 2300) return;
    if (meter.fps < 43 && density > 0.74)
      density = Math.max(0.72, density - 0.14);
    else if (meter.fps > 57 && density < 1.26)
      density = Math.min(1.26, density + 0.1);
    else return;
    wanted = Math.min(window.devicePixelRatio || 1, density);
    lastChange = now;
  }

  return { add, reset, density: () => wanted };
}
