import type { NewPhoto } from '../data/actions';

/** The same paper the drawings sit on, so photos and drawings read as one wardrobe. */
const PAPER = [227, 221, 207];

/**
 * Finds what stands out from a fairly plain background.
 * It learns the background from the edges of the photo, spreads inwards while the colour changes slowly, and stops at an outline.
 * Returns an opacity for every pixel and the share of the photo that is kept.
 */
export function findSubject(px: Uint8ClampedArray, w: number, h: number, strength = 0.5): { alpha: Uint8Array; share: number } {
  const n = w * h;
  // Lightness counts for less than colour, so soft shadows still belong to the background.
  const L = new Float32Array(n), A = new Float32Array(n), B = new Float32Array(n);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let r = 0, g = 0, b = 0, c = 0;
    for (let v = Math.max(0, y - 1); v <= Math.min(h - 1, y + 1); v++) for (let u = Math.max(0, x - 1); u <= Math.min(w - 1, x + 1); u++) { const i = (v * w + u) * 4; r += px[i]; g += px[i + 1]; b += px[i + 2]; c++; }
    const k = y * w + x; r /= c; g /= c; b /= c;
    L[k] = (0.299 * r + 0.587 * g + 0.114 * b) * 0.62; A[k] = (r - g) * 1.1; B[k] = ((r + g) / 2 - b) * 0.8;
  }
  const band = Math.max(2, Math.round(Math.min(w, h) * 0.025)), edge: number[] = [];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (x < band || y < band || x >= w - band || y >= h - band) edge.push(y * w + x);
  const step = Math.max(1, Math.floor(edge.length / 3000)), sample = edge.filter((_, i) => i % step === 0).sort((a, b) => L[a] - L[b]);
  let mid = [0.12, 0.5, 0.88].map((q) => { const i = sample[Math.floor(q * (sample.length - 1))]; return [L[i], A[i], B[i], 1]; });
  const far = (i: number) => { let best = Infinity; for (const m of mid) best = Math.min(best, Math.hypot(L[i] - m[0], A[i] - m[1], B[i] - m[2])); return best; };
  for (let round = 0; round < 8; round++) {
    const sum = mid.map(() => [0, 0, 0, 0]);
    for (const i of sample) { let at = 0, best = Infinity; mid.forEach((m, j) => { const q = Math.hypot(L[i] - m[0], A[i] - m[1], B[i] - m[2]); if (q < best) { best = q; at = j; } }); const s = sum[at]; s[0] += L[i]; s[1] += A[i]; s[2] += B[i]; s[3]++; }
    mid = sum.map((s, j) => (s[3] ? [s[0] / s[3], s[1] / s[3], s[2] / s[3], s[3]] : [...mid[j].slice(0, 3), 0]));
  }
  // A sleeve that touches the edge is a small part of it, and isn't background.
  mid = mid.filter((m) => m[3] >= sample.length * 0.14);

  const reach = 13 + strength * 40, sure = reach * 0.38, jump = 2.2 + strength * 5.5;
  const back = new Uint8Array(n), queue = new Int32Array(n);
  let head = 0, tail = 0;
  const near = new Float32Array(n);
  for (let i = 0; i < n; i++) near[i] = far(i);
  for (const i of edge) if (!back[i] && near[i] < reach * 0.8) { back[i] = 1; queue[tail++] = i; }
  while (head < tail) {
    const i = queue[head++], x = i % w;
    for (const j of [x ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) {
      if (j < 0 || j >= n || back[j] || near[j] >= reach) continue;
      if (near[j] < sure || Math.hypot(L[i] - L[j], A[i] - A[j], B[i] - B[j]) < jump) { back[j] = 1; queue[tail++] = j; }
    }
  }

  // Tidy up: drop specks, and open gaps the edge couldn't reach, such as the loop of a bag's handle.
  const seen = new Uint8Array(n);
  const regions = (want: (i: number) => boolean) => {
    const found: Int32Array[] = [];
    seen.fill(0);
    for (let s = 0; s < n; s++) {
      if (seen[s] || !want(s)) continue;
      head = 0; tail = 0; queue[tail++] = s; seen[s] = 1;
      while (head < tail) { const i = queue[head++], x = i % w; for (const j of [x ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) if (j >= 0 && j < n && !seen[j] && want(j)) { seen[j] = 1; queue[tail++] = j; } }
      found.push(queue.slice(0, tail));
    }
    return found.sort((a, b) => b.length - a.length);
  };
  const parts = regions((i) => !back[i]);
  for (const part of parts) if (part.length < (parts[0]?.length ?? 0) * 0.04) for (const i of part) back[i] = 1;
  let apart = 0, kept = 0;
  for (let i = 0; i < n; i++) if (!back[i]) { apart += near[i]; kept++; }
  if (kept && apart / kept > reach) for (const gap of regions((i) => !back[i] && near[i] < sure)) if (gap.length > n * 0.0012) for (const i of gap) back[i] = 1;

  // Pull the outline in by a pixel and soften it.
  const solid = new Uint8Array(n), alpha = new Uint8Array(n);
  kept = 0;
  for (let i = 0; i < n; i++) { const x = i % w; if (!back[i] && !(x && back[i - 1]) && !(x < w - 1 && back[i + 1]) && !(i >= w && back[i - w]) && !(i < n - w && back[i + w])) { solid[i] = 1; kept++; } }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let a = 0, c = 0;
    for (let v = Math.max(0, y - 1); v <= Math.min(h - 1, y + 1); v++) for (let u = Math.max(0, x - 1); u <= Math.min(w - 1, x + 1); u++) { a += solid[v * w + u]; c++; }
    alpha[y * w + x] = Math.round((a / c) * 255);
  }
  return { alpha, share: kept / n };
}

/** Lifts a piece off its background and centres it on paper. Everything happens on this device. */
export async function cleanBackground(photo: Blob, strength: number): Promise<NewPhoto> {
  const bitmap = await createImageBitmap(photo);
  const scale = Math.min(1, 1000 / Math.max(bitmap.width, bitmap.height));
  const w = Math.max(1, Math.round(bitmap.width * scale)), h = Math.max(1, Math.round(bitmap.height * scale));
  const work = new OffscreenCanvas(w, h), ctx = work.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(bitmap, 0, 0, w, h);
  bitmap.close();
  const img = ctx.getImageData(0, 0, w, h);
  const { alpha, share } = findSubject(img.data, w, h, strength);
  if (share < 0.03 || share > 0.9) throw new Error('The background isn’t plain enough to tell apart. Try a photo against a wall or a bed sheet.');
  let x0 = w, y0 = h, x1 = 0, y1 = 0;
  for (let i = 0; i < alpha.length; i++) { img.data[i * 4 + 3] = alpha[i]; if (alpha[i] > 128) { const x = i % w, y = (i - x) / w; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); } }
  ctx.putImageData(img, 0, 0);
  // The drawings are 5 by 6, with the piece filling most of the height.
  const bw = x1 - x0 + 1, bh = y1 - y0 + 1, W = Math.round(Math.max(bw / 0.82, (bh / 0.82) * (5 / 6))), H = Math.round(W * 1.2);
  const out = new OffscreenCanvas(W, H), o = out.getContext('2d')!;
  o.fillStyle = `rgb(${PAPER.join()})`;
  o.fillRect(0, 0, W, H);
  o.drawImage(work, x0, y0, bw, bh, (W - bw) / 2, (H - bh) / 2, bw, bh);
  const blob = await out.convertToBlob({ type: 'image/jpeg', quality: 0.86 });
  return { type: blob.type, data: await blob.arrayBuffer() };
}
