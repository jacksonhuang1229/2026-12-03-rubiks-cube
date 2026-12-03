import { Cube, FACE_LABEL, changedStickers, cubeFromFacelets, describeMove } from "./cube.js";
import { createPhotoEditor, loadImageFile } from "./photo.js";
import { solve } from "./solver.js";
import { CubeView } from "./view3d.js";
import {
  classifySamples,
  cloneState,
  defaultState,
  describeColors,
  faceletsFromState,
  rotateStickers,
  stateFromFacelets,
} from "./vision.js";

const FACES = ["U", "D", "F", "B", "R", "L"];
const SHOTS = [
  { face: "U", title: "上面", lead: "從正上方拍這一面。", detail: "照片上緣對準魔方遠離你的那一側。先把魔方放好，六張都拍完之前不要轉動它。" },
  { face: "F", title: "前面", lead: "從正面拍現在朝向你的這一面。", detail: "照片上緣對準剛才的上面。" },
  { face: "R", title: "右面", lead: "改到魔方右側拍。", detail: "照片上緣仍然對準上面。" },
  { face: "B", title: "後面", lead: "改到魔方後面拍。", detail: "照片上緣仍然對準上面。" },
  { face: "L", title: "左面", lead: "改到魔方左側拍。", detail: "照片上緣仍然對準上面。" },
  { face: "D", title: "下面", lead: "把下面翻向鏡頭再拍。", detail: "讓原來的前面來到照片上緣。" },
];
const NET = [
  [null, "U", null, null],
  ["L", "F", "R", "B"],
  [null, "D", null, null],
];
const SPEEDS = { slow: { anim: 720, gap: 680 }, mid: { anim: 420, gap: 280 }, fast: { anim: 180, gap: 70 } };
const DEMO = "R U F' D L2 B' U' R D2 F L' B2 U F'";

const screens = {
  home: document.querySelector("#home"),
  photo: document.querySelector("#photo"),
  review: document.querySelector("#review"),
  solve: document.querySelector("#solve"),
};

const heroView = new CubeView(document.querySelector("#hero-cube"), { idle: true });
const solveView = new CubeView(document.querySelector("#solve-cube"));
const fileInput = document.querySelector("#file-input");

let screen = "home";
let photo = { index: 0, samples: {}, editor: null };
let review = { state: defaultState(), brush: "U", back: "home", bad: new Set() };
let player = null;
let speed = "mid";
let busy = false;
let playing = false;
let playToken = 0;

function show(next) {
  screen = next;
  for (const [name, section] of Object.entries(screens)) section.hidden = name !== next;
  heroView.setActive(next === "home");
  solveView.setActive(next === "solve");
  requestAnimationFrame(() => {
    if (next === "home") heroView.resize();
    if (next === "solve") solveView.resize();
  });
}

function cssColor(rgb) {
  return `rgb(${rgb.map((value) => Math.round(value)).join(",")})`;
}

function viewColors(state) {
  const rgb = {};
  for (const face of FACES) rgb[face] = state.rgb[state.stickers[face][4]];
  return rgb;
}

function holdText(state) {
  const { names } = describeColors({ rgb: viewColors(state), stickers: state.stickers });
  return `解題時請保持這個方向：上面是${names.U}，前面是${names.F}，右面是${names.R}。順時針是面對那一面來看。`;
}

function renderNet(target, state, { editable = false, highlight = new Set(), bad = new Set() } = {}) {
  const { names } = describeColors(state);
  target.innerHTML = `<div class="net">${NET.map(
    (row) => `<div class="net-row">${row
      .map((face) => {
        if (!face) return `<div class="face-block"></div>`;
        const cells = state.stickers[face]
          .map((color, index) => {
            const key = `${face}:${index}`;
            const classes = [
              "sticker",
              index === 4 ? "is-center" : "",
              highlight.has(key) ? "is-hot" : "",
              bad.has(key) ? "is-bad" : "",
            ].filter(Boolean);
            return `<button type="button" class="${classes.join(" ")}" style="background:${cssColor(state.rgb[color])}" data-face="${face}" data-index="${index}" aria-label="${FACE_LABEL[face]}第 ${index + 1} 格"></button>`;
          })
          .join("");
        const rotate = editable
          ? `<button type="button" data-rotate="${face}">轉 90°</button>`
          : "";
        return `<div class="face-block"><div class="face-label"><span>${FACE_LABEL[face]} · ${names[state.stickers[face][4]] || ""}</span>${rotate}</div><div class="face-grid">${cells}</div></div>`;
      })
      .join("")}</div>`,
  ).join("")}</div>`;
}

