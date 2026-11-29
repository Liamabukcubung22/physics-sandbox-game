// RUNTUH! — Sandbox Fisika. Main loop, level state, win/lose flow,
// toolbar wiring and the bridge between tools, physics and renderer.

import { Engine, makeParticle } from './physics.js';
import { buildWorld, makeSpec, specCost } from './parts.js';
import { levelByIndex, scoreForWin, starsForScore } from './levels.js';
import { Renderer } from './render.js';
import { SoundBank } from './audio.js';
import { ToolController } from './tools.js';
import { stageShot } from './shots.js';

const STEP = 1 / 60;
const WORLD_W = 1280;
const WORLD_H = 800;

export class Game {
  constructor(canvas) {
    this.canvas = canvas;
    this.renderer = new Renderer(canvas);
    this.sounds = new SoundBank();
    this.tools = new ToolController(this);
    this.engine = new Engine();
    this.snapOn = true;
    this.levelIndex = 0;
    this.level = levelByIndex(0);
    this.state = {
      mode: 'build', // 'build' | 'run' | 'frozen'
      specs: [],
      parts: [],
      ghost: null,
      effects: [],
      testBallParticle: null,
      time: 0,
      runSeconds: 0,
      breaks: 0,
      won: false,
      aboveLineSince: null,
      score: 0,
      level: this.level,
      levelIndex: 0,
    };
    this.fps = 60;
    this.lastImpactAt = 0;
    this.bindEngineEvents();
    this.loadLevel(0);
  }

  bindEngineEvents() {
    this.engine.onBreak = (c) => {
      this.state.breaks++;
      this.sounds.crack();
      const mx = (c.a.x + c.b.x) / 2, my = (c.a.y + c.b.y) / 2;
      this.spawnEffect('dust', mx, my, 6);
    };
    this.engine.onImpact = (p, speed) => {
      const now = performance.now();
      if (now - this.lastImpactAt < 90 || speed < 16) return;
      this.lastImpactAt = now;
      this.sounds.thud(speed);
      if (speed > 26) this.spawnEffect('dust', p.x, p.y + p.r * 0.6, 4);
    };
  }

  loadLevel(index) {
    this.levelIndex = index;
    this.level = levelByIndex(index);
    this.state.level = this.level;
    this.state.levelIndex = index;
    this.state.mode = 'build';
    this.state.won = false;
    this.state.breaks = 0;
    this.state.runSeconds = 0;
    this.state.aboveLineSince = null;
    this.state.effects = [];
    this.state.ghost = null;
    this.state.specs = this.level.starter.map((s) => makeSpec(s.kind, s.x1, s.y1, s.x2, s.y2, s.radius));
    this.engine.ground = this.level.ground;
    this.rebuildFromSpecs();
    this.updateHud();
  }

  rebuildFromSpecs() {
    this.state.parts = buildWorld(this.engine, this.state.specs);
    this.state.testBallParticle = null;
    if (this.level.testBall) {
      const b = this.level.testBall;
      const p = this.engine.addParticle(makeParticle(b.x, b.y, b.r, false));
      p.invMass = 1.0;
      p.isBall = true;
      this.state.testBallParticle = p;
    }
    this.state.time = 0;
    this.state.runSeconds = 0;
    this.state.breaks = 0;
    this.state.aboveLineSince = null;
  }

  // ---- build-mode editing -----------------------------------------------
  addSpec(spec) {
    const cost = this.state.specs.reduce((s, x) => s + specCost(x), 0) + specCost(spec);
    if (cost > this.level.budget) {
      this.showBanner('Anggaran habis!', `Bagian ini butuh ${specCost(spec)} poin, sisa ${this.level.budget - (cost - specCost(spec))}. Hapus dulu sebagian.`, 2200);
      return false;
    }
    this.state.specs.push(spec);
    this.rebuildFromSpecs();
    this.sounds.place();
    this.updateHud();
    return true;
  }

  removePart(part) {
    const id = part.spec.id;
    this.state.specs = this.state.specs.filter((s) => s.id !== id);
    this.rebuildFromSpecs();
    this.sounds.erase();
    this.updateHud();
  }

  clearAll() {
    this.state.specs = [];
    this.rebuildFromSpecs();
    this.updateHud();
  }

  // ---- run / pause / reset ------------------------------------------------
  startRun() {
    if (this.state.mode === 'run') return;
    this.rebuildFromSpecs();
    this.state.mode = 'run';
    this.state.won = false;
    this.updateHud();
  }

  pauseRun() {
    if (this.state.mode !== 'run') return;
    this.state.mode = 'build';
    // Back to build mode restores the frozen blueprint, not the rubble.
    this.rebuildFromSpecs();
    this.updateHud();
  }

  toggleRun() {
    if (this.state.mode === 'run') this.pauseRun();
    else this.startRun();
  }

  resetLevel() {
    this.loadLevel(this.levelIndex);
  }

