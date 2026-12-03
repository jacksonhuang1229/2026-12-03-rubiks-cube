import { Cube, inverseMove } from "./cube.js";

const SIDES = ["F", "R", "B", "L"];
const RIGHT_OF = { F: "R", R: "B", B: "L", L: "F" };
const LEFT_OF = { F: "L", L: "B", B: "R", R: "F" };

function findCubie(cube, colors) {
  const want = colors.slice().sort().join("");
  return cube.cubies.find((cubie) => Object.values(cubie.c).sort().join("") === want);
}

function targetPos(colors) {
  const pos = [0, 0, 0];
  for (const color of colors) {
    if (color === "R") pos[0] = 1;
    if (color === "L") pos[0] = -1;
    if (color === "U") pos[1] = 1;
    if (color === "D") pos[1] = -1;
    if (color === "F") pos[2] = 1;
    if (color === "B") pos[2] = -1;
  }
  return pos;
}

function samePos(cubie, pos) {
  return cubie.x === pos[0] && cubie.y === pos[1] && cubie.z === pos[2];
}

function pieceSolved(cube, colors) {
  const cubie = findCubie(cube, colors);
  if (!cubie || !samePos(cubie, targetPos(colors))) return false;
  return colors.every((color) => cubie.c[color] === color);
}

function applyMove(cube, move, steps) {
  cube.move(move);
  steps.push(move);
}

function applyAlg(cube, alg, steps) {
  for (const move of alg.split(" ")) applyMove(cube, move, steps);
}

function searchMoves(cube, goal, maxDepth) {
  const faces = ["U", "R", "F", "D", "L", "B"];
  const suffixes = ["", "'", "2"];

  function dfs(depth, lastFace) {
    if (depth === 0) return goal() ? [] : null;
    for (const face of faces) {
      if (face === lastFace) continue;
      for (const suffix of suffixes) {
        const move = face + suffix;
        cube.move(move);
        const found = dfs(depth - 1, face);
        cube.move(inverseMove(move));
        if (found) return [move, ...found];
      }
    }
    return null;
  }

  for (let depth = 0; depth <= maxDepth; depth++) {
    const found = dfs(depth, "");
    if (found) return found;
  }
  return null;
}

function sideOn(cubie) {
  if (cubie.z === 1) return "F";
  if (cubie.z === -1) return "B";
  if (cubie.x === 1) return "R";
  if (cubie.x === -1) return "L";
  return null;
}

function crossProtected(cube, side) {
  return SIDES.filter((other) => other !== side && pieceSolved(cube, ["D", other]));
}

function bringCrossEdgeToU(cube, side, steps) {
  let cubie = findCubie(cube, ["D", side]);
  if (cubie.y === 1) return;

  if (cubie.y === -1) {
    const face = sideOn(cubie);
    applyMove(cube, `${face}2`, steps);
    return;
  }

  const faces = [];
  if (cubie.z === 1) faces.push("F");
  if (cubie.z === -1) faces.push("B");
  if (cubie.x === 1) faces.push("R");
  if (cubie.x === -1) faces.push("L");

  for (const face of faces) {
    for (const suffix of ["'", ""]) {
      const move = face + suffix;
      const trial = cube.clone();
      trial.move(move);
      if (findCubie(trial, ["D", side]).y !== 1) continue;
      const protectedFace = pieceSolved(cube, ["D", face]);
      if (!protectedFace) {
        applyMove(cube, move, steps);
        return;
      }
      applyMove(cube, move, steps);
      applyMove(cube, "U", steps);
      applyMove(cube, inverseMove(move), steps);
      if (findCubie(cube, ["D", side]).y !== 1) {
        throw new Error("底層十字：棱塊沒有轉到上面");
      }
      return;
    }
  }
  throw new Error("底層十字：找不到把棱塊轉上來的轉法");
}

