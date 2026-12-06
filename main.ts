// Rubik's Cube solver for make.fun competition rubiks-cube-solver-01-run-20261206.
//
// A from-scratch implementation of Herbert Kociemba's two-phase algorithm,
// written for this entry. The cube model (the 54-letter facelet layout and
// the six face turns) follows the competition's published subject spec;
// every coordinate table, pruning table and the search below are built here
// at run time from those definitions — no lookup data is shipped, no
// network, no clock. All budgets are node counts, so two runs of the
// program on the same set write byte-identical answers.
//
// Usage (as the grader runs it): node main.ts
//   reads  /input/<id>/cube.txt   (or $MAKEFUN_INPUT_DIR/<id>/cube.txt)
//   writes /output/<id>/solution.txt (or $MAKEFUN_OUTPUT_DIR/<id>/solution.txt)
//
// Scoring reminder: a solution of `moves` moves on a cube whose scramble
// was L long (par = L - 2) earns 200 + 800 * min(1, par/moves)^2 points,
// so shorter is better and anything at or under par earns the full 1,000.

import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

// ---------------------------------------------------------------------------
// The cube: cubie model. cp[i] is the corner cubie at position i,
// co[i] its twist (0..2); ep[i] the edge cubie at position i, eo[i] its
// flip (0..1). Positions: corners URF UFL ULB UBR DFR DLF DBL DRB (0..7),
// edges UR UF UL UB DR DF DL DB FR FL BL BR (0..11).
// ---------------------------------------------------------------------------

export const FACES = 'URFDLB';

