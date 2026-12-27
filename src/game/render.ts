// AFTERFALL — 2D Top-Down Pixel-Art Renderer (Death Road to Canada spirit + reference town layout).
// Ground is baked into 16×16-tile pixel-art chunks (fast & seam-free); buildings, trees, props,
// furniture, vehicles and people are drawn in Y-sorted layers from crisp pixel textures.
// Default art scale: 16 texels per world tile (TILE = 32 world units, 1 texel = 2 world units).

import type { Engine } from "./engine";
import { equippedWeapon } from "./engine";
import { TILE, MW, MH, bkey, T, GROUND_DECOR } from "./world";
import type { World } from "./world";
import type { Building, Actor, Vehicle } from "./types";
import { ZMAP, ITEMS } from "./data";
import { itemIcon } from "./art/items";
import { clamp, hash2 } from "./rng";
import { pxImg, preloadPx, pxAllLoaded } from "./art/px";
import { houseRoof, southFacadeTile, southFacKindOf, facadeColIdx, canopySprite } from "./art/pxhouses";
import { pxHuman, pxZombie, type Dir } from "./art/pxpeople";

type G = CanvasRenderingContext2D;

/* -------------------------- ground chunk baking (16×16 tiles -> 256×256 texels) */
const CHUNK_T = 16;
const CHUNK_PX = CHUNK_T * 16; // 256 texels
const chunkCache = new Map<string, HTMLCanvasElement>();
let chunksAllReady = false;

const ROLE_FLOOR: Record<string, string> = {
  kitchen: "lino", bath: "lino", locker: "lino", cells: "concrete",
  shopfloor: "shop_tile", hall: "shop_tile", reception: "shop_tile", class: "shop_tile", lecture: "shop_tile",
  dining: "wood_c", freezer: "clinic", ward: "clinic", theatre: "clinic", pharmacy: "clinic", clinic: "clinic", lab: "clinic",
  floor: "concrete", bay: "concrete", store: "concrete", backroom: "concrete", garage: "concrete", loft: "wood_c",
  office: "carpet_blue", meeting: "carpet_blue", command: "carpet_blue", control: "concrete",
  library: "wood_c", nave: "carpet_red", sacristy: "wood_b", living: "wood_a", bedroom: "wood_a",
};

function floorNameFor(_w: World, b: Building | null, x: number, y: number, t: number): string {
  if (t === T.CARPET && (!b || b.type !== "hospital")) return "carpet_red";
  let role = "living";
  if (b) {
    const r = b.rooms.find((rr) => x >= rr.x && x < rr.x + rr.w && y >= rr.y && y < rr.y + rr.h);
    if (r) role = r.role;
    if (b.type === "hospital") return role === "reception" ? "shop_tile" : "clinic";
    if (b.type === "supermarket" || b.type === "pharmacy" || b.type === "gas" || b.type === "shop") {
      if (role === "shopfloor") return "shop_tile";
    }
    if (b.type === "church") return role === "nave" ? "carpet_red" : "wood_b";
  }
  return ROLE_FLOOR[role] || "wood_a";
}

function pxCircle(g: G, cx: number, cy: number, r: number, col: string) {
  g.fillStyle = col;
  for (let i = 0; i < 96; i++) {
    const a = (i / 96) * Math.PI * 2;
    g.fillRect(Math.round(cx + Math.cos(a) * r), Math.round(cy + Math.sin(a) * r), 1, 1);
  }
}

function putTile(g: G, name: string, txPx: number, tyPx: number) {
  const im = pxImg(name);
  if (im) g.drawImage(im, txPx, tyPx, 16, 16);
  else { g.fillStyle = "#607a3e"; g.fillRect(txPx, tyPx, 16, 16); }
}

