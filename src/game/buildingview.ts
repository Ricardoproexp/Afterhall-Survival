// Building exteriors, assembled tile-by-tile from the modular 64 px kit (see art/houses.ts).
// EVERY building type uses it (houses, shops, hospital, factory…), so nothing is ever left as a
// black footprint.
//
//   wall ring  → parede / janela / porta placed on the REAL door + window barriers
//   roof       → telhado tiles. Pitched roofs get a lit slope, a shaded slope and a ridge cap
//                (one ridge per ~6 tiles of depth, so big buildings read as several gables).
//                Flat roofs get a parapet and rooftop units.
//   chimneys   → casa_*_chamine standing on a ridge
//   yard       → steps, porch rail, bushes, barrels, crates, bins, fences, trees (extra_*)
//
// Broken windows / smashed doors show as a dark opening, open doors as a dark doorway,
// barricades are drawn over the wall.

import { TILE, MW, T, bkey, type World } from "./world";
import type { Building } from "./types";
import { hash2 } from "./rng";
import { barricadeTex } from "./art/tiles";
import { shadowTex } from "./art/props";
import { housePart, houseExtra, HOUSE_COLORS, type HouseExtra } from "./art/houses";

/** Visible rectangle in world units (used to skip off-screen tiles). */
export interface View { l: number; r: number; t: number; b: number }

type Cat = "home" | "shop" | "civic" | "industry";
interface Style {
  cat: Cat;
  colors: number[]; // indices into HOUSE_COLORS; [] = any
  roof: "pitched" | "flat";
  chimneys: number | "bands";
  rails?: boolean;
  bushes?: boolean;
  cross?: "#c8402e" | "#2ea86a";
}

// colour indices: 0 amarela 1 azul 2 bege 3 cinzenta 4 roxa 5 verde_agua 6 verde 7 verde_clara 8 vermelha
const STYLES: Record<string, Style> = {
  house: { cat: "home", colors: [], roof: "pitched", chimneys: 1, rails: true, bushes: true },
  cabin: { cat: "home", colors: [2, 6, 0, 8], roof: "pitched", chimneys: 1, rails: true, bushes: true },
  apartment: { cat: "home", colors: [2, 3, 0, 8, 1], roof: "pitched", chimneys: "bands", rails: true, bushes: true },
  shop: { cat: "shop", colors: [8, 0, 5, 1, 4], roof: "pitched", chimneys: 0 },
  restaurant: { cat: "shop", colors: [0, 8, 6], roof: "pitched", chimneys: 1 },
  supermarket: { cat: "shop", colors: [1, 5], roof: "flat", chimneys: 0 },
  pharmacy: { cat: "shop", colors: [5], roof: "flat", chimneys: 0, cross: "#2ea86a" },
  gas: { cat: "shop", colors: [8, 0], roof: "flat", chimneys: 0 },
  hospital: { cat: "civic", colors: [3, 2], roof: "flat", chimneys: 0, cross: "#c8402e" },
  police: { cat: "civic", colors: [1], roof: "flat", chimneys: 0 },
  fire: { cat: "civic", colors: [8], roof: "flat", chimneys: 0 },
  school: { cat: "civic", colors: [0, 2], roof: "pitched", chimneys: 0, bushes: true },
  university: { cat: "civic", colors: [2, 8], roof: "pitched", chimneys: 0, bushes: true },
  bank: { cat: "civic", colors: [2, 3], roof: "pitched", chimneys: 0, bushes: true },
  church: { cat: "civic", colors: [2, 3], roof: "pitched", chimneys: 0, bushes: true },
  military: { cat: "civic", colors: [6], roof: "flat", chimneys: 0 },
  shelter: { cat: "civic", colors: [7, 6], roof: "flat", chimneys: 0 },
  radio: { cat: "civic", colors: [4, 3], roof: "flat", chimneys: 0 },
  office: { cat: "civic", colors: [3, 1, 2], roof: "flat", chimneys: 0 },
  factory: { cat: "industry", colors: [3, 2, 8], roof: "pitched", chimneys: 3 },
  warehouse: { cat: "industry", colors: [3, 1, 6], roof: "pitched", chimneys: 0 },
  garage: { cat: "industry", colors: [3, 8, 1], roof: "pitched", chimneys: 0 },
  barn: { cat: "industry", colors: [8, 2], roof: "pitched", chimneys: 0 },
  camp: { cat: "industry", colors: [6, 2], roof: "pitched", chimneys: 0 },
};
const FALLBACK: Style = { cat: "civic", colors: [3, 2], roof: "flat", chimneys: 0 };

