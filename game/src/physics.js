// Verlet particle + distance-constraint physics engine, written from scratch.
// Particles move by Verlet integration (position - previous position = velocity),
// constraints are relaxed iteratively, and circles collide with ground segments
// and with each other. No external library.

export const GRAVITY = 1400; // px / s^2 at 1.0x

export function makeParticle(x, y, radius, fixed) {
  return {
    x, y, ox: x, oy: y, ax: 0, ay: 0,
    r: radius, invMass: fixed ? 0 : 1,
    fixed: !!fixed, id: -1,
  };
}

export function makeConstraint(a, b, stiffness, breakStrain, kind, partId) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  return {
    a, b, rest: Math.hypot(dx, dy),
    stiffness, breakStrain, kind, partId,
    broken: false,
  };
}

export class Engine {
  constructor() {
    this.particles = [];
    this.constraints = [];
    this.ground = []; // {x1,y1,x2,y2}
    this.gravityScale = 1;
    this.airDrag = 0.999;
    this.onBreak = null; // (constraint) => void
    this.onImpact = null; // (particle, speed) => void
    this.explosions = []; // pending {x, y, radius, power}
    this.time = 0;
  }

  addParticle(p) {
    p.id = this.particles.length;
    this.particles.push(p);
    return p;
  }

  addConstraint(c) {
    this.constraints.push(c);
    return c;
  }

  clear() {
    this.particles.length = 0;
    this.constraints.length = 0;
    this.explosions.length = 0;
    this.time = 0;
  }

  // One fixed step. dt is seconds (use 1/60).
  step(dt) {
    this.time += dt;
    const g = GRAVITY * this.gravityScale;
    for (const p of this.particles) {
      if (p.fixed || p.invMass === 0) { p.ox = p.x; p.oy = p.y; continue; }
      const vx = (p.x - p.ox) * this.airDrag;
      const vy = (p.y - p.oy) * this.airDrag;
      p.ox = p.x; p.oy = p.y;
      p.x += vx + p.ax * dt * dt;
      p.y += vy + (p.ay + g) * dt * dt;
      p.ax = 0; p.ay = 0;
    }
    this.applyExplosions();
    // Relax constraints many times: tall pin-jointed frames shear and
    // snap if the solver stops while joints are still displaced.
    for (let iter = 0; iter < 20; iter++) {
      for (const c of this.constraints) {
        if (c.broken) continue;
        const a = c.a, b = c.b;
        const dx = b.x - a.x, dy = b.y - a.y;
        const dist = Math.hypot(dx, dy) || 0.0001;
        const strain = Math.abs(dist - c.rest) / c.rest;
        if (strain > c.breakStrain) {
          c.broken = true;
          if (this.onBreak) this.onBreak(c);
          continue;
        }
        const diff = (dist - c.rest) / dist;
        const wSum = a.invMass + b.invMass;
        if (wSum === 0) continue;
        const k = c.stiffness * diff;
        const offX = dx * k, offY = dy * k;
        a.x += offX * (a.invMass / wSum);
        a.y += offY * (a.invMass / wSum);
        b.x -= offX * (b.invMass / wSum);
        b.y -= offY * (b.invMass / wSum);
      }
    }
    this.collideGround();
    this.collideParticles();
    this.keepInBounds();
  }

  applyExplosions() {
    while (this.explosions.length > 0) {
      const boom = this.explosions.shift();
      for (const p of this.particles) {
        if (p.invMass === 0) continue;
        const dx = p.x - boom.x, dy = p.y - boom.y;
        const d = Math.hypot(dx, dy);
        if (d < boom.radius && d > 0.01) {
          const force = boom.power * (1 - d / boom.radius);
          // Push the particle away by shifting its previous position.
          p.ox -= (dx / d) * force;
          p.oy -= (dy / d) * force;
        }
      }
      for (const c of this.constraints) {
        if (c.broken) continue;
        const mx = (c.a.x + c.b.x) / 2, my = (c.a.y + c.b.y) / 2;
        if (Math.hypot(mx - boom.x, my - boom.y) < boom.radius * 0.7) {
          c.broken = true;
          if (this.onBreak) this.onBreak(c);
        }
      }
    }
  }