function insertCrossFromU(cube, side, steps) {
  for (let turn = 0; turn < 4; turn++) {
    const trial = cube.clone();
    if (turn === 1) trial.move("U");
    if (turn === 2) trial.move("U2");
    if (turn === 3) trial.move("U'");
    const cubie = findCubie(trial, ["D", side]);
    const aligned = samePos(cubie, targetPos(["U", side]));
    if (aligned && cubie.c.U === "D" && cubie.c[side] === side) {
      if (turn === 1) applyMove(cube, "U", steps);
      if (turn === 2) applyMove(cube, "U2", steps);
      if (turn === 3) applyMove(cube, "U'", steps);
      applyMove(cube, `${side}2`, steps);
      return;
    }
  }

  const guarded = crossProtected(cube, side);
  const seq = searchMoves(
    cube,
    () => pieceSolved(cube, ["D", side]) && guarded.every((other) => pieceSolved(cube, ["D", other])),
    6,
  );
  if (!seq) throw new Error("底層十字算不出來，請檢查底面和側面的顏色");
  for (const move of seq) applyMove(cube, move, steps);
}

function solveCross(cube, steps) {
  for (const side of SIDES) {
    if (pieceSolved(cube, ["D", side])) continue;
    bringCrossEdgeToU(cube, side, steps);
    insertCrossFromU(cube, side, steps);
    if (!pieceSolved(cube, ["D", side])) throw new Error("底層十字沒有歸位");
  }
}

function translateAlg(alg, front) {
  const map = {
    F: front,
    R: RIGHT_OF[front],
    L: LEFT_OF[front],
    B: RIGHT_OF[RIGHT_OF[front]],
    U: "U",
    D: "D",
  };
  return alg
    .split(" ")
    .map((move) => map[move[0]] + move.slice(1))
    .join(" ");
}

const SLOT_TURNS = { FR: 0, BR: 1, BL: 2, FL: 3 };
const SLOT_COLORS = {
  FR: ["D", "F", "R"],
  BR: ["D", "B", "R"],
  BL: ["D", "B", "L"],
  FL: ["D", "F", "L"],
};

function mapFaceByY(face, turns) {
  let current = face;
  for (let i = 0; i < turns; i++) {
    current = { F: "R", R: "B", B: "L", L: "F", U: "U", D: "D" }[current];
  }
  return current;
}

function conjugateAlg(alg, turns) {
  return alg
    .split(" ")
    .map((move) => mapFaceByY(move[0], turns) + move.slice(1))
    .join(" ");
}

function slotOfBottomCorner(cubie) {
  if (cubie.y !== -1) return null;
  if (cubie.z === 1 && cubie.x === 1) return "FR";
  if (cubie.z === -1 && cubie.x === 1) return "BR";
  if (cubie.z === -1 && cubie.x === -1) return "BL";
  if (cubie.z === 1 && cubie.x === -1) return "FL";
  return null;
}

function placeBottomCorner(cube, slot, steps) {
  const colors = SLOT_COLORS[slot];
  if (pieceSolved(cube, colors)) return;
  let cubie = findCubie(cube, colors);
  if (!cubie) throw new Error("底層角塊顏色不存在");

  if (cubie.y === -1) {
    const from = slotOfBottomCorner(cubie);
    applyAlg(cube, conjugateAlg("R U R'", SLOT_TURNS[from]), steps);
    cubie = findCubie(cube, colors);
    if (cubie.y === -1) throw new Error("底層角塊沒有被轉上來");
  }

  const above = {
    FR: [1, 1, 1],
    BR: [1, 1, -1],
    BL: [-1, 1, -1],
    FL: [-1, 1, 1],
  }[slot];

  let parked = false;
  for (let turn = 0; turn < 4; turn++) {
    const trial = cube.clone();
    if (turn === 1) trial.move("U");
    if (turn === 2) trial.move("U2");
    if (turn === 3) trial.move("U'");
    const parkedCubie = findCubie(trial, colors);
    if (samePos(parkedCubie, above)) {
      if (turn === 1) applyMove(cube, "U", steps);
      if (turn === 2) applyMove(cube, "U2", steps);
      if (turn === 3) applyMove(cube, "U'", steps);
      parked = true;
      break;
    }
  }
  if (!parked) throw new Error("底層角塊對不準位置");

  cubie = findCubie(cube, colors);
  const facing = Object.entries(cubie.c).find(([, color]) => color === "D")[0];
  const relative = mapFaceByY(facing, (4 - SLOT_TURNS[slot]) % 4);
  let alg = "R U R'";
  if (relative === "R") alg = "R U R'";
  else if (relative === "F") alg = "F' U' F";
  else if (relative === "U") alg = "R U2 R' U' R U R'";
  applyAlg(cube, conjugateAlg(alg, SLOT_TURNS[slot]), steps);

  if (!pieceSolved(cube, colors)) {
    throw new Error("底層角塊沒有放進去");
  }
}

