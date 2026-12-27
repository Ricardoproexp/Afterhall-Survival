// Pixel-art building exteriors (roofs in charcoal shingles like reference, pastel siding, brick,
// white-framed cross-mullion windows, wood doors, GROCERY / SCHOOL / GAS / MOTEL / 24/7 signs…).
// All textures are painted on small canvases at 16 texels per world tile (TILE = 32 world units).
import type { Building } from "../types";
import type { World } from "../world";
import { bkey } from "../world";
import { mkCanvas } from "./px";

type G = CanvasRenderingContext2D;

// Index mapping matches world.ts CMAP: 0 amarela 1 azul 2 bege 3 cinzenta 4 roxa 5 verde_agua 6 verde 7 verde_clara 8 vermelha
export interface FacadeCol { name: string; base: string; dark: string; light: string; trim: string }
export const HOUSE_PAL: FacadeCol[] = [
  { name: "amarela", base: "#eec24b", dark: "#c2982e", light: "#f9da7e", trim: "#f4efe2" },     // 0
  { name: "azul", base: "#3d70c9", dark: "#2d55a3", light: "#5b8be6", trim: "#f4efe2" },         // 1
  { name: "bege", base: "#e0cfa6", dark: "#c0ae84", light: "#f3e6c4", trim: "#f8f3e6" },         // 2
  { name: "cinzenta", base: "#9f9ea8", dark: "#7b7985", light: "#c4c3cc", trim: "#f2efe8" },     // 3
  { name: "roxa", base: "#944ec7", dark: "#6d349b", light: "#b477e8", trim: "#f4efe2" },         // 4
  { name: "verde_agua", base: "#55b7cf", dark: "#3c8fa4", light: "#83d6e8", trim: "#f4efe2" },   // 5
  { name: "verde", base: "#6ba846", dark: "#4d7d30", light: "#8cc968", trim: "#f4efe2" },        // 6
  { name: "verde_clara", base: "#48ad85", dark: "#348560", light: "#72cda6", trim: "#f4efe2" },  // 7
  { name: "vermelha", base: "#cf4442", dark: "#9e2f2e", light: "#e86a66", trim: "#f4efe2" },     // 8
];

const TOWN_COLS = [1, 2, 7, 8, 4, 5, 6, 0, 3];

export function facadeColIdx(b: Building): number {
  if (b.colorIdx !== undefined) return b.colorIdx % 9;
  const h = ((b.x * 73856093) ^ (b.y * 19349663)) >>> 0;
  return TOWN_COLS[h % TOWN_COLS.length];
}

/* ------------------------------------------------ 3×5 bitmap pixel font (A–Z 0–9 /) */
const FONT: Record<string, string[]> = {
  A: ["010", "101", "111", "101", "101"], B: ["110", "101", "110", "101", "110"],
  C: ["011", "100", "100", "100", "011"], D: ["110", "101", "101", "101", "110"],
  E: ["111", "100", "110", "100", "111"], F: ["111", "100", "110", "100", "100"],
  G: ["011", "100", "101", "101", "011"], H: ["101", "101", "111", "101", "101"],
  I: ["111", "010", "010", "010", "111"], J: ["001", "001", "001", "101", "010"],
  K: ["101", "101", "110", "101", "101"], L: ["100", "100", "100", "100", "111"],
  M: ["101", "111", "111", "101", "101"], N: ["101", "111", "111", "111", "101"],
  O: ["010", "101", "101", "101", "010"], P: ["110", "101", "110", "100", "100"],
  Q: ["010", "101", "101", "011", "001"], R: ["110", "101", "110", "101", "101"],
  S: ["011", "100", "010", "001", "110"], T: ["111", "010", "010", "010", "010"],
  U: ["101", "101", "101", "101", "111"], V: ["101", "101", "101", "101", "010"],
  W: ["101", "101", "111", "111", "101"], X: ["101", "101", "010", "101", "101"],
  Y: ["101", "101", "010", "010", "010"], Z: ["111", "001", "010", "100", "111"],
  "0": ["111", "101", "101", "101", "111"], "1": ["010", "110", "010", "010", "111"],
  "2": ["110", "001", "010", "100", "111"], "3": ["110", "001", "010", "001", "110"],
  "4": ["101", "101", "111", "001", "001"], "5": ["111", "100", "110", "001", "110"],
  "6": ["011", "100", "111", "101", "111"], "7": ["111", "001", "010", "010", "010"],
  "8": ["111", "101", "111", "101", "111"], "9": ["111", "101", "111", "001", "110"],
  "/": ["001", "001", "010", "100", "100"], "-": ["000", "000", "111", "000", "000"],
};