  collideGround() {
    for (const p of this.particles) {
      if (p.invMass === 0) continue;
      for (const s of this.ground) {
        const dx = s.x2 - s.x1, dy = s.y2 - s.y1;
        const len2 = dx * dx + dy * dy || 1;
        let t = ((p.x - s.x1) * dx + (p.y - s.y1) * dy) / len2;
        t = Math.max(0, Math.min(1, t));
        const cx = s.x1 + dx * t, cy = s.y1 + dy * t;
        // The ground is a solid surface: its upper side is the playable
        // side. A particle that tunnelled underneath (its projection still
        // inside the segment) is pushed back up to the surface; a particle
        // merely near an end of the segment is pushed radially away, as
        // before — the perpendicular distance alone must never yank a
        // particle that is far past the segment's end.
        const nLen = Math.hypot(dx, dy) || 1;
        let ux = dy / nLen, uy = -dx / nLen; // upward normal
        if (uy > 0) { ux = -ux; uy = -uy; } // segments may run either way
        const signed = (p.x - cx) * ux + (p.y - cy) * uy;
        const dist = Math.hypot(p.x - cx, p.y - cy);
        let pushX = 0, pushY = 0, hit = false;
        if (signed < 0 && t > 0 && t < 1) {
          const push = p.r - signed;
          pushX = ux * push; pushY = uy * push;
          hit = true;
        } else if (dist < p.r && dist > 0.001) {
          const push = (p.r - dist) / dist;
          pushX = (p.x - cx) * push; pushY = (p.y - cy) * push;
          hit = true;
        }
        if (hit) {
          const impact = Math.hypot(p.x - p.ox, p.y - p.oy);
          p.x += pushX; p.y += pushY;
          // Split the velocity into normal and tangential parts.
          const nx = pushX === 0 && pushY === 0 ? ux : pushX / Math.hypot(pushX, pushY);
          const ny = pushX === 0 && pushY === 0 ? uy : pushY / Math.hypot(pushX, pushY);
          const vx = p.x - p.ox, vy = p.y - p.oy;
          const vn = vx * nx + vy * ny;
          if (vn < 0) {
            if (Math.abs(vn) > 2) {
              // Hard hit: bounce a little and scrub some slide speed.
              p.ox = p.x - (vx - vn * nx * 1.35) * 0.9;
              p.oy = p.y - (vy - vn * ny * 1.35) * 0.9;
            } else {
              // Gentle contact: cancel the inward velocity but keep the
              // roll — a ball must be able to roll across a bridge.
              // A wheel rim grips hard instead: braking the contact point
              // is what turns the motor's spin into forward drive.
              const grip = p.isRim ? 0.5 : p.isBall ? 0.999 : 0.995;
              p.ox = p.x - (vx - vn * nx) * grip;
              p.oy = p.y - (vy - vn * ny) * grip;
            }
          }
          if (impact > 14 && this.onImpact) this.onImpact(p, impact);
        }
      }
    }
  }

  collideParticles() {
    // Particles joined to the same joint (a wheel rim and the axle beam
    // through its hub, say) must not shove each other apart: skip pairs
    // that are directly constrained together or share a constraint
    // neighbour. Everything else collides as a plain circle pair.
    const neighbours = new Map();
    const link = (a, b) => {
      if (!neighbours.has(a.id)) neighbours.set(a.id, new Set());
      if (!neighbours.has(b.id)) neighbours.set(b.id, new Set());
      neighbours.get(a.id).add(b.id);
      neighbours.get(b.id).add(a.id);
    };
    for (const c of this.constraints) {
      if (!c.broken) link(c.a, c.b);
    }
    const sharesNeighbour = (a, b) => {
      const na = neighbours.get(a.id), nb = neighbours.get(b.id);
      if (!na || !nb) return false;
      if (na.has(b.id)) return true;
      for (const id of na) if (nb.has(id)) return true;
      return false;
    };
    const ps = this.particles;
    for (let i = 0; i < ps.length; i++) {
      for (let j = i + 1; j < ps.length; j++) {
        const a = ps[i], b = ps[j];
        if (a.invMass === 0 && b.invMass === 0) continue;
        if (sharesNeighbour(a, b)) continue;
        const dx = b.x - a.x, dy = b.y - a.y;
        const min = a.r + b.r;
        const d2 = dx * dx + dy * dy;
        if (d2 >= min * min || d2 < 0.0001) continue;
        const d = Math.sqrt(d2);
        const push = (min - d) / d;
        const wSum = a.invMass + b.invMass;
        const ax = dx * push * (a.invMass / wSum);
        const ay = dy * push * (a.invMass / wSum);
        a.x -= ax; a.y -= ay;
        b.x += dx * push * (b.invMass / wSum);
        b.y += dy * push * (b.invMass / wSum);
      }
    }
  }

  keepInBounds() {
    for (const p of this.particles) {
      if (p.invMass === 0) continue;
      if (p.x < p.r) p.x = p.r;
      if (p.x > 1280 - p.r) p.x = 1280 - p.r;
      if (p.y > 800 - p.r) {
        p.y = 800 - p.r;
        if (this.onImpact) this.onImpact(p, Math.abs(p.y - p.oy));
      }
    }
  }

  // Instant velocity kick, used by wheel motors and the grab tool.
  kick(p, vx, vy) {
    p.ox = p.x - vx / 60;
    p.oy = p.y - vy / 60;
  }
}