function solveBottomCorners(cube, steps) {
  for (const slot of ["FR", "BR", "BL", "FL"]) {
    placeBottomCorner(cube, slot, steps);
    if (!SIDES.every((side) => pieceSolved(cube, ["D", side]))) {
      throw new Error("放角塊時把底層十字轉壞了");
    }
  }
}

function middleSlotOf(cubie) {
  if (cubie.y !== 0) return null;
  const faces = [];
  if (cubie.z === 1) faces.push("F");
  if (cubie.z === -1) faces.push("B");
  if (cubie.x === 1) faces.push("R");
  if (cubie.x === -1) faces.push("L");
  if (faces.length !== 2) return null;
  return faces;
}

function solveMiddle(cube, steps) {
  const pairs = [
    ["F", "R"],
    ["R", "B"],
    ["B", "L"],
    ["L", "F"],
  ];
  const rightAlg = "U R U' R' U' F' U F";
  const leftAlg = "U' L' U L U F U' F'";

  for (let guard = 0; guard < 8; guard++) {
    const pending = pairs.filter((pair) => !pieceSolved(cube, pair));
    if (pending.length === 0) return;
    const pair = pending[0];
    let cubie = findCubie(cube, pair);
    if (!cubie) throw new Error("中層棱塊顏色不存在");

    if (cubie.y === 0) {
      const slot = middleSlotOf(cubie);
      const front = RIGHT_OF[slot[0]] === slot[1] ? slot[0] : slot[1];
      applyAlg(cube, translateAlg(rightAlg, front), steps);
      cubie = findCubie(cube, pair);
    }
    if (cubie.y !== 1) throw new Error("中層棱塊沒有轉到上面");

    let aligned = null;
    for (let turn = 0; turn < 4; turn++) {
      const trial = cube.clone();
      if (turn === 1) trial.move("U");
      if (turn === 2) trial.move("U2");
      if (turn === 3) trial.move("U'");
      const moved = findCubie(trial, pair);
      const face = sideOn(moved);
      if (moved.y === 1 && moved.c[face] === face) {
        aligned = { turn, face, top: moved.c.U };
        break;
      }
    }
    if (!aligned) throw new Error("中層棱塊對不準側面顏色");
    if (aligned.turn === 1) applyMove(cube, "U", steps);
    if (aligned.turn === 2) applyMove(cube, "U2", steps);
    if (aligned.turn === 3) applyMove(cube, "U'", steps);

    if (aligned.top === RIGHT_OF[aligned.face]) {
      applyAlg(cube, translateAlg(rightAlg, aligned.face), steps);
    } else if (aligned.top === LEFT_OF[aligned.face]) {
      applyAlg(cube, translateAlg(leftAlg, aligned.face), steps);
    } else {
      throw new Error("中層棱塊的方向不對");
    }
    if (!pieceSolved(cube, pair)) throw new Error("中層棱塊沒有歸位");
  }
  throw new Error("中層沒有完成");
}

function f2lSolved(cube) {
  if (!SIDES.every((side) => pieceSolved(cube, ["D", side]))) return false;
  if (!SIDES.every((side) => pieceSolved(cube, ["D", side, RIGHT_OF[side]]))) return false;
  if (!SIDES.every((side) => pieceSolved(cube, [side, RIGHT_OF[side]]))) return false;
  return true;
}

function topEdgeOrientation(cube) {
  let count = 0;
  for (const side of SIDES) {
    const cubie = cube.cubieAt(...targetPos(["U", side]));
    if (cubie && cubie.c.U === "U") count++;
  }
  return count;
}

function solvedTopEdges(cube) {
  return SIDES.filter((side) => pieceSolved(cube, ["U", side])).length;
}

function cornerPlacementCount(cube) {
  const corners = [
    ["U", "F", "R"],
    ["U", "F", "L"],
    ["U", "B", "R"],
    ["U", "B", "L"],
  ];
  let count = 0;
  for (const colors of corners) {
    const cubie = cube.cubieAt(...targetPos(colors));
    if (!cubie) continue;
    const have = Object.values(cubie.c).sort().join("");
    if (have === colors.slice().sort().join("")) count++;
  }
  return count;
}

