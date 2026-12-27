// AFTERFALL — 2D top-down pixel-art renderer (Death Road to Canada spirit).
// 64 px per tile: the ground is baked into 16×16-tile chunks painted from procedural 64 px textures; buildings,
// props, vehicles and people are Y-sorted sprites. Interiors are separate pockets of the grid: when you are
// inside only that interior is drawn (everything else is black).

import type { Engine } from "./engine";
import { equippedWeapon } from "./engine";
import { TILE, MW, MH, GH, bkey, T, GROUND_DECOR, vehDims } from "./world";
import type { World } from "./world";
import type { Building, Actor, Vehicle } from "./types";
import { ZMAP, ITEMS } from "./data";
import { itemIcon, heldTex } from "./art/items";
import { clamp, hash2 } from "./rng";
import { pxImg, preloadPx } from "./art/px";
import { canopySprite } from "./art/pxhouses";
import { humanTex, zombieSprite, type Dir, type PersonOpts } from "./art/people";
import { vehicleTex } from "./art/vehicles";
import { furnitureTex } from "./art/props";
import { floorTexture, wallFaceTex, doorTex } from "./art/tiles";
import { tile64, floorStyleFor, wallStyleFor } from "./art/art64";
import { drawBuildingExterior, drawBuildingYard } from "./buildingview";

type G = CanvasRenderingContext2D;

/* -------------------------- ground chunk baking (16×16 tiles -> 1024×1024 px, 64 px per tile) */
const CHUNK_T = 16;
const CHUNK_PX = CHUNK_T * 64;
const CHUNK_MAX = 36; // a 4 MB canvas each: keep only the ones near the camera
const chunkCache = new Map<string, HTMLCanvasElement>();


function pxCircle(g: G, cx: number, cy: number, r: number, col: string) {
  g.fillStyle = col;
  for (let i = 0; i < 96; i++) {
    const a = (i / 96) * Math.PI * 2;
    g.fillRect(Math.round(cx + Math.cos(a) * r), Math.round(cy + Math.sin(a) * r), 1, 1);
  }
}

/** variant (0..3) of the tile being painted: breaks up repetition without any visible seam */
let curV = 0;
function putTile(g: G, name: string, txPx: number, tyPx: number) {
  g.drawImage(tile64(name, curV), txPx, tyPx, 16, 16);
}

function buildChunk(w: World, cx: number, cy: number): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = CHUNK_PX; c.height = CHUNK_PX;
  const g = c.getContext("2d")!; // GPU-backed: these big canvases are drawn every frame
  g.imageSmoothingEnabled = false;
  g.scale(4, 4); // the overlay drawing below is written in 16-unit tile space; every unit is now 4 px
  const tx0 = cx * CHUNK_T, ty0 = cy * CHUNK_T;

  for (let ly = 0; ly < CHUNK_T; ly++) {
    for (let lx = 0; lx < CHUNK_T; lx++) {
      const x = tx0 + lx, y = ty0 + ly;
      const px = lx * 16, py = ly * 16;
      const inMap = x >= 0 && y >= 0 && x < MW && y < MH;
      const i = inMap ? y * MW + x : 0;
      const t = inMap ? w.tiles[i] : T.GRASS;
      const hv = hash2(x, y, 17);
      curV = (hv * 4) | 0;

      if (t === T.ROAD) {
        const m = inMap ? w.roadMark[i] : 0;
        putTile(g, m === 1 ? "road_dash_h" : m === 2 ? "road_dash_v" : m === 3 ? "zebra_v" : m === 4 ? "zebra_h" : "road_plain", px, py);
        // apocalypse asphalt wear on unmarked tiles (keeps lane lines & crosswalks clean!)
        if (m === 0) {
          if (hv < 0.08) { // oil stain / pothole
            g.fillStyle = "rgba(14,12,20,.38)"; g.beginPath(); g.ellipse(px + 7 + hv * 20, py + 8, 4.2, 2.8, hv * 40, 0, Math.PI * 2); g.fill();
            g.fillStyle = "rgba(8,6,12,.45)"; g.beginPath(); g.ellipse(px + 7.4 + hv * 20, py + 8.3, 2.3, 1.5, hv * 40, 0, Math.PI * 2); g.fill();
          } else if (hv < 0.2) { // hairline cracks
            g.strokeStyle = "rgba(20,17,28,.55)"; g.lineWidth = 0.28; g.beginPath();
            const sx = px + 2 + ((hv * 90) | 0) % 9, sy = py + 2 + ((x * 7 + y * 3) % 6);
            g.moveTo(sx, sy); g.lineTo(sx + 1.6, sy + 2.4); g.lineTo(sx + 0.8, sy + 4.6); g.lineTo(sx + 3, sy + 6.4); g.moveTo(sx + 1.6, sy + 2.4); g.lineTo(sx + 4.2, sy + 2); g.stroke();
          }
        }
      } else if (t === T.TARMAC) {
        putTile(g, "tarmac", px, py);
        if (hv < 0.05) { g.fillStyle = "rgba(25,20,32,.4)"; g.beginPath(); g.ellipse(px + 7, py + 8, 4, 2.6, hv * 30, 0, Math.PI * 2); g.fill(); }
      } else if (t === T.SIDE) {
        putTile(g, "side", px, py);
        // sidewalk curb along asphalt neighbors
        const isR = (nx: number, ny: number) => nx >= 0 && ny >= 0 && nx < MW && ny < MH && w.tiles[ny * MW + nx] === T.ROAD;
        const curbCol = "#d0c8b8", sideCol = "#a39a8a", darkCol = "#70685c";
        if (isR(x, y + 1)) { g.fillStyle = darkCol; g.fillRect(px, py + 15, 16, 1); g.fillStyle = curbCol; g.fillRect(px, py + 12, 16, 3); }
        if (isR(x, y - 1)) { g.fillStyle = curbCol; g.fillRect(px, py, 16, 3); g.fillStyle = sideCol; g.fillRect(px, py + 3, 16, 1); }
        if (isR(x - 1, y)) { g.fillStyle = curbCol; g.fillRect(px, py, 3, 16); g.fillStyle = darkCol; g.fillRect(px - 1, py, 1, 16); }
        if (isR(x + 1, y)) { g.fillStyle = darkCol; g.fillRect(px + 15, py, 1, 16); g.fillStyle = curbCol; g.fillRect(px + 13, py, 3, 16); }
        // weeds pushing through the slabs
        if (hv < 0.16) {
          const wx = px + 2 + ((x * 13 + y * 7) % 11), wy = py + 3 + ((x * 5 + y * 11) % 10);
          g.strokeStyle = "#4f7430"; g.lineWidth = 0.3; g.beginPath();
          g.moveTo(wx, wy + 2); g.lineTo(wx - 0.7, wy); g.moveTo(wx, wy + 2); g.lineTo(wx + 0.2, wy - 0.6); g.moveTo(wx, wy + 2); g.lineTo(wx + 0.9, wy + 0.2); g.stroke();
        }
      } else if (t === T.PLAZA) {
        putTile(g, "plaza", px, py);
      } else if (t === T.DIRT) {
        putTile(g, "dirt", px, py);
      } else if (t === T.GRAVEL) {
        putTile(g, "gravel", px, py);
      } else if (t === T.RUBBLE) {
        putTile(g, "rubble", px, py);
      } else if (t === T.CROP) {
        putTile(g, "crop", px, py);
      } else if (t === T.WATER) {
        putTile(g, "water_0", px, py);
        // teal water highlights & shore foam (drawn inside own tile so chunk-safe)
        const isW = (nx: number, ny: number) => nx >= 0 && ny >= 0 && nx < MW && ny < MH && w.tiles[ny * MW + nx] === T.WATER;
        g.fillStyle = "#d8f6ef";
        if (!isW(x, y - 1)) for (let k = 1; k < 15; k += 4) g.fillRect(px + k, py, 2, 1);
        if (!isW(x, y + 1)) for (let k = 2; k < 15; k += 4) g.fillRect(px + k, py + 15, 2, 1);
        if (!isW(x - 1, y)) for (let k = 1; k < 15; k += 4) g.fillRect(px, py + k, 1, 2);
        if (!isW(x + 1, y)) for (let k = 2; k < 15; k += 4) g.fillRect(px + 15, py + k, 1, 2);
      } else if (t === T.FLOOR || t === T.CARPET) {
        putTile(g, "plaza", px, py); // doorstep
      } else if (t === T.WALL) {
        putTile(g, "concrete", px, py);
      } else {
        // GRASS or FOREST
        if (t === T.FOREST) {
          putTile(g, hv < 0.5 ? "forest_0" : "forest_1", px, py);
        } else {
          const gi = hv < 0.45 ? 0 : hv < 0.72 ? 1 : hv < 0.9 ? 2 : 3;
          putTile(g, "grass_" + gi, px, py);
          if (hash2(x, y, 29) < 0.06) putTile(g, "grass_flower", px, py);
        }
      }
      // Sandy bank along water shorelines (on the land tile itself -> chunk-safe!)
      if (t === T.GRASS || t === T.DIRT || t === T.FOREST) {
        const isWater = (nx: number, ny: number) => nx >= 0 && ny >= 0 && nx < MW && ny < MH && w.tiles[ny * MW + nx] === T.WATER;
        const sand = "#c3ab7d";
        if (isWater(x, y - 1)) { g.fillStyle = sand; g.fillRect(px, py, 16, 5); }
        if (isWater(x, y + 1)) { g.fillStyle = sand; g.fillRect(px, py + 11, 16, 5); }
        if (isWater(x - 1, y)) { g.fillStyle = sand; g.fillRect(px, py, 5, 16); }
        if (isWater(x + 1, y)) { g.fillStyle = sand; g.fillRect(px + 11, py, 5, 16); }
      }
    }
  }

  // Parking bay stripes & basketball court lines (clipped to this chunk!)
  g.save();
  g.beginPath(); g.rect(0, 0, CHUNK_T * 16, CHUNK_T * 16); g.clip();
  g.restore();

  // Cleaner direct local texel drawing for lot lines & court lines:
  g.save();
  g.beginPath(); g.rect(0, 0, CHUNK_T * 16, CHUNK_T * 16); g.clip();
  for (const lot of w.lots) {
    const lx = (lot.x - tx0) * 16, ly = (lot.y - ty0) * 16, lw = lot.w * 16, lh = lot.h * 16;
    g.fillStyle = "rgba(222,217,208,.9)";
    // Top row of bays (for horizontal cars facing E/W: bay width = 2 tiles = 32 texels = 64 world units)
    for (let bx = 0; bx <= lw - 16; bx += 32) {
      g.fillRect(lx + bx, ly, 1, 22);
    }
    g.fillRect(lx, ly, lw, 1);
    if (lh >= 56) {
      const by2 = ly + lh - 22;
      for (let bx = 0; bx <= lw - 16; bx += 32) g.fillRect(lx + bx, by2, 1, 22);
      g.fillRect(lx, ly + lh - 1, lw, 1);
    }
  }
  for (const ct of w.courts) {
    const lx = (ct.x - tx0) * 16, ly = (ct.y - ty0) * 16, lw = ct.w * 16, lh = ct.h * 16;
    g.fillStyle = "#e6e2d6";
    const bw = 1; // 1 texel crisp lines
    g.fillRect(lx, ly, lw, bw); g.fillRect(lx, ly + lh - 1, lw, bw);
    g.fillRect(lx, ly, bw, lh); g.fillRect(lx + lw - 1, ly, bw, lh);
    // mid court line & center circle
    const my = ly + Math.floor(lh / 2);
    g.fillRect(lx, my, lw, bw);
    pxCircle(g, lx + lw / 2, my, 14, "#e6e2d6");
    // keys at both ends
    const kx = lx + Math.floor(lw * 0.28), kw = Math.round(lw * 0.44);
    g.fillRect(kx, ly, kw, bw); g.fillRect(kx, ly + 24, kw, bw); g.fillRect(kx, ly, bw, 25); g.fillRect(kx + kw - 1, ly, bw, 25);
    g.fillRect(kx, ly + lh - 1, kw, bw); g.fillRect(kx, ly + lh - 24, kw, bw); g.fillRect(kx, ly + lh - 25, bw, 25); g.fillRect(kx + kw - 1, ly + lh - 25, bw, 25);
  }
  g.restore();

  return c;
}

