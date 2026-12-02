// The screenshot scenes behind ?shot=start|race|finish|podium. Each one plays the real
// rules forward from a fresh race for a fixed amount of simulated time, steered by the
// same autopilot that drives the rivals, so the frame is what a real game looks like and
// the same seed always gives the same frame.

import { STEP } from './config.js';
import { autopilot, resetRace, stepWorld, EVENT_FINISH } from './world.js';
import { SCREEN_COUNTDOWN, SCREEN_FINISHED, SCREEN_RACE } from './render.js';

/** Simulate `seconds` of racing with the autopilot at the wheel of every car. */
function simulate(world, seconds) {
  const steps = Math.round(seconds / STEP);
  for (let i = 0; i < steps; i += 1) {
    if (stepWorld(world, autopilot(world, world.player), STEP) & EVENT_FINISH) break;
  }
}

/**
 * Set `world` to the named scene and return the screen to draw over it.
 * start: cars on the grid, countdown showing 3. race: mid-race on lap 2, at speed.
 * finish: the player crossing the line into the final lap. podium: race complete.
 */
export function stageShot(name, world) {
  resetRace(world);
  if (name === 'race') {
    world.racing = true;
    world.player.lapStartMs = 0;
    simulate(world, 13.5);
    return { screen: SCREEN_RACE, countdown: null, banner: null };
  }
  if (name === 'finish') {
    world.racing = true;
    world.player.lapStartMs = 0;
    simulate(world, 19.5);
    return { screen: SCREEN_RACE, countdown: null, banner: { text: 'FINAL LAP', sub: 'One more lap — hold it together' } };
  }
  if (name === 'podium') {
    world.racing = true;
    world.player.lapStartMs = 0;
    simulate(world, 400);
    return { screen: SCREEN_FINISHED, countdown: null, banner: null };
  }
  // start (and any unknown name): the grid, countdown about to show 3.
  return { screen: SCREEN_COUNTDOWN, countdown: 3, banner: null };
}
