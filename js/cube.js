/** Rubik's cube model. Face turns are clockwise when looking at that face. */

export const FACES = ["U", "D", "F", "B", "R", "L"];

const DIRS = {
  U: [0, 1, 0],
  D: [0, -1, 0],
  F: [0, 0, 1],
  B: [0, 0, -1],
  R: [1, 0, 0],
  L: [-1, 0, 0],
};

const VEC_TO_DIR = {};
for (const [name, vec] of Object.entries(DIRS)) {
  VEC_TO_DIR[vec.join(",")] = name;
}

/** Clockwise 90° when looking at the face. */
const ROT = {
  U: ([x, y, z]) => [-z, y, x],
  D: ([x, y, z]) => [z, y, -x],
  F: ([x, y, z]) => [y, -x, z],
  B: ([x, y, z]) => [-y, x, z],
  R: ([x, y, z]) => [x, z, -y],
  L: ([x, y, z]) => [x, -z, y],
};

const LAYER = {
  U: (c) => c.y === 1,
  D: (c) => c.y === -1,
  F: (c) => c.z === 1,
  B: (c) => c.z === -1,
  R: (c) => c.x === 1,
  L: (c) => c.x === -1,
};

export function parseMoves(seq) {
  if (Array.isArray(seq)) return seq.filter(Boolean);
  if (!seq || !String(seq).trim()) return [];
  return String(seq).trim().split(/\s+/);
}

export function inverseMove(move) {
  if (move.endsWith("2")) return move;
  if (move.endsWith("'")) return move[0];
  return `${move[0]}'`;
}

export function inverseAlg(seq) {
  return parseMoves(seq).reverse().map(inverseMove);
}

function faceletIndex(face, x, y, z) {
  let row;
  let col;
  if (face === "U") {
    row = z + 1;
    col = x + 1;
  } else if (face === "D") {
    row = 1 - z;
    col = x + 1;
  } else if (face === "F") {
    row = 1 - y;
    col = x + 1;
  } else if (face === "B") {
    row = 1 - y;
    col = 1 - x;
  } else if (face === "R") {
    row = 1 - y;
    col = 1 - z;
  } else if (face === "L") {
    row = 1 - y;
    col = z + 1;
  }
  return row * 3 + col;
}

export function stickerPosition(face, index) {
  const row = Math.floor(index / 3);
  const col = index % 3;
  if (face === "U") return [col - 1, 1, row - 1];
  if (face === "D") return [col - 1, -1, 1 - row];
  if (face === "F") return [col - 1, 1 - row, 1];
  if (face === "B") return [1 - col, 1 - row, -1];
  if (face === "R") return [1, 1 - row, 1 - col];
  if (face === "L") return [-1, 1 - row, col - 1];
  throw new Error(`未知的面 ${face}`);
}

export class Cube {
  constructor() {
    this.cubies = [];
    this.reset();
  }

  reset() {
    this.cubies = [];
    for (let x = -1; x <= 1; x++) {
      for (let y = -1; y <= 1; y++) {
        for (let z = -1; z <= 1; z++) {
          if (x === 0 && y === 0 && z === 0) continue;
          const c = {};
          if (y === 1) c.U = "U";
          if (y === -1) c.D = "D";
          if (z === 1) c.F = "F";
          if (z === -1) c.B = "B";
          if (x === 1) c.R = "R";
          if (x === -1) c.L = "L";
          this.cubies.push({ x, y, z, c });
        }
      }
    }
  }

  clone() {
    const copy = new Cube();
    copy.cubies = this.cubies.map((cubie) => ({
      x: cubie.x,
      y: cubie.y,
      z: cubie.z,
      c: { ...cubie.c },
    }));
    return copy;
  }

  cubieAt(x, y, z) {
    return this.cubies.find((cubie) => cubie.x === x && cubie.y === y && cubie.z === z);
  }