function getChunk(w: World, cx: number, cy: number): HTMLCanvasElement {
  const k = w.seed + ":" + cx + ":" + cy;
  let c = chunkCache.get(k);
  if (c) { chunkCache.delete(k); chunkCache.set(k, c); return c; } // most recently used goes last
  c = buildChunk(w, cx, cy);
  chunkCache.set(k, c);
  if (chunkCache.size > CHUNK_MAX) {
    const first = chunkCache.keys().next().value;
    if (first !== undefined) chunkCache.delete(first);
  }
  return c;
}

/* -------------------------- sprite helpers */
/** Draw a (4×-enlarged) sprite with its bottom-centre on world (cx, baseY): 2 world units per authored texel. */
function drawBottomCenter(g: G, img: HTMLCanvasElement, cx: number, baseY: number) {
  const wW = img.width / 2, hW = img.height / 2;
  g.drawImage(img, cx - wW / 2, baseY - hW, wW, hW);
}

const drawList: { y: number; f: () => void }[] = [];


const PROP_DRAW_NAME: Record<string, string> = {
  _corner: "pfence_post",
  pfence_h: "pfence_h", pfence_v: "pfence_v", pfence_post: "pfence_post",
  wfence_h: "wfence_h", wfence_v: "wfence_v", chain_h: "chain_h", chain_v: "chain_v",
  lamp: "lamp", sign_stop: "sign_stop", sign_75: "sign_75", sign_ped: "sign_ped", sign_noentry: "sign_noentry",
  hydrant: "hydrant", bin: "bin", mailbox: "mailbox", bench: "bench", fountain: "fountain",
  swing: "swing", slide: "slide", kiosk: "kiosk", gas_pump: "gas_pump", bball_hoop: "bball_hoop",
  hedge: "hedge", dumpster: "dumpster", barrel: "barrel", crate: "crate", rock: "rock", stump: "stump", log: "log",
  cone: "cone", barrier: "barrier", busstop: "busstop",
  bush_0: "bush_0", bush_1: "bush_1", bush_fl: "bush_fl",
  sandbag: "sandbag", tires: "tires", tent_olive: "tent_olive", tent_red: "tent_red", billboard: "billboard", bio_sign: "bio_sign",
};

const dirOf = (a: number): Dir => {
  const c = Math.cos(a), s = Math.sin(a);
  if (Math.abs(c) > Math.abs(s)) return c < 0 ? 2 : 3;
  return s < 0 ? 1 : 0;
};

/* ================================================================== RENDER */
const doorCache = new WeakMap<Building, { x: number; y: number }[]>();
function exitDoors(world: World, bi: number): { x: number; y: number }[] {
  const b = world.buildings[bi];
  let d = doorCache.get(b);
  if (!d) {
    d = [];
    for (const [k, pt] of world.portals) if (pt.bi === bi && pt.dir === "out") d.push({ x: k % MW, y: Math.floor(k / MW) });
    doorCache.set(b, d);
  }
  return d;
}

