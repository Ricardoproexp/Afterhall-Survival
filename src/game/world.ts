// AFTERFALL — World generation (2D top-down pixel-art town inspired by the reference map),
// real interior walls & connected rooms, yard fences, landmarks (GROCERY, SCHOOL, GAS, church,
// central park, MOTEL, 24/7) and precise collision geometry for movement and line-of-sight.
// All map data is deterministic from `seed`, so saves only store the deltas.

import { LOOT, LOOT_KEYS } from "./data";
import type { Barrier, Building, FurnitureDef, Vehicle } from "./types";
import { mulberry32, rint } from "./rng";

export const TILE = 32;
export const MW = 240;
export const MH = 240; // city rows
/** Total grid height: the city (rows 0..MH-1) + the interior pockets stacked underneath. */
export const GH = 580;

export const T = {
  GRASS: 0,
  ROAD: 1,
  SIDE: 2,
  FLOOR: 3,
  WALL: 4,
  DIRT: 5,
  WATER: 6,
  FOREST: 7,
  CROP: 8,
  RUBBLE: 9,
  PLAZA: 10,
  GRAVEL: 11,
  CARPET: 12,
  TARMAC: 13,
} as const;

export const D = {
  GRASS: "relva", ROAD: "estrada", SIDE: "pavimento", FLOOR: "interior", WALL: "parede",
  DIRT: "terra", WATER: "água", FOREST: "floresta", CROP: "campo", RUBBLE: "entulho",
  PLAZA: "praça", GRAVEL: "gralha", CARPET: "soalho", TARMAC: "parque",
};

export const isRoad = (t: number) => t === T.ROAD;
export const isFloorTile = (t: number) => t === T.FLOOR || t === T.CARPET;

/** Prop placed on a tile (world px position is derived from its tile). */
export interface PropObj {
  kind: string;
  tx: number;
  ty: number;
  /** optional variant tint index */
  v?: number;
}

/** Solid rect in WORLD pixels used for exact circle-vs-rect physics. */
export interface Portal {
  /** where the player is put after using the portal (world px) */
  x: number; y: number;
  /** centre of the opposite doorway: followers appear here (world px) */
  bx: number; by: number;
  /** building index */
  bi: number;
  dir: "in" | "out";
}

export interface SRect { x: number; y: number; w: number; h: number }
interface SolidProp { x: number; y: number; w: number; h: number } // same rect stored on grid

export interface RectT { x: number; y: number; w: number; h: number } // in tiles
export interface CanopyDef extends RectT { label: string }

export interface World {
  seed: number;
  tiles: Uint8Array;
  decor: Uint8Array;
  trees: Uint8Array; // 0 none, 1 oak, 2 pine, 3 autumn, 4 dark oak
  fsolid: Uint8Array; // furniture collision (interiors)
  pSolid: Uint8Array; // tile-blocking props for pathfinding / placement
  pGrid: (SolidProp[])[]; // precise world-px collision rects bucketed by tile
  cColliders: { x: number; y: number; r: number }[]; // static circle colliders (fountain basins)
  bAt: Int32Array;
  barriers: Map<number, Barrier>;
  /** door tile -> where you come out (city door <-> interior exit door) */
  portals: Map<number, Portal>;
  buildings: Building[];
  vehicles: Vehicle[];
  furniture: Map<string, { b: Building; f: FurnitureDef }>;
  pois: { x: number; y: number; name: string; kind: string; bid: string }[];
  campSpots: { x: number; y: number }[];
  props: PropObj[];
  roadMark: Uint8Array; // 0 plain asphalt, 1 dash_h, 2 dash_v, 3 zebra_v, 4 zebra_h
  lots: RectT[]; // parking lots (bay stripes drawn on these)
  courts: RectT[]; // basketball courts (court lines drawn on these)
  canopies: CanopyDef[]; // gas canopies (drawn overhead; player & pumps under them)
  preferredSpawn: { x: number; y: number };
}

export const bkey = (x: number, y: number) => y * MW + x;
const key = bkey;

export type District = "downtown" | "commercial" | "residential" | "industrial" | "forest" | "field" | "village";
export function districtAt(cx: number, cy: number, _seed: number): District {
  const r = Math.hypot(cx - MW / 2, cy - MH / 2);
  return r < 55 ? "downtown" : r < 95 ? "commercial" : r < 130 ? "residential" : "forest";
}

interface TypeDef {
  name: string;
  roles: string[];
  containers: string[];
  bench?: string;
  poi?: boolean;
  minW: number;
  furniture: string[];
}

export const BTYPES: Record<string, TypeDef> = {
  house: { name: "Habitação", roles: ["living", "kitchen", "bedroom", "bath", "bedroom"], containers: ["fridge", "cupboard", "drawer", "wardrobe", "nightstand", "bookshelf"], minW: 5, furniture: ["sofa", "table", "tv", "bed", "wardrobe", "nightstand", "dresser"] },
  apartment: { name: "Apartamento", roles: ["living", "kitchen", "bedroom", "bath", "bedroom"], containers: ["fridge", "drawer", "wardrobe", "nightstand", "bookshelf"], minW: 5, furniture: ["sofa", "table", "bed", "wardrobe", "dresser", "tv"] },
  shop: { name: "Loja", roles: ["shopfloor", "backroom", "office"], containers: ["shelf", "register", "crate", "drawer"], minW: 9, furniture: ["counter", "shelf", "register", "crate", "desk"] },
  supermarket: { name: "Supermercado", roles: ["shopfloor", "shopfloor", "backroom", "office"], containers: ["shelf", "fridge", "register", "crate"], minW: 14, poi: true, furniture: ["shelf", "counter", "register", "fridge", "crate"] },
  pharmacy: { name: "Farmácia", roles: ["shopfloor", "backroom", "office"], containers: ["medical", "shelf", "drawer", "register"], minW: 9, poi: true, furniture: ["shelf", "counter", "cabinet", "desk"] },
  hospital: { name: "Hospital", roles: ["ward", "ward", "pharmacy", "reception", "office"], containers: ["medical", "cabinet", "drawer", "locker"], minW: 14, poi: true, bench: "medical", furniture: ["medbed", "cabinet", "counter", "desk", "locker"] },
  police: { name: "Esquadra de Polícia", roles: ["office", "armory", "locker", "cells"], containers: ["weapon_rack", "locker", "drawer", "cabinet"], minW: 11, poi: true, bench: "gunbench", furniture: ["desk", "locker", "rack", "counter"] },
  fire: { name: "Quartel de Bombeiros", roles: ["bay", "locker", "office", "dorm"], containers: ["gear", "locker", "toolbox", "crate"], minW: 12, poi: true, furniture: ["locker", "rack", "desk", "bed"] },
  school: { name: "Escola", roles: ["class", "class", "hall", "office"], containers: ["locker", "drawer", "bookshelf", "cabinet"], minW: 12, poi: true, furniture: ["desk", "locker", "shelf", "table"] },
  university: { name: "Universidade", roles: ["lecture", "library", "lab", "office"], containers: ["bookshelf", "drawer", "cabinet", "locker"], minW: 12, poi: true, furniture: ["desk", "shelf", "table", "locker"] },
  factory: { name: "Fábrica", roles: ["floor", "floor", "office", "store"], containers: ["crate", "toolbox", "drawer", "shelf"], minW: 12, poi: true, bench: "mechanic", furniture: ["machine", "crate", "bench", "desk"] },
  warehouse: { name: "Armazém", roles: ["floor", "floor", "office"], containers: ["crate", "shelf", "toolbox"], minW: 12, poi: true, bench: "workbench", furniture: ["crate", "shelf", "pallet"] },
  gas: { name: "Loja 24/7", roles: ["shopfloor", "backroom"], containers: ["shelf", "register", "toolbox", "crate"], minW: 10, poi: true, furniture: ["counter", "shelf", "register", "fridge"] },
  garage: { name: "Oficina", roles: ["bay", "bay", "office"], containers: ["toolbox", "crate", "drawer"], minW: 10, poi: true, bench: "mechanic", furniture: ["bench", "crate", "shelf", "desk"] },
  church: { name: "Igreja", roles: ["nave", "nave", "sacristy"], containers: ["cabinet", "drawer", "bookshelf"], minW: 8, poi: true, furniture: ["pew", "altar", "table"] },
  bank: { name: "Banco", roles: ["hall", "vault", "office"], containers: ["register", "cabinet", "drawer"], minW: 10, poi: true, furniture: ["counter", "desk", "cabinet"] },
  restaurant: { name: "Restaurante", roles: ["dining", "dining", "kitchen"], containers: ["fridge", "cupboard", "shelf", "register"], minW: 10, furniture: ["table", "counter", "shelf", "fridge"] },
  office: { name: "Escritório", roles: ["open", "open", "office"], containers: ["drawer", "cabinet", "bookshelf"], minW: 10, furniture: ["desk", "cabinet", "table", "shelf"] },
  military: { name: "Posto Militar", roles: ["barracks", "armory", "store"], containers: ["military", "weapon_rack", "locker", "crate"], minW: 10, poi: true, bench: "gunbench", furniture: ["bed", "rack", "desk", "crate"] },
  cabin: { name: "Cabana", roles: ["living"], containers: ["cupboard", "drawer", "crate"], minW: 5, furniture: ["bed", "table", "crate"] },
  barn: { name: "Celeiro", roles: ["floor"], containers: ["crate", "shelf", "toolbox"], minW: 8, furniture: ["crate", "pallet", "shelf"] },
  shelter: { name: "Abrigo Subterrâneo", roles: ["hall", "store", "dorm"], containers: ["military", "crate", "medical", "locker"], minW: 10, poi: true, bench: "medical", furniture: ["crate", "bed", "shelf", "desk"] },
  camp: { name: "Acampamento", roles: ["open"], containers: ["crate", "shelf"], minW: 7, poi: true, furniture: ["crate", "pallet"] },
  radio: { name: "Torre de Rádio", roles: ["control", "store"], containers: ["cabinet", "crate", "drawer"], minW: 8, poi: true, bench: "workbench", furniture: ["desk", "cabinet", "crate"] },
};

/** Width (in tiles, depth is always 1 tile) of each furniture kind. Matches PNG texel sizes. */
export const FURN_W: Record<string, number> = {
  sofa: 2, table: 2, counter: 2, bed: 2, medbed: 2, shelf: 2, desk: 2, bench: 2,
  pew: 2, altar: 2, workbench: 2, medstation: 2, gunbench: 2, mechanic: 2,
};

/* ------------------------------------------------------------------ vehicles */
export function vehDims(kind: string): { hl: number; hw: number } {
  switch (kind) {
    case "bus": return { hl: 42, hw: 13 };
    case "fire": return { hl: 42, hw: 13 };
    case "camper": return { hl: 33, hw: 13 };
    case "van": return { hl: 31, hw: 13 };
    case "ambulance": return { hl: 31, hw: 13 };
    case "pickup": return { hl: 30, hw: 12 };
    case "moto": return { hl: 13, hw: 5 };
    case "suv": return { hl: 29, hw: 12 };
    default: return { hl: 28, hw: 12 }; // car / police / school car
  }
}

const VKINDS = [
  { kind: "car", name: "Carro", body: "#c23c38", fuel: [20, 70], hp: 260 },
  { kind: "car", name: "Carro Azul", body: "#3b74b8", fuel: [15, 65], hp: 260 },
  { kind: "car", name: "Carro Verde", body: "#3f8f5d", fuel: [15, 65], hp: 260 },
  { kind: "pickup", name: "Pickup", body: "#b8332e", fuel: [20, 70], hp: 320 },
  { kind: "suv", name: "SUV", body: "#7d8490", fuel: [20, 80], hp: 300 },
  { kind: "van", name: "Furgão", body: "#cfd3d8", fuel: [20, 70], hp: 340 },
  { kind: "camper", name: "Autocaravana", body: "#e4dcc6", fuel: [25, 90], hp: 380 },
  { kind: "police", name: "Viatura da Polícia", body: "#2e3542", fuel: [30, 80], hp: 330 },
  { kind: "ambulance", name: "Ambulância", body: "#f0efe8", fuel: [25, 80], hp: 360 },
  { kind: "bus", name: "Autocarro Escolar", body: "#e8b428", fuel: [30, 90], hp: 480 },
];

export function spawnVehicle(w: World, rng: () => number, tx: number, ty: number, angle: number, kindName?: string, bodyOverride?: string): Vehicle {
  const k = kindName
    ? VKINDS.find((x) => x.kind === kindName) || { kind: kindName, name: kindName, body: bodyOverride || "#b8332e", fuel: [30, 85], hp: 380 }
    : VKINDS[Math.floor(rng() * VKINDS.length)];
  const fuel = Math.round(k.fuel[0] + rng() * (k.fuel[1] - k.fuel[0]));
  const v: Vehicle = {
    id: "V" + w.vehicles.length + "_" + tx + "_" + ty,
    kind: k.kind, name: k.name, x: Math.round(tx * TILE + TILE / 2), y: Math.round(ty * TILE + TILE / 2),
    angle, speed: 0, fuel, maxFuel: 100, hp: Math.round(k.hp * (0.5 + rng() * 0.5)), maxHp: k.hp,
    body: bodyOverride || k.body, storage: [], driver: null, honk: 0, alarmT: 0,
  };
  if (rng() < 0.45) {
    const loot = LOOT.car_trunk;
    const n = 1 + Math.floor(rng() * 3);
    for (let i = 0; i < n; i++) {
      const e = loot[Math.floor(rng() * loot.length)];
      if (e && rng() < 0.75) v.storage.push({ uid: v.id + "s" + i, id: e.id, qty: rint(rng, e.qty[0], e.qty[1]) });
    }
  }
  w.vehicles.push(v);
  return v;
}

