import assert from "node:assert/strict";
import test from "node:test";
import { Cube, cubeFromFacelets, inverseAlg, stickerPosition } from "../js/cube.js";
import { scrambleCube, solve } from "../js/solver.js";

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

test("four turns and inverses restore the cube", () => {
  for (const face of ["U", "D", "F", "B", "R", "L"]) {
    const cube = new Cube();
    cube.apply(`${face} ${face} ${face} ${face}`);
    assert.equal(cube.isSolved(), true, face);
    const turned = new Cube();
    turned.move(face);
    turned.move(`${face}'`);
    assert.equal(turned.isSolved(), true, `${face} inverse`);
  }
});

test("sexy move six times is solved", () => {
  const cube = new Cube();
  for (let i = 0; i < 6; i++) cube.apply("R U R' U'");
  assert.equal(cube.isSolved(), true);
});

test("facelet coordinates round-trip", () => {
  const solved = new Cube();
  const facelets = solved.facelets();
  for (const face of ["U", "D", "F", "B", "R", "L"]) {
    for (let index = 0; index < 9; index++) {
      const [x, y, z] = stickerPosition(face, index);
      assert.equal(facelets[face][index], face);
      const again = new Cube().facelets();
      assert.equal(again[face][index], face);
      assert.ok(Math.abs(x) + Math.abs(y) + Math.abs(z) > 0);
    }
  }
  assert.equal(cubeFromFacelets(facelets).isSolved(), true);
});

test("U sends the right face's top row to the front", () => {
  const cube = new Cube();
  cube.move("U");
  const faces = cube.facelets();
  assert.deepEqual(faces.F.slice(0, 3), ["R", "R", "R"]);
  assert.deepEqual(faces.L.slice(0, 3), ["F", "F", "F"]);
  assert.equal(faces.U[4], "U");
});

test("beginner last-layer cross algorithm preserves the first two layers", () => {
  const cube = new Cube();
  cube.apply(inverseAlg("F R U R' U' F'"));
  const solution = solve(cube);
  const check = new Cube();
  check.apply(inverseAlg("F R U R' U' F'"));
  check.apply(solution.moves);
  assert.equal(check.isSolved(), true);
});

test("solves random scrambles", () => {
  const random = mulberry32(20261203);
  for (let n = 0; n < 24; n++) {
    const cube = new Cube();
    const moves = scrambleCube(cube, 25, random);
    let solution;
    try {
      solution = solve(cube);
    } catch (error) {
      assert.fail(`scramble ${n} ${moves.join(" ")} failed at ${error.stage || ""}: ${error.message}`);
    }
    const replay = new Cube();
    replay.apply(moves);
    replay.apply(solution.moves);
    assert.equal(replay.isSolved(), true, `replay ${n}`);
    assert.ok(solution.moves.length < 250, `too long ${n}: ${solution.moves.length}`);
  }
});

test("solved cube needs no moves", () => {
  const solution = solve(new Cube());
  assert.equal(solution.moves.length, 0);
});
