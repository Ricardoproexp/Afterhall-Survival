// 64 px-per-tile ground, floor and wall art for the world renderer (built on the procedural painters in tiles.ts).
import { terrainTex, floorTexture, type FloorStyle, type WallStyle } from "./tiles";
import { mk, px } from "./util";
import { T } from "../world";
import type { Building } from "../types";

const cache = new Map<string, HTMLCanvasElement>();

function asphaltWith(v: number, paint: (g: CanvasRenderingContext2D) => void, tag: string): HTMLCanvasElement {
  const key = tag + (v & 3);
  const hit = cache.get(key);
  if (hit) return hit;
  const { c, g } = mk(64);
  g.drawImage(terrainTex(1, v & 3), 0, 0);
  paint(g);
  cache.set(key, c);
  return c;
}

const LINE = "rgba(224,186,72,.94)";
const WHITE = "rgba(232,228,214,.9)";

/** Ground tile by name (the names the chunk baker uses). `v` picks one of four variants. */
export function tile64(name: string, v: number): HTMLCanvasElement {
  const vv = v & 3;
  switch (name) {
    case "road_plain": return terrainTex(1, vv);
    case "road_dash_h": return asphaltWith(vv, (g) => { px(g, 6, 30, 36, 4, LINE); px(g, 6, 30, 36, 1, "rgba(255,240,170,.5)"); px(g, 10, 33, 12, 1, "rgba(0,0,0,.22)"); }, "dh");
    case "road_dash_v": return asphaltWith(vv, (g) => { px(g, 30, 6, 4, 36, LINE); px(g, 30, 6, 1, 36, "rgba(255,240,170,.5)"); px(g, 33, 10, 1, 12, "rgba(0,0,0,.22)"); }, "dv");
    case "zebra_v": return asphaltWith(vv, (g) => { for (let x = 3; x < 64; x += 16) { px(g, x, 2, 10, 60, WHITE); px(g, x, 2, 10, 2, "rgba(0,0,0,.18)"); px(g, x + 2, 20 + ((x * 7) % 18), 3, 2, "rgba(0,0,0,.28)"); } }, "zv");
    case "zebra_h": return asphaltWith(vv, (g) => { for (let y = 3; y < 64; y += 16) { px(g, 2, y, 60, 10, WHITE); px(g, 2, y, 2, 10, "rgba(0,0,0,.18)"); px(g, 20 + ((y * 5) % 18), y + 2, 2, 3, "rgba(0,0,0,.28)"); } }, "zh");
    case "tarmac": return terrainTex(13, vv);
    case "side": return terrainTex(2, vv);
    case "plaza": return terrainTex(10, vv);
    case "dirt": return terrainTex(5, vv);
    case "gravel": return terrainTex(11, vv);
    case "rubble": return terrainTex(9, vv);
    case "crop": return terrainTex(8, vv);
    case "water_0": return terrainTex(6, 0, 0);
    case "concrete": return floorTexture("concrete", vv);
    case "forest_0": return terrainTex(7, vv & 1);
    case "forest_1": return terrainTex(7, (vv & 1) + 2);
    case "grass_0": return terrainTex(0, 0);
    case "grass_1": return terrainTex(0, 1);
    case "grass_2": return terrainTex(0, 2);
    case "grass_3": return terrainTex(0, 3);
    default: return terrainTex(0, vv);
  }
}

const ROLE_FLOOR: Record<string, FloorStyle> = {
  kitchen: "tile", bath: "tile", locker: "tile", cells: "concrete",
  shopfloor: "tile", hall: "tile", reception: "tile", class: "lino", lecture: "lino",
  dining: "wood", freezer: "clinic", ward: "clinic", theatre: "clinic", pharmacy: "clinic", clinic: "clinic", lab: "clinic",
  floor: "concrete", bay: "concrete", store: "concrete", backroom: "concrete", garage: "concrete", loft: "wood",
  office: "carpet", meeting: "carpet", command: "carpet", control: "concrete",
  library: "wood", nave: "carpet", sacristy: "wood", living: "wood", bedroom: "wood", open: "carpet", armory: "concrete",
  dorm: "wood", barracks: "concrete", vault: "concrete",
};

/** Which floor texture a given interior tile gets (by the role of the room it is in). */
export function floorStyleFor(b: Building, x: number, y: number, t: number): FloorStyle {
  if (t === T.CARPET) return b.type === "hospital" ? "clinic" : "carpet";
  const room = b.rooms.find((r) => x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h);
  const role = room ? room.role : "living";
  if (b.type === "hospital") return role === "reception" ? "tile" : "clinic";
  if (b.type === "school") return role === "class" ? "lino" : "tile";
  return ROLE_FLOOR[role] || "wood";
}

export function wallStyleFor(b: Building): WallStyle {
  switch (b.type) {
    case "shop": case "restaurant": case "pharmacy": case "bank": case "school": case "university": return "brick";
    case "factory": case "warehouse": case "garage": case "hospital": case "police": case "fire": case "military": case "shelter": case "radio": case "supermarket": case "gas": case "office": return "concrete";
    case "church": return "stone";
    case "cabin": case "barn": case "camp": return "wood";
    default: return "plaster";
  }
}
