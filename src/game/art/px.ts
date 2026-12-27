// Loader & drawing helpers for the native crisp pixel-art sprite pack in src/assets/px.
// Art density: 16 texels per world tile (TILE = 32 world units -> 1 texel = 2 world units).
// At default render scale S = 0.5 canvas texels per world unit (on e.canvas at 1x CSS size),
// every texel maps to an exact 1×1 screen pixel (or integer multiple when zoomed).

const FILES = (import.meta as unknown as { glob: (p: string, o: unknown) => Record<string, string> }).glob("../../assets/px/*.png", { eager: true, query: "?url", import: "default" });

const URLS: Record<string, string> = {};
for (const path in FILES) {
  const name = path.split("/").pop()!.replace(/\.png$/i, "");
  URLS[name] = FILES[path];
}

const imgs = new Map<string, HTMLImageElement>();
let started = false;

export function preloadPx() {
  if (started) return;
  started = true;
  for (const name in URLS) {
    const im = new Image();
    im.decoding = "async";
    im.src = URLS[name];
    imgs.set(name, im);
  }
}

export function pxAllLoaded(): boolean {
  if (!started) preloadPx();
  for (const im of imgs.values()) if (!im.complete || im.naturalWidth === 0) return false;
  return true;
}

export function pxImg(name: string): HTMLImageElement | null {
  if (!started) preloadPx();
  const im = imgs.get(name);
  if (!im) return null;
  return im.complete && im.naturalWidth > 0 ? im : null;
}

export const TEX_PER_WORLD = 0.5; // canvas texels per world unit at default zoom

/** Draw a sprite (authored at 16 texels per TILE=32) at world coordinates so each texel lands 1:1 on canvas. */
export function drawPx(ctx: CanvasRenderingContext2D, img: CanvasImageSource & { width: number; height: number }, wx: number, wy: number) {
  ctx.drawImage(img, wx, wy, img.width * 2, img.height * 2);
}

/** Draw `img` with its bottom-center anchored at world (cxWorld, baseWorld), 1:1 texels on canvas. */
export function drawAnchored(ctx: CanvasRenderingContext2D, img: { width: number; height: number }, cxWorld: number, baseWorld: number) {
  const w = img.width * 2, h = img.height * 2;
  ctx.drawImage(img as CanvasImageSource, cxWorld - img.width, baseWorld - h, w, h);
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