function renderPalette() {
  const { names } = describeColors(review.state);
  const palette = document.querySelector("#palette");
  palette.innerHTML = FACES.map(
    (face) =>
      `<button type="button" data-brush="${face}" class="${review.brush === face ? "is-on" : ""}"><i class="swatch" style="background:${cssColor(review.state.rgb[face])}"></i>${names[face]}</button>`,
  ).join("");
}

function openReview(state, back) {
  review = { state: cloneState(state), brush: "U", back, bad: new Set() };
  document.querySelector("#review-error").textContent = "";
  renderPalette();
  renderNet(document.querySelector("#review-net"), review.state, { editable: true });
  show("review");
}

function flatSteps(result) {
  const steps = [];
  result.stages.forEach((stage, stageIndex) => {
    stage.moves.forEach((move, index) => {
      steps.push({
        move,
        stageIndex,
        title: stage.title,
        summary: stage.summary,
        id: stage.id,
        index,
        total: stage.moves.length,
      });
    });
  });
  return steps;
}

function cubeAt(cursor) {
  const cube = player.start.clone();
  if (cursor > 0) cube.apply(player.steps.slice(0, cursor).map((step) => step.move));
  return cube;
}

function openSolve(start, colorState) {
  let result;
  try {
    result = solve(start);
  } catch (error) {
    document.querySelector("#review-error").textContent = error.message || "這組顏色解不出來，請再檢查紅框的格子。";
    show("review");
    return;
  }
  player = {
    start: start.clone(),
    colorState: cloneState(colorState),
    palette: viewColors(colorState),
    steps: flatSteps(result),
    stages: result.stages.filter((stage) => stage.moves.length),
    cursor: 0,
  };
  solveView.setPalette(player.palette);
  document.querySelector("#hold").textContent = holdText(player.colorState);
  renderStageChips();
  renderMoveList();
  syncPlayer(false);
  show("solve");
}

function renderStageChips() {
  const chips = document.querySelector("#stage-chips");
  if (!player.stages.length) {
    chips.innerHTML = "";
    return;
  }
  chips.innerHTML = player.stages
    .map((stage, index) => `<button type="button" data-stage="${index}">${stage.title}</button>`)
    .join("");
}

function renderMoveList() {
  const list = document.querySelector("#move-list");
  list.innerHTML = player.steps
    .map(
      (step, index) =>
        `<li data-jump="${index}"><button type="button"><span>${describeMove(step.move)}</span><b class="move">${step.move}</b></button></li>`,
    )
    .join("");
}

function currentStep() {
  return player.steps[player.cursor] || null;
}

function syncPlayer(scroll) {
  const cube = cubeAt(player.cursor);
  solveView.setCube(cube);
  const step = currentStep();
  solveView.setMove(step ? step.move : null);
  const card = document.querySelector("#stage-card");
  const caption = document.querySelector("#move-caption");
  if (!player.steps.length) {
    card.classList.remove("is-warn");
    document.querySelector("#stage-kicker").textContent = "完成";
    document.querySelector("#stage-title").textContent = "這顆已經是復原的";
    document.querySelector("#stage-summary").textContent = "六面顏色和中心一致，不用再轉。";
    caption.textContent = "";
  } else if (!step) {
    card.classList.remove("is-warn");
    document.querySelector("#stage-kicker").textContent = "完成";
    document.querySelector("#stage-title").textContent = "轉完了";
    document.querySelector("#stage-summary").textContent = `共 ${player.steps.length} 步。若手上的魔方和畫面一致，就解開了。`;
    caption.innerHTML = `<span class="done-note">最後一面也對上了。</span>`;
  } else {
    card.classList.toggle("is-warn", step.id === "uori");
    document.querySelector("#stage-kicker").textContent = `第 ${player.stages.indexOf(player.stages.find((stage) => stage.title === step.title)) + 1} / ${player.stages.length} 階段`;
    document.querySelector("#stage-title").textContent = step.title;
    document.querySelector("#stage-summary").textContent = step.summary;
    caption.innerHTML = `第 ${player.cursor + 1} / ${player.steps.length} 步<br>${describeMove(step.move)} <span class="move">${step.move}</span>`;
  }
  const highlight = step ? new Set(changedStickers(step.move)) : new Set();
  const viewState = stateFromFacelets(cube.facelets(), player.palette);
  renderNet(document.querySelector("#solve-net"), viewState, { highlight });
  document.querySelectorAll("#stage-chips button").forEach((button) => {
    const stage = player.stages[Number(button.dataset.stage)];
    button.classList.toggle("is-on", !!step && stage && stage.title === step.title);
  });
  document.querySelectorAll("#move-list li").forEach((item, index) => {
    item.classList.toggle("is-current", index === player.cursor);
    item.classList.toggle("is-done", index < player.cursor);
  });
  document.querySelector("#prev-step").disabled = player.cursor === 0;
  document.querySelector("#next-step").disabled = player.cursor >= player.steps.length;
  document.querySelector("#play-step").textContent = playing ? "暫停" : "播放";
  if (scroll) {
    document.querySelector("#move-list .is-current")?.scrollIntoView({ block: "nearest" });
  }
}