export function drawPixelText(g: G, text: string, x: number, y: number, scale: number, col: string) {
  const t = text.toUpperCase();
  let cx = Math.round(x);
  g.fillStyle = col;
  for (const ch of t) {
    if (ch === " ") { cx += 3 * scale; continue; }
    const glyph = FONT[ch];
    if (!glyph) { cx += 4 * scale; continue; }
    for (let r = 0; r < 5; r++) {
      for (let c = 0; c < 3; c++) {
        if (glyph[r][c] === "1") g.fillRect(cx + c * scale, Math.round(y) + r * scale, scale, scale);
      }
    }
    cx += 4 * scale;
  }
}
export const textWidthPx = (text: string, scale = 1) => {
  let w = 0;
  for (const ch of text) w += (ch === " " ? 3 : 4) * scale;
  return Math.max(0, w - scale);
};

function pxRect(g: G, x: number, y: number, w: number, h: number, c: string) {
  g.fillStyle = c; g.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
}

function outlineSprite(cv: HTMLCanvasElement, col = "#1e1824") {
  const g = cv.getContext("2d", { willReadFrequently: true })!;
  const w = cv.width, h = cv.height;
  const img = g.getImageData(0, 0, w, h);
  const src = new Uint8ClampedArray(img.data);
  const d = img.data;
  const n = parseInt(col.slice(1), 16);
  const r = (n >> 16) & 255, gg = (n >> 8) & 255, b = n & 255;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      if (src[i + 3] > 20) continue;
      if ((x > 0 && src[i - 4 + 3] > 200) || (x < w - 1 && src[i + 4 + 3] > 200) || (y > 0 && src[i - w * 4 + 3] > 200) || (y < h - 1 && src[i + w * 4 + 3] > 200)) {
        d[i] = r; d[i + 1] = gg; d[i + 2] = b; d[i + 3] = 255;
      }
    }
  }
  g.putImageData(img, 0, 0);
}

/* --------------------------------------- shingles & siding patterns */
function shingleRow(g: G, yy: number, y0: number, xl: number, xr: number, baseC: string, seamC: string, tickC: string) {
  if (xr <= xl) return;
  const row = Math.floor((yy - y0) / 3);
  if ((yy - y0) % 3 === 0) { pxRect(g, xl, yy, xr - xl, 1, seamC); return; }
  pxRect(g, xl, yy, xr - xl, 1, baseC);
  const off = (row % 2) * 3;
  g.fillStyle = tickC;
  for (let sx = Math.floor(xl / 6) * 6 + off; sx < xr; sx += 6) if (sx >= xl && sx < xr) g.fillRect(sx, yy, 1, 1);
}

function fillSiding(g: G, x0: number, y0: number, w: number, h: number, col: FacadeCol) {
  pxRect(g, x0, y0, w, h, col.base);
  for (let y = y0 + 2; y < y0 + h; y += 4) {
    pxRect(g, x0, y, w, 1, col.dark);
    if (y + 1 < y0 + h) pxRect(g, x0, y + 1, w, 1, col.light);
  }
}

function fillBrick(g: G, x0: number, y0: number, w: number, h: number, base = "#a8483c", mortar = "#752e26", light = "#c05d4e") {
  pxRect(g, x0, y0, w, h, mortar);
  for (let y = y0; y < y0 + h - 1; y += 3) {
    const row = Math.round((y - y0) / 3);
    const off = (row % 2) * 3;
    for (let x = x0 - 6 + off; x < x0 + w; x += 6) {
      const xx = Math.max(x0, x);
      const ww = Math.min(5, x0 + w - xx);
      if (ww > 0) {
        pxRect(g, xx, y, ww, 2, ((x + y) & 5) === 0 ? light : base);
      }
    }
  }
}

