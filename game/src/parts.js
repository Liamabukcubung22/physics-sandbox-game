// Part blueprints: what the player builds, and how each part becomes
// particles + constraints inside the engine. A blueprint is plain data, so
// reset just rebuilds the world from the same list, and screenshot poses
// can stamp a whole structure down deterministically.

import { makeParticle, makeConstraint } from './physics.js';

let nextPartId = 1;

export const PART_DEFS = {
  wood:  { name: 'Balok Kayu', cost: 1, breakStrain: 0.40, width: 13, color: '#b07a3f' },
  steel: { name: 'Balok Baja', cost: 2, breakStrain: 0.20, width: 9,  color: '#8d9aa8' },
  wheel: { name: 'Roda',       cost: 2, breakStrain: 0.60, width: 0,  color: '#2b2f36' },
  ball:  { name: 'Bola',       cost: 1, breakStrain: 1,    width: 0,  color: '#e4572e' },
  rope:  { name: 'Tali',       cost: 1, breakStrain: 0.45, width: 4,  color: '#8a6b3a' },
  bomb:  { name: 'Bom',        cost: 1, breakStrain: 1,    width: 0,  color: '#22242a' },
};

// A spec is { kind, x1, y1, x2, y2, radius }. For point parts x2/y2 are unused.
export function makeSpec(kind, x1, y1, x2, y2, radius) {
  return { id: nextPartId++, kind, x1, y1, x2: x2 ?? x1, y2: y2 ?? y1, radius: radius ?? 0 };
}

export function specCost(spec) {
  return PART_DEFS[spec.kind].cost;
}

