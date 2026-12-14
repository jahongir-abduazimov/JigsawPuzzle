// Canvas asosidagi jigsaw dvigateli: chizish, sudrash, ulanish, zoom
import { gridFor, makeShapes, mulberry32, piecePath, type Shapes } from "./shape";
import type { GameView, SavedGame } from "./storage";

export type EngineCallbacks = {
  onProgress?: (placed: number, total: number) => void;
  onMove?: (moves: number) => void;
  /** bo'lak birinchi marta surila boshlaganda (har bir sudrashda) */
  onStartMove?: () => void;
  onSnap?: (kind: "join" | "lock") => void;
  onComplete?: () => void;
  onChange?: () => void;
};

type Rect = { x: number; y: number; w: number; h: number };

// yuqori panel egallaydigan joy (tor ekranda panel ikki qatorga tushadi)
const topInset = (w: number) => (w < 640 ? 132 : 76);

export class PuzzleEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private hit: CanvasRenderingContext2D;
  private img: CanvasImageSource;
  private iw: number;
  private ih: number;
  private cb: EngineCallbacks;

  readonly key: string;
  readonly target: number;
  readonly cols: number;
  readonly rows: number;
  readonly n: number;
  private seed: number;
  private W = 1000;
  private H: number;
  private pw: number;
  private ph: number;
  private K: number;
  private pad: number;
  private shapes: Shapes;
  private paths: Path2D[] = [];
  private isEdge: boolean[] = [];

  private pos: [number, number][] = [];
  private group: number[] = [];
  private groups = new Map<number, number[]>();
  private locked = new Set<number>(); // guruh id
  private order: number[] = [];
  private area: Rect;
  moves = 0;

  // ko'rinish
  private s = 1;
  private ox = 0;
  private oy = 0;
  private dpr = 1;
  private cw = 0;
  private ch = 0;
  private bmpR = 0;
  private flat: HTMLCanvasElement[] = [];
  private shadow: HTMLCanvasElement[] = [];
  private rerenderTimer: ReturnType<typeof setTimeout> | null = null;

  ghost = false;
  edgesOnly = false;
  private dirty = true;
  private raf = 0;
  private destroyed = false;
  private completed = false;
  private revealAt = 0;

  // kiritish
  private pointers = new Map<number, { x: number; y: number }>();
  private drag: { g: number; lastX: number; lastY: number; moved: boolean } | null = null;
  private pinch: { dist: number; cx: number; cy: number } | null = null;
  private ro: ResizeObserver;

  constructor(
    canvas: HTMLCanvasElement,
    img: CanvasImageSource,
    imgW: number,
    imgH: number,
    key: string,
    target: number,
    saved: SavedGame | null,
    cb: EngineCallbacks,
  ) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d")!;
    const hc = document.createElement("canvas");
    hc.width = hc.height = 1;
    this.hit = hc.getContext("2d")!;
    this.img = img;
    this.iw = imgW;
    this.ih = imgH;
    this.cb = cb;
    this.key = key;
    this.target = target;
    this.H = (this.W * imgH) / imgW;

    const grid = saved ? { cols: saved.cols, rows: saved.rows } : gridFor(target, imgW / imgH);
    this.cols = grid.cols;
    this.rows = grid.rows;
    this.n = grid.cols * grid.rows;
    this.seed = saved?.seed ?? Math.floor(Math.random() * 2 ** 31);
    this.pw = this.W / this.cols;
    this.ph = this.H / this.rows;
    this.K = Math.min(this.pw, this.ph);
    this.pad = this.K * 0.5;
    this.shapes = makeShapes(grid, this.seed);
    for (let i = 0; i < this.n; i++) {
      const c = i % this.cols;
      const r = Math.floor(i / this.cols);
      this.paths.push(piecePath(this.shapes, c, r, this.pw, this.ph));
      this.isEdge.push(r === 0 || c === 0 || r === this.rows - 1 || c === this.cols - 1);
    }

    this.measure();

    if (saved && saved.pos.length === this.n) {
      this.area = saved.area;
      this.pos = saved.pos.map((p) => [p[0], p[1]]);
      this.group = saved.group.slice();
      for (let i = 0; i < this.n; i++) {
        const g = this.group[i];
        if (!this.groups.has(g)) this.groups.set(g, []);
        this.groups.get(g)!.push(i);
      }
      const lockedPieces = new Set(saved.locked);
      for (const [g, ps] of this.groups) if (lockedPieces.has(ps[0])) this.locked.add(g);
      this.order = saved.order.filter((g) => this.groups.has(g));
      for (const g of this.groups.keys()) if (!this.order.includes(g)) this.order.push(g);
      this.moves = saved.moves;
      this.completed = this.placed === this.n;
      if (this.completed) this.revealAt = 1;
    } else {
      this.area = this.computeArea();
      for (let i = 0; i < this.n; i++) {
        this.pos.push([0, 0]);
        this.group.push(i);
        this.groups.set(i, [i]);
        this.order.push(i);
      }
      this.scatter(Array.from({ length: this.n }, (_, i) => i));
    }

    this.fit();
    this.renderBitmaps();

    canvas.addEventListener("pointerdown", this.onDown);
    canvas.addEventListener("pointermove", this.onPointerMove);
    canvas.addEventListener("pointerup", this.onUp);
    canvas.addEventListener("pointercancel", this.onUp);
    canvas.addEventListener("wheel", this.onWheel, { passive: false });
    this.ro = new ResizeObserver(() => {
      // kuzatish boshlanganda ham bir marta chaqiriladi: o'lcham o'zgarmagan bo'lsa ko'rinishni buzmaymiz
      const r = this.canvas.parentElement!.getBoundingClientRect();
      if (Math.abs(r.width - this.cw) < 1 && Math.abs(r.height - this.ch) < 1) return;
      this.measure();
      this.fit();
      this.scheduleBitmaps(60);
    });
    this.ro.observe(canvas.parentElement ?? canvas);

    this.loop();
    queueMicrotask(() => this.emitProgress());
  }

  destroy() {
    this.destroyed = true;
    cancelAnimationFrame(this.raf);
    this.ro.disconnect();
    if (this.rerenderTimer) clearTimeout(this.rerenderTimer);
    const c = this.canvas;
    c.removeEventListener("pointerdown", this.onDown);
    c.removeEventListener("pointermove", this.onPointerMove);
    c.removeEventListener("pointerup", this.onUp);
    c.removeEventListener("pointercancel", this.onUp);
    c.removeEventListener("wheel", this.onWheel);
  }

  // ---------- holat ----------

  get placed() {
    let k = 0;
    for (const g of this.locked) k += this.groups.get(g)?.length ?? 0;
    return k;
  }

  snapshot(elapsed: number): SavedGame {
    const lockedPieces: number[] = [];
    for (const g of this.locked) lockedPieces.push(...(this.groups.get(g) ?? []));
    return {
      key: this.key,
      target: this.target,
      cols: this.cols,
      rows: this.rows,
      seed: this.seed,
      area: this.area,
      pos: this.pos.map((p) => [Math.round(p[0] * 100) / 100, Math.round(p[1] * 100) / 100]),
      group: this.group.slice(),
      locked: lockedPieces,
      order: this.order.slice(),
      elapsed,
      moves: this.moves,
      updatedAt: Date.now(),
      placed: this.placed,
      total: this.n,
    };
  }

  isComplete() {
    return this.placed === this.n;
  }

  setGhost(v: boolean) {
    this.ghost = v;
    this.dirty = true;
  }

  setEdgesOnly(v: boolean) {
    this.edgesOnly = v;
    this.dirty = true;
  }

  /** Bo'sh yotgan yakka bo'laklarni doska atrofiga qayta tarqatadi */
  rescatter() {
    const loose: number[] = [];
    for (const [g, ps] of this.groups) if (!this.locked.has(g) && ps.length === 1) loose.push(ps[0]);
    if (this.edgesOnly) {
      // chekka bo'laklar oldinroq joylashsin
      loose.sort((a, b) => Number(this.isEdge[b]) - Number(this.isEdge[a]));
      this.scatter(loose, true);
    } else this.scatter(loose);
    this.dirty = true;
    this.cb.onChange?.();
  }

  fit() {
    const top = topInset(this.cw);
    const m = 16;
    const s = Math.min((this.cw - m * 2) / this.area.w, (this.ch - top - m) / this.area.h);
    this.s = Math.max(0.05, s);
    this.ox = (this.cw - this.area.w * this.s) / 2 - this.area.x * this.s;
    this.oy = top + (this.ch - top - m - this.area.h * this.s) / 2 - this.area.y * this.s;
    this.dirty = true;
    this.scheduleBitmaps(0);
  }

  private fitScale() {
    return Math.min((this.cw - 32) / this.area.w, (this.ch - topInset(this.cw) - 16) / this.area.h);
  }

  /** joriy zoom va ko'rinish markazi (davom ettirish uchun saqlanadi) */
  getView(): GameView {
    const [cx, cy] = this.toWorld(this.cw / 2, (this.ch + topInset(this.cw)) / 2);
    return { z: this.s / this.fitScale(), cx, cy };
  }

  setView(v: GameView) {
    const s = this.fitScale() * Math.min(8, Math.max(0.5, v.z));
    this.s = s;
    this.ox = this.cw / 2 - v.cx * s;
    this.oy = (this.ch + topInset(this.cw)) / 2 - v.cy * s;
    if (v.z <= 1.001) this.fit();
    else this.clampView();
    this.dirty = true;
    this.scheduleBitmaps(0);
  }

  zoomBy(f: number) {
    this.zoomAt(this.cw / 2, this.ch / 2, f);
  }

  // ---------- joylashuv ----------

  private measure() {
    const r = this.canvas.parentElement!.getBoundingClientRect();
    this.dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    this.cw = Math.max(1, r.width);
    this.ch = Math.max(1, r.height);
    this.canvas.width = Math.round(this.cw * this.dpr);
    this.canvas.height = Math.round(this.ch * this.dpr);
    this.canvas.style.width = this.cw + "px";
    this.canvas.style.height = this.ch + "px";
    this.dirty = true;
  }

  private computeArea(): Rect {
    const { W, H } = this;
    const va = this.cw / Math.max(1, this.ch - topInset(this.cw));
    // doska ekranning kattaroq qismini egallaydi, bo'laklar uning atrofida zichroq turadi
    const need = 2.6 * W * H;
    let AH = Math.max(H * 1.3, Math.sqrt(need / va));
    let AW = AH * va;
    if (AW < W * 1.3) {
      AW = W * 1.3;
      AH = Math.max(AH, AW / va);
    }
    return { x: -(AW - W) / 2, y: -(AH - H) / 2, w: AW, h: AH };
  }

  private scatter(pieces: number[], keepOrder = false) {
    const rnd = mulberry32(Math.floor(Math.random() * 1e9));
    const { pw, ph, K } = this;
    const gap = K * 0.32;
    let area = this.area;
    let slots: [number, number][] = [];
    for (let attempt = 0; attempt < 12; attempt++) {
      slots = [];
      const sx = pw + gap * 1.05;
      const sy = ph + gap * 1.05;
      const nx = Math.floor((area.w - gap) / sx);
      const ny = Math.floor((area.h - gap) / sy);
      const offX = area.x + (area.w - nx * sx) / 2 + gap * 0.8;
      const offY = area.y + (area.h - ny * sy) / 2 + gap * 0.8;
      for (let j = 0; j < ny; j++)
        for (let i = 0; i < nx; i++) {
          const x = offX + i * sx;
          const y = offY + j * sy;
          const overlaps =
            x + pw + gap > -gap * 0.5 && x - gap < this.W + gap * 0.5 && y + ph + gap > -gap * 0.5 && y - gap < this.H + gap * 0.5;
          if (!overlaps) slots.push([x, y]);
        }
      if (slots.length >= pieces.length) break;
      area = { x: area.x - area.w * 0.05, y: area.y - area.h * 0.05, w: area.w * 1.1, h: area.h * 1.1 };
    }
    this.area = area;
    // tasodifiy aralashtirish
    for (let i = slots.length - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      [slots[i], slots[j]] = [slots[j], slots[i]];
    }
    if (keepOrder) {
      // doskaga yaqin slotlarni oldinga
      const cx = this.W / 2, cy = this.H / 2;
      slots.sort((a, b) => Math.hypot(a[0] - cx, a[1] - cy) - Math.hypot(b[0] - cx, b[1] - cy));
    }
    const list = keepOrder ? pieces : pieces.slice().sort(() => rnd() - 0.5);
    list.forEach((p, i) => {
      const sl = slots[i % Math.max(1, slots.length)] ?? [area.x, area.y];
      const j = gap * 0.35;
      this.pos[p] = [sl[0] + (rnd() * 2 - 1) * j, sl[1] + (rnd() * 2 - 1) * j];
    });
  }

  // ---------- bitmaplar ----------

  private scheduleBitmaps(delay: number) {
    if (this.rerenderTimer) clearTimeout(this.rerenderTimer);
    this.rerenderTimer = setTimeout(() => this.renderBitmaps(), delay);
  }

  private renderBitmaps() {
    if (this.destroyed) return;
    const R = this.s * this.dpr;
    if (Math.abs(R - this.bmpR) < 1e-6 && this.flat.length === this.n) return;
    this.bmpR = R;
    const { pw, ph, pad, K, W, H, iw, ih } = this;
    const bw = Math.ceil((pw + pad * 2) * R);
    const bh = Math.ceil((ph + pad * 2) * R);
    const kx = iw / W;
    const ky = ih / H;
    const lw = Math.max(K * 0.014, 0.8 / R);
    for (let i = 0; i < this.n; i++) {
      const c = i % this.cols;
      const r = Math.floor(i / this.cols);
      const path = this.paths[i];

      const f = this.flat[i] ?? document.createElement("canvas");
      f.width = bw;
      f.height = bh;
      const fc = f.getContext("2d")!;
      fc.setTransform(R, 0, 0, R, pad * R, pad * R);
      fc.save();
      fc.clip(path);
      // rasmning shu bo'lakka tegishli qismi
      const wx0 = Math.max(0, c * pw - pad);
      const wy0 = Math.max(0, r * ph - pad);
      const wx1 = Math.min(W, (c + 1) * pw + pad);
      const wy1 = Math.min(H, (r + 1) * ph + pad);
      fc.drawImage(
        this.img,
        wx0 * kx, wy0 * ky, (wx1 - wx0) * kx, (wy1 - wy0) * ky,
        wx0 - c * pw, wy0 - r * ph, wx1 - wx0, wy1 - wy0,
      );
      // bo'rtma effekt
      fc.lineWidth = lw * 2;
      fc.save();
      fc.translate(lw * 0.7, lw * 0.7);
      fc.strokeStyle = "rgba(255,255,255,0.16)";
      fc.stroke(path);
      fc.restore();
      fc.save();
      fc.translate(-lw * 0.7, -lw * 0.7);
      fc.strokeStyle = "rgba(0,0,0,0.14)";
      fc.stroke(path);
      fc.restore();
      fc.restore();
      fc.lineWidth = Math.max(0.5 / R, K * 0.004);
      fc.strokeStyle = "rgba(0,0,0,0.12)";
      fc.stroke(path);
      this.flat[i] = f;

      const sh = this.shadow[i] ?? document.createElement("canvas");
      sh.width = bw;
      sh.height = bh;
      const sc = sh.getContext("2d")!;
      sc.setTransform(R, 0, 0, R, pad * R, pad * R);
      sc.shadowColor = "rgba(0,0,0,0.45)";
      sc.shadowBlur = K * 0.09 * R;
      sc.shadowOffsetX = K * 0.025 * R;
      sc.shadowOffsetY = K * 0.045 * R;
      sc.fillStyle = "rgba(0,0,0,0.6)";
      sc.fill(path);
      this.shadow[i] = sh;
    }
    this.dirty = true;
  }

  // ---------- chizish ----------

  private loop = () => {
    if (this.destroyed) return;
    if (this.dirty) {
      this.dirty = false;
      this.draw();
    }
    this.raf = requestAnimationFrame(this.loop);
  };

  private hidden(g: number) {
    if (!this.edgesOnly || this.locked.has(g)) return false;
    return !this.groups.get(g)!.some((p) => this.isEdge[p]);
  }

  private draw() {
    const { ctx, dpr, s, ox, oy, W, H, pad } = this;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);

    // doska
    ctx.setTransform(dpr * s, 0, 0, dpr * s, dpr * ox, dpr * oy);
    const r = Math.min(W, H) * 0.012;
    ctx.fillStyle = "rgba(0,0,0,0.22)";
    ctx.beginPath();
    ctx.roundRect(-r, -r, W + 2 * r, H + 2 * r, r * 1.5);
    ctx.fill();
    if (this.ghost) {
      ctx.globalAlpha = 0.22;
      ctx.drawImage(this.img, 0, 0, W, H);
      ctx.globalAlpha = 1;
    }
    ctx.lineWidth = 1.5 / s;
    ctx.strokeStyle = "rgba(255,255,255,0.16)";
    ctx.stroke();

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const k = s / this.bmpR; // bitmap piksel -> ekran (CSS px)
    const drawPiece = (i: number, bmp: HTMLCanvasElement, lift = 0) => {
      const [x, y] = this.pos[i];
      const sx = (x - pad + lift) * s + ox;
      const sy = (y - pad + lift) * s + oy;
      ctx.drawImage(bmp, sx, sy, bmp.width * k, bmp.height * k);
    };

    for (const g of this.order) {
      if (!this.locked.has(g)) continue;
      for (const p of this.groups.get(g)!) drawPiece(p, this.flat[p]);
    }
    for (const g of this.order) {
      if (this.locked.has(g) || this.hidden(g)) continue;
      const ps = this.groups.get(g)!;
      const lift = this.drag?.g === g ? this.K * 0.05 : 0;
      for (const p of ps) drawPiece(p, this.shadow[p], lift);
      for (const p of ps) drawPiece(p, this.flat[p]);
    }

    // yakunda butun rasm silliq paydo bo'ladi
    if (this.revealAt) {
      const t = Math.min(1, (performance.now() - this.revealAt) / 1400);
      const a = t * t * (3 - 2 * t);
      ctx.setTransform(dpr * s, 0, 0, dpr * s, dpr * ox, dpr * oy);
      ctx.globalAlpha = a;
      ctx.drawImage(this.img, 0, 0, W, H);
      ctx.globalAlpha = 1;
      if (t < 1) this.dirty = true;
    }
  }

  // ---------- kiritish ----------

  private toWorld(x: number, y: number): [number, number] {
    return [(x - this.ox) / this.s, (y - this.oy) / this.s];
  }

  private local(e: PointerEvent | WheelEvent) {
    const r = this.canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  private pick(sx: number, sy: number): number | null {
    const [wx, wy] = this.toWorld(sx, sy);
    const { pad, pw, ph } = this;
    for (let k = this.order.length - 1; k >= 0; k--) {
      const g = this.order[k];
      if (this.locked.has(g) || this.hidden(g)) continue;
      const ps = this.groups.get(g)!;
      for (let j = ps.length - 1; j >= 0; j--) {
        const p = ps[j];
        const lx = wx - this.pos[p][0];
        const ly = wy - this.pos[p][1];
        if (lx < -pad || ly < -pad || lx > pw + pad || ly > ph + pad) continue;
        if (this.hit.isPointInPath(this.paths[p], lx, ly)) return g;
      }
    }
    return null;
  }

  private onDown = (e: PointerEvent) => {
    const p = this.local(e);
    try {
      this.canvas.setPointerCapture(e.pointerId);
    } catch {}
    this.pointers.set(e.pointerId, p);
    if (this.pointers.size === 2) {
      if (this.drag) this.endDrag();
      const [a, b] = [...this.pointers.values()];
      this.pinch = { dist: Math.hypot(a.x - b.x, a.y - b.y), cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2 };
      return;
    }
    if (this.pointers.size > 2) return;
    const g = this.completed ? null : this.pick(p.x, p.y);
    if (g !== null) {
      this.drag = { g, lastX: p.x, lastY: p.y, moved: false };
      this.order = this.order.filter((x) => x !== g);
      this.order.push(g);
      this.canvas.style.cursor = "grabbing";
      this.dirty = true;
    }
  };

  private onPointerMove = (e: PointerEvent) => {
    const p = this.local(e);
    if (this.pointers.has(e.pointerId)) this.pointers.set(e.pointerId, p);

    if (this.pinch && this.pointers.size >= 2) {
      const [a, b] = [...this.pointers.values()];
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      const cx = (a.x + b.x) / 2;
      const cy = (a.y + b.y) / 2;
      this.ox += cx - this.pinch.cx;
      this.oy += cy - this.pinch.cy;
      this.zoomAt(cx, cy, dist / this.pinch.dist);
      this.pinch = { dist, cx, cy };
      return;
    }
    if (this.drag) {
      const dx = (p.x - this.drag.lastX) / this.s;
      const dy = (p.y - this.drag.lastY) / this.s;
      this.drag.lastX = p.x;
      this.drag.lastY = p.y;
      if ((dx || dy) && !this.drag.moved) {
        this.drag.moved = true;
        this.cb.onStartMove?.();
      }
      this.moveGroup(this.drag.g, dx, dy, true);
      this.dirty = true;
      return;
    }
    if (e.pointerType === "mouse") {
      this.canvas.style.cursor = this.pick(p.x, p.y) !== null ? "grab" : "default";
    }
  };

  private onUp = (e: PointerEvent) => {
    this.pointers.delete(e.pointerId);
    if (this.pointers.size < 2) this.pinch = null;
    if (this.drag) this.endDrag();
    if (this.pointers.size === 0) this.canvas.style.cursor = "default";
  };

  private onWheel = (e: WheelEvent) => {
    e.preventDefault();
    const p = this.local(e);
    // faqat zoom; gorizontal aylantirish ekranni surmaydi
    if (e.ctrlKey || Math.abs(e.deltaY) >= Math.abs(e.deltaX)) {
      this.zoomAt(p.x, p.y, Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015)));
    }
  };

  private zoomAt(x: number, y: number, f: number) {
    const fitS = this.fitScale();
    const ns = Math.min(fitS * 8, Math.max(fitS, this.s * f));
    if (ns <= fitS * 1.001) {
      // eng kichik zoom = ekranga moslangan holat
      this.fit();
      return;
    }
    const [wx, wy] = this.toWorld(x, y);
    this.s = ns;
    this.ox = x - wx * ns;
    this.oy = y - wy * ns;
    this.clampView();
    this.dirty = true;
    this.scheduleBitmaps(140);
  }

  /** zoom qilinganda ko'rinish o'yin maydonidan chiqib ketmasin */
  private clampView() {
    const top = topInset(this.cw);
    const a = this.area, s = this.s;
    const clamp = (o: number, lo: number, hi: number) => (lo > hi ? (lo + hi) / 2 : Math.min(hi, Math.max(lo, o)));
    this.ox = clamp(this.ox, this.cw - 16 - (a.x + a.w) * s, 16 - a.x * s);
    this.oy = clamp(this.oy, this.ch - 16 - (a.y + a.h) * s, top - a.y * s);
  }

  private moveGroup(g: number, dx: number, dy: number, clamp = false) {
    const ps = this.groups.get(g)!;
    if (clamp) {
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const p of ps) {
        x0 = Math.min(x0, this.pos[p][0]);
        y0 = Math.min(y0, this.pos[p][1]);
        x1 = Math.max(x1, this.pos[p][0] + this.pw);
        y1 = Math.max(y1, this.pos[p][1] + this.ph);
      }
      const a = this.area;
      const m = this.K * 0.5;
      dx = Math.min(Math.max(dx, a.x - m - x0), a.x + a.w + m - x1);
      dy = Math.min(Math.max(dy, a.y - m - y0), a.y + a.h + m - y1);
    }
    for (const p of ps) {
      this.pos[p][0] += dx;
      this.pos[p][1] += dy;
    }
  }

  private merge(a: number, b: number): number {
    const keep = this.locked.has(b) ? b : a;
    const drop = keep === a ? b : a;
    const ps = this.groups.get(drop)!;
    for (const p of ps) this.group[p] = keep;
    this.groups.get(keep)!.push(...ps);
    this.groups.delete(drop);
    this.locked.delete(drop);
    this.order = this.order.filter((x) => x !== drop);
    return keep;
  }

  private endDrag() {
    const d = this.drag!;
    this.drag = null;
    this.canvas.style.cursor = "default";
    this.dirty = true;
    if (!d.moved) return;
    this.moves++;
    this.cb.onMove?.(this.moves);

    let g = d.g;
    const tol = Math.max(this.K * 0.24, 14 / this.s);
    let joined = false;
    let lockedNow = false;
    const dirs = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ];
    let changed = true;
    while (changed && !this.locked.has(g)) {
      changed = false;
      outer: for (const p of this.groups.get(g)!) {
        const c = p % this.cols;
        const r = Math.floor(p / this.cols);
        for (const [dc, dr] of dirs) {
          const nc = c + dc, nr = r + dr;
          if (nc < 0 || nr < 0 || nc >= this.cols || nr >= this.rows) continue;
          const q = nr * this.cols + nc;
          const gq = this.group[q];
          if (gq === g || this.hidden(gq)) continue;
          const ex = this.pos[p][0] + dc * this.pw;
          const ey = this.pos[p][1] + dr * this.ph;
          const ddx = this.pos[q][0] - ex;
          const ddy = this.pos[q][1] - ey;
          if (Math.hypot(ddx, ddy) < tol) {
            this.moveGroup(g, ddx, ddy);
            if (this.locked.has(gq)) lockedNow = true;
            g = this.merge(g, gq);
            joined = true;
            changed = true;
            break outer;
          }
        }
      }
    }
    if (!this.locked.has(g)) {
      const p = this.groups.get(g)![0];
      const c = p % this.cols;
      const r = Math.floor(p / this.cols);
      const ddx = c * this.pw - this.pos[p][0];
      const ddy = r * this.ph - this.pos[p][1];
      if (Math.hypot(ddx, ddy) < tol) {
        this.moveGroup(g, ddx, ddy);
        this.locked.add(g);
        lockedNow = true;
      }
    }
    if (lockedNow) this.cb.onSnap?.("lock");
    else if (joined) this.cb.onSnap?.("join");
    if (lockedNow) this.emitProgress();
    this.cb.onChange?.();
    if (this.placed === this.n && !this.completed) {
      this.completed = true;
      this.ghost = false;
      this.revealAt = performance.now();
      this.cb.onComplete?.();
    }
  }

  /** Sinov uchun: bo'lakning ekrandagi markazi va to'g'ri joyining markazi */
  debugTargets(i: number) {
    const c = i % this.cols, r = Math.floor(i / this.cols);
    const toS = (x: number, y: number) => [(x + this.pw / 2) * this.s + this.ox, (y + this.ph / 2) * this.s + this.oy];
    return { from: toS(this.pos[i][0], this.pos[i][1]), to: toS(c * this.pw, r * this.ph) };
  }

  private emitProgress() {
    this.cb.onProgress?.(this.placed, this.n);
  }
}
