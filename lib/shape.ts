// Jigsaw bo'laklarining shakllarini yaratish

export function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type EdgeParams = { s: number; a: number; b: number; c: number; d: number; e: number; t: number };

export type Grid = { cols: number; rows: number };

/** Kerakli bo'laklar soni va rasm nisbatiga qarab panjara tanlaydi */
export function gridFor(target: number, aspect: number): Grid {
  let best: Grid = { cols: 1, rows: 1 };
  let bestScore = Infinity;
  for (let cols = 2; cols <= 40; cols++) {
    for (let rows = 2; rows <= 40; rows++) {
      const pieceAspect = aspect / cols / (1 / rows);
      const countErr = Math.abs(cols * rows - target) / target;
      const shapeErr = Math.abs(Math.log(pieceAspect));
      const score = countErr * 3 + shapeErr;
      if (score < bestScore) {
        bestScore = score;
        best = { cols, rows };
      }
    }
  }
  return best;
}

export type Shapes = {
  horiz: (EdgeParams | null)[][]; // [row 0..rows][col]
  vert: (EdgeParams | null)[][]; // [row][col 0..cols]
};

export function makeShapes(grid: Grid, seed: number): Shapes {
  const rnd = mulberry32(seed);
  const j = 0.04;
  const u = () => (rnd() * 2 - 1) * j;
  const mk = (): EdgeParams => ({
    s: rnd() < 0.5 ? 1 : -1,
    a: u(),
    b: u(),
    c: u(),
    d: u(),
    e: u(),
    t: 0.09 + rnd() * 0.025,
  });
  const horiz: (EdgeParams | null)[][] = [];
  for (let r = 0; r <= grid.rows; r++) {
    horiz.push([]);
    for (let c = 0; c < grid.cols; c++) horiz[r].push(r === 0 || r === grid.rows ? null : mk());
  }
  const vert: (EdgeParams | null)[][] = [];
  for (let r = 0; r < grid.rows; r++) {
    vert.push([]);
    for (let c = 0; c <= grid.cols; c++) vert[r].push(c === 0 || c === grid.cols ? null : mk());
  }
  return { horiz, vert };
}

function edgePoints(p: EdgeParams): [number, number][] {
  const { a, b, c, d, e, t } = p;
  return [
    [0, 0],
    [0.2, a],
    [0.5 + b + d, -t + c],
    [0.5 - t + b, t + c],
    [0.5 - 2 * t + b - d, 3 * t + c],
    [0.5 + 2 * t + b - d, 3 * t + c],
    [0.5 + t + b, t + c],
    [0.5 + b + d, -t + c],
    [0.8, e],
    [1, 0],
  ];
}

/**
 * Bo'lak konturi (bo'lakning chap-yuqori burchagi = 0,0).
 * Qo'shni bo'laklar bir xil chegarani ishlatadi, shuning uchun aniq mos tushadi.
 */
export function piecePath(shapes: Shapes, col: number, row: number, pw: number, ph: number): Path2D {
  const K = Math.min(pw, ph);
  const ox = col * pw;
  const oy = row * ph;
  const path = new Path2D();
  path.moveTo(0, 0);

  const edge = (
    params: EdgeParams | null,
    ax: number, ay: number, bx: number, by: number,
    nx: number, ny: number,
    reverse: boolean,
  ) => {
    if (!params) {
      const [ex, ey] = reverse ? [ax, ay] : [bx, by];
      path.lineTo(ex - ox, ey - oy);
      return;
    }
    let pts = edgePoints(params).map(([uu, vv]) => {
      const v = vv * params.s * K;
      return [ax + (bx - ax) * uu + nx * v - ox, ay + (by - ay) * uu + ny * v - oy] as [number, number];
    });
    if (reverse) pts = pts.reverse();
    for (let i = 1; i < pts.length; i += 3) {
      path.bezierCurveTo(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1], pts[i + 2][0], pts[i + 2][1]);
    }
  };

  const x0 = col * pw, x1 = (col + 1) * pw, y0 = row * ph, y1 = (row + 1) * ph;
  // yuqori: chapdan o'ngga
  edge(shapes.horiz[row][col], x0, y0, x1, y0, 0, 1, false);
  // o'ng: yuqoridan pastga
  edge(shapes.vert[row][col + 1], x1, y0, x1, y1, 1, 0, false);
  // past: o'ngdan chapga (chegara chapdan o'ngga aniqlangan)
  edge(shapes.horiz[row + 1][col], x0, y1, x1, y1, 0, 1, true);
  // chap: pastdan yuqoriga
  edge(shapes.vert[row][col], x0, y0, x0, y1, 1, 0, true);
  path.closePath();
  return path;
}

/** Barcha ichki kesish chiziqlarini SVG path sifatida (rasm o'lchami W×H koordinatalarda) */
export function cutLinesSvg(shapes: Shapes, grid: Grid, W: number, H: number): string {
  const pw = W / grid.cols;
  const ph = H / grid.rows;
  const K = Math.min(pw, ph);
  const f = (n: number) => n.toFixed(1);
  let d = "";
  const edge = (p: EdgeParams, ax: number, ay: number, bx: number, by: number, nx: number, ny: number) => {
    const pts = edgePoints(p).map(([u, v]) => [ax + (bx - ax) * u + nx * v * p.s * K, ay + (by - ay) * u + ny * v * p.s * K]);
    d += `M${f(pts[0][0])} ${f(pts[0][1])}`;
    for (let i = 1; i < pts.length; i += 3)
      d += `C${f(pts[i][0])} ${f(pts[i][1])} ${f(pts[i + 1][0])} ${f(pts[i + 1][1])} ${f(pts[i + 2][0])} ${f(pts[i + 2][1])}`;
  };
  for (let r = 1; r < grid.rows; r++)
    for (let c = 0; c < grid.cols; c++) edge(shapes.horiz[r][c]!, c * pw, r * ph, (c + 1) * pw, r * ph, 0, 1);
  for (let r = 0; r < grid.rows; r++)
    for (let c = 1; c < grid.cols; c++) edge(shapes.vert[r][c]!, c * pw, r * ph, c * pw, (r + 1) * ph, 1, 0);
  return d;
}