async function nextStep() {
  if (!player || busy || player.cursor >= player.steps.length) return false;
  const step = player.steps[player.cursor];
  busy = true;
  document.querySelector("#next-step").disabled = true;
  const finished = await solveView.animateMove(step.move, SPEEDS[speed].anim);
  busy = false;
  if (!finished || !player) return false;
  player.cursor += 1;
  syncPlayer(true);
  return true;
}

function jump(cursor) {
  if (!player) return;
  playing = false;
  playToken += 1;
  solveView.cancel();
  busy = false;
  player.cursor = Math.max(0, Math.min(cursor, player.steps.length));
  syncPlayer(true);
}

async function play() {
  if (!player) return;
  if (playing) {
    playing = false;
    playToken += 1;
    document.querySelector("#play-step").textContent = "播放";
    return;
  }
  if (player.cursor >= player.steps.length) jump(0);
  playing = true;
  const token = ++playToken;
  document.querySelector("#play-step").textContent = "暫停";
  while (playing && token === playToken && player && player.cursor < player.steps.length) {
    const moved = await nextStep();
    if (!moved || token !== playToken) break;
    await new Promise((resolve) => setTimeout(resolve, SPEEDS[speed].gap));
  }
  if (token === playToken) playing = false;
  if (player) document.querySelector("#play-step").textContent = "暫停" === document.querySelector("#play-step").textContent && playing ? "暫停" : "播放";
  if (player) syncPlayer(false);
}

function showShot() {
  const shot = SHOTS[photo.index];
  document.querySelector("#shot-count").textContent = `${photo.index + 1} / ${SHOTS.length}`;
  document.querySelector("#shot-title").textContent = shot.title;
  document.querySelector("#shot-lead").textContent = shot.lead;
  document.querySelector("#shot-detail").textContent = shot.detail;
  document.querySelector("#prev-shot").disabled = photo.index === 0;
  document.querySelector("#use-photo").hidden = !photo.samples[shot.face];
  const editorHost = document.querySelector("#photo-editor");
  if (photo.editor) {
    photo.editor.destroy();
    photo.editor = null;
  }
  if (!photo.image) editorHost.innerHTML = "";
}

async function useCurrentPhoto() {
  const shot = SHOTS[photo.index];
  if (photo.editor) photo.samples[shot.face] = photo.editor.getSamples();
  if (!photo.samples[shot.face]) return;
  if (photo.index < SHOTS.length - 1) {
    photo.index += 1;
    photo.image = null;
    showShot();
    return;
  }
  const samples = {};
  for (const item of SHOTS) samples[item.face] = photo.samples[item.face];
  openReview(classifySamples(samples), "photo");
}

document.querySelectorAll("[data-go]").forEach((button) => {
  button.addEventListener("click", (event) => {
    event.preventDefault();
    const target = button.dataset.go;
    if (target === "home") show("home");
    if (target === "photo") {
      photo = { index: 0, samples: {}, editor: null, image: null };
      showShot();
      show("photo");
    }
    if (target === "manual") openReview(defaultState(), "home");
    if (target === "demo") {
      const state = defaultState();
      const cube = new Cube();
      cube.apply(DEMO);
      const colored = stateFromFacelets(cube.facelets(), state.rgb);
      openSolve(cube, colored);
    }
  });
});

document.querySelector("#pick-photo").addEventListener("click", () => fileInput.click());
fileInput.addEventListener("change", async () => {
  const file = fileInput.files && fileInput.files[0];
  fileInput.value = "";
  if (!file) return;
  try {
    photo.image = await loadImageFile(file);
    if (photo.editor) photo.editor.destroy();
    photo.editor = createPhotoEditor(document.querySelector("#photo-editor"), photo.image);
    document.querySelector("#use-photo").hidden = false;
  } catch (error) {
    document.querySelector("#shot-detail").textContent = error.message;
  }
});
document.querySelector("#use-photo").addEventListener("click", () => useCurrentPhoto());
document.querySelector("#prev-shot").addEventListener("click", () => {
  if (photo.index === 0) return;
  photo.index -= 1;
  photo.image = null;
  showShot();
});

