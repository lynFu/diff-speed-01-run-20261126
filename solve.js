// A faster drop-in for makefun-diff 1.0.0 (diff-speed-01-run-20261126).
//
// run(input) returns byte-for-byte what makefun-diff 1.0.0's diffPatch returns
// for { old, new }: the same line splitting (cut after every "\n", a "\r" is part
// of its line, a last line without "\n" is a line too), the same common
// prefix/suffix trim, the same Myers greedy search (furthest point per diagonal,
// deletion preferred over insertion on ties, no edge pruning), and the same hunk
// format (3 context lines, hunks merged within 6 lines, "%" after a line with no
// trailing newline).
//
// Speed comes from doing the same search without per-path objects: the furthest
// X of every diagonal at every depth is kept in one reusable flat typed array
// (Uint16 when the texts fit, else Int32) and the edit script is recovered by
// backtracking with the identical tie-break, so the path is exactly the
// reference's. Line comparisons in the snakes go through a cheap filter hash
// (first 8 code units + length); hash-equal lines are always verified against
// the real strings, so the hash can never change the answer.

const DEAD32 = 1000000000;
const DEAD16 = 65535;
let flat32 = new Int32Array(1 << 20);
let flat32Cap = 1 << 20;
let flat16 = new Uint16Array(1 << 20);
let flat16Cap = 1 << 20;
function ensureFlat32(need) {
  if (need <= flat32Cap) return flat32;
  let nc = flat32Cap;
  while (nc < need) nc *= 2;
  const nf = new Int32Array(nc);
  nf.set(flat32);
  flat32 = nf;
  flat32Cap = nc;
  return flat32;
}
function ensureFlat16(need) {
  if (need <= flat16Cap) return flat16;
  let nc = flat16Cap;
  while (nc < need) nc *= 2;
  const nf = new Uint16Array(nc);
  nf.set(flat16);
  flat16 = nf;
  flat16Cap = nc;
  return flat16;
}
function hashLines(parts, n) {
  // Filter hash: first 8 code units + length. Equal lines hash equal; hash-equal
  // lines are verified against the real strings, so this stays exact.
  const h = new Int32Array(n);
  for (let i = 0; i < n; i++) {
    const s = parts[i];
    const L = s.length;
    let x = Math.imul(L + 1, 2654435761);
    const m = L < 8 ? L : 8;
    for (let j = 0; j < m; j++) {
      x = (Math.imul(x, 33) ^ s.charCodeAt(j)) | 0;
    }
    h[i] = x;
  }
  return h;
}

function myers(ap, bp, ha, hb, aNL, bNL, a0, a1, b0, b1) {
  const N = a1 - a0, M = b1 - b0;
  const use16 = N <= 60000 && M <= 60000;
  const DEAD = use16 ? DEAD16 : DEAD32;
  let flat = use16 ? flat16 : flat32;
  const ensureFlat = use16 ? ensureFlat16 : ensureFlat32;
  if (N === 0 && M === 0) return [];
  const haM = ha.subarray(a0, a1), hbM = hb.subarray(b0, b1);
  let x = 0, y = 0;
  while (x < N && y < M) {
    if (haM[x] !== hbM[y]) break;
    if (ap[a0+x] !== bp[b0+y] || (a0 + x === aNL) !== (b0 + y === bNL)) break;
    x++; y++;
  }
  flat[0] = x;
  if (x === N && y === M) return x > 0 ? [{ kind: 0, count: x }] : [];
  let D = -1, K = 0;
  outer: for (let d = 1; d <= N + M; d++) {
    flat = ensureFlat((d + 1) * (d + 1));
    const base = d * d, pbase = (d - 1) * (d - 1);
    // k = -d : only insertion candidate (flat[pbase]); its value is the next
    // interior step's xvM, so carry it forward instead of reloading it.
    let xvCarry = flat[pbase];
    {
      const k = -d;
      const xv = xvCarry;
      let xx = -2;
      if (xv - (k + 1) < M) xx = xv;
      if (xx !== -2) {
        let yy = xx - k;
        while (xx < N && yy < M) {
          if (haM[xx] !== hbM[yy]) break;
          if (ap[a0+xx] !== bp[b0+yy] || (a0 + xx === aNL) !== (b0 + yy === bNL)) break;
          xx++; yy++;
        }
        flat[base] = xx;
        if (xx === N && yy === M) { D = d; K = k; break outer; }
      } else flat[base] = DEAD;
    }
    // interior k = -d+2 .. d-2, j = k+d; xvM is the previous step's xvP.
    for (let j = 2; j <= 2 * d - 2; j += 2) {
      const k = j - d;
      const xvM = xvCarry;
      const xvP = flat[pbase + j];
      xvCarry = xvP;
      let xx = -2;
      const xDel = xvM < N ? xvM + 1 : -2;
      const xIns = xvP - (k + 1) < M ? xvP : -2;
      xx = xDel >= xIns ? xDel : xIns;
      if (xx === -2) { flat[base + j] = DEAD; continue; }
      let yy = xx - k;
      while (xx < N && yy < M) {
        if (haM[xx] !== hbM[yy]) break;
        if (ap[a0+xx] !== bp[b0+yy] || (a0 + xx === aNL) !== (b0 + yy === bNL)) break;
        xx++; yy++;
      }
      flat[base + j] = xx;
      if (xx === N && yy === M) { D = d; K = k; break outer; }
    }
    // k = d : only deletion candidate (the last interior step's xvP, carried).
    {
      const k = d;
      const xv = xvCarry;
      let xx = -2;
      if (xv < N) xx = xv + 1;
      if (xx !== -2) {
        let yy = xx - k;
        while (xx < N && yy < M) {
          if (haM[xx] !== hbM[yy]) break;
          if (ap[a0+xx] !== bp[b0+yy] || (a0 + xx === aNL) !== (b0 + yy === bNL)) break;
          xx++; yy++;
        }
        flat[base + 2 * d] = xx;
        if (xx === N && yy === M) { D = d; K = k; break outer; }
      } else flat[base + 2 * d] = DEAD;
    }
  }
  const steps = new Array(D + 1);
  let k = K;
  for (let d = D; d >= 1; d--) {
    const base = d * d, pbase = (d - 1) * (d - 1);
    const j = k + d;
    const Xd = flat[base + j];
    let xDel = -2, xIns = -2;
    if (j >= 2) {
      const xv = flat[pbase + j - 2];
      if (xv < N) xDel = xv + 1;
    }
    if (j <= 2 * d - 2) {
      const xv = flat[pbase + j];
      if (xv - (k + 1) < M) xIns = xv;
    }
    const fromDel = xDel >= xIns;
    steps[d] = [fromDel ? 1 : 2, Xd - (fromDel ? xDel : xIns)];
    k = fromDel ? k - 1 : k + 1;
  }
  const out = [];
  const x0 = flat[0];
  if (x0 > 0) out.push({ kind: 0, count: x0 });
  for (let d = 1; d <= D; d++) {
    const [kind, snake] = steps[d];
    const last = out[out.length - 1];
    if (last !== undefined && last.kind === kind) last.count++;
    else out.push({ kind, count: 1 });
    if (snake > 0) out.push({ kind: 0, count: snake });
  }
  return out;
}

