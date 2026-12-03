import assert from "node:assert/strict";
import test from "node:test";
import { Cube, cubeFromFacelets } from "../js/cube.js";
import { solve } from "../js/solver.js";
import { classifySamples, defaultState, faceletsFromState, rotateStickers } from "../js/vision.js";

const FACES = ["U", "D", "F", "B", "R", "L"];

test("a photographed scramble classifies back into a solvable cube", () => {
  const palette = defaultState().rgb;
  const cube = new Cube();
  cube.apply("R U R' U' F2 D L");
  const facelets = cube.facelets();
  const samples = {};
  for (const face of FACES) {
    samples[face] = facelets[face].map((color, index) => {
      const [r, g, b] = palette[color];
      const noise = (index % 5) - 2;
      return [r + noise, g - noise, b + (index % 2)];
    });
  }
  const parsed = faceletsFromState(classifySamples(samples));
  assert.equal(parsed.ok, true, parsed.message);
  const rebuilt = cubeFromFacelets(parsed.facelets);
  rebuilt.apply(solve(rebuilt).moves);
  assert.equal(rebuilt.isSolved(), true);
});

test("duplicate stickers are rejected", () => {
  const state = defaultState();
  state.stickers.U[0] = "F";
  state.stickers.F[0] = "U";
  const parsed = faceletsFromState(state);
  assert.equal(parsed.ok, false);
  assert.ok(parsed.bad.length > 0);
});

test("rotating a solved face four times returns it", () => {
  const stickers = Array(9).fill("U").map((_, index) => String(index));
  assert.deepEqual(rotateStickers(stickers, 4), stickers);
  assert.notDeepEqual(rotateStickers(stickers, 1), stickers);
});