function drawAC(g: G, x: number, y: number) {
  pxRect(g, x + 1, y + 2, 10, 7, "rgba(0,0,0,.3)");
  pxRect(g, x, y, 10, 7, "#969ea6");
  pxRect(g, x, y, 10, 1, "#c8d0d8");
  pxRect(g, x + 1, y + 1, 8, 5, "#7d868e");
  pxRect(g, x + 3, y + 2, 4, 4, "#474d56");
  pxRect(g, x + 4, y + 3, 2, 1, "#aeb8c2");
}

function drawChimney(g: G, x: number, y: number, colName = "azul") {
  void colName;
  // chimney stack with brick pattern & cap
  pxRect(g, x - 2, y + 7, 12, 4, "rgba(0,0,0,.35)");
  fillBrick(g, x, y, 8, 10, "#964b3c", "#5e2c22", "#b2604e");
  pxRect(g, x - 1, y - 2, 10, 3, "#c4bcb0");
  pxRect(g, x, y - 2, 8, 1, "#eae3d8");
  pxRect(g, x + 2, y - 1, 4, 2, "#2c2428");
  pxRect(g, x, y, 1, 8, "#6e362b");
}

/* --------------------------------------- roof cache (canvas texels = 1 canvas px per texel) */
export interface RoofSprite { cv: HTMLCanvasElement; leftTex: number; topTex: number }
const roofCache = new WeakMap<Building, RoofSprite>();

/**
 * Roof covers rows b.y .. b.y+b.h-2 and overhangs slightly over the south facade top.
 * South facade tiles are drawn separately in render.ts and extend below the eave.
 */