  // Freeze a screenshot pose: stop stepping, keep the dramatic frame.
  // No big centre banner — it would hide the action; the caption goes in
  // the small hint bar at the bottom instead.
  freezeFrame(caption) {
    this.state.mode = 'frozen';
    document.getElementById('banner').classList.add('hidden');
    document.getElementById('hint').textContent = `📸 ${caption}`;
    this.updateHud();
  }

  // ---- per-frame simulation ----------------------------------------------
  stepPhysics(dt) {
    const st = this.state;
    // Wheel motors: spin every wheel rim for drive.
    // (applyDrive is called by the loop; bombs tick here.)
    for (const part of st.parts) {
      if (part.kind === 'bomb' && !part.exploded && part.fuse > 0) {
        part.fuse -= dt;
        if (part.fuse <= 0) this.explodeBomb(part);
      }
    }
    this.engine.step(dt);
    st.time += dt;
    st.runSeconds += dt;
    this.checkGoal();
  }

  applyDrive(dir) {
    if (dir === 0) return;
    for (const part of this.state.parts) {
      if (part.kind !== 'wheel' || !part.centre) continue;
      const c = part.centre;
      // The motor pushes the axle forward (capped). No separate spin
      // kick: the gripped contact point makes the wheel roll on its own
      // as the axle moves, and a kick would only fight the spokes.
      const cvx = (c.x - c.ox) * 60;
      // Axle push, capped at a brisk 260 px/s so a cart climbs the ramp
      // in a few seconds instead of crawling.
      if (dir * cvx < 260) c.ox -= dir * 2.0;
    }
  }

  explodeBomb(part) {
    part.exploded = true;
    const p = part.particles[0];
    this.engine.explosions.push({ x: p.x, y: p.y, radius: 190, power: 26 });
    this.spawnEffect('boom', p.x, p.y, 1);
    for (let i = 0; i < 14; i++) {
      this.spawnEffect('spark', p.x + (Math.random() - 0.5) * 60, p.y + (Math.random() - 0.5) * 60, 1);
    }
    this.renderer.addShake(12);
    this.renderer.addFlash(0.5);
    this.sounds.boom();
  }

  checkGoal() {
    const st = this.state;
    if (st.won || st.mode !== 'run') return;
    // Tower level: any player particle above the flag line, held 3s.
    if (this.level.flagLine) {
      let above = false;
      for (const part of st.parts) {
        for (const p of part.particles) {
          if (p.y < this.level.flagLine.y1 && p.x > this.level.flagLine.x1 - 40 && p.x < this.level.flagLine.x2 + 40) above = true;
        }
      }
      if (above) {
        if (!st.aboveLineSince) st.aboveLineSince = st.time;
      } else st.aboveLineSince = null;
    }
    if (this.level.checkWin(st)) this.winLevel();
  }

  winLevel() {
    const st = this.state;
    st.won = true;
    const used = st.specs.reduce((s, x) => s + specCost(x), 0);
    const score = scoreForWin(this.levelIndex, used, st.runSeconds, st.breaks);
    st.score += score;
    const stars = starsForScore(score);
    this.sounds.win();
    this.showBanner(`🎉 MISI SELESAI! +${score} poin ${'⭐'.repeat(stars)}`,
      `Level "${this.level.name}" lolos dengan ${used} poin bagian dalam ${st.runSeconds.toFixed(1)} detik. Lanjut ke level berikutnya!`, 6000);
    this.updateHud();
  }

  // ---- effects -------------------------------------------------------------
  spawnEffect(kind, x, y, count) {
    for (let i = 0; i < count; i++) {
      this.state.effects.push({
        kind,
        x: x + (Math.random() - 0.5) * 14,
        y: y + (Math.random() - 0.5) * 10,
        size: kind === 'dust' ? 3 + Math.random() * 4 : 2 + Math.random() * 3,
        life: kind === 'boom' ? 0.5 : 0.6 + Math.random() * 0.4,
        max: kind === 'boom' ? 0.5 : 0.6 + Math.random() * 0.4,
      });
    }
  }

  updateEffects(dt) {
    for (const e of this.state.effects) e.life -= dt;
    this.state.effects = this.state.effects.filter((e) => e.life > 0);
  }