function applyBest(cube, steps, algs, scoreFn, acceptFn) {
  const setups = [
    [],
    ["U"],
    ["U2"],
    ["U'"],
  ];
  let best = null;
  for (const setup of setups) {
    for (const alg of algs) {
      const trial = cube.clone();
      trial.apply([...setup, ...alg.split(" ")]);
      if (!acceptFn(trial)) continue;
      const score = scoreFn(trial);
      if (!best || score > best.score) best = { score, setup, alg };
    }
  }
  if (!best || best.score <= scoreFn(cube)) return false;
  for (const move of best.setup) applyMove(cube, move, steps);
  applyAlg(cube, best.alg, steps);
  return true;
}

function solveTopCross(cube, steps) {
  const algs = ["F R U R' U' F'", "F U R U' R' F'"];
  for (let attempt = 0; attempt < 4; attempt++) {
    if (topEdgeOrientation(cube) === 4) return;
    const improved = applyBest(cube, steps, algs, topEdgeOrientation, (trial) => f2lSolved(trial));
    if (!improved) break;
  }
  if (topEdgeOrientation(cube) !== 4) throw new Error("頂層十字沒有完成");
}

function withSetups(algs, mode) {
  const setups = [[], ["U"], ["U2"], ["U'"]];
  const undo = { "": [], U: ["U'"], U2: ["U2"], "U'": ["U"] };
  const out = [];
  for (const alg of algs) {
    const moves = alg.split(" ");
    for (const setup of setups) {
      if (mode === "conjugate") {
        out.push([...setup, ...moves, ...undo[setup.join("")]]);
      } else {
        out.push([...setup, ...moves]);
      }
    }
  }
  return out;
}

function bfsMacros(cube, options, done, allow, maxDepth = 3) {
  const queue = [{ seq: [], depth: 0 }];
  const seen = new Set([cube.key()]);
  while (queue.length) {
    const current = queue.shift();
    if (current.depth >= maxDepth) continue;
    for (const macro of options) {
      const next = current.seq.concat(macro);
      const trial = cube.clone();
      trial.apply(next);
      if (!allow(trial)) continue;
      const key = trial.key();
      if (seen.has(key)) continue;
      seen.add(key);
      if (done(trial)) return next;
      queue.push({ seq: next, depth: current.depth + 1 });
    }
  }
  return null;
}

function solveTopEdges(cube, steps) {
  if (solvedTopEdges(cube) === 4) return;
  const cycles = withSetups([
    "F2 U L R' F2 L' R U F2",
    "F2 U' L R' F2 L' R U' F2",
  ], "prefix");
  const allow = (trial) => f2lSolved(trial) && topEdgeOrientation(trial) === 4;
  let seq = bfsMacros(cube, cycles, (trial) => solvedTopEdges(trial) === 4, allow);
  if (!seq) {
    const parity = withSetups(["R U R' U' R' F R2 U' R' U' R U R' F'"], "prefix");
    for (const setup of parity) {
      const trial = cube.clone();
      trial.apply(setup);
      if (!allow(trial)) continue;
      const rest = bfsMacros(trial, cycles, (item) => solvedTopEdges(item) === 4, allow);
      if (rest) {
        seq = [...setup, ...rest];
        break;
      }
    }
  }
  if (!seq) throw new Error("頂層棱塊沒有歸位");
  for (const move of seq) applyMove(cube, move, steps);
}

function solveTopCornersPosition(cube, steps) {
  if (cornerPlacementCount(cube) === 4) return;
  const cycles = withSetups([
    "R U' L' U R' U' L U",
    "U' L' U R U' L U R'",
  ], "conjugate");
  const allow = (trial) => f2lSolved(trial) && solvedTopEdges(trial) === 4;
  const seq = bfsMacros(
    cube,
    cycles,
    (trial) => cornerPlacementCount(trial) === 4,
    allow,
  );
  if (!seq) throw new Error("頂層角塊沒有換到正確位置");
  for (const move of seq) applyMove(cube, move, steps);
}