export function houseRoof(b: Building, world: World): RoofSprite {
  const cached = roofCache.get(b);
  if (cached) return cached;

  const skin = b.skin || b.type;
  const isFlat = ["grocery", "supermarket", "shop247", "pharmacy", "hospital", "police", "office", "apartment", "warehouse", "factory", "garage", "military"].includes(skin) && skin !== "motel";
  const isCorrugated = ["warehouse", "factory", "garage", "barn"].includes(skin) || b.type === "warehouse" || b.type === "factory" || b.type === "garage" || b.type === "barn";

  // Canvas texel coordinates for roof bounding box
  const leftTex = b.x * 16 - 3;
  const topTex = b.y * 16 - 3;
  const sy = b.y + b.h - 1; // south wall row
  const bottomTex = sy * 16 + 2; // eave ends 2 texels into facade band
  const RW = b.w * 16 + 6;
  const RH = bottomTex - topTex;
  const [cv, g] = mkCanvas(RW, RH);

  if (isFlat || isCorrugated) {
    if (isCorrugated) {
      // industrial metal roof
      pxRect(g, 3, 3, RW - 6, RH - 4, "#4d5562");
      for (let x = 3; x < RW - 3; x += 3) {
        pxRect(g, x, 3, 1, RH - 5, "#616a79");
        pxRect(g, x + 1, 3, 1, RH - 5, "#414853");
      }
      // darker north slope / ridgeline
      pxRect(g, 3, Math.floor(RH * 0.32), RW - 6, 2, "#373d47");
      pxRect(g, 3, Math.floor(RH * 0.32) - 1, RW - 6, 1, "#798394");
      if (skin === "factory" || b.type === "factory") {
        drawChimney(g, Math.floor(RW * 0.25), Math.floor(RH * 0.2));
        drawChimney(g, Math.floor(RW * 0.25) + 18, Math.floor(RH * 0.25));
      }
    } else {
      // flat membrane roof with parapet like reference GROCERY
      const roofCol = skin === "motel" ? "#3e353f" : "#35303d";
      pxRect(g, 3, 3, RW - 6, RH - 4, roofCol);
      // subtle roof texture speckles
      for (let yy = 6; yy < RH - 4; yy += 5) for (let xx = 5; xx < RW - 5; xx += 7) pxRect(g, xx, yy, 2, 1, "#3f3948");
      // parapet rim (light trim like reference grocery white parapet)
      const trimCol = skin === "grocery" || skin === "pharmacy" || skin === "hospital" ? "#d5cec1" : "#62596a";
      pxRect(g, 1, 2, RW - 2, 3, trimCol);
      pxRect(g, 1, RH - 3, RW - 2, 3, trimCol);
      pxRect(g, 1, 2, 3, RH - 2, trimCol);
      pxRect(g, RW - 4, 2, 3, RH - 2, trimCol);
      pxRect(g, 1, RH - 1, RW - 2, 2, "#2a2330");
      // rooftop AC units (like reference grocery with white AC boxes on roof!)
      const acs = RW > 160 ? 4 : RW > 90 ? 3 : 2;
      for (let i = 0; i < acs; i++) {
        const ax = 12 + Math.floor(((RW - 40) * i) / Math.max(1, acs - 1));
        drawAC(g, ax, 14 + (i % 2) * 12);
      }
      if (skin === "hospital") {
        // big red cross on hospital roof
        const cx = Math.floor(RW / 2), cy = Math.floor(RH * 0.45);
        pxRect(g, cx - 4, cy - 11, 8, 22, "#d43a32");
        pxRect(g, cx - 11, cy - 4, 22, 8, "#d43a32");
      }
    }
  } else {
    // Pitched hipped charcoal shingle roof (crisp integer scanline facets — 4 sloped faces + ridge!)
    const pal = skin === "motel"
      ? { n: "#3a2d2b", s: "#56433e", sl: "#635049", sr: "#3d2f2c", ridge: "#786157", seam: "#2d2221", hi: "#a68c80" }
      : skin === "church"
      ? { n: "#262233", s: "#3c3550", sl: "#49405f", sr: "#2a243a", ridge: "#6b6086", seam: "#201b2d", hi: "#9a8fc0" }
      : { n: "#2d2638", s: "#494055", sl: "#5a5068", sr: "#383044", ridge: "#6f6480", seam: "#241d2e", hi: "#9589aa" };

    const x = 3, y = 4, w = RW - 6, h = RH - 5;
    const ry = y + Math.max(10, Math.round(h * 0.28)); // ridge Y
    const eaveY = y + h - 3; // bottom of slope above eave lip

    // Back (north) slope above ridge
    for (let yy = y; yy < ry; yy++) {
      const t = (yy - y) / Math.max(1, ry - y);
      const xl = Math.round(x + 4 * (1 - t));
      const xr = Math.round(x + w - 4 * (1 - t));
      shingleRow(g, yy, y, xl, xr, pal.n, pal.seam, pal.sr);
    }

    // Front (south) hip roof slope: trapezoid with sloping hip facets on left & right
    const ridgeInset = Math.max(8, Math.round(w * 0.12));
    for (let yy = ry; yy < eaveY; yy++) {
      const t = (yy - ry) / Math.max(1, eaveY - ry);
      const xl = Math.round((x + ridgeInset) * (1 - t) + x * t); // slope left edge from x+inset at ridge to x at eave
      const xr = Math.round((x + w - ridgeInset) * (1 - t) + (x + w) * t); // slope right edge
      // Divide into 3 bands: left hip facet (medium dark), main lit slope, right hip facet (dark shadow)
      const bandW = Math.max(2, Math.round((ridgeInset * 0.65) * (1 - t * 0.4)));
      shingleRow(g, yy, y, xl, xl + bandW, pal.sl, pal.seam, pal.s);
      shingleRow(g, yy, y, xl + bandW, xr - bandW, pal.s, pal.seam, pal.sl);
      shingleRow(g, yy, y, xr - bandW, xr, pal.sr, pal.seam, pal.sr);
    }

    // Ridge cap along top of main slope (wood/metal ridge highlight)
    pxRect(g, x + ridgeInset - 2, ry - 3, (x + w - ridgeInset) - (x + ridgeInset) + 4, 3, pal.ridge);
    pxRect(g, x + ridgeInset - 1, ry - 3, (x + w - ridgeInset) - (x + ridgeInset) + 2, 1, pal.hi);
    pxRect(g, x + ridgeInset - 2, ry, (x + w - ridgeInset) - (x + ridgeInset) + 4, 1, pal.seam);

    // Outer clean roof trim (top & eaves)
    pxRect(g, x, y, w, 1, "#211a2b");
    pxRect(g, x, y + h - 4, w, 2, pal.ridge);
    pxRect(g, x, y + h - 2, w, 2, "#1b1524");

    if (skin === "school") {
      // trim strips stop short of the sign band (drawn above this later) — keep short ridge trim only
      for (let k = 1; k < 4; k++) {
        const sx = Math.round(x + (w * k) / 4);
        pxRect(g, sx - 1, y + 4, 3, Math.max(4, ry - y - 4), "#d6cebc");
      }
    }

    if (skin === "house" || b.type === "house" || b.type === "apartment" || skin === "cabin") {
      drawChimney(g, Math.floor(RW * 0.70), ry - 14);
    }
    if (skin === "school") {
      drawChimney(g, 14, y + 4);
      drawChimney(g, RW - 24, y + 4);
    }
  }

  // Church steeple rises from front-left of the roof (stays over the church footprint, never on the road!)
  if (skin === "church" || b.type === "church") {
    drawSteeple(g, 12, RH - 4);
  }

  // Sign boards drawn on the fascia (near bottom of roof / parapet) for stores & civic!
  drawSignBoard(g, skin, RW, RH);

  outlineSoftRoof(cv);
  const out: RoofSprite = { cv, leftTex, topTex };
  roofCache.set(b, out);
  void world;
  return out;
}