/* ------------------------------------------------------------------ props & colliders */
const PFENCE_KINDS = new Set(["pfence_h", "pfence_v", "pfence_post", "wfence_h", "wfence_v", "chain_h", "chain_v"]);
export const GROUND_DECOR = new Set([
  "planks", "trashbag", "tire", "bones", "corpse_0", "corpse_1", "corpse_2", "gore_0", "gore_1", "gore_2",
]);

const PATH_SOLID_PROPS = new Set([
  "pfence_h", "pfence_v", "pfence_post", "wfence_h", "wfence_v", "chain_h", "chain_v",
  "bench", "fountain", "swing", "slide", "kiosk", "gas_pump", "dumpster", "hedge", "barrel", "crate", "barrier", "rock",
  "sandbag", "tires", "tent_olive", "tent_red", "billboard",
]);

/** Exact world-px collision boxes for a prop sprite (centered on its tile base, 32 world units = 16 texels). */
function propBoxes(p: PropObj): SRect[] {
  const bx = p.tx * TILE, by = p.ty * TILE;
  const k = p.kind;
  // fences occupy the middle of their tile along the run axis (thin strips -> walk right up to them!)
  if (k === "pfence_h" || k === "wfence_h" || k === "chain_h") return [{ x: bx, y: by + 14, w: 32, h: 6 }];
  if (k === "pfence_v" || k === "wfence_v" || k === "chain_v") return [{ x: bx + 13, y: by, w: 6, h: 32 }];
  if (k === "pfence_post") return [{ x: bx + 10, y: by + 10, w: 12, h: 12 }];
  if (k === "pfence_gate") return [];
  switch (k) {
    case "lamp": return [{ x: bx + 13, y: by + 24, w: 6, h: 7 }];
    case "sign_stop": case "sign_75": case "sign_ped": case "sign_noentry":
      return [{ x: bx + 14, y: by + 26, w: 4, h: 5 }];
    case "hydrant": return [{ x: bx + 11, y: by + 20, w: 10, h: 9 }];
    case "bin": case "mailbox": return [{ x: bx + 11, y: by + 18, w: 10, h: 11 }];
    case "bench": return [{ x: bx - 6, y: by + 12, w: 44, h: 12 }];
    case "fountain": return [];
    case "swing": return [{ x: bx + 4, y: by + 24, w: 8, h: 8 }, { x: bx + 22, y: by + 24, w: 8, h: 8 }, { x: bx + 2, y: by + 14, w: 28, h: 6 }];
    case "slide": return [{ x: bx + 6, y: by + 18, w: 20, h: 12 }];
    case "kiosk": return [{ x: bx - 22, y: by + 2, w: 76, h: 22 }];
    case "gas_pump": return [{ x: bx + 7, y: by + 16, w: 18, h: 14 }];
    case "dumpster": return [{ x: bx - 2, y: by + 10, w: 36, h: 20 }];
    case "hedge": return [{ x: bx, y: by + 10, w: 32, h: 18 }];
    case "rock": return [{ x: bx + 5, y: by + 12, w: 22, h: 16 }];
    case "barrel": return [{ x: bx + 10, y: by + 16, w: 12, h: 12 }];
    case "crate": return [{ x: bx + 8, y: by + 14, w: 16, h: 16 }];
    case "barrier": return [{ x: bx + 2, y: by + 20, w: 28, h: 10 }];
    case "cone": return [{ x: bx + 13, y: by + 24, w: 6, h: 6 }];
    case "bball_hoop": return [{ x: bx + 13, y: by + 28, w: 6, h: 6 }];
    case "busstop":
      // shelter back wall + bench along top of tile; walk into shelter from south
      return [{ x: bx - 34, y: by + 8, w: 100, h: 6 }, { x: bx - 32, y: by + 16, w: 96, h: 10 }];
    case "sandbag": return [{ x: bx - 8, y: by + 14, w: 48, h: 14 }];
    case "tires": return [{ x: bx + 4, y: by + 14, w: 24, h: 16 }];
    case "tent_olive": case "tent_red": return [{ x: bx - 14, y: by + 2, w: 60, h: 24 }];
    case "billboard": return [{ x: bx - 8, y: by + 22, w: 48, h: 10 }];
    case "bio_sign": return [{ x: bx + 14, y: by + 26, w: 4, h: 5 }];
    case "stump": return [{ x: bx + 10, y: by + 18, w: 12, h: 12 }];
    case "log": return [{ x: bx + 3, y: by + 20, w: 26, h: 10 }];
    default: return []; // bushes & flowers are decorative (walk through foliage!)
  }
}

export function propBoxesFor(p: PropObj): SRect[] { return propBoxes(p); }


/* ------------------------------------------------------------------ grid geometry (computed once in makeWorld) */
// Roads: 3 asphalt tiles wide; sidewalks (1 tile) along both sides -> 5-tile corridor.
export const ROAD_X = [22, 53, 84, 115, 146, 177, 208]; // vertical asphalt left edges
export const ROAD_Y = [16, 34, 52, 70, 88, 106, 124, 142, 160, 178, 196, 214]; // horizontal asphalt top rows

export const innerBlockRect = (c: number, r: number): RectT => ({
  x: ROAD_X[c] + 4, // +4 because asphalt is vx..vx+2 and sidewalk vx+3
  y: ROAD_Y[r] + 4,
  w: 26,
  h: 13,
});

