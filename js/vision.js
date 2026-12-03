import { FACES, stickerPosition } from "./cube.js";

const IDEAL = [
  ["白", [246, 246, 244]],
  ["黃", [242, 198, 46]],
  ["紅", [196, 42, 40]],
  ["橙", [232, 122, 36]],
  ["藍", [42, 92, 206]],
  ["綠", [48, 158, 72]],
];

export function defaultState() {
  const rgb = {
    U: [244, 196, 48],
    D: [246, 246, 244],
    F: [196, 42, 40],
    B: [232, 122, 36],
    R: [48, 158, 72],
    L: [42, 92, 206],
  };
  const stickers = {};
  for (const face of FACES) stickers[face] = Array(9).fill(face);
  return { rgb, stickers };
}

export function cloneState(state) {
  const stickers = {};
  for (const face of FACES) stickers[face] = state.stickers[face].slice();
  const rgb = {};
  for (const face of FACES) rgb[face] = state.rgb[face].slice();
  return { rgb, stickers };
}

function channel(value) {
  const scaled = value / 255;
  return scaled > 0.04045 ? ((scaled + 0.055) / 1.055) ** 2.4 : scaled / 12.92;
}

export function toLab(r, g, b) {
  const R = channel(r);
  const G = channel(g);
  const B = channel(b);
  let x = R * 0.4124 + G * 0.3576 + B * 0.1805;
  let y = R * 0.2126 + G * 0.7152 + B * 0.0722;
  let z = R * 0.0193 + G * 0.1192 + B * 0.9505;
  x /= 0.95047;
  z /= 1.08883;
  const f = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const fx = f(x);
  const fy = f(y);
  const fz = f(z);
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}

function labDistance(a, b) {
  const dl = a[0] - b[0];
  const da = a[1] - b[1];
  const db = a[2] - b[2];
  return dl * dl + da * da + db * db;
}

function assignNames(rgb) {
  const faces = FACES.slice();
  const usedFaces = new Set();
  const usedNames = new Set();
  const pairs = [];
  for (const face of faces) {
    const sample = toLab(...rgb[face]);
    IDEAL.forEach(([name, color], index) => {
      pairs.push({ face, name, index, cost: labDistance(sample, toLab(...color)) });
    });
  }
  pairs.sort((a, b) => a.cost - b.cost);
  const names = {};
  for (const pair of pairs) {
    if (usedFaces.has(pair.face) || usedNames.has(pair.name)) continue;
    names[pair.face] = pair.name;
    usedFaces.add(pair.face);
    usedNames.add(pair.name);
  }
  for (const face of faces) if (!names[face]) names[face] = "顏色";
  return names;
}

export function describeColors(state) {
  const names = assignNames(state.rgb);
  return { names };
}

function repairCounts(items, centers) {
  const limit = 8;
  let guard = 0;
  while (guard++ < 300) {
    const counts = Object.fromEntries(FACES.map((face) => [face, 0]));
    items.forEach((item) => {
      counts[item.color] += 1;
    });
    const over = FACES.find((face) => counts[face] > limit);
    if (!over) break;
    const under = FACES.filter((face) => counts[face] < limit);
    let best = null;
    items.forEach((item, index) => {
      if (item.color !== over) return;
      for (const next of under) {
        const penalty = labDistance(item.lab, centers[next]) - labDistance(item.lab, centers[over]);
        if (!best || penalty < best.penalty) best = { index, next, penalty };
      }
    });
    if (!best) break;
    items[best.index].color = best.next;
  }
  let improved = true;
  let rounds = 0;
  while (improved && rounds++ < 8) {
    improved = false;
    for (let i = 0; i < items.length; i++) {
      for (let j = i + 1; j < items.length; j++) {
        if (items[i].color === items[j].color) continue;
        const before =
          labDistance(items[i].lab, centers[items[i].color]) +
          labDistance(items[j].lab, centers[items[j].color]);
        const after =
          labDistance(items[i].lab, centers[items[j].color]) +
          labDistance(items[j].lab, centers[items[i].color]);
        if (after + 0.01 < before) {
          const swap = items[i].color;
          items[i].color = items[j].color;
          items[j].color = swap;
          improved = true;
        }
      }
    }
  }
}

export function classifySamples(samples) {
  const rgb = {};
  const centers = {};
  for (const face of FACES) {
    rgb[face] = samples[face][4].slice();
    centers[face] = toLab(...rgb[face]);
  }
  const stickers = {};
  for (const face of FACES) stickers[face] = Array(9).fill(face);
  const items = [];
  for (const face of FACES) {
    samples[face].forEach((color, index) => {
      if (index === 4) return;
      items.push({ face, index, lab: toLab(...color), color: face });
    });
  }
  items.forEach((item) => {
    let best = null;
    for (const face of FACES) {
      const cost = labDistance(item.lab, centers[face]);
      if (!best || cost < best.cost) best = { face, cost };
    }
    item.color = best.face;
  });
  repairCounts(items, centers);
  for (const item of items) stickers[item.face][item.index] = item.color;
  return { rgb, stickers };
}

