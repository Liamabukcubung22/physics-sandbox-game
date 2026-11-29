// Deterministic screenshot poses: ?shot=bridge|tower|vehicle|free
// Each pose stamps a hand-built blueprint, runs the real simulation a
// fixed number of 1/60s steps from a fixed seed, then freezes the frame
// at a dramatic moment — a bridge mid-collapse, a tower leaning, a cart
// mid-jump, a bomb mid-blast. Same URL, same pixels, every time.

import { makeSpec } from './parts.js';

const STEP = 1 / 60;

function runSteps(game, seconds, drive) {
  const n = Math.round(seconds / STEP);
  for (let i = 0; i < n; i++) {
    if (drive) game.applyDrive(drive);
    game.stepPhysics(STEP);
  }
}

// A wobbly plank bridge across the gap, a test ball rolling onto it,
// and a bomb underneath so the middle sags as the ball crosses.
export function poseBridge(game) {
  game.loadLevel(0);
  game.state.specs = [
    makeSpec('wood', 430, 640, 520, 640),
    makeSpec('wood', 520, 640, 610, 648),
    makeSpec('wood', 610, 648, 700, 648),
    makeSpec('wood', 700, 648, 790, 640),
    makeSpec('wood', 790, 640, 850, 640),
    makeSpec('rope', 610, 300, 610, 420),
  ];
  game.rebuildFromSpecs();
  game.startRun();
  // The test ball rolls down the left slope on its own; freeze it while
  // it is crossing the bridge.
  runSteps(game, 1.6, 0);
  game.freezeFrame('Jembatan goyah — bola uji di tengah jurang!');
}

// A tall wooden tower leaning hard, one beam already cracked, the top
// ballast ball swinging from a rope.
export function poseTower(game) {
  game.loadLevel(1);
  game.state.specs = [
    makeSpec('wood', 560, 700, 720, 700),
    makeSpec('wood', 570, 700, 590, 600),
    makeSpec('wood', 710, 700, 690, 600),
    makeSpec('wood', 590, 600, 690, 600),
    // One diagonal per cell triangulates it without the two diagonals
    // colliding where they cross.
    makeSpec('wood', 570, 700, 690, 600),
    makeSpec('wood', 595, 600, 615, 510),
    makeSpec('wood', 685, 600, 665, 510),
    makeSpec('wood', 615, 510, 665, 510),
    makeSpec('wood', 685, 600, 615, 510),
    makeSpec('wood', 618, 510, 640, 420),
    makeSpec('wood', 662, 510, 640, 420),
    makeSpec('wood', 640, 420, 655, 330),
    makeSpec('wood', 640, 420, 625, 330),
    makeSpec('rope', 648, 330, 700, 400),
  ];
  game.rebuildFromSpecs();
  game.startRun();
  runSteps(game, 1.2, 0);
  game.freezeFrame('Menara miring — tahan 3 detik di garis bendera!');
}

// A beam-and-wheel cart launching off the ramp toward the finish flag.
export function poseVehicle(game) {
  game.loadLevel(2);
  game.state.specs = [
    makeSpec('wood', 220, 668, 340, 668),
    makeSpec('wood', 220, 668, 200, 620),
    makeSpec('wood', 340, 668, 360, 620),
    makeSpec('wood', 200, 620, 360, 620),
    makeSpec('wheel', 220, 668, 220, 668, 26),
    makeSpec('wheel', 340, 668, 340, 668, 26),
  ];
  game.rebuildFromSpecs();
  game.startRun();
  runSteps(game, 2.0, 1);
  game.freezeFrame('Kereta melompat dari tanjakan menuju finish!');
}

// Free mode: a tower of mixed parts with a bomb going off in the middle.
export function poseFree(game) {
  game.loadLevel(3);
  game.state.specs = [
    makeSpec('wood', 500, 700, 640, 700),
    makeSpec('wood', 520, 700, 540, 610),
    makeSpec('wood', 620, 700, 600, 610),
    makeSpec('wood', 540, 610, 600, 610),
    makeSpec('steel', 530, 610, 610, 560),
    makeSpec('wheel', 570, 560, 570, 560, 26),
    makeSpec('ball', 500, 660, 500, 660, 18),
    makeSpec('ball', 660, 660, 660, 660, 16),
    makeSpec('rope', 570, 300, 570, 420),
    makeSpec('bomb', 570, 650, 570, 650, 14),
    makeSpec('wood', 700, 700, 820, 700),
    makeSpec('wood', 720, 700, 740, 620),
    makeSpec('wood', 800, 700, 780, 620),
    makeSpec('wood', 740, 620, 780, 620),
  ];
  game.rebuildFromSpecs();
  game.startRun();
  runSteps(game, 1.85, 0);
  game.freezeFrame('BOOM! Taman runtuh — bangun lagi sesukamu.');
}

export function stageShot(name, game) {
  if (name === 'tower') return poseTower(game);
  if (name === 'vehicle') return poseVehicle(game);
  if (name === 'free') return poseFree(game);
  return poseBridge(game);
}