/** Floors, thin top-down walls and the exit door of the building you are in. Everything else stays black. */
function drawInteriorTiles(g: G, world: World, bi: number, x0: number, x1: number, y0: number, y1: number, time: number) {
  const b = world.buildings[bi];
  const ib = b.in;
  if (!ib) return;
  const tx0 = Math.max(x0 - 1, ib.x), tx1 = Math.min(x1 + 1, ib.x + ib.w - 1);
  const ty0 = Math.max(y0 - 1, ib.y), ty1 = Math.min(y1 + 1, ib.y + ib.h - 1);
  const wstyle = wallStyleFor(b);
  const face = wallFaceTex(wstyle);
  const fh = face.height / 2;
  const OV = 0.45;
  const isFloor = (t: number) => t === T.FLOOR || t === T.CARPET;
  const isWall  = (t: number) => t === T.WALL;

  // Safe tile query clamped to interior pocket bounds
  const tileAt = (tx: number, ty: number) => {
    if (tx < ib.x || ty < ib.y || tx >= ib.x + ib.w || ty >= ib.y + ib.h) return T.WALL;
    return world.tiles[ty * MW + tx];
  };
  const tileIs = (tx: number, ty: number, check: (t: number) => boolean) => check(tileAt(tx, ty));

  // ── 1. Floor tiles ──────────────────────────────────────────────────────────
  for (let ty = ty0; ty <= ty1; ty++) {
    for (let tx = tx0; tx <= tx1; tx++) {
      const t = world.tiles[ty * MW + tx];
      if (isFloor(t))
        g.drawImage(floorTexture(floorStyleFor(b, tx, ty, t), (tx * 7 + ty * 13) & 3),
          tx * TILE, ty * TILE, TILE + OV, TILE + OV);
    }
  }

  // ── 2. Thin wall lines drawn on the FLOOR SIDE of each wall edge ───────────
  // The wall tile itself is left as black background (empty/void).
  // We only paint a thin strip ON the floor tile, right at its border with the wall.
  // This gives the authentic top-down "floor plan" look: 2-3 px thick wall line.

  // Wall colour palette by material
  const WALL_COLS: Record<string, { a: string; b: string; c: string; shadow: string }> = {
    // a=highlight edge, b=main body, c=inner shadow edge
    brick:    { a: "#c49070", b: "#8c4c38", c: "#5a2e1e", shadow: "rgba(0,0,0,.50)" },
    plaster:  { a: "#d0cabb", b: "#a8a295", c: "#767068", shadow: "rgba(0,0,0,.44)" },
    concrete: { a: "#9a9a92", b: "#72726a", c: "#464640", shadow: "rgba(0,0,0,.50)" },
    wood:     { a: "#9c7248", b: "#6e4c2e", c: "#3e2a16", shadow: "rgba(0,0,0,.48)" },
    stone:    { a: "#a09488", b: "#787068", c: "#484440", shadow: "rgba(0,0,0,.54)" },
  };
  const wc = WALL_COLS[wstyle] ?? WALL_COLS.plaster;

  // W = total visual wall thickness painted on the floor tile (pixels)
  // 3 px: 1 highlight + 1 main + 1 inner shadow — ultra-thin top-down look
  const W = 3;

  for (let ty = ty0; ty <= ty1; ty++) {
    for (let tx = tx0; tx <= tx1; tx++) {
      const t = world.tiles[ty * MW + tx];
      if (!isFloor(t)) continue; // only iterate floor tiles

      const fx = tx * TILE, fy = ty * TILE; // pixel origin of this floor tile

      // North border of this floor tile touches a wall?
      if (tileIs(tx, ty - 1, isWall)) {
        // draw thin wall strip along the top edge of the floor tile
        g.fillStyle = wc.a; g.fillRect(fx, fy,     TILE + OV, 1);
        g.fillStyle = wc.b; g.fillRect(fx, fy + 1, TILE + OV, 1);
        g.fillStyle = wc.c; g.fillRect(fx, fy + 2, TILE + OV, 1);
        // very subtle inward shadow on the floor
        g.fillStyle = "rgba(0,0,0,.18)"; g.fillRect(fx, fy + W, TILE + OV, 3);
      }

      // South border of this floor tile touches a wall?
      if (tileIs(tx, ty + 1, isWall)) {
        g.fillStyle = wc.c; g.fillRect(fx, fy + TILE - W,     TILE + OV, 1);
        g.fillStyle = wc.b; g.fillRect(fx, fy + TILE - W + 1, TILE + OV, 1);
        g.fillStyle = wc.a; g.fillRect(fx, fy + TILE - 1,     TILE + OV, 1);
        // isometric-style south face hint (small strip + shadow on the wall tile below)
        g.drawImage(face, fx, fy + TILE, TILE + OV, Math.round(fh * 0.45));
        g.fillStyle = wc.shadow;
        g.fillRect(fx, fy + TILE + Math.round(fh * 0.45), TILE + OV, 4);
        // inward shadow on this floor tile
        g.fillStyle = "rgba(0,0,0,.14)"; g.fillRect(fx, fy + TILE - W - 3, TILE + OV, 3);
      }

      // West border of this floor tile touches a wall?
      if (tileIs(tx - 1, ty, isWall)) {
        g.fillStyle = wc.a; g.fillRect(fx,     fy, 1, TILE + OV);
        g.fillStyle = wc.b; g.fillRect(fx + 1, fy, 1, TILE + OV);
        g.fillStyle = wc.c; g.fillRect(fx + 2, fy, 1, TILE + OV);
        g.fillStyle = "rgba(0,0,0,.16)"; g.fillRect(fx + W, fy, 3, TILE + OV);
      }

      // East border of this floor tile touches a wall?
      if (tileIs(tx + 1, ty, isWall)) {
        g.fillStyle = wc.c; g.fillRect(fx + TILE - W,     fy, 1, TILE + OV);
        g.fillStyle = wc.b; g.fillRect(fx + TILE - W + 1, fy, 1, TILE + OV);
        g.fillStyle = wc.a; g.fillRect(fx + TILE - 1,     fy, 1, TILE + OV);
        g.fillStyle = "rgba(0,0,0,.14)"; g.fillRect(fx + TILE - W - 3, fy, 3, TILE + OV);
      }
    }
  }

  // ── 3. South-face isometric strip (wall face visible from south, drawn on the
  //       wall tile row itself — only the bottom 6px, keeps the top-down look) ─
  // This is the classic trick: wall tiles on the row just above floor show a tiny
  // "thickness" face strip so the player can read depth, without occupying space.
  for (let ty = ty0; ty <= ty1; ty++) {
    for (let tx = tx0; tx <= tx1; tx++) {
      if (!isWall(world.tiles[ty * MW + tx])) continue;
      // Only draw a south face if the tile directly below is floor
      if (!tileIs(tx, ty + 1, isFloor)) continue;
      const wx = tx * TILE;
      // Draw a 5px tall face strip at the very bottom of the wall tile
      g.drawImage(face, wx, ty * TILE + TILE - 5, TILE + OV, 5);
    }
  }

  // ── 4. Exit door ────────────────────────────────────────────────────────────
  for (const d of exitDoors(world, bi)) {
    if (d.x < tx0 || d.x > tx1 || d.y < ty0 - 1 || d.y > ty1 + 1) continue;
    g.drawImage(doorTex(true, false, false), d.x * TILE, d.y * TILE, TILE + OV, TILE + OV);
    const pulse = 0.55 + 0.45 * Math.sin(time * 3);
    g.fillStyle = "#12351f"; g.fillRect(d.x * TILE - 1, d.y * TILE - 11, TILE + 2, 10);
    g.fillStyle = `rgba(80,220,130,${0.75 + pulse * 0.25})`; g.fillRect(d.x * TILE, d.y * TILE - 10, TILE, 8);
    g.fillStyle = "#06210f"; g.font = '700 7px "Barlow Condensed", sans-serif'; g.textAlign = "center";
    g.fillText("SAÍDA", d.x * TILE + TILE / 2, d.y * TILE - 3.6); g.textAlign = "left";
  }
}