/* ------------------------------------------------------------------ main world builder */
export function makeWorld(seed: number): World {
  const rng = mulberry32(seed);
  const tiles = new Uint8Array(MW * GH).fill(T.GRASS);
  const decor = new Uint8Array(MW * GH);
  const trees = new Uint8Array(MW * GH);
  const fsolid = new Uint8Array(MW * GH);
  const pSolid = new Uint8Array(MW * GH);
  const pGrid: (SolidProp[])[] = new Array(MW * GH);
  const bAt = new Int32Array(MW * GH).fill(-1);
  const roadMark = new Uint8Array(MW * GH);
  const w: World = {
    seed, tiles, decor, trees, fsolid, pSolid, pGrid, cColliders: [], bAt,
    barriers: new Map(), portals: new Map(), buildings: [], vehicles: [], furniture: new Map(), pois: [], campSpots: [],
    props: [], roadMark, lots: [], courts: [], canopies: [],
    preferredSpawn: { x: 100 * TILE + 16, y: 91 * TILE + 16 },
  };

  const idx = (x: number, y: number) => y * MW + x;
  const setT = (x: number, y: number, t: number) => { if (x >= 0 && y >= 0 && x < MW && y < GH) tiles[idx(x, y)] = t; };
  const reservePaths = new Set<number>();
  const reserve = (x: number, y: number) => { if (x >= 0 && y >= 0 && x < MW && y < MH) reservePaths.add(idx(x, y)); };
  const isReserved = (x: number, y: number) => reservePaths.has(idx(x, y));

  /* ---- 1. road grid ---- */
  const VX0 = ROAD_X[0], VX1 = ROAD_X[ROAD_X.length - 1] + 2; // 22 .. 210
  const HY0 = ROAD_Y[0], HY1 = ROAD_Y[ROAD_Y.length - 1] + 2; // 16 .. 216
  for (const hy of ROAD_Y) for (let x = VX0; x <= VX1; x++) for (let d = 0; d < 3; d++) setT(x, hy + d, T.ROAD);
  for (const vx of ROAD_X) for (let y = HY0; y <= HY1; y++) for (let d = 0; d < 3; d++) setT(vx + d, y, T.ROAD);

  // lane center dashes on middle asphalt tile/row
  for (const hy of ROAD_Y) {
    for (let x = VX0; x <= VX1; x++) {
      if (roadMark[idx(x, hy + 1)] === 0) roadMark[idx(x, hy + 1)] = 1;
    }
  }
  for (const vx of ROAD_X) {
    for (let y = HY0; y <= HY1; y++) {
      if (roadMark[idx(vx + 1, y)] === 0 && tiles[idx(vx + 1, y)] === T.ROAD) roadMark[idx(vx + 1, y)] = 2;
    }
  }
  // intersections (plain asphalt 3x3) + zebra crosswalk ring on asphalt tiles (connecting sidewalks!)
  for (const vx of ROAD_X) {
    for (const hy of ROAD_Y) {
      for (let y = hy; y < hy + 3; y++) for (let x = vx; x < vx + 3; x++) roadMark[idx(x, y)] = 0;
      for (let x = vx; x < vx + 3; x++) {
        roadMark[idx(x, hy - 1)] = 3; roadMark[idx(x, hy + 3)] = 3; // crosswalk across vertical road (bars along Y)
      }
      for (let y = hy; y < hy + 3; y++) {
        roadMark[idx(vx - 1, y)] = 4; roadMark[idx(vx + 3, y)] = 4; // crosswalk across horizontal road (bars along X)
      }
    }
  }
  // Clear any crosswalk tiles that are not on road (shouldn't happen, but safe) & fix sidewalks below.
  for (let y = 0; y < MH; y++)
    for (let x = 0; x < MW; x++) if (tiles[idx(x, y)] !== T.ROAD) roadMark[idx(x, y)] = 0;

  /* ---- 2. sidewalks: any non-road tile adjacent (8-way) to asphalt ---- */
  for (let y = 1; y < MH - 1; y++) {
    for (let x = 1; x < MW - 1; x++) {
      const i = idx(x, y);
      if (tiles[i] !== T.GRASS) continue;
      let near = false;
      for (let oy = -1; oy <= 1 && !near; oy++)
        for (let ox = -1; ox <= 1; ox++)
          if (tiles[idx(x + ox, y + oy)] === T.ROAD) { near = true; break; }
      if (near) tiles[i] = T.SIDE;
    }
  }

  /* ---- 3. forest outskirts around the grid ---- */
  for (let y = 0; y < MH; y++) {
    for (let x = 0; x < MW; x++) {
      const i = idx(x, y);
      if (tiles[i] !== T.GRASS) continue;
      if (x < 20 || x > 212 || y < 14 || y > 218) tiles[i] = T.FOREST;
    }
  }

  /* ---- 4. props helper with path protection ---- */
  const placeProp = (kind: string, tx: number, ty: number, opts: { pathOk?: boolean } = {}) => {
    if (tx < 1 || ty < 1 || tx >= MW - 1 || ty >= MH - 1) return false;
    const i = idx(tx, ty);
    const t = tiles[i];
    if (t === T.WALL || t === T.FLOOR || t === T.CARPET || t === T.ROAD || t === T.WATER || t === T.TARMAC) return false;
    if (!opts.pathOk && isReserved(tx, ty)) return false;
    if (w.barriers.has(bkey(tx, ty)) || trees[i] || fsolid[i] || pSolid[i]) return false;
    // avoid overlapping fence lines with non-fences
    const isF = PFENCE_KINDS.has(kind);
    const boxes = propBoxes({ kind, tx, ty });
    for (const box of boxes) {
      // quick overlap check against existing grid boxes on overlapped tiles
      const x0 = Math.max(0, Math.floor(box.x / TILE)), x1 = Math.min(MW - 1, Math.floor((box.x + box.w) / TILE));
      const y0 = Math.max(0, Math.floor(box.y / TILE)), y1 = Math.min(MH - 1, Math.floor((box.y + box.h) / TILE));
      for (let yy = y0; yy <= y1; yy++) for (let xx = x0; xx <= x1; xx++) {
        const arr = w.pGrid[key(xx, yy)];
        if (arr) for (const b of arr) {
          if (box.x < b.x + b.w && box.x + box.w > b.x && box.y < b.y + b.h && box.y + box.h > b.y) {
            // fences may overlap corners slightly, but never stack in the same tile center
            if (isF || t !== T.GRASS) return false;
          }
        }
      }
    }
    const p: PropObj = { kind, tx, ty };
    w.props.push(p);
    for (const r of boxes) {
      const x0 = Math.max(0, Math.floor(r.x / TILE)), x1 = Math.min(MW - 1, Math.floor((r.x + r.w) / TILE));
      const y0 = Math.max(0, Math.floor(r.y / TILE)), y1 = Math.min(MH - 1, Math.floor((r.y + r.h) / TILE));
      for (let yy = y0; yy <= y1; yy++) for (let xx = x0; xx <= x1; xx++) {
        const k = key(xx, yy);
        if (!w.pGrid[k]) w.pGrid[k] = [];
        w.pGrid[k].push(r);
      }
    }
    if (PATH_SOLID_PROPS.has(kind)) pSolid[i] = 1;
    return true;
  };

  const placeTree = (kind: number, tx: number, ty: number) => {
    if (tx < 1 || ty < 1 || tx >= MW - 1 || ty >= MH - 1) return;
    const i = idx(tx, ty);
    if (tiles[i] !== T.GRASS && tiles[i] !== T.FOREST && tiles[i] !== T.DIRT) return;
    if (trees[i] || fsolid[i] || pSolid[i] || w.bAt[i] >= 0 || isReserved(tx, ty)) return;
    for (const [ox, oy] of [[1,0],[-1,0],[0,1],[0,-1]]) if (pSolid[idx(tx + ox, ty + oy)]) return;
    // don't put trees right next to exterior doors / paths or directly in front of windows facing street
    trees[i] = kind;
  };

  /** Build a white/wood fence perimeter around an inner rectangle of tiles, skipping reserved gates. */
  const fenceRect = (x0: number, y0: number, x1: number, y1: number, style: "picket" | "wood" | "chain" = "picket") => {
    const H = style === "picket" ? "pfence_h" : style === "wood" ? "wfence_h" : "chain_h";
    const V = style === "picket" ? "pfence_v" : style === "wood" ? "wfence_v" : "chain_v";
    const placed = new Set<string>();
    const put = (kind: string, tx: number, ty: number) => {
      const k = kind + ":" + tx + ":" + ty;
      if (placed.has(k)) return;
      // fence tiles can also be drawn on grass verge (`by0+bh` etc.) — allow SIDE? Keep fences off asphalt & sidewalks
      const t = tiles[idx(tx, ty)];
      if (t === T.SIDE || t === T.ROAD || t === T.TARMAC || t === T.PLAZA || t === T.WALL) return;
      // never block a reserved gate/path tile
      if (isReserved(tx, ty)) return;
      if (placeProp(kind, tx, ty)) placed.add(k);
    };
    for (let x = x0; x <= x1; x++) { put(H, x, y0); put(H, x, y1); }
    for (let y = y0; y <= y1; y++) { put(V, x0, y); put(V, x1, y); }
    // corner posts: draw posts at corners so seams look crisp (visual only — small collision already from rails)
    // Add posts to props list purely for drawing (non-colliding) if not on reserved tiles:

  };

  /* ---- interior door-keep-clear registry ---- */
  const doorClear = new Set<number>();
  const markDoorClear = (dx: number, dy: number) => {
    for (const [ox, oy] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) doorClear.add(key(dx + ox, dy + oy));
  };

  /* ---- building builder ----
   * Every building is TWO places, like in Death Road to Canada:
   *   · a small SOLID SHELL in the city (what you see from the street) with one front door, and
   *   · a much bigger INTERIOR POCKET stacked below the city rows (what you see once inside).
   * The doorways are portals: walking through one teleports you to the other side, and from
   * inside you can only see the interior (everything else is black). */
  let podX = 2, podY = MH + 4, podRowH = 0;
  const allocPocket = (pw: number, ph: number) => {
    if (podX + pw + 2 > MW) { podX = 2; podY += podRowH + 4; podRowH = 0; }
    const r = { x: podX, y: podY };
    podX += pw + 4; podRowH = Math.max(podRowH, ph);
    return r;
  };
  const makeBuilding = (ex0: number, ey0: number, ew: number, eh: number, type: string, skin?: string, nameOverride?: string): Building | null => {
    if (ew < 5 || eh < 4) return null;
    const ex1 = ex0 + ew, ey1 = ey0 + eh;
    const td = BTYPES[type] || BTYPES.house;
    const carpet = type === "church" || type === "bank" || type === "hospital";
    const idxB = w.buildings.length;

    // outside: a solid shell the size of the little house you see from the street
    for (let y = ey0; y < ey1; y++) {
      for (let x = ex0; x < ex1; x++) {
        const i = idx(x, y);
        tiles[i] = T.WALL; trees[i] = 0; pSolid[i] = 0; bAt[i] = idxB;
      }
    }

    // inside: a roomy pocket (about twice the street size in each direction)
    const bw = Math.min(46, ew * 2 + 3);
    const bh = Math.min(30, Math.max(12, Math.round(eh * 2.3) + 1));
    const pk = allocPocket(bw, bh);
    const bx0 = pk.x, by0 = pk.y;
    const x1 = bx0 + bw, y1 = by0 + bh;
    for (let y = by0; y < y1; y++) {
      for (let x = bx0; x < x1; x++) {
        const i = idx(x, y);
        const wall = x === bx0 || x === x1 - 1 || y === by0 || y === y1 - 1;
        tiles[i] = wall ? T.WALL : carpet ? T.CARPET : T.FLOOR;
        trees[i] = 0; pSolid[i] = 0; bAt[i] = idxB;
      }
    }

    const rooms: Building["rooms"] = [];
    const doors: { x: number; y: number; horiz: boolean }[] = [];
    const ix = bx0 + 1, iy = by0 + 1, iw = bw - 2, ih = bh - 2;
    const minRoom = 4; // rooms are at least 4×4 tiles: roomy, DR2C style

    const isOpen = (tx: number, ty: number) => tiles[idx(tx, ty)] === T.FLOOR || tiles[idx(tx, ty)] === T.CARPET;
    const bsp = (x: number, y: number, rw: number, rh: number, depth: number) => {
      const canV = rw >= 2 * minRoom + 1, canH = rh >= 2 * minRoom + 1;
      if (depth <= 0 || (!canV && !canH) || (type === "church")) {
        rooms.push({ x, y, w: rw, h: rh, role: "living" });
        return;
      }
      const vert = canV && (!canH || (rw > rh ? rng() < 0.8 : rng() < 0.3));
      if (vert) {
        const wx = x + minRoom + Math.floor(rng() * (rw - 2 * minRoom));
        for (let yy = y; yy < y + rh; yy++) tiles[idx(wx, yy)] = T.WALL;
        bsp(x, y, wx - x, rh, depth - 1);
        bsp(wx + 1, y, x + rw - (wx + 1), rh, depth - 1);
        // the doorway goes in last, where both sides are open floor, so every room stays reachable
        const cand: number[] = [];
        for (let yy = y; yy < y + rh; yy++) if (isOpen(wx - 1, yy) && isOpen(wx + 1, yy)) cand.push(yy);
        const dy = cand.length ? cand[Math.floor(rng() * cand.length)] : y + Math.floor(rh / 2);
        tiles[idx(wx, dy)] = type === "church" ? T.CARPET : T.FLOOR;
        if (type !== "church") doors.push({ x: wx, y: dy, horiz: false });
      } else {
        const wy = y + minRoom + Math.floor(rng() * (rh - 2 * minRoom));
        for (let xx = x; xx < x + rw; xx++) tiles[idx(xx, wy)] = T.WALL;
        bsp(x, y, rw, wy - y, depth - 1);
        bsp(x, wy + 1, rw, y + rh - (wy + 1), depth - 1);
        const cand: number[] = [];
        for (let xx = x; xx < x + rw; xx++) if (isOpen(xx, wy - 1) && isOpen(xx, wy + 1)) cand.push(xx);
        const dx = cand.length ? cand[Math.floor(rng() * cand.length)] : x + Math.floor(rw / 2);
        tiles[idx(dx, wy)] = type === "church" ? T.CARPET : T.FLOOR;
        if (type !== "church") doors.push({ x: dx, y: wy, horiz: true });
      }
    };
    // church gets one grand nave
    if (type === "church") rooms.push({ x: ix, y: iy, w: iw, h: ih, role: "nave" });
    else {
      // shops, warehouses and the like are open-plan: few partitions, big floors
      const OPEN_PLAN = ["supermarket", "gas", "shop", "pharmacy", "restaurant", "bank", "warehouse", "factory", "garage"];
      bsp(ix, iy, iw, ih, OPEN_PLAN.includes(type) ? 2 : bw >= 28 ? 4 : bw >= 20 ? 3 : 2);
    }

    rooms.sort((a, b) => b.w * b.h - a.w * a.h);
    rooms.forEach((r, i) => {
      if (type === "church") r.role = r.w * r.h > (iw * ih) * 0.4 ? "nave" : "sacristy";
      else r.role = td.roles[i % td.roles.length];
    });

    // interior doors + door-clear zones
    for (const dr of doors) {
      w.barriers.set(bkey(dr.x, dr.y), { x: dr.x, y: dr.y, kind: "door", open: false, hp: 55, maxHp: 55, horiz: dr.horiz });
      markDoorClear(dr.x, dr.y);
    }

    // exit doorway(s) on the pocket's south wall + the matching front door(s) of the shell
    const sy = y1 - 1;
    const esy = ey1 - 1;
    const floorT = type === "church" || carpet ? T.CARPET : T.FLOOR;
    const isFloorAt = (tx: number, ty: number) => tiles[idx(tx, ty)] === T.FLOOR || tiles[idx(tx, ty)] === T.CARPET;
    const big = ew >= 11 || !!(skin && ["grocery", "school", "hospital", "fire", "police", "motel", "shop247", "gas"].includes(skin));
    const nD = big && ew >= 8 ? 2 : 1;
    let bestX = bx0 + Math.floor(bw / 2), bestScore = -999;
    for (let x = bx0 + 2; x <= x1 - 3 - (nD - 1); x++) {
      let sc = -Math.abs(x - (bx0 + bw / 2 - 0.5)) * 0.2;
      for (let k = 0; k < nD; k++) if (isFloorAt(x + k, sy - 1) && isFloorAt(x + k, sy - 2)) sc += 5;
      if (sc > bestScore) { bestScore = sc; bestX = x; }
    }
    const exX = ex0 + Math.floor((ew - nD) / 2);
    for (let k = 0; k < nD; k++) {
      const dxi = bestX + k, dxo = exX + k;
      tiles[idx(dxi, sy - 1)] = floorT; // never let a partition wall block the arrival tile
      tiles[idx(dxi, sy)] = floorT;
      markDoorClear(dxi, sy);
      markDoorClear(dxi, sy - 1);
      setT(dxo, esy, T.FLOOR);
      w.barriers.set(bkey(dxo, esy), { x: dxo, y: esy, kind: "door", open: true, hp: 999, maxHp: 999, horiz: true, portal: true });
      reserve(dxo, esy + 1);
      w.portals.set(idx(dxo, esy), { x: dxi * TILE + 16, y: (sy - 1) * TILE + 18, bx: dxi * TILE + 16, by: sy * TILE + 16, bi: idxB, dir: "in" });
      w.portals.set(idx(dxi, sy), { x: dxo * TILE + 16, y: (esy + 1) * TILE + 20, bx: dxo * TILE + 16, by: esy * TILE + 16, bi: idxB, dir: "out" });
    }

    const b: Building = {
      id: "B" + idxB, x: ex0, y: ey0, w: ew, h: eh,
      type, name: nameOverride || td.name, poi: !!td.poi || ["supermarket", "school", "church", "gas", "pharmacy"].includes(type),
      district: "residential", rooms, furniture: [], floor: carpet ? T.CARPET : T.FLOOR,
      skin, in: { x: bx0, y: by0, w: bw, h: bh },
    };
    w.buildings.push(b);
    if (b.poi) w.pois.push({ x: (ex0 + ew / 2) * TILE, y: (ey0 + eh / 2) * TILE, name: b.name, kind: type, bid: b.id });

    furnish(w, rng, b, td, doorClear);
    return b;
  };

  /** Lay stone front path from every south door down to sidewalk (and reserve it from trees/fences). */
  const connectDoorToSidewalk = (doorTx: number, wallTy: number, targetSidewalkTy: number) => {
    const dir = targetSidewalkTy >= wallTy ? 1 : -1;
    for (let y = wallTy + dir; dir > 0 ? y <= targetSidewalkTy : y >= targetSidewalkTy; y += dir) {
      const i = idx(doorTx, y);
      reserve(doorTx, y);
      if (tiles[i] === T.GRASS || tiles[i] === T.DIRT) tiles[i] = T.PLAZA;
      trees[i] = 0; pSolid[i] = 0;
    }
  };

  /* ================================================================== SHOWCASE BLOCKS (reference map!)
   * Inner block coordinates:
   *   (c,r) -> bx0 = 26 + c*31, by0 = 20 + r*18, bw = 26, bh = 13.
   *   North sidewalk at by0 - 1, south sidewalk at by0 + bh (= by0 + 13),
   *   west sidewalk at bx0 - 1, east sidewalk at bx0 + bw (= bx0 + 26).
   */

  // Helper to build a row of cottages inside inner block (c,r) with fences, yards, front paths, yard trees & bushes.
  const residentialBlock = (c: number, r: number, opts: { count?: number; palette?: string[]; woodFence?: boolean; driveways?: boolean } = {}) => {
    const { x: bx0, y: by0, w: bw, h: bh } = innerBlockRect(c, r);
    const count = opts.count ?? (rng() < 0.5 ? 4 : 3);
    const houseSkinByType: Record<string, string> = {};
    void houseSkinByType;
    const houseW = count === 4 ? 5 : 7; // 4×(5w) on 6-pitch, or 3×(7w) on 8-pitch
    const pitch = count === 4 ? 6 : 8;
    const marginL = Math.floor((bw - ((count - 1) * pitch + houseW)) / 2);
    const fy = by0 + bh - 2; // front fence row (12th row of inner block), 1 verge row to south sidewalk
    const wallY = fy - 4; // south wall row -> house b.h = 5 -> b.y = wallY - 4
    const bY = wallY - 4;
    const southSidewalkY = by0 + bh;

    const fenceStyle = opts.woodFence ? "wood" : "picket";
    const lotRects: { x0: number; x1: number; doorX: number; pathX: number[] }[] = [];

    for (let i = 0; i < count; i++) {
      const lx = bx0 + marginL + i * pitch; // lot left inner coordinate
      const b = makeBuilding(lx, bY, houseW, 5, i % 4 === 3 && rng() < 0.35 ? "apartment" : "house", undefined);
      if (b) {
        // skinColor for pastel cottage via optional color override list
        if (opts.palette && opts.palette.length) {
          const cname = opts.palette[i % opts.palette.length];
          const CMAP: Record<string, number> = { amarela: 0, azul: 1, bege: 2, cinzenta: 3, roxa: 4, verde_agua: 5, verde: 6, verde_clara: 7, vermelha: 8 };
          b.colorIdx = CMAP[cname] ?? (i % 9);
          b.skin = "house";
        } else {
          b.skin = "house";
        }
        // connect all south doors on this house to south sidewalk (through fence gate openings!)
        const pathCols = new Set<number>();
        for (let x = b.x + 1; x < b.x + b.w - 1; x++) {
          const bar = w.barriers.get(bkey(x, b.y + b.h - 1));
          if (bar && bar.kind === "door") { connectDoorToSidewalk(x, b.y + b.h - 1, southSidewalkY); pathCols.add(x); }
        }
        lotRects.push({ x0: lx, x1: lx + houseW - 1, doorX: b.x + 2, pathX: [...pathCols] });
      } else {
        lotRects.push({ x0: lx, x1: lx + houseW - 1, doorX: lx + 2, pathX: [] });
      }
    }

    // Front picket fence along fy from bx0 .. bx0+bw-1 (skipping reserved paths & fence skip on sidewalk)
    for (let x = bx0; x < bx0 + bw; x++) {
      if (tiles[idx(x, fy)] === T.PLAZA || isReserved(x, fy)) continue;
      const k = fy * MW + x;
      // one horizontal fence per tile, not stacked on side fence posts:
      const alreadyF = w.props.some((p) => (p.kind === "pfence_h" || p.kind === "wfence_h") && p.tx === x && p.ty === fy);
      if (!alreadyF) placeProp(fenceStyle === "picket" ? "pfence_h" : "wfence_h", x, fy);
      void k;
    }
    // Side dividing fences between lots (vertical) from back of house zone to front fence (skip back-alley passage at edges)
    for (let i = 0; i < count - 1; i++) {
      const sepX = lotRects[i].x1 + 1; // gap column between houses (for count=4 pitch6 & houseW5 -> exactly 1 column!)
      for (let y = bY + 1; y <= fy; y++) {
        if (tiles[idx(sepX, y)] !== T.GRASS || isReserved(sepX, y)) continue;
        placeProp(fenceStyle === "picket" ? "pfence_v" : "wfence_v", sepX, y);
      }
      // lot back boundary fence segment on the yard's back? Keep back gardens open to back alley so player can walk around houses!
    }

    // Driveways on side of block (parking pad with a car) for flavor
    if (opts.driveways !== false && rng() < 0.75) {
      // place a car on a driveway strip on east or west side of first lot
      const rightSide = bx0 + bw - 3;
      const leftSide = bx0 + 1;
      // choose side where no house overlaps (houses have margins)
      let dxTile = bx0 + 1;
      if (houseW === 7) dxTile = bx0 + bw - 2; // margin column on far right is 2 wide -> place tarmac patch in front yard edge
      void dxTile; void rightSide; void leftSide;
      // park a car parallel to the south street along the curb (on road edge lane!) away from crosswalks:
      const vxStreet = ROAD_X[c] + 1;
      void vxStreet;
      // Park 1-2 cars in front driveway pads at the outer corners of the block on T.TARMAC
      const padX = count === 4 ? bx0 + bw - 2 : bx0 + 1;
      void padX;
      // street parking on south road south lane (y = HY[r+1] + 2 -> bottom asphalt row) away from crosswalk
      const streetHy = ROAD_Y[r + 1];
      if (streetHy !== undefined) {
        const carX = bx0 + 5 + (iSeed(c, r) % 8);
        spawnVehicle(w, rng, carX, streetHy + 2, Math.PI / 2); // parked parallel facing N/S in bottom lane? Rotate cars parallel to road -> angle 0 along X!
        const v = w.vehicles[w.vehicles.length - 1];
        v.angle = 0; v.y = (streetHy + 2) * TILE + 10; // hug bottom curb
      }
    }

    // Yard trees & bushes: back yards and side/front corners (never on paths or near doors!)
    for (let y = by0; y < fy; y++) {
      for (let x = bx0; x < bx0 + bw; x++) {
        if (tiles[idx(x, y)] !== T.GRASS || trees[idx(x, y)] || isReserved(x, y)) continue;
        if (w.bAt[idx(x, y)] >= 0) continue;
        const nearPath = [-2, -1, 0, 1, 2].some((dx) => isReserved(x + dx, y)) || [-1, 0, 1].some((dy) => isReserved(x, y + dy));
        if (nearPath) continue;
        const h = hashNum(x, y, seed);
        // trees in back yards and front lawn outer edges
        if ((y < bY || y < by0 + 3) && h < 0.12) placeTree(h < 0.004 ? 3 : h < 0.045 ? 4 : 1, x, y);
        else if (y <= fy - 2 && y >= bY && h < 0.012) placeTree(1, x, y);
        else if (h > 0.72 && h < 0.81) if (y <= fy - 2) placeProp(h < 0.76 ? "bush_0" : "bush_fl", x, y);
      }
    }
    // shrubs along house facades (non-solid so they never block walking!)
    for (let x = bx0 + 1; x < bx0 + bw - 1; x++) {
      if (tiles[idx(x, wallY + 1)] === T.GRASS && !isReserved(x, wallY + 1) && !trees[idx(x, wallY + 1)] && hashNum(x, wallY, 33) < 0.38) {
        placeProp("bush_0", x, wallY + 1);
      }
    }
    // street lamps & trash bins along south sidewalk corners (small bases — player walks past)
    placeProp("lamp", bx0 + 2, by0 + bh + 0, { pathOk: true }); // on south sidewalk (SIDE tile) — lamp base is tiny
    placeProp("bin", bx0 + bw - 3, by0 + bh, { pathOk: true });
    // trash bins / mailboxes on verge next to path entrances
    const mbX = bx0 + 1;
    if (tiles[idx(mbX, fy)] !== T.PLAZA) placeProp("mailbox", mbX, fy + 1);
  };

  /* ---- SPECIFIC SHOWCASE BLOCKS (reference composition!) ---- */

  // Central Park at block (2,4): bx0=88, by0=92 (x 88..113, y 92..104)
  {
    const { x: bx0, y: by0, w: bw, h: bh } = innerBlockRect(2, 4);
    const pcx = bx0 + 13, pcy = by0 + 6; // exact center tile of park
    for (let y = by0; y < by0 + bh; y++) for (let x = bx0; x < bx0 + bw; x++) {
      const i = idx(x, y); tiles[i] = T.GRASS; trees[i] = 0; bAt[i] = -1; pSolid[i] = 0;
    }
    // Stone plaza square in center (7x7 tiles) + cross paths to all 4 sidewalks
    for (let y = pcy - 3; y <= pcy + 3; y++) for (let x = pcx - 3; x <= pcx + 3; x++) { setT(x, y, T.PLAZA); reserve(x, y); }
    for (let x = bx0; x < bx0 + bw; x++) { setT(x, pcy, T.PLAZA); reserve(x, pcy); }
    for (let y = by0; y < by0 + bh; y++) { setT(pcx, y, T.PLAZA); reserve(pcx, y); }
    reserve(pcx, by0 - 1); reserve(pcx, by0 + bh);
    reserve(bx0 - 1, pcy); reserve(bx0 + bw, pcy);

    // Fountain in center of plaza
    placeProp("fountain", pcx, pcy, { pathOk: true });

    // Park benches on plaza corners (off the cross paths)
    for (const [bx, by] of [[pcx - 3, pcy - 2], [pcx + 3, pcy - 2], [pcx - 3, pcy + 2], [pcx + 3, pcy + 2]]) {
      placeProp("bench", bx, by, { pathOk: true });
    }
    // Wooden kiosk on west lawn & playground (swing + red slide) on east lawn like reference
    placeProp("kiosk", bx0 + 4, by0 + 4);
    placeProp("swing", bx0 + bw - 7, by0 + 3);
    placeProp("slide", bx0 + bw - 5, by0 + 8);
    // White picket fence around park perimeter FIRST so fence ring is continuous!
    fenceRect(bx0, by0, bx0 + bw - 1, by0 + bh - 1, "picket");

    // Lush trees & flowering bushes inside park (never on paths / furniture)
    for (let y = by0; y < by0 + bh; y++) for (let x = bx0; x < bx0 + bw; x++) {
      const i = idx(x, y);
      if (tiles[i] !== T.GRASS || isReserved(x, y) || trees[i] || pSolid[i] || w.bAt[i] >= 0) continue;
      // keep clear of kiosk, playground pieces
      const nearProp = w.props.some((p) => Math.abs(p.tx - x) <= 1 && Math.abs(p.ty - y) <= 1 && (PFENCE_KINDS.has(p.kind) || !p.kind.startsWith("bush")));
      if (nearProp) continue;
      const h = hashNum(x, y, seed + 9);
      if (h < 0.11) placeTree(h < 0.004 ? 3 : h < 0.04 ? 4 : 1, x, y);
      else if (h < 0.2) placeProp("bush_fl", x, y);
    }

    placeProp("lamp", bx0 + 1, by0 + 1);
    placeProp("lamp", bx0 + bw - 2, by0 + 1);
  }

  // Row of 4 iconic pastel houses north of park: block (2,3) — blue, beige, green (mint), red — with red pickup on street!
  residentialBlock(2, 3, { count: 4, palette: ["azul", "bege", "verde_clara", "vermelha"], driveways: false });
  {
    // Red pickup parked on the street right in front of the 4 houses (like reference!)
    const b2 = innerBlockRect(2, 3); // south sidewalk y = 87, street asphalt HY[4] = 88..90
    void b2;
    const v = spawnVehicle(w, rng, 96, 89, 0, "pickup", "#c23c38");
    v.y = 90 * TILE + 12; // hug lane
    v.x = 96 * TILE;
  }

  // Church with purple & cyan houses on its right: block (3,3): bx0=119, by0=74 (x 119..144, y 74..86)
  {
    const { x: bx0, y: by0, w: bw, h: bh } = innerBlockRect(3, 3);
    // clear default grass
    // Church on west part: b.w=9, b.h=8 at (bx0+1, by0) -> x 120..128, y 74..81, south wall 81
    const ch = makeBuilding(bx0 + 1, by0, 9, 8, "church", "church");
    if (ch) {
      for (let x = ch.x + 1; x < ch.x + ch.w - 1; x++) {
        const bar = w.barriers.get(bkey(x, ch.y + ch.h - 1));
        if (bar && bar.kind === "door") connectDoorToSidewalk(x, ch.y + ch.h - 1, by0 + bh);
      }
      // reserve churchyard path strip to sidewalk
      const doors = [...w.barriers.values()].filter((bb) => bb.kind === "door" && bb.y === ch.y + ch.h - 1 && bb.x >= ch.x && bb.x < ch.x + ch.w);
      const gateXs = doors.map((d) => d.x);
      // white picket fence around churchyard lawn (west of x = bx0 + 11)
      const fx0 = bx0, fx1 = bx0 + 10, fy = by0 + bh - 2; // y = 85
      for (let x = fx0; x <= fx1; x++) if (!gateXs.some((gx) => Math.abs(gx - x) <= 0) && tiles[idx(x, fy)] !== T.PLAZA) placeProp("pfence_h", x, fy);
      for (let y = by0 + 1; y <= fy; y++) { placeProp("pfence_v", fx0, y); }
      // place bushes & a couple trees in churchyard (non-path)
      for (let y = by0 + 1; y < fy; y++) for (let x = fx0 + 1; x < fx1; x++) {
        if (tiles[idx(x, y)] !== T.GRASS || isReserved(x, y) || trees[idx(x, y)]) continue;
        if (hashNum(x, y, 77) < 0.12) placeTree(1, x, y);
        else if (hashNum(x, y, 78) < 0.2) placeProp("bush_0", x, y);
      }
    }
    // 2 small houses to the right of church (purple roxa & cyan verde_agua like reference!)
    const h1 = makeBuilding(bx0 + 13, by0 + 4, 5, 5, "house", "house");
    const h2 = makeBuilding(bx0 + 20, by0 + 4, 5, 5, "house", "house");
    for (const [b, col] of [[h1, 4], [h2, 5]] as [Building | null, number][]) {
      if (!b) continue;
      b.colorIdx = col;
      for (let x = b.x + 1; x < b.x + b.w - 1; x++) {
        const bar = w.barriers.get(bkey(x, b.y + b.h - 1));
        if (bar && bar.kind === "door") connectDoorToSidewalk(x, b.y + b.h - 1, by0 + bh);
      }
    }
    // fences for those 2 cottages (at fy = by0+11 = 85 from bx0+12 .. bx0+bw-1)
    for (let x = bx0 + 12; x < bx0 + bw; x++) {
      if (tiles[idx(x, by0 + 11)] === T.PLAZA || isReserved(x, by0 + 11)) continue;
      placeProp("pfence_h", x, by0 + 11);
    }
    for (let y = by0 + 4; y <= by0 + 11; y++) placeProp("pfence_v", bx0 + 18, y);
    for (let y = by0 + 4; y <= by0 + 11; y++) placeProp("pfence_v", bx0 + 12, y);
    for (let x = bx0 + 13; x < bx0 + bw; x++) for (let y = by0 + 1; y < by0 + 11; y++) {
      if (tiles[idx(x, y)] !== T.GRASS || isReserved(x, y) || trees[idx(x, y)] || w.bAt[idx(x, y)] >= 0) continue;
      if (hashNum(x, y, 91) < 0.1) placeTree(1, x, y);
    }
  }

  // GROCERY store on block (1,3): bx0=57, by0=74 (x 57..82, y 74..86), parking lot in front (south)!
  {
    const { x: bx0, y: by0, w: bw, h: bh } = innerBlockRect(1, 3);
    const g = makeBuilding(bx0 + 5, by0, 15, 6, "supermarket", "grocery", "Mercado Grocery");
    // store spans x 62..76, y 74..79 (south wall 79), doors on y=79!
    if (g) {
      for (let x = g.x + 1; x < g.x + g.w - 1; x++) {
        const bar = w.barriers.get(bkey(x, g.y + g.h - 1));
        if (bar && bar.kind === "door") { connectDoorToSidewalk(x, g.y + g.h - 1, by0 + bh); }
      }
    }
    // concrete parking lot on south part of lot: tarmac y from by0+7 (81) to by0+bh-1 (86)? Keep front path corridor PLAZA!
    const px0 = bx0 + 2, px1 = bx0 + bw - 3; // x 59..79
    for (let y = by0 + 7; y < by0 + bh; y++) for (let x = px0; x <= px1; x++) {
      if (tiles[idx(x, y)] === T.PLAZA) continue;
      if (tiles[idx(x, y)] !== T.PLAZA) setT(x, y, T.TARMAC);
    }
    // parking bays along the east half of lot so entrance walkway (center) is free!
    const lotRect = { x: bx0 + 13, y: by0 + 7, w: 10, h: 5 };
    w.lots.push(lotRect);
    w.lots.push({ x: bx0 + 2, y: by0 + 7, w: 8, h: 5 });
    // park blue & white cars in bays (cars face N/S into bays: bays along Y)
    // Park blue & white cars horizontally in bays (angle = 0 along X, centered in 2-tile bays)
    const carA = spawnVehicle(w, rng, lotRect.x + 1, lotRect.y + 1, 0, "car", "#3b74b8");
    carA.x = lotRect.x * TILE + 32; carA.y = lotRect.y * TILE + 22; carA.angle = 0;
    const carB = spawnVehicle(w, rng, lotRect.x + 5, lotRect.y + 1, 0, "car", "#dedbd2");
    carB.x = lotRect.x * TILE + 96; carB.y = lotRect.y * TILE + 22; carB.angle = 0;
    // parking P sign at entrance & lamps & bushes
    placeProp("sign_75", px0, by0 + bh - 1);
    placeProp("sign_ped", bx0 + bw - 1, by0 + bh - 1);
    for (let x = bx0 + 1; x < bx0 + bw - 1; x++) {
    }
    // trees behind grocery & along sides
    for (let x = bx0; x < bx0 + bw; x++) for (let y = by0; y < by0 + bh; y++) {
      if (tiles[idx(x, y)] !== T.GRASS || isReserved(x, y) || trees[idx(x, y)]) continue;
      if (x < bx0 + 5 || x > bx0 + 19) { if (hashNum(x, y, 12) < 0.18) placeTree(hashNum(x, y, 13) < 0.3 ? 4 : 1, x, y); }
      else if (hashNum(x, y, 14) < 0.15) placeProp("bush_0", x, y);
    }
  }

  // SCHOOL on block (2,5): bx0=88, by0=110 (x 88..113, y 110..122), south sidewalk y=123
  {
    const { x: bx0, y: by0, w: bw, h: bh } = innerBlockRect(2, 5);
    // school building on left-center: x = bx0+2 .. bx0+16 (b.w=15 -> 90..104), y = by0+2 .. by0+7 (b.h=6 -> 112..117)
    const sc = makeBuilding(bx0 + 2, by0 + 2, 15, 6, "school", "school");
    const sy = by0 + 2 + 6 - 1; // 117
    const doorPathCols: number[] = [];
    if (sc) {
      for (let x = sc.x + 1; x < sc.x + sc.w - 1; x++) {
        const bar = w.barriers.get(bkey(x, sy));
        if (bar && bar.kind === "door") { connectDoorToSidewalk(x, sy, by0 + bh); doorPathCols.push(x); }
      }
    }
    // basketball court on east side of school lot (reference!): x = bx0+19 .. bx0+25 (7 cols: 107..113 -> inner 107..113), y = by0+1 .. by0+11 (11 rows)
    const court = { x: bx0 + 19, y: by0 + 1, w: 6, h: 10 };
    w.courts.push(court);
    for (let y = court.y; y < court.y + court.h; y++) for (let x = court.x; x < court.x + court.w; x++) {
      setT(x, y, T.TARMAC); trees[idx(x, y)] = 0; reserve(x, y);
    }
    placeProp("bball_hoop", court.x + 3, court.y);
    placeProp("bball_hoop", court.x + 3, court.y + court.h - 1);
    // school bus (yellow!) parked in front of school on a paved loop on west side!
    const busArea = { x: bx0, y: sy + 2, w: 6, h: 5 };
    for (let y = busArea.y; y < busArea.y + busArea.h; y++) for (let x = busArea.x; x < busArea.x + busArea.w; x++) {
      if (tiles[idx(x, y)] === T.PLAZA) continue;
      setT(x, y, T.TARMAC);
    }
    w.lots.push(busArea);
    const bus = spawnVehicle(w, rng, bx0 + 2, sy + 4, 0, "bus");
    bus.x = bx0 * TILE + 64; bus.y = (sy + 3) * TILE; bus.angle = 0;
    // white picket fence along front of school lawn except door paths & bus area entrance
    const fy = by0 + bh - 2; // y = 121
    for (let x = bx0; x < bx0 + bw; x++) {
      if (tiles[idx(x, fy)] !== T.GRASS || isReserved(x, fy)) continue;
      // leave entrance from bus loop open
      if (x < bx0 + 7) continue;
      placeProp("wfence_h", x, fy);
    }
    // trees around school
    for (let x = bx0; x < bx0 + bw; x++) for (let y = by0; y < by0 + bh; y++) {
      if (tiles[idx(x, y)] !== T.GRASS || isReserved(x, y) || trees[idx(x, y)] || w.bAt[idx(x, y)] >= 0) continue;
      if (hashNum(x, y, 33) < 0.11) placeTree(1, x, y);
      else if (hashNum(x, y, 34) < 0.1) placeProp("bush_0", x, y);
    }
  }

  // GAS station on block (1,5): bx0=57, by0=110 (west of school across avenue VX[2]=84)
  {
    const { x: bx0, y: by0, w: bw, h: bh } = innerBlockRect(1, 5);
    // 24/7 convenience shop at back: b.w=12, b.h=6 at (bx0+6, by0+1) -> x 63..74, y 111..116 (south wall 116)
    const shop = makeBuilding(bx0 + 6, by0 + 1, 12, 6, "gas", "shop247", "Loja 24/7");
    // Forecourt tarmac in front of shop: x = bx0+1 .. bx0+bw-2, y = by0+7 .. by0+bh-1
    for (let y = by0 + 7; y < by0 + bh; y++) for (let x = bx0 + 1; x < bx0 + bw - 1; x++) {
      setT(x, y, T.TARMAC); trees[idx(x, y)] = 0;
    }
    // Canopy over pumps (centered over forecourt): x = bx0+3 .. bx0+13 (10 tiles wide = 160 texels), y = by0+7 .. by0+10 (4 tiles deep)
    const can: CanopyDef = { x: bx0 + 3, y: by0 + 7, w: 11, h: 4, label: "GAS" };
    w.canopies.push(can);
    // two pump islands (concrete pad strips) with 2 pumps each
    for (const py of [by0 + 8, by0 + 9]) {
      for (const dx of [3, 7]) {
        const px = bx0 + dx;
        // pump stands on small pad (no full blocking path around island: person walks around island!)
        setT(px, py, T.PLAZA);
        placeProp("gas_pump", px, py, { pathOk: true });
      }
    }
    // walkway from shop front doors between pump islands down to south sidewalk (keep clear of pumps/fences!)
    if (shop) {
      for (let x = shop.x + 1; x < shop.x + shop.w - 1; x++) {
        const bar = w.barriers.get(bkey(x, shop.y + shop.h - 1));
        if (bar && bar.kind === "door") {
          for (let y = shop.y + shop.h; y <= by0 + bh; y++) {
            reserve(x, y);
            // clear any pump placed on path
            for (let pi = w.props.length - 1; pi >= 0; pi--) {
              const p = w.props[pi];
              if (p.tx === x && p.ty === y && p.kind === "gas_pump") {
                w.props.splice(pi, 1);
              }
            }
            if (tiles[idx(x, y)] === T.PLAZA) continue;
            tiles[idx(x, y)] = T.TARMAC;
          }
        }
      }
      // rebuild prop boxes/pGrid cleanly after pump cleanup below
    }
    // trees & bushes around gas lot edges (not on tarmac)
    for (let x = bx0; x < bx0 + bw; x++) for (let y = by0; y < by0 + bh; y++) {
      if (tiles[idx(x, y)] !== T.GRASS || isReserved(x, y) || trees[idx(x, y)] || w.bAt[idx(x, y)] >= 0) continue;
      if (hashNum(x, y, 44) < 0.16) placeTree(1, x, y);
    }
    // parked cars at gas forecourt edges
    const pv1 = spawnVehicle(w, rng, bx0 + 17, by0 + 9, 0, "car", "#3b74b8");
    pv1.x = (bx0 + 17) * TILE + 16; pv1.y = (by0 + 9) * TILE + 16;
  }

  // Remaining specific blocks in grid -> varied residential, shops, civic & industry!
  const used = new Set<string>(["2,4", "2,3", "3,3", "1,3", "2,5", "1,5"]);
  const specials: Record<string, () => void> = {
    "4,3": () => poiBlock(4, 3, "police", "police", "Esquadra de Polícia", 12, 6, ["police"]),
    "1,4": () => poiBlock(1, 4, "pharmacy", "pharmacy", "Farmácia", 10, 5),
    "4,5": () => poiBlock(4, 5, "hospital", "hospital", "Hospital", 16, 7, ["ambulance"]),
    "3,5": () => poiBlock(3, 5, "fire", "fire", "Quartel de Bombeiros", 13, 6, ["fire"]),
    "0,3": () => poiBlock(0, 3, "shop", "shop247", "Mercado 24/7", 12, 6, [], "pfence"),
    "5,4": () => motelBlock(5, 4),
    "1,2": () => poiBlock(1, 2, "restaurant", "restaurant", "Restaurante", 11, 6),
    "3,2": () => poiBlock(3, 2, "office", "office", "Escritório", 12, 7),
    "2,2": () => poiBlock(2, 2, "pharmacy", "pharmacy", "Farmácia Central", 11, 6),
    "4,2": () => poiBlock(4, 2, "bank", "bank", "Banco", 11, 6),
    "2,1": () => poiBlock(2, 1, "shop", "shop247", "Loja 24/7", 12, 6),
    "1,1": () => poiBlock(1, 1, "university", "office", "Biblioteca", 15, 7),
  };

  for (let r = 0; r < 11; r++) {
    for (let c = 0; c < 6; c++) {
      const id = `${c},${r}`;
      if (used.has(id)) continue;
      if (specials[id]) { specials[id](); continue; }
      // outer rows/cols -> mix residential, industry & warehouses
      if (r === 0 || r === 10 || c === 0 || c === 5) {
        const h = hashNum(c, r, seed);
        if (h < 0.28) poiBlock(c, r, "warehouse", "warehouse", "Armazém", 15, 7, [], "industrial");
        else if (h < 0.45) poiBlock(c, r, "garage", "garage", "Oficina", 12, 6, [], "industrial");
        else if (h < 0.58 && r !== 10) poiBlock(c, r, "factory", "factory", "Fábrica", 15, 7, [], "industrial");
        else residentialBlock(c, r, { count: h < 0.8 ? 4 : 3, woodFence: h < 0.7 });
      } else {
        const h = hashNum(c, r, seed + 3);
        if (h < 0.18) poiBlock(c, r, "shop", "shop247", "Loja de Bairro", 11, 6);
        else if (h < 0.28) poiBlock(c, r, "apartment", "motel", "Apartamentos", 15, 6);
        else if (h < 0.36) poiBlock(c, r, "office", "office", "Escritório", 12, 6);
        else residentialBlock(c, r, { count: h < 0.7 ? 4 : 3, woodFence: h < 0.2 });
      }
    }
  }

  function poiBlock(c: number, r: number, type: string, skin: string, name: string, bw: number, bh: number, cars: string[] = [], fenceKind?: string) {
    const { x: bx0, y: by0, w: bwAll, h: bhAll } = innerBlockRect(c, r);
    const x = bx0 + Math.max(1, Math.floor((bwAll - bw) / 2));
    const y = by0 + 1;
    const b = makeBuilding(x, y, bw, bh, type, skin, name);
    if (b) {
      for (let xx = b.x + 1; xx < b.x + b.w - 1; xx++) {
        const bar = w.barriers.get(bkey(xx, b.y + b.h - 1));
        if (bar && bar.kind === "door") connectDoorToSidewalk(xx, b.y + b.h - 1, by0 + bhAll);
      }
    }
    // parking lot in front-left/right on tarmac with bay lines (cars parked neatly on tarmac)
    const lotY = y + bh + 2;
    if (lotY + 3 <= by0 + bhAll) {
      const lot = { x: bx0 + 2, y: lotY, w: bwAll - 4, h: by0 + bhAll - 1 - lotY + 1 };
      if (lot.w >= 8 && lot.h >= 3) {
        let onPath = false;
        for (let xx = lot.x; xx < lot.x + lot.w && !onPath; xx++) if (tiles[idx(xx, lot.y)] === T.PLAZA) onPath = true;
        if (!onPath) {
          for (let yy = lot.y; yy < lot.y + lot.h; yy++) for (let xx = lot.x; xx < lot.x + lot.w; xx++) {
            if (tiles[idx(xx, yy)] === T.PLAZA || isReserved(xx, yy)) continue;
            setT(xx, yy, T.TARMAC);
          }
          w.lots.push({ x: lot.x, y: lot.y, w: lot.w, h: Math.min(4, lot.h) });
          const nCars = Math.min(4, Math.floor(lot.w / 4));
          for (let i = 0; i < nCars; i++) {
            if (rng() < 0.35 && i > 0) continue;
            const kind = cars[i % cars.length] || "car";
            const carCols = ["#c23c38", "#3b74b8", "#dedbd2", "#3f8f5d", "#7d8490"];
            const v = spawnVehicle(w, rng, lot.x + i * 2, lot.y, 0, kind, kind === "car" ? carCols[i % carCols.length] : undefined);
            v.x = lot.x * TILE + 32 + i * 64; v.y = lot.y * TILE + 22; v.angle = 0;
          }
        }
      }
    }
    // greenery around building
    for (let yy = by0; yy < by0 + bhAll; yy++) for (let xx = bx0; xx < bx0 + bwAll; xx++) {
      if (tiles[idx(xx, yy)] !== T.GRASS || isReserved(xx, yy) || trees[idx(xx, yy)] || w.bAt[idx(xx, yy)] >= 0) continue;
      if (hashNum(xx, yy, 55) < 0.08) placeTree(1, xx, yy);
      else if (hashNum(xx, yy, 56) < 0.13) placeProp("bush_0", xx, yy);
    }
    // chain-link fence for industrial yard or wood fence for civic
    if (fenceKind === "industrial") fenceRect(bx0 + 1, by0, bx0 + bwAll - 2, by0 + bhAll - 1, "chain");
    // a couple lamps along sidewalk
    placeProp("lamp", bx0 + 2, by0 + bhAll);
  }

  function motelBlock(c: number, r: number) {
    poiBlock(c, r, "apartment", "motel", "Motel Estrela", 16, 7);
  }

  /* ---- Rebuild precise prop collision boxes cleanly (in case we spliced props above) ---- */
  rebuildPropGrid(w, pSolid);

  /* ---- Outer forest: trees, ponds (teal water + sand banks), cabins, barns, camps & military post ---- */
  for (let y = 0; y < MH; y++) {
    for (let x = 0; x < MW; x++) {
      const i = idx(x, y);
      if (tiles[i] !== T.FOREST) continue;
      // dense forest canopy on outskirts, sparser near road shoulder
      const nearRoad = tiles[idx(Math.min(MW - 1, x + 1), y)] === T.ROAD || tiles[idx(Math.max(0, x - 1), y)] === T.ROAD || tiles[idx(x, Math.min(MH - 1, y + 1))] === T.ROAD;
      const p = nearRoad ? 0.1 : 0.34;
      const h = hashNum(x, y, seed + 400);
      if (h < p) trees[i] = h < 0.42 * p / Math.max(0.01, p) ? 2 : h < p * 0.6 ? 2 : h < p * 0.85 ? 1 : 3;
      // simpler: pine-heavy forest
      if (trees[i]) trees[i] = (h < p * 0.5) ? 2 : (h < p * 0.92 ? 1 : 3);
    }
  }
  // Lakes / ponds with sandy shore in the NE and SW woods (off roads & buildings!)
  const ponds = [
    { cx: 226, cy: 34, rx: 11, ry: 13 },
    { cx: 11, cy: 196, rx: 9, ry: 11 },
    { cx: 228, cy: 188, rx: 10, ry: 12 },
  ];
  for (const p of ponds) {
    for (let y = p.cy - p.ry - 3; y <= p.cy + p.ry + 3; y++) {
      for (let x = p.cx - p.rx - 3; x <= p.cx + p.rx + 3; x++) {
        if (x < 1 || y < 1 || x >= MW - 1 || y >= MH - 1) continue;
        const d = ((x - p.cx) / p.rx) ** 2 + ((y - p.cy) / p.ry) ** 2;
        const wob = Math.sin(x * 0.9 + seed) * 0.12 + Math.cos(y * 0.8) * 0.1;
        const i = idx(x, y);
        if (tiles[i] === T.ROAD || tiles[i] === T.SIDE || tiles[i] === T.WALL) continue;
        if (d + wob <= 1) { tiles[i] = T.WATER; trees[i] = 0; pSolid[i] = 0; fsolid[i] = 0; bAt[i] = -1; }
        else if (d + wob <= 1.35 && (tiles[i] === T.FOREST || tiles[i] === T.GRASS)) { tiles[i] = T.DIRT; trees[i] = 0; }
      }
    }
  }
  // Cabins & barns & military camp in forest clearings
  const ruralSpots = [
    { x: 6, y: 40, t: "cabin", bw: 7, bh: 5 }, { x: 8, y: 80, t: "cabin", bw: 6, bh: 5 },
    { x: 222, y: 100, t: "barn", bw: 10, bh: 7 }, { x: 218, y: 146, t: "cabin", bw: 7, bh: 5 },
    { x: 60, y: 2, t: "cabin", bw: 6, bh: 5 }, { x: 160, y: 224, t: "barn", bw: 10, bh: 7 },
  ];
  for (const s of ruralSpots) clearForestPatch(s.x - 2, s.y - 2, s.x + s.bw + 2, s.y + s.bh + 3);
  for (const s of ruralSpots) {
    const b = makeBuilding(s.x, s.y, s.bw, s.bh, s.t, s.t === "cabin" ? "cabin" : "barn");
    if (b) for (let xx = b.x + 1; xx < b.x + b.w - 1; xx++) {
      const bar = w.barriers.get(bkey(xx, b.y + b.h - 1));
      if (bar && bar.kind === "door") {
        // dirt path out of door (2 tiles south)
        for (let yy = b.y + b.h; yy < b.y + b.h + 4; yy++) if (tiles[idx(xx, yy)] !== T.WALL) setT(xx, yy, T.DIRT);
      }
    }
  }
  // Military post in NW corner with chain fence, barriers, armored truck/van & sandbag vibe
  clearForestPatch(5, 100, 19, 118);
  {
    const mb = makeBuilding(7, 102, 11, 6, "military", "military");
    if (mb) for (let xx = mb.x + 1; xx < mb.x + mb.w - 1; xx++) {
      const bar = w.barriers.get(bkey(xx, mb.y + mb.h - 1));
      if (bar && bar.kind === "door") {
        for (let yy = mb.y + mb.h; yy < mb.y + mb.h + 5; yy++) if (tiles[idx(xx, yy)] !== T.WALL) setT(xx, yy, T.DIRT);
      }
    }
    placeProp("barrier", 5, 110); placeProp("barrier", 11, 111); placeProp("barrier", 16, 110);
    placeProp("dumpster", 17, 105);
    spawnVehicle(w, rng, 9, 111, Math.PI / 2, "van", "#5a6846");
  }

  function clearForestPatch(x0: number, y0: number, x1: number, y1: number) {
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      if (x < 1 || y < 1 || x >= MW - 1 || y >= MH - 1) continue;
      const i = idx(x, y);
      if (tiles[i] === T.FOREST) tiles[i] = T.GRASS;
      trees[i] = 0; pSolid[i] = 0;
    }
  }

  // campSpots for survival flavour
  for (let i = 0; i < 14; i++) w.campSpots.push({ x: rint(rng, 12, MW - 12) * TILE, y: rint(rng, 12, MH - 12) * TILE });

  rebuildPropGrid(w, pSolid);
  // Second pass: ensure no tree sits on a path/prop or door landing:
  for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) {
    const i = idx(x, y);
    if (tiles[i] !== T.GRASS && tiles[i] !== T.FOREST && tiles[i] !== T.DIRT) trees[i] = 0;
    if (isReserved(x, y)) trees[i] = 0;
  }

  /* ---- Apocalypse street litter, bodies, gore & abandoned cars (Death Road feel!) ---- */
  for (let y = 2; y < MH - 2; y++) {
    for (let x = 2; x < MW - 2; x++) {
      const t = tiles[idx(x, y)];
      const h = hashNum(x, y, seed + 1201);
      const h2 = hashNum(x, y, seed + 1202);
      if (t === T.SIDE) {
        if (h < 0.016) addDecor(w, h2 < 0.55 ? "trashbag" : "planks", x, y);
        else if (h < 0.036) addDecor(w, "gore_" + ((h2 * 3) | 0), x, y);
        if (h > 0.9985) addDecor(w, "corpse_" + ((h2 * 3) | 0), x, y);
      } else if (t === T.GRASS && x > 20 && x < 212 && y > 15 && y < 218) {
        if (h < 0.004) addDecor(w, "planks", x, y);
        if (h > 0.9992) addDecor(w, "bones", x, y);
      } else if (t === T.ROAD) {
        if (h < 0.01) addDecor(w, "gore_" + ((h2 * 3) | 0), x, y);
        if (h > 0.999) addDecor(w, "corpse_" + ((h2 * 3) | 0), x, y);
      }
    }
  }

  // Abandoned cars stalled on streets (not in intersections or on crosswalks)
  for (const hy of ROAD_Y) {
    for (let x = VX0 + 9; x <= VX1 - 9; x += 5) {
      if (hashNum(x, hy, seed + 77) > 0.23) continue;
      const laneTop = hashNum(x, hy, seed + 78) < 0.5;
      const laneY = laneTop ? hy : hy + 2;
      // skip crosswalks (x in [vx-1..vx+3] or roadMark!=0 near)
      let clean = true;
      for (let dx = -2; dx <= 3; dx++) {
        if (tiles[idx(x + dx, hy)] !== T.ROAD || roadMark[idx(x + dx, hy)] === 3 || roadMark[idx(x + dx, hy)] === 4) { clean = false; break; }
      }
      if (!clean) continue;
      const wx = x * TILE + 16, wy = laneY * TILE + 16;
      if (w.vehicles.some((v) => Math.hypot(v.x - wx, v.y - wy) < 120)) continue;
      const kinds = ["car", "car", "pickup", "van", "police", "suv"];
      const v = spawnVehicle(w, rng, x, laneY, laneTop ? Math.PI : 0, kinds[(hashNum(x, hy, 99) * kinds.length) | 0]);
      v.x = wx; v.y = wy; v.angle = (laneTop ? Math.PI : 0) + (hashNum(x, hy, 101) - 0.5) * 0.22;
    }
  }
  for (const vx of ROAD_X) {
    for (let y = HY0 + 10; y <= HY1 - 10; y += 6) {
      if (hashNum(vx, y, seed + 177) > 0.2) continue;
      const laneLeft = hashNum(vx, y, seed + 178) < 0.5;
      const laneX = laneLeft ? vx : vx + 2;
      let clean = true;
      for (let dy = -3; dy <= 4; dy++) {
        if (tiles[idx(vx, y + dy)] !== T.ROAD || roadMark[idx(vx, y + dy)] === 4 || roadMark[idx(vx, y + dy)] === 3) { clean = false; break; }
      }
      if (!clean) continue;
      const wx = laneX * TILE + 16, wy = y * TILE + 16;
      if (w.vehicles.some((v) => Math.hypot(v.x - wx, v.y - wy) < 120)) continue;
      const v = spawnVehicle(w, rng, laneX, y, laneLeft ? -Math.PI / 2 : Math.PI / 2, "car");
      v.x = wx; v.y = wy; v.angle = (laneLeft ? -Math.PI / 2 : Math.PI / 2) + (hashNum(vx, y, 201) - 0.5) * 0.2;
    }
  }

  // Biohazard signs & sandbag quarantine clusters on roadsides & survivor tent camps
  for (const [cx, cy] of [[VX0 + 5, 21], [115, 78], [138, 95], [84, 116], [166, 52], [105, 215]]) {
    addPropSmart(w, "bio_sign", cx, cy);
    placePropSandbag(w, "sandbag", cx + 1, cy + 1);
    addPropSmart(w, "barrier", cx - 2, cy);
  }
  // Survivor camp clearings in outer woods with tents & fire barrel
  for (const [bx, by] of [[12, 60], [218, 70], [36, 222], [196, 223]]) {
    for (let y = by - 3; y <= by + 4; y++) for (let x = bx - 4; x <= bx + 5; x++) {
      const i = idx(x, y);
      if (tiles[i] === T.FOREST || tiles[i] === T.GRASS) { tiles[i] = T.DIRT; trees[i] = 0; pSolid[i] = 0; }
    }
    addPropSmart(w, "tent_olive", bx - 2, by);
    addPropSmart(w, "tent_red", bx + 2, by + 1);
    addPropSmart(w, "crate", bx, by - 2);
    w.campSpots.push({ x: bx * TILE, y: by * TILE });
  }
  rebuildPropGrid(w, pSolid);

  // Billboards on outskirts along road edges (grass shoulder, off road)
  for (const [bx, by] of [[18, 50], [212, 120], [130, 18], [72, 216]]) {
    if (tiles[idx(bx, by)] === T.GRASS || tiles[idx(bx, by)] === T.FOREST) {
      trees[idx(bx, by)] = 0; pSolid[idx(bx, by)] = 0;
      w.props.push({ kind: "billboard", tx: bx, ty: by });
    }
  }
  rebuildPropGrid(w, pSolid);

  // Player preferred spawn: on the south sidewalk of street HY[4] (y=91) north of Central Park, facing the row of pastel houses & street!
  // Make sure it's on a SIDE tile with room around it:
  w.preferredSpawn = { x: 101 * TILE + 16, y: 91 * TILE + 16 };
  for (let y = 90; y <= 92; y++) for (let x = 99; x <= 103; x++) {
    const i = idx(x, y);
    if (tiles[i] !== T.ROAD && tiles[i] !== T.SIDE) tiles[i] = T.SIDE;
    trees[i] = 0; pSolid[i] = 0;
  }
  w.props = w.props.filter((p) => !(GROUND_DECOR.has(p.kind) && Math.abs(p.tx - 101) <= 2 && Math.abs(p.ty - 91) <= 2));
  // clear props from immediate spawn landing (small radius so player never spawns stuck)
  for (const p of w.props) {
    if (Math.abs(p.tx - 101) <= 1 && Math.abs(p.ty - 91) <= 1) {
      p.kind = "bush_none";
    }
  }
  rebuildPropGrid(w, pSolid);

  return w;
}

