// Boot and the one loop: input is read every frame, the world advances in fixed 1/60 s
// steps (several in a slow frame, none in a fast one), and the renderer paints what is
// there. The game moves between five screens: title, countdown, race, paused, finished.
//
// ?shot=start|race|finish|podium stages that scene instead of running the loop, paints
// it twice and sets window.__shotReady for a screenshot. The scenes are real simulated
// play (see shots.js), never a posed frame.

import { BEST_KEY, CAR, LAPS, STEP } from './config.js';
import { createWorld, resetRace, stepWorld, EVENT_FINISH, EVENT_LAP, speedKmh } from './world.js';
import { ACTION_CONFIRM, ACTION_PAUSE, ACTION_RESTART, createInput } from './input.js';
import { createAudio } from './audio.js';
import {
  createRenderer, formatTime,
  SCREEN_COUNTDOWN, SCREEN_FINISHED, SCREEN_PAUSED, SCREEN_RACE, SCREEN_TITLE,
} from './render.js';
import { stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped, not replayed. */
const MAX_FRAME = 0.25;
/** Seconds of countdown before the lights go out. */
const COUNTDOWN_SECONDS = 3;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld();
const renderer = createRenderer(canvas, seed);
const audio = createAudio();

function readBest() {
  try {
    const value = Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '', 10);
    return Number.isFinite(value) && value > 0 ? value : null;
  } catch {
    return null;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off (private windows): the best time then lasts this visit only.
  }
}

// A handle the play-test reads: the live state of the race, for debugging and for the
// screenshot harness to check a scene is what it claims to be.
window.__race = {
  get screen() { return screen; },
  get lap() { return world.player.lap; },
  get speedKmh() { return speedKmh(world.player); },
  get raceMs() { return world.raceMs; },
  get finished() { return world.finished; },
  get playerX() { return world.player.x; },
  get playerY() { return world.player.y; },
  get progress() { return world.player.progress; },
};

let screen = SCREEN_TITLE;
let best = readBest();
let countdown = COUNTDOWN_SECONDS;
let countdownLeft = 0;
let banner = null;
let bannerUntil = 0;

function announce(message) {
  status.textContent = message;
}

function startRace() {
  audio.unlock();
  resetRace(world);
  screen = SCREEN_COUNTDOWN;
  countdown = COUNTDOWN_SECONDS;
  countdownLeft = COUNTDOWN_SECONDS;
  banner = null;
  audio.countdown(false);
  announce('Get ready. 3, 2, 1, go.');
}

function beginRacing() {
  screen = SCREEN_RACE;
  world.racing = true;
  world.player.lapStartMs = 0;
  audio.countdown(true);
  announce('Go! Lap 1 of 3.');
}

function endRace() {
  screen = SCREEN_FINISHED;
  audio.engineOff();
  audio.finish();
  const total = world.player.finishMs;
  if (total !== null && (best === null || total < best)) {
    best = total;
    saveBest(total);
  }
  announce(`Race complete. Total time ${formatTime(total)}.`);
}

function showBanner(text, sub, seconds) {
  banner = { text, sub };
  bannerUntil = world.timeMs + seconds * 1000;
}

function runShot(name) {
  const scene = stageShot(name, world);
  screen = scene.screen;
  countdown = scene.countdown;
  banner = scene.banner;
  bannerUntil = Infinity;
  let painted = 0;
  function paint() {
    renderer.draw({ world, screen, countdown, banner, bestMs: best });
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas);
  let accumulator = 0;
  let last = performance.now();

  function handleActions() {
    const actions = input.takeActions();
    const click = input.takeClick();
    if (click) {
      audio.unlock();
      const logical = renderer.toLogical(click.x, click.y);
      const start = renderer.buttons.start;
      const again = renderer.buttons.again;
      if (screen === SCREEN_TITLE && start && inside(logical, start)) {
        startRace();
        return;
      }
      if (screen === SCREEN_FINISHED && again && inside(logical, again)) {
        startRace();
        return;
      }
      if (screen === SCREEN_PAUSED) {
        screen = SCREEN_RACE;
        announce('Playing.');
        return;
      }
    }
    if (actions & ACTION_CONFIRM) {
      if (screen === SCREEN_TITLE || screen === SCREEN_FINISHED) startRace();
      else if (screen === SCREEN_PAUSED) {
        screen = SCREEN_RACE;
        announce('Playing.');
      }
    } else if (actions & ACTION_PAUSE) {
      if (screen === SCREEN_RACE) {
        screen = SCREEN_PAUSED;
        audio.engineOff();
        announce('Paused.');
      } else if (screen === SCREEN_PAUSED) {
        screen = SCREEN_RACE;
        announce('Playing.');
      }
    }
    if (actions & ACTION_RESTART && (screen === SCREEN_RACE || screen === SCREEN_PAUSED || screen === SCREEN_FINISHED)) {
      startRace();
    }
  }

  function inside(point, rect) {
    return point.x >= rect.x && point.x <= rect.x + rect.w && point.y >= rect.y && point.y <= rect.y + rect.h;
  }

  function step() {
    if (screen === SCREEN_COUNTDOWN) {
      const prev = Math.ceil(countdownLeft);
      countdownLeft -= STEP;
      countdown = Math.max(0, Math.ceil(countdownLeft));
      if (countdownLeft <= 0) beginRacing();
      else if (Math.ceil(countdownLeft) !== prev) audio.countdown(false);
      // The cars hold still on the grid during the countdown.
      return;
    }
    if (screen !== SCREEN_RACE) return;
    const events = stepWorld(world, input.drive(renderer.playerCssX()), STEP);
    audio.engine(Math.min(1, world.player.speed / CAR.maxSpeed));
    if (events & EVENT_LAP) {
      audio.lap();
      if (world.player.lap === LAPS) showBanner('FINAL LAP', 'One more lap — hold it together', 2.5);
      else if (world.player.lap <= LAPS) showBanner(`LAP ${world.player.lap}`, `Lap time ${formatTime(world.player.lastLapMs)}`, 2);
      announce(`Lap ${world.player.lap} of ${LAPS}.`);
    }
    if (events & EVENT_FINISH) endRace();
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    handleActions();
    if (screen === SCREEN_COUNTDOWN || screen === SCREEN_RACE) {
      while (accumulator >= STEP && (screen === SCREEN_COUNTDOWN || screen === SCREEN_RACE)) {
        step();
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
    }
    if (banner && world.timeMs > bannerUntil) banner = null;
    renderer.draw({ world, screen, countdown, banner, bestMs: best });
  }

  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
