// Native crisp pixel-art people & zombies at 16×20 texels (1 texel = 2 world units).
// Feet anchor near the bottom of the sprite so they stand naturally on tile floors & paths.
import { mkCanvas } from "./px";

export type Dir = 0 | 1 | 2 | 3; // 0 down, 1 up, 2 left, 3 right

export interface PxLook {
  skin: string; hair: string; shirt: string;
  hat?: string; backpack?: boolean; glasses?: boolean; female?: boolean; beard?: string;
}

function shadeHex(hex: string, amt: number): string {
  const n = parseInt(hex.slice(1), 16);
  const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  const f = (v: number) => Math.max(0, Math.min(255, Math.round(amt < 0 ? v * (1 + amt) : v + (255 - v) * amt)));
  return "#" + ((1 << 24) + (f(r) << 16) + (f(g) << 8) + f(b)).toString(16).slice(1);
}

function outline16(cv: HTMLCanvasElement, col = "#1c1522") {
  const g = cv.getContext("2d", { willReadFrequently: true })!;
  const w = cv.width, h = cv.height;
  const img = g.getImageData(0, 0, w, h);
  const src = new Uint8ClampedArray(img.data);
  const d = img.data;
  const n = parseInt(col.slice(1), 16);
  const R = (n >> 16) & 255, G = (n >> 8) & 255, B = n & 255;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4;
    if (src[i + 3] > 20) continue;
    if ((x > 0 && src[i - 4 + 3] > 200) || (x < w - 1 && src[i + 4 + 3] > 200) || (y > 0 && src[i - w * 4 + 3] > 200) || (y < h - 1 && src[i + w * 4 + 3] > 200)) {
      d[i] = R; d[i + 1] = G; d[i + 2] = B; d[i + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
}

const cache = new Map<string, HTMLCanvasElement>();

export function pxHuman(o: PxLook, dir: Dir, frame: number, weaponId?: string | null): HTMLCanvasElement {
  const f = frame & 3;
  const key = JSON.stringify([o.skin, o.hair, o.shirt, o.hat, o.backpack, o.glasses, o.female, o.beard, dir, f, weaponId || ""]);
  const hit = cache.get(key);
  if (hit) return hit;

  const [cv, g] = mkCanvas(16, 20);
  const px = (x: number, y: number, w: number, h: number, c: string) => { g.fillStyle = c; g.fillRect(x, y, w, h); };
  const skin = o.skin, skinD = shadeHex(skin, -0.22);
  const shirt = o.shirt, shirtD = shadeHex(shirt, -0.25), shirtL = shadeHex(shirt, 0.2);
  const pants = "#353d52", shoe = "#1f1a26";
  const stride = f === 1 ? 2 : f === 3 ? -2 : 0;

  // soft ground shadow drawn separately in renderer

  // Legs & boots
  if (dir === 2 || dir === 3) {
    // side facing: two legs slightly offset
    const front = dir === 3;
    px(6 - (front ? 1 : 0) - stride, 13, 3, 4, pants);
    px(8 + stride * 0, 13, 3, 4, pants);
    px(5 - stride, 16, 4, 2, shoe);
    px(7 + stride, 16, 4, 2, shoe);
  } else {
    const lLen = stride > 0 ? 2 : 4, rLen = stride < 0 ? 2 : 4;
    px(5, 13, 2, lLen, pants); px(9, 13, 2, rLen, pants);
    px(4, 13 + lLen, 3, 2, shoe); px(9, 13 + rLen, 3, 2, shoe);
  }

  // Arms (behind torso if backpack/back)
  if (dir === 1) {
    // back arms
    px(2, 9 + stride, 2, 4, shirtD); px(2, 13 + stride, 2, 2, skinD);
    px(12, 9 - stride, 2, 4, shirtD); px(12, 13 - stride, 2, 2, skinD);
  }

  // Torso
  px(4, 8, 8, 6, shirt);
  px(4, 8, 8, 1, shirtL);
  px(4, 13, 8, 1, "#2b2326"); // belt
  if (o.backpack && dir !== 1) { px(5, 9, 1, 4, "#3d4a2f"); px(10, 9, 1, 4, "#3d4a2f"); }

  // Head
  px(5, 7, 6, 2, skinD); // neck
  px(4, 2, 8, 6, skin);
  px(4, 2, 8, 1, shadeHex(skin, 0.15));
  px(4, 6, 8, 1, "rgba(0,0,0,0)");
  const hairD = shadeHex(o.hair, -0.25);
  if (dir === 0) {
    // front: eyes & hair fringe
    px(5, 5, 1, 1, "#1d1624"); px(10, 5, 1, 1, "#1d1624");
    px(7, 7, 2, 1, shadeHex(skin, -0.35));
    px(4, 1, 8, 3, o.hair); px(4, 3, 1, 3, o.hair); px(11, 3, 1, 3, o.hair);
    px(5, 1, 5, 1, shadeHex(o.hair, 0.2));
    if (o.female) { px(3, 2, 2, 7, o.hair); px(11, 2, 2, 7, o.hair); }
    if (o.beard && o.beard !== "Nenhuma") px(5, 7, 6, 2, o.hair);
    if (o.glasses) { px(4, 4, 8, 1, "#17131d"); px(4, 5, 3, 1, "#8ec2e0"); px(9, 5, 3, 1, "#8ec2e0"); }
  } else if (dir === 1) {
    // back of head
    px(4, 1, 8, 7, o.hair);
    px(5, 1, 5, 1, shadeHex(o.hair, 0.25));
    px(4, 5, 8, 1, hairD);
    if (o.female) px(5, 6, 6, 3, o.hair);
  } else {
    const right = dir === 3;
    // side profile
    px(right ? 5 : 6, 5, 1, 1, "#1d1624");
    px(right ? 9 : 5, 2, right ? 2 : 6, 6, o.hair);
    px(4, 1, 8, 3, o.hair);
    if (o.female) px(right ? 4 : 10, 3, 2, 6, o.hair);
  }

  // Hats
  if (o.hat === "Boné") {
    px(3, 1, 10, 2, "#b84030"); px(4, 0, 8, 1, "#d85844");
    if (dir === 0) px(4, 3, 8, 1, "#8f2d22");
    else if (dir === 3) px(10, 3, 3, 1, "#8f2d22");
    else if (dir === 2) px(3, 3, 3, 1, "#8f2d22");
  } else if (o.hat === "Gorro" || (o.hat && o.hat !== "Nenhum")) {
    px(4, 0, 8, 3, "#355c88"); px(4, 2, 8, 1, "#5784b5");
  }

  // Backpack on back
  if (o.backpack && dir === 1) {
    px(4, 8, 8, 6, "#4d5d3d"); px(5, 9, 6, 2, "#64764e"); px(5, 12, 6, 2, "#3f4c30");
  }

  // Side arms (drawn after torso for front/side)
  if (dir !== 1) {
    if (weaponId) {
      // arms reach forward toward facing side
      if (dir === 0) { px(3, 9, 2, 3, shirtD); px(11, 9, 2, 3, shirtD); px(6, 10, 4, 2, shirt); px(5, 11, 6, 2, skin); }
      else if (dir === 2) { px(3, 9, 3, 2, shirt); px(2, 10, 3, 2, skin); }
      else if (dir === 3) { px(10, 9, 3, 2, shirt); px(11, 10, 3, 2, skin); }
    } else {
      const swingA = stride;
      if (dir === 0) {
        px(2, 9 + swingA, 2, 4, shirtD); px(2, 12 + swingA, 2, 2, skinD);
        px(12, 9 - swingA, 2, 4, shirtD); px(12, 12 - swingA, 2, 2, skinD);
      } else if (dir === 2) {
        px(6 - stride, 9, 3, 4, shirtD); px(6 - stride, 12, 3, 2, skin);
      } else if (dir === 3) {
        px(7 + stride, 9, 3, 4, shirtD); px(7 + stride, 12, 3, 2, skin);
      }
    }
  }

  // Held pixel weapon (drawn pixel-snapped on the sprite itself so it never blurs!)
  if (weaponId) {
    const gun = ["pistol", "shotgun", "hunting", "smg", "auto", "rifle", "magnum", "revolver"].some((w) => weaponId.includes(w) || w === weaponId);
    if (gun) {
      if (dir === 2) { px(0, 10, 7, 2, "#252832"); px(5, 11, 2, 2, "#5b3b24"); }
      else if (dir === 3) { px(9, 10, 7, 2, "#252832"); px(9, 11, 2, 2, "#5b3b24"); }
      else if (dir === 0) { px(8, 8, 2, 6, "#252832"); }
    } else {
      // melee bat / blade
      if (dir === 2) px(0, 11, 6, 1, weaponId.includes("knife") ? "#cfd6df" : "#9c6b3e");
      else if (dir === 3) px(10, 11, 6, 1, weaponId.includes("knife") ? "#cfd6df" : "#9c6b3e");
      else px(11, 8, 1, 7, weaponId.includes("knife") ? "#cfd6df" : "#9c6b3e");
    }
  }

  outline16(cv);
  cache.set(key, cv);
  return cv;
}

export function pxZombie(skin: string, cloth: string, eye: string, dir: Dir, frame: number): HTMLCanvasElement {
  const key = `Z:${skin}:${cloth}:${eye}:${dir}:${frame & 3}`;
  const hit = cache.get(key);
  if (hit) return hit;

  const [cv, g] = mkCanvas(16, 20);
  const px = (x: number, y: number, w: number, h: number, c: string) => { g.fillStyle = c; g.fillRect(x, y, w, h); };
  const skinD = shadeHex(skin, -0.22);
  const clD = shadeHex(cloth, -0.25);
  const stride = (frame & 1) ? 1 : -1;

  // legs shamble
  px(5, 13, 2, 4, "#2d303c"); px(9, 13, 2, 4, "#262936");
  px(4 + stride, 17, 3, 1, "#1b1a24"); px(9 + stride, 17, 3, 1, "#1b1a24");
  // hunched torso
  px(4, 9, 8, 5, cloth);
  px(5, 11, 2, 2, skinD); // torn shirt hole showing pale skin
  // head (pale zombie tint)
  px(4, 3, 8, 6, skin);
  px(4, 3, 8, 2, shadeHex(cloth, -0.45)); // messy dark hair cap
  // arms stretched forward toward facing direction!
  if (dir === 0) {
    px(2, 9, 3, 5, clD); px(11, 9, 3, 5, clD);
    px(3, 7, 3, 3, skin); px(10, 7, 3, 3, skin);
    px(5, 6, 2, 2, eye); px(9, 6, 2, 2, eye);
    px(6, 8, 4, 1, "#3c1c24");
  } else if (dir === 1) {
    px(2, 7, 3, 5, skinD); px(11, 7, 3, 5, skinD);
    px(4, 3, 8, 6, shadeHex(skin, -0.1));
  } else {
    const right = dir === 3;
    px(right ? 11 : 1, 8, 4, 3, skin);
    px(right ? 9 : 2, 8, 3, 4, clD);
    px(right ? 9 : 5, 5, 2, 2, eye);
  }
  // little blood pixel on shirt
  px(8, 10, 2, 2, "#8e2626");

  outline16(cv);
  cache.set(key, cv);
  return cv;
}
