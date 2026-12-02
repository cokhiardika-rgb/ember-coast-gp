// The circuit: a closed Catmull-Rom spline through the control points, sampled into a
// dense centreline. Sample 0 is the start/finish line on the bottom straight. Everything
// about a position on track — progress, distance from the centreline, curvature ahead —
// comes from this centreline, so laps, off-track slowdown and the autopilot all agree.

import { TRACK_HALF, TRACK_POINTS } from './config.js';

/** Samples per spline segment: the centreline is this dense. */
const SAMPLES_PER_SEGMENT = 50;

/** Catmull-Rom through four points, t in [0, 1]. */
function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return [
    0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  ];
}

/**
 * Build the centreline. Returns the samples (each {x, y, angle, nx, ny, curve}), the
 * total length, and the index of the start/finish line.
 */
export function buildTrack() {
  const pts = TRACK_POINTS;
  const n = pts.length;
  const raw = [];
  for (let i = 0; i < n; i += 1) {
    const p0 = pts[(i - 1 + n) % n];
    const p1 = pts[i];
    const p2 = pts[(i + 1) % n];
    const p3 = pts[(i + 2) % n];
    for (let s = 0; s < SAMPLES_PER_SEGMENT; s += 1) {
      raw.push(catmullRom(p0, p1, p2, p3, s / SAMPLES_PER_SEGMENT));
    }
  }
  // Rotate so sample 0 sits on the start/finish line: the sample nearest the bottom
  // straight's midpoint (640, 610), where the cars line up.
  let start = 0;
  let best = Infinity;
  for (let i = 0; i < raw.length; i += 1) {
    const dx = raw[i][0] - 640;
    const dy = raw[i][1] - 610;
    const d = dx * dx + dy * dy;
    if (d < best) {
      best = d;
      start = i;
    }
  }
  const ordered = raw.slice(start).concat(raw.slice(0, start));
  const samples = ordered.map(([x, y], i) => {
    const next = ordered[(i + 1) % ordered.length];
    const prev = ordered[(i - 1 + ordered.length) % ordered.length];
    const dx = next[0] - prev[0];
    const dy = next[1] - prev[1];
    const len = Math.hypot(dx, dy) || 1;
    const angle = Math.atan2(dy, dx);
    // Unit normal pointing left of the direction of travel.
    const nx = -dy / len;
    const ny = dx / len;
    return { x, y, angle, nx, ny, curve: 0 };
  });
  // Curvature at each sample: how much the heading turns over the next stretch, so the
  // renderer can paint curbs on corners and the autopilot can brake for them.
  const AHEAD = 14;
  for (let i = 0; i < samples.length; i += 1) {
    let turn = samples[(i + AHEAD) % samples.length].angle - samples[i].angle;
    while (turn > Math.PI) turn -= 2 * Math.PI;
    while (turn < -Math.PI) turn += 2 * Math.PI;
    samples[i].curve = turn;
  }
  let length = 0;
  for (let i = 0; i < samples.length; i += 1) {
    const next = samples[(i + 1) % samples.length];
    length += Math.hypot(next.x - samples[i].x, next.y - samples[i].y);
  }
  return { samples, length, count: samples.length };
}

/**
 * The nearest centreline sample to (x, y). `hint` is the sample found last step, so the
 * search starts nearby and stays cheap; it falls back to a full scan when the hint is
 * far away (a teleport, such as a reset).
 */
export function nearestSample(track, x, y, hint) {
  const { samples, count } = track;
  const start = hint >= 0 && hint < count ? hint : 0;
  let bestIndex = start;
  let bestDist = Infinity;
  // Walk both ways from the hint until the distance grows for a while: the nearest
  // sample on a closed loop is always close to the last one at 60 steps a second.
  const WINDOW = 60;
  for (let d = -WINDOW; d <= WINDOW; d += 1) {
    const i = (start + d + count) % count;
    const dx = samples[i].x - x;
    const dy = samples[i].y - y;
    const dist = dx * dx + dy * dy;
    if (dist < bestDist) {
      bestDist = dist;
      bestIndex = i;
    }
  }
  // If the best found is still far, the hint was stale: scan everything.
  if (bestDist > TRACK_HALF * TRACK_HALF * 9) {
    for (let i = 0; i < count; i += 1) {
      const dx = samples[i].x - x;
      const dy = samples[i].y - y;
      const dist = dx * dx + dy * dy;
      if (dist < bestDist) {
        bestDist = dist;
        bestIndex = i;
      }
    }
  }
  const s = samples[bestIndex];
  const dx = x - s.x;
  const dy = y - s.y;
  return {
    index: bestIndex,
    dist: Math.sqrt(bestDist),
    // Signed distance from the centreline: positive to the left of travel.
    lateral: dx * s.nx + dy * s.ny,
  };
}

/** Wrap an index difference into [-count/2, count/2], for progress across the line. */
export function wrapDelta(track, from, to) {
  let d = to - from;
  const half = track.count / 2;
  if (d > half) d -= track.count;
  if (d < -half) d += track.count;
  return d;
}
