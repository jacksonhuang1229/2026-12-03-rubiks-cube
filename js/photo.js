function median(values) {
  const copy = values.slice().sort((a, b) => a - b);
  return copy[copy.length >> 1] || 0;
}

function sampleRect(source, x, y, w, h) {
  const ctx = source.getContext("2d", { willReadFrequently: true });
  const sx = Math.max(0, Math.round(x));
  const sy = Math.max(0, Math.round(y));
  const sw = Math.max(1, Math.min(source.width - sx, Math.round(w)));
  const sh = Math.max(1, Math.min(source.height - sy, Math.round(h)));
  const data = ctx.getImageData(sx, sy, sw, sh).data;
  const reds = [];
  const greens = [];
  const blues = [];
  const step = Math.max(1, Math.floor((sw * sh) / 500)) * 4;
  for (let i = 0; i < data.length; i += step) {
    reds.push(data[i]);
    greens.push(data[i + 1]);
    blues.push(data[i + 2]);
  }
  return [median(reds), median(greens), median(blues)];
}

export function createPhotoEditor(root, image) {
  const maxSide = 960;
  const scale = Math.min(1, maxSide / Math.max(image.width, image.height));
  const source = document.createElement("canvas");
  source.width = Math.max(1, Math.round(image.width * scale));
  source.height = Math.max(1, Math.round(image.height * scale));
  source.getContext("2d").drawImage(image, 0, 0, source.width, source.height);

  root.innerHTML = `
    <div class="photo-stage">
      <canvas class="photo-canvas"></canvas>
    </div>
    <p class="hint">拖動黃框對準九個色塊。框線不要壓到縫，對準每一格的中間。</p>
    <div class="photo-tools">
      <button type="button" data-zoom="-1">縮小</button>
      <button type="button" data-zoom="1">放大</button>
    </div>
    <div class="sample-preview"></div>
  `;
  const canvas = root.querySelector(".photo-canvas");
  const ctx = canvas.getContext("2d");
  const preview = root.querySelector(".sample-preview");
  let grid = null;
  const pointers = new Map();

  function fit() {
    const stage = root.querySelector(".photo-stage");
    const maxW = stage.clientWidth || 320;
    const maxH = Math.min(window.innerHeight * 0.52, 560);
    const ratio = Math.min(maxW / source.width, maxH / source.height);
    const width = Math.max(1, Math.round(source.width * ratio));
    const height = Math.max(1, Math.round(source.height * ratio));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    if (!grid) {
      const size = Math.min(source.width, source.height) * 0.72;
      grid = {
        x: (source.width - size) / 2,
        y: (source.height - size) / 2,
        size,
      };
    }
    draw();
  }

  function cellColor(col, row) {
    const cell = grid.size / 3;
    const inset = cell * 0.28;
    return sampleRect(
      source,
      grid.x + col * cell + inset,
      grid.y + row * cell + inset,
      cell - inset * 2,
      cell - inset * 2,
    );
  }

  function samples() {
    const colors = [];
    for (let row = 0; row < 3; row++) {
      for (let col = 0; col < 3; col++) colors.push(cellColor(col, row));
    }
    return colors;
  }

  function draw() {
    const dpr = canvas.width / parseFloat(canvas.style.width);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const viewW = parseFloat(canvas.style.width);
    const viewH = parseFloat(canvas.style.height);
    ctx.clearRect(0, 0, viewW, viewH);
    ctx.drawImage(source, 0, 0, viewW, viewH);
    const rx = viewW / source.width;
    const ry = viewH / source.height;
    const x = grid.x * rx;
    const y = grid.y * ry;
    const size = grid.size * rx;
    ctx.save();
    ctx.fillStyle = "rgba(0,0,0,0.35)";
    ctx.beginPath();
    ctx.rect(0, 0, viewW, viewH);
    ctx.rect(x, y, size, size);
    ctx.fill("evenodd");
    ctx.strokeStyle = "#ffd56a";
    ctx.lineWidth = 3;
    ctx.strokeRect(x, y, size, size);
    ctx.beginPath();
    for (let i = 1; i < 3; i++) {
      ctx.moveTo(x + (size / 3) * i, y);
      ctx.lineTo(x + (size / 3) * i, y + size);
      ctx.moveTo(x, y + (size / 3) * i);
      ctx.lineTo(x + size, y + (size / 3) * i);
    }
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.restore();
    const colors = samples();
    preview.innerHTML = colors
      .map(
        (color) =>
          `<span style="background:rgb(${color.join(",")})"></span>`,
      )
      .join("");
  }

  function clampGrid() {
    grid.size = Math.max(40, Math.min(grid.size, source.width, source.height));
    grid.x = Math.min(Math.max(0, grid.x), source.width - grid.size);
    grid.y = Math.min(Math.max(0, grid.y), source.height - grid.size);
  }

  root.querySelectorAll("[data-zoom]").forEach((button) => {
    button.addEventListener("click", () => {
      const next = grid.size * (button.dataset.zoom === "1" ? 1.08 : 0.92);
      const cx = grid.x + grid.size / 2;
      const cy = grid.y + grid.size / 2;
      grid.size = next;
      grid.x = cx - next / 2;
      grid.y = cy - next / 2;
      clampGrid();
      draw();
    });
  });

  canvas.addEventListener("pointerdown", (event) => {
    canvas.setPointerCapture(event.pointerId);
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
  });
  canvas.addEventListener("pointermove", (event) => {
    if (!pointers.has(event.pointerId)) return;
    const previous = pointers.get(event.pointerId);
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const rect = canvas.getBoundingClientRect();
    const rx = source.width / rect.width;
    const ry = source.height / rect.height;
    if (pointers.size === 1) {
      grid.x += (event.clientX - previous.x) * rx;
      grid.y += (event.clientY - previous.y) * ry;
    } else if (pointers.size === 2) {
      const pts = [...pointers.values()];
      const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      const old = Math.hypot(previous.x - pts[1 - [...pointers.keys()].indexOf(event.pointerId)].x, previous.y - pts[1].y);
      if (old > 0 && dist > 0) {
        const factor = dist / Math.max(old, 1);
        const cx = grid.x + grid.size / 2;
        const cy = grid.y + grid.size / 2;
        grid.size *= Math.max(0.9, Math.min(1.1, factor));
        grid.x = cx - grid.size / 2;
        grid.y = cy - grid.size / 2;
      }
    }
    clampGrid();
    draw();
  });
  const release = (event) => pointers.delete(event.pointerId);
  canvas.addEventListener("pointerup", release);
  canvas.addEventListener("pointercancel", release);
  window.addEventListener("resize", fit);
  fit();

  return {
    getSamples: samples,
    destroy() {
      window.removeEventListener("resize", fit);
    },
  };
}

export function loadImageFile(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      URL.revokeObjectURL(url);
      resolve(image);
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("這張圖讀取失敗，請改用 JPG 或 PNG"));
    };
    image.src = url;
  });
}