const KEEP = 0, DELETE = 1, INSERT = 2;
function written(op, parts, i, noNL) {
  return i !== noNL ? `${op}${parts[i]}\n` : `${op}${parts[i]}\n%\n`;
}

export function run(input) {
  if (input === null || typeof input !== 'object' || typeof input.old !== 'string' || typeof input.new !== 'string') {
    throw new TypeError('makefun-diff: the input is { old, new }, two strings');
  }
  const ap = input.old.split('\n');
  const bp = input.new.split('\n');
  let n = ap.length, m = bp.length;
  let aNL = -1, bNL = -1;
  if (ap[n-1] === '') n--; else aNL = n - 1;
  if (bp[m-1] === '') m--; else bNL = m - 1;
  const ha = hashLines(ap, n);
  const hb = hashLines(bp, m);
  let p = 0;
  while (p < n && p < m) {
    if (ha[p] !== hb[p]) break;
    if (ap[p] !== bp[p] || (p === aNL) !== (p === bNL)) break;
    p++;
  }
  let s = 0;
  while (s < n - p && s < m - p) {
    const i = n - 1 - s, j = m - 1 - s;
    if (ha[i] !== hb[j]) break;
    if (ap[i] !== bp[j] || (i === aNL) !== (j === bNL)) break;
    s++;
  }
  const runs = [];
  if (p > 0) runs.push({ kind: KEEP, count: p });
  runs.push(...myers(ap, bp, ha, hb, aNL, bNL, p, n - s, p, m - s));
  if (s > 0) runs.push({ kind: KEEP, count: s });
  const changes = [];
  let o = 0, q = 0, deleted = 0, inserted = 0;
  for (const r of runs) {
    if (r.kind === KEEP) { o += r.count; q += r.count; continue; }
    let c = changes.at(-1);
    if (c === undefined || c.o + c.dels !== o || c.p + c.ins !== q) {
      c = { o, p: q, dels: 0, ins: 0 };
      changes.push(c);
    }
    if (r.kind === DELETE) { c.dels += r.count; o += r.count; deleted += r.count; }
    else { c.ins += r.count; q += r.count; inserted += r.count; }
  }
  const hunks = [];
  for (const c of changes) {
    const h = hunks.at(-1);
    const prev = h?.at(-1);
    if (prev !== undefined && c.o - (prev.o + prev.dels) <= 2 * 3) h.push(c);
    else hunks.push([c]);
  }
  const out = [`makefun-diff/1 old=${n} new=${m} hunks=${hunks.length} deleted=${deleted} inserted=${inserted}\n`];
  for (const h of hunks) {
    const first = h[0];
    const last = h.at(-1);
    const oldStart = Math.max(0, first.o - 3);
    const newStart = first.p - (first.o - oldStart);
    const after = Math.min(3, n - (last.o + last.dels));
    const oldEnd = last.o + last.dels + after;
    const newEnd = last.p + last.ins + after;
    out.push(`@ ${oldStart + 1} ${oldEnd - oldStart} ${newStart + 1} ${newEnd - newStart}\n`);
    let at = oldStart;
    for (const c of h) {
      for (; at < c.o; at++) out.push(written('=', ap, at, aNL));
      for (let i = 0; i < c.dels; i++) out.push(written('-', ap, c.o + i, aNL));
      for (let i = 0; i < c.ins; i++) out.push(written('+', bp, c.p + i, bNL));
      at = c.o + c.dels;
    }
    for (; at < oldEnd; at++) out.push(written('=', ap, at, aNL));
  }
  return out.join('');
}
