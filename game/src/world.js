// The race itself: cars, driving physics, laps and timing. No DOM in here, so the same
// code runs in the browser and in a Node test that proves a car can finish three laps.

import { CAR, FIELD, KMH_PER_PX, LAPS, RIVALS, STEP, TRACK_HALF, RUNOFF } from './config.js';
import { buildTrack, nearestSample, wrapDelta } from './track.js';

export const EVENT_LAP = 1;
export const EVENT_FINISH = 2;
export const EVENT_OFFTRACK = 4;

/** Wrap an angle into [-PI, PI]. */
function wrapAngle(a) {
  while (a > Math.PI) a -= 2 * Math.PI;
  while (a < -Math.PI) a += 2 * Math.PI;
  return a;
}

function makeCar(name, colour, skill, lane, gridSlot, track) {
  // Grid slots: two rows behind the line, the player at the back so there is
  // something to chase.
  const row = Math.floor(gridSlot / 2);
  const side = gridSlot % 2 === 0 ? -1 : 1;
  const back = 26 + row * 42;
  const spacing = track.length / track.count;
  const idx = (track.count - Math.round(back / spacing) + track.count) % track.count;
  const s = track.samples[idx];
  const x = s.x + s.nx * (side * 20) + Math.cos(s.angle) * 0;
  const y = s.y + s.ny * (side * 20);
  return {
    name, colour, skill, lane,
    x, y, angle: s.angle, speed: 0,
    sample: idx, progress: -back / spacing, lap: 1,
    finished: false, finishMs: null,
    offTrack: false,
    lapStartMs: 0, lapTimes: [], lastLapMs: null, bestLapMs: null,
  };
}

/** Create a fresh race. `seed` only places the decorations (via the renderer), not the cars. */
export function createWorld() {
  const track = buildTrack();
  const cars = [];
  cars.push(makeCar('YOU', '#ff4b2e', 1, 0, 3, track));
  for (let i = 0; i < RIVALS.length; i += 1) {
    cars.push(makeCar(RIVALS[i].name, RIVALS[i].colour, RIVALS[i].skill, RIVALS[i].lane, i, track));
  }
  return {
    track,
    cars,
    player: cars[0],
    timeMs: 0,
    raceMs: 0,
    racing: false,
    finished: false,
    events: 0,
  };
}

/** Put every car back on the grid for a new race. */
export function resetRace(world) {
  const fresh = createWorld();
  world.cars = fresh.cars;
  world.player = fresh.cars[0];
  world.timeMs = 0;
  world.raceMs = 0;
  world.racing = false;
  world.finished = false;
  world.events = 0;
}

/**
 * One fixed step. `drive` is the player's input { steer -1..1, throttle 0..1, brake 0..1 }.
 * Returns a bitmask of EVENT_* for what happened to the player this step.
 */
export function stepWorld(world, drive, dt = STEP) {
  world.timeMs += dt * 1000;
  if (world.racing) world.raceMs += dt * 1000;
  let events = 0;
  for (const car of world.cars) {
    const isPlayer = car === world.player;
    const input = isPlayer ? drive : autopilot(world, car);
    events |= stepCar(world, car, input, dt);
  }
  // Gentle car-to-car push-apart so rivals cannot occupy the same paint.
  const cars = world.cars;
  for (let i = 0; i < cars.length; i += 1) {
    for (let j = i + 1; j < cars.length; j += 1) {
      const a = cars[i];
      const b = cars[j];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d = Math.hypot(dx, dy);
      const min = 30;
      if (d > 0.01 && d < min) {
        const push = (min - d) / 2;
        const ux = dx / d;
        const uy = dy / d;
        a.x -= ux * push;
        a.y -= uy * push;
        b.x += ux * push;
        b.y += uy * push;
        a.speed *= 0.995;
        b.speed *= 0.995;
      }
    }
  }
  world.events = events;
  return events;
}

