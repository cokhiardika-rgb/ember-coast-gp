// Every tuning number and colour in one place. The playfield is a fixed 1280x720 logical
// area showing the whole circuit at once, so the track is recognisable from one screenshot;
// the renderer scales it to the window, so no rule below depends on the screen size.
export const FIELD = { width: 1280, height: 720 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

/** A race is this many laps of the Ember Coast circuit. */
export const LAPS = 3;

/** Centreline control points of the circuit, in field coordinates. The loop runs
 * clockwise: a long start straight along the bottom, a hairpin up the right side,
 * a sweeping top straight, a kink, then a left-hand S back down to the straight. */
export const TRACK_POINTS = [
  [300, 590],
  [640, 610],
  [980, 590],
  [1140, 480],
  [1150, 300],
  [1040, 170],
  [780, 140],
  [560, 180],
  [400, 140],
  [220, 220],
  [180, 400],
  [220, 520],
];

/** Half the drivable width of the asphalt, in pixels. */
export const TRACK_HALF = 46;
/** How far past the asphalt edge a car may run onto the grass before the barrier stops it. */
export const RUNOFF = 30;

export const CAR = {
  length: 30,
  width: 16,
  /** Top speed on asphalt, px/s (about 210 km/h on the HUD). */
  maxSpeed: 320,
  /** Top speed on grass. */
  grassMaxSpeed: 105,
  accel: 240,
  brake: 520,
  /** Drag, per second, so top speed is an equilibrium rather than a cap. */
  drag: 0.22,
  grassDrag: 1.4,
  /** Steering rate, rad/s, at full lock and low speed; it falls as speed rises. */
  turnRate: 2.7,
};

/** Rivals: name, colour, skill (1 = as fast as the player can be) and grid offset. */
export const RIVALS = [
  { name: 'MARA', colour: '#2fb3ff', skill: 0.97, lane: -22 },
  { name: 'JUNO', colour: '#ffd23e', skill: 0.94, lane: 22 },
  { name: 'KIP', colour: '#c86bff', skill: 0.90, lane: -22 },
];

export const PLAYER_COLOUR = '#ff4b2e';
export const PLAYER_NAME = 'YOU';

export const PALETTE = {
  grassLight: '#57a854',
  grassDark: '#4c9a4b',
  asphalt: '#3b4048',
  asphaltEdge: '#f2f2e9',
  curbRed: '#d9392b',
  curbWhite: '#f5f2e8',
  sand: '#d9c48a',
  tree: '#2e7d32',
  treeDark: '#256b29',
  tyre: '#22252b',
  hudPanel: 'rgba(12, 16, 24, 0.78)',
  hudText: '#f4f6f8',
  hudAccent: '#ffd23e',
  hudMuted: '#aab4c0',
  panel: '#171d29',
  panelEdge: '#2c3648',
  button: '#ff4b2e',
  buttonText: '#ffffff',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Where the best total time is kept between visits (this browser only). */
export const BEST_KEY = 'ember-coast-gp.best-ms';

/** The speed shown on the HUD, km/h, for a world speed in px/s. */
export const KMH_PER_PX = 0.65;