document.querySelector("#palette").addEventListener("click", (event) => {
  const button = event.target.closest("[data-brush]");
  if (!button) return;
  review.brush = button.dataset.brush;
  renderPalette();
});

document.querySelector("#review-net").addEventListener("click", (event) => {
  const rotate = event.target.closest("[data-rotate]");
  if (rotate) {
    const face = rotate.dataset.rotate;
    review.state.stickers[face] = rotateStickers(review.state.stickers[face], 1);
    renderNet(document.querySelector("#review-net"), review.state, { editable: true, bad: review.bad });
    return;
  }
  const sticker = event.target.closest("[data-face]");
  if (!sticker) return;
  review.state.stickers[sticker.dataset.face][Number(sticker.dataset.index)] = review.brush;
  sticker.style.background = cssColor(review.state.rgb[review.brush]);
});

document.querySelector("#reset-solved").addEventListener("click", () => {
  const rgb = review.state.rgb;
  review.state = defaultState();
  review.state.rgb = rgb;
  review.bad = new Set();
  document.querySelector("#review-error").textContent = "";
  renderPalette();
  renderNet(document.querySelector("#review-net"), review.state, { editable: true });
});

document.querySelector("#review-back").addEventListener("click", () => {
  if (review.back === "photo") show("photo");
  else show("home");
});

document.querySelector("#start-solve").addEventListener("click", async (event) => {
  const button = event.currentTarget;
  const error = document.querySelector("#review-error");
  const parsed = faceletsFromState(review.state);
  review.bad = new Set((parsed.bad || []).map((item) => `${item.face}:${item.index}`));
  renderNet(document.querySelector("#review-net"), review.state, { editable: true, bad: review.bad });
  if (!parsed.ok) {
    error.textContent = parsed.message;
    return;
  }
  button.disabled = true;
  error.textContent = "正在計算步驟…";
  await new Promise((resolve) => setTimeout(resolve, 30));
  const cube = cubeFromFacelets(parsed.facelets);
  openSolve(cube, review.state);
  button.disabled = false;
  if (error.textContent === "正在計算步驟…") error.textContent = "";
});

document.querySelector("#next-step").addEventListener("click", () => nextStep());
document.querySelector("#prev-step").addEventListener("click", () => jump((player?.cursor || 0) - 1));
document.querySelector("#play-step").addEventListener("click", () => play());
document.querySelector("#restart-step").addEventListener("click", () => jump(0));
document.querySelector("#stage-chips").addEventListener("click", (event) => {
  const button = event.target.closest("[data-stage]");
  if (!button || !player) return;
  const title = player.stages[Number(button.dataset.stage)].title;
  const index = player.steps.findIndex((step) => step.title === title);
  if (index >= 0) jump(index);
});
document.querySelector("#move-list").addEventListener("click", (event) => {
  const item = event.target.closest("[data-jump]");
  if (item) jump(Number(item.dataset.jump));
});
document.querySelector("#copy-steps").addEventListener("click", async () => {
  if (!player) return;
  const text = player.steps.map((step) => step.move).join(" ");
  try {
    await navigator.clipboard.writeText(text || "已復原");
    document.querySelector("#copy-steps").textContent = "已複製";
    setTimeout(() => {
      document.querySelector("#copy-steps").textContent = "複製步驟";
    }, 1200);
  } catch {
    document.querySelector("#copy-steps").textContent = text ? "複製失敗" : "沒有步驟";
  }
});
document.querySelectorAll("[data-speed]").forEach((button) => {
  button.addEventListener("click", () => {
    speed = button.dataset.speed;
    document.querySelectorAll("[data-speed]").forEach((item) => item.classList.toggle("is-on", item === button));
  });
});

window.addEventListener("keydown", (event) => {
  if (screen !== "solve") return;
  if (event.key === "ArrowRight") nextStep();
  if (event.key === "ArrowLeft") jump((player?.cursor || 0) - 1);
  if (event.key === " ") {
    event.preventDefault();
    play();
  }
});

const heroCube = new Cube();
heroCube.apply(DEMO);
heroView.setCube(heroCube);
heroView.setPalette(defaultState().rgb);
show("home");