function topCornerOrientationCount(cube) {
  const corners = [
    [1, 1, 1],
    [-1, 1, 1],
    [1, 1, -1],
    [-1, 1, -1],
  ];
  return corners.filter((pos) => {
    const cubie = cube.cubieAt(...pos);
    return cubie && cubie.c.U === "U";
  }).length;
}

function solveTopCornerOrientation(cube, steps) {
  if (cube.isSolved()) return;
  for (let index = 0; index < 4; index++) {
    let spins = 0;
    while (cube.cubieAt(1, 1, 1).c.U !== "U" && spins < 6) {
      applyAlg(cube, "R' D' R D", steps);
      spins++;
    }
    applyMove(cube, "U", steps);
  }
  for (let turn = 0; turn < 4 && !cube.isSolved(); turn++) {
    const trial = cube.clone();
    if (turn === 1) trial.move("U");
    if (turn === 2) trial.move("U2");
    if (turn === 3) trial.move("U'");
    if (trial.isSolved()) {
      if (turn === 1) applyMove(cube, "U", steps);
      if (turn === 2) applyMove(cube, "U2", steps);
      if (turn === 3) applyMove(cube, "U'", steps);
      return;
    }
  }
  if (topCornerOrientationCount(cube) < 4 || !cube.isSolved()) {
    throw new Error("頂層角塊沒有翻正");
  }
}

const STAGES = [
  ["cross", "底層十字", "先把下面四個棱塊歸位，側面顏色要對準中間那一格。", solveCross],
  ["corners", "底層四角", "把下面四個角補滿。做好的十字會留在原位。", solveBottomCorners],
  ["middle", "中層棱塊", "把四個側面中間的棱塊送進中層。做完後，下面兩層就完成了。", solveMiddle],
  ["ucross", "頂層十字", "先讓上面四個棱塊的頂色朝上，暫時不管側面顏色對不對。", solveTopCross],
  ["uedges", "頂棱歸位", "上面的棱塊已經朝上，接著讓它們的側面顏色對準中心。", solveTopEdges],
  ["uperm", "頂角換位", "把上面四個角換到正確的位置，這一步先不管顏色朝哪。", solveTopCornersPosition],
  ["uori", "頂角翻正", "最後把頂色一顆一顆轉上來。這段會暫時打亂下層，連續做完就會恢復。", solveTopCornerOrientation],
];

export function solve(cube) {
  const work = cube.clone();
  const stages = [];
  for (const [id, title, summary, fn] of STAGES) {
    const before = work.key();
    const moves = [];
    try {
      fn(work, moves);
    } catch (error) {
      error.stage = title;
      throw error;
    }
    const simplified = simplifyMoves(moves);
    if (before !== work.key() || simplified.length) {
      stages.push({ id, title, summary, moves: simplified });
    }
  }
  if (!work.isSolved()) {
    throw new Error("這組顏色沒有順利解開，請回到色塊確認頁再看一次");
  }
  return {
    stages,
    moves: stages.flatMap((stage) => stage.moves),
  };
}

export function simplifyMoves(moves) {
  const stack = [];
  for (const move of moves) {
    const face = move[0];
    const turn = move.endsWith("2") ? 2 : move.endsWith("'") ? 3 : 1;
    if (stack.length && stack[stack.length - 1][0] === face) {
      const prev = stack.pop();
      const prevTurn = prev.endsWith("2") ? 2 : prev.endsWith("'") ? 3 : 1;
      const total = (prevTurn + turn) % 4;
      if (total === 1) stack.push(face);
      else if (total === 2) stack.push(`${face}2`);
      else if (total === 3) stack.push(`${face}'`);
    } else {
      stack.push(move);
    }
  }
  return stack;
}

export function scrambleCube(cube, length, random = Math.random) {
  const faces = ["U", "D", "F", "B", "R", "L"];
  const suffixes = ["", "'", "2"];
  const moves = [];
  let last = "";
  for (let index = 0; index < length; index++) {
    let face = faces[Math.floor(random() * faces.length)];
    while (face === last) face = faces[Math.floor(random() * faces.length)];
    last = face;
    moves.push(face + suffixes[Math.floor(random() * suffixes.length)]);
  }
  cube.apply(moves);
  return moves;
}