export function rotateStickers(stickers, turns = 1) {
  let current = stickers.slice();
  const times = ((turns % 4) + 4) % 4;
  for (let turn = 0; turn < times; turn++) {
    const next = current.slice();
    const source = [6, 3, 0, 7, 4, 1, 8, 5, 2];
    source.forEach((from, index) => {
      next[index] = current[from];
    });
    current = next;
  }
  return current;
}

function expectedIds() {
  const corners = new Set();
  const edges = new Set();
  for (const ud of ["U", "D"]) {
    for (const fb of ["F", "B"]) {
      for (const lr of ["L", "R"]) corners.add([ud, fb, lr].sort().join(""));
    }
    for (const side of ["F", "B", "L", "R"]) edges.add([ud, side].sort().join(""));
  }
  for (const fb of ["F", "B"]) {
    for (const lr of ["L", "R"]) edges.add([fb, lr].sort().join(""));
  }
  return { corners, edges };
}

export function faceletsFromState(state) {
  const owner = {};
  const duplicateCenters = [];
  for (const face of FACES) {
    const color = state.stickers[face][4];
    if (owner[color]) duplicateCenters.push(face);
    owner[color] = face;
  }
  if (duplicateCenters.length || Object.keys(owner).length < 6) {
    return {
      ok: false,
      message: "六個中心必須是六種不同顏色",
      bad: FACES.filter((face) => duplicateCenters.includes(face) || !owner[state.stickers[face][4]]).map((face) => ({ face, index: 4 })),
    };
  }
  const facelets = {};
  for (const face of FACES) {
    facelets[face] = state.stickers[face].map((color) => owner[color]);
  }
  const { corners, edges } = expectedIds();
  const seen = new Map();
  const badKeys = new Set();
  const problems = [];

  for (let x = -1; x <= 1; x++) {
    for (let y = -1; y <= 1; y++) {
      for (let z = -1; z <= 1; z++) {
        const axes = [x, y, z].filter((value) => value !== 0).length;
        if (axes < 2) continue;
        const stickers = [];
        if (y === 1) stickers.push(readFacelet(facelets, "U", x, y, z));
        if (y === -1) stickers.push(readFacelet(facelets, "D", x, y, z));
        if (z === 1) stickers.push(readFacelet(facelets, "F", x, y, z));
        if (z === -1) stickers.push(readFacelet(facelets, "B", x, y, z));
        if (x === 1) stickers.push(readFacelet(facelets, "R", x, y, z));
        if (x === -1) stickers.push(readFacelet(facelets, "L", x, y, z));
        const id = stickers.map((sticker) => sticker.color).sort().join("");
        const legal = stickers.length === 3 ? corners.has(id) : edges.has(id);
        if (!legal || seen.has(id)) {
          problems.push(id);
          for (const sticker of stickers) badKeys.add(`${sticker.face}:${sticker.index}`);
          if (seen.has(id)) {
            for (const sticker of seen.get(id)) badKeys.add(`${sticker.face}:${sticker.index}`);
          }
        }
        seen.set(id, stickers);
      }
    }
  }

  const counts = {};
  for (const face of FACES) {
    for (const color of state.stickers[face]) counts[color] = (counts[color] || 0) + 1;
  }
  const countError = FACES.some((face) => counts[state.stickers[face][4]] !== 9);
  if (countError || problems.length || seen.size !== corners.size + edges.size) {
    return {
      ok: false,
      message: countError
        ? "每種顏色都要剛好 9 格。點錯的色塊可以再改一次。"
        : "有些色塊組合不可能出現在魔方上。紅框是需要再看的格子，某一面拍反了可以按「轉 90°」。",
      bad: [...badKeys].map((key) => {
        const [face, index] = key.split(":");
        return { face, index: Number(index) };
      }),
      facelets,
    };
  }
  return { ok: true, facelets, bad: [] };
}

function readFacelet(facelets, face, x, y, z) {
  for (let index = 0; index < 9; index++) {
    const [sx, sy, sz] = stickerPosition(face, index);
    if (sx === x && sy === y && sz === z) return { face, index, color: facelets[face][index] };
  }
  throw new Error(`找不到 ${face} 面的色塊`);
}

export function stateFromFacelets(facelets, rgb) {
  return {
    rgb,
    stickers: Object.fromEntries(FACES.map((face) => [face, facelets[face].slice()])),
  };
}