export function render(e: Engine) {
  preloadPx();
  const cv = e.canvas;
  const cw = cv.clientWidth || window.innerWidth;
  const ch = cv.clientHeight || window.innerHeight;
  const kq = Math.min(1, 1920 / Math.max(1, cw), 1080 / Math.max(1, ch));
  if (cv.width !== Math.round(cw * kq) || cv.height !== Math.round(ch * kq)) e.resize();

  const ctx = e.ctx;
  ctx.imageSmoothingEnabled = false;
  const LW = cv.width, LH = cv.height;
  const s = e.worldScale();
  const U = LW / 640; // overlay sizes below were designed for a 640-wide canvas

  const st = e.state;
  if (!st) return;
  const world = e.world;
  const time = performance.now() / 1000;
  const p = st.player;
  const inside = st.playerBuilding >= 0;
  const cityLimit = MH * TILE;
  const sameWorld = (y: number) => (y >= cityLimit) === inside;

  const sh = e.screenShake;
  const ox = sh > 0.2 ? (Math.random() - 0.5) * sh : 0;
  const oy = sh > 0.2 ? (Math.random() - 0.5) * sh : 0;
  const camX = Math.round(e.cam.x * s) / s, camY = Math.round(e.cam.y * s) / s;

  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = inside ? "#000" : "#23301b";
  ctx.fillRect(0, 0, LW, LH);
  ctx.save();
  ctx.translate(Math.round(LW / 2 - camX * s + ox), Math.round(LH / 2 - camY * s + oy));
  ctx.scale(s, s);

  const halfW = LW / 2 / s, halfH = LH / 2 / s;
  const x0 = Math.max(0, Math.floor((camX - halfW) / TILE)), x1 = Math.min(MW - 1, Math.ceil((camX + halfW) / TILE));
  const y0 = Math.max(0, Math.floor((camY - halfH) / TILE)), y1 = Math.min(GH - 1, Math.ceil((camY + halfH) / TILE));
  const inView = (wx: number, wy: number, m = 60) => wx > camX - halfW - m && wx < camX + halfW + m && wy > camY - halfH - m && wy < camY + halfH + m;

  drawList.length = 0;

  if (!inside) {
    /* ------------------------------ ground chunks (64 px per tile) ------------------------------ */
    const c0 = Math.max(0, Math.floor(x0 / CHUNK_T)), c1 = Math.min(Math.ceil(MW / CHUNK_T), Math.floor(x1 / CHUNK_T));
    const r0 = Math.max(0, Math.floor(y0 / CHUNK_T)), r1 = Math.min(Math.ceil(MH / CHUNK_T), Math.floor(y1 / CHUNK_T));
    for (let cy = r0; cy <= r1; cy++) {
      for (let cx = c0; cx <= c1; cx++) {
        const chCv = getChunk(world, cx, cy);
        ctx.drawImage(chCv, cx * CHUNK_T * TILE, cy * CHUNK_T * TILE, CHUNK_T * TILE, CHUNK_T * TILE);
      }
    }
    // animated water sparkles
    ctx.fillStyle = "rgba(190,250,244,.8)";
    for (let ty = y0; ty <= y1; ty++) {
      for (let tx = x0; tx <= x1; tx++) {
        if (world.tiles[ty * MW + tx] !== T.WATER) continue;
        const ph = Math.floor(time * 1.4 + (tx * 7 + ty * 13) % 5) % 4;
        if (ph === 0) ctx.fillRect(tx * TILE + 6, ty * TILE + 8, 4, 2);
      }
    }
    // ground decals (gore, bodies, trash bags, planks…)
    for (const pr of world.props) {
      if (!GROUND_DECOR.has(pr.kind)) continue;
      const wx = pr.tx * TILE + 16, wy = pr.ty * TILE + 16;
      if (!inView(wx, wy, 30)) continue;
      const im = pxImg(pr.kind);
      if (!im) continue;
      const dispTex = pr.kind === "corpse_0" || pr.kind === "corpse_1" || pr.kind === "corpse_2" ? 26
        : pr.kind.startsWith("gore") ? 13 : pr.kind === "planks" ? 14 : 11;
      const wW = dispTex * 2, hW = wW * (im.height / im.width);
      ctx.drawImage(im, wx - wW / 2, wy - hW / 2, wW, hW);
    }
    // gas canopy roofs on the ground layer so pumps & players underneath stay visible
    for (const can of world.canopies) {
      const wx = can.x * TILE, wy = can.y * TILE, ww = can.w * TILE, wh = can.h * TILE;
      if (!inView(wx + ww / 2, wy + wh / 2, 150)) continue;
      const im = canopySprite(can.w, can.h, can.label);
      ctx.drawImage(im, wx, wy, ww, wh);
      ctx.fillStyle = "#4b5262";
      for (const [ox2, oy2] of [[6, 6], [ww - 12, 6], [6, wh - 26], [ww - 12, wh - 26]]) ctx.fillRect(wx + ox2, wy + oy2, 6, 16);
    }
  } else {
    /* ------------------------------ the interior: floors, walls, exit (everything else is black) ------------------------------ */
    drawInteriorTiles(ctx, world, st.playerBuilding, x0, x1, y0, y1, time);
  }

  // combat blood decals
  for (const d of e.decals) {
    if (!inView(d.x, d.y, 30) || !sameWorld(d.y)) continue;
    const im = pxImg("gore_" + (((d.v | 0) % 3 + 3) % 3));
    if (im) { ctx.globalAlpha = 0.9; ctx.drawImage(im, d.x - 14, d.y - 12, 28, 24); ctx.globalAlpha = 1; }
  }

  // dropped items
  for (const gIt of st.ground) {
    if (!inView(gIt.x, gIt.y, 30) || !sameWorld(gIt.y)) continue;
    const def = ITEMS[gIt.id];
    const bob = Math.sin(time * 3 + gIt.x) * 1.5;
    ctx.fillStyle = "rgba(0,0,0,.22)"; ctx.beginPath(); ctx.ellipse(gIt.x, gIt.y + 8, 9, 3.5, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "rgba(255,214,110,.14)"; ctx.beginPath(); ctx.arc(gIt.x, gIt.y, 15, 0, Math.PI * 2); ctx.fill();
    ctx.drawImage(itemIcon(gIt.id, def?.cat as never), Math.round(gIt.x - 13), Math.round(gIt.y - 15 + bob), 26, 26);
  }

  // dead bodies from combat
  for (const c of e.corpses) {
    if (!inView(c.x, c.y, 40) || !sameWorld(c.y)) continue;
    const im = pxImg("corpse_" + (c.kind === "zombie" ? 0 : 1));
    if (im) ctx.drawImage(im, c.x - 24, c.y - 16, 48, 32);
  }

  // doors between rooms & barricades (the street doors belong to the building painter)
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const b = world.barriers.get(bkey(x, y));
      if (!b || b.portal || b.kind === "window") continue;
      const barBi = world.bAt[y * MW + x];
      if (barBi >= 0 && barBi !== st.playerBuilding) continue;
      const px = x * TILE, py = y * TILE;
      if (b.kind === "door") {
        ctx.drawImage(doorTex(b.horiz, b.open, b.hp <= 0), px, py, TILE + 0.45, TILE + 0.45);
      } else {
        const im = pxImg(b.kind === "wall" ? "barrier" : "planks");
        if (im) drawBottomCenter(ctx, im, px + 16, py + 26);
        if (b.kind === "barricade") { ctx.fillStyle = "#7a5331"; ctx.fillRect(px + 3, py + 8, TILE - 6, 5); ctx.fillRect(px + 3, py + 18, TILE - 6, 5); }
      }
    }
  }

  // ground clutter built by the player
  for (const bt of st.built) {
    const px = bt.x * TILE, py = bt.y * TILE;
    if (!inView(px + 16, py + 16) || !sameWorld(py)) continue;
    if (bt.kind === "garden") { const cr = pxImg("crop"); if (cr) ctx.drawImage(cr, px, py, TILE, TILE); }
    if (bt.kind === "trap") { ctx.fillStyle = "#aeb7c0"; ctx.fillRect(px + 6, py + 12, 20, 4); ctx.fillRect(px + 12, py + 6, 8, 16); }
  }

  if (!inside) {
    /* ------------------------------ exteriors (small houses seen from the street) ------------------------------ */
    const view = { l: camX - halfW - 40, r: camX + halfW + 40, t: camY - halfH - 80, b: camY + halfH + 140 };
    const pushY = (y: number, f: () => void) => { drawList.push({ y, f }); };
    for (let bi = 0; bi < world.buildings.length; bi++) {
      const b = world.buildings[bi];
      const bx = b.x * TILE, by = b.y * TILE, bw = b.w * TILE, bh = b.h * TILE;
      if (bx + bw < view.l || bx > view.r || by + bh < view.t || by > view.b) continue;
      drawBuildingYard(ctx, world, b, true, view, pushY);
      drawList.push({ y: (b.y + b.h) * TILE + 8, f: () => drawBuildingExterior(ctx, world, b, view) });
    }

    // trees on grid tiles
    for (let ty = y0; ty <= y1; ty++) {
      for (let tx = x0; tx <= x1; tx++) {
        const kind = world.trees[ty * MW + tx];
        if (!kind) continue;
        const wx = tx * TILE + 16, baseY = ty * TILE + 26;
        drawList.push({ y: baseY, f: () => drawTreeAt(ctx, kind, tx, ty, wx, baseY, p) });
      }
    }

    // props (fences, street furniture, park pieces, pumps, tents…)
    for (let i = 0; i < world.props.length; i++) {
      const pr = world.props[i];
      if (GROUND_DECOR.has(pr.kind) || pr.kind === "bush_none") continue;
      const wx = pr.tx * TILE + 16, wy = pr.ty * TILE + 20;
      if (!inView(wx, wy, 80)) continue;
      const pbi = world.bAt[pr.ty * MW + pr.tx];
      if (pbi >= 0 && pr.kind !== "_corner") continue;
      const isFence = pr.kind.includes("fence");
      const sortY = isFence ? pr.ty * TILE + 19 : pr.ty * TILE + 27;
      drawList.push({ y: sortY, f: () => drawPropAt(ctx, pr.kind, pr.tx, pr.ty) });
    }
  } else {
    // furniture of the room you are in (64 px pieces, one tile deep)
    const b = world.buildings[st.playerBuilding];
    for (const f of b.furniture) {
      const cx = (f.x + f.w / 2) * TILE, baseY = (f.y + 1) * TILE - 2;
      if (!inView(cx, baseY, 80)) continue;
      drawList.push({
        y: baseY,
        f: () => {
          const tex = furnitureTex(f.kind, f.w, 1, (f.x * 5 + f.y * 3) & 3);
          ctx.fillStyle = "rgba(0,0,0,.22)"; ctx.fillRect(f.x * TILE + 2, f.y * TILE + TILE - 5, f.w * TILE - 2, 5);
          ctx.drawImage(tex, f.x * TILE, f.y * TILE, f.w * TILE, TILE);
          if (f.container && !st.looted[f.id]) {
            const a = 0.5 + 0.5 * Math.sin(time * 5 + f.x);
            const mx = (f.x + f.w / 2) * TILE;
            ctx.fillStyle = `rgba(255, 215, 96, ${0.65 + a * 0.35})`;
            ctx.beginPath(); ctx.moveTo(mx, f.y * TILE - 6 - a * 2); ctx.lineTo(mx + 4, f.y * TILE - 1 - a * 2); ctx.lineTo(mx, f.y * TILE + 4 - a * 2); ctx.lineTo(mx - 4, f.y * TILE - 1 - a * 2); ctx.closePath(); ctx.fill();
          }
        },
      });
    }
  }

  // player-built props (campfires, beds, boxes, lights, generators)
  for (const bt of st.built) {
    const wx = bt.x * TILE + 16, wy = bt.y * TILE + 26;
    if (!inView(wx, wy) || !sameWorld(wy)) continue;
    drawList.push({
      y: wy,
      f: () => {
        if (bt.kind === "campfire") drawCampfirePx(ctx, wx, wy, time);
        else if (bt.kind === "box" || bt.kind === "crate") { const im = pxImg("furn_crate"); if (im) drawBottomCenter(ctx, im, wx, wy); }
        else if (bt.kind === "bed") { const im = pxImg("furn_bed_b"); if (im) drawBottomCenter(ctx, im, wx, wy); }
        else if (bt.kind === "collector") { const im = pxImg("bin"); if (im) drawBottomCenter(ctx, im, wx, wy); }
        else if (bt.kind === "generator" || bt.kind === "machine") { const im = pxImg("furn_machine"); if (im) drawBottomCenter(ctx, im, wx, wy); }
        else if (bt.kind === "light" || bt.kind === "lamp") { const im = pxImg("lamp"); if (im) drawBottomCenter(ctx, im, wx, wy); }
      },
    });
  }

  // vehicles, zombies, survivors, player
  if (!inside) {
    for (const v of st.vehicles) {
      if (!inView(v.x, v.y, 130)) continue;
      drawList.push({ y: v.y, f: () => drawVehicle(ctx, v, time) });
    }
  }
  for (const z of st.zombies) {
    if (z.dead || !inView(z.x, z.y, 60) || !sameWorld(z.y)) continue;
    drawList.push({ y: z.y, f: () => drawZombie(ctx, z) });
  }
  for (const s2 of st.survivors) {
    if (s2.dead || !inView(s2.x, s2.y, 60) || !sameWorld(s2.y)) continue;
    drawList.push({ y: s2.y, f: () => drawPerson(ctx, s2, false) });
  }
  if (!p.dead && !st.driving) drawList.push({ y: p.y, f: () => drawPerson(ctx, p, true) });

  drawList.sort((a, b) => a.y - b.y);
  for (let i = 0; i < drawList.length; i++) drawList[i].f();

  /* ------------------------------ particles, swing arcs, noise rings ------------------------------ */
  for (const n of st.noises) {
    if (n.s < 35 || n.t > 1.3 || !sameWorld(n.y)) continue;
    const a = (1 - n.t / 1.3) * 0.25;
    ctx.strokeStyle = `rgba(232,163,61,${a})`; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(n.x, n.y, Math.min(n.r, 20 + n.t * 190), 0, Math.PI * 2); ctx.stroke();
  }
  if (p.swing > 0) {
    ctx.save();
    ctx.strokeStyle = "rgba(245,240,225,.7)"; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.arc(p.x, p.y - 6, 30, p.aim - 0.8, p.aim + 0.8); ctx.stroke();
    ctx.restore();
  }
  for (const pt of e.particles) {
    if (!sameWorld(pt.y)) continue;
    ctx.globalAlpha = clamp(pt.life / pt.max, 0, 1);
    ctx.fillStyle = pt.c;
    ctx.fillRect(Math.round(pt.x * s) / s, Math.round(pt.y * s) / s, pt.s * 1.2, pt.s * 1.2);
  }
  ctx.globalAlpha = 1;

  // build placement ghost
  if (st.buildMode) {
    const wp = e.screenToWorld(e.mouse.sx, e.mouse.sy);
    const tx = Math.floor(wp.x / TILE), ty = Math.floor(wp.y / TILE);
    const near = Math.hypot(tx * TILE + 16 - p.x, ty * TILE + 16 - p.y) <= 5 * TILE;
    const ok = near && !e.circleSolid(tx * TILE + 16, ty * TILE + 16, 8) && !world.barriers.has(bkey(tx, ty));
    ctx.globalAlpha = 0.8;
    ctx.fillStyle = ok ? "rgba(232,163,61,.35)" : "rgba(168,59,42,.45)";
    ctx.fillRect(tx * TILE, ty * TILE, TILE, TILE);
    ctx.restore();
    ctx.save();
    ctx.globalAlpha = 1;
  } else {
    ctx.restore();
    ctx.save();
  }

  // screen-space lighting, weather & overlays
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.imageSmoothingEnabled = false;
  drawLighting(e, ctx, LW, LH, s, camX, camY, inside);
  if (!inside) drawWeather(e, ctx, LW, LH, time);

  // floaters (damage numbers, xp)
  ctx.font = `600 ${Math.round(11 * U)}px "IBM Plex Mono", monospace`;
  ctx.textAlign = "center";
  for (const f of e.floaters) {
    const sx = LW / 2 + (f.x - camX) * s, sy = LH / 2 + (f.y - camY) * s;
    ctx.globalAlpha = clamp(1 - f.t / 1.15, 0, 1);
    ctx.fillStyle = "rgba(0,0,0,.8)"; ctx.fillText(f.text, sx + 1, sy + 1);
    ctx.fillStyle = f.c; ctx.fillText(f.text, sx, sy);
  }
  ctx.globalAlpha = 1; ctx.textAlign = "left";

  // vignette
  const vg = ctx.createRadialGradient(LW / 2, LH / 2, Math.min(LW, LH) * 0.42, LW / 2, LH / 2, Math.max(LW, LH) * 0.85);
  vg.addColorStop(0, "rgba(0,0,0,0)"); vg.addColorStop(1, inside ? "rgba(0,0,0,.55)" : "rgba(6,8,12,.42)");
  ctx.fillStyle = vg; ctx.fillRect(0, 0, LW, LH);

  // objective marker (diamond / edge chevron) - only on the street
  const obj = inside ? null : st.quests.find((q) => !q.done && q.x !== undefined);
  if (obj && obj.x !== undefined) {
    const qx = obj.x ?? p.x, qy = obj.y ?? p.y;
    const ox2 = LW / 2 + (qx - camX) * s, oy2 = LH / 2 + (qy - camY) * s;
    const inScr = ox2 > 30 * U && ox2 < LW - 30 * U && oy2 > 40 * U && oy2 < LH - 30 * U;
    const ang = Math.atan2(oy2 - LH / 2, ox2 - LW / 2);
    const rr = Math.min(LW, LH) * 0.38;
    const ax = inScr ? ox2 : LW / 2 + Math.cos(ang) * rr;
    const ay = inScr ? oy2 : LH / 2 + Math.sin(ang) * rr;
    ctx.save(); ctx.translate(ax, ay);
    if (!inScr) ctx.rotate(ang);
    ctx.strokeStyle = "rgba(232,163,61,.9)"; ctx.lineWidth = 1.6 * U;
    ctx.beginPath();
    if (inScr) { ctx.moveTo(0, -6 * U); ctx.lineTo(6 * U, 0); ctx.lineTo(0, 6 * U); ctx.lineTo(-6 * U, 0); ctx.closePath(); }
    else { ctx.moveTo(-4 * U, -5 * U); ctx.lineTo(3 * U, 0); ctx.lineTo(-4 * U, 5 * U); }
    ctx.stroke(); ctx.restore();
    ctx.font = `600 ${Math.round(10 * U)}px "IBM Plex Mono", monospace`; ctx.textAlign = "center";
    const label = `${Math.round(Math.hypot(qx - p.x, qy - p.y) / TILE)} m`;
    ctx.fillStyle = "rgba(11,14,20,.8)"; ctx.fillRect(ax - 16 * U, ay - 21 * U, 32 * U, 13 * U);
    ctx.fillStyle = "#e8a33d"; ctx.fillText(label, ax, ay - 11 * U); ctx.textAlign = "left";
  }

  // crosshair
  const toBuf = LW / (cv.clientWidth || LW);
  if (!e.isTouch && !st.buildMode) {
    const mx = e.mouse.sx * toBuf, my = e.mouse.sy * toBuf;
    const a1 = 10 * U, a2 = 3.5 * U;
    ctx.strokeStyle = "rgba(0,0,0,.65)"; ctx.lineWidth = 3 * U;
    ctx.beginPath(); ctx.moveTo(mx - a1, my); ctx.lineTo(mx - a2, my); ctx.moveTo(mx + a2, my); ctx.lineTo(mx + a1, my); ctx.moveTo(mx, my - a1); ctx.lineTo(mx, my - a2); ctx.moveTo(mx, my + a2); ctx.lineTo(mx, my + a1); ctx.stroke();
    ctx.strokeStyle = "rgba(245,238,222,.95)"; ctx.lineWidth = 1.2 * U;
    ctx.stroke();
    ctx.fillStyle = "#e8a33d"; ctx.fillRect(mx - 1.2 * U, my - 1.2 * U, 2.4 * U, 2.4 * U);
  }

  if (st.hurtFlash > 0) { ctx.fillStyle = `rgba(168,59,42,${st.hurtFlash * 0.34})`; ctx.fillRect(0, 0, LW, LH); }
  if (p.hp < p.maxHp * 0.3) { const a = 0.2 + Math.sin(time * 3.4) * 0.1; ctx.strokeStyle = `rgba(180,40,30,${a})`; ctx.lineWidth = 6 * U; ctx.strokeRect(3 * U, 3 * U, LW - 6 * U, LH - 6 * U); }
  if (st.sleepT > 0) {
    ctx.fillStyle = "rgba(11,14,20,.78)"; ctx.fillRect(0, 0, LW, LH);
    ctx.fillStyle = "#e7e0d1"; ctx.font = `400 ${Math.round(16 * U)}px "IBM Plex Mono", monospace`; ctx.textAlign = "center"; ctx.fillText("a dormir…", LW / 2, LH / 2); ctx.textAlign = "left";
  }
  if (e.fadeT > 0) { ctx.fillStyle = `rgba(0,0,0,${Math.min(1, e.fadeT)})`; ctx.fillRect(0, 0, LW, LH); }
  if (st.ended) { ctx.fillStyle = "rgba(11,14,20,.82)"; ctx.fillRect(0, 0, LW, LH); }
  ctx.restore();
}