type KindW = [HouseExtra, number][];
const PROPS: Record<Cat, { front: KindW; back: KindW; side: KindW }> = {
  home: {
    front: [["barril", 0.2], ["caixa", 0.18], ["lixo", 0.18], ["arbusto", 0.22], ["cerca", 0.12]],
    back: [["arvore", 0.38], ["arbusto", 0.22]],
    side: [["arbusto", 0.2], ["arvore", 0.18], ["caixa", 0.14], ["barril", 0.14]],
  },
  shop: { front: [["lixo", 0.28], ["caixa", 0.16], ["arbusto", 0.12]], back: [["caixa", 0.12]], side: [["caixa", 0.12], ["barril", 0.1], ["lixo", 0.1]] },
  civic: { front: [["arbusto", 0.3], ["lixo", 0.12]], back: [["arvore", 0.3]], side: [["arbusto", 0.15], ["arvore", 0.2]] },
  industry: { front: [["barril", 0.3], ["caixa", 0.3]], back: [["caixa", 0.15]], side: [["barril", 0.2], ["caixa", 0.2]] },
};

const E = 0.35; // tiny overlap so fractional zoom never leaves hairline seams between tiles
const OV = 4; // eave overhang over the wall ring

type Push = (y: number, f: () => void) => void;

interface Prop { x: number; y: number; kind: HouseExtra }
interface Plan {
  st: Style;
  col: number;
  doors: { x: number; y: number; side: "S" | "N" | "W" | "E" }[];
  steps: { x: number; y: number }[]; // tile below each south door
  rails: number[]; // x of south-rim tiles that get porch railing
  bushes: number[]; // x of south-rim tiles that get a bush at the wall base
  props: Prop[];
}

const plans = new WeakMap<Building, Plan>();

const GROUND = (t: number) => t === T.GRASS || t === T.DIRT;
const WALKABLE_GROUND = (t: number) => t === T.GRASS || t === T.DIRT || t === T.SIDE || t === T.GRAVEL || t === T.PLAZA;

function groundFree(world: World, tx: number, ty: number, strict: boolean): boolean {
  if (tx < 1 || ty < 1 || tx >= MW - 1 || ty >= MW - 1) return false;
  const i = ty * MW + tx;
  const t = world.tiles[i];
  if (!(strict ? GROUND(t) : WALKABLE_GROUND(t))) return false;
  return world.bAt[i] < 0 && !world.trees[i] && !world.fsolid[i] && !world.barriers.has(bkey(tx, ty));
}