/* ------------------------------------------------------------------ helpers */

function hashNum(x: number, y: number, s: number): number {
  let h = (x * 374761393 + y * 668265263 + s * 1442695041) | 0;
  h = (h ^ (h >>> 13)) * 1274126177;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

function iSeed(c: number, r: number) { return (c * 7 + r * 13) & 255; }

function addRectToGrid(w: World, r: { x: number; y: number; w: number; h: number }) {
  const x0 = Math.max(0, Math.floor(r.x / TILE)), x1 = Math.min(MW - 1, Math.floor((r.x + r.w) / TILE));
  const y0 = Math.max(0, Math.floor(r.y / TILE)), y1 = Math.min(GH - 1, Math.floor((r.y + r.h) / TILE));
  for (let yy = y0; yy <= y1; yy++) for (let xx = x0; xx <= x1; xx++) {
    const k = key(xx, yy);
    if (!w.pGrid[k]) w.pGrid[k] = [];
    w.pGrid[k].push({ x: r.x, y: r.y, w: r.w, h: r.h });
  }
}

/** Rebuilds pGrid + pSolid from w.props (call after any prop additions/removals). */
export function rebuildPropGrid(w: World, pSolidArr?: Uint8Array) {
  const pSolid = pSolidArr || w.pSolid;
  pSolid.fill(0);
  for (let i = 0; i < w.pGrid.length; i++) w.pGrid[i] = [];
  w.cColliders.length = 0;
  for (const p of w.props) {
    if (p.kind === "_corner" || p.kind === "bush_none" || GROUND_DECOR.has(p.kind)) continue;
    const boxes = propBoxes(p);
    for (const b of boxes) addRectToGrid(w, b);
    if (p.kind === "fountain") {
      w.cColliders.push({ x: p.tx * TILE + 16, y: p.ty * TILE + 14, r: 31 });
      for (const [ox, oy] of [[0, 0]]) pSolid[key(p.tx + ox, p.ty + oy)] = 1;
    }
    if (PATH_SOLID_PROPS.has(p.kind)) {
      pSolid[key(p.tx, p.ty)] = 1;
      if (p.kind === "kiosk") { pSolid[key(p.tx - 1, p.ty)] = 1; pSolid[key(p.tx + 1, p.ty)] = 1; }
      if (p.kind === "tent_olive" || p.kind === "tent_red") { pSolid[key(p.tx - 1, p.ty)] = 1; pSolid[key(p.tx + 1, p.ty)] = 1; }
    }
  }
}

function addWindow(w: World, x: number, y: number) {
  const i = key(x, y);
  if (w.tiles[i] !== T.WALL) return;
  const k = bkey(x, y);
  if (w.barriers.has(k)) return;
  const boarded = hashNum(x, y, w.seed + 811) < 0.26;
  const hp = boarded ? 45 : 28;
  w.barriers.set(k, { x, y, kind: "window", open: false, hp, maxHp: hp, horiz: true, boarded });
}

/* ----------------------------- interiors & furniture ----------------------- */
const KIND_LABEL: Record<string, string> = {
  fridge: "Frigorífico", cupboard: "Armário", drawer: "Gaveta", wardrobe: "Guarda-Roupa",
  nightstand: "Mesa de cabeceira", bookshelf: "Estante", shelf: "Prateleira", register: "Caixa",
  crate: "Caixote", toolbox: "Caixa de Ferramentas", medical: "Armário de Primeiros Socorros",
  cabinet: "Armário", locker: "Cacifo", weapon_rack: "Armeiro", military: "Caixa Militar",
  vending: "Máquina de Vendas", trash: "Lixo", desk: "Secretária", gear: "Equipamento",
};

function addFurn(
  w: World, b: Building, x: number, y: number, fw: number, fh: number, kind: string,
  container: string | undefined, solid: boolean, doorClear: Set<number>, doorCells: Set<number>,
): boolean {
  const ib = b.in || b;
  if (x < ib.x + 1 || y < ib.y + 1 || x + fw > ib.x + ib.w - 1 || y + fh > ib.y + ib.h - 1) return false;
  for (let j = 0; j < fh; j++) {
    for (let i = 0; i < fw; i++) {
      const tx = x + i, ty = y + j;
      const ti = key(tx, ty);
      const t = w.tiles[ti];
      if (t !== T.FLOOR && t !== T.CARPET) return false;
      if (w.fsolid[ti] || w.barriers.has(bkey(tx, ty))) return false;
      if (doorClear.has(ti) || doorCells.has(ti)) return false;
    }
  }
  // don't trap rooms: ensure after adding this furniture, remaining floor tiles of room are still connected (flood fill)
  const touchedTiles: [number, number][] = [];
  for (let j = 0; j < fh; j++) for (let i = 0; i < fw; i++) touchedTiles.push([x + i, y + j]);
  for (const [tx, ty] of touchedTiles) w.fsolid[key(tx, ty)] = 1;
  if (!roomStillConnected(w, b)) {
    for (const [tx, ty] of touchedTiles) w.fsolid[key(tx, ty)] = 0;
    return false;
  }
  const fid = `${b.id}:${b.furniture.length}`;
  const f: FurnitureDef = { id: fid, x, y, w: fw, h: fh, kind, container, solid, label: KIND_LABEL[kind] || kind, hp: 40 };
  b.furniture.push(f);
  w.furniture.set(fid, { b, f });
  return true;
}

/** Every reachable interior floor tile (not fsolid) can reach every door tile adjacent floor. */
function roomStillConnected(w: World, b: Building): boolean {
  // start from one interior floor tile that is free
  const ib = b.in || b;
  const start = { x: ib.x + 1, y: ib.y + 1 };
  let sx = -1, sy = -1;
  for (let y = ib.y + 1; y < ib.y + ib.h - 1 && sy < 0; y++) {
    for (let x = ib.x + 1; x < ib.x + ib.w - 1; x++) {
      const t = w.tiles[key(x, y)];
      if ((t === T.FLOOR || t === T.CARPET) && !w.fsolid[key(x, y)] && !(w.barriers.get(bkey(x, y)) && w.barriers.get(bkey(x, y))!.kind !== "door")) { sx = x; sy = y; break; }
    }
  }
  void start;
  if (sx < 0) return false;
  const seen = new Set<number>([key(sx, sy)]);
  const q: number[] = [sx, sy];
  let qi = 0;
  while (qi < q.length) {
    const cx = q[qi++], cy = q[qi++];
    for (const [ox, oy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = cx + ox, ny = cy + oy;
      if (nx <= ib.x || ny <= ib.y || nx >= ib.x + ib.w - 1 || ny >= ib.y + ib.h - 1) continue;
      const ni = key(nx, ny);
      if (seen.has(ni)) continue;
      const t = w.tiles[ni];
      if ((t !== T.FLOOR && t !== T.CARPET) || w.fsolid[ni]) continue;
      const bar = w.barriers.get(bkey(nx, ny)); if (bar && bar.kind !== "door") continue;
      seen.add(ni); q.push(nx, ny);
    }
  }
  // count reachable floor tiles vs total non-wall tiles that aren't barriers -> require >= 70% of non-wall interior reachable
  // Simpler & strong: each room's free interior cells must all connect (check via counting non-fsoli, non-barrier floor tiles adjacent reachable? Use reach of room floor cells except door tiles)
  for (const r of b.rooms) {
    let need = 0;
    for (let yy = r.y; yy < r.y + r.h; yy++) for (let xx = r.x; xx < r.x + r.w; xx++) {
      const ti = key(xx, yy);
      if (w.tiles[ti] === T.WALL || w.fsolid[ti]) continue;
      const bb = w.barriers.get(bkey(xx, yy)); if (bb && bb.kind !== "door") continue;
      need++;
      if (!seen.has(ti)) return false;
    }
    void need;
  }
  return true;
}

function furnish(w: World, rng: () => number, b: Building, td: TypeDef, doorClear: Set<number>) {
  const doorCells = new Set<number>();
  for (const bar of w.barriers.values()) if (bar.kind === "door") doorCells.add(bkey(bar.x, bar.y));

  const roleItems: Record<string, [string, string?][]> = {
    kitchen: [["fridge", "fridge"], ["counter"], ["cupboard", "cupboard"], ["stove"], ["table"]],
    bedroom: [["bed"], ["wardrobe", "wardrobe"], ["nightstand", "nightstand"], ["dresser", "drawer"]],
    living: [["sofa"], ["table"], ["tv"], ["bookshelf", "bookshelf"], ["crate", "crate"]],
    bath: [["toilet"], ["sink"], ["cabinet", "medical"]],
    shopfloor: [["shelf", "shelf"], ["shelf", "shelf"], ["counter"], ["register", "register"], ["fridge", "fridge"]],
    backroom: [["crate", "crate"], ["shelf", "shelf"], ["pallet", "crate"], ["crate", "crate"]],
    store: [["crate", "crate"], ["shelf", "shelf"], ["pallet"], ["crate", "crate"]],
    floor: [["machine"], ["crate", "crate"], ["bench"], ["shelf", "shelf"]],
    loft: [["crate", "crate"], ["pallet"], ["crate", "crate"]],
    office: [["desk", "drawer"], ["cabinet", "cabinet"], ["locker", "locker"], ["bookshelf", "bookshelf"]],
    open: [["desk", "drawer"], ["shelf", "shelf"], ["cabinet", "cabinet"], ["table"]],
    meeting: [["table"], ["desk", "drawer"], ["bookshelf", "bookshelf"]],
    armory: [["rack", "weapon_rack"], ["locker", "locker"], ["locker", "locker"]],
    locker: [["locker", "locker"], ["locker", "locker"]],
    cells: [["bed"], ["locker"]],
    pharmacy: [["cabinet", "medical"], ["shelf", "shelf"], ["counter"]],
    clinic: [["medbed"], ["cabinet", "medical"], ["sink"]],
    theatre: [["medbed"], ["cabinet", "medical"], ["machine"]],
    ward: [["medbed"], ["cabinet", "medical"], ["nightstand", "nightstand"]],
    dorm: [["bed"], ["bed"], ["locker", "locker"]],
    class: [["desk", "drawer"], ["desk", "drawer"], ["bookshelf", "bookshelf"], ["locker", "locker"]],
    lecture: [["desk", "drawer"], ["desk", "drawer"], ["bookshelf", "bookshelf"], ["desk"]],
    library: [["bookshelf", "bookshelf"], ["bookshelf", "bookshelf"], ["table"], ["desk", "drawer"]],
    lab: [["desk", "drawer"], ["machine"], ["cabinet", "medical"]],
    nave: [["pew"], ["pew"], ["pew"], ["altar"]],
    sacristy: [["wardrobe", "wardrobe"], ["table"], ["bookshelf", "bookshelf"]],
    hall: [["counter"], ["cabinet", "cabinet"], ["bookshelf", "bookshelf"]],
    reception: [["counter"], ["desk", "drawer"], ["sofa"]],
    bay: [["crate", "crate"], ["bench"], ["rack"]],
    vault: [["cabinet", "register"], ["crate", "crate"], ["locker", "locker"]],
    dining: [["table"], ["table"], ["counter"], ["fridge", "fridge"]],
    control: [["desk", "drawer"], ["machine"], ["locker", "locker"]],
    barracks: [["bed"], ["bed"], ["locker", "locker"]],
    command: [["desk", "drawer"], ["table"], ["machine"]],
    garage: [["bench"], ["crate", "crate"], ["shelf", "shelf"]],
  };

  for (const r of b.rooms) {
    const list = roleItems[r.role] || roleItems.living;
    // Candidate positions along room walls (top row r.y, bottom row r.y+r.h-1, left col r.x, right col r.x+r.w-fw)
    const spots: { x: number; y: number }[] = [];
    for (let x = r.x; x < r.x + r.w; x++) spots.push({ x, y: r.y });
    for (let x = r.x; x < r.x + r.w; x++) spots.push({ x, y: r.y + r.h - 1 });
    for (let y = r.y; y < r.y + r.h; y++) spots.push({ x: r.x, y });
    for (let y = r.y; y < r.y + r.h; y++) spots.push({ x: r.x + r.w - 1, y });
    // shuffle candidates
    for (let i = spots.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const tmp = spots[i]; spots[i] = spots[j]; spots[j] = tmp;
    }

    let target = Math.max(3, Math.min(9, Math.floor((r.w * r.h) / 6)));
    if (r.role === "shopfloor") target = Math.max(target, 7);
    if (r.role === "class" || r.role === "lecture") target = Math.max(target, 5);
    // church nave -> neat rows of pews + altar at north end!
    if (r.role === "nave") {
      for (let yy = r.y + Math.max(3, r.h - 2); yy >= r.y + 2; yy -= 2) {
        for (let xx = r.x + 1; xx + 1 < r.x + r.w - 1; xx += 3) {
          addFurn(w, b, xx, yy, 2, 1, "pew", undefined, true, doorClear, doorCells);
        }
      }
      addFurn(w, b, r.x + Math.floor(r.w / 2) - 1, r.y, 2, 1, "altar", undefined, true, doorClear, doorCells);
      continue;
    }

    let placedCount = 0;
    // For single-room cottages guarantee a bed if it fits!
    const wantKinds = [...list];
    if (b.rooms.length === 1) {
      wantKinds.unshift(["bed"], ["fridge", "fridge"], ["sofa"]);
    }

    for (const [kind, cont] of wantKinds) {
      if (placedCount >= target) break;
      const fw = FURN_W[kind] || 1;
      for (const s of spots) {
        if (addFurn(w, b, s.x, s.y, fw, 1, kind, cont, true, doorClear, doorCells)) { placedCount++; break; }
      }
    }
    // craft bench for special types
    if (td.bench && rng() < 0.65 && placedCount < target + 1) {
      const bk = td.bench === "medical" ? "medstation" : td.bench === "kitchen" ? "stove" : td.bench === "gunbench" ? "gunbench" : td.bench === "mechanic" ? "mechanic" : "workbench";
      for (const s of spots) {
        if (addFurn(w, b, s.x, s.y, FURN_W[bk] || 2, 1, bk, undefined, true, doorClear, doorCells)) break;
      }
    }
  }
}

/* --------------------------------- QUERIES (tile-level) -------------------- */
export function tileAt(w: World, x: number, y: number): number {
  if (x < 0 || y < 0 || x >= MW || y >= GH) return T.WALL;
  return w.tiles[key(x, y)];
}

export function barrierAt(w: World, x: number, y: number): Barrier | undefined {
  return w.barriers.get(bkey(x, y));
}

/** Tile-level solidity (for placement checks, spawn checks & UI). For movement use `circleWorldSolid`. */
export function solidAt(w: World, x: number, y: number): boolean {
  if (x < 0 || y < 0 || x >= MW || y >= GH) return true;
  const i = key(x, y);
  const t = w.tiles[i];
  if (t === T.WALL || t === T.WATER) return true;
  if (w.trees[i]) return true;
  if (w.fsolid[i]) return true;
  if (w.pSolid[i]) return true;
  const b = w.barriers.get(bkey(x, y));
  if (b) {
    if (b.kind === "window" || b.kind === "barricade" || b.kind === "wall") return true;
    if (b.kind === "door") return !b.open;
  }
  return false;
}

/** Blocks bullets and line of sight (walls, closed doors, intact windows, barricades — NOT bushes or low fences!). */
export function blocked(w: World, x: number, y: number): boolean {
  if (x < 0 || y < 0 || x >= MW || y >= GH) return true;
  const b = w.barriers.get(bkey(x, y));
  if (b && (b.kind === "window" || (b.kind === "door" && !b.open) || b.kind === "barricade" || b.kind === "wall")) return true;
  return w.tiles[key(x, y)] === T.WALL;
}

export function los(w: World, x0: number, y0: number, x1: number, y1: number): boolean {
  // continuous raycast sampled at half-tile steps so partial cover behaves smoothly
  const d = Math.hypot(x1 - x0, y1 - y0);
  const steps = Math.max(1, Math.ceil(d / (TILE * 0.4)));
  for (let s = 1; s < steps; s++) {
    const t = s / steps;
    const px = x0 + (x1 - x0) * t, py = y0 + (y1 - y0) * t;
    if (blocked(w, Math.floor(px / TILE), Math.floor(py / TILE))) return false;
  }
  return true;
}

/* --------------------------- PRECISE CIRCLE COLLISION ---------------------- */
export function circleRect(cx: number, cy: number, r: number, rx: number, ry: number, rw: number, rh: number): boolean {
  const nx = cx < rx ? rx : cx > rx + rw ? rx + rw : cx;
  const ny = cy < ry ? ry : cy > ry + rh ? ry + rh : cy;
  const dx = cx - nx, dy = cy - ny;
  return dx * dx + dy * dy < r * r;
}

/** Oriented car box collision (hl, hw are half extents from vehDims). */
export function circleVehicle(cx: number, cy: number, r: number, v: Vehicle, hl?: number, hw?: number): boolean {
  const d = vehDims(v.kind);
  const L = hl ?? d.hl, W = hw ?? d.hw;
  const dx = cx - v.x, dy = cy - v.y;
  const rad = L + W + r;
  if (dx * dx + dy * dy > rad * rad) return false;
  const c = Math.cos(-v.angle), s = Math.sin(-v.angle);
  const lx = dx * c - dy * s, ly = dx * s + dy * c;
  const qx = lx < -L ? -L : lx > L ? L : lx;
  const qy = ly < -W ? -W : ly > W ? W : ly;
  const ox = lx - qx, oy = ly - qy;
  return ox * ox + oy * oy < r * r;
}

export function circleWorldSolid(w: World, x: number, y: number, r: number, vehicles?: Vehicle[], ignoreVehicleId?: string): boolean {
  const limitX = MW * TILE, limitY = GH * TILE;
  if (x - r < 4 || y - r < 4 || x + r > limitX - 4 || y + r > limitY - 4) return true;
  const x0 = Math.floor((x - r) / TILE), x1 = Math.floor((x + r) / TILE);
  const y0 = Math.floor((y - r) / TILE), y1 = Math.floor((y + r) / TILE);
  for (let ty = y0; ty <= y1; ty++) {
    if (ty < 0 || ty >= GH) return true;
    for (let tx = x0; tx <= x1; tx++) {
      if (tx < 0 || tx >= MW) return true;
      const i = ty * MW + tx;
      const t = w.tiles[i];
      if (t === T.WALL) { if (circleRect(x, y, r, tx * TILE, ty * TILE, TILE, TILE)) return true; }
      else if (t === T.WATER) { if (circleRect(x, y, r, tx * TILE + 3, ty * TILE + 3, TILE - 6, TILE - 6)) return true; }
      if (w.fsolid[i]) {
        // furniture hitbox hugs lower body of piece -> easy to walk up & loot!
        if (circleRect(x, y, r, tx * TILE + 2, ty * TILE + 10, TILE - 4, TILE - 12)) return true;
      }
      const b = w.barriers.get(bkey(tx, ty));
      if (b && (b.kind === "window" || b.kind === "barricade" || b.kind === "wall" || (b.kind === "door" && !b.open))) {
        if (circleRect(x, y, r, tx * TILE, ty * TILE, TILE, TILE)) return true;
      }
      const pr = w.pGrid[i];
      if (pr) {
        for (let k = 0; k < pr.length; k++) {
          const p = pr[k];
          if (circleRect(x, y, r, p.x, p.y, p.w, p.h)) return true;
        }
      }
    }
  }
  // tree trunks (small circles at trunk bases — canopy can be walked under!)
  const t0 = Math.floor((x - r - 8) / TILE), t1 = Math.floor((x + r + 8) / TILE);
  const u0 = Math.floor((y - r - 12) / TILE), u1 = Math.floor((y + r + 6) / TILE);
  for (let ty = u0; ty <= u1; ty++) {
    if (ty < 0 || ty >= GH) continue;
    for (let tx = t0; tx <= t1; tx++) {
      if (tx < 0 || tx >= MW) continue;
      if (!w.trees[ty * MW + tx]) continue;
      const txc = tx * TILE + 16, tyc = ty * TILE + 24;
      const dx = x - txc, dy = y - tyc, rr = r + 5.5;
      if (dx * dx + dy * dy < rr * rr) return true;
    }
  }
  for (let i = 0; i < w.cColliders.length; i++) {
    const c = w.cColliders[i];
    const dx = x - c.x, dy = y - c.y, rr = r + c.r;
    if (dx * dx + dy * dy < rr * rr) return true;
  }
  if (vehicles) {
    for (let i = 0; i < vehicles.length; i++) {
      const v = vehicles[i];
      if (v.driver || v.id === ignoreVehicleId) continue;
      if (Math.abs(v.x - x) > 130 || Math.abs(v.y - y) > 130) continue;
      if (circleVehicle(x, y, r, v)) return true;
    }
  }
  return false;
}

/** Push a circle out of nearby solid objects (used after knockbacks, teleports or door closing). */
export function depenetrate(w: World, x: number, y: number, r: number, vehicles?: Vehicle[]): { x: number; y: number } {
  let px = x, py = y;
  for (let iter = 0; iter < 4; iter++) {
    if (!circleWorldSolid(w, px, py, r, vehicles)) return { x: px, y: py };
    let moved = false;
    // try small offsets in 16 directions ordered by shortest distance
    outer: for (let rad = 2; rad <= 40 && !moved; rad += 2) {
      for (let a = 0; a < 16; a++) {
        const ang = (a / 16) * Math.PI * 2;
        const nx = px + Math.cos(ang) * rad, ny = py + Math.sin(ang) * rad;
        if (!circleWorldSolid(w, nx, ny, r, vehicles)) { px = nx; py = ny; moved = true; break outer; }
      }
    }
    if (!moved) break;
  }
  return { x: px, y: py };
}

/* --------------------------------- PATHFINDING (A*) ------------------------ */
export function findPath(w: World, sx: number, sy: number, tx: number, ty: number, maxNodes = 700): number[] | null {
  if (sx < 0 || sy < 0 || tx < 0 || ty < 0 || sx >= MW || sy >= GH || tx >= MW || ty >= GH) return null;
  if (sx === tx && sy === ty) return [];
  stamp++;
  const start = key(sx, sy), goal = key(tx, ty);
  const heap = new Heap();
  gScore[start] = 0; fScore[start] = 0; cameFrom[start] = -1; stampArr[start] = stamp;
  heap.push(start, 0);
  let nodes = 0;
  while (heap.size && nodes < maxNodes) {
    const cur = heap.pop();
    if (cur === goal) {
      const path: number[] = [];
      let c = cur;
      while (c !== start && c >= 0) { path.push(c); c = cameFrom[c]; }
      path.reverse();
      return path;
    }
    nodes++;
    const cx = cur % MW, cy = (cur / MW) | 0;
    for (let d = 0; d < 4; d++) {
      const nx = cx + (d === 0 ? 1 : d === 1 ? -1 : 0);
      const ny = cy + (d === 2 ? 1 : d === 3 ? -1 : 0);
      if (nx < 0 || ny < 0 || nx >= MW || ny >= GH) continue;
      const ni = key(nx, ny);
      if (ni !== goal && blockedForPath(w, nx, ny)) continue;
      const bar = w.barriers.get(bkey(nx, ny));
      const step = bar && bar.kind === "door" && !bar.open ? 3.2 : 1;
      const ng = gScore[cur] + step;
      if (stampArr[ni] !== stamp || ng < gScore[ni]) {
        stampArr[ni] = stamp; gScore[ni] = ng; cameFrom[ni] = cur;
        fScore[ni] = ng + Math.abs(nx - tx) + Math.abs(ny - ty);
        heap.push(ni, fScore[ni]);
      }
    }
  }
  return null;
}

function blockedForPath(w: World, x: number, y: number): boolean {
  const i = key(x, y);
  const t = w.tiles[i];
  if (t === T.WALL || t === T.WATER) return true;
  if (w.trees[i]) return true;
  if (w.fsolid[i] || w.pSolid[i]) return true;
  const b = w.barriers.get(bkey(x, y));
  if (b && b.kind !== "door") return true;
  return false;
}

class Heap {
  a: number[] = []; f: number[] = [];
  push(v: number, f: number) {
    let i = this.a.length;
    this.a.push(v); this.f.push(f);
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (this.f[p] <= f) break;
      this.a[i] = this.a[p]; this.f[i] = this.f[p]; i = p;
    }
    this.a[i] = v; this.f[i] = f;
  }
  pop(): number {
    const top = this.a[0];
    const lv = this.a.pop()!, lf = this.f.pop()!;
    if (this.a.length) {
      let i = 0;
      const n = this.a.length;
      while (true) {
        let c = i * 2 + 1;
        if (c >= n) break;
        if (c + 1 < n && this.f[c + 1] < this.f[c]) c++;
        if (this.f[c] >= lf) break;
        this.a[i] = this.a[c]; this.f[i] = this.f[c]; i = c;
      }
      this.a[i] = lv; this.f[i] = lf;
    }
    return top;
  }
  swap(i: number, j: number) { [this.a[i], this.a[j]] = [this.a[j], this.a[i]]; [this.f[i], this.f[j]] = [this.f[j], this.f[i]]; }
  get size() { return this.a.length; }
}
const gScore = new Float32Array(MW * GH);
const fScore = new Float32Array(MW * GH);
const cameFrom = new Int32Array(MW * GH);
const stampArr = new Int32Array(MW * GH);
let stamp = 0;

/* ---------------------------------- LOOT ----------------------------------- */
export function rollLoot(kind: string, rng: () => number, luck = 1): { id: string; qty: number }[] {
  const table = LOOT[kind] || LOOT.shelf;
  const out: { id: string; qty: number }[] = [];
  const rolls = 1 + Math.floor(rng() * 2.4);
  for (let i = 0; i < rolls; i++) {
    for (const e of table) {
      if (e.p <= 0) continue;
      if (rng() < e.p * luck * (e.rare ? 1 : 1)) {
        out.push({ id: e.id, qty: rint(rng, e.qty[0], e.qty[1]) });
        break;
      }
    }
  }
  return out;
}

export function randomLootKind(rng: () => number): string {
  return LOOT_KEYS[Math.floor(rng() * LOOT_KEYS.length)];
}

export function buildingAt(w: World, px: number, py: number): Building | null {
  const tx = Math.floor(px / TILE), ty = Math.floor(py / TILE);
  if (tx < 0 || ty < 0 || tx >= MW || ty >= GH) return null;
  const bi = w.bAt[key(tx, ty)];
  return bi >= 0 ? w.buildings[bi] : null;
}

export function furnitureAt(w: World, px: number, py: number): FurnitureDef | null {
  const tx = Math.floor(px / TILE), ty = Math.floor(py / TILE);
  const b = buildingAt(w, px, py);
  if (!b) return null;
  for (const f of b.furniture) if (tx >= f.x && tx < f.x + f.w && ty >= f.y && ty < f.y + f.h) return f;
  return null;
}

function addDecor(w: World, kind: string, tx: number, ty: number) {
  w.props.push({ kind, tx, ty });
}
function addPropSmart(w: World, kind: string, tx: number, ty: number) {
  w.props.push({ kind, tx, ty });
}
function placePropSandbag(w: World, kind: string, tx: number, ty: number) {
  w.props.push({ kind, tx, ty });
}

void addWindow;