  // ---- HUD ------------------------------------------------------------------
  updateHud() {
    const st = this.state;
    const $ = (id) => document.getElementById(id);
    $('score').textContent = st.score;
    $('stars').textContent = st.won ? '⭐'.repeat(starsForScore(1000)) : '–';
    $('part-count').textContent = st.specs.reduce((s, x) => s + specCost(x), 0);
    $('part-max').textContent = this.level.budget;
    $('goal-text').textContent = this.level.goal;
    const gs = $('goal-state');
    gs.textContent = st.won ? '✅ MISI SELESAI!' : st.mode === 'run' ? '⏳ Sedang diuji…' : 'Belum diuji';
    gs.className = st.won ? 'win' : '';
    $('mode-label').textContent = st.mode === 'run'
      ? 'MODE JALAN — fisika hidup! A/D untuk mengemudi, Spasi untuk jeda'
      : st.mode === 'frozen'
        ? 'POSE BEKU — tangkapan layar'
        : 'MODE BANGUN — fisika beku, susun dulu strukturnya';
    const playBtn = $('btn-play');
    playBtn.textContent = st.mode === 'run' ? '⏸ Jeda' : '▶ Jalankan';
    playBtn.classList.toggle('running', st.mode === 'run');
    document.querySelectorAll('.level-btn').forEach((el) => {
      el.classList.toggle('active', Number(el.dataset.level) === this.levelIndex);
    });
  }

  showBanner(text, sub, ms) {
    const b = document.getElementById('banner');
    b.innerHTML = '';
    const main = document.createElement('div');
    main.textContent = text;
    b.appendChild(main);
    if (sub) {
      const s = document.createElement('small');
      s.textContent = sub;
      b.appendChild(s);
    }
    b.classList.remove('hidden');
    clearTimeout(this.bannerTimer);
    if (ms < 99999) {
      this.bannerTimer = setTimeout(() => b.classList.add('hidden'), ms);
    }
  }

  // ---- main loop -------------------------------------------------------------
  frame(now) {
    const dt = STEP;
    if (this.state.mode === 'run') {
      const dir = this.tools.driveDirection();
      if (dir !== 0) this.applyDrive(dir);
      this.stepPhysics(dt);
    }
    this.updateEffects(dt);
    this.renderer.draw(this.state);
    // FPS meter, updated twice a second.
    if (!this.lastFrameAt) this.lastFrameAt = now;
    const elapsed = now - this.lastFrameAt;
    if (elapsed > 500) {
      this.fps = Math.round(1000 / Math.max(1, elapsed / this.framesSince));
      document.getElementById('fps').textContent = `${this.fps} fps`;
      this.lastFrameAt = now;
      this.framesSince = 0;
    }
    this.framesSince = (this.framesSince || 0) + 1;
  }
}

// ---- boot -------------------------------------------------------------------
function canvasPoint(canvas, clientX, clientY) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: ((clientX - rect.left) / rect.width) * WORLD_W,
    y: ((clientY - rect.top) / rect.height) * WORLD_H,
  };
}

function boot() {
  const canvas = document.getElementById('game');
  const game = new Game(canvas);
  window.__game = game;

  // Mouse: build tools live on the canvas.
  canvas.addEventListener('mousedown', (e) => {
    const p = canvasPoint(canvas, e.clientX, e.clientY);
    game.tools.onMouseDown(p.x, p.y);
  });
  canvas.addEventListener('mousemove', (e) => {
    const p = canvasPoint(canvas, e.clientX, e.clientY);
    game.tools.onMouseMove(p.x, p.y);
  });
  window.addEventListener('mouseup', (e) => {
    const p = canvasPoint(canvas, e.clientX, e.clientY);
    game.tools.onMouseUp(p.x, p.y);
  });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  // Keyboard.
  window.addEventListener('keydown', (e) => {
    if (e.code === 'Space') e.preventDefault();
    game.tools.onKeyDown(e.code);
  });
  window.addEventListener('keyup', (e) => game.tools.onKeyUp(e.code));

  // Toolbar buttons.
  document.querySelectorAll('.tool').forEach((el) => {
    el.addEventListener('click', () => game.tools.setTool(el.dataset.tool));
  });
  document.querySelectorAll('.level-btn').forEach((el) => {
    el.addEventListener('click', () => {
      game.loadLevel(Number(el.dataset.level));
      game.sounds.click();
    });
  });
  document.getElementById('btn-play').addEventListener('click', () => game.toggleRun());
  document.getElementById('btn-reset').addEventListener('click', () => game.resetLevel());
  document.getElementById('btn-clear').addEventListener('click', () => game.clearAll());
  document.getElementById('gravity').addEventListener('input', (e) => {
    const v = Number(e.target.value) / 100;
    game.engine.gravityScale = v;
    document.getElementById('gravity-val').textContent = `${v.toFixed(1)}×`;
  });
  document.getElementById('snap').addEventListener('change', (e) => { game.snapOn = e.target.checked; });
  document.getElementById('sound').addEventListener('change', (e) => { game.sounds.enabled = e.target.checked; });

  // Screenshot poses from the URL, e.g. ?shot=vehicle
  const shot = new URLSearchParams(window.location.search).get('shot');
  if (shot) {
    stageShot(shot, game);
  }

  let last = performance.now();
  let acc = 0;
  function loop(now) {
    const frameMs = Math.min(100, now - last);
    last = now;
    acc += frameMs;
    while (acc >= 1000 / 60) {
      game.frame(now);
      acc -= 1000 / 60;
    }
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);
}

document.addEventListener('DOMContentLoaded', boot);