function planFor(world: World, b: Building): Plan {
  const cached = plans.get(b);
  if (cached) return cached;

  const st = STYLES[b.type] || FALLBACK;
  const h0 = ((b.x * 73856093) ^ (b.y * 19349663)) >>> 0;
  const col = st.colors.length ? st.colors[h0 % st.colors.length] : h0 % HOUSE_COLORS.length;
  const x0 = b.x, y0 = b.y, x1 = b.x + b.w, y1 = b.y + b.h;
  const plan: Plan = { st, col, doors: [], steps: [], rails: [], bushes: [], props: [] };

  // doors on every side of the ring
  const scan = (tx: number, ty: number, side: "S" | "N" | "W" | "E") => {
    const bar = world.barriers.get(bkey(tx, ty));
    if (bar && bar.kind === "door") plan.doors.push({ x: tx, y: ty, side });
  };
  for (let x = x0 + 1; x < x1 - 1; x++) { scan(x, y1 - 1, "S"); scan(x, y0, "N"); }
  for (let y = y0 + 1; y < y1 - 1; y++) { scan(x0, y, "W"); scan(x1 - 1, y, "E"); }

  const nearDoor = (tx: number, ty: number, r: number) =>
    plan.doors.some((d) => Math.abs(d.x - tx) <= r && Math.abs(d.y - ty) <= r);

  // steps (+ porch rail on homes) on the front
  const rails = new Set<number>();
  for (const d of plan.doors) {
    if (d.side !== "S") continue;
    if (groundFree(world, d.x, y1, false)) plan.steps.push({ x: d.x, y: y1 });
    if (!st.rails) continue;
    for (const dx of [-2, -1, 1, 2]) {
      const tx = d.x + dx;
      if (tx <= x0 || tx >= x1 - 1) continue;
      if (world.barriers.has(bkey(tx, y1 - 1))) continue;
      rails.add(tx);
    }
  }
  plan.rails = [...rails];

  // bushes planted along the front wall
  if (st.bushes) {
    for (let tx = x0 + 1; tx < x1 - 1; tx++) {
      if (rails.has(tx)) continue;
      if (plan.doors.some((d) => d.side === "S" && Math.abs(d.x - tx) <= 3)) continue;
      const bar = world.barriers.get(bkey(tx, y1 - 1));
      if (bar && bar.kind !== "window") continue;
      if (hash2(tx, y1, 71) < 0.2) plan.bushes.push(tx);
    }
  }

  // yard props around the corners / flanks
  const midY = y0 + (b.h >> 1);
  const tbl = PROPS[st.cat];
  const spots: { x: number; y: number; kinds: KindW }[] = [
    { x: x0 - 1, y: y1 - 1, kinds: tbl.front }, { x: x1, y: y1 - 1, kinds: tbl.front },
    { x: x0 - 1, y: y0, kinds: tbl.back }, { x: x1, y: y0, kinds: tbl.back },
    { x: x0 - 1, y: midY, kinds: tbl.side }, { x: x1, y: midY, kinds: tbl.side },
  ];
  // wide buildings get extra spots along the back and sides
  if (b.w >= 16) {
    spots.push({ x: x0 + (b.w >> 2), y: y0 - 1, kinds: tbl.back }, { x: x0 + ((b.w * 3) >> 2), y: y0 - 1, kinds: tbl.back });
  }
  if (b.h >= 14) {
    spots.push({ x: x0 - 1, y: y0 + (b.h >> 2), kinds: tbl.side }, { x: x1, y: y0 + ((b.h * 3) >> 2), kinds: tbl.side });
  }
  for (const s of spots) {
    if (!groundFree(world, s.x, s.y, true) || nearDoor(s.x, s.y, 1)) continue;
    let r = hash2(s.x, s.y, 83);
    for (const [kind, p] of s.kinds) {
      if (r < p) { plan.props.push({ x: s.x, y: s.y, kind }); break; }
      r -= p;
    }
  }

  plans.set(b, plan);
  return plan;
}

/* ------------------------------------------------------------------ helpers */

const inX = (px: number, v: View) => px + TILE >= v.l && px <= v.r;
const inY = (py: number, v: View) => py + TILE >= v.t && py <= v.b;

function doorway(ctx: CanvasRenderingContext2D, px: number, py: number) {
  ctx.fillStyle = "#120e0b";
  ctx.fillRect(px + 5, py + 3, TILE - 10, TILE - 3);
  ctx.fillStyle = "rgba(0,0,0,.35)";
  ctx.fillRect(px + 5, py + 3, TILE - 10, 5);
  ctx.fillStyle = "rgba(236,226,206,.7)";
  ctx.fillRect(px + 3.5, py + 2, 1.6, TILE - 2);
  ctx.fillRect(px + TILE - 5.1, py + 2, 1.6, TILE - 2);
  ctx.fillRect(px + 3.5, py + 1.6, TILE - 7, 1.8);
}