/* -------------------------- trees & props */
function drawTreeAt(g: G, kind: number, tx: number, ty: number, wx: number, baseY: number, p: Actor) {
  const name = kind === 2 ? "tree_pine" : kind === 3 ? "tree_autumn" : kind === 4 ? "tree_dark" : (hash2(tx, ty, 31) < 0.5 ? "tree_oak_0" : "tree_oak_1");
  const im = pxImg(name);
  // ground shadow
  g.fillStyle = "rgba(14,22,10,.30)";
  g.beginPath(); g.ellipse(wx + 6, baseY - 2, 34, 11, 0, 0, Math.PI * 2); g.fill();
  if (!im) return;
  const hW = im.height / 2, wW = im.width / 2;
  const topY = baseY - hW;
  // canopy translucency when the player walks behind the foliage
  const behind = p.y < baseY + 4 && p.y > topY + 24 && Math.abs(p.x - wx) < wW / 2 + 8;
  g.save();
  if (behind) g.globalAlpha = 0.48;
  drawBottomCenter(g, im, wx, baseY);
  g.restore();
}

function drawPropAt(g: G, kind: string, tx: number, ty: number) {
  const name = PROP_DRAW_NAME[kind] || kind;
  if (kind === "pfence_h" || kind === "wfence_h" || kind === "chain_h" || kind === "pfence_v" || kind === "wfence_v" || kind === "chain_v") {
    const im = pxImg(name);
    if (im) g.drawImage(im, tx * TILE, ty * TILE, TILE, TILE);
    return;
  }
  if (kind === "_corner") {
    const im = pxImg("pfence_post");
    if (im) g.drawImage(im, tx * TILE, ty * TILE, TILE, TILE);
    return;
  }
  const im = pxImg(name);
  if (!im) return;
  if (kind.startsWith("bush")) { drawBottomCenter(g, im, tx * TILE + 16, ty * TILE + 26); return; }
  if (kind === "kiosk" || kind === "busstop" || kind === "billboard") drawBottomCenter(g, im, tx * TILE + 16, ty * TILE + 28);
  else drawBottomCenter(g, im, tx * TILE + 16, ty * TILE + 26);
}