function buildChunk(w: World, cx: number, cy: number): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = CHUNK_PX; c.height = CHUNK_PX;
  const g = c.getContext("2d", { willReadFrequently: true })!;
  g.imageSmoothingEnabled = false;
  const tx0 = cx * CHUNK_T, ty0 = cy * CHUNK_T;

  for (let ly = 0; ly < CHUNK_T; ly++) {
    for (let lx = 0; lx < CHUNK_T; lx++) {
      const x = tx0 + lx, y = ty0 + ly;
      const px = lx * 16, py = ly * 16;
      const inMap = x >= 0 && y >= 0 && x < MW && y < MH;
      const i = inMap ? y * MW + x : 0;
      const t = inMap ? w.tiles[i] : T.GRASS;
      const hv = hash2(x, y, 17);

      if (t === T.ROAD) {
        const m = inMap ? w.roadMark[i] : 0;
        putTile(g, m === 1 ? "road_dash_h" : m === 2 ? "road_dash_v" : m === 3 ? "zebra_v" : m === 4 ? "zebra_h" : "road_plain", px, py);
        // apocalypse asphalt wear on unmarked tiles (keeps lane lines & crosswalks clean!)
        if (m === 0) {
          if (hv < 0.08) { // pothole / oil stain
            g.fillStyle = "#2c2636"; g.fillRect(px + 5, py + 6, 6, 4);
            g.fillStyle = "#4a4454"; g.fillRect(px + 5, py + 5, 5, 1);
            g.fillStyle = "#221d2b"; g.fillRect(px + 6, py + 7, 3, 2);
          } else if (hv < 0.2) { // hairline cracks
            g.fillStyle = "#2d2837";
            const sx = px + 2 + ((hv * 90) | 0) % 9, sy = py + 3 + ((x * 7 + y * 3) % 7);
            g.fillRect(sx, sy, 1, 4); g.fillRect(sx + 1, sy + 3, 3, 1); g.fillRect(sx + 3, sy + 2, 1, 3);
          }
        }
      } else if (t === T.TARMAC) {
        putTile(g, "tarmac", px, py);
        if (hv < 0.05) { g.fillStyle = "rgba(25,20,32,.45)"; g.fillRect(px + 3, py + 5, 7, 5); }
      } else if (t === T.SIDE) {
        putTile(g, "side", px, py);
        // sidewalk curb along asphalt neighbors
        const isR = (nx: number, ny: number) => nx >= 0 && ny >= 0 && nx < MW && ny < MH && w.tiles[ny * MW + nx] === T.ROAD;
        const curbCol = "#d0c8b8", sideCol = "#a39a8a", darkCol = "#70685c";
        if (isR(x, y + 1)) { g.fillStyle = darkCol; g.fillRect(px, py + 15, 16, 1); g.fillStyle = curbCol; g.fillRect(px, py + 12, 16, 3); }
        if (isR(x, y - 1)) { g.fillStyle = curbCol; g.fillRect(px, py, 16, 3); g.fillStyle = sideCol; g.fillRect(px, py + 3, 16, 1); }
        if (isR(x - 1, y)) { g.fillStyle = curbCol; g.fillRect(px, py, 3, 16); g.fillStyle = darkCol; g.fillRect(px - 1, py, 1, 16); }
        if (isR(x + 1, y)) { g.fillStyle = darkCol; g.fillRect(px + 15, py, 1, 16); g.fillStyle = curbCol; g.fillRect(px + 13, py, 3, 16); }
        // weeds pushing through sidewalk slabs (apocalypse overgrowth!)
        if (hv < 0.16) {
          const wx = px + 2 + ((x * 13 + y * 7) % 11), wy = py + 2 + ((x * 5 + y * 11) % 11);
          g.fillStyle = "#5a7b38"; g.fillRect(wx, wy, 1, 2); g.fillRect(wx - 1, wy + 1, 1, 1); g.fillRect(wx + 1, wy + 1, 1, 1);
          g.fillStyle = "#88a852"; g.fillRect(wx, wy, 1, 1);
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
        const bi = w.bAt[i];
        const fn = floorNameFor(w, bi >= 0 ? w.buildings[bi] : null, x, y, t);
        putTile(g, fn, px, py);
        // soft interior wall shadow on floor
        const isW = (nx: number, ny: number) => nx >= 0 && ny >= 0 && nx < MW && ny < MH && w.tiles[ny * MW + nx] === T.WALL;
        if (isW(x, y - 1)) { g.fillStyle = "rgba(20,12,8,.32)"; g.fillRect(px, py, 16, 4); }
        if (isW(x - 1, y)) { g.fillStyle = "rgba(20,12,8,.2)"; g.fillRect(px, py, 3, 16); }
        if (isW(x + 1, y)) { g.fillStyle = "rgba(20,12,8,.15)"; g.fillRect(px + 14, py, 2, 16); }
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
  g.beginPath(); g.rect(0, 0, CHUNK_PX, CHUNK_PX); g.clip();
  g.restore();

  // Cleaner direct local texel drawing for lot lines & court lines:
  g.save();
  g.beginPath(); g.rect(0, 0, CHUNK_PX, CHUNK_PX); g.clip();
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
  if (!chunksAllReady) {
    // Never cache half-decoded chunks! Until every PNG in the pack is loaded, bake fresh.
    if (!pxAllLoaded()) return buildChunk(w, cx, cy);
    chunkCache.clear();
    chunksAllReady = true;
  }
  const k = w.seed + ":" + cx + ":" + cy;
  let c = chunkCache.get(k);
  if (!c) {
    c = buildChunk(w, cx, cy);
    // only cache when images are still available (they always are once chunksAllReady)
    chunkCache.set(k, c);
  }
  return c;
}

/* -------------------------- helpers to blit pixel sprites 1:1 on canvas */
let S_SCALE = 0.5; // world -> canvas texel scale for the frame

/** Draw sprite so its bottom-center sits at world (cx, baseY), 1:1 texels on canvas at S_SCALE = 0.5. */
function drawBottomCenter(g: G, img: { width: number; height: number }, cx: number, baseY: number) {
  const wWorld = img.width / S_SCALE, hWorld = img.height / S_SCALE;
  g.drawImage(img as CanvasImageSource, cx - wWorld / 2, baseY - hWorld, wWorld, hWorld);
}

const drawList: { y: number; f: () => void }[] = [];

const FURN_FOR_KIND = (fKind: string, fx: number, fy: number): string => {
  if (fKind === "bed") return ["furn_bed_b", "furn_bed_r", "furn_bed_g"][(fx * 7 + fy * 13) % 3];
  if (fKind === "pew" || fKind === "altar" || fKind === "bookshelf" || fKind === "shelf" || fKind === "sofa" || fKind === "table" ||
    fKind === "counter" || fKind === "desk" || fKind === "wardrobe" || fKind === "cupboard" || fKind === "dresser" ||
    fKind === "nightstand" || fKind === "fridge" || fKind === "stove" || fKind === "sink" || fKind === "toilet" ||
    fKind === "tv" || fKind === "cabinet" || fKind === "locker" || fKind === "crate" || fKind === "pallet" ||
    fKind === "register" || fKind === "machine" || fKind === "rack" || fKind === "workbench" || fKind === "medstation" ||
    fKind === "gunbench" || fKind === "mechanic" || fKind === "bench" || fKind === "medbed") {
    return "furn_" + fKind;
  }
  return "furn_crate";
};

function vehicleSprite(v: Vehicle): string {
  switch (v.kind) {
    case "bus": return "veh_bus";
    case "police": return "veh_police";
    case "ambulance": return "veh_ambulance";
    case "fire": case "firetruck": return "veh_fire";
    case "van": return "veh_van";
    case "camper": return "veh_camper";
    case "moto": return "veh_moto";
    case "pickup": {
      if (v.body === "#b8332e") return "veh_pickup_red";
      if (v.body === "#3c68a8") return "veh_pickup_blue";
      return "veh_pickup_red";
    }
    default: {
      if (v.body === "#c23c38" || v.body === "#b8332e") return "veh_car_red";
      if (v.body === "#3b74b8") return "veh_car_blue";
      if (v.body === "#3f8f5d") return "veh_car_green";
      if (v.body === "#dedbd2" || v.body === "#f0efe8") return "veh_car_white";
      if (v.body === "#e2b33c") return "veh_car_yellow";
      if (v.body === "#7d8490") return "veh_car_gray";
      const opts = ["veh_car_red", "veh_car_blue", "veh_car_green", "veh_car_white", "veh_car_gray"];
      let h = 0; for (let i = 0; i < v.id.length; i++) h = (h * 31 + v.id.charCodeAt(i)) | 0;
      return opts[(h >>> 0) % opts.length];
    }
  }
}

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
export function render(e: Engine) {
  preloadPx();
  const cv = e.canvas;
  const cw = cv.clientWidth || window.innerWidth;
  const ch = cv.clientHeight || window.innerHeight;
  if (cv.width !== cw || cv.height !== ch) e.resize();

  const ctx = e.ctx;
  ctx.imageSmoothingEnabled = false;
  const LW = cv.width, LH = cv.height;
  const s = (e as unknown as { worldScale?: () => number }).worldScale ? (e as unknown as { worldScale: () => number }).worldScale() : 0.5;
  S_SCALE = s;

  const st = e.state;
  if (!st) return;
  const world = e.world;
  const time = performance.now() / 1000;
  const p = st.player;

  const sh = e.screenShake;
  const ox = sh > 0.2 ? (Math.random() - 0.5) * sh * 0.5 : 0;
  const oy = sh > 0.2 ? (Math.random() - 0.5) * sh * 0.5 : 0;
  const camX = Math.round(e.cam.x / 2) * 2, camY = Math.round(e.cam.y / 2) * 2;

  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = "#23301b";
  ctx.fillRect(0, 0, LW, LH);
  ctx.save();
  ctx.translate(Math.round(LW / 2 - camX * s) + Math.round(ox), Math.round(LH / 2 - camY * s) + Math.round(oy));
  ctx.scale(s, s);

  const halfW = LW / 2 / s, halfH = LH / 2 / s;
  const x0 = Math.max(0, Math.floor((camX - halfW) / TILE)), x1 = Math.min(MW - 1, Math.ceil((camX + halfW) / TILE));
  const y0 = Math.max(0, Math.floor((camY - halfH) / TILE)), y1 = Math.min(MH - 1, Math.ceil((camY + halfH) / TILE));
  const inView = (wx: number, wy: number, m = 60) => wx > camX - halfW - m && wx < camX + halfW + m && wy > camY - halfH - m && wy < camY + halfH + m;

  drawList.length = 0;

  /* ------------------------------ ground chunks ------------------------------ */
  const c0 = Math.max(0, Math.floor(x0 / CHUNK_T)), c1 = Math.min(Math.ceil(MW / CHUNK_T), Math.floor(x1 / CHUNK_T));
  const r0 = Math.max(0, Math.floor(y0 / CHUNK_T)), r1 = Math.min(Math.ceil(MH / CHUNK_T), Math.floor(y1 / CHUNK_T));
  for (let cy = r0; cy <= r1; cy++) {
    for (let cx = c0; cx <= c1; cx++) {
      const chCv = getChunk(world, cx, cy);
      ctx.drawImage(chCv, cx * CHUNK_T * TILE, cy * CHUNK_T * TILE, CHUNK_T * TILE, CHUNK_T * TILE);
    }
  }

  // Animated water sparkles on visible pond tiles (cheap & lively)
  ctx.fillStyle = "rgba(190,250,244,.8)";
  for (let ty = y0; ty <= y1; ty++) {
    for (let tx = x0; tx <= x1; tx++) {
      const i = ty * MW + tx;
      if (world.tiles[i] !== T.WATER) continue;
      const ph = Math.floor(time * 1.4 + (tx * 7 + ty * 13) % 5) % 4;
      if (ph === 0) ctx.fillRect(tx * TILE + 6, ty * TILE + 8, 4, 2);
    }
  }

  // Ground decals (gore, bodies, trashbags, planks, tires...) — flat on ground before actors!
  for (const pr of world.props) {
    if (!GROUND_DECOR.has(pr.kind)) continue;
    const wx = pr.tx * TILE + 16, wy = pr.ty * TILE + 16;
    if (!inView(wx, wy, 30)) continue;
    const im = pxImg(pr.kind);
    if (!im) continue;
    // Display size in canvas texels (kept tasteful so clutter reads as small ground detail, not furniture!)
    const dispTex = pr.kind === "corpse_0" || pr.kind === "corpse_1" || pr.kind === "corpse_2" ? 26
      : pr.kind.startsWith("gore") ? 13 : pr.kind === "planks" ? 14 : 11;
    const wW = dispTex / S_SCALE, hW = wW * (im.height / im.width);
    ctx.drawImage(im, wx - wW / 2, wy - hW / 2, wW, hW);
  }

  // Gas canopy roofs on ground layer (clean 1:1 texels, exactly over forecourt) so pumps & players on top stay 100% visible!
  for (const can of world.canopies) {
    const wx = can.x * TILE, wy = can.y * TILE, ww = can.w * TILE, wh = can.h * TILE;
    if (!inView(wx + ww / 2, wy + wh / 2, 150)) continue;
    const im = canopySprite(can.w, can.h, can.label);
    ctx.drawImage(im, wx, wy, ww, wh);
    ctx.fillStyle = "#4b5262";
    for (const [ox, oy] of [[6, 6], [ww - 12, 6], [6, wh - 26], [ww - 12, wh - 26]]) ctx.fillRect(wx + ox, wy + oy, 6, 16);
  }

  // Combat blood decals
  for (const d of e.decals) {
    if (!inView(d.x, d.y, 30)) continue;
    const im = pxImg("gore_" + (((d.v | 0) % 3 + 3) % 3));
    if (im) { ctx.globalAlpha = 0.9; ctx.drawImage(im, d.x - 14, d.y - 12, 28, 24); ctx.globalAlpha = 1; }
  }

  // Dropped items on ground
  for (const gIt of st.ground) {
    if (!inView(gIt.x, gIt.y, 30)) continue;
    const def = ITEMS[gIt.id];
    const bob = Math.sin(time * 3 + gIt.x) * 2;
    ctx.fillStyle = "rgba(255,214,110,.16)";
    ctx.fillRect(gIt.x - 12, gIt.y - 12, 24, 24);
    ctx.drawImage(groundIcon(gIt.id, def?.cat), Math.round(gIt.x - 16), Math.round(gIt.y - 16 + bob), 32, 32);
  }

  // Dead bodies from combat
  for (const c of e.corpses) {
    if (!inView(c.x, c.y, 40)) continue;
    const im = pxImg("corpse_" + (c.kind === "zombie" ? 0 : 1));
    if (im) { ctx.drawImage(im, c.x - 24, c.y - 16, 48, 32); }
  }

  /* ------------------------------ interior walls (player's building) ------------------------------ */
  if (st.playerBuilding >= 0) {
    const ib = world.buildings[st.playerBuilding];
    for (let y = ib.y; y < ib.y + ib.h; y++) {
      for (let x = ib.x; x < ib.x + ib.w; x++) {
        const i = y * MW + x;
        if (world.tiles[i] !== T.WALL || world.bAt[i] !== st.playerBuilding) continue;
        const px = x * TILE, py = y * TILE;
        const sx = x * 16, sy = y * 16;
        // south outer wall uses facade tiles so windows/doors match what you saw outside!
        if (y === ib.y + ib.h - 1) {
          const kind = southFacKindOf(world, x, y);
          // draw interior version of facade tile so interior wall reads as wall inside
          const fac = southFacadeTile(ib.skin || ib.type, facadeColIdx(ib), kind);
          ctx.drawImage(fac, px, py, 32, 40);
          continue;
        }
        void sx; void sy;
        // interior wall cap + face
        ctx.fillStyle = "#5a4333"; ctx.fillRect(px, py, TILE, TILE);
        ctx.fillStyle = "#8b6b50"; ctx.fillRect(px, py, TILE, 8);
        ctx.fillStyle = "#a48566"; ctx.fillRect(px, py, TILE, 2);
        if (y + 1 < ib.y + ib.h && world.tiles[(y + 1) * MW + x] !== T.WALL) {
          // wall face facing room
          ctx.fillStyle = ib.type === "school" ? "#c5bba6" : "#d2c7b0";
          ctx.fillRect(px, py + 12, TILE, 20);
          ctx.fillStyle = "#3a2c22"; ctx.fillRect(px, py + 30, TILE, 2);
          ctx.fillStyle = "#5b4534"; ctx.fillRect(px, py + 28, TILE, 2);
        }
      }
    }
  }

  // Barriers (doors/windows/barricades) for outside world & player's current building
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const b = world.barriers.get(bkey(x, y));
      if (!b) continue;
      const barBi = world.bAt[y * MW + x];
      if (barBi >= 0 && barBi !== st.playerBuilding) continue; // baked on exterior facade of non-visited buildings
      const px = x * TILE, py = y * TILE;
      // skip south outer ring windows when inside? Draw them properly on wall:
      if (b.kind === "door") {
        const bSkin = barBi >= 0 ? (world.buildings[barBi].skin || world.buildings[barBi].type) : "house";
        const col = barBi >= 0 ? facadeColIdx(world.buildings[barBi]) : 2;
        const dcv = southFacadeTile(bSkin, col, b.open ? "doorOpen" : "doorClosed");
        // door orientation: vertical walls (horiz=false) draw rotated door sprite!
        if (!b.horiz && barBi !== st.playerBuilding) {
          ctx.save(); ctx.translate(px + 16, py + 16); ctx.rotate(Math.PI / 2); ctx.drawImage(dcv, -16, -20, 32, 40); ctx.restore();
        } else if (!b.horiz) {
          // interior partition door: draw crisp threshold frame + door leaf on vertical wall
          ctx.fillStyle = b.open ? "#1e1626" : "#6b432b";
          ctx.fillRect(px + 4, py, b.open ? 12 : 24, TILE);
          if (b.open) { ctx.fillStyle = "#c9b89e"; ctx.fillRect(px, py, 4, TILE); ctx.fillRect(px + 28, py, 4, TILE); }
        } else ctx.drawImage(dcv, px, py - 8, 32, 40);
      } else if (b.kind === "window") {
        ctx.fillStyle = "#e9e4da"; ctx.fillRect(px + 2, py + 4, TILE - 4, 24);
        ctx.fillStyle = "#2b405c"; ctx.fillRect(px + 5, py + 7, TILE - 10, 18);
        if (b.boarded) {
          ctx.save(); ctx.translate(px + 16, py + 16); ctx.rotate(-0.22);
          ctx.fillStyle = "#a47748"; ctx.fillRect(-15, -7, 30, 5);
          ctx.fillStyle = "#8d6138"; ctx.fillRect(-15, 1, 30, 5);
          ctx.fillStyle = "#2b211b"; ctx.fillRect(-12, -5, 2, 2); ctx.fillRect(10, -5, 2, 2);
          ctx.restore();
        }
      } else {
        const im = pxImg(b.kind === "wall" ? "barrier" : "planks");
        if (im) drawBottomCenter(ctx, im, px + 16, py + 26);
        if (b.kind === "barricade") { ctx.fillStyle = "#7a5331"; ctx.fillRect(px + 3, py + 8, TILE - 6, 5); ctx.fillRect(px + 3, py + 18, TILE - 6, 5); }
      }
    }
  }

  /* ------------------------------ ground clutter built by player ------------------------------ */
  for (const bt of st.built) {
    const px = bt.x * TILE, py = bt.y * TILE;
    if (!inView(px + 16, py + 16)) continue;
    if (bt.kind === "garden") { const cr = pxImg("crop"); if (cr) ctx.drawImage(cr, px, py, TILE, TILE); }
    if (bt.kind === "trap") { ctx.fillStyle = "#aeb7c0"; ctx.fillRect(px + 6, py + 12, 20, 4); ctx.fillRect(px + 12, py + 6, 8, 16); }
  }

  /* ------------------------------ EXTERIOR BUILDINGS, YARDS, TREES, PROPS, FURNITURE, VEHICLES, PEOPLE (Y-sorted) ------------------------------ */
  // Buildings (exteriors) whose roof is visible
  for (let bi = 0; bi < world.buildings.length; bi++) {
    const b = world.buildings[bi];
    if (bi === st.playerBuilding) continue;
    const bx = b.x * TILE, by = b.y * TILE, bw = b.w * TILE, bh = b.h * TILE;
    if (bx + bw < camX - halfW - 40 || bx > camX + halfW + 40 || by + bh < camY - halfH - 80 || by > camY + halfH + 140) continue;
    drawList.push({
      y: (b.y + b.h) * TILE + 8,
      f: () => drawBuildingExt(ctx, world, b),
    });
  }

  // Trees on grid tiles
  for (let ty = y0; ty <= y1; ty++) {
    for (let tx = x0; tx <= x1; tx++) {
      const i = ty * MW + tx;
      const kind = world.trees[i];
      if (!kind) continue;
      const wx = tx * TILE + 16, baseY = ty * TILE + 26;
      drawList.push({ y: baseY, f: () => drawTreeAt(ctx, kind, tx, ty, wx, baseY, p) });
    }
  }

  // Props (fences, street furniture, park pieces, pumps, tents…)
  for (let i = 0; i < world.props.length; i++) {
    const pr = world.props[i];
    if (GROUND_DECOR.has(pr.kind) || pr.kind === "bush_none") continue;
    const wx = pr.tx * TILE + 16, wy = pr.ty * TILE + 20;
    if (!inView(wx, wy, 80)) continue;
    // skip outdoor props hidden inside non-entered buildings (none should exist, but safe)
    const pbi = world.bAt[pr.ty * MW + pr.tx];
    if (pbi >= 0 && pbi !== st.playerBuilding && pr.kind !== "_corner") continue;
    const isFence = pr.kind.includes("fence");
    const sortY = isFence ? pr.ty * TILE + 19 : pr.ty * TILE + 27;
    drawList.push({
      y: sortY,
      f: () => {
        if (isFence && pr.kind === "pfence_h") {
          // drawn via loop simpler: handled by sprite below
        }
        drawPropAt(ctx, pr.kind, pr.tx, pr.ty);
      },
    });
  }

  // Furniture inside player's current building
  if (st.playerBuilding >= 0) {
    const b = world.buildings[st.playerBuilding];
    for (const f of b.furniture) {
      const cx = (f.x + f.w / 2) * TILE, baseY = (f.y + f.h) * TILE - 2;
      if (!inView(cx, baseY, 60)) continue;
      drawList.push({
        y: baseY,
        f: () => {
          const name = FURN_FOR_KIND(f.kind, f.x, f.y);
          const im = pxImg(name) || pxImg("furn_crate");
          if (im) drawBottomCenter(ctx, im, f.x * TILE + (f.w * TILE) / 2, baseY);
          if (f.container && !st.looted[f.id]) {
            const a = 0.5 + 0.5 * Math.sin(time * 5 + f.x);
            ctx.fillStyle = `rgba(255, 215, 96, ${0.7 + a * 0.3})`;
            ctx.fillRect(Math.round((f.x * TILE + f.w * TILE - 10) / 2) * 2, baseY - 44, 4, 4);
          }
        },
      });
    }
  }

  // Player-built props (campfires, beds, boxes, lights, generators)
  for (const bt of st.built) {
    const wx = bt.x * TILE + 16, wy = bt.y * TILE + 26;
    if (!inView(wx, wy)) continue;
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

  // Vehicles
  for (const v of st.vehicles) {
    if (!inView(v.x, v.y, 110)) continue;
    drawList.push({ y: v.y, f: () => drawVehiclePx(ctx, v, time) });
  }

  // Zombies
  for (const z of st.zombies) {
    if (z.dead || !inView(z.x, z.y, 60)) continue;
    const zbi = world.bAt[Math.floor(z.y / TILE) * MW + Math.floor(z.x / TILE)];
    if (zbi >= 0 && zbi !== st.playerBuilding) continue;
    drawList.push({ y: z.y, f: () => drawZombiePx(ctx, z) });
  }

  // Survivors
  for (const s2 of st.survivors) {
    if (s2.dead || !inView(s2.x, s2.y, 60)) continue;
    const sbi = world.bAt[Math.floor(s2.y / TILE) * MW + Math.floor(s2.x / TILE)];
    if (sbi >= 0 && sbi !== st.playerBuilding) continue;
    drawList.push({ y: s2.y, f: () => drawPersonPx(ctx, s2, false) });
  }

  // Player
  if (!p.dead && !st.driving) drawList.push({ y: p.y, f: () => drawPersonPx(ctx, p, true) });

  drawList.sort((a, b) => a.y - b.y);
  for (let i = 0; i < drawList.length; i++) drawList[i].f();

  // (canopy roofs drawn right after ground chunks below for full pump visibility)  /* ------------------------------ particles, swing arcs, noise rings ------------------------------ */
  for (const n of st.noises) {
    if (n.s < 35 || n.t > 1.3) continue;
    const a = (1 - n.t / 1.3) * 0.25;
    ctx.strokeStyle = `rgba(232,163,61,${a})`; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(n.x, n.y, Math.min(n.r, 20 + n.t * 190), 0, Math.PI * 2); ctx.stroke();
  }

  // melee swing slash arc
  if (p.swing > 0) {
    ctx.save();
    ctx.strokeStyle = "rgba(245,240,225,.7)"; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.arc(p.x, p.y - 6, 30, p.aim - 0.8, p.aim + 0.8); ctx.stroke();
    ctx.restore();
  }

  for (const pt of e.particles) {
    ctx.globalAlpha = clamp(pt.life / pt.max, 0, 1);
    ctx.fillStyle = pt.c;
    ctx.fillRect(Math.round(pt.x * s) / s, Math.round(pt.y * s) / s, pt.s * 1.2, pt.s * 1.2);
  }
  ctx.globalAlpha = 1;

  // Build placement ghost
  if (st.buildMode) {
    const wp = e.screenToWorld(e.mouse.sx, e.mouse.sy);
    const tx = Math.floor(wp.x / TILE), ty = Math.floor(wp.y / TILE);
    const near = Math.hypot(tx * TILE + 16 - p.x, ty * TILE + 16 - p.y) <= 5 * TILE;
    const ok = near && !e.circleSolid(tx * TILE + 16, ty * TILE + 16, 8) && !world.barriers.has(bkey(tx, ty));
    ctx.globalAlpha = 0.8;
    ctx.fillStyle = ok ? "rgba(232,163,61,.35)" : "rgba(168,59,42,.45)";
    ctx.fillRect(tx * TILE, ty * TILE, TILE, TILE);
    ctx.restore(); // back to screen space for HUD FX
    ctx.save();
    ctx.globalAlpha = 1;
  } else {
    ctx.restore();
    ctx.save();
  }

  // Screen-space lighting, weather & overlays (work in canvas texel coords LW × LH)
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.imageSmoothingEnabled = false;
  drawLighting(e, ctx, LW, LH, s, camX, camY);
  drawWeather(e, ctx, LW, LH, time);

  // floaters (damage numbers, xp)
  ctx.font = '600 10px "IBM Plex Mono", monospace';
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
  vg.addColorStop(0, "rgba(0,0,0,0)"); vg.addColorStop(1, "rgba(6,8,12,.42)");
  ctx.fillStyle = vg; ctx.fillRect(0, 0, LW, LH);

  // objective marker (diamond / edge chevron)
  const obj = st.quests.find((q) => !q.done && q.x !== undefined);
  if (obj && obj.x !== undefined) {
    const qx = obj.x ?? p.x, qy = obj.y ?? p.y;
    const ox2 = LW / 2 + (qx - camX) * s, oy2 = LH / 2 + (qy - camY) * s;
    const inside = ox2 > 30 && ox2 < LW - 30 && oy2 > 40 && oy2 < LH - 30;
    const ang = Math.atan2(oy2 - LH / 2, ox2 - LW / 2);
    const rr = Math.min(LW, LH) * 0.38;
    const ax = inside ? ox2 : LW / 2 + Math.cos(ang) * rr;
    const ay = inside ? oy2 : LH / 2 + Math.sin(ang) * rr;
    ctx.save(); ctx.translate(ax, ay);
    if (!inside) ctx.rotate(ang);
    ctx.strokeStyle = "rgba(232,163,61,.9)"; ctx.lineWidth = 1.5;
    ctx.beginPath();
    if (inside) { ctx.moveTo(0, -5); ctx.lineTo(5, 0); ctx.lineTo(0, 5); ctx.lineTo(-5, 0); ctx.closePath(); }
    else { ctx.moveTo(-3, -4); ctx.lineTo(2, 0); ctx.lineTo(-3, 4); }
    ctx.stroke(); ctx.restore();
    ctx.font = '600 9px "IBM Plex Mono", monospace'; ctx.textAlign = "center";
    const label = `${Math.round(Math.hypot(qx - p.x, qy - p.y) / TILE)} m`;
    ctx.fillStyle = "rgba(11,14,20,.8)"; ctx.fillRect(ax - 14, ay - 18, 28, 11);
    ctx.fillStyle = "#e8a33d"; ctx.fillText(label, ax, ay - 10); ctx.textAlign = "left";
  }

  // crosshair (drawn in CSS pixel space -> scale by LW/cw ratio? LW == cw so draw directly in client px via ratio)
  const toBuf = LW / (cv.clientWidth || LW);
  if (!e.isTouch && !st.buildMode) {
    const mx = e.mouse.sx * toBuf, my = e.mouse.sy * toBuf;
    ctx.strokeStyle = "rgba(0,0,0,.65)"; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.moveTo(mx - 9, my); ctx.lineTo(mx - 3, my); ctx.moveTo(mx + 3, my); ctx.lineTo(mx + 9, my); ctx.moveTo(mx, my - 9); ctx.lineTo(mx, my - 3); ctx.moveTo(mx, my + 3); ctx.lineTo(mx, my + 9); ctx.stroke();
    ctx.strokeStyle = "rgba(245,238,222,.95)"; ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = "#e8a33d"; ctx.fillRect(mx - 1, my - 1, 2, 2);
  }

  if (st.hurtFlash > 0) { ctx.fillStyle = `rgba(168,59,42,${st.hurtFlash * 0.34})`; ctx.fillRect(0, 0, LW, LH); }
  if (p.hp < p.maxHp * 0.3) { const a = 0.2 + Math.sin(time * 3.4) * 0.1; ctx.strokeStyle = `rgba(180,40,30,${a})`; ctx.lineWidth = 4; ctx.strokeRect(2, 2, LW - 4, LH - 4); }
  if (st.sleepT > 0) {
    ctx.fillStyle = "rgba(11,14,20,.78)"; ctx.fillRect(0, 0, LW, LH);
    ctx.fillStyle = "#e7e0d1"; ctx.font = '400 14px "IBM Plex Mono", monospace'; ctx.textAlign = "center"; ctx.fillText("a dormir…", LW / 2, LH / 2); ctx.textAlign = "left";
  }
  if (st.ended) { ctx.fillStyle = "rgba(11,14,20,.82)"; ctx.fillRect(0, 0, LW, LH); }
  ctx.restore();
}

const iconCache = new Map<string, HTMLCanvasElement>();
function groundIcon(id: string, cat?: string): HTMLCanvasElement {
  const k = id + ":" + (cat || "");
  let c = iconCache.get(k);
  if (!c) {
    c = document.createElement("canvas"); c.width = 32; c.height = 32;
    const g = c.getContext("2d")!; g.imageSmoothingEnabled = false;
    g.drawImage(itemIcon(id, cat as never), 0, 0, 32, 32);
    iconCache.set(k, c);
  }
  return c;
}
void ITEMS;

/* -------------------------- building exterior painter */
function drawBuildingExt(g: G, world: World, b: Building) {
  const bx = b.x * TILE, by = b.y * TILE, bw = b.w * TILE, bh = b.h * TILE;
  const skin = b.skin || b.type;
  const colIdx = facadeColIdx(b);
  const sy = b.y + b.h - 1; // south facade row

  // soft ground shadow on south & east edges
  g.fillStyle = "rgba(10,12,8,.26)";
  g.fillRect(bx - 4, by + bh, bw + 20, 12);
  g.fillRect(bx + bw, by + 16, 16, bh);

  // South facade tiles (windows/doors aligned to barriers!)
  for (let tx = b.x; tx < b.x + b.w; tx++) {
    const kind = southFacKindOf(world, tx, sy);
    const cv = southFacadeTile(skin, colIdx, kind);
    g.drawImage(cv, tx * TILE, sy * TILE, TILE, 40);
  }

  // Pitched shingle roof / flat roof with signage
  const r = houseRoof(b, world);
  g.drawImage(r.cv, r.leftTex * 2, r.topTex * 2, r.cv.width * 2, r.cv.height * 2);
}

/* -------------------------- trees & props */
function drawTreeAt(g: G, kind: number, tx: number, ty: number, wx: number, baseY: number, p: Actor) {
  const name = kind === 2 ? "tree_pine" : kind === 3 ? "tree_autumn" : kind === 4 ? "tree_dark" : (hash2(tx, ty, 31) < 0.5 ? "tree_oak_0" : "tree_oak_1");
  const im = pxImg(name);
  // Ground shadow (pixel oval)
  g.fillStyle = "rgba(14,22,10,.28)";
  g.beginPath(); g.ellipse(wx + 6, baseY - 2, 34, 11, 0, 0, Math.PI * 2); g.fill();
  if (!im) return;
  const topY = baseY - im.height * 2;
  // canopy translucency when player walks behind tree foliage
  const behind = p.y < baseY + 4 && p.y > topY + 24 && Math.abs(p.x - wx) < im.width + 8;
  g.save();
  if (behind) g.globalAlpha = 0.48;
  drawBottomCenter(g, im, wx, baseY);
  g.restore();
}

function drawPropAt(g: G, kind: string, tx: number, ty: number) {
  const name = PROP_DRAW_NAME[kind] || kind;
  if (kind === "pfence_h" || kind === "wfence_h" || kind === "chain_h") {
    const im = pxImg(name);
    if (im) g.drawImage(im, tx * TILE, ty * TILE, TILE, TILE);
    return;
  }
  if (kind === "pfence_v" || kind === "wfence_v" || kind === "chain_v") {
    const im = pxImg(name);
    if (im) g.drawImage(im, tx * TILE, ty * TILE, TILE, TILE);
    return;
  }
  if (kind === "_corner") {
    const im = pxImg("pfence_post");
    if (im) g.drawImage(im, tx * TILE, ty * TILE, TILE, TILE);
    return;
  }
  if (kind.startsWith("bush")) {
    const im = pxImg(name);
    if (im) drawBottomCenter(g, im, tx * TILE + 16, ty * TILE + 26);
    return;
  }
  const im = pxImg(name);
  if (!im) return;
  if (kind === "kiosk" || kind === "busstop" || kind === "billboard") drawBottomCenter(g, im, tx * TILE + 16, ty * TILE + 28);
  else drawBottomCenter(g, im, tx * TILE + 16, ty * TILE + 26);
}

/* -------------------------- vehicles & characters */
function drawVehiclePx(g: G, v: Vehicle, time: number) {
  const im = pxImg(vehicleSprite(v));
  g.save();
  g.translate(v.x, v.y);
  g.rotate(v.angle);
  if (im) {
    const ww = im.width / S_SCALE, hh = im.height / S_SCALE;
    // shadow
    g.fillStyle = "rgba(0,0,0,.32)";
    g.fillRect(-ww / 2 + 2, -hh / 2 + 3, ww, hh);
    g.drawImage(im, -ww / 2, -hh / 2, ww, hh);
  } else {
    g.fillStyle = v.body || "#8a3b32"; g.fillRect(-26, -10, 52, 20);
  }
  g.restore();
  // smoke from damaged engine
  if (v.hp < v.maxHp * 0.35) {
    const a = 0.35 + 0.25 * Math.sin(time * 8);
    g.fillStyle = `rgba(40,38,48,${a})`;
    g.fillRect(v.x + Math.cos(v.angle) * 16 - 4, v.y + Math.sin(v.angle) * 16 - 8, 8, 8);
  }
  if (v.honk > 0) {
    g.strokeStyle = `rgba(255,230,150,${v.honk})`; g.lineWidth = 2;
    g.beginPath(); g.arc(v.x, v.y, 30 + (1 - v.honk) * 20, -0.6, 0.6); g.stroke();
  }
}

function drawPersonPx(g: G, a: Actor, isPlayer: boolean) {
  const wid = equippedWeapon(a)?.id || null;
  const armed = !!wid && wid !== "fist";
  const moving = Math.hypot(a.vx, a.vy) > 8;
  const dir = dirOf(armed ? a.aim : a.angle);
  const frame = moving ? Math.floor(a.walk * 0.9) & 3 : 0;
  const x = a.x, y = a.y;
  // soft pixel shadow on ground
  g.fillStyle = "rgba(10,14,8,.34)";
  g.fillRect(x - 10, y + 2, 20, 6);
  g.fillRect(x - 7, y, 14, 10);
  if (isPlayer) {
    g.strokeStyle = "rgba(255,190,60,.95)"; g.lineWidth = 3.5;
    g.beginPath(); g.ellipse(x, y + 4, 14, 6, 0, 0, Math.PI * 2); g.stroke();
  }
  const im = pxHuman({
    skin: a.skin, hair: a.hair, shirt: a.color,
    hat: a.inventory.some((i) => i.id === "cap") ? "Boné" : a.look?.hat,
    backpack: a.inventory.some((i) => i.id === "backpack" || i.id === "packbig"),
    glasses: !!a.look?.glasses, female: !!a.look?.female, beard: a.look?.beard,
  }, dir, frame, armed ? wid : null);
  // feet at bottom of sprite -> bottom anchored at y + 4 (so feet stand on collision circle center)
  g.drawImage(im, x - im.width, (y + 4) - im.height * 2, im.width * 2, im.height * 2);
  if (a.hitFlash > 0) {
    g.save(); g.globalCompositeOperation = "lighter"; g.globalAlpha = clamp(a.hitFlash * 3, 0, 0.85);
    g.drawImage(im, x - im.width, (y + 4) - im.height * 2, im.width * 2, im.height * 2); g.restore();
  }
  if (!isPlayer && a.hp < a.maxHp) {
    g.fillStyle = "#1b1520"; g.fillRect(x - 12, y - 38, 24, 4);
    g.fillStyle = "#7fb04a"; g.fillRect(x - 11, y - 37, Math.round(22 * clamp(a.hp / a.maxHp, 0, 1)), 2);
  }
}

function drawZombiePx(g: G, z: { x: number; y: number; angle: number; walk: number; type: string; hp: number; maxHp: number; hitFlash: number; state: string }) {
  const t = ZMAP[z.type] || ZMAP.shambler;
  const dir = dirOf(z.angle);
  const moving = z.state !== "idle";
  const frame = moving ? Math.floor(z.walk * 0.6) & 3 : 0;
  const x = Math.round(z.x), y = z.y;
  g.fillStyle = "rgba(10,14,8,.32)"; g.fillRect(x - 10, y + 2, 20, 6);
  const im = pxZombie(t.skin, t.cloth, t.eye, dir, frame);
  g.drawImage(im, x - im.width, (y + 4) - im.height * 2, im.width * 2, im.height * 2);
  if (z.hitFlash > 0) {
    g.save(); g.globalCompositeOperation = "lighter"; g.globalAlpha = clamp(z.hitFlash * 3, 0, 0.9);
    g.drawImage(im, x - im.width, (y + 4) - im.height * 2, im.width * 2, im.height * 2); g.restore();
  }
  if (z.state === "chase") {
    // red '!' alert mark above head (Death Road feel!)
    g.fillStyle = "#231420"; g.fillRect(x - 2, y - 46, 6, 11);
    g.fillStyle = "#ff4338"; g.fillRect(x - 1, y - 45, 4, 6); g.fillRect(x - 1, y - 37, 4, 3);
  }
  if (z.hp < z.maxHp) {
    g.fillStyle = "#1b1218"; g.fillRect(x - 11, y - 34, 22, 4);
    g.fillStyle = "#c93b32"; g.fillRect(x - 10, y - 33, Math.round(20 * clamp(z.hp / z.maxHp, 0, 1)), 2);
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

/* -------------------------- lighting & weather (screen space on canvas LW×LH) */
let lightCv: HTMLCanvasElement | null = null;
let lightCtx: CanvasRenderingContext2D | null = null;

function drawLighting(e: Engine, ctx: G, W: number, H: number, z: number, camX: number, camY: number) {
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

  if (hour > 16.2 && hour < 20.4) { ctx.fillStyle = `rgba(240,140,50,${0.10 * Math.sin(((hour - 16.2) / 4.2) * Math.PI)})`; ctx.fillRect(0, 0, W, H); }
  if (hour > 5 && hour < 8) { ctx.fillStyle = `rgba(230,150,90,${0.08 * Math.sin(((hour - 5) / 3) * Math.PI)})`; ctx.fillRect(0, 0, W, H); }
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
  lights.push({ x: ps.x, y: ps.y, r: 70 * z, a: 0.88 });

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
    if (pr.kind !== "lamp") continue;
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