function outlineSoftRoof(_cv: HTMLCanvasElement) {
  // Facet edges are drawn directly in scanlines for exact control.
}


function drawSteeple(g: G, x: number, baseY: number) {
  const tw = 24;
  // soft shadow cast on roof to the right
  pxRect(g, x + tw, baseY - 24, 10, 30, "rgba(0,0,0,.25)");
  // stone belfry tower body (cream stone bricks)
  fillBrick(g, x, baseY - 26, tw, 26, "#d8ceb8", "#9c9078", "#efe6d2");
  // belfry arched dark window
  pxRect(g, x + 8, baseY - 21, 8, 12, "#2c2536");
  pxRect(g, x + 9, baseY - 22, 6, 2, "#2c2536");
  pxRect(g, x + 9, baseY - 20, 6, 10, "#463c58");
  pxRect(g, x + 11, baseY - 20, 2, 10, "#271f33");
  // cornice ring
  pxRect(g, x - 2, baseY - 29, tw + 4, 3, "#f0e8d8");
  pxRect(g, x - 2, baseY - 26, tw + 4, 1, "#7d7262");
  // steep dark spire (shingled pyramid roof)
  for (let r = 0; r < 34; r++) {
    const half = Math.max(1, Math.round(((34 - r) / 34) * (tw / 2 + 1)));
    const yy = baseY - 30 - r;
    pxRect(g, x + 12 - half, yy, half * 2, 1, r % 3 === 0 ? "#3a3149" : "#2c253b");
    pxRect(g, x + 12 - half, yy, Math.max(1, Math.floor(half * 0.7)), 1, "#463c58");
  }
  // bright golden cross at spire tip
  pxRect(g, x + 11, baseY - 74, 3, 13, "#e8c44e");
  pxRect(g, x + 7, baseY - 70, 11, 3, "#e8c44e");
  pxRect(g, x + 11, baseY - 74, 3, 2, "#fff1a8");
}