  move(move) {
    const face = move[0];
    const rot = ROT[face];
    if (!rot) throw new Error(`未知的步驟 ${move}`);
    let times = 1;
    if (move.endsWith("2")) times = 2;
    else if (move.endsWith("'")) times = 3;
    const layer = this.cubies.filter(LAYER[face]);
    for (const cubie of layer) {
      for (let t = 0; t < times; t++) {
        const next = rot([cubie.x, cubie.y, cubie.z]);
        const colors = {};
        for (const [dir, color] of Object.entries(cubie.c)) {
          const turned = rot(DIRS[dir]);
          colors[VEC_TO_DIR[turned.join(",")]] = color;
        }
        cubie.x = next[0];
        cubie.y = next[1];
        cubie.z = next[2];
        cubie.c = colors;
      }
    }
  }

  apply(seq) {
    for (const move of parseMoves(seq)) this.move(move);
  }

  facelets() {
    const out = {};
    for (const face of FACES) out[face] = Array(9).fill(null);
    for (const cubie of this.cubies) {
      for (const [dir, color] of Object.entries(cubie.c)) {
        const index = faceletIndex(dir, cubie.x, cubie.y, cubie.z);
        out[dir][index] = color;
      }
    }
    return out;
  }

  key() {
    const facelets = this.facelets();
    return FACES.map((face) => facelets[face].join("")).join("");
  }

  isSolved() {
    const facelets = this.facelets();
    return FACES.every((face) => facelets[face].every((color) => color === face));
  }
}

export function cubeFromFacelets(facelets) {
  const cube = new Cube();
  cube.cubies = [];
  for (let x = -1; x <= 1; x++) {
    for (let y = -1; y <= 1; y++) {
      for (let z = -1; z <= 1; z++) {
        if (x === 0 && y === 0 && z === 0) continue;
        const c = {};
        if (y === 1) c.U = facelets.U[faceletIndex("U", x, y, z)];
        if (y === -1) c.D = facelets.D[faceletIndex("D", x, y, z)];
        if (z === 1) c.F = facelets.F[faceletIndex("F", x, y, z)];
        if (z === -1) c.B = facelets.B[faceletIndex("B", x, y, z)];
        if (x === 1) c.R = facelets.R[faceletIndex("R", x, y, z)];
        if (x === -1) c.L = facelets.L[faceletIndex("L", x, y, z)];
        cube.cubies.push({ x, y, z, c });
      }
    }
  }
  return cube;
}

export const FACE_LABEL = {
  U: "上面",
  D: "下面",
  F: "前面",
  B: "後面",
  R: "右面",
  L: "左面",
};

export function describeMove(move) {
  const face = FACE_LABEL[move[0]] || move[0];
  if (move.endsWith("2")) return `${face}轉 180°`;
  if (move.endsWith("'")) return `${face}逆時針 90°`;
  return `${face}順時針 90°`;
}

/** Right-hand rotation angle for a clockwise face turn. */
export const MOVE_AXIS = {
  U: { axis: "y", layer: 1, angle: -Math.PI / 2 },
  D: { axis: "y", layer: -1, angle: Math.PI / 2 },
  F: { axis: "z", layer: 1, angle: -Math.PI / 2 },
  B: { axis: "z", layer: -1, angle: Math.PI / 2 },
  R: { axis: "x", layer: 1, angle: -Math.PI / 2 },
  L: { axis: "x", layer: -1, angle: Math.PI / 2 },
};

export function changedStickers(move) {
  const cube = new Cube();
  const before = cube.facelets();
  cube.move(move);
  const after = cube.facelets();
  const changed = new Set();
  for (const face of FACES) {
    for (let index = 0; index < 9; index++) {
      if (before[face][index] !== after[face][index]) changed.add(`${face}:${index}`);
    }
  }
  for (let index = 0; index < 9; index++) changed.add(`${move[0]}:${index}`);
  return [...changed];
}

export function moveAnimation(move) {
  const base = MOVE_AXIS[move[0]];
  let mul = 1;
  if (move.endsWith("2")) mul = 2;
  else if (move.endsWith("'")) mul = -1;
  return { ...base, angle: base.angle * mul };
}
