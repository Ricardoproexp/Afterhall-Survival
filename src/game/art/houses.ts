// House kit: the modular 64×64 tileset from /src/assets (casa_<cor>_<peça>.png + extra_*.png).
// Every piece is exactly one world tile (64 px texture → TILE = 32 units at 2× zoom = 1:1 texels).
//
//   casa_<cor>_telhado   roof shingle (seamless)
//   casa_<cor>_parede    plain wall siding
//   casa_<cor>_janela    wall with window
//   casa_<cor>_porta     wall with door
//   casa_<cor>_chamine   chimney (stands on the roof)
//   extra_*              yard dressing (bush, tree, barrel, crate, fence, steps, bin, porch rail)
//
// The PNGs ship without alpha: chimney and extras carry a baked dark ground. We key that
// ground out once at load (border flood-fill on dark, low-saturation pixels) so the pieces
// can be laid over roofs and grass. Wall / window / door / roof tiles are used untouched.

const FILES = import.meta.glob("../../assets/*.png", { eager: true, query: "?url", import: "default" }) as Record<string, string>;

/** colour name → index used by the renderer (order matches the asset sheet). */
export const HOUSE_COLORS = [
  "amarela", "azul", "bege", "cinzenta", "roxa", "verde_agua", "verde", "verde_clara", "vermelha",
] as const;
export const HOUSE_PARTS = ["telhado", "chamine", "parede", "janela", "porta"] as const;
export const HOUSE_EXTRAS = ["arbusto", "arvore", "barril", "caixa", "cerca", "degraus", "lixo", "varanda"] as const;

export type HousePart = (typeof HOUSE_PARTS)[number];
export type HouseExtra = (typeof HOUSE_EXTRAS)[number];

const URL_BY_NAME: Record<string, string> = {};
for (const path in FILES) {
  const name = path.split("/").pop()!.replace(/\.png$/i, "");
  if (name.startsWith("casa_") || name.startsWith("extra_")) URL_BY_NAME[name] = FILES[path];
}

interface KeyParams {
  maxV: number; // brightest channel still counted as ground
  spread: number; // max − min channel (low saturation only)
  gMax: number; // how much greener than r/b the ground may be
  rMax: number; // how much redder than g/b the ground may be
  holes?: boolean; // also key enclosed pockets (between rails / balusters)
}
const BASE: KeyParams = { maxV: 100, spread: 26, gMax: 10, rMax: 6 };
const PARAMS: Record<string, KeyParams> = {
  chamine: { maxV: 112, spread: 50, gMax: 10, rMax: 36 }, // brown shadow flank beside the stack
  extra_varanda: { maxV: 128, spread: 26, gMax: 10, rMax: 6, holes: true },
  extra_cerca: { ...BASE, holes: true },
};

const N4: [number, number][] = [[1, 0], [-1, 0], [0, 1], [0, -1]];