function cracks(ctx: CanvasRenderingContext2D, px: number, py: number) {
  ctx.strokeStyle = "rgba(236,244,250,.85)";
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.moveTo(px + 11, py + 8); ctx.lineTo(px + 17, py + 15); ctx.lineTo(px + 15, py + 24);
  ctx.moveTo(px + 17, py + 15); ctx.lineTo(px + 24, py + 12);
  ctx.moveTo(px + 17, py + 15); ctx.lineTo(px + 22, py + 22);
  ctx.stroke();
}

function acUnit(ctx: CanvasRenderingContext2D, x: number, y: number) {
  ctx.fillStyle = "rgba(0,0,0,.3)"; ctx.fillRect(x + 2, y + 3, 15, 11);
  ctx.fillStyle = "#8b9296"; ctx.fillRect(x, y, 15, 11);
  ctx.fillStyle = "#b9c0c4"; ctx.fillRect(x, y, 15, 2.4);
  ctx.fillStyle = "#3a3f43"; ctx.beginPath(); ctx.arc(x + 7.5, y + 6.4, 3.8, 0, 6.2832); ctx.fill();
  ctx.fillStyle = "#6c7378"; ctx.fillRect(x + 6.8, y + 3, 1.4, 6.8); ctx.fillRect(x + 4, y + 5.7, 7, 1.4);
}

/* ----------------------------------------------------------------- exterior */