/* -------------------------- vehicles & characters (64 px sprites) */
function vehicleSprite(v: Vehicle): { img: HTMLCanvasElement; body: number } {
  const col = v.body || "#8a3b32";
  switch (v.kind) {
    case "pickup": return { img: vehicleTex("pickup", col), body: 112 };
    case "van": return { img: vehicleTex("van", col), body: 116 };
    case "ambulance": return { img: vehicleTex("ambulance", col), body: 116 };
    case "camper": return { img: vehicleTex("camper", col), body: 148 };
    case "police": return { img: vehicleTex("police", col), body: 112 };
    case "moto": return { img: vehicleTex("moto", col), body: 58 };
    case "bus": return { img: vehicleTex("van", "#e8b428"), body: 116 };
    case "fire": case "firetruck": return { img: vehicleTex("van", "#c0392b"), body: 116 };
    case "suv": return { img: vehicleTex("suv", col), body: 112 };
    default: return { img: vehicleTex("car", col), body: 112 };
  }
}

function drawVehicle(g: G, v: Vehicle, time: number) {
  const { hl, hw } = vehDims(v.kind);
  const { img, body } = vehicleSprite(v);
  const k = (hl * 2) / body; // world units per sprite pixel
  const ww = img.width * k, hh = img.height * k;
  g.save();
  g.translate(v.x, v.y);
  g.rotate(v.angle);
  // soft ground shadow
  g.fillStyle = "rgba(0,0,0,.30)";
  g.beginPath(); g.ellipse(2, 4, hl * 1.02, hw * 1.12, 0, 0, Math.PI * 2); g.fill();
  g.drawImage(img, -ww / 2, -hh / 2, ww, hh);
  // dented / wrecked cars get darker
  if (v.hp < v.maxHp * 0.5) { g.fillStyle = `rgba(20,12,8,${0.12 + (1 - v.hp / v.maxHp) * 0.22})`; g.fillRect(-hl, -hw, hl * 2, hw * 2); }
  g.restore();
  if (v.hp < v.maxHp * 0.35) {
    const a = 0.35 + 0.25 * Math.sin(time * 8);
    g.fillStyle = `rgba(40,38,48,${a})`;
    g.beginPath(); g.arc(v.x + Math.cos(v.angle) * 16, v.y + Math.sin(v.angle) * 16 - 6 - ((time * 20) % 8), 4 + ((time * 6) % 3), 0, Math.PI * 2); g.fill();
  }
  if (v.honk > 0) {
    g.strokeStyle = `rgba(255,230,150,${v.honk})`; g.lineWidth = 2;
    g.beginPath(); g.arc(v.x, v.y, 30 + (1 - v.honk) * 20, -0.6, 0.6); g.stroke();
  }
}

