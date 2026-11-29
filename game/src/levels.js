// Levels: ground, goal, budget and the win test for each mission.
// Coordinates are canvas pixels (1280 x 800). Ground is a list of segments
// the engine collides with; the goal is checked every frame while running.

export const LEVELS = [
  {
    name: 'Jembatan Retak',
    goal: 'Bangun jembatan kayu/baja menyeberangi jurang, lalu tekan Jalankan: bola uji menggelinding dari lereng dan harus sampai ke bendera di kanan.',
    budget: 12,
    ground: [
      { x1: 0, y1: 480, x2: 430, y2: 640 },
      { x1: 850, y1: 640, x2: 1280, y2: 640 },
      { x1: 0, y1: 800, x2: 1280, y2: 800 },
    ],
    flag: { x: 1180, y: 640 },
    testBall: { x: 90, y: 400, r: 18 },
    starter: [
      { kind: 'wood', x1: 430, y1: 640, x2: 520, y2: 640 },
    ],
    // Win: the test ball rests on the right bank.
    checkWin(state) {
      const b = state.testBallParticle;
      return b && b.x > 880 && b.y > 560 && Math.abs(b.x - b.ox) < 0.6 && Math.abs(b.y - b.oy) < 0.6;
    },
  },
  {
    name: 'Menara Langit',
    goal: 'Bangun menara setinggi mungkin sampai menyentuh pita bendera di ketinggian 440px, dan tahan 3 detik tanpa runtuh.',
    budget: 16,
    ground: [
      { x1: 0, y1: 700, x2: 1280, y2: 700 },
      { x1: 0, y1: 800, x2: 1280, y2: 800 },
    ],
    flag: { x: 640, y: 440 },
    flagLine: { x1: 560, y1: 440, x2: 720, y2: 440 },
    testBall: null,
    starter: [
      { kind: 'wood', x1: 560, y1: 700, x2: 720, y2: 700 },
    ],
    checkWin(state) {
      if (!state.aboveLineSince) return false;
      return state.time - state.aboveLineSince > 3;
    },
  },
  {
    name: 'Kereta Angin',
    goal: 'Rakit kendaraan dari balok + minimal 1 roda, lalu kendarai dengan tombol A / D sampai melewati bendera finish di kanan.',
    budget: 14,
    ground: [
      { x1: 0, y1: 700, x2: 700, y2: 700 },
      { x1: 700, y1: 700, x2: 900, y2: 620 },
      { x1: 900, y1: 620, x2: 1280, y2: 620 },
      { x1: 0, y1: 800, x2: 1280, y2: 800 },
    ],
    flag: { x: 1150, y: 620 },
    testBall: null,
    starter: [
      { kind: 'wheel', x1: 220, y1: 660, x2: 220, y2: 660, radius: 26 },
      { kind: 'wheel', x1: 330, y1: 660, x2: 330, y2: 660, radius: 26 },
    ],
    checkWin(state) {
      for (const part of state.parts) {
        for (const p of part.particles) {
          if (p.x > 1120 && p.y < 640) return true;
        }
      }
      return false;
    },
  },
  {
    name: 'Bebas — Taman Runtuh',
    goal: 'Mode bebas: tidak ada misi. Bangun apa saja, ledakkan, dan lihat seberapa jauh ia terbang. Skor dihitung dari kehancuran!',
    budget: 30,
    ground: [
      { x1: 0, y1: 700, x2: 480, y2: 700 },
      { x1: 480, y1: 700, x2: 640, y2: 760 },
      { x1: 640, y1: 760, x2: 1280, y2: 700 },
      { x1: 0, y1: 800, x2: 1280, y2: 800 },
    ],
    flag: null,
    testBall: null,
    starter: [],
    checkWin() { return false; },
  },
];

export function levelByIndex(i) {
  return LEVELS[Math.max(0, Math.min(LEVELS.length - 1, i))];
}

// Score for a win: base minus parts used, minus seconds spent running.
export function scoreForWin(levelIndex, partsUsed, runSeconds, breaks) {
  const base = 1000;
  const partPenalty = partsUsed * 40;
  const timePenalty = Math.round(runSeconds) * 5;
  const chaosBonus = Math.min(150, breaks * 5);
  return Math.max(100, base - partPenalty - timePenalty + chaosBonus);
}

export function starsForScore(score) {
  if (score >= 850) return 3;
  if (score >= 650) return 2;
  return 1;
}