function drawSignBoard(g: G, skin: string, RW: number, RH: number) {
  const mapText: Record<string, { text: string; bg: string; fg: string; border: string }> = {
    grocery: { text: "GROCERY", bg: "#c62b28", fg: "#fff7ec", border: "#6e1614" },
    school: { text: "SCHOOL", bg: "#a82b27", fg: "#fff7ec", border: "#f1eadb" },
    shop247: { text: "24/7", bg: "#f8f4ea", fg: "#c92b28", border: "#2c5ca8" },
    motel: { text: "MOTEL", bg: "#d2302c", fg: "#fff8ee", border: "#6f1e1a" },
    pharmacy: { text: "FARMACIA", bg: "#238c56", fg: "#ffffff", border: "#0f522e" },
    hospital: { text: "HOSPITAL", bg: "#f4f0e8", fg: "#c9302b", border: "#8f98a2" },
    police: { text: "POLICE", bg: "#26529c", fg: "#f4f0e6", border: "#122a56" },
    restaurant: { text: "OPEN", bg: "#8a2e26", fg: "#f8e6b0", border: "#3e1612" },
    office: { text: "OFFICE", bg: "#2f3d52", fg: "#e8eef5", border: "#b8c6d6" },
  };
  const info = mapText[skin];
  if (!info) return;
  const scale = ["grocery", "school", "motel", "shop247"].includes(skin) ? 2 : 1;
  const tw = textWidthPx(info.text, scale);
  const iconW = skin === "motel" ? 14 : 0;
  const sideStripeSpace = skin === "shop247" ? 30 : 0;
  const bw = tw + iconW + 12 + sideStripeSpace;
  const boardH = 5 * scale + 6; // enough room for glyph + padding so letters never spill!
  const bx = Math.floor((RW - bw) / 2);
  const by = Math.max(8, RH - boardH - 4); // sits right above eave, above windows!
  // outer dark frame + board fill + accent trim
  pxRect(g, bx - 1, by - 1, bw + 2, boardH + 2, "#211a2b");
  pxRect(g, bx, by, bw, boardH, info.bg);
  pxRect(g, bx, by, bw, 1, info.border);
  pxRect(g, bx, by + boardH - 1, bw, 1, info.border);
  if (skin === "shop247") {
    // Red & blue vertical bars neatly OUTSIDE the text area on left & right ends
    for (let s = 0; s < 3; s++) {
      pxRect(g, bx + 2 + s * 3, by + 2, 2, boardH - 4, s === 1 ? "#2c5ca8" : "#d6302b");
      pxRect(g, bx + bw - 4 - s * 3, by + 2, 2, boardH - 4, s === 1 ? "#2c5ca8" : "#d6302b");
    }
  }
  if (skin === "motel") {
    pxRect(g, bx + 4, by + 3, 8, 8, "#ecc84e");
    pxRect(g, bx + 6, by + 5, 4, 4, "#359543");
    pxRect(g, bx + 5, by + 6, 6, 2, "#359543");
  }
  // Center text inside the clear inner area (between side stripes / icon and right margin)
  const innerL = bx + (skin === "shop247" ? 15 : skin === "motel" ? 18 : 6);
  const innerR = bx + bw - (skin === "shop247" ? 15 : 6);
  const tx = Math.round((innerL + innerR - tw) / 2);
  void sideStripeSpace;
  const ty = by + Math.floor((boardH - 5 * scale) / 2);
  drawPixelText(g, info.text, tx, ty, scale, info.fg);
}

/* --------------------------------------- south facade tiles (16×20 texels, drawn at (tx*16, sy*16)) */
type FacKind = "wall" | "win" | "winCracked" | "winBroken" | "board" | "doorClosed" | "doorOpen";
const facCache = new Map<string, HTMLCanvasElement>();

function facGroup(skin: string): string {
  if (["grocery", "shop247", "pharmacy"].includes(skin)) return "store";
  if (skin === "school") return "school";
  if (skin === "church") return "church";
  if (skin === "motel") return "brickbrown";
  if (skin === "hospital") return "hospital";
  if (["warehouse", "factory", "garage", "barn"].includes(skin)) return "industry";
  return "home";
}