const feetMemo = new WeakMap<HTMLCanvasElement, number>();
function feetRow(cv: HTMLCanvasElement): number {
  let v = feetMemo.get(cv);
  if (v === undefined) {
    v = cv.height - 1;
    const d = cv.getContext("2d")!.getImageData(0, 0, cv.width, cv.height).data;
    outer: for (let y = cv.height - 1; y >= 0; y--) for (let x = 0; x < cv.width; x++) if (d[(y * cv.width + x) * 4 + 3] > 40) { v = y; break outer; }
    feetMemo.set(cv, v);
  }
  return v;
}

const PERSON = 40; // world units for a 64 px sprite (a person is a little taller than one tile)
const MELEE_SPIN = 0.9;

function drawPerson(g: G, a: Actor, isPlayer: boolean) {
  const wid = equippedWeapon(a)?.id || null;
  const armed = !!wid && wid !== "fist";
  const gun = !!wid && ["pistol", "revolver", "shotgun", "hunting", "smg", "auto", "rifle", "molotov"].includes(wid);
  const moving = Math.hypot(a.vx, a.vy) > 8;
  const dir = dirOf(armed ? a.aim : a.angle);
  const frame = moving ? Math.floor(a.walk * 0.9) & 3 : 0;
  const has = (id: string) => a.inventory.some((i) => i.id === id);
  const opts: PersonOpts = {
    skin: a.skin, hair: a.hair, shirt: a.color,
    style: a.look?.style, beard: a.look?.beard, female: !!a.look?.female,
    hat: has("cap") ? "Boné" : a.look?.hat, glasses: !!a.look?.glasses,
    backpack: has("backpack") || has("packbig"), vest: has("vest"), helmet: has("helmet"), coat: has("coat"),
    armed,
  };
  const im = humanTex(opts, dir, frame);
  const feet = feetRow(im);
  const k = PERSON / im.width;
  const left = a.x - PERSON / 2, top = a.y + 4 - feet * k;
  // soft contact shadow
  g.fillStyle = "rgba(0,0,0,.30)";
  g.beginPath(); g.ellipse(a.x, a.y + 3, 11, 4.5, 0, 0, Math.PI * 2); g.fill();
  if (isPlayer) {
    g.strokeStyle = "rgba(255,190,60,.95)"; g.lineWidth = 1.8;
    g.beginPath(); g.ellipse(a.x, a.y + 3, 14, 6, 0, 0, Math.PI * 2); g.stroke();
  }
  const weapon = () => {
    if (!armed || !wid) return;
    const ht = heldTex(wid);
    if (!ht) return;
    const hx = a.x + Math.cos(a.aim) * 9, hy = a.y - 9 + Math.sin(a.aim) * 6;
    const sx = a.x + (dir === 3 ? 3 : dir === 2 ? -3 : dir === 0 ? 4 : -4), sy = a.y - 14;
    g.strokeStyle = a.color; g.lineWidth = 4.2; g.lineCap = "round";
    g.beginPath(); g.moveTo(sx, sy); g.lineTo(hx, hy); g.stroke(); g.lineCap = "butt";
    g.save(); g.translate(hx, hy);
    const flip = Math.cos(a.aim) < 0;
    g.rotate(a.aim + (gun ? 0 : a.swing > 0 ? 0 : MELEE_SPIN * (flip ? -1 : 1)));
    if (flip) g.scale(1, -1);
    g.drawImage(ht, gun ? -6 : -10, -16, 32, 32);
    g.restore();
    g.fillStyle = a.skin; g.beginPath(); g.arc(hx, hy, 2.5, 0, Math.PI * 2); g.fill();
  };
  if (dir === 1) weapon();
  g.drawImage(im, left, top, PERSON, PERSON);
  if (dir !== 1) weapon();
  if (a.hitFlash > 0) {
    g.save(); g.globalCompositeOperation = "lighter"; g.globalAlpha = clamp(a.hitFlash * 3, 0, 0.85);
    g.drawImage(im, left, top, PERSON, PERSON); g.restore();
  }
  if (!isPlayer && a.hp < a.maxHp) {
    g.fillStyle = "#1b1520"; g.fillRect(a.x - 12, a.y - 40, 24, 4);
    g.fillStyle = "#7fb04a"; g.fillRect(a.x - 11, a.y - 39, Math.round(22 * clamp(a.hp / a.maxHp, 0, 1)), 2);
  }
}

function drawZombie(g: G, z: { x: number; y: number; angle: number; walk: number; type: string; hp: number; maxHp: number; hitFlash: number; state: string }) {
  const t = ZMAP[z.type] || ZMAP.shambler;
  const dir = dirOf(z.angle);
  const moving = z.state !== "idle";
  const frame = moving ? Math.floor(z.walk * 0.6) & 3 : 0;
  const im = zombieSprite(t, dir, frame);
  const feet = feetRow(im);
  const k = PERSON / im.width;
  const left = z.x - PERSON / 2, top = z.y + 4 - feet * k;
  g.fillStyle = "rgba(0,0,0,.30)";
  g.beginPath(); g.ellipse(z.x, z.y + 3, 11, 4.5, 0, 0, Math.PI * 2); g.fill();
  g.drawImage(im, left, top, PERSON, PERSON);
  if (z.hitFlash > 0) {
    g.save(); g.globalCompositeOperation = "lighter"; g.globalAlpha = clamp(z.hitFlash * 3, 0, 0.9);
    g.drawImage(im, left, top, PERSON, PERSON); g.restore();
  }
  if (z.state === "chase") {
    g.fillStyle = "#231420"; g.fillRect(z.x - 2.5, z.y - 50, 6, 11);
    g.fillStyle = "#ff4338"; g.fillRect(z.x - 1.5, z.y - 49, 4, 6); g.fillRect(z.x - 1.5, z.y - 41, 4, 3);
  }
  if (z.hp < z.maxHp) {
    g.fillStyle = "#1b1218"; g.fillRect(z.x - 11, z.y - 38, 22, 4);
    g.fillStyle = "#c93b32"; g.fillRect(z.x - 10, z.y - 37, Math.round(20 * clamp(z.hp / z.maxHp, 0, 1)), 2);
  }
}


