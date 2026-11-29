// Mouse + keyboard tools: picking a tool from the toolbar, dragging to
// place beams/ropes, clicking to drop wheels/balls/bombs, erasing parts,
// and grabbing particles to drag them while the simulation runs.

import { makeSpec, partAtPoint, specCost } from './parts.js';
import { PART_DEFS } from './parts.js';

export const TOOLS = ['grab', 'wood', 'steel', 'wheel', 'ball', 'rope', 'bomb', 'erase'];

export class ToolController {
  constructor(game) {
    this.game = game;
    this.tool = 'grab';
    this.dragStart = null; // {x, y} in canvas coords
    this.dragging = false;
    this.grabbed = null; // particle being dragged
    this.grabOffset = { x: 0, y: 0 };
    this.keys = new Set();
  }

  setTool(name) {
    if (!TOOLS.includes(name)) return;
    this.tool = name;
    this.dragStart = null;
    this.dragging = false;
    this.grabbed = null;
    document.querySelectorAll('.tool').forEach((el) => {
      el.classList.toggle('active', el.dataset.tool === name);
    });
    this.game.sounds.click();
  }

  snap(v) {
    return this.game.snapOn ? Math.round(v / 20) * 20 : v;
  }

  onMouseDown(x, y) {
    this.game.sounds.ensure();
    const g = this.game;
    if (this.tool === 'erase') {
      const part = partAtPoint(g.state.parts, x, y, 26);
      if (part) g.removePart(part);
      return;
    }
    if (this.tool === 'grab') {
      const part = partAtPoint(g.state.parts, x, y, 30);
      if (part) {
        // Grab the nearest particle of that part.
        let best = null, bestD = 1e9;
        for (const p of part.particles) {
          const d = Math.hypot(p.x - x, p.y - y);
          if (d < bestD) { bestD = d; best = p; }
        }
        this.grabbed = best;
        this.grabOffset = { x: best.x - x, y: best.y - y };
      }
      return;
    }
    if (this.tool === 'wheel' || this.tool === 'ball' || this.tool === 'bomb') {
      const kind = this.tool;
      const radius = kind === 'wheel' ? 26 : kind === 'ball' ? 18 : 14;
      g.addSpec(makeSpec(kind, this.snap(x), this.snap(y), this.snap(x), this.snap(y), radius));
      return;
    }
    // wood / steel / rope: drag from here to release point.
    this.dragStart = { x: this.snap(x), y: this.snap(y) };
    this.dragging = true;
  }

  onMouseMove(x, y) {
    const g = this.game;
    if (this.grabbed) {
      const p = this.grabbed;
      p.x = x + this.grabOffset.x;
      p.y = y + this.grabOffset.y;
      p.ox = p.x; p.oy = p.y;
      return;
    }
    if (this.dragging && this.dragStart) {
      const x2 = this.snap(x), y2 = this.snap(y);
      g.state.ghost = {
        kind: this.tool,
        x1: this.dragStart.x, y1: this.dragStart.y, x2, y2,
      };
    } else {
      g.state.ghost = null;
    }
  }

  onMouseUp(x, y) {
    const g = this.game;
    if (this.grabbed) { this.grabbed = null; return; }
    if (!this.dragging || !this.dragStart) return;
    this.dragging = false;
    g.state.ghost = null;
    const x1 = this.dragStart.x, y1 = this.dragStart.y;
    const x2 = this.snap(x), y2 = this.snap(y);
    this.dragStart = null;
    const len = Math.hypot(x2 - x1, y2 - y1);
    if (this.tool === 'rope') {
      if (len < 30) return;
      g.addSpec(makeSpec('rope', x1, y1, x2, y2));
    } else if (this.tool === 'wood' || this.tool === 'steel') {
      if (len < 24) return;
      g.addSpec(makeSpec(this.tool, x1, y1, x2, y2));
    }
  }

  onKeyDown(code) {
    this.keys.add(code);
    const g = this.game;
    if (code === 'Space') { g.toggleRun(); return true; }
    if (code === 'KeyR') { g.resetLevel(); return true; }
    const digitMap = { Digit1: 'wood', Digit2: 'steel', Digit3: 'wheel', Digit4: 'ball', Digit5: 'rope', Digit6: 'bomb', Digit7: 'erase', KeyV: 'grab' };
    if (digitMap[code]) { this.setTool(digitMap[code]); return true; }
    return false;
  }

  onKeyUp(code) { this.keys.delete(code); }

  // -1 left, +1 right, 0 none — drives every wheel while running.
  driveDirection() {
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) return -1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) return 1;
    return 0;
  }

  // How much budget the current blueprint costs.
  static totalCost(specs) {
    return specs.reduce((sum, s) => sum + specCost(s), 0);
  }

  static budgetLeft(level, specs) {
    return level.budget - ToolController.totalCost(specs);
  }
}
