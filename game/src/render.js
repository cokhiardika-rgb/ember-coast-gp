// Everything the eye sees: the grass, the circuit with its curbs and chequered line, the
// cars, the HUD and the screens. The playfield is a fixed 1280x720 logical area; the
// canvas is scaled to the window, letterboxed, so the game looks the same everywhere.

import { CAR, FIELD, KMH_PER_PX, LAPS, PALETTE, FONT, TRACK_HALF } from './config.js';
import { createRandom } from './random.js';
import { playerPosition, speedKmh } from './world.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_COUNTDOWN = 'countdown';
export const SCREEN_RACE = 'race';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_FINISHED = 'finished';

const W = FIELD.width;
const H = FIELD.height;

/** mm:ss.cc, or --:--.-- when there is no time yet. */
export function formatTime(ms) {
  if (ms === null || ms === undefined || !Number.isFinite(ms)) return '--:--.--';
  const total = Math.max(0, Math.round(ms));
  const minutes = Math.floor(total / 60000);
  const seconds = Math.floor((total % 60000) / 1000);
  const centis = Math.floor((total % 1000) / 10);
  return `${minutes}:${String(seconds).padStart(2, '0')}.${String(centis).padStart(2, '0')}`;
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** @param {HTMLCanvasElement} canvas */
export function createRenderer(canvas, seed = 20261202) {
  const ctx = canvas.getContext('2d');
  canvas.width = W;
  canvas.height = H;

  function fit() {
    const scale = Math.min(window.innerWidth / W, window.innerHeight / H);
    canvas.style.width = `${Math.floor(W * scale)}px`;
    canvas.style.height = `${Math.floor(H * scale)}px`;
  }
  window.addEventListener('resize', fit);
  fit();

  // ---- decorations, placed once from the seed so every run looks the same ----
  const rng = createRandom(seed);
  let decorations = null;
  let worldRef = null;
  function buildDecorations(world) {
    const trees = [];
    const tyres = [];
    const sand = [];
    // Trees: anywhere far enough from the asphalt to never sit on the road.
    let guard = 0;
    while (trees.length < 30 && guard < 600) {
      guard += 1;
      const x = 30 + rng() * (W - 60);
      const y = 90 + rng() * (H - 120);
      let clear = true;
      for (let i = 0; i < world.track.count; i += 6) {
        const s = world.track.samples[i];
        const dx = s.x - x;
        const dy = s.y - y;
        if (dx * dx + dy * dy < (TRACK_HALF + 52) * (TRACK_HALF + 52)) {
          clear = false;
          break;
        }
      }
      if (clear) trees.push({ x, y, r: 11 + rng() * 9 });
    }
    // Tyre stacks guard the outside of the sharpest corners.
    for (let i = 0; i < world.track.count; i += 1) {
      const s = world.track.samples[i];
      if (Math.abs(s.curve) > 0.75 && i % 7 === 0) {
        const side = s.curve > 0 ? 1 : -1;
        tyres.push({ x: s.x + s.nx * side * (TRACK_HALF + 16), y: s.y + s.ny * side * (TRACK_HALF + 16) });
      }
    }
    for (let i = 0; i < 5; i += 1) {
      sand.push({ x: 120 + rng() * (W - 240), y: 110 + rng() * (H - 220), rx: 46 + rng() * 60, ry: 26 + rng() * 30 });
    }
    decorations = { trees, tyres, sand };
  }

  function drawTrack(world) {
    const { samples, count } = world.track;
    // Mown stripes across the grass.
    for (let i = 0; i < 9; i += 1) {
      ctx.fillStyle = i % 2 === 0 ? PALETTE.grassLight : PALETTE.grassDark;
      ctx.fillRect(0, (i * H) / 9, W, H / 9 + 1);
    }
    // Sand traps, under the asphalt.
    for (const s of decorations.sand) {
      ctx.fillStyle = PALETTE.sand;
      ctx.beginPath();
      ctx.ellipse(s.x, s.y, s.rx, s.ry, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    // The asphalt: a white edge under a dark band, following the centreline.
    const path = () => {
      ctx.beginPath();
      ctx.moveTo(samples[0].x, samples[0].y);
      for (let i = 1; i <= count; i += 1) {
        const s = samples[i % count];
        ctx.lineTo(s.x, s.y);
      }
      ctx.closePath();
    };
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    path();
    ctx.strokeStyle = PALETTE.asphaltEdge;
    ctx.lineWidth = TRACK_HALF * 2 + 8;
    ctx.stroke();
    path();
    ctx.strokeStyle = PALETTE.asphalt;
    ctx.lineWidth = TRACK_HALF * 2;
    ctx.stroke();
    // Centre dashes down the straights.
    ctx.save();
    path();
    ctx.strokeStyle = 'rgba(242, 242, 233, 0.55)';
    ctx.lineWidth = 3;
    ctx.setLineDash([26, 34]);
    ctx.stroke();
    ctx.restore();
    // Red-and-white curbs on the corners, both edges.
    drawCurbs(world);
    // The chequered start/finish line.
    drawStartLine(world);
    // Trees and tyre stacks.
    for (const t of decorations.trees) {
      ctx.fillStyle = 'rgba(0,0,0,0.18)';
      ctx.beginPath();
      ctx.ellipse(t.x + 3, t.y + 4, t.r, t.r * 0.85, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = PALETTE.tree;
      ctx.beginPath();
      ctx.arc(t.x, t.y, t.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = PALETTE.treeDark;
      ctx.beginPath();
      ctx.arc(t.x - t.r * 0.25, t.y - t.r * 0.25, t.r * 0.55, 0, Math.PI * 2);
      ctx.fill();
    }
    for (const t of decorations.tyres) {
      ctx.fillStyle = PALETTE.tyre;
      ctx.beginPath();
      ctx.arc(t.x, t.y, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#f2f2e9';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(t.x, t.y, 5, 0, Math.PI * 2);
      ctx.stroke();
    }
    // The grandstand beside the start straight.
    ctx.fillStyle = '#8d97a8';
    roundRect(ctx, 520, 648, 240, 34, 4);
    ctx.fill();
    ctx.fillStyle = '#5d6678';
    for (let i = 0; i < 6; i += 1) ctx.fillRect(530 + i * 38, 654, 26, 22);
    ctx.fillStyle = PALETTE.hudText;
    ctx.font = `700 13px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.fillText('GRANDSTAND', 640, 644);
  }

  function drawCurbs(world) {
    const { samples, count } = world.track;
    // Runs of samples where the road turns hard enough to deserve a curb.
    const runs = [];
    let run = null;
    for (let i = 0; i < count; i += 1) {
      const corner = Math.abs(samples[i].curve) > 0.32;
      if (corner && !run) run = { from: i, to: i };
      else if (corner) run.to = i;
      else if (run) {
        runs.push(run);
        run = null;
      }
    }
    if (run) runs.push(run);
    for (const side of [1, -1]) {
      for (const r of runs) {
        for (const [colour, offset] of [[PALETTE.curbRed, 0], [PALETTE.curbWhite, 16]]) {
          ctx.beginPath();
          for (let i = r.from; i <= r.to + 2; i += 1) {
            const s = samples[i % count];
            const x = s.x + s.nx * side * (TRACK_HALF + 1);
            const y = s.y + s.ny * side * (TRACK_HALF + 1);
            if (i === r.from) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
          ctx.strokeStyle = colour;
          ctx.lineWidth = 7;
          ctx.setLineDash([16, 16]);
          ctx.lineDashOffset = offset;
          ctx.stroke();
        }
      }
    }
    ctx.setLineDash([]);
  }

  function drawStartLine(world) {
    const s = world.track.samples[0];
    const tx = Math.cos(s.angle);
    const ty = Math.sin(s.angle);
    const cols = 8;
    const rows = 2;
    const cellW = (TRACK_HALF * 2) / cols;
    const cellH = 8;
    ctx.save();
    ctx.translate(s.x, s.y);
    ctx.rotate(s.angle);
    for (let r = 0; r < rows; r += 1) {
      for (let c = 0; c < cols; c += 1) {
        ctx.fillStyle = (r + c) % 2 === 0 ? '#111111' : '#f5f2e8';
        ctx.fillRect(-TRACK_HALF + c * cellW, -cellH + r * cellH, cellW + 0.5, cellH + 0.5);
      }
    }
    ctx.restore();
    // "START" painted on the asphalt just before the line, so the line reads as a line.
    ctx.save();
    ctx.translate(s.x - tx * 64, s.y - ty * 64);
    ctx.rotate(s.angle);
    ctx.fillStyle = 'rgba(242,242,233,0.85)';
    ctx.font = `800 20px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('START', 0, 0);
    ctx.restore();
  }

  function drawCar(car, isPlayer) {
    ctx.save();
    ctx.translate(car.x, car.y);
    // Soft shadow, offset down-right.
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.beginPath();
    ctx.ellipse(2, 3, CAR.length / 2 + 2, CAR.width / 2 + 2, car.angle, 0, Math.PI * 2);
    ctx.fill();
    ctx.rotate(car.angle);
    // Wheels.
    ctx.fillStyle = '#14161a';
    for (const [wx, wy] of [[-10, -9], [10, -9], [-10, 9], [10, 9]]) {
      ctx.fillRect(wx - 4, wy - 2, 8, 4);
    }
    // Body.
    ctx.fillStyle = car.colour;
    roundRect(ctx, -CAR.length / 2, -CAR.width / 2, CAR.length, CAR.width, 5);
    ctx.fill();
    // Nose stripe and cockpit.
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.fillRect(-2, -CAR.width / 2, 4, CAR.width);
    ctx.fillStyle = '#1b2432';
    roundRect(ctx, -4, -5, 11, 10, 3);
    ctx.fill();
    // Rear wing.
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.fillRect(-CAR.length / 2 - 2, -CAR.width / 2 - 1, 4, CAR.width + 2);
    // The player gets a white ring so the eye finds them at once.
    if (isPlayer) {
      ctx.strokeStyle = 'rgba(255,255,255,0.9)';
      ctx.lineWidth = 2;
      roundRect(ctx, -CAR.length / 2 - 3, -CAR.width / 2 - 3, CAR.length + 6, CAR.width + 6, 7);
      ctx.stroke();
    }
    ctx.restore();
    // Name tag above rivals.
    if (!isPlayer) {
      ctx.fillStyle = 'rgba(12,16,24,0.75)';
      ctx.font = `700 11px ${FONT}`;
      ctx.textAlign = 'center';
      const tw = ctx.measureText(car.name).width + 10;
      roundRect(ctx, car.x - tw / 2, car.y - 30, tw, 15, 7);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.fillText(car.name, car.x, car.y - 19);
    }
  }

  function drawHud(world, screen) {
    const player = world.player;
    const pos = playerPosition(world);
    ctx.fillStyle = PALETTE.hudPanel;
    roundRect(ctx, 10, 10, W - 20, 62, 10);
    ctx.fill();
    ctx.textBaseline = 'alphabetic';
    // Left: lap and position.
    ctx.textAlign = 'left';
    ctx.fillStyle = PALETTE.hudAccent;
    ctx.font = `800 30px ${FONT}`;
    ctx.fillText(`LAP ${Math.min(player.lap, LAPS)}/${LAPS}`, 26, 42);
    ctx.fillStyle = PALETTE.hudText;
    ctx.font = `700 15px ${FONT}`;
    ctx.fillText(`POS ${pos}/4`, 26, 62);
    // Centre: lap times.
    ctx.textAlign = 'center';
    ctx.fillStyle = PALETTE.hudText;
    ctx.font = `800 26px ${FONT}`;
    ctx.fillText(formatTime(world.racing || world.finished ? world.raceMs - player.lapStartMs : 0), W / 2, 40);
    ctx.fillStyle = PALETTE.hudMuted;
    ctx.font = `700 13px ${FONT}`;
    ctx.fillText(`LAST ${formatTime(player.lastLapMs)}    BEST ${formatTime(player.bestLapMs)}`, W / 2, 60);
    // Right: speed.
    ctx.textAlign = 'right';
    ctx.fillStyle = PALETTE.hudText;
    ctx.font = `800 34px ${FONT}`;
    ctx.fillText(`${speedKmh(player)}`, W - 66, 44);
    ctx.fillStyle = PALETTE.hudMuted;
    ctx.font = `700 14px ${FONT}`;
    ctx.fillText('km/h', W - 26, 44);
    if (player.offTrack && world.racing) {
      ctx.textAlign = 'center';
      ctx.fillStyle = '#ff6b5e';
      ctx.font = `800 18px ${FONT}`;
      ctx.fillText('OFF TRACK — SLOWING', W / 2, 100);
    }
    if (screen === SCREEN_RACE) {
      ctx.textAlign = 'left';
      ctx.fillStyle = 'rgba(244,246,248,0.6)';
      ctx.font = `600 12px ${FONT}`;
      ctx.fillText('Arrows / WASD to drive · hold mouse to steer · P pause · R restart', 16, H - 12);
    }
  }

  function drawBanner(text, sub) {
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(12,16,24,0.55)';
    const w = Math.max(ctx.measureText(text).width + 80, 420);
    roundRect(ctx, W / 2 - w / 2, 300, w, sub ? 96 : 76, 12);
    ctx.fill();
    ctx.fillStyle = PALETTE.hudAccent;
    ctx.font = `800 44px ${FONT}`;
    ctx.fillText(text, W / 2, 348);
    if (sub) {
      ctx.fillStyle = PALETTE.hudText;
      ctx.font = `700 18px ${FONT}`;
      ctx.fillText(sub, W / 2, 378);
    }
  }

  function drawPanel(x, y, w, h) {
    ctx.fillStyle = 'rgba(12,16,24,0.72)';
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = PALETTE.panel;
    ctx.strokeStyle = PALETTE.panelEdge;
    ctx.lineWidth = 2;
    roundRect(ctx, x, y, w, h, 14);
    ctx.fill();
    ctx.stroke();
  }

  function drawButton(rect, label, sub) {
    ctx.fillStyle = PALETTE.button;
    roundRect(ctx, rect.x, rect.y, rect.w, rect.h, 10);
    ctx.fill();
    ctx.fillStyle = PALETTE.buttonText;
    ctx.textAlign = 'center';
    ctx.font = `800 22px ${FONT}`;
    ctx.fillText(label, rect.x + rect.w / 2, rect.y + rect.h / 2 + 8);
    if (sub) {
      ctx.fillStyle = PALETTE.hudMuted;
      ctx.font = `600 13px ${FONT}`;
      ctx.fillText(sub, rect.x + rect.w / 2, rect.y + rect.h + 20);
    }
  }

  const buttons = { start: null, again: null };

  function drawTitle(world, bestMs) {
    drawPanel(W / 2 - 330, 130, 660, 400);
    ctx.textAlign = 'center';
    ctx.fillStyle = PALETTE.hudAccent;
    ctx.font = `800 58px ${FONT}`;
    ctx.fillText('EMBER COAST', W / 2, 205);
    ctx.fillStyle = PALETTE.hudText;
    ctx.font = `800 34px ${FONT}`;
    ctx.fillText('GRAND PRIX', W / 2, 248);
    ctx.fillStyle = PALETTE.hudMuted;
    ctx.font = `600 17px ${FONT}`;
    ctx.fillText('3 laps · 4 cars · one coastal circuit · beat the clock', W / 2, 282);
    ctx.fillStyle = PALETTE.hudText;
    ctx.font = `600 16px ${FONT}`;
    ctx.fillText('Drive: Arrow keys or WASD — Up accelerates, Down brakes', W / 2, 322);
    ctx.fillText('or hold the mouse button and point where you want to go', W / 2, 346);
    ctx.fillText('Space brakes · P pauses · R restarts', W / 2, 370);
    if (bestMs !== null) {
      ctx.fillStyle = PALETTE.hudAccent;
      ctx.font = `700 17px ${FONT}`;
      ctx.fillText(`Best total time: ${formatTime(bestMs)}`, W / 2, 404);
    }
    const rect = { x: W / 2 - 130, y: 428, w: 260, h: 56 };
    buttons.start = rect;
    drawButton(rect, 'START RACE', 'or press Enter');
  }

  function drawFinished(world, bestMs) {
    const player = world.player;
    const pos = playerPosition(world);
    drawPanel(W / 2 - 330, 110, 660, 440);
    ctx.textAlign = 'center';
    ctx.fillStyle = PALETTE.hudAccent;
    ctx.font = `800 46px ${FONT}`;
    ctx.fillText('RACE COMPLETE', W / 2, 172);
    ctx.fillStyle = PALETTE.hudText;
    ctx.font = `800 26px ${FONT}`;
    ctx.fillText(`You finished P${pos} of 4`, W / 2, 214);
    ctx.font = `700 20px ${FONT}`;
    ctx.fillText(`Total time  ${formatTime(player.finishMs)}`, W / 2, 252);
    ctx.fillStyle = PALETTE.hudMuted;
    ctx.font = `600 17px ${FONT}`;
    ctx.fillText(`Best lap  ${formatTime(player.bestLapMs)}`, W / 2, 282);
    player.lapTimes.forEach((lapMs, i) => {
      ctx.fillStyle = PALETTE.hudText;
      ctx.font = `600 16px ${FONT}`;
      ctx.fillText(`Lap ${i + 1}   ${formatTime(lapMs)}`, W / 2, 314 + i * 24);
    });
    if (bestMs !== null) {
      ctx.fillStyle = PALETTE.hudAccent;
      ctx.font = `700 16px ${FONT}`;
      ctx.fillText(`Your best total: ${formatTime(bestMs)}`, W / 2, 314 + player.lapTimes.length * 24 + 8);
    }
    const rect = { x: W / 2 - 130, y: 466, w: 260, h: 56 };
    buttons.again = rect;
    drawButton(rect, 'RACE AGAIN', 'or press Enter');
  }

  return {
    buttons,
    /** Convert a click in canvas CSS pixels to logical playfield coordinates. */
    toLogical(cssX, cssY) {
      const rect = canvas.getBoundingClientRect();
      return { x: (cssX / rect.width) * W, y: (cssY / rect.height) * H };
    },
    /** The player's car in canvas CSS pixels, for mouse steering. */
    playerCssX() {
      if (!worldRef) return 0;
      const rect = canvas.getBoundingClientRect();
      return (worldRef.player.x / W) * rect.width;
    },
    draw(view) {
      const { world, screen, countdown, banner, bestMs } = view;
      worldRef = world;
      if (!decorations) buildDecorations(world);
      ctx.clearRect(0, 0, W, H);
      ctx.fillStyle = PALETTE.grassDark;
      ctx.fillRect(0, 0, W, H);
      drawTrack(world);
      for (const car of world.cars) drawCar(car, car === world.player);
      if (screen !== SCREEN_TITLE) drawHud(world, screen);
      if (banner) drawBanner(banner.text, banner.sub);
      if (screen === SCREEN_TITLE) drawTitle(world, bestMs);
      if (screen === SCREEN_COUNTDOWN) {
        ctx.textAlign = 'center';
        ctx.fillStyle = 'rgba(12,16,24,0.45)';
        ctx.beginPath();
        ctx.arc(W / 2, 330, 74, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = countdown === 0 ? '#7CFC66' : PALETTE.hudAccent;
        ctx.font = `800 96px ${FONT}`;
        ctx.fillText(countdown === 0 ? 'GO!' : String(countdown), W / 2, 362);
      }
      if (screen === SCREEN_PAUSED) {
        ctx.fillStyle = 'rgba(12,16,24,0.6)';
        ctx.fillRect(0, 0, W, H);
        ctx.textAlign = 'center';
        ctx.fillStyle = PALETTE.hudText;
        ctx.font = `800 48px ${FONT}`;
        ctx.fillText('PAUSED', W / 2, 350);
        ctx.fillStyle = PALETTE.hudMuted;
        ctx.font = `600 18px ${FONT}`;
        ctx.fillText('Press P or click to resume', W / 2, 388);
      }
      if (screen === SCREEN_FINISHED) drawFinished(world, bestMs);
    },
  };
}