function drawCampfirePx(g: G, x: number, y: number, t: number) {
  g.fillStyle = "rgba(0,0,0,.3)"; g.fillRect(x - 12, y - 2, 24, 6);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    g.fillStyle = "#8c877d"; g.fillRect(x + Math.cos(a) * 11 - 3, y - 3 + Math.sin(a) * 5, 6, 5);
  }
  g.fillStyle = "#4a301e"; g.fillRect(x - 10, y - 3, 20, 4);
  const fl = Math.sin(t * 14) * 3, f2 = Math.cos(t * 11) * 2;
  g.fillStyle = "#d94820"; g.fillRect(x - 8, y - 14 - fl, 16, 12); g.fillRect(x - 5, y - 20 - f2, 10, 8);
  g.fillStyle = "#f8a828"; g.fillRect(x - 5, y - 12 - f2, 10, 10);
  g.fillStyle = "#ffe98a"; g.fillRect(x - 2, y - 8, 5, 6);
}

/* -------------------------- lighting & weather (screen space on the canvas LW×LH) */
/* -------------------------- lighting & weather (screen space on canvas LW×LH) */
let lightCv: HTMLCanvasElement | null = null;
let lightCtx: CanvasRenderingContext2D | null = null;

function drawLighting(e: Engine, ctx: G, W: number, H: number, z: number, camX: number, camY: number, indoor: boolean) {
  const st = e.state;
  const hour = st.time / 60;
  let dark = 0;
  if (hour < 5.4) dark = 0.86;
  else if (hour < 7.6) dark = 0.86 * (1 - (hour - 5.4) / 2.2);
  else if (hour < 17.4) dark = 0;
  else if (hour < 20.2) dark = 0.86 * ((hour - 17.4) / 2.8);
  else dark = 0.86;
  const wt = st.weather.type;
  if (wt === "fog") dark = Math.max(dark, 0.4);
  if (wt === "storm") dark = Math.max(dark, 0.36);
  if (wt === "rain") dark = Math.max(dark, 0.2);
  if (wt === "clouds") dark = Math.max(dark, 0.09);
  if (st.flash > 0) dark = Math.max(0, dark - st.flash * 0.25);
  if (indoor) dark = Math.max(0.05, dark * 0.45 + 0.07); // lamps and daylight leaking in keep rooms readable

  if (!indoor && hour > 16.2 && hour < 20.4) { ctx.fillStyle = `rgba(240,140,50,${0.10 * Math.sin(((hour - 16.2) / 4.2) * Math.PI)})`; ctx.fillRect(0, 0, W, H); }
  if (!indoor && hour > 5 && hour < 8) { ctx.fillStyle = `rgba(230,150,90,${0.08 * Math.sin(((hour - 5) / 3) * Math.PI)})`; ctx.fillRect(0, 0, W, H); }
  if (dark <= 0.02) return;

  if (!lightCv) { lightCv = document.createElement("canvas"); lightCtx = lightCv.getContext("2d")!; }
  if (lightCv.width !== W || lightCv.height !== H) { lightCv.width = W; lightCv.height = H; }
  const l = lightCtx!;
  l.globalCompositeOperation = "source-over";
  l.clearRect(0, 0, W, H);
  l.fillStyle = `rgba(9,12,26,${dark})`;
  l.fillRect(0, 0, W, H);
  l.globalCompositeOperation = "destination-out";

  const toScreen = (wx: number, wy: number) => ({ x: W / 2 + (wx - camX) * z, y: H / 2 + (wy - camY) * z });
  const lights: { x: number; y: number; r: number; a: number }[] = [];
  const p = st.player;
  const ps = toScreen(p.x, p.y);
  lights.push({ x: ps.x, y: ps.y, r: (indoor ? 150 : 95) * z, a: 0.88 });

  const cone = (sx: number, sy: number, ang: number, len: number, half: number) => {
    l.save(); l.beginPath(); l.moveTo(sx, sy); l.arc(sx, sy, len, ang - half, ang + half); l.closePath(); l.clip();
    const g = l.createRadialGradient(sx, sy, 8, sx, sy, len);
    g.addColorStop(0, "rgba(0,0,0,.98)"); g.addColorStop(0.55, "rgba(0,0,0,.6)"); g.addColorStop(1, "rgba(0,0,0,0)");
    l.fillStyle = g; l.fillRect(sx - len, sy - len, len * 2, len * 2); l.restore();
  };
  if (p.gear.includes("light_on") && !st.driving) cone(ps.x, ps.y, p.aim, 190 * z, 0.5);
  const dv = e.vehicle();
  if (dv) { const vs = toScreen(dv.x, dv.y); cone(vs.x, vs.y, dv.angle, 260 * z, 0.42); lights.push({ x: vs.x, y: vs.y, r: 50 * z, a: 0.6 }); }

  // street lamps glow at night!
  for (const pr of e.world.props) {
    if (indoor || pr.kind !== "lamp") continue;
    const wx = pr.tx * TILE + 16, wy = pr.ty * TILE + 10;
    if (wx < camX - W / z || wx > camX + W / z || wy < camY - H / z || wy > camY + H / z) continue;
    const sp = toScreen(wx, wy);
    lights.push({ x: sp.x, y: sp.y, r: 120 * z, a: 0.92 });
  }
  for (const b of st.built) {
    if (b.kind !== "campfire" && b.kind !== "light") continue;
    const s = toScreen(b.x * TILE + 16, b.y * TILE + 16);
    lights.push({ x: s.x, y: s.y, r: (b.kind === "campfire" ? 120 : 140) * z, a: 0.95 });
  }
  if (st.flash > 0.05) lights.push({ x: ps.x, y: ps.y, r: 220 * z, a: st.flash });

  for (const li of lights) {
    const g = l.createRadialGradient(li.x, li.y, 3, li.x, li.y, li.r);
    g.addColorStop(0, `rgba(0,0,0,${li.a})`); g.addColorStop(0.6, `rgba(0,0,0,${li.a * 0.5})`); g.addColorStop(1, "rgba(0,0,0,0)");
    l.fillStyle = g; l.fillRect(li.x - li.r, li.y - li.r, li.r * 2, li.r * 2);
  }
  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(lightCv, 0, 0, W, H);
  ctx.globalCompositeOperation = "lighter";
  for (const li of lights) {
    if (li.a < 0.5) continue;
    const g = ctx.createRadialGradient(li.x, li.y, 4, li.x, li.y, li.r * 0.8);
    g.addColorStop(0, `rgba(255,190,90,${0.15 * li.a})`); g.addColorStop(1, "rgba(255,190,90,0)");
    ctx.fillStyle = g; ctx.fillRect(li.x - li.r, li.y - li.r, li.r * 2, li.r * 2);
  }
  ctx.restore();
}

const rainPts = new Float32Array(640 * 4);
for (let i = 0; i < rainPts.length; i++) rainPts[i] = Math.random();

function drawWeather(e: Engine, ctx: G, W: number, H: number, t: number) {
  const wt = e.state.weather.type;
  if (wt === "rain" || wt === "storm") {
    const n = Math.min(240, Math.floor((W * H) / 5200)) * (wt === "storm" ? 1.7 : 1);
    ctx.strokeStyle = wt === "storm" ? "rgba(200,214,228,.42)" : "rgba(200,214,228,.3)";
    ctx.lineWidth = 1; ctx.beginPath();
    for (let i = 0; i < n; i++) {
      const j = (i & 63) * 4;
      const sx = (rainPts[j] * W + t * 220 * rainPts[j + 2]) % W;
      const sy = (rainPts[j + 1] * H + t * 820 * rainPts[j + 2]) % H;
      ctx.moveTo(sx, sy); ctx.lineTo(sx - 3, sy + 12);
    }
    ctx.stroke();
    if (wt === "storm" && (Math.sin(t * 0.7) > 0.997 || Math.sin(t * 1.9 + 2) > 0.999)) { ctx.fillStyle = "rgba(220,230,245,.35)"; ctx.fillRect(0, 0, W, H); }
  }
  if (wt === "fog") {
    ctx.fillStyle = "rgba(150,156,152,.28)"; ctx.fillRect(0, 0, W, H);
  }
}