// The six face turns, as cubie permutations and orientation deltas. This is
// the competition subject's definition of the 18 moves (a quarter turn of a
// face, clockwise seen from outside it): applying turn m means applying
// BASIC[face] (power + 1) times, where m = face * 3 + power.
const BASIC = [
  { cp: [3, 0, 1, 2, 4, 5, 6, 7], co: [0, 0, 0, 0, 0, 0, 0, 0], ep: [3, 0, 1, 2, 4, 5, 6, 7, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }, // U
  { cp: [4, 1, 2, 0, 7, 5, 6, 3], co: [2, 0, 0, 1, 1, 0, 0, 2], ep: [8, 1, 2, 3, 11, 5, 6, 7, 4, 9, 10, 0], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }, // R
  { cp: [1, 5, 2, 3, 0, 4, 6, 7], co: [1, 2, 0, 0, 2, 1, 0, 0], ep: [0, 9, 2, 3, 4, 8, 6, 7, 1, 5, 10, 11], eo: [0, 1, 0, 0, 0, 1, 0, 0, 1, 1, 0, 0] }, // F
  { cp: [0, 1, 2, 3, 5, 6, 7, 4], co: [0, 0, 0, 0, 0, 0, 0, 0], ep: [0, 1, 2, 3, 5, 6, 7, 4, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }, // D
  { cp: [0, 2, 6, 3, 4, 1, 5, 7], co: [0, 1, 2, 0, 0, 2, 1, 0], ep: [0, 1, 10, 3, 4, 5, 9, 7, 8, 2, 6, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }, // L
  { cp: [0, 1, 3, 7, 4, 5, 2, 6], co: [0, 0, 1, 2, 0, 0, 2, 1], ep: [0, 1, 2, 11, 4, 5, 6, 10, 8, 9, 3, 7], eo: [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 1] }, // B
];

// Facelet positions of each corner / edge (Kociemba facelet order U,R,F,D,L,B,
// nine facelets a face, read row by row). f(face, n) is facelet 9*face + n - 1.
const f = (face, n) => 9 * FACES.indexOf(face) + n - 1;
const CORNER_FACELET = [
  [f('U', 9), f('R', 1), f('F', 3)], [f('U', 7), f('F', 1), f('L', 3)],
  [f('U', 1), f('L', 1), f('B', 3)], [f('U', 3), f('B', 1), f('R', 3)],
  [f('D', 3), f('F', 9), f('R', 7)], [f('D', 1), f('L', 9), f('F', 7)],
  [f('D', 7), f('B', 9), f('L', 7)], [f('D', 9), f('R', 9), f('B', 7)],
];
const EDGE_FACELET = [
  [f('U', 6), f('R', 2)], [f('U', 8), f('F', 2)], [f('U', 4), f('L', 2)], [f('U', 2), f('B', 2)],
  [f('D', 6), f('R', 8)], [f('D', 2), f('F', 8)], [f('D', 4), f('L', 8)], [f('D', 8), f('B', 8)],
  [f('F', 6), f('R', 4)], [f('F', 4), f('L', 6)], [f('B', 6), f('L', 4)], [f('B', 4), f('R', 6)],
];
const CORNER_COLOR = ['URF', 'UFL', 'ULB', 'UBR', 'DFR', 'DLF', 'DBL', 'DRB'];
const EDGE_COLOR = ['UR', 'UF', 'UL', 'UB', 'DR', 'DF', 'DL', 'DB', 'FR', 'FL', 'BL', 'BR'];

const SOLVED_CP = [0, 1, 2, 3, 4, 5, 6, 7];
const SOLVED_EP = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
const ZERO_CO = [0, 0, 0, 0, 0, 0, 0, 0];
const ZERO_EO = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];

/** A cube state as four plain arrays. */
function makeCube(cp, co, ep, eo) {
  return {
    cp: cp ? cp.slice() : SOLVED_CP.slice(),
    co: co ? co.slice() : ZERO_CO.slice(),
    ep: ep ? ep.slice() : SOLVED_EP.slice(),
    eo: eo ? eo.slice() : ZERO_EO.slice(),
  };
}

/** Applies one face turn (face 0..5) to the state, in place. */
function applyFace(s, face) {
  const b = BASIC[face];
  const cp = new Array(8), co = new Array(8), ep = new Array(12), eo = new Array(12);
  for (let to = 0; to < 8; to++) {
    const from = b.cp[to];
    cp[to] = s.cp[from];
    co[to] = (s.co[from] + b.co[to]) % 3;
  }
  for (let to = 0; to < 12; to++) {
    const from = b.ep[to];
    ep[to] = s.ep[from];
    eo[to] = (s.eo[from] + b.eo[to]) % 2;
  }
  s.cp = cp; s.co = co; s.ep = ep; s.eo = eo;
  return s;
}

/** Applies move m (0..17, face * 3 + power) to the state, in place. */
function applyMove(s, m) {
  const face = (m / 3) | 0;
  const times = (m % 3) + 1;
  for (let k = 0; k < times; k++) applyFace(s, face);
  return s;
}

function applyMoves(s, moves) {
  for (const m of moves) applyMove(s, m);
  return s;
}

function isSolved(s) {
  for (let i = 0; i < 8; i++) if (s.cp[i] !== i || s.co[i] !== 0) return false;
  for (let i = 0; i < 12; i++) if (s.ep[i] !== i || s.eo[i] !== 0) return false;
  return true;
}

/** The cube a 54-letter facelet string names, or null when it names none. */
function fromFacelets(str) {
  if (typeof str !== 'string' || !/^[URFDLB]{54}$/.test(str)) return null;
  for (let i = 0; i < 6; i++) if (str[9 * i + 4] !== FACES[i]) return null;
  const s = makeCube();
  const seenC = new Set();
  for (let i = 0; i < 8; i++) {
    let ori = 0;
    while (ori < 3 && str[CORNER_FACELET[i][ori]] !== 'U' && str[CORNER_FACELET[i][ori]] !== 'D') ori++;
    if (ori === 3) return null;
    const col1 = str[CORNER_FACELET[i][(ori + 1) % 3]];
    const col2 = str[CORNER_FACELET[i][(ori + 2) % 3]];
    const j = CORNER_COLOR.findIndex((cc) => cc[0] === str[CORNER_FACELET[i][ori]] && cc[1] === col1 && cc[2] === col2);
    if (j < 0 || seenC.has(j)) return null;
    seenC.add(j);
    s.cp[i] = j;
    s.co[i] = ori;
  }
  const seenE = new Set();
  for (let i = 0; i < 12; i++) {
    const a = str[EDGE_FACELET[i][0]];
    const b = str[EDGE_FACELET[i][1]];
    let j = EDGE_COLOR.findIndex((ec) => ec[0] === a && ec[1] === b);
    let o = 0;
    if (j < 0) {
      j = EDGE_COLOR.findIndex((ec) => ec[0] === b && ec[1] === a);
      o = 1;
    }
    if (j < 0 || seenE.has(j)) return null;
    seenE.add(j);
    s.ep[i] = j;
    s.eo[i] = o;
  }
  return s;
}

const moveName = (m) => FACES[(m / 3) | 0] + ['', '2', "'"][m % 3];

// ---------------------------------------------------------------------------
// Kociemba coordinates.
//   twist  corner orientation, 3^7 = 2187
//   flip   edge orientation,   2^11 = 2048
//   slice  which 4 of the 12 edge slots hold the E-slice edges, C(12,4) = 495
//   cp     corner permutation, 8! = 40320
//   ep     permutation of the 8 U/D edges, 8! = 40320
//   sliceP permutation of the 4 E-slice edges, 4! = 24
// Phase 1 drives twist, flip and slice to 0 (the subgroup G1: every edge
// and corner oriented, E-slice edges in the slice). Phase 2, using only
// U, D, R2, L2, F2, B2, drives cp, ep and sliceP to 0.
// ---------------------------------------------------------------------------

const FACT = [1, 1, 2, 6, 24, 120, 720, 5040, 40320];
const POW3 = [1, 3, 9, 27, 81, 243, 729];

function Cnk(n, k) {
  if (n < k || k < 0) return 0;
  let r = 1;
  for (let i = 0; i < k; i++) r = (r * (n - i)) / (i + 1);
  return r;
}

const twistOf = (s) => {
  let t = 0;
  for (let i = 0; i < 7; i++) t += s.co[i] * POW3[i];
  return t;
};

const flipOf = (s) => {
  let t = 0;
  for (let i = 0; i < 11; i++) t += s.eo[i] * (1 << i);
  return t;
};

// Positions of the four E-slice edge cubies (8..11), as a combination index.
// The solved cube has them in slots 8, 9, 10, 11, so the index is the
// complement of the colexicographic rank: solved is 0, as every other
// coordinate's solved value is.
const sliceOf = (s) => {
  const pos = [];
  for (let i = 0; i < 12; i++) if (s.ep[i] >= 8) pos.push(i);
  return 494 - (Cnk(pos[0], 1) + Cnk(pos[1], 2) + Cnk(pos[2], 3) + Cnk(pos[3], 4));
};

// Factorial-number-system index of a permutation of 0..n-1.
function permIndex(p) {
  const n = p.length;
  let idx = 0;
  for (let i = 0; i < n; i++) {
    let smaller = 0;
    for (let j = i + 1; j < n; j++) if (p[j] < p[i]) smaller++;
    idx += smaller * FACT[n - 1 - i];
  }
  return idx;
}

const cpOf = (s) => permIndex(s.cp);
const epOf = (s) => permIndex(s.ep.slice(0, 8));
const slicePOf = (s) => permIndex(s.ep.slice(8, 12).map((v) => v - 8));

// Inverse of permIndex: the permutation with factorial index `idx`.
function permFromIndex(idx, n) {
  const avail = [];
  for (let i = 0; i < n; i++) avail.push(i);
  const p = new Array(n);
  for (let i = 0; i < n; i++) {
    const f = FACT[n - 1 - i];
    const q = (idx / f) | 0;
    idx -= q * f;
    p[i] = avail.splice(q, 1)[0];
  }
  return p;
}

// Inverse of sliceOf: the four slot positions for combination index `idx`
// (the complement of the colexicographic rank, so 0 is the solved set).
function slicePositions(idx) {
  idx = 494 - idx;
  const pos = new Array(4);
  for (let k = 4; k >= 1; k--) {
    let n = k - 1;
    while (Cnk(n + 1, k) <= idx) n++;
    idx -= Cnk(n, k);
    pos[k - 1] = n;
  }
  return pos;
}

// ---------------------------------------------------------------------------
// Move tables: moveTable[coord * stride + move] = coord after the move.
// Built at run time from the cubie moves above, one representative cube per
// coordinate value. Phase 1 uses all 18 moves; phase 2 uses only the 10
// moves of G1: U U2 U' D D2 D' R2 L2 F2 B2.
// ---------------------------------------------------------------------------

const MOVES18 = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17];
const MOVES10 = [0, 1, 2, 9, 10, 11, 4, 13, 7, 16]; // U U2 U' D D2 D' R2 L2 F2 B2
const FACE_OF = (m) => (m / 3) | 0;

// A move is skipped after a move on the same face, or after a move on the
// opposite face when the order would repeat a commuting pair (only U then D,
// R then L, F then B are kept; the reverse order is the same sequence up to
// commutation, so dropping it loses nothing).
function moveBlocked(prev, m) {
  if (prev < 0) return false;
  const pf = FACE_OF(prev), mf = FACE_OF(m);
  if (mf === pf) return true;
  if (mf === (pf + 3) % 6 && pf > mf) return true; // D after U is kept, U after D is not, etc.
  return false;
}

function buildMoveTables() {
  // twist: representative cube with corner orientation = decode(t).
  const twistMove = new Uint16Array(2187 * 18);
  for (let t = 0; t < 2187; t++) {
    const co = new Array(8).fill(0);
    let sum = 0;
    for (let i = 0; i < 7; i++) { co[i] = ((t / POW3[i]) | 0) % 3; sum += co[i]; }
    co[7] = (3 - (sum % 3)) % 3;
    for (let mi = 0; mi < 18; mi++) {
      const s = makeCube(undefined, co);
      applyMove(s, MOVES18[mi]);
      twistMove[t * 18 + mi] = twistOf(s);
    }
  }
  // flip: representative cube with edge orientation = decode(t).
  const flipMove = new Uint16Array(2048 * 18);
  for (let t = 0; t < 2048; t++) {
    const eo = new Array(12).fill(0);
    let sum = 0;
    for (let i = 0; i < 11; i++) { eo[i] = (t >> i) & 1; sum += eo[i]; }
    eo[11] = sum % 2;
    for (let mi = 0; mi < 18; mi++) {
      const s = makeCube(undefined, undefined, undefined, eo);
      applyMove(s, MOVES18[mi]);
      flipMove[t * 18 + mi] = flipOf(s);
    }
  }
  // slice: representative cube with the E-slice edges at decode(t).
  const sliceMove = new Uint16Array(495 * 18);
  for (let t = 0; t < 495; t++) {
    const pos = slicePositions(t);
    const ep = new Array(12);
    let sliceEdge = 8, plain = 0;
    for (let i = 0; i < 12; i++) ep[i] = pos.includes(i) ? sliceEdge++ : plain++;
    for (let mi = 0; mi < 18; mi++) {
      const s = makeCube(undefined, undefined, ep);
      applyMove(s, MOVES18[mi]);
      sliceMove[t * 18 + mi] = sliceOf(s);
    }
  }
  // cp: representative cube with corner permutation = decode(t).
  const cpMove = new Uint16Array(40320 * 10);
  for (let t = 0; t < 40320; t++) {
    const cp = permFromIndex(t, 8);
    for (let mi = 0; mi < 10; mi++) {
      const s = makeCube(cp);
      applyMove(s, MOVES10[mi]);
      cpMove[t * 10 + mi] = cpOf(s);
    }
  }
  // ep: representative G1 cube with U/D-edge permutation = decode(t).
  const epMove = new Uint16Array(40320 * 10);
  for (let t = 0; t < 40320; t++) {
    const ep = permFromIndex(t, 8).concat([8, 9, 10, 11]);
    for (let mi = 0; mi < 10; mi++) {
      const s = makeCube(undefined, undefined, ep);
      applyMove(s, MOVES10[mi]);
      epMove[t * 10 + mi] = epOf(s);
    }
  }
  // sliceP: representative G1 cube with E-slice permutation = decode(t).
  const slicePMove = new Uint16Array(24 * 10);
  for (let t = 0; t < 24; t++) {
    const ep = [0, 1, 2, 3, 4, 5, 6, 7].concat(permFromIndex(t, 4).map((v) => v + 8));
    for (let mi = 0; mi < 10; mi++) {
      const s = makeCube(undefined, undefined, ep);
      applyMove(s, MOVES10[mi]);
      slicePMove[t * 10 + mi] = slicePOf(s);
    }
  }
  return { twistMove, flipMove, sliceMove, cpMove, epMove, slicePMove };
}

// ---------------------------------------------------------------------------
// Pruning tables: exact distances of coordinate pairs from solved, by
// breadth-first search over the move set. A pair's distance lower-bounds
// the moves still needed, which is what makes the IDA* search fast.
//   p1FlipSlice  flip x slice, 2048 x 495, 18 moves
//   p1TwistSlice twist x slice, 2187 x 495, 18 moves
//   p2CornerSlice cp x sliceP, 40320 x 24, 10 moves
//   p2EdgeSlice  ep x sliceP, 40320 x 24, 10 moves
// ---------------------------------------------------------------------------

function buildPrune(moveA, sizeA, moveB, sizeB, stride) {
  const total = sizeA * sizeB;
  const dist = new Uint8Array(total).fill(255);
  const queue = new Int32Array(total);
  let head = 0, tail = 0;
  dist[0] = 0;
  queue[tail++] = 0;
  while (head < tail) {
    const cur = queue[head++];
    const d = dist[cur];
    const a = (cur / sizeB) | 0;
    const b = cur % sizeB;
    const baseA = a * stride, baseB = b * stride;
    for (let m = 0; m < stride; m++) {
      const nxt = moveA[baseA + m] * sizeB + moveB[baseB + m];
      if (dist[nxt] === 255) {
        dist[nxt] = d + 1;
        queue[tail++] = nxt;
      }
    }
  }
  return dist;
}

// ---------------------------------------------------------------------------
// Search. IDA* over coordinates, with node-count budgets (never the clock),
// so the program is deterministic: the same input always yields the same
// output bytes.
//
// Phase 1 collects up to MAX_P1 distinct ways into G1, shortest first.
// Phase 2 is run on each in turn, looking only for a total shorter than the
// best found so far. The search stops early once the total can no longer be
// beaten or the per-cube node budget is spent; a solved cube is always
// returned because phase 2 to depth 18 is complete (every G1 cube solves
// within 18 phase-2 moves).
// ---------------------------------------------------------------------------

// Tunable budgets, in search nodes. Kept fixed so runs are reproducible.
// The wall is 60 s for 10 cubes; these budgets are sized (measured on this
// machine) so a set takes roughly half of that, with margin.
const P1_MAX_DEPTH = 12;      // phase 1 never needs more than 12 moves
const P2_MAX_DEPTH = 18;      // phase 2 never needs more than 18 moves
const MAX_P1_SOLUTIONS = 20000; // phase-1 ways collected, shortest first
const P1_NODE_BUDGET = 30000000;
const P2_NODE_BUDGET = 400000; // per phase-1 way
const CUBE_NODE_BUDGET = 40000000;

let TABLES = null;

class BudgetOut extends Error {}

// Phase 1: depth-first search collecting solutions into G1.
function searchP1(flip, twist, slice, maxDepth, collect, state) {
  const { flipMove, twistMove, sliceMove, p1FlipSlice, p1TwistSlice } = TABLES;
  const path = state.path;
  function dfs(depth, prev, f, t, s) {
    if (state.nodes >= state.budget) throw new BudgetOut();
    state.nodes++;
    const h = Math.max(p1FlipSlice[f * 495 + s], p1TwistSlice[t * 495 + s]);
    if (depth + h > maxDepth) return;
    if (depth === maxDepth) {
      if (f === 0 && t === 0 && s === 0) collect.push(path.slice());
      return;
    }
    for (let mi = 0; mi < 18; mi++) {
      const m = MOVES18[mi];
      if (moveBlocked(prev, m)) continue;
      path.push(m);
      dfs(depth + 1, m, flipMove[f * 18 + mi], twistMove[t * 18 + mi], sliceMove[s * 18 + mi]);
      path.pop();
      if (collect.length >= MAX_P1_SOLUTIONS) return;
    }
  }
  dfs(0, -1, flip, twist, slice);
}

// Phase 2: IDA* for the shortest G1 solution up to maxDepth; null if none.
function searchP2(cp, ep, sp, maxDepth, state) {
  const { cpMove, epMove, slicePMove, p2CornerSlice, p2EdgeSlice } = TABLES;
  const path = state.path;
  let limit = 0; // the IDA* depth of the current pass
  function dfs(depth, prev, c, e, p) {
    if (state.nodes >= state.budget) throw new BudgetOut();
    state.nodes++;
    const h = Math.max(p2CornerSlice[c * 24 + p], p2EdgeSlice[e * 24 + p]);
    if (depth + h > limit) return false;
    if (depth === limit) return c === 0 && e === 0 && p === 0;
    for (let mi = 0; mi < 10; mi++) {
      const m = MOVES10[mi];
      if (moveBlocked(prev, m)) continue;
      path.push(m);
      if (dfs(depth + 1, m, cpMove[c * 10 + mi], epMove[e * 10 + mi], slicePMove[p * 10 + mi])) return true;
      path.pop();
    }
    return false;
  }
  const lb = Math.max(p2CornerSlice[cp * 24 + sp], p2EdgeSlice[ep * 24 + sp]);
  for (let d = lb; d <= maxDepth; d++) {
    path.length = 0;
    limit = d;
    if (dfs(0, -1, cp, ep, sp)) return path.slice();
  }
  return null;
}

// Merge adjacent moves on one face (U U -> U2, U U' -> cancel, ...).
// Applied repeatedly: a merge can create a new adjacency.
function simplify(moves) {
  let out = moves.slice();
  let changed = true;
  while (changed) {
    changed = false;
    const next = [];
    for (let i = 0; i < out.length; i++) {
      const m = out[i];
      if (next.length > 0 && FACE_OF(next[next.length - 1]) === FACE_OF(m)) {
        const a = next.pop();
        const pa = a % 3, pb = m % 3; // 0 quarter, 1 half, 2 counter-quarter
        const qa = pa === 2 ? 3 : pa + 1; // quarter turns clockwise
        const qb = pb === 2 ? 3 : pb + 1;
        const total = (qa + qb) % 4;
        if (total !== 0) {
          const face = FACE_OF(a);
          next.push(face * 3 + (total === 1 ? 0 : total === 2 ? 1 : 2));
        }
        changed = true;
      } else {
        next.push(m);
      }
    }
    out = next;
  }
  return out;
}

function solveCube(start) {
  if (isSolved(start)) return [];
  const flip = flipOf(start), twist = twistOf(start), slice = sliceOf(start);
  const lb1 = Math.max(TABLES.p1FlipSlice[flip * 495 + slice], TABLES.p1TwistSlice[twist * 495 + slice]);

  // Phase 1: collect ways into G1, shortest first.
  const p1Solutions = [];
  const p1State = { nodes: 0, budget: P1_NODE_BUDGET, path: [] };
  try {
    for (let d = lb1; d <= P1_MAX_DEPTH && p1Solutions.length < MAX_P1_SOLUTIONS; d++) {
      p1State.path.length = 0;
      searchP1(flip, twist, slice, d, p1Solutions, p1State);
    }
  } catch (e) {
    if (!(e instanceof BudgetOut)) throw e;
  }
  if (p1Solutions.length === 0) throw new Error('phase 1 found no way into G1');

  // Phase 2: try each way, most promising first (shortest phase 1 plus the
  // phase-2 lower bound), keep the shortest total.
  let best = null;
  let bestLen = Infinity;
  const cubeNodes = { nodes: p1State.nodes };
  const ways = p1Solutions.map((p1) => {
    const g1 = makeCube(start.cp, start.co, start.ep, start.eo);
    applyMoves(g1, p1);
    const cp = cpOf(g1), ep = epOf(g1), sp = slicePOf(g1);
    const lb2 = Math.max(TABLES.p2CornerSlice[cp * 24 + sp], TABLES.p2EdgeSlice[ep * 24 + sp]);
    return { p1, cp, ep, sp, lb2, bound: p1.length + lb2 };
  }).sort((a, b) => (a.bound - b.bound) || (a.p1.length - b.p1.length));
  for (const way of ways) {
    const { p1, cp, ep, sp, lb2 } = way;
    if (p1.length + lb2 >= bestLen) continue;
    const maxP2 = Math.min(P2_MAX_DEPTH, bestLen - p1.length - 1);
    if (maxP2 < lb2) continue;
    const p2State = { nodes: 0, budget: Math.min(P2_NODE_BUDGET, CUBE_NODE_BUDGET - cubeNodes.nodes), path: [] };
    let p2 = null;
    try {
      p2 = searchP2(cp, ep, sp, maxP2, p2State);
    } catch (e) {
      if (!(e instanceof BudgetOut)) throw e;
    }
    cubeNodes.nodes += p2State.nodes;
    if (p2 !== null) {
      const total = simplify(p1.concat(p2));
      if (total.length < bestLen) {
        best = total;
        bestLen = total.length;
        if (bestLen <= 16) break; // at the practical floor for these cubes
      }
    }
    if (cubeNodes.nodes >= CUBE_NODE_BUDGET) break;
  }
  if (best === null) {
    // No improving phase 2 within budget: solve the first way fully.
    const p1 = p1Solutions[0];
    const g1 = makeCube(start.cp, start.co, start.ep, start.eo);
    applyMoves(g1, p1);
    const p2State = { nodes: 0, budget: 2000000, path: [] };
    const p2 = searchP2(cpOf(g1), epOf(g1), slicePOf(g1), P2_MAX_DEPTH, p2State);
    if (p2 === null) throw new Error('phase 2 failed to solve a G1 cube');
    best = simplify(p1.concat(p2));
  }
  // Safety net: the answer must solve the cube.
  const check = makeCube(start.cp, start.co, start.ep, start.eo);
  applyMoves(check, best);
  if (!isSolved(check)) throw new Error('internal error: solution does not solve the cube');
  return best;
}

// ---------------------------------------------------------------------------
// Driver: one run over the whole set.
// ---------------------------------------------------------------------------

function main() {
  TABLES = buildMoveTables();
  TABLES.p1FlipSlice = buildPrune(TABLES.flipMove, 2048, TABLES.sliceMove, 495, 18);
  TABLES.p1TwistSlice = buildPrune(TABLES.twistMove, 2187, TABLES.sliceMove, 495, 18);
  TABLES.p2CornerSlice = buildPrune(TABLES.cpMove, 40320, TABLES.slicePMove, 24, 10);
  TABLES.p2EdgeSlice = buildPrune(TABLES.epMove, 40320, TABLES.slicePMove, 24, 10);

  const I = process.env.MAKEFUN_INPUT_DIR ?? '/input';
  const O = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
  for (const id of readdirSync(I).sort()) {
    const cube = fromFacelets(readFileSync(join(I, id, 'cube.txt'), 'utf8').trim());
    if (cube === null) throw new Error(`${id}/cube.txt names no cube`);
    const moves = solveCube(cube);
    mkdirSync(join(O, id), { recursive: true });
    writeFileSync(join(O, id, 'solution.txt'), moves.map(moveName).join(' ') + '\n');
  }
}

main();
