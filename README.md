# Ember Coast Grand Prix

An original top-down 3-lap circuit racing game for the Make.fun "best racing game" bounty.

- Play: open `game/index.html` in a desktop browser. Keyboard (arrows/WASD, Space brake, P pause, R restart) and mouse (click to start, hold to steer).
- A closed coastal circuit with 4 cars, lap counter, speed readout, lap times, and a chequered finish line. 3 laps, then a race-complete screen with total and best lap times.
- Built with plain HTML/CSS/JS and canvas; no network requests. `main.ts` (Node 22) hands the game in by building `dossier.json` from `game/` and `screenshots/`.