/** Ring of walls + roof. Only drawn while the player is NOT inside this building. */
export function drawBuildingExterior(
  ctx: CanvasRenderingContext2D, world: World, b: Building, v: View,
) {
  const plan = planFor(world, b);
  const { st, col } = plan;
  const roofT = housePart(col, "telhado");
  const wall = housePart(col, "parede");
  const win = housePart(col, "janela");
  const door = housePart(col, "porta");
  const chim = housePart(col, "chamine");

  const bx = b.x * TILE, by = b.y * TILE, bw = b.w * TILE, bh = b.h * TILE;
  if (!roofT || !wall || !win || !door) {
    // kit still decoding: flat placeholder so there is never a hole in the map
    ctx.fillStyle = "#3a3e48";
    ctx.fillRect(bx, by, bw, bh);
    return;
  }

  // soft ground shadow on the south and east sides
  const sg = ctx.createLinearGradient(0, by + bh, 0, by + bh + 16);
  sg.addColorStop(0, "rgba(0,0,0,.42)"); sg.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = sg; ctx.fillRect(bx - 2, by + bh, bw + 12, 16);
  const eg = ctx.createLinearGradient(bx + bw, 0, bx + bw + 11, 0);
  eg.addColorStop(0, "rgba(0,0,0,.34)"); eg.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = eg; ctx.fillRect(bx + bw, by + 6, 11, bh + 4);
  const gn = ctx.createLinearGradient(0, by, 0, by - 7);
  gn.addColorStop(0, "rgba(0,0,0,.26)"); gn.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = gn; ctx.fillRect(bx, by - 7, bw, 7);
  const gw = ctx.createLinearGradient(bx, 0, bx - 7, 0);
  gw.addColorStop(0, "rgba(0,0,0,.24)"); gw.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = gw; ctx.fillRect(bx - 7, by, 7, bh);

  /* ---- the front facade: the ONLY wall you ever see ----
   * Seen from above, a house is a roof. The side and back walls hide underneath it; only the street-facing
   * south wall is folded down so the door and windows can be read. */
  const x0t = b.x, x1t = b.x + b.w - 1, y1t = b.y + b.h - 1;
  const frontTile = (tx: number) => {
    const px = tx * TILE, py = y1t * TILE;
    if (!inX(px, v) || !inY(py, v)) return;
    const bar = world.barriers.get(bkey(tx, y1t));
    const t = world.tiles[y1t * MW + tx];
    const w = TILE + E;
    // no real windows on the shell: they are painted on the facade between the doors
    const paintedWin = !bar && tx > x0t && tx < x1t && (tx - x0t) % 2 === 1;
    if (bar && bar.kind === "door") {
      if (bar.open && !bar.portal) { ctx.drawImage(wall, px, py, w, w); doorway(ctx, px, py); }
      else ctx.drawImage(door, px, py, w, w);
    } else if (paintedWin || (bar && bar.kind === "window")) {
      ctx.drawImage(win, px, py, w, w);
      if (bar && bar.hp < bar.maxHp) cracks(ctx, px, py);
    } else {
      ctx.drawImage(wall, px, py, w, w);
      if (bar) ctx.drawImage(barricadeTex(bar.kind === "wall" ? "wall" : "barricade", bar.hp < bar.maxHp * 0.5), px, py, TILE, TILE);
      else if (t === T.FLOOR || t === T.CARPET) doorway(ctx, px, py);
    }
  };
  for (let tx = x0t; tx <= x1t; tx++) frontTile(tx);
  // foundation line under the front wall
  ctx.fillStyle = "rgba(0,0,0,.45)"; ctx.fillRect(bx, by + bh - 2, bw, 2);

  /* ---- roof ---- */
  const rx = bx - OV, ry = by - OV;
  const rw = bw + OV * 2, rh = bh - TILE + OV * 2;

  // eave shadow cast on the south and east wall (light comes from the north-west)
  const es = ctx.createLinearGradient(0, ry + rh, 0, ry + rh + 11);
  es.addColorStop(0, "rgba(0,0,0,.55)"); es.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = es; ctx.fillRect(rx + 2, ry + rh, rw + 7, 11);
  const ee = ctx.createLinearGradient(rx + rw, 0, rx + rw + 8, 0);
  ee.addColorStop(0, "rgba(0,0,0,.5)"); ee.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = ee; ctx.fillRect(rx + rw, ry + 2, 8, rh + 4);

  const pitched = st.roof === "pitched";
  const nb = pitched ? Math.max(1, Math.round((b.h - 2) / 6)) : 1; // gables stacked front-to-back
  const mids: number[] = [];

  ctx.save();
  ctx.beginPath(); ctx.rect(rx, ry, rw, rh); ctx.clip();
  for (let ox = 0; ox < rw; ox += TILE) {
    const px = rx + ox;
    if (px + TILE < v.l || px > v.r) continue;
    for (let oy = 0; oy < rh; oy += TILE) {
      const py = ry + oy;
      if (py + TILE < v.t || py > v.b) continue;
      ctx.drawImage(roofT, px, py, TILE + E, TILE + E);
    }
  }
  if (pitched) {
    for (let k = 0; k < nb; k++) {
      const ya = ry + (rh * k) / nb, yb = ry + (rh * (k + 1)) / nb, mid = (ya + yb) / 2;
      mids.push(mid);
      ctx.fillStyle = "rgba(255,255,255,.07)"; ctx.fillRect(rx, ya, rw, mid - ya); // slope facing the light
      ctx.fillStyle = "rgba(0,0,0,.14)"; ctx.fillRect(rx, mid, rw, yb - mid); // slope in shade
      ctx.fillStyle = "rgba(0,0,0,.4)"; ctx.fillRect(rx, mid - 0.5, rw, 2.6); // ridge cap
      ctx.fillStyle = "rgba(255,255,255,.24)"; ctx.fillRect(rx, mid - 1.7, rw, 1.2);
      if (k > 0) { // valley between two gables
        ctx.fillStyle = "rgba(0,0,0,.5)"; ctx.fillRect(rx, ya - 1.2, rw, 2.6);
        ctx.fillStyle = "rgba(255,255,255,.16)"; ctx.fillRect(rx, ya + 1.4, rw, 1);
      }
    }
  } else {
    const g = ctx.createLinearGradient(rx, ry, rx + rw * 0.35, ry + rh);
    g.addColorStop(0, "rgba(255,255,255,.09)"); g.addColorStop(1, "rgba(0,0,0,.12)");
    ctx.fillStyle = g; ctx.fillRect(rx, ry, rw, rh);
    // parapet: inner shadow line just inside the edge
    ctx.fillStyle = "rgba(0,0,0,.34)"; ctx.fillRect(rx + 3, ry + 3, rw - 6, 1.4); ctx.fillRect(rx + 3, ry + 3, 1.4, rh - 6);
    ctx.fillStyle = "rgba(255,255,255,.16)"; ctx.fillRect(rx + 3, ry + rh - 4.4, rw - 6, 1.2); ctx.fillRect(rx + rw - 4.4, ry + 3, 1.2, rh - 6);
  }
  // roof edges
  ctx.fillStyle = "rgba(255,255,255,.3)"; ctx.fillRect(rx, ry, rw, 1.6);
  ctx.fillStyle = "rgba(255,255,255,.18)"; ctx.fillRect(rx, ry, 1.6, rh);
  ctx.fillStyle = "rgba(0,0,0,.55)"; ctx.fillRect(rx, ry + rh - 2.2, rw, 2.2);
  ctx.fillStyle = "rgba(0,0,0,.42)"; ctx.fillRect(rx + rw - 2.2, ry, 2.2, rh);
  ctx.restore();
  // dark eave line all around: the roof edge, with the sky lit along the north ridge
  ctx.lineCap = "butt";
  ctx.strokeStyle = "rgba(8,8,12,.55)"; ctx.lineWidth = 2;
  ctx.strokeRect(rx + 1, ry + 1, rw - 2, rh - 2);

  const iw = b.w - 2, ih = b.h - 2;

  // rooftop units on flat roofs
  if (!pitched) {
    const n = Math.max(1, Math.min(9, Math.round((iw * ih) / 40)));
    const cxT = b.x + b.w / 2, cyT = b.y + b.h / 2;
    for (let k = 0; k < n; k++) {
      const tx = b.x + 1 + Math.floor(hash2(b.x + k, b.y, 41) * iw);
      const ty = b.y + 1 + Math.floor(hash2(b.x, b.y + k, 43) * ih);
      if (b.poi && Math.abs(tx - cxT) < 4 && Math.abs(ty - cyT) < 1.6) continue; // keep the name plate clear
      const px = tx * TILE + 6, py = ty * TILE + 8;
      if (!inX(px, v) || !inY(py, v)) continue;
      acUnit(ctx, px, py);
    }
  }

  // chimneys / smoke stacks standing on a ridge
  if (chim && pitched && st.chimneys !== 0 && iw >= 3) {
    const count = st.chimneys === "bands" ? nb : st.chimneys === 1 && b.w >= 15 && hash2(b.x, b.y, 29) < 0.5 ? 2 : (st.chimneys as number);
    const span = Math.max(1, iw - 2); // columns the stack may stand on (never the roof corners)
    const first = Math.floor(hash2(b.x, b.y, 31) * span);
    for (let k = 0; k < count; k++) {
      const slot = (first + k * Math.ceil(span / count)) % span;
      const px = (b.x + 2 + slot) * TILE;
      const mid = mids[k % nb];
      const py = mid + 9 - TILE;
      if (!inX(px, v) || py + TILE < v.t || py > v.b) continue;
      ctx.fillStyle = "rgba(0,0,0,.26)"; ctx.fillRect(px + 22, mid - 1, 10, 12); // shadow on the shingles
      ctx.drawImage(chim, px, py, TILE, TILE);
    }
  }

  // landmark: cross + name plate on the roof
  if (b.poi) {
    const cx = bx + bw / 2, cy = by + bh / 2;
    if (st.cross) {
      ctx.fillStyle = "rgba(0,0,0,.35)"; ctx.fillRect(cx - 6, cy - 27, 12, 4); ctx.fillRect(cx - 2, cy - 31, 4, 12);
      ctx.fillStyle = st.cross; ctx.fillRect(cx - 7, cy - 28, 14, 5); ctx.fillRect(cx - 2.5, cy - 33, 5, 15);
    }
    ctx.font = '600 7.5px "Barlow Condensed", sans-serif';
    ctx.textAlign = "center";
    const label = b.name.toUpperCase();
    const tw = ctx.measureText(label).width;
    ctx.fillStyle = "rgba(10,12,16,.55)";
    ctx.fillRect(cx - tw / 2 - 4, cy - 7, tw + 8, 11);
    ctx.fillStyle = "#f0ece0";
    ctx.fillText(label, cx, cy + 1.2);
    ctx.textAlign = "left";
  }
}