export function southFacadeTile(skinRaw: string, colIdx: number, kind: FacKind): HTMLCanvasElement {
  const group = facGroup(skinRaw);
  const k = `${group}:${colIdx}:${kind}`;
  const hit = facCache.get(k);
  if (hit) return hit;

  const [cv, g] = mkCanvas(16, 20);
  const col = HOUSE_PAL[colIdx % HOUSE_PAL.length];

  if (group === "school") fillBrick(g, 0, 0, 16, 18, "#ad4a3e", "#7c2f27", "#c46052");
  else if (group === "church") fillBrick(g, 0, 0, 16, 18, "#d6ccb4", "#a3977e", "#ece3ce");
  else if (group === "brickbrown") fillBrick(g, 0, 0, 16, 18, "#a4563d", "#6e3528", "#bf6d50");
  else if (group === "hospital") fillSiding(g, 0, 0, 16, 18, HOUSE_PAL[2]);
  else if (group === "industry") { pxRect(g, 0, 0, 16, 18, "#848a94"); for (let x = 0; x < 16; x += 3) pxRect(g, x, 0, 1, 18, "#6d7480"); }
  else fillSiding(g, 0, 0, 16, 18, group === "store" ? HOUSE_PAL[5] : col);

  // foundation plinth at bottom
  pxRect(g, 0, 17, 16, 3, group === "school" ? "#6c2822" : "#5d554b");

  if (kind === "wall") {
    // clean siding
  } else if (kind === "win" || kind === "winCracked" || kind === "winBroken" || kind === "board") {
    if (group === "church") {
      // Gothic stained-glass lancet window with colorful panes & stone arch (from tileset church vibe!)
      pxRect(g, 3, 6, 10, 11, "#b8ac92");
      pxRect(g, 4, 5, 8, 1, "#b8ac92");
      pxRect(g, 4, 6, 8, 10, "#1e2234");
      const panes = ["#3b7de0", "#d94343", "#49b868", "#f0c440"];
      for (let py = 0; py < 9; py++) for (let px = 0; px < 6; px++) {
        if (py === 0 && (px === 0 || px === 5)) continue;
        g.fillStyle = panes[(px + py * 2) % 4]; g.fillRect(5 + px, 7 + py, 1, 1);
      }
      pxRect(g, 7, 6, 1, 11, "#3b3444"); pxRect(g, 4, 11, 8, 1, "#3b3444");
      pxRect(g, 2, 17, 12, 1, "#efe7d5");
      facCache.set(k, cv); return cv;
    }
    const store = group === "store" || group === "industry";
    const wx = store ? 2 : 3, wy = 5, ww = store ? 12 : 10, wh = 11;
    pxRect(g, wx, wy + wh, ww, 2, "rgba(0,0,0,.28)");
    pxRect(g, wx, wy, ww, wh, "#f5f1e8");
    pxRect(g, wx + 1, wy + 1, ww - 2, wh - 2, "#2b3648");
    if (kind === "winBroken") {
      pxRect(g, wx + 1, wy + 1, ww - 2, wh - 2, "#121822");
      // jagged glass shards on sill
      pxRect(g, wx + 3, wy + 2, 3, 1, "#8cb6d4"); pxRect(g, wx + ww - 6, wy + 2, 2, 2, "#8cb6d4");
      pxRect(g, wx + 5, wy + wh - 2, 4, 1, "#6d97b8");
    } else {
      pxRect(g, wx + 1, wy + 1, ww - 2, wh - 2, "#273b56");
      for (let i = 0; i < 4; i++) {
        pxRect(g, wx + 2 + i, wy + 1 + (3 - i), 1, 2, "#5d94c9");
        pxRect(g, wx + ww - 6 + i, wy + wh - 5 + (3 - i), 1, 1, "#4775a6");
      }
      const midX = Math.floor(wx + ww / 2), midY = Math.floor(wy + wh / 2);
      pxRect(g, midX, wy, 1, wh, "#f5f1e8");
      if (!store) pxRect(g, wx, midY, ww, 1, "#f5f1e8");
      if (kind === "winCracked") {
        g.strokeStyle = "#e8f4ff"; g.lineWidth = 1;
        g.beginPath(); g.moveTo(wx + 3, wy + 2); g.lineTo(wx + 6, wy + 5); g.lineTo(wx + 5, wy + 8); g.stroke();
      }
    }
    if (kind === "board") {
      pxRect(g, wx - 1, wy + 2, ww + 2, 3, "#b88450");
      pxRect(g, wx - 1, wy + 2, ww + 2, 1, "#d4a46e");
      pxRect(g, wx - 1, wy + wh - 5, ww + 2, 3, "#9a6b3e");
      pxRect(g, wx - 1, wy + wh - 5, ww + 2, 1, "#b88450");
      for (const nx of [wx + 1, wx + ww - 2]) {
        pxRect(g, nx, wy + 3, 1, 1, "#241c22"); pxRect(g, nx, wy + wh - 4, 1, 1, "#241c22");
      }
    }
    pxRect(g, wx - 1, wy + wh, ww + 2, 2, "#fffdf8");
    pxRect(g, wx - 1, wy + wh + 2, ww + 2, 1, "#b5ada0");
  } else if (kind === "doorClosed" || kind === "doorOpen") {
    const dx = 3, dw = 10, dy = 4, dh = 14;
    pxRect(g, dx - 1, dy - 1, dw + 2, dh + 2, "#f5f1e8");
    if (kind === "doorOpen") {
      pxRect(g, dx, dy, dw, dh + 1, "#16111c");
      pxRect(g, dx, dy, dw, 3, "#0d0a12");
      pxRect(g, dx - 1, dy, 3, dh, "#6b4530");
      pxRect(g, dx, dy + 6, 1, 1, "#e8c452");
      pxRect(g, dx + 2, dy + dh - 2, dw - 2, 3, "#8f6c4a");
    } else {
      const doorCol = group === "church" ? "#5d3822" : group === "school" ? "#4e2e1e" : group === "store" ? "#5a4030" : "#6b432b";
      pxRect(g, dx, dy, dw, dh + 1, doorCol);
      pxRect(g, dx + 2, dy + 2, dw - 4, 4, "#4c2f1f");
      pxRect(g, dx + 2, dy + 8, dw - 4, 4, "#4c2f1f");
      pxRect(g, dx + 2, dy + 2, dw - 4, 1, "#85563a");
      pxRect(g, dx + dw - 3, dy + 7, 1, 2, "#f0c84e");
      if (group === "store") pxRect(g, dx + 2, dy + 1, dw - 4, 5, "#2c435e");
    }
    pxRect(g, dx - 2, dy + dh + 1, dw + 4, 2, "#b2aa9b");
    pxRect(g, dx - 2, dy + dh + 3, dw + 4, 1, "#7a7266");
  }

  facCache.set(k, cv);
  return cv;
}

