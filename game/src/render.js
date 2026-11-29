// Canvas renderer: sky, textured ground and materials, parts, flags,
// dust and explosion particles, screen shake. Everything is drawn with
// the 2D canvas API — no image files, so the game loads nothing.

import { makeRng, range } from './rng.js';

export function makeScenery(seed) {
  const rng = makeRng(seed);
  const clouds = [];
  for (let i = 0; i < 7; i++) {
    clouds.push({ x: range(rng, 0, 1280), y: range(rng, 40, 220), s: range(rng, 0.6, 1.4), v: range(rng, 3, 9) });
  }
  const hills = [];
  for (let i = 0; i < 5; i++) {
    hills.push({ x: range(rng, -100, 1300), y: range(rng, 700, 730), r: range(rng, 60, 110) });
  }
  const birds = [];
  for (let i = 0; i < 4; i++) {
    birds.push({ x: range(rng, 0, 1280), y: range(rng, 60, 160), v: range(rng, 12, 25) });
  }
  return { clouds, hills, birds, seed };
}

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.scenery = makeScenery(20261129);
    this.shake = 0;
    this.flash = 0;
  }

  addShake(amount) { this.shake = Math.min(14, this.shake + amount); }
  addFlash(amount) { this.flash = Math.min(0.7, this.flash + amount); }

  draw(state) {
    const ctx = this.ctx;
    const W = 1280, H = 800;
    ctx.save();
    if (this.shake > 0.2) {
      ctx.translate((Math.random() - 0.5) * this.shake, (Math.random() - 0.5) * this.shake);
      this.shake *= 0.86;
    }
    this.drawSky(ctx, W, H, state.time);
    this.drawHills(ctx);
    this.drawGround(ctx, state.level);
    this.drawFlag(ctx, state.level);
    this.drawTargetZone(ctx, state);
    for (const part of state.parts) this.drawPart(ctx, part);
    this.drawTestBall(ctx, state);
    this.drawEffects(ctx, state);
    this.drawGhost(ctx, state);
    ctx.restore();
    if (this.flash > 0.01) {
      ctx.fillStyle = `rgba(255, 240, 180, ${this.flash})`;
      ctx.fillRect(0, 0, W, H);
      this.flash *= 0.8;
    }
    if (state.mode === 'build') this.drawBuildHint(ctx, state);
  }

  drawSky(ctx, W, H, time) {
    const sky = ctx.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, '#5ea3d8');
    sky.addColorStop(0.55, '#9cc8e8');
    sky.addColorStop(0.8, '#f6d9a0');
    sky.addColorStop(1, '#f6d9a0');
    ctx.fillStyle = sky;
    ctx.fillRect(-20, -20, W + 40, H + 40);
    // Sun with a soft halo.
    ctx.fillStyle = '#fff3b0';
    ctx.beginPath(); ctx.arc(1120, 90, 42, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255, 243, 176, 0.35)';
    ctx.beginPath(); ctx.arc(1120, 90, 62, 0, Math.PI * 2); ctx.fill();
    // Drifting clouds.
    ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
    for (const c of this.scenery.clouds) {
      const x = ((c.x + time * c.v) % 1400) - 60;
      ctx.beginPath();
      ctx.ellipse(x, c.y, 52 * c.s, 20 * c.s, 0, 0, Math.PI * 2);
      ctx.ellipse(x + 34 * c.s, c.y + 6, 36 * c.s, 15 * c.s, 0, 0, Math.PI * 2);
      ctx.ellipse(x - 34 * c.s, c.y + 7, 30 * c.s, 13 * c.s, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    // Tiny birds.
    ctx.strokeStyle = 'rgba(40, 60, 80, 0.7)';
    ctx.lineWidth = 2;
    for (const b of this.scenery.birds) {
      const x = ((b.x + time * b.v) % 1400) - 60;
      const flap = Math.sin(time * 6 + b.x) * 4;
      ctx.beginPath();
      ctx.moveTo(x - 8, b.y + flap); ctx.quadraticCurveTo(x, b.y - 4, x, b.y);
      ctx.quadraticCurveTo(x, b.y - 4, x + 8, b.y + flap);
      ctx.stroke();
    }
  }

  drawHills(ctx) {
    ctx.fillStyle = '#7fae7a';
    for (const h of this.scenery.hills) {
      ctx.beginPath(); ctx.arc(h.x, h.y + h.r * 0.7, h.r, Math.PI, 0); ctx.fill();
    }
  }

  drawGround(ctx, level) {
    for (const s of level.ground) {
      if (s.y1 >= 790) continue; // the safety floor is invisible
      const dx = s.x2 - s.x1, dy = s.y2 - s.y1;
      const len = Math.hypot(dx, dy);
      const nx = -dy / len, ny = dx / len;
      // Dirt body.
      ctx.fillStyle = '#8a5a33';
      ctx.beginPath();
      ctx.moveTo(s.x1, s.y1);
      ctx.lineTo(s.x2, s.y2);
      ctx.lineTo(s.x2 + nx * 34, s.y2 + ny * 34);
      ctx.lineTo(s.x1 + nx * 34, s.y1 + ny * 34);
      ctx.closePath(); ctx.fill();
      // Grassy top with a ragged edge.
      ctx.strokeStyle = '#57a047';
      ctx.lineWidth = 10; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(s.x1, s.y1 - 3); ctx.lineTo(s.x2, s.y2 - 3); ctx.stroke();
      ctx.strokeStyle = '#7cc46a';
      ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(s.x1, s.y1 - 6); ctx.lineTo(s.x2, s.y2 - 6); ctx.stroke();
      // Dirt speckles.
      ctx.fillStyle = 'rgba(60, 35, 15, 0.5)';
      for (let d = 12; d < len; d += 46) {
        const t = d / len;
        ctx.beginPath();
        ctx.arc(s.x1 + dx * t + nx * 18, s.y1 + dy * t + ny * 18, 3, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  drawFlag(ctx, level) {
    if (!level.flag) return;
    const f = level.flag;
    ctx.strokeStyle = '#5b4636';
    ctx.lineWidth = 6; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(f.x, f.y); ctx.lineTo(f.x, f.y - 110); ctx.stroke();
    ctx.fillStyle = '#e4572e';
    ctx.beginPath();
    ctx.moveTo(f.x, f.y - 110);
    ctx.lineTo(f.x + 52, f.y - 96);
    ctx.lineTo(f.x, f.y - 82);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 13px Trebuchet MS, sans-serif';
    ctx.fillText('FINISH', f.x - 24, f.y - 118);
    if (level.flagLine) {
      ctx.strokeStyle = 'rgba(229, 87, 46, 0.65)';
      ctx.setLineDash([10, 8]);
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(level.flagLine.x1, level.flagLine.y1); ctx.lineTo(level.flagLine.x2, level.flagLine.y2); ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = '#e4572e';
      ctx.font = 'bold 14px Trebuchet MS, sans-serif';
      ctx.fillText('▲ CAPAI GARIS INI', level.flagLine.x1 + 8, level.flagLine.y1 - 8);
    }
  }

  drawTargetZone(ctx, state) {
    if (state.levelIndex === 0) {
      ctx.fillStyle = 'rgba(122, 228, 149, 0.18)';
      ctx.fillRect(880, 560, 400, 80);
      ctx.strokeStyle = 'rgba(122, 228, 149, 0.8)';
      ctx.setLineDash([8, 6]);
      ctx.lineWidth = 2;
      ctx.strokeRect(880, 560, 400, 80);
      ctx.setLineDash([]);
      ctx.fillStyle = '#2e7d5b';
      ctx.font = 'bold 14px Trebuchet MS, sans-serif';
      ctx.fillText('ZONA AMAN BOLA UJI', 950, 585);
    }
  }

  drawPart(ctx, part) {
    const ps = part.particles;
    if (ps.length === 0) return;
    if (part.kind === 'wood' || part.kind === 'steel') {
      const w = part.kind === 'wood' ? 13 : 9;
      // Draw the beam piece by piece: a snapped segment reads as snapped,
      // the rest of the beam stays solid.
      for (let i = 0; i + 1 < ps.length; i++) {
        const c = part.segmentConstraints[i];
        if (c && c.broken) {
          ctx.fillStyle = part.kind === 'wood' ? '#b07a3f' : '#8d9aa8';
          ctx.beginPath(); ctx.arc(ps[i].x, ps[i].y, 6, 0, Math.PI * 2); ctx.fill();
          continue;
        }
        const a = ps[i], b = ps[i + 1];
        const dx = b.x - a.x, dy = b.y - a.y;
        const len = Math.hypot(dx, dy) || 1;
        ctx.save();
        ctx.translate(a.x, a.y);
        ctx.rotate(Math.atan2(dy, dx));
        ctx.fillStyle = part.kind === 'wood' ? '#b07a3f' : '#8d9aa8';
        ctx.strokeStyle = part.kind === 'wood' ? '#7d5222' : '#5b6773';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(0, -w / 2, len, w, 4);
        ctx.fill(); ctx.stroke();
        // Wood grain / steel rivets: the texture that shows the material.
        if (part.kind === 'wood') {
          ctx.strokeStyle = 'rgba(125, 82, 34, 0.7)';
          ctx.lineWidth = 1.5;
          for (let gx = 8; gx < len - 4; gx += 22) {
            ctx.beginPath(); ctx.moveTo(gx, -w / 2 + 3); ctx.lineTo(gx + 10, w / 2 - 3); ctx.stroke();
          }
        } else {
          ctx.fillStyle = '#5b6773';
          ctx.beginPath(); ctx.arc(len / 2, 0, 2.5, 0, Math.PI * 2); ctx.fill();
        }
        ctx.restore();
      }
      return;
    } else if (part.kind === 'wheel') {
      const c = part.centre;
      // Spokes are constraints 0-5; a broken spoke is not drawn, and a
      // wheel that lost most of its spokes is debris, not a disc.
      const intactSpokes = part.constraints.slice(0, 6).filter((x) => !x.broken).length;
      if (intactSpokes >= 4) {
        ctx.fillStyle = '#2b2f36';
        ctx.beginPath(); ctx.arc(c.x, c.y, part.radius, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#454b55';
        ctx.beginPath(); ctx.arc(c.x, c.y, part.radius - 8, 0, Math.PI * 2); ctx.fill();
      }
      ctx.strokeStyle = '#c8d2dc';
      ctx.lineWidth = 3;
      for (let i = 0; i < part.rim.length; i++) {
        if (part.constraints[i] && part.constraints[i].broken) continue;
        ctx.beginPath(); ctx.moveTo(c.x, c.y); ctx.lineTo(part.rim[i].x, part.rim[i].y); ctx.stroke();
      }
      ctx.fillStyle = '#f5a623';
      ctx.beginPath(); ctx.arc(c.x, c.y, 7, 0, Math.PI * 2); ctx.fill();
    } else if (part.kind === 'ball') {
      const p = ps[0];
      const grad = ctx.createRadialGradient(p.x - 6, p.y - 7, 3, p.x, p.y, part.radius);
      grad.addColorStop(0, '#ff9d6b');
      grad.addColorStop(1, '#c73e14');
      ctx.fillStyle = grad;
      ctx.beginPath(); ctx.arc(p.x, p.y, part.radius, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#7d2408';
      ctx.lineWidth = 2; ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.75)';
      ctx.beginPath(); ctx.arc(p.x - 6, p.y - 7, 4, 0, Math.PI * 2); ctx.fill();
    } else if (part.kind === 'rope') {
      // Draw only the segments whose constraint still holds: a snapped
      // rope must read as snapped, not as a stretched rubber band.
      ctx.strokeStyle = '#8a6b3a';
      ctx.lineWidth = 4; ctx.lineCap = 'round';
      for (let i = 0; i + 1 < ps.length; i++) {
        const c = part.constraints[i];
        if (c && c.broken) continue;
        ctx.beginPath(); ctx.moveTo(ps[i].x, ps[i].y); ctx.lineTo(ps[i + 1].x, ps[i + 1].y); ctx.stroke();
      }
      ctx.fillStyle = '#5d4526';
      ctx.beginPath(); ctx.arc(ps[0].x, ps[0].y, 5, 0, Math.PI * 2); ctx.fill();
    } else if (part.kind === 'bomb') {
      const p = ps[0];
      if (part.exploded) return;
      ctx.fillStyle = '#22242a';
      ctx.beginPath(); ctx.arc(p.x, p.y, 14, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.25)';
      ctx.beginPath(); ctx.arc(p.x - 4, p.y - 5, 4, 0, Math.PI * 2); ctx.fill();
      // Sparking fuse, faster as the fuse burns down.
      const flick = Math.random() * 6;
      ctx.strokeStyle = '#f5a623';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(p.x + 8, p.y - 10); ctx.lineTo(p.x + 14, p.y - 18 - flick); ctx.stroke();
      ctx.fillStyle = '#ffd166';
      ctx.beginPath(); ctx.arc(p.x + 14, p.y - 18 - flick, 3.5, 0, Math.PI * 2); ctx.fill();
    }
  }

  drawTestBall(ctx, state) {
    const b = state.testBallParticle;
    if (!b) return;
    const grad = ctx.createRadialGradient(b.x - 6, b.y - 7, 3, b.x, b.y, b.r);
    grad.addColorStop(0, '#a5e8ff');
    grad.addColorStop(1, '#1d7fb8');
    ctx.fillStyle = grad;
    ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#0d4d73';
    ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 11px Trebuchet MS, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('UJI', b.x, b.y + 4);
    ctx.textAlign = 'left';
  }

  drawEffects(ctx, state) {
    for (const e of state.effects) {
      if (e.kind === 'dust') {
        ctx.fillStyle = `rgba(190, 170, 140, ${e.life / e.max})`;
        ctx.beginPath(); ctx.arc(e.x, e.y, e.size * (1 + (1 - e.life / e.max)), 0, Math.PI * 2); ctx.fill();
      } else if (e.kind === 'spark') {
        ctx.fillStyle = `rgba(255, ${160 + Math.floor(80 * (e.life / e.max))}, 40, ${e.life / e.max})`;
        ctx.beginPath(); ctx.arc(e.x, e.y, e.size, 0, Math.PI * 2); ctx.fill();
      } else if (e.kind === 'boom') {
        const t = 1 - e.life / e.max;
        ctx.strokeStyle = `rgba(255, 120, 30, ${e.life / e.max})`;
        ctx.lineWidth = 5;
        ctx.beginPath(); ctx.arc(e.x, e.y, 20 + t * 150, 0, Math.PI * 2); ctx.stroke();
        ctx.fillStyle = `rgba(255, 200, 80, ${e.life / e.max})`;
        ctx.beginPath(); ctx.arc(e.x, e.y, 26 + t * 60, 0, Math.PI * 2); ctx.fill();
      }
    }
  }

  drawGhost(ctx, state) {
    const g = state.ghost;
    if (!g || state.mode !== 'build') return;
    ctx.save();
    ctx.globalAlpha = 0.55;
    ctx.strokeStyle = '#ffd166';
    ctx.fillStyle = 'rgba(255, 209, 102, 0.25)';
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 4]);
    if (g.kind === 'wood' || g.kind === 'steel' || g.kind === 'rope') {
      ctx.beginPath(); ctx.moveTo(g.x1, g.y1); ctx.lineTo(g.x2, g.y2); ctx.stroke();
      ctx.beginPath(); ctx.arc(g.x1, g.y1, 5, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(g.x2, g.y2, 5, 0, Math.PI * 2); ctx.fill();
    } else {
      const r = g.kind === 'wheel' ? 26 : g.kind === 'ball' ? 18 : 14;
      ctx.beginPath(); ctx.arc(g.x1, g.y1, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }
    ctx.restore();
    ctx.setLineDash([]);
  }

  drawBuildHint(ctx, state) {
    ctx.fillStyle = 'rgba(20, 30, 40, 0.55)';
    ctx.fillRect(0, 0, 1280, 34);
    ctx.fillStyle = '#ffd166';
    ctx.font = 'bold 15px Trebuchet MS, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`MODE BANGUN — ${state.level.name.toUpperCase()} · ${state.specs.length}/${state.level.budget} bagian`, 640, 22);
    ctx.textAlign = 'left';
  }
}
