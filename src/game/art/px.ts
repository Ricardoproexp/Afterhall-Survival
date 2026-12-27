// Loader for the sprite pack in src/assets/px.
// The pack is authored at 16 texels per tile. Every sprite is enlarged 4× once, at load time, with the
// EPX/Scale2x edge-smoothing algorithm applied twice, so it sits at the same 64 px-per-tile density as the
// rest of the art (diagonals stay clean instead of turning into big blocks).

const FILES = (import.meta as unknown as { glob: (p: string, o: unknown) => Record<string, string> }).glob("../../assets/px/*.png", { eager: true, query: "?url", import: "default" });

const URLS: Record<string, string> = {};
for (const path in FILES) {
  const name = path.split("/").pop()!.replace(/\.png$/i, "");
  URLS[name] = FILES[path];
}

/** Sprite texels per world unit after the 4× enlargement (a 16-texel tile is now 64 px). */
export const PX_UP = 4;

const ups = new Map<string, HTMLCanvasElement>();
let started = false;
let pending = 0;

function epx(src: HTMLCanvasElement | HTMLImageElement): HTMLCanvasElement {
  const w = src.width, h = src.height;
  const a = document.createElement("canvas");
  a.width = w; a.height = h;
  const ag = a.getContext("2d", { willReadFrequently: true })!;
  ag.drawImage(src, 0, 0);
  const inp = ag.getImageData(0, 0, w, h);
  const s32 = new Uint32Array(inp.data.buffer);
  // fully transparent pixels all compare equal
  const P = (x: number, y: number, c: number) => {
    if (x < 0 || y < 0 || x >= w || y >= h) return c;
    const v = s32[y * w + x];
    return (v >>> 24) < 16 ? 0 : v;
  };
  const out = document.createElement("canvas");
  out.width = w * 2; out.height = h * 2;
  const og = out.getContext("2d")!;
  const od = og.createImageData(w * 2, h * 2);
  const o32 = new Uint32Array(od.data.buffer);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const c0 = s32[y * w + x];
      const c = (c0 >>> 24) < 16 ? 0 : c0;
      const up = P(x, y - 1, c), rt = P(x + 1, y, c), lf = P(x - 1, y, c), dn = P(x, y + 1, c);
      let p1 = c, p2 = c, p3 = c, p4 = c;
      if (lf === up && lf !== dn && up !== rt) p1 = up;
      if (up === rt && up !== lf && rt !== dn) p2 = rt;
      if (dn === lf && dn !== rt && lf !== up) p3 = lf;
      if (rt === dn && rt !== up && dn !== lf) p4 = dn;
      const ow = w * 2, oi = y * 2 * ow + x * 2;
      o32[oi] = p1; o32[oi + 1] = p2; o32[oi + ow] = p3; o32[oi + ow + 1] = p4;
    }
  }
  og.putImageData(od, 0, 0);
  return out;
}

export function preloadPx() {
  if (started) return;
  started = true;
  for (const name in URLS) {
    pending++;
    const im = new Image();
    im.decoding = "async";
    im.onload = () => { ups.set(name, epx(epx(im))); pending--; };
    im.onerror = () => { pending--; };
    im.src = URLS[name];
  }
}

export function pxAllLoaded(): boolean {
  if (!started) preloadPx();
  return pending === 0;
}

/** The enlarged sprite (4× the authored size) or null while it is still loading. */
export function pxImg(name: string): HTMLCanvasElement | null {
  if (!started) preloadPx();
  return ups.get(name) || null;
}

export function mkCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  const g = c.getContext("2d", { willReadFrequently: true })!;
  g.imageSmoothingEnabled = false;
  return [c, g];
}

// Start loading every sprite immediately (while the player is still on the title screen).
preloadPx();
