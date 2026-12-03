import { moveAnimation } from "./cube.js";

const NORMAL = {
  U: [0, 1, 0],
  D: [0, -1, 0],
  F: [0, 0, 1],
  B: [0, 0, -1],
  R: [1, 0, 0],
  L: [-1, 0, 0],
};

const PRESET = {
  U: { yaw: -0.55, pitch: 1.05 },
  D: { yaw: -0.55, pitch: -0.95 },
  F: { yaw: -0.62, pitch: 0.38 },
  B: { yaw: 2.52, pitch: 0.38 },
  R: { yaw: -1.2, pitch: 0.42 },
  L: { yaw: 0.05, pitch: 0.42 },
};

function add(a, b) {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}

function scale(v, s) {
  return [v[0] * s, v[1] * s, v[2] * s];
}

function cross(a, b) {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

function dot(a, b) {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function normalize(v) {
  const length = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / length, v[1] / length, v[2] / length];
}

function rotate(point, axis, angle) {
  const [x, y, z] = point;
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  if (axis === "x") return [x, y * c - z * s, y * s + z * c];
  if (axis === "y") return [x * c + z * s, y, -x * s + z * c];
  return [x * c - y * s, x * s + y * c, z];
}

function smooth(t) {
  return t * t * (3 - 2 * t);
}

function shade(rgb, light) {
  const amount = 0.74 + 0.26 * light;
  return `rgb(${rgb.map((channel) => Math.round(Math.min(255, channel * amount))).join(",")})`;
}

export class CubeView {
  constructor(canvas, { idle = false } = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.idle = idle;
    this.yaw = -0.62;
    this.pitch = 0.4;
    this.targetYaw = this.yaw;
    this.targetPitch = this.pitch;
    this.cube = null;
    this.palette = null;
    this.highlight = null;
    this.anim = null;
    this.active = false;
    this.dragging = false;
    this.pointer = null;
    this.onPointerDown = (event) => this.down(event);
    this.onPointerMove = (event) => this.move(event);
    this.onPointerUp = (event) => this.up(event);
    canvas.addEventListener("pointerdown", this.onPointerDown);
    window.addEventListener("pointermove", this.onPointerMove);
    window.addEventListener("pointerup", this.onPointerUp);
    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(canvas);
    this.resize();
  }

  setActive(active) {
    this.active = active;
    if (active) this.frame();
  }

  setCube(cube) {
    this.cube = cube;
  }

  setPalette(palette) {
    this.palette = palette;
  }

  setMove(move) {
    this.pendingMove = move || null;
    this.highlight = move ? move[0] : null;
    if (this.highlight) this.nudge(this.highlight);
  }

  nudge(face) {
    const preset = PRESET[face];
    if (!preset || this.dragging) return;
    const normal = this.viewOf(NORMAL[face], 0, 0);
    if (normal[2] < 0.25) {
      this.targetYaw = preset.yaw;
      this.targetPitch = preset.pitch;
    }
  }

  resize() {
    const rect = this.canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = Math.max(1, Math.round(rect.width * dpr));
    const height = Math.max(1, Math.round(rect.height * dpr));
    if (this.canvas.width !== width || this.canvas.height !== height) {
      this.canvas.width = width;
      this.canvas.height = height;
    }
  }

  animateMove(move, duration = 420) {
    this.cancel();
    return new Promise((resolve) => {
      this.anim = {
        move,
        spec: moveAnimation(move),
        t0: performance.now(),
        duration,
        resolve,
      };
    });
  }

  cancel() {
    if (!this.anim) return;
    const resolve = this.anim.resolve;
    this.anim = null;
    resolve(false);
  }

  frame() {
    if (!this.active) return;
    const now = performance.now();
    if (!this.dragging) {
      this.yaw += (this.targetYaw - this.yaw) * 0.08;
      this.pitch += (this.targetPitch - this.pitch) * 0.08;
      if (this.idle && !this.anim) this.targetYaw += 0.004;
    }
    if (this.anim) {
      const progress = Math.min(1, (now - this.anim.t0) / this.anim.duration);
      this.anim.progress = smooth(progress);
      if (progress >= 1) {
        this.draw(1);
        const resolve = this.anim.resolve;
        this.anim = null;
        resolve(true);
        this.raf = requestAnimationFrame(() => this.frame());
        return;
      }
    }
    this.draw(this.anim ? this.anim.progress : 0);
    this.raf = requestAnimationFrame(() => this.frame());
  }

  viewOf(point, yaw = this.yaw, pitch = this.pitch) {
    const cy = Math.cos(yaw);
    const sy = Math.sin(yaw);
    const x1 = point[0] * cy + point[2] * sy;
    const z1 = -point[0] * sy + point[2] * cy;
    const cp = Math.cos(pitch);
    const sp = Math.sin(pitch);
    return [x1, point[1] * cp - z1 * sp, point[1] * sp + z1 * cp];
  }

  project(point) {
    const rect = this.canvas.getBoundingClientRect();
    const dpr = this.canvas.width / Math.max(rect.width, 1);
    const viewed = this.viewOf(point);
    const scale = Math.min(rect.width, rect.height) * 0.2 * dpr;
    const perspective = 4.6 / (5.5 - viewed[2]);
    return {
      x: this.canvas.width / 2 + viewed[0] * perspective * scale,
      y: this.canvas.height / 2 - viewed[1] * perspective * scale + rect.height * 0.02 * dpr,
      z: viewed[2],
      view: viewed,
    };
  }

  draw(progress = 0) {
    if (!this.cube || !this.palette) return;
    const ctx = this.ctx;
    const width = this.canvas.width;
    const height = this.canvas.height;
    ctx.clearRect(0, 0, width, height);
    const sky = ctx.createRadialGradient(width * 0.5, height * 0.42, 20, width * 0.5, height * 0.5, width * 0.7);
    sky.addColorStop(0, "#3a3128");
    sky.addColorStop(1, "#120f0c");
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, width, height);

    const spec = this.anim ? this.anim.spec : null;
    const angle = spec ? spec.angle * progress : 0;
    const quads = [];
    const gap = 1.045;
    const half = 0.47;

    for (const cubie of this.cube.cubies) {
      let center = [cubie.x * gap, cubie.y * gap, cubie.z * gap];
      const spinning =
        spec &&
        ((spec.axis === "x" && cubie.x === spec.layer) ||
          (spec.axis === "y" && cubie.y === spec.layer) ||
          (spec.axis === "z" && cubie.z === spec.layer));
      if (spinning) center = rotate(center, spec.axis, angle);
      for (const [face, color] of Object.entries(cubie.c)) {
        let normal = NORMAL[face].slice();
        if (spinning) normal = rotate(normal, spec.axis, angle);
        const viewNormal = this.viewOf(normal);
        if (viewNormal[2] <= 0.02) continue;
        const light = Math.max(0, dot(normalize(viewNormal), normalize([-0.25, 0.85, 0.55])));
        const [u, v] = this.basis(normal);
        const faceCenter = add(center, scale(normal, half));
        const push = (amount) => {
          const corner = (su, sv) =>
            this.project(add(faceCenter, add(scale(u, half * amount * su), scale(v, half * amount * sv))));
          return [corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1)];
        };
        quads.push({
          z: this.project(faceCenter).z,
          plastic: push(1),
          sticker: push(0.82),
          color: this.palette[color] || [180, 180, 180],
          light,
          hot: this.highlight === face && !spinning,
        });
      }
    }
    quads.sort((a, b) => a.z - b.z);
    for (const quad of quads) {
      this.paint(quad.plastic, "#14110e");
      this.paint(quad.sticker, shade(quad.color, quad.light));
      if (quad.hot) this.stroke(quad.sticker, "rgba(255,214,120,0.95)", 4);
    }
    this.drawFloor();
    const token = this.anim ? this.anim.move : this.pendingMove;
    if (token) this.drawArrow(token);
  }

  basis(normal) {
    const helper = Math.abs(normal[1]) > 0.85 ? [1, 0, 0] : [0, 1, 0];
    const u = normalize(cross(helper, normal));
    const v = cross(normal, u);
    return [u, v];
  }

  paint(points, color) {
    const ctx = this.ctx;
    ctx.beginPath();
    ctx.moveTo(points[0].x, points[0].y);
    for (let i = 1; i < points.length; i++) ctx.lineTo(points[i].x, points[i].y);
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
  }

  stroke(points, color, width) {
    const ctx = this.ctx;
    const dpr = this.canvas.width / Math.max(this.canvas.getBoundingClientRect().width, 1);
    ctx.beginPath();
    ctx.moveTo(points[0].x, points[0].y);
    for (let i = 1; i < points.length; i++) ctx.lineTo(points[i].x, points[i].y);
    ctx.closePath();
    ctx.strokeStyle = color;
    ctx.lineWidth = width * dpr;
    ctx.stroke();
  }

  drawFloor() {
    const ctx = this.ctx;
    const center = this.project([0, -1.7, 0]);
    const dpr = this.canvas.width / Math.max(this.canvas.getBoundingClientRect().width, 1);
    ctx.save();
    ctx.translate(center.x, center.y);
    ctx.scale(1, 0.28);
    ctx.beginPath();
    ctx.arc(0, 0, 150 * dpr, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(0,0,0,0.28)";
    ctx.fill();
    ctx.restore();
  }

  drawArrow(move) {
    const face = move[0];
    const spec = moveAnimation(move);
    const normal = this.viewOf(NORMAL[face]);
    if (normal[2] < 0.12) return;
    const [u] = this.basis(NORMAL[face]);
    const start = add(scale(NORMAL[face], 1.18), scale(u, 0.62));
    const sweep = spec.angle * (move.endsWith("2") ? 0.72 : 0.78);
    const points = [];
    for (let i = 0; i <= 16; i++) points.push(this.project(rotate(start, spec.axis, (sweep * i) / 16)));
    const ctx = this.ctx;
    const dpr = this.canvas.width / Math.max(this.canvas.getBoundingClientRect().width, 1);
    ctx.beginPath();
    ctx.moveTo(points[0].x, points[0].y);
    for (let i = 1; i < points.length; i++) ctx.lineTo(points[i].x, points[i].y);
    ctx.strokeStyle = "#ffd56a";
    ctx.lineWidth = 4 * dpr;
    ctx.lineCap = "round";
    ctx.stroke();
    const end = points[points.length - 1];
    const prev = points[points.length - 3];
    const angle = Math.atan2(end.y - prev.y, end.x - prev.x);
    ctx.beginPath();
    ctx.moveTo(end.x, end.y);
    ctx.lineTo(end.x - Math.cos(angle - 0.45) * 14 * dpr, end.y - Math.sin(angle - 0.45) * 14 * dpr);
    ctx.lineTo(end.x - Math.cos(angle + 0.45) * 14 * dpr, end.y - Math.sin(angle + 0.45) * 14 * dpr);
    ctx.closePath();
    ctx.fillStyle = "#ffd56a";
    ctx.fill();
  }

  down(event) {
    if (!this.active) return;
    this.dragging = true;
    this.pointer = { id: event.pointerId, x: event.clientX, y: event.clientY };
  }

  move(event) {
    if (!this.dragging || !this.pointer || event.pointerId !== this.pointer.id) return;
    const dx = event.clientX - this.pointer.x;
    const dy = event.clientY - this.pointer.y;
    this.pointer.x = event.clientX;
    this.pointer.y = event.clientY;
    this.yaw += dx * 0.01;
    this.pitch = Math.max(-1.25, Math.min(1.25, this.pitch + dy * 0.01));
    this.targetYaw = this.yaw;
    this.targetPitch = this.pitch;
  }

  up(event) {
    if (this.pointer && event.pointerId === this.pointer.id) this.dragging = false;
  }

  destroy() {
    this.active = false;
    cancelAnimationFrame(this.raf);
    this.observer.disconnect();
    this.canvas.removeEventListener("pointerdown", this.onPointerDown);
    window.removeEventListener("pointermove", this.onPointerMove);
    window.removeEventListener("pointerup", this.onPointerUp);
  }
}