/** South facade kind for tile (tx, sy) according to current barriers & building type. */
export function southFacKindOf(world: World, tx: number, sy: number): FacKind {
  const bar = world.barriers.get(bkey(tx, sy));
  if (bar) {
    if (bar.kind === "door") return bar.open ? "doorOpen" : "doorClosed";
    if (bar.kind === "window") {
      if (bar.boarded) return "board";
      return bar.hp < bar.maxHp ? "winCracked" : "win";
    }
    return "wall";
  }
  const t = world.tiles[sy * 240 + tx];
  if (t !== 4) return "winBroken"; // smashed opening left by broken window on south wall
  return "wall";
}

/* --------------------------------------- gas canopy (label GAS) */
const canCache = new Map<string, HTMLCanvasElement>();
export function canopySprite(wTiles: number, hTiles: number, label: string): HTMLCanvasElement {
  const key = `${wTiles}:${hTiles}:${label}`;
  const hit = canCache.get(key);
  if (hit) return hit;
  const W = wTiles * 16, H = hTiles * 16;
  const [cv, g] = mkCanvas(W, H);
  // Clean white/light-gray canopy roof like reference GAS station!
  pxRect(g, 0, 0, W, H - 11, "#c5cbd4");
  pxRect(g, 2, 2, W - 4, H - 15, "#eef0f3");
  for (let x = 20; x < W - 8; x += 24) pxRect(g, x, 4, 1, H - 21, "#d8dce3");
  // white front fascia band with GAS in bold red scale-2 letters on the right!
  const FH = 13;
  pxRect(g, 0, H - FH, W, FH, "#faf8f2");
  pxRect(g, 0, H - FH, W, 1, "#b9c0ca");
  pxRect(g, 0, H - 1, W, 1, "#b82b25");
  pxRect(g, 0, H - FH - 2, W, 2, "#d1332c");
  const tw = textWidthPx(label, 2);
  const bx = W - tw - 14;
  drawPixelText(g, label, bx, H - FH + 2, 2, "#cf2f29");
  outlineSprite(cv, "#2a2433");
  canCache.set(key, cv);
  return cv;
}