/** Removes the baked ground from a 64×64 tile and returns a canvas with real alpha. */
function keyGround(img: HTMLImageElement, p: KeyParams): HTMLCanvasElement {
  const S = 64;
  const c = document.createElement("canvas");
  c.width = c.height = S;
  const x = c.getContext("2d", { willReadFrequently: true })!;
  x.imageSmoothingEnabled = false;
  x.drawImage(img, 0, 0, S, S);
  const id = x.getImageData(0, 0, S, S);
  const d = id.data;

  const match = new Uint8Array(S * S);
  for (let k = 0; k < S * S; k++) {
    const o = k * 4;
    if (d[o + 3] < 255) continue; // already transparent: leave alone
    const r = d[o], g = d[o + 1], b = d[o + 2];
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
    if (mx <= p.maxV && mx - mn <= p.spread && g - Math.max(r, b) <= p.gMax && r - Math.max(g, b) <= p.rMax) match[k] = 1;
  }

  const mask = new Uint8Array(S * S);
  const stack: number[] = [];
  const seed = (i: number, j: number) => { const k = j * S + i; if (match[k] && !mask[k]) { mask[k] = 1; stack.push(k); } };
  for (let i = 0; i < S; i++) { seed(i, 0); seed(i, S - 1); seed(0, i); seed(S - 1, i); }
  while (stack.length) {
    const k = stack.pop()!, i = k % S, j = (k / S) | 0;
    for (const [a, b] of N4) {
      const ii = i + a, jj = j + b;
      if (ii < 0 || jj < 0 || ii >= S || jj >= S) continue;
      const kk = jj * S + ii;
      if (match[kk] && !mask[kk]) { mask[kk] = 1; stack.push(kk); }
    }
  }

  if (p.holes) {
    const seen = new Uint8Array(S * S);
    for (let k0 = 0; k0 < S * S; k0++) {
      if (!match[k0] || mask[k0] || seen[k0]) continue;
      const comp = [k0], st = [k0];
      seen[k0] = 1;
      while (st.length) {
        const k = st.pop()!, i = k % S, j = (k / S) | 0;
        for (const [a, b] of N4) {
          const ii = i + a, jj = j + b;
          if (ii < 0 || jj < 0 || ii >= S || jj >= S) continue;
          const kk = jj * S + ii;
          if (match[kk] && !mask[kk] && !seen[kk]) { seen[kk] = 1; comp.push(kk); st.push(kk); }
        }
      }
      if (comp.length >= 8) for (const k of comp) mask[k] = 1;
    }
  }

  // keep a 1 px rim of the ground next to the object: it reads as the sprite's outline
  const clear = new Uint8Array(S * S);
  for (let k = 0; k < S * S; k++) {
    if (!mask[k]) continue;
    const i = k % S, j = (k / S) | 0;
    let edge = false;
    for (const [a, b] of N4) {
      const ii = i + a, jj = j + b;
      if (ii < 0 || jj < 0 || ii >= S || jj >= S) continue;
      if (!mask[jj * S + ii]) { edge = true; break; }
    }
    if (!edge) clear[k] = 1;
  }
  for (let k = 0; k < S * S; k++) if (clear[k]) d[k * 4 + 3] = 0;

  // drop tiny detached specks (grass blobs baked into the corners)
  const vis = new Uint8Array(S * S);
  let biggest: number[] = [];
  const comps: number[][] = [];
  for (let k0 = 0; k0 < S * S; k0++) {
    if (clear[k0] || vis[k0]) continue;
    const comp = [k0], st = [k0];
    vis[k0] = 1;
    while (st.length) {
      const k = st.pop()!, i = k % S, j = (k / S) | 0;
      for (const [a, b] of N4) {
        const ii = i + a, jj = j + b;
        if (ii < 0 || jj < 0 || ii >= S || jj >= S) continue;
        const kk = jj * S + ii;
        if (!clear[kk] && !vis[kk]) { vis[kk] = 1; comp.push(kk); st.push(kk); }
      }
    }
    comps.push(comp);
    if (comp.length > biggest.length) biggest = comp;
  }
  for (const comp of comps) if (comp !== biggest && comp.length < 130) for (const k of comp) d[k * 4 + 3] = 0;

  x.putImageData(id, 0, 0);
  return c;
}

const images = new Map<string, HTMLImageElement>();
const canvases = new Map<string, HTMLCanvasElement>();
const keyFailed = new Set<string>();
let started = false;
let loaded = 0;

function needsKey(name: string) {
  return name.startsWith("extra_") || name.endsWith("_chamine");
}

function paramsFor(name: string): KeyParams {
  if (PARAMS[name]) return PARAMS[name];
  if (name.endsWith("_chamine")) return PARAMS.chamine;
  return BASE;
}

/** Starts decoding every piece (idempotent). Called from prewarm and lazily from the getters. */
export function preloadHouses() {
  if (started) return;
  started = true;
  for (const name in URL_BY_NAME) {
    const img = new Image();
    img.onload = () => {
      loaded++;
      if (needsKey(name)) {
        try { canvases.set(name, keyGround(img, paramsFor(name))); } catch { keyFailed.add(name); }
      }
    };
    img.src = URL_BY_NAME[name];
    images.set(name, img);
  }
}

function piece(name: string): CanvasImageSource | null {
  if (!started) preloadHouses();
  const k = canvases.get(name);
  if (k) return k;
  const img = images.get(name);
  if (!img || !img.complete || img.naturalWidth === 0) return null;
  // pieces that need keying only appear once keyed (the canvas is built in onload);
  // if keying threw, the raw tile is still better than nothing
  if (needsKey(name) && !keyFailed.has(name)) return null;
  return img;
}

/** One tile of the house kit in the given colour (index into HOUSE_COLORS). */
export function housePart(color: number, part: HousePart): CanvasImageSource | null {
  return piece(`casa_${HOUSE_COLORS[((color % 9) + 9) % 9]}_${part}`);
}

/** Yard dressing (bush, tree, barrel…). */
export function houseExtra(kind: HouseExtra): CanvasImageSource | null {
  return piece(`extra_${kind}`);
}