// Build one spec into the engine. Returns the live part record
// { spec, particles, constraints, kind, fuse } used by render and tools.
export function buildPart(engine, spec) {
  const def = PART_DEFS[spec.kind];
  const part = { spec, kind: spec.kind, particles: [], constraints: [], fuse: -1 };
  const addP = (x, y, r, fixed, joint) => {
    // Weld: a new endpoint landing on an existing joint particle joins it,
    // so beams, ropes and wheel hubs connect into one structure instead of
    // merely resting on each other.
    if (joint) {
      for (const q of engine.particles) {
        if (q.joint && Math.hypot(q.x - x, q.y - y) < 12) {
          part.particles.push(q);
          return q;
        }
      }
    }
    const p = engine.addParticle(makeParticle(x, y, r, fixed));
    p.joint = !!joint;
    // A beam joint placed right on the ground anchors there: bridges pin
    // to the cliff edges and towers stand on their base instead of sliding
    // off. (The invisible safety floor at y=800 never anchors anything.)
    if (joint && !fixed) {
      for (const s of engine.ground) {
        if (s.y1 >= 790) continue;
        if (distToSegment(x, y, s.x1, s.y1, s.x2, s.y2) < 12) {
          p.fixed = true;
          p.invMass = 0;
          break;
        }
      }
    }
    part.particles.push(p);
    return p;
  };
  const addC = (a, b, stiff, brk, kind) => {
    const c = engine.addConstraint(makeConstraint(a, b, stiff, brk, kind, spec.id));
    part.constraints.push(c);
    return c;
  };

  if (spec.kind === 'wood' || spec.kind === 'steel') {
    const len = Math.hypot(spec.x2 - spec.x1, spec.y2 - spec.y1);
    const stiff = spec.kind === 'steel' ? 0.95 : 0.9;
    // Subdivide long beams so balls and wheels roll on a real surface
    // instead of falling between the two end particles. Segments stay long
    // enough that a column of them resists buckling under load.
    const n = Math.max(1, Math.ceil(len / 36));
    const pts = [];
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const joint = i === 0 || i === n;
      pts.push(addP(spec.x1 + (spec.x2 - spec.x1) * t, spec.y1 + (spec.y2 - spec.y1) * t, def.width / 2, false, joint));
    }
    for (let i = 0; i < n; i++) addC(pts[i], pts[i + 1], stiff, def.breakStrain, spec.kind);
    // Skip-one links keep the beam from folding at a single joint.
    for (let i = 0; i + 2 <= n; i++) addC(pts[i], pts[i + 2], stiff, def.breakStrain, spec.kind);
    // Chord link, end to end: a plank holds its shape instead of sagging
    // into a rope, so a bridge stays a bridge and a tower stays a tower.
    // It snaps under the same strain as the rest of the beam.
    part.chord = addC(pts[0], pts[n], stiff, def.breakStrain, spec.kind);
    part.segmentConstraints = part.constraints.slice(0, n);
  } else if (spec.kind === 'wheel') {
    const R = spec.radius || 26;
    const centre = addP(spec.x1, spec.y1, 8, false, true);
    centre.isWheelCentre = true;
    const rim = [];
    for (let i = 0; i < 6; i++) {
      const ang = (i / 6) * Math.PI * 2;
      const p = addP(spec.x1 + Math.cos(ang) * R, spec.y1 + Math.sin(ang) * R, 7, false, false);
      p.isRim = true; // a rim particle grips the ground: spin becomes drive
      rim.push(p);
      addC(centre, p, 0.85, def.breakStrain, 'spoke');
    }
    for (let i = 0; i < 6; i++) {
      addC(rim[i], rim[(i + 1) % 6], 0.9, def.breakStrain, 'rim');
    }
    part.radius = R;
    part.centre = centre;
    part.rim = rim;
  } else if (spec.kind === 'ball') {
    const p = addP(spec.x1, spec.y1, spec.radius || 18, false);
    p.heavy = true;
    p.isBall = true; // balls roll almost freely; beams and rims do not
    p.invMass = 1.0; // a test ball carries real weight, but must not snap every bridge
    part.radius = spec.radius || 18;
  } else if (spec.kind === 'rope') {
    const segs = Math.max(3, Math.round(Math.hypot(spec.x2 - spec.x1, spec.y2 - spec.y1) / 26));
    let prev = addP(spec.x1, spec.y1, 3, true, true); // anchored end
    for (let i = 1; i <= segs; i++) {
      const t = i / segs;
      const p = addP(spec.x1 + (spec.x2 - spec.x1) * t, spec.y1 + (spec.y2 - spec.y1) * t, 3, false, i === segs);
      addC(prev, p, 1.0, def.breakStrain, 'rope');
      prev = p;
    }
    part.end = prev;
  } else if (spec.kind === 'bomb') {
    const p = addP(spec.x1, spec.y1, 14, false);
    part.radius = 14;
    part.fuse = 1.6; // seconds of running time before it blows
    part.exploded = false;
  }
  return part;
}

// Rebuild a whole blueprint list into a fresh engine.
export function buildWorld(engine, specs) {
  engine.clear();
  const parts = [];
  for (const spec of specs) parts.push(buildPart(engine, spec));
  return parts;
}

// The live part that owns a particle (for the eraser and the grab tool).
export function partAtPoint(parts, x, y, maxDist) {
  let best = null, bestD = maxDist;
  for (const part of parts) {
    for (const p of part.particles) {
      const d = Math.hypot(p.x - x, p.y - y) - p.r;
      if (d < bestD) { bestD = d; best = part; }
    }
    // Beams are lines: also test distance to the segment itself.
    if ((part.kind === 'wood' || part.kind === 'steel') && part.particles.length >= 2) {
      const a = part.particles[0], b = part.particles[part.particles.length - 1];
      const d = distToSegment(x, y, a.x, a.y, b.x, b.y);
      if (d < bestD) { bestD = d; best = part; }
    }
  }
  return best;
}

export function distToSegment(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1, dy = y2 - y1;
  const len2 = dx * dx + dy * dy || 1;
  let t = ((px - x1) * dx + (py - y1) * dy) / len2;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (x1 + dx * t), py - (y1 + dy * t));
}