function stepCar(world, car, input, dt) {
  const { track } = world;
  let events = 0;
  const near = nearestSample(track, car.x, car.y, car.sample);
  car.sample = near.index;
  car.offTrack = Math.abs(near.lateral) > TRACK_HALF;
  const onGrass = car.offTrack;

  const maxSpeed = (onGrass ? CAR.grassMaxSpeed : CAR.maxSpeed) * car.skill;
  if (input.throttle > 0 && car.speed < maxSpeed) {
    car.speed += CAR.accel * input.throttle * (onGrass ? 0.55 : 1) * dt;
  }
  if (input.brake > 0) {
    car.speed -= CAR.brake * input.brake * dt;
    if (car.speed < 0) car.speed = 0;
  }
  // Drag grows with speed; grass drags much harder.
  car.speed -= car.speed * (onGrass ? CAR.grassDrag : CAR.drag) * dt;
  if (car.speed < 0) car.speed = 0;
  if (car.speed > maxSpeed) car.speed = Math.max(maxSpeed, car.speed - CAR.brake * dt);

  // Steering bites more at low speed and less at full speed.
  const speedFactor = Math.min(1, car.speed / 130);
  const highSpeedEase = 1 / (1 + car.speed / 520);
  car.angle += input.steer * CAR.turnRate * speedFactor * highSpeedEase * dt;

  car.x += Math.cos(car.angle) * car.speed * dt;
  car.y += Math.sin(car.angle) * car.speed * dt;

  // The barrier: past the runoff the car is pushed back onto the grass and slowed.
  const after = nearestSample(track, car.x, car.y, car.sample);
  car.sample = after.index;
  if (Math.abs(after.lateral) > TRACK_HALF + RUNOFF) {
    const s = track.samples[after.index];
    const over = Math.abs(after.lateral) - (TRACK_HALF + RUNOFF);
    const sign = after.lateral >= 0 ? 1 : -1;
    car.x -= s.nx * sign * over;
    car.y -= s.ny * sign * over;
    car.speed *= 0.55;
  }

  // Progress along the centreline, unwrapped so crossing the line just adds up.
  const prev = car.prevSample === undefined ? car.sample : car.prevSample;
  const d = wrapDelta(track, prev, car.sample);
  car.prevSample = car.sample;
  car.progress += d;

  // Lap counting, player only: every full loop past the line is a lap.
  if (car === world.player && world.racing && !car.finished) {
    const lap = Math.floor(car.progress / track.count) + 1;
    if (lap > car.lap && car.progress > 0) {
      car.lap = lap;
      const lapMs = world.raceMs - car.lapStartMs;
      car.lapTimes.push(lapMs);
      car.lastLapMs = lapMs;
      if (car.bestLapMs === null || lapMs < car.bestLapMs) car.bestLapMs = lapMs;
      car.lapStartMs = world.raceMs;
      events |= EVENT_LAP;
      if (lap > LAPS) {
        car.finished = true;
        car.finishMs = world.raceMs;
        world.finished = true;
        world.racing = false;
        events |= EVENT_FINISH;
      }
    }
    if (car.offTrack && !car.wasOffTrack) events |= EVENT_OFFTRACK;
    car.wasOffTrack = car.offTrack;
  }
  // Rivals race the same laps so the position battle means something; they stop
  // counting once they finish, but keep driving.
  if (car !== world.player && world.racing) {
    const lap = Math.floor(car.progress / track.count) + 1;
    if (lap > car.lap && car.progress > 0) {
      car.lap = lap;
      if (lap > LAPS) {
        car.finished = true;
        car.finishMs = world.raceMs;
      }
    }
  }
  return events;
}

/** The player's position among the cars, by progress (1 = leading). */
export function playerPosition(world) {
  const sorted = [...world.cars].sort((a, b) => {
    if (a.finished !== b.finished) return a.finished ? -1 : 1;
    if (a.finished && b.finished) return (a.finishMs ?? 0) - (b.finishMs ?? 0);
    return b.progress - a.progress;
  });
  return sorted.indexOf(world.player) + 1;
}

/** Speed of a car in km/h, as the HUD shows it. */
export function speedKmh(car) {
  return Math.round(car.speed * KMH_PER_PX);
}

/**
 * The autopilot: steer at a point a little way up the racing line, brake when the road
 * ahead turns hard and the car is going too fast for it. The same brain drives the
 * rivals (with their skill and lane) and stages the screenshot scenes.
 */
export function autopilot(world, car) {
  const { track } = world;
  const samples = track.samples;
  const look = Math.round(16 + car.speed * 0.055);
  const target = samples[(car.sample + look) % track.count];
  // Aim at the racing line: the centreline shifted by this car's lane.
  const tx = target.x + target.nx * (car.lane || 0);
  const ty = target.y + target.ny * (car.lane || 0);
  const want = Math.atan2(ty - car.y, tx - car.x);
  const diff = wrapAngle(want - car.angle);
  const steer = Math.max(-1, Math.min(1, diff * 2.4));

  // How hard does the road turn in the next stretch? Brake for it early.
  let turn = 0;
  for (let i = 4; i <= 40; i += 4) {
    turn = Math.max(turn, Math.abs(samples[(car.sample + i) % track.count].curve));
  }
  const cornerSpeed = turn > 0.9 ? 120 : turn > 0.55 ? 175 : turn > 0.3 ? 235 : 330;
  const maxSpeed = CAR.maxSpeed * car.skill;
  const targetSpeed = Math.min(cornerSpeed, maxSpeed);
  const throttle = car.speed < targetSpeed ? 1 : 0;
  const brake = car.speed > targetSpeed + 25 ? 1 : 0;
  return { steer, throttle, brake };
}