/* --------------------------------------------------------------------- yard */

/**
 * Everything that lives around the building: drawn for every building in view (also the one
 * the player is standing in, so the yard doesn't pop). `facade` = the player is outside, so
 * the wall-mounted pieces (porch rail, bushes) are shown too.
 */
export function drawBuildingYard(
  ctx: CanvasRenderingContext2D, world: World, b: Building, facade: boolean,
  v: View, push: Push,
) {
  const plan = planFor(world, b);
  const y1 = b.y + b.h;
  const vis = (px: number) => px + TILE * 2 > v.l && px - TILE * 2 < v.r;

  const stepsImg = houseExtra("degraus");
  for (const s of plan.steps) {
    if (!stepsImg || !vis(s.x * TILE)) continue;
    ctx.drawImage(stepsImg, s.x * TILE, s.y * TILE - 2, TILE, TILE);
  }

  // slab outside doors on the other sides
  for (const d of plan.doors) {
    if (d.side === "S" || !vis(d.x * TILE)) continue;
    const px = d.x * TILE, py = d.y * TILE;
    let sx = px + 3, sy = py - 6, sw = 26, sh = 6;
    if (d.side === "W") { sx = px - 6; sy = py + 3; sw = 6; sh = 26; }
    else if (d.side === "E") { sx = px + TILE; sy = py + 3; sw = 6; sh = 26; }
    ctx.fillStyle = "rgba(0,0,0,.3)"; ctx.fillRect(sx - 1, sy - 1, sw + 2, sh + 2);
    ctx.fillStyle = "#8f8b82"; ctx.fillRect(sx, sy, sw, sh);
    ctx.fillStyle = "rgba(255,255,255,.22)"; ctx.fillRect(sx, sy, sw, 1);
  }

  if (facade) {
    const rail = houseExtra("varanda");
    if (rail) for (const tx of plan.rails) {
      if (!vis(tx * TILE)) continue;
      ctx.drawImage(rail, tx * TILE, (y1 - 1) * TILE + 5, TILE, TILE);
    }
    const bush = houseExtra("arbusto");
    if (bush) for (const tx of plan.bushes) {
      if (!vis(tx * TILE)) continue;
      const bar = world.barriers.get(bkey(tx, y1 - 1));
      if (bar && bar.kind !== "window") continue;
      const sz = 33;
      ctx.drawImage(bush, tx * TILE + 16 - sz / 2, (y1 - 1) * TILE + 5, sz, sz);
    }
  }

  // free-standing props are depth-sorted with people and zombies
  for (const p of plan.props) {
    const px = p.x * TILE;
    if (!vis(px)) continue;
    const base = p.y * TILE + 29;
    push(base, () => {
      const img = houseExtra(p.kind);
      if (!img) return;
      const big = p.kind === "arvore";
      ctx.globalAlpha = 0.34;
      ctx.drawImage(shadowTex(), px + 16 - (big ? 18 : 15), base - 7, big ? 36 : 30, big ? 15 : 13);
      ctx.globalAlpha = 1;
      if (big) ctx.drawImage(img, px + 16 - 22, base - 40, 44, 44);
      else if (p.kind === "arbusto") ctx.drawImage(img, px + 16 - 17, base - 27, 34, 34);
      else ctx.drawImage(img, px, base - 29, TILE, TILE);
    });
  }
}
