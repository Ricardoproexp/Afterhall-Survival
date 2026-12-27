#!/usr/bin/env python3
"""
AFTERFALL — Native crisp pixel-art tileset & sprite pack generator.
16 texels per world tile (TILE = 32 world units -> 1 texel = 2 world units).
Outputs transparent (for objects) and opaque (for ground) PNGs into src/assets/px/.
"""
import os
import random
from PIL import Image, ImageDraw

OUT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "src", "assets", "px")
os.makedirs(OUT, exist_ok=True)

INK = "#231b2b"        # deep plum-charcoal outline (matches uploaded tileset's dark outlines)
INK_SOFT = "#2e2436"

# Palette sampled/estimated from user's tileset & reference screenshot
G_BASE = "#6f8747"
G_DARK = "#5b733b"
G_DEEP = "#4e6633"
G_LIGHT = "#879f57"
G_HI = "#9ab267"

W_DEEP = "#1e747d"
W_BASE = "#298e96"
W_MID = "#37a6aa"
W_HI = "#6ccdc8"
W_FOAM = "#e2f6f0"

R_BASE = "#3b3644"
R_DARK = "#332e3b"
R_LIGHT = "#45404f"
YELLOW = "#d7b347"
WHITE_LINE = "#d4cfc7"

S_BASE = "#aba291"
S_ALT = "#a39988"
S_JOINT = "#878071"
S_HI = "#c2b9a6"
S_DARK = "#756d5f"

PL_BASE = "#a79e8d"
PL_ALT = "#9e9584"
PL_JOINT = "#847b6b"
PL_HI = "#bcb3a2"


def new(w, h, bg=(0, 0, 0, 0)):
    im = Image.new("RGBA", (w, h), bg)
    return im, ImageDraw.Draw(im)


def save(im, name):
    im.save(os.path.join(OUT, name + ".png"))


def outline(im, col=INK):
    """1px crisp outline around opaque pixels."""
    w, h = im.size
    px = im.load()
    src = im.copy()
    sp = src.load()
    for y in range(h):
        for x in range(w):
            if px[x, y][3] > 10:
                continue
            for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                nx, ny = x + dx, y + dy
                if 0 <= nx < w and 0 <= ny < h and sp[nx, ny][3] > 200:
                    px[x, y] = tuple(int(col[i:i+2], 16) for i in (1, 3, 5)) + (255,)
                    break
    return im


def wrap_rect(d, S, x, y, w, h, c):
    for ox in (0, -S, S):
        for oy in (0, -S, S):
            d.rectangle([x + ox, y + oy, x + ox + w - 1, y + oy + h - 1], fill=c)


# ---------------------------------------------------------------- ground tiles
def make_ground():
    # Grass variants — seamless olive meadow
    for v in range(4):
        im, d = new(16, 16, G_BASE)
        r = random.Random(101 + v * 37)
        for _ in range(18):
            x, y = r.randint(0, 15), r.randint(0, 15)
            col = G_DARK if r.random() < 0.6 else G_LIGHT
            wrap_rect(d, 16, x, y, r.choice([2, 3, 4]), 1, col)
        # grass blade pairs
        for _ in range(10 if v != 3 else 5):
            x, y = r.randint(0, 15), r.randint(1, 14)
            wrap_rect(d, 16, x, y, 1, 2, G_LIGHT if r.random() < 0.5 else G_DARK)
            wrap_rect(d, 16, x + 1, y + 1, 1, 1, G_DARK)
        save(im, f"grass_{v}")

    im = Image.open(os.path.join(OUT, "grass_0.png")).copy()
    d = ImageDraw.Draw(im)
    for x, y, c in [(3, 4, "#ead254"), (11, 9, "#f0ebe0"), (6, 12, "#e8c44c"), (13, 3, "#e58a8a")]:
        d.point([(x - 1, y), (x + 1, y), (x, y - 1), (x, y + 1)], fill=c)
        d.point((x, y), fill="#fff4b0")
        d.point((x, y + 1), fill=G_DARK)
    save(im, "grass_flower")

    # Forest floor
    for v in range(2):
        im, d = new(16, 16, "#55703a")
        r = random.Random(300 + v)
        for _ in range(26):
            x, y = r.randint(0, 15), r.randint(0, 15)
            wrap_rect(d, 16, x, y, r.choice([1, 2]), 1, r.choice(["#48612f", "#678246", "#3f5528", "#776545"]))
        save(im, f"forest_{v}")

    # Dirt / sand / gravel / rubble / crop / tarmac
    im, d = new(16, 16, "#8d7657")
    r = random.Random(42)
    for _ in range(22):
        x, y = r.randint(0, 15), r.randint(0, 15)
        wrap_rect(d, 16, x, y, r.choice([1, 2]), 1, r.choice(["#7c6549", "#a18a69", "#6f5a40"]))
    save(im, "dirt")

    im, d = new(16, 16, "#c3ab7d")
    for _ in range(16):
        x, y = r.randint(0, 15), r.randint(0, 15)
        wrap_rect(d, 16, x, y, 2, 1, r.choice(["#d4bd8f", "#b1996c"]))
    save(im, "sand")

    im, d = new(16, 16, "#888276")
    for _ in range(28):
        x, y = r.randint(0, 15), r.randint(0, 15)
        wrap_rect(d, 16, x, y, 2, 1, r.choice(["#9c968a", "#706b61", "#b0aa9c"]))
    save(im, "gravel")

    im, d = new(16, 16, "#6c665e")
    for _ in range(20):
        x, y = r.randint(0, 15), r.randint(0, 15)
        d.rectangle([x, y, min(15, x + 2), min(15, y + 1)], fill=r.choice(["#858075", "#564f48", "#8f5847", "#a39d90"]))
    save(im, "rubble")

    im, d = new(16, 16, "#5f4834")
    for y in (1, 5, 9, 13):
        d.line([(0, y), (15, y)], fill="#4c3827")
        d.line([(0, y + 1), (15, y + 1)], fill="#71563d")
        for x in range(2, 16, 4):
            d.point([(x, y), (x - 1, y - 1), (x + 1, y - 1)], fill="#7fa646")
            d.point((x, y - 1), fill="#a5c862")
    save(im, "crop")

    # Parking lot tarmac (slightly bluish dark like reference parking lots)
    im, d = new(16, 16, "#403c49")
    for _ in range(14):
        x, y = r.randint(0, 15), r.randint(0, 15)
        wrap_rect(d, 16, x, y, r.choice([1, 2]), 1, r.choice(["#4a4555", "#36323f"]))
    save(im, "tarmac")

    # Stone park paving — 8x8 slabs like reference's park paths/plaza
    for name, b1, b2, joint, hi in [
        ("plaza", PL_BASE, PL_ALT, PL_JOINT, PL_HI),
        ("plaza_path", "#b5ad9b", "#aaa291", "#908878", "#cfc7b5"),
    ]:
        im, d = new(16, 16, joint)
        for sy in (0, 8):
            for sx in (0, 8):
                col = b1 if (sx + sy) // 8 % 2 == 0 else b2
                d.rectangle([sx + 1, sy + 1, sx + 7, sy + 7], fill=col)
                d.point([(sx + 1, sy + 1), (sx + 2, sy + 1), (sx + 1, sy + 2)], fill=hi)
        r = random.Random(77 if name == "plaza" else 78)
        for _ in range(5):
            d.point((r.randint(1, 14), r.randint(1, 14)), fill=joint)
        save(im, name)

    # Sidewalk slabs (2x2 per tile) — curb drawn in renderer where touching asphalt
    im, d = new(16, 16, S_JOINT)
    for sy in (0, 8):
        for sx in (0, 8):
            col = S_BASE if (sx + sy) % 16 == 0 else S_ALT
            d.rectangle([sx + 1, sy + 1, sx + 7, sy + 7], fill=col)
            d.point([(sx + 1, sy + 1), (sx + 2, sy + 1)], fill=S_HI)
    d.point([(5, 4), (12, 11)], fill=S_DARK)
    save(im, "side")

    # Road / asphalt
    im, d = new(16, 16, R_BASE)
    for x, y in [(2, 3), (11, 4), (5, 11), (13, 12), (8, 7), (1, 14), (14, 1)]:
        d.point((x, y), fill=R_LIGHT)
        d.point(((x + 5) % 16, (y + 3) % 16), fill=R_DARK)
    save(im, "asphalt")

    def road_tile(name, draw_fn):
        base = Image.open(os.path.join(OUT, "asphalt.png")).copy()
        g = ImageDraw.Draw(base)
        draw_fn(g)
        save(base, name)

    def dash_h(g):
        g.rectangle([3, 7, 11, 8], fill=YELLOW)
        g.point([(3, 7), (4, 7)], fill="#e8c96a")
    def dash_v(g):
        g.rectangle([7, 3, 8, 11], fill=YELLOW)
        g.point([(7, 3), (8, 4)], fill="#e8c96a")
    def zebra_v(g):  # crosswalk over vertical road: white bars along Y
        for x in (1, 6, 11):
            g.rectangle([x, 2, x + 2, 13], fill=WHITE_LINE)
    def zebra_h(g):  # crosswalk over horizontal road: white bars along X
        for y in (1, 6, 11):
            g.rectangle([2, y, 13, y + 2], fill=WHITE_LINE)

    road_tile("road_plain", lambda g: None)
    road_tile("road_dash_h", dash_h)
    road_tile("road_dash_v", dash_v)
    road_tile("zebra_v", zebra_v)
    road_tile("zebra_h", zebra_h)

    # Parking stall strip tiles (white lines for bays)
    im = Image.open(os.path.join(OUT, "tarmac.png")).copy()
    d = ImageDraw.Draw(im)
    d.line([(0, 0), (15, 0)], fill="#cfc9bf")
    d.line([(0, 0), (0, 13)], fill="#cfc9bf")
    save(im, "park_bay")

    # Water — teal with ripples (3 animation frames, seamless)
    for f in range(3):
        im, d = new(16, 16, W_BASE)
        for _ in range(12):
            x, y = r.randint(0, 15), r.randint(0, 15)
            wrap_rect(d, 16, x, y, r.choice([2, 3, 4]), 1, W_DEEP)
        r2 = random.Random(55)  # same positions each frame, shifted highlights for animation
        for i in range(6):
            x = (r2.randint(0, 14) + f * 3) % 16
            y = r2.randint(1, 14)
            wrap_rect(d, 16, x, y, r2.choice([3, 4]), 1, W_HI if i % 2 == 0 else W_MID)
        save(im, f"water_{f}")

    # Interior floors — 16x16
    def wood(name, base, dark, light, seam):
        im, d = new(16, 16, base)
        for row in range(4):
            y = row * 4
            d.line([(0, y), (15, y)], fill=seam)
            for k in range(16):
                if (k + row * 5) % 3 == 0:
                    d.point((k, y + 1), fill=dark)
            off = (row * 7) % 16
            d.line([(off, y + 1), (off, y + 3)], fill=seam)
            d.line([(1, y + 1), (15, y + 1)], fill=light) if row % 2 == 0 else None
        save(im, name)
    wood("wood_a", "#926849", "#7b563b", "#a47a56", "#5b3e2b")
    wood("wood_b", "#7d573b", "#69472f", "#8f6748", "#4f3523")
    wood("wood_c", "#ac845d", "#977249", "#bf976c", "#7b5b3b")

    im, d = new(16, 16, "#d7cdb6")
    for y in range(0, 16, 4):
        for x in range(0, 16, 4):
            if ((x // 4) + (y // 4)) % 2 == 1:
                d.rectangle([x, y, x + 3, y + 3], fill="#9d9380")
    save(im, "shop_tile")

    im, d = new(16, 16, "#c4cfc2")
    for k in range(0, 16, 4):
        d.line([(k, 0), (k, 15)], fill="#aeb9aa")
        d.line([(0, k), (15, k)], fill="#aeb9aa")
    save(im, "lino")

    im, d = new(16, 16, "#d6e2dd")
    for k in range(0, 16, 8):
        d.line([(k, 0), (k, 15)], fill="#b7cbc4")
        d.line([(0, k), (15, k)], fill="#b7cbc4")
    save(im, "clinic")

    im, d = new(16, 16, "#a49c90")
    for _ in range(10):
        x, y = r.randint(0, 15), r.randint(0, 15)
        d.point((x, y), fill=r.choice(["#978e82", "#b2aa9d"]))
    save(im, "concrete")

    im, d = new(16, 16, "#8f3c3a")
    for y in range(0, 16, 2):
        for x in range((y // 2) % 2, 16, 2):
            d.point((x, y), fill="#823433")
    save(im, "carpet_red")
    im, d = new(16, 16, "#526078")
    for y in range(0, 16, 2):
        for x in range((y // 2) % 2, 16, 2):
            d.point((x, y), fill="#48556b")
    save(im, "carpet_blue")


# ---------------------------------------------------------------- nature
def blob_canopy(d, cx, cy, r, cols):
    """Draw a dithered round foliage mass with crisp pixel edges."""
    shadow, deep, mid, light, hi = cols
    # build disk + bumpy clusters using circles
    im_tmp = Image.new("L", (int(r * 4) + 8, int(r * 4) + 8), 0)
    td = ImageDraw.Draw(im_tmp)
    ox = oy = int(r) + 4
    td.ellipse([ox - r, oy - r, ox + r, oy + r], fill=255)
    bumps = 9
    import math
    for i in range(bumps):
        a = i * 2 * math.pi / bumps
        bx = ox + math.cos(a) * r * 0.62
        by = oy + math.sin(a) * r * 0.62
        br = r * 0.52
        td.ellipse([bx - br, by - br, bx + br, by + br], fill=255)
    w, h = im_tmp.size
    px = im_tmp.load()
    # paint by light direction (top-left brighter, bottom-right darker)
    for y in range(h):
        for x in range(w):
            if not px[x, y]:
                continue
            nx, ny = (x - ox) / r, (y - oy) / r
            t = (-nx * 0.6 - ny * 0.8) * 0.5  # -1..1 (positive = lit top-left)
            edge = max(abs(nx), abs(ny))
            if t > 0.55:
                c = hi
            elif t > 0.2:
                c = light
            elif t > -0.25:
                c = mid
            elif t > -0.6:
                c = deep
            else:
                c = shadow
            d.point((int(cx) + x - ox, int(cy) + y - oy), fill=c)
    # pixel cluster speckles for organic texture
    import math as m
    rng = random.Random(int(cx * 131 + cy * 17 + r))
    return im_tmp, (ox, oy)


def make_nature():
    greens = ("#203a26", "#2f5434", "#467c40", "#6aa64e", "#93c867")
    greens2 = ("#1d3423", "#2a4b30", "#3e6f3b", "#5b9549", "#84b95d")
    aut = ("#5a2b1c", "#8a3f22", "#bf5c29", "#e07f32", "#f5ad4c")
    teals = ("#1b3430", "#285348", "#3b7a63", "#57a07d", "#7fc49c")

    def make_tree(name, cols, rx=17, ry=15, w=42, h=44, seed=1):
        im, d = new(w, h)
        cx, by = w // 2, h - 4  # trunk base
        # shadow on ground (pixel oval, dark translucent)
        sh = Image.new("RGBA", (w, h), (0, 0, 0, 0))
        sd = ImageDraw.Draw(sh)
        sd.ellipse([cx - rx + 2, by - 5, cx + rx + 2, by + 3], fill=(18, 22, 14, 78))
        im.alpha_composite(sh)
        d = ImageDraw.Draw(im)
        # trunk & branches
        d.rectangle([cx - 3, by - 15, cx + 3, by], fill="#4f3421")
        d.rectangle([cx - 2, by - 15, cx, by - 1], fill="#6d4930")
        d.point([(cx + 2, by - 12), (cx + 4, by - 16), (cx + 6, by - 19)], fill="#4f3421")
        # canopy
        can = Image.new("RGBA", (w, h), (0, 0, 0, 0))
        cd = ImageDraw.Draw(can)
        col_shadow, col_deep, col_mid, col_light, col_hi = cols
        # silhouette via cluster mask
        mask = Image.new("L", (w, h), 0)
        md = ImageDraw.Draw(mask)
        mcy = by - ry - 11
        md.ellipse([cx - rx * 0.72, mcy - ry * 0.72, cx + rx * 0.72, mcy + ry * 0.72], fill=255)
        import math
        for i in range(10):
            a = i * 2 * math.pi / 10 + 0.3
            bx = cx + math.cos(a) * rx * 0.55
            byy = mcy + math.sin(a) * ry * 0.55
            md.ellipse([bx - rx * 0.45, byy - ry * 0.45, bx + rx * 0.45, byy + ry * 0.45], fill=255)
        mp = mask.load()
        for yy in range(h):
            for xx in range(w):
                if not mp[xx, yy]:
                    continue
                nx, ny = (xx - cx) / rx, (yy - mcy) / ry
                t = (-nx * 0.7 - ny * 0.85)
                # internal lobe shading
                lobe = math.sin(xx * 0.55 + seed) * math.cos(yy * 0.5)
                v = t + lobe * 0.32
                c = col_hi if v > 0.95 else col_light if v > 0.45 else col_mid if v > -0.2 else col_deep if v > -0.75 else col_shadow
                can.putpixel((xx, yy), tuple(int(c[i:i+2], 16) for i in (1, 3, 5)) + (255,))
        # small highlight speckles
        rr = random.Random(seed * 97)
        for _ in range(26):
            xx = cx + rr.randint(-rx + 4, rx - 6)
            yy = mcy + rr.randint(-ry + 3, -2)
            if mp[xx, yy]:
                can.putpixel((xx, yy), tuple(int(col_hi[i:i+2], 16) for i in (1, 3, 5)) + (255,))
        im.alpha_composite(can)
        outline(im)
        save(im, name)

    make_tree("tree_oak_0", greens, 17, 15, 42, 45, 1)
    make_tree("tree_oak_1", greens2, 16, 14, 40, 43, 2)
    make_tree("tree_dark", greens2, 19, 16, 46, 48, 5)
    make_tree("tree_autumn", aut, 16, 14, 40, 43, 7)
    make_tree("tree_teal", teals, 15, 14, 38, 42, 9)

    # Pine (conifer) like tileset's pines
    for name, snow in (("tree_pine", False), ("tree_pine_snow", True)):
        w, h = 32, 44
        im, d = new(w, h)
        cx, by = 16, h - 4
        d.rectangle([cx - 2, by - 8, cx + 2, by], fill="#5a3b24")
        tiers = [(by - 4, 13), (by - 14, 11), (by - 23, 8)]
        for ty, half in tiers:
            # triangle tier
            top = ty - 15
            for yy in range(top, ty + 1):
                t = (yy - top) / 15
                hw = max(1, int(half * t))
                d.line([(cx - hw, yy), (cx + hw, yy)], fill="#244d33")
                d.line([(cx - hw + 1, yy), (cx - 1, yy)], fill="#376b45")
                if (yy % 3) == 0 and hw > 3:
                    d.point((cx - hw // 2, yy), fill="#54925a")
            if snow:
                for xx in range(cx - half // 2, cx + half // 2):
                    if abs(xx - cx) < half - 3:
                        d.point((xx, top + abs(xx - cx) // 2 + 2), fill="#e6f0f2")
        outline(im)
        save(im, name)

    # Bushes
    for name, blossom in (("bush_0", None), ("bush_1", None), ("bush_fl", "#e46b6b")):
        w, h = 20, 16
        im, d = new(w, h)
        col = "#2c5232" if name != "bush_1" else "#335d38"
        light = "#629d4e" if name != "bush_1" else "#77ad5c"
        hi = "#92c96c"
        d.ellipse([2, 5, 11, 13], fill=col)
        d.ellipse([8, 4, 18, 13], fill=col)
        d.ellipse([5, 2, 14, 11], fill=col)
        d.ellipse([4, 4, 10, 9], fill=light)
        d.ellipse([9, 5, 15, 10], fill=light)
        d.point([(6, 3), (7, 3), (11, 4)], fill=hi)
        if blossom:
            for x, y in ((6, 5), (12, 6), (9, 9), (14, 9)):
                d.point((x, y), fill=blossom)
        outline(im)
        save(im, name)

    # Rock / stump / log
    im, d = new(24, 18)
    d.polygon([(3, 14), (2, 9), (6, 4), (14, 2), (20, 5), (22, 11), (19, 15), (7, 16)], fill="#6d6c70")
    d.polygon([(5, 8), (8, 5), (14, 4), (18, 6), (13, 8)], fill="#94949a")
    d.polygon([(10, 12), (20, 8), (20, 14), (8, 15)], fill="#505055")
    d.point([(12, 5), (13, 5), (15, 6)], fill="#c2c2c8")
    outline(im)
    save(im, "rock")

    im, d = new(14, 12)
    d.rectangle([4, 2, 10, 9], fill="#6e4c30")
    d.ellipse([3, 1, 11, 6], fill="#c69c6c")
    d.ellipse([5, 2, 9, 4], fill="#a57c4f")
    outline(im)
    save(im, "stump")

    im, d = new(26, 12)
    d.rectangle([3, 3, 22, 9], fill="#6b482d")
    d.rectangle([3, 4, 22, 5], fill="#8c6440")
    d.line([(6, 6), (19, 6)], fill="#533720")
    d.ellipse([19, 2, 24, 10], fill="#c9a070")
    d.ellipse([20, 4, 23, 8], fill="#9d784e")
    outline(im)
    save(im, "log")


# ---------------------------------------------------------------- fences
def make_fences():
    # White picket fence — horizontal & vertical & gate & post (16x16 seamless along axis)
    # Horizontal fence sits around y = 6..11 texels inside its tile
    im, d = new(16, 16)
    d.rectangle([0, 11, 15, 12], fill=(0, 0, 0, 45))  # ground shadow
    d.rectangle([0, 6, 15, 7], fill="#b9b4a8")          # back rail
    for x in range(0, 16, 4):  # pickets every 4 texels: 2px wide, pointed tip
        d.rectangle([x + 1, 3, x + 2, 12], fill="#e9e5da")
        d.point((x + 1, 2), fill="#f6f3ea")
        d.point([(x + 2, 3), (x + 2, 11)], fill="#c5bfb1")
    d.rectangle([0, 8, 15, 9], fill="#d8d3c6")          # front rail
    outline(im)
    save(im, "pfence_h")

    im, d = new(16, 16)
    d.rectangle([10, 0, 12, 15], fill=(0, 0, 0, 45))
    # slim rail segments along Y (2px wide) + chunky square posts every 8px
    d.rectangle([7, 0, 8, 15], fill="#d8d3c6")
    for py in (0, 8):
        d.rectangle([5, py, 10, py + 4], fill="#f5f2eb")
        d.rectangle([8, py + 1, 10, py + 4], fill="#cbc5b6")
        d.rectangle([5, py, 10, py], fill="#ffffff")
    outline(im)
    save(im, "pfence_v")

    im, d = new(16, 16)
    d.rectangle([5, 10, 12, 12], fill=(0, 0, 0, 45))
    d.rectangle([5, 2, 10, 11], fill="#efece3")
    d.rectangle([8, 3, 10, 10], fill="#cbc5b7")
    d.rectangle([4, 2, 11, 3], fill="#f8f6f0")
    outline(im)
    save(im, "pfence_post")

    im, d = new(16, 16)
    # open gateway (just side posts, walk-through!)
    for gx in (1, 13):
        d.rectangle([gx, 3, gx + 2, 12], fill="#efece3")
        d.rectangle([gx + 1, 4, gx + 2, 11], fill="#cbc5b7")
        d.point((gx, 2), fill="#f8f6f0")
    outline(im)
    save(im, "pfence_gate")

    # Wooden post & rail fence
    im, d = new(16, 16)
    d.rectangle([0, 5, 15, 6], fill="#8b623c")
    d.rectangle([0, 9, 15, 10], fill="#7b5331")
    for x in (2, 10):
        d.rectangle([x, 3, x + 2, 12], fill="#9c7147")
        d.point([(x + 2, 4), (x + 2, 11)], fill="#6e4b2b")
    outline(im)
    save(im, "wfence_h")

    im, d = new(16, 16)
    d.rectangle([8, 0, 10, 15], fill=(0, 0, 0, 40))
    d.rectangle([7, 0, 8, 15], fill="#7d5532")
    for py in (0, 8):
        d.rectangle([5, py, 10, py + 3], fill="#a87b4b")
        d.rectangle([8, py + 1, 10, py + 3], fill="#7d5532")
    outline(im)
    save(im, "wfence_v")

    # Chain-link fence (industrial)
    im, d = new(16, 16)
    d.rectangle([0, 4, 15, 12], fill=(180, 190, 196, 45))
    for x in range(0, 16, 3):
        d.line([(x, 4), (min(15, x + 8), 12)], fill=(130, 138, 145, 170))
    d.line([(0, 4), (15, 4)], fill="#7b838a")
    d.line([(0, 12), (15, 12)], fill="#60676e")
    for x in (1, 14):
        d.rectangle([x, 3, x + 1, 13], fill="#7d858c")
    outline(im)
    save(im, "chain_h")

    im, d = new(16, 16)
    d.rectangle([5, 0, 11, 15], fill=(180, 190, 196, 40))
    d.line([(5, 0), (5, 15)], fill="#7b838a")
    d.line([(11, 0), (11, 15)], fill="#60676e")
    for y in (1, 10):
        d.rectangle([4, y, 12, y + 1], fill="#7d858c")
    outline(im)
    save(im, "chain_v")


# ---------------------------------------------------------------- street & park props
def make_props():
    # Street lamp (base at bottom center)
    im, d = new(16, 40)
    d.rectangle([6, 36, 9, 38], fill="#3c3d46")
    d.rectangle([7, 6, 8, 36], fill="#454854")
    d.rectangle([7, 6, 7, 35], fill="#6b6f7d")
    d.line([(7, 6), (11, 3), (13, 3)], fill="#454854")
    d.rectangle([11, 3, 14, 5], fill="#383b45")
    d.rectangle([11, 6, 14, 7], fill="#ffeaa0")
    outline(im)
    save(im, "lamp")

    # STOP sign (octagon on pole)
    im, d = new(16, 32)
    d.rectangle([7, 12, 8, 30], fill="#8d9298")
    d.polygon([(4, 2), (10, 2), (13, 5), (13, 9), (10, 12), (4, 12), (1, 9), (1, 5)], fill="#d8d4cc")
    d.polygon([(5, 3), (9, 3), (12, 6), (12, 8), (9, 11), (5, 11), (2, 8), (2, 6)], fill="#c9332e")
    # tiny pixel S T O P suggestion
    d.rectangle([4, 6, 10, 7], fill="#f5efe8")
    outline(im)
    save(im, "sign_stop")

    # Interstate 75 shield (from user's tileset!)
    im, d = new(16, 32)
    d.rectangle([7, 11, 8, 30], fill="#8d9298")
    d.polygon([(2, 2), (12, 2), (13, 5), (12, 10), (7, 13), (2, 10), (1, 5)], fill="#f2efe8")
    d.polygon([(3, 3), (11, 3), (11, 5), (3, 5)], fill="#c23b38")
    d.polygon([(3, 6), (11, 6), (10, 9), (7, 11), (4, 9)], fill="#2c5da8")
    # tiny "75" dots
    d.rectangle([4, 6, 6, 6], fill="#fff"); d.rectangle([4, 7, 5, 7], fill="#fff")
    d.rectangle([8, 6, 9, 6], fill="#fff"); d.rectangle([8, 7, 8, 8], fill="#fff")
    outline(im)
    save(im, "sign_75")

    # Yellow pedestrian crossing diamond (tileset!)
    im, d = new(16, 34)
    d.rectangle([7, 14, 8, 32], fill="#8d9298")
    d.polygon([(7, 1), (13, 7), (7, 13), (1, 7)], fill="#231b2b")
    d.polygon([(7, 2), (12, 7), (7, 12), (2, 7)], fill="#e9c53c")
    d.point([(7, 4), (7, 5), (7, 6), (6, 8), (8, 8)], fill="#1f1b24")
    outline(im)
    save(im, "sign_ped")

    # Do not enter (tileset!)
    im, d = new(16, 32)
    d.rectangle([7, 12, 8, 30], fill="#8d9298")
    d.ellipse([2, 1, 13, 12], fill="#d8d4cc")
    d.ellipse([3, 2, 12, 11], fill="#c9332e")
    d.rectangle([4, 6, 11, 7], fill="#f5efe8")
    outline(im)
    save(im, "sign_noentry")

    # Hydrant
    im, d = new(12, 14)
    d.rectangle([3, 4, 7, 11], fill="#c8352d")
    d.ellipse([2, 2, 8, 6], fill="#d8453b")
    d.rectangle([1, 6, 2, 8], fill="#b02b25")
    d.rectangle([8, 6, 9, 8], fill="#b02b25")
    d.point([(4, 3), (5, 3)], fill="#ff8578")
    outline(im)
    save(im, "hydrant")

    # Trash bin
    im, d = new(12, 15)
    d.rectangle([3, 4, 9, 13], fill="#4d5b4b")
    for x in (4, 6, 8):
        d.line([(x, 5), (x, 12)], fill="#364234")
    d.rectangle([2, 2, 10, 4], fill="#68786a")
    d.rectangle([4, 1, 8, 2], fill="#3a4539")
    outline(im)
    save(im, "bin")

    # Blue mailbox
    im, d = new(14, 18)
    d.rectangle([6, 11, 7, 16], fill="#4a4c52")
    d.rectangle([2, 3, 11, 11], fill="#2f5f9e")
    d.ellipse([2, 1, 11, 8], fill="#3b75bf")
    d.rectangle([4, 5, 9, 6], fill="#1d3c69")
    outline(im)
    save(im, "mailbox")

    # Park bench (22x14)
    im, d = new(24, 15)
    d.rectangle([2, 12, 21, 13], fill=(0, 0, 0, 50))
    # backrest legs
    d.rectangle([3, 3, 4, 12], fill="#2c2c30")
    d.rectangle([19, 3, 20, 12], fill="#2c2c30")
    d.rectangle([3, 3, 20, 7], fill="#8d5c36")
    d.line([(3, 5), (20, 5)], fill="#6c4426")
    d.line([(3, 3), (20, 3)], fill="#b07a4b")
    d.rectangle([2, 8, 21, 11], fill="#9d6a3e")
    d.line([(2, 9), (21, 9)], fill="#c28b56")
    d.rectangle([2, 10, 21, 11], fill="#6c4426")
    outline(im)
    save(im, "bench")

    # Fountain (44x38) — blue water basin with stone rim & tiered spray like reference!
    w, h = 46, 40
    im, d = new(w, h)
    cx, cy = 23, 24
    d.ellipse([cx - 20, cy - 11 + 4, cx + 20, cy + 13 + 3], fill=(0, 0, 0, 60))
    # outer stone wall
    d.ellipse([cx - 21, cy - 15, cx + 21, cy + 14], fill="#7f786d")
    d.ellipse([cx - 20, cy - 17, cx + 20, cy + 11], fill="#b8b0a0")
    d.ellipse([cx - 17, cy - 14, cx + 17, cy + 8], fill="#4a4f55")
    # blue water inside
    d.ellipse([cx - 16, cy - 13, cx + 16, cy + 7], fill="#2d9bc8")
    d.ellipse([cx - 14, cy - 12, cx + 10, cy + 5], fill="#43bde8")
    for x, y in ((-11, -4), (-5, 2), (4, -6), (9, 0), (0, 4)):
        d.line([(cx + x, cy + y), (cx + x + 3, cy + y)], fill="#b8f2ff")
    # center pedestal & upper bowl
    d.rectangle([cx - 4, cy - 10, cx + 4, cy + 2], fill="#8e8678")
    d.ellipse([cx - 10, cy - 13, cx + 10, cy - 5], fill="#b8b0a0")
    d.ellipse([cx - 8, cy - 12, cx + 8, cy - 7], fill="#4fc3ec")
    d.rectangle([cx - 2, cy - 20, cx + 2, cy - 10], fill="#9c9486")
    # water spray
    d.line([(cx, cy - 27), (cx, cy - 18)], fill="#e8fbff")
    d.point([(cx - 1, cy - 26), (cx + 1, cy - 24), (cx - 4, cy - 22), (cx + 4, cy - 22), (cx - 6, cy - 18), (cx + 6, cy - 18)], fill="#d0f6ff")
    d.point([(cx - 5, cy - 14), (cx + 5, cy - 14)], fill="#e8fbff")
    outline(im)
    save(im, "fountain")

    # Swing set (red/maroon A-frames like reference!)
    im, d = new(38, 34)
    # ground shadow
    d.ellipse([2, 26, 35, 32], fill=(0, 0, 0, 45))
    # back legs
    d.line([(5, 29), (9, 6)], fill="#5a2c2c", width=2)
    d.line([(33, 29), (29, 6)], fill="#5a2c2c", width=2)
    # chains & seats
    for sx in (14, 23):
        d.line([(sx, 7), (sx, 23)], fill="#d8d4cc")
        d.line([(sx + 3, 7), (sx + 3, 23)], fill="#d8d4cc")
        d.rectangle([sx - 1, 23, sx + 4, 25], fill="#8a5330")
    # front legs & top bar (dark red-brown)
    d.line([(2, 29), (9, 5)], fill="#b13d36", width=2)
    d.line([(36, 29), (29, 5)], fill="#b13d36", width=2)
    d.rectangle([7, 4, 31, 6], fill="#c94a40")
    outline(im)
    save(im, "swing")

    # Red slide (ladder on left, red chute sliding to right)
    im, d = new(30, 36)
    d.ellipse([2, 29, 28, 35], fill=(0, 0, 0, 45))
    # ladder left
    d.line([(5, 32), (11, 8)], fill="#7d858e", width=2)
    for yy in range(12, 31, 4):
        x = 10 - (yy - 8) * 6 // 24
        d.line([(x - 1, yy), (x + 5, yy)], fill="#cfd6dc")
    # platform
    d.rectangle([9, 13, 15, 16], fill="#a93b33")
    d.line([(15, 13), (15, 6)], fill="#8b2c26", width=2)
    d.line([(9, 13), (9, 7)], fill="#b13d36", width=2)
    d.line([(9, 7), (15, 7)], fill="#c94a40", width=2)
    # red slide chute descending right
    d.polygon([(13, 15), (17, 15), (28, 28), (28, 31), (22, 31), (11, 17)], fill="#d6443a")
    d.line([(13, 16), (24, 29)], fill="#ff7d70")
    outline(im)
    save(im, "slide")

    # Park kiosk (wooden small pavilion with shingled gable roof)
    im, d = new(48, 46)
    cx = 24
    # posts & counter
    for px in (8, 23, 38):
        d.rectangle([px - 1, 20, px + 1, 38], fill="#6c4a2e")
    d.rectangle([7, 29, 41, 38], fill="#8d633e")
    d.rectangle([7, 28, 41, 31], fill="#c19462")
    # roof shadow under
    d.rectangle([4, 20, 44, 23], fill=(0, 0, 0, 80))
    # pitched roof (brown shingles)
    d.polygon([(3, 22), (24, 4), (45, 22)], fill="#4c3b33")
    for yy in range(6, 22, 3):
        t = (yy - 4) / 18
        half = int(20 * t)
        d.line([(cx - half, yy), (cx + half, yy)], fill="#3a2c26")
        for xx in range(cx - half, cx + half, 5):
            d.line([(xx, yy - 2), (xx, yy)], fill="#5e493d")
        d.line([(cx - half, yy + 1), (cx + half, yy + 1)], fill="#6b5446")
    outline(im)
    save(im, "kiosk")

    # Gas pump
    im, d = new(16, 22)
    d.rectangle([2, 18, 12, 20], fill="#3b3a40")
    d.rectangle([3, 3, 11, 18], fill="#ece6da")
    d.rectangle([3, 3, 11, 7], fill="#c93a32")
    d.rectangle([5, 8, 9, 11], fill="#33363e")
    d.point([(6, 9), (8, 9)], fill="#9ad8f0")
    d.line([(11, 6), (13, 9), (13, 15), (11, 15)], fill="#1f1d24", width=1)
    d.rectangle([10, 13, 12, 16], fill="#2b2932")
    outline(im)
    save(im, "gas_pump")

    # Traffic cone & red/white barrier & barrel & crate (from tileset vibe)
    im, d = new(10, 12)
    d.rectangle([1, 9, 8, 11], fill="#d45820")
    d.polygon([(4, 1), (6, 1), (8, 9), (2, 9)], fill="#f06e24")
    d.line([(3, 5), (7, 5)], fill="#f7f2e8", width=2)
    outline(im)
    save(im, "cone")

    im, d = new(28, 16)
    d.rectangle([3, 11, 5, 14], fill="#45464e")
    d.rectangle([22, 11, 24, 14], fill="#45464e")
    d.rectangle([1, 3, 26, 10], fill="#f0ece2")
    for x in range(1, 26, 6):
        d.polygon([(x, 10), (x + 3, 3), (min(26, x + 6), 3), (min(26, x + 3), 10)], fill="#cc3a32")
    outline(im)
    save(im, "barrier")

    im, d = new(14, 17)
    d.rectangle([3, 3, 10, 15], fill="#a63d2f")
    d.ellipse([3, 1, 10, 5], fill="#c24d3c")
    d.line([(3, 7), (10, 7)], fill="#74261d")
    d.line([(3, 12), (10, 12)], fill="#74261d")
    outline(im)
    save(im, "barrel")

    im, d = new(16, 15)
    d.rectangle([2, 3, 13, 12], fill="#9c7347")
    d.rectangle([2, 3, 13, 5], fill="#b98d5b")
    d.line([(2, 12), (13, 3)], fill="#7d5834")
    d.rectangle([1, 2, 14, 3], fill="#8a623b")
    outline(im)
    save(im, "crate")

    im, d = new(26, 24)
    # dumpster
    d.rectangle([2, 8, 23, 21], fill="#3d6248")
    d.polygon([(1, 8), (4, 3), (23, 3), (24, 8)], fill="#4f7d5c")
    d.line([(6, 10), (6, 19)], fill="#2d4935")
    d.line([(11, 10), (11, 19)], fill="#2d4935")
    d.line([(16, 10), (16, 19)], fill="#2d4935")
    outline(im)
    save(im, "dumpster")

    # Bus stop shelter (like reference's glass bus stop on sidewalk!)
    im, d = new(56, 36)
    # glass back panels
    d.rectangle([8, 10, 47, 28], fill=(130, 190, 210, 70))
    for gx in (8, 21, 34, 47):
        d.rectangle([gx, 10, gx + 1, 29], fill="#3c414b")
    # bench inside
    d.rectangle([12, 23, 43, 26], fill="#9c6a40")
    # roof with curb cap & highlight
    d.rectangle([2, 5, 53, 11], fill="#6d727d")
    d.rectangle([1, 3, 54, 8], fill="#b5bcc4")
    d.rectangle([1, 8, 54, 10], fill="#3a3f49")
    d.line([(3, 4), (52, 4)], fill="#d8dee5")
    outline(im)
    save(im, "busstop")

    # Basketball hoop
    im, d = new(18, 40)
    d.rectangle([8, 8, 9, 38], fill="#3d424c")
    d.rectangle([1, 3, 16, 14], fill="#3c4048")
    d.rectangle([2, 4, 15, 13], fill="#f2efe8")
    d.rectangle([6, 8, 11, 12], outline="#d35c36", width=1)
    d.line([(5, 14), (12, 14)], fill="#e87228", width=2)
    outline(im)
    save(im, "bball_hoop")

    # Street planter / hedge block (32x18)
    im, d = new(32, 18)
    d.rectangle([1, 9, 30, 16], fill="#827a6c")
    d.rectangle([0, 10, 31, 15], fill="#a49a88")
    d.ellipse([2, 2, 15, 11], fill="#2e5734")
    d.ellipse([12, 2, 26, 11], fill="#2e5734")
    d.ellipse([20, 3, 30, 11], fill="#2e5734")
    d.ellipse([4, 2, 13, 8], fill="#528c46")
    d.ellipse([14, 2, 24, 8], fill="#528c46")
    outline(im)
    save(im, "hedge")


# ---------------------------------------------------------------- furniture (16 texels per tile; base footprint + top pad)
def furn_canvas(tw, pad):
    """tw = footprint width in TEXELS (16 per tile); base depth = 16 texels (1 tile deep visually) + front face."""
    W, H = tw, 16 + pad
    im, d = new(W, H)
    # standard body geometry: top surface is (pad + 8) tall, front face 8 tall
    return im, d, W, H


def make_furniture():
    WOOD = "#8c623f"; WOOD_L = "#ad8055"; WOOD_D = "#5e3e26"
    CREAM = "#e8e2d2"

    def box(it, w, pad, top, face, fh_h=6, dark_line=True):
        H = 16 + pad
        # shadow
        it[1].rectangle([1, H - 4, w - 1, H - 1], fill=(0, 0, 0, 60))
        # front face
        it[1].rectangle([0, pad, w - 1, H - 3], fill=face)
        # top surface
        it[1].rectangle([0, 0, w - 1, pad + 2], fill=top)
        if dark_line:
            it[1].line([(0, pad + 2), (w - 1, pad + 2)], fill=tuple(max(0, int(face[i:i+2], 16) - 45) for i in (1, 3, 5)) + (255,) if face.startswith("#") else INK)
        return H

    # Simple direct drawing per kind at canonical width tw (1 tile = 16 texels, 2 tiles = 32 texels)
    def make(kind, tw, pad, draw_fn):
        W, H = tw, 16 + pad
        im, d = new(W, H)
        # soft contact shadow
        d.rectangle([1, H - 3, W - 2, H - 1], fill=(20, 16, 10, 75))
        draw_fn(d, W, pad, H)
        outline(im)
        save(im, "furn_" + kind)

    # 2-tile items
    def draw_bed(d, W, pad, H, col):
        # wooden frame + mattress + blanket + pillow
        d.rectangle([0, 1, W - 1, H - 2], fill=WOOD_D)
        d.rectangle([1, 1, W - 2, H - 4], fill="#e9e4d8")  # sheet
        d.rectangle([1, 1, W - 2, pad - 1], fill="#f4f0e6")  # pillow area (top)
        d.rectangle([2, 2, W // 2 - 2, pad - 2], fill="#fbf8f0")
        d.rectangle([W // 2, 2, W - 3, pad - 2], fill="#fbf8f0")
        d.rectangle([1, pad + 1, W - 2, H - 5], fill=col)  # blanket
        d.line([(1, pad + 2), (W - 2, pad + 2)], fill="#ffffff")
        d.rectangle([0, H - 4, W - 1, H - 2], fill=WOOD)
    make("bed_r", 32, 10, lambda d, W, p, H: draw_bed(d, W, p, H, "#c33e3c"))
    make("bed_b", 32, 10, lambda d, W, p, H: draw_bed(d, W, p, H, "#3d6fb8"))
    make("bed_g", 32, 10, lambda d, W, p, H: draw_bed(d, W, p, H, "#4e9458"))
    make("bed", 32, 10, lambda d, W, p, H: draw_bed(d, W, p, H, "#3d6fb8"))
    make("medbed", 32, 10, lambda d, W, p, H: (draw_bed(d, W, p, H, "#7ac4c9"), d.rectangle([1, 1, 5, p - 1], fill="#e8eef0")))

    def draw_sofa(d, W, p, H):
        d.rectangle([0, 1, W - 1, H - 3], fill="#6b452a")
        d.rectangle([1, 2, W - 2, p], fill="#8f5c38")  # backrest
        d.rectangle([3, p, W - 4, H - 6], fill="#a87045")  # seat cushions
        d.line([(W // 2, p + 1), (W // 2, H - 7)], fill="#6b452a")
        d.rectangle([0, p - 1, 4, H - 3], fill="#7d5030")  # arms
        d.rectangle([W - 5, p - 1, W - 1, H - 3], fill="#7d5030")
    make("sofa", 32, 12, draw_sofa)

    def draw_table(d, W, p, H):
        d.rectangle([0, H - 4, W - 1, H - 2], fill=WOOD_D)
        d.rectangle([1, 1, W - 2, H - 4], fill=WOOD)
        d.rectangle([2, 1, W - 3, p + 2], fill=WOOD_L)
        # small items on table
        d.rectangle([W // 2 - 3, 3, W // 2 + 3, p - 1], fill="#d8d0bc")
        d.point([(4, 4), (W - 6, p)], fill="#e8b84a")
    make("table", 32, 8, draw_table)

    def draw_counter(d, W, p, H):
        d.rectangle([0, p, W - 1, H - 2], fill="#6e4b2f")
        d.rectangle([0, 0, W - 1, p + 1], fill="#cfc6b2")
        d.line([(1, 1), (W - 2, 1)], fill="#efe9db")
        for x in range(4, W - 4, 8):
            d.rectangle([x, p + 3, x + 5, H - 5], fill="#5c3e26")
    make("counter", 32, 8, draw_counter)

    def draw_shelf(d, W, p, H):
        d.rectangle([0, 0, W - 1, H - 2], fill="#7c5535")
        rows = max(3, (H - 6) // 6)
        for r in range(rows):
            y = 2 + r * ((H - 8) // max(1, rows - 1))
            y = min(y, H - 7)
            d.rectangle([1, y + 3, W - 2, y + 4], fill="#5e3e26")
            rr = random.Random(int(W * 31 + r * 77))
            for x in range(2, W - 3, 3):
                col = rr.choice(["#d9463d", "#3f8fd4", "#58ad52", "#e8c443", "#e58838", "#f0ece2"])
                d.rectangle([x, y, x + 2, y + 3], fill=col)
    make("shelf", 32, 12, draw_shelf)

    # 1-tile furniture (16 texels wide)
    def bookshelf(d, W, p, H):
        d.rectangle([0, 0, W - 1, H - 2], fill="#7c5535")
        for r in range(4):
            y = 2 + r * 4
            if y + 3 > H - 4:
                continue
            d.rectangle([1, y + 3, W - 2, y + 4], fill="#4f331e")
            rr = random.Random(300 + r)
            for x in range(2, W - 2, 2):
                d.rectangle([x, y, x + 1, y + 2], fill=rr.choice(["#c93b34", "#3c72c4", "#4da356", "#e5c048", "#d9d2c0", "#8a4fc4"]))
    make("bookshelf", 16, 10, bookshelf)

    def wardrobe(d, W, p, H):
        d.rectangle([0, 0, W - 1, H - 2], fill=WOOD)
        d.rectangle([1, 1, W - 2, p + 3], fill=WOOD_L)
        d.line([(W // 2, 1), (W // 2, H - 3)], fill=WOOD_D)
        d.point([(W // 2 - 2, p + 5), (W // 2 + 2, p + 5)], fill="#e5c058")
        d.rectangle([0, H - 4, W - 1, H - 2], fill=WOOD_D)
    make("wardrobe", 16, 10, wardrobe)

    def cupboard(d, W, p, H):
        wardrobe(d, W, p, H)
        d.rectangle([3, 3, W - 4, p - 2], fill="#cbb28a")
    make("cupboard", 16, 10, cupboard)

    def dresser(d, W, p, H):
        d.rectangle([0, 0, W - 1, H - 2], fill=WOOD)
        d.rectangle([1, 1, W - 2, H - 3], fill=WOOD_L)
        for y in range(3, H - 5, 4):
            d.rectangle([2, y, W - 3, y + 2], fill=WOOD)
            d.point([(W // 2 - 1, y + 1), (W // 2, y + 1)], fill="#e8ca68")
    make("dresser", 16, 8, dresser)

    def nightstand(d, W, p, H):
        d.rectangle([2, 3, W - 3, H - 2], fill=WOOD)
        d.rectangle([1, 2, W - 2, p - 1], fill=WOOD_L)
        d.rectangle([4, p + 2, W - 5, H - 5], fill=WOOD_D)
        # little lamp on top
        d.rectangle([6, 1, 9, 4], fill="#f0d782")
    make("nightstand", 16, 6, nightstand)

    def fridge(d, W, p, H):
        d.rectangle([2, 1, W - 3, H - 2], fill="#d8d9d4")
        d.rectangle([3, 1, W - 4, p], fill="#f4f5f0")
        d.line([(2, p + 2), (W - 3, p + 2)], fill="#8f969c")
        d.line([(W - 5, p + 4), (W - 5, p + 9)], fill="#7d848a", width=1)
        d.line([(W - 5, 3), (W - 5, p - 1)], fill="#7d848a", width=1)
    make("fridge", 16, 10, fridge)

    def stove(d, W, p, H):
        d.rectangle([1, 0, W - 2, H - 2], fill="#d8d6ce")
        d.rectangle([2, 1, W - 3, p + 1], fill="#3a3b42")
        for bx, by in ((5, 4), (10, 4), (5, p - 2), (10, p - 2)):
            d.ellipse([bx - 2, by - 1, bx + 2, by + 1], fill="#1b1c20")
        d.rectangle([3, p + 4, W - 4, H - 4], fill="#4e5159")
        d.line([(4, p + 5), (W - 5, p + 5)], fill="#aeb5bd")
    make("stove", 16, 8, stove)

    def sink(d, W, p, H):
        d.rectangle([1, 0, W - 2, H - 2], fill="#e4e6e2")
        d.ellipse([4, 2, W - 5, p + 1], fill="#a6c4cf")
        d.ellipse([5, 3, W - 6, p], fill="#78a7ba")
        d.rectangle([W // 2 - 1, 0, W // 2 + 1, 3], fill="#b9c2c8")
        d.line([(2, H - 5), (W - 3, H - 5)], fill="#b5b9b4")
    make("sink", 16, 8, sink)

    def toilet(d, W, p, H):
        d.rectangle([4, 1, W - 5, 6], fill="#f2f4f0")
        d.ellipse([4, 5, W - 5, H - 3], fill="#e8ece9")
        d.ellipse([6, 7, W - 7, H - 6], fill="#9ec4d4")
    make("toilet", 16, 6, toilet)

    def tv(d, W, p, H):
        d.rectangle([1, H - 6, W - 2, H - 2], fill="#6b4a30")
        d.rectangle([2, 1, W - 3, H - 6], fill="#23252b")
        d.rectangle([4, 2, W - 5, H - 9], fill="#3d6c8a")
        d.line([(4, H - 9), (W - 7, 2)], fill="#76b3d6")
    make("tv", 16, 12, tv)

    def cabinet(d, W, p, H):
        d.rectangle([1, 0, W - 2, H - 2], fill="#9aa4ab")
        d.rectangle([2, 1, W - 3, p], fill="#bac3ca")
        d.rectangle([3, p + 3, W - 4, H - 5], fill="#88929a")
        d.point([(W // 2, p + 5)], fill="#f4f6f8")
    make("cabinet", 16, 8, cabinet)

    def locker(d, W, p, H):
        d.rectangle([1, 0, W - 2, H - 2], fill="#5b7386")
        d.rectangle([2, 1, W - 3, H - 3], fill="#748fa4")
        d.line([(2, p), (W - 3, p)], fill="#4a5e6e")
        for yy in (3, 5):
            d.line([(5, yy), (W - 6, yy)], fill="#4a5e6e")
        d.point([(W - 5, p + 4)], fill="#d6dde3")
    make("locker", 16, 10, locker)

    def desk(d, W, p, H):
        d.rectangle([0, p, W - 1, H - 2], fill="#6e4c31")
        d.rectangle([0, 1, W - 1, p + 1], fill="#a87c52")
        d.rectangle([3, 2, W // 2 + 2, p - 1], fill="#f2efe6")  # papers
        d.rectangle([W - 9, 2, W - 4, p + 1], fill="#3a3f48")   # monitor
        d.rectangle([W - 8, 3, W - 5, p], fill="#6fb6d9")
    make("desk", 16 + 16, 8, desk)  # desk fw=2 in data

    def crate_f(d, W, p, H):
        d.rectangle([1, 1, W - 2, H - 2], fill="#a87b4b")
        d.rectangle([2, 2, W - 3, p], fill="#c49662")
        d.line([(2, p + 2), (W - 3, H - 4)], fill="#7d5732", width=2)
        d.rectangle([1, 1, W - 2, 3], fill="#8a6239")
    make("crate", 16, 8, crate_f)

    def pallet(d, W, p, H):
        for y in range(3, H - 3, 4):
            d.rectangle([1, y, W - 2, y + 2], fill="#b58a58")
            d.line([(1, y + 2), (W - 2, y + 2)], fill="#846038")
    make("pallet", 16, 6, pallet)

    def bench_w(d, W, p, H):
        draw_shelf_like_table(d, W, p, H)
    def draw_shelf_like_table(d, W, p, H):
        d.rectangle([1, 0, W - 2, H - 2], fill="#8c623f")
        d.rectangle([2, 1, W - 3, p + 1], fill="#b78c5e")
        d.rectangle([4, 2, 10, p - 1], fill="#6c737d")
        d.rectangle([14, p, 22, H - 6], fill="#c94438")
    make("workbench", 32, 8, bench_w)
    make("bench", 32, 8, bench_w)
    make("gunbench", 32, 8, lambda d, W, p, H: (draw_shelf_like_table(d, W, p, H), d.line([(4, 4), (24, 4)], fill="#2f3138", width=2), d.rectangle([10, 4, 13, 6], fill="#5a3d24")))
    make("medstation", 32, 8, lambda d, W, p, H: (d.rectangle([1, 1, W - 2, H - 3], fill="#d8e2dc"), d.rectangle([0, 0, W - 1, p + 2], fill="#f2f6f2"), d.rectangle([W // 2 - 1, 2, W // 2 + 1, p], fill="#cc3b32"), d.rectangle([W // 2 - 4, p // 2, W // 2 + 4, p // 2 + 2], fill="#cc3b32")))
    make("mechanic", 32, 8, lambda d, W, p, H: (draw_shelf_like_table(d, W, p, H), d.rectangle([6, 2, 16, p + 1], fill="#454a54"), d.point([(20, 3), (22, 5), (24, 3)], fill="#d8d2c4")))

    def machine(d, W, p, H):
        d.rectangle([1, 0, W - 2, H - 2], fill="#6d7480")
        d.rectangle([3, 2, W - 4, p - 1], fill="#343a44")
        d.point([(5, 4), (8, 4), (5, 6)], fill="#5be07a")
        d.rectangle([4, p + 3, W - 5, H - 5], fill="#4c525c")
    make("machine", 16, 10, machine)

    def register(d, W, p, H):
        draw_counter(d, W, p, H)
        d.rectangle([W // 2 - 5, 1, W // 2 + 4, p - 1], fill="#434750")
        d.rectangle([W // 2 - 4, 2, W // 2 + 3, p - 2], fill="#9ad4e8")
    make("register", 16, 8, register)

    def rack(d, W, p, H):
        d.rectangle([1, 0, W - 2, H - 2], fill="#6b5238")
        for yy in (4, 10):
            d.line([(2, yy), (W - 3, yy)], fill="#2f3238", width=2)
            d.rectangle([4, yy - 2, 7, yy], fill="#5a3d24")
            d.rectangle([20, yy - 2, 23, yy], fill="#5a3d24")
    make("rack", 16, 10, rack)

    def pew(d, W, p, H):
        d.rectangle([0, 2, W - 1, p + 1], fill="#7c5433")
        d.line([(0, 3), (W - 1, 3)], fill="#a97b4e")
        d.rectangle([1, p + 3, W - 2, H - 5], fill="#96683f")
        d.rectangle([1, H - 4, 3, H - 2], fill="#52361e")
        d.rectangle([W - 4, H - 4, W - 2, H - 2], fill="#52361e")
    make("pew", 32, 8, pew)

    def altar(d, W, p, H):
        d.rectangle([2, p, W - 3, H - 2], fill="#d8cfbc")
        d.rectangle([1, 1, W - 2, p + 1], fill="#f4efe2")
        d.rectangle([3, p + 3, W - 4, H - 4], fill="#9a3b35")  # red altar cloth
        d.rectangle([W // 2 - 1, p + 3, W // 2, H - 5], fill="#e6c25a")
        d.rectangle([W // 2 - 3, p + 6, W // 2 + 2, H - 9], fill="#e6c25a")
        # candles
        d.rectangle([5, 0, 6, 4], fill="#fff4c2"); d.rectangle([W - 6, 0, W - 5, 4], fill="#fff4c2")
    make("altar", 32, 10, altar)

    # Vending machines (props inside shops too — added to furn map if used)
    im, d = new(16, 26)
    d.rectangle([2, 2, 13, 23], fill="#c22f2c")
    d.rectangle([4, 4, 11, 15], fill="#3a3238")
    for yy in (5, 9, 13):
        for xx in (5, 8, 10):
            d.point((xx, yy), fill="#f0e6d2")
    d.rectangle([4, 18, 11, 21], fill="#2a262c")
    outline(im)
    save(im, "vending_red")
    im2 = Image.open(os.path.join(OUT, "vending_red.png")).copy()
    # recolor red to blue
    p = im2.load()
    for y in range(im2.height):
        for x in range(im2.width):
            r0, g0, b0, a0 = p[x, y]
            if a0 and r0 > 140 and g0 < 90:
                p[x, y] = (min(255, r0 // 2 + 30), g0 + 70, min(255, b0 + 150), a0)
    save(im2, "vending_blue")


# ---------------------------------------------------------------- vehicles (top-down, facing EAST +X, pixel size = collision half extents!)
# img dims: (hl, hw) px where world draw size is (2*hl, 2*hw) and buffer scale S=0.5 -> 1:1 texels!
def make_vehicles():
    def car_sprite(name, hl, hw, col, style="sedan"):
        W, H = hl, hw  # texel dims!
        im, d = new(W, H)
        c = int(col[1:3], 16), int(col[3:5], 16), int(col[5:7], 16)
        dark = tuple(max(0, int(v * 0.62)) for v in c)
        light = tuple(min(255, int(v * 1.22)) for v in c)
        hi = tuple(min(255, int(v * 1.4)) for v in c)
        # wheels protruding slightly
        for wx in (3, W - 7):
            d.rectangle([wx, 0, wx + 3, 1], fill="#181820")
            d.rectangle([wx, H - 2, wx + 3, H - 1], fill="#181820")
        # body (rounded via corner dots cleared)
        d.rectangle([1, 2, W - 2, H - 3], fill=col)
        d.rectangle([0, 4, W - 1, H - 5], fill=col)
        # clear tiny corners for rounded look
        for cx0, cy0 in [(1, 2), (W - 2, 2), (1, H - 3), (W - 2, H - 3)]:
            pass
        # shading band: top brighter, bottom darker (light from north-west)
        d.line([(3, 3), (W - 4, 3)], fill=hi)
        d.line([(3, H - 4), (W - 4, H - 4)], fill=dark)
        if style == "sedan":
            # windshield & cabin glass
            d.polygon([(hl - 3, 3), (hl + 4, 4), (hl + 4, H - 5), (hl - 3, H - 4)], fill="#273844")
            d.line([(hl - 2, 4), (hl + 3, 5)], fill="#8fd0e8")
            # roof
            d.rectangle([hl - 2, 4, hl + 7, H - 5], fill=col)
            d.rectangle([hl - 1, 5, hl + 6, H - 6], fill=light)
            # rear glass
            d.rectangle([hl - 6, 4, hl - 3, H - 5], fill="#24343f")
            # side windows
            d.line([(hl - 2, 2), (hl + 6, 2)], fill="#22333d")
            d.line([(hl - 2, H - 3), (hl + 6, H - 3)], fill="#22333d")
            # trunk & hood crease
            d.line([(4, 5), (4, H - 6)], fill=dark)
            d.line([(W - 6, 4), (W - 6, H - 5)], fill=dark)
        elif style == "pickup":
            # open bed at back (left side since facing east +x)
            d.rectangle([3, 3, hl - 5, H - 4], fill="#2b2b33")
            d.rectangle([4, 4, hl - 6, H - 5], fill="#3a3a44")
            for bx in range(5, hl - 6, 3):
                d.line([(bx, 4), (bx, H - 5)], fill="#25252d")
            # cab
            d.rectangle([hl - 4, 3, hl + 7, H - 4], fill=col)
            d.polygon([(hl + 5, 4), (hl + 9, 5), (hl + 9, H - 6), (hl + 5, H - 5)], fill="#273844")
            d.rectangle([hl - 3, 4, hl + 4, H - 5], fill=light)
            d.line([(hl - 2, 2), (hl + 4, 2)], fill="#22333d")
            d.line([(hl - 2, H - 3), (hl + 4, H - 3)], fill="#22333d")
        elif style == "van":
            d.rectangle([4, 3, hl + 6, H - 4], fill=col)
            d.rectangle([5, 4, hl + 4, H - 5], fill=light)
            d.polygon([(hl + 6, 3), (hl + 11, 4), (hl + 11, H - 5), (hl + 6, H - 4)], fill="#273844")
            d.line([(hl + 8, 4), (hl + 10, 5)], fill="#8fd0e8")
            # panel seam & door
            d.line([(6, 3), (6, H - 4)], fill=dark)
        # headlights & taillights & bumpers
        d.rectangle([W - 2, 3, W - 1, 4], fill="#fff2b8")
        d.rectangle([W - 2, H - 5, W - 1, H - 4], fill="#fff2b8")
        d.rectangle([0, 3, 1, 4], fill="#e03e34")
        d.rectangle([0, H - 5, 1, H - 4], fill="#e03e34")
        d.rectangle([0, 5, 0, H - 6], fill="#5a5b63")
        outline(im)
        save(im, name)

    # half extents: car hl=28, hw=12 -> sprite 28x12 px, drawn 56x24 world units -> 28x12 texels on buffer
    car_sprite("veh_car_red", 28, 12, "#c23c38")
    car_sprite("veh_car_blue", 28, 12, "#3b74b8")
    car_sprite("veh_car_green", 28, 12, "#3f8f5d")
    car_sprite("veh_car_white", 28, 12, "#dedbd2")
    car_sprite("veh_car_yellow", 28, 12, "#e2b33c")
    car_sprite("veh_car_gray", 28, 12, "#7d8490")
    car_sprite("veh_pickup_red", 30, 12, "#b8332e", "pickup")
    car_sprite("veh_pickup_blue", 30, 12, "#3c68a8", "pickup")
    car_sprite("veh_pickup_green", 30, 12, "#5b7847", "pickup")
    car_sprite("veh_van", 31, 13, "#cfd3d8", "van")
    car_sprite("veh_camper", 33, 13, "#e4dcc6", "van")

    # Police car — white body black hood/trunk + lightbar
    car_sprite("veh_police", 28, 12, "#2e3542", "sedan")
    im = Image.open(os.path.join(OUT, "veh_police.png")).convert("RGBA")
    d = ImageDraw.Draw(im)
    # police doors & hood styling
    d.rectangle([2, 4, 10, 8], fill="#e8e9ec")
    d.rectangle([17, 4, 25, 8], fill="#e8e9ec")
    d.rectangle([14, 4, 15, 8], fill="#c83432")
    d.rectangle([14, 4, 15, 5], fill="#e8423c")
    d.rectangle([16, 4, 17, 5], fill="#3c8ef2")
    d.rectangle([14, 4, 17, 5], fill=None) if False else None
    # red/blue lightbar on roof
    d.rectangle([13, 3, 14, 4], fill="#ff3b30")
    d.rectangle([15, 3, 16, 4], fill="#38b6ff")
    outline(im)
    save(im, "veh_police")

    # Ambulance — white with red cross & stripe
    car_sprite("veh_ambulance", 31, 13, "#f0efe8", "van")
    im = Image.open(os.path.join(OUT, "veh_ambulance.png")).convert("RGBA")
    d = ImageDraw.Draw(im)
    d.line([(3, 10), (24, 10)], fill="#d43a32")
    d.rectangle([12, 5, 15, 8], fill="#d43a32")
    d.point([(13, 6)], fill="#fff")
    # red cross
    d.rectangle([11, 4, 16, 9], fill=None) if False else None
    for x in range(11, 17):
        for y in range(4, 10):
            if x in (13, 14) or y in (6, 7):
                pass
    d.rectangle([13, 4, 14, 9], fill="#d43a32")
    d.rectangle([11, 6, 16, 7], fill="#d43a32")
    # roof red cross on roof area
    d.rectangle([6, 5, 11, 6], fill="#d43a32") if False else None
    save(im, "veh_ambulance")

    # Yellow school bus! (reference!)
    car_sprite("veh_bus", 42, 13, "#e8b428", "van")
    im = Image.open(os.path.join(OUT, "veh_bus.png")).convert("RGBA")
    d = ImageDraw.Draw(im)
    W, H = im.size
    # windows along sides (black row with amber frames)
    for xx in range(5, W - 12, 4):
        d.rectangle([xx, 2, xx + 2, 3], fill="#222f38")
        d.rectangle([xx, H - 4, xx + 2, H - 3], fill="#222f38")
    # black rub rails & hood
    d.line([(2, H - 5), (W - 12, H - 5)], fill="#5c4510")
    d.rectangle([W - 10, 4, W - 3, H - 5], fill="#e8b428")
    outline(im)
    save(im, "veh_bus")

    # Fire truck — red cab + rear hose bed + silver ladder on top!
    car_sprite("veh_fire", 42, 13, "#c9302b", "pickup")
    im = Image.open(os.path.join(OUT, "veh_fire.png")).convert("RGBA")
    d = ImageDraw.Draw(im)
    W, H = im.size
    # long silver ladder along body
    d.rectangle([4, 5, W - 12, H - 6], fill="#b9bfc6")
    for xx in range(5, W - 12, 3):
        d.line([(xx, 5), (xx, H - 6)], fill="#7b838c")
    d.line([(4, 6), (W - 13, 6)], fill="#eef2f5")
    d.line([(4, H - 7), (W - 13, H - 7)], fill="#eef2f5")
    # cab roof white stripe & lightbar
    d.rectangle([W - 13, 3, W - 11, 4], fill="#ffe14d")
    d.rectangle([W - 10, 3, W - 8, 4], fill="#ff3b30")
    outline(im)
    save(im, "veh_fire")

    # Motorbike (13x5)
    im, d = new(13, 6)
    d.rectangle([1, 1, 3, 4], fill="#191a1e")
    d.rectangle([9, 1, 11, 4], fill="#191a1e")
    d.rectangle([3, 2, 9, 3], fill="#b8342c")
    d.rectangle([4, 2, 6, 3], fill="#3b3b42")
    d.point([(10, 2)], fill="#fff2b8")
    outline(im)
    save(im, "veh_moto")



# ---------------------------------------------------------------- apocalypse dressing (Death Road vibe)
def trefoil(d, cx, cy, col, scale=1):
    # classic biohazard 3-ring motif (stylized pixel glyph)
    d.ellipse([cx - 3*scale, cy - 3*scale, cx + 3*scale, cy + 3*scale], outline=col, width=scale)
    for ang in (-90, 30, 150):
        import math
        rad = math.radians(ang)
        ox, oy = int(round(math.cos(rad) * 4 * scale)), int(round(math.sin(rad) * 4 * scale))
        d.ellipse([cx + ox - 2*scale, cy + oy - 2*scale, cx + ox + 2*scale, cy + oy + 2*scale], fill=col)
    d.ellipse([cx - scale, cy - scale, cx + scale, cy + scale], fill=col)


def make_apocalypse():
    # Sandbags (sandbag row)
    im, d = new(28, 16)
    d.rectangle([2, 12, 26, 15], fill=(0, 0, 0, 50))
    for x, y in [(2, 8), (10, 8), (18, 8), (6, 3), (14, 3)]:
        d.rounded_rectangle([x, y, x + 9, y + 6], radius=2, fill="#b8a674")
        d.line([(x + 2, y + 1), (x + 7, y + 1)], fill="#d4c28e")
        d.line([(x + 1, y + 5), (x + 8, y + 5)], fill="#8c7a4d")
    outline(im)
    save(im, "sandbag")

    # Tire & tire stack
    im, d = new(16, 14)
    d.ellipse([2, 2, 13, 12], fill="#1e1e24")
    d.ellipse([4, 4, 11, 10], fill="#8b8f99")
    d.ellipse([6, 5, 9, 8], fill="#30323b")
    d.point([(5, 3), (6, 3)], fill="#4e505c")
    outline(im)
    save(im, "tire")

    im, d = new(18, 20)
    for oy in (7, 3, 0):
        d.ellipse([2, oy + 3, 15, oy + 12], fill="#1e1e24")
        d.rectangle([2, oy + 6, 15, oy + 9], fill="#1e1e24")
        d.ellipse([5, oy + 5, 12, oy + 9], fill="#444752")
    d.ellipse([2, 0, 15, 8], fill="#2b2d35")
    d.ellipse([5, 2, 12, 6], fill="#17171c")
    outline(im)
    save(im, "tires")

    # Planks pile (ground decoration, walk over)
    im, d = new(28, 14)
    for (x, y, c) in [(2, 5, "#8d623b"), (6, 3, "#a87a4e"), (4, 8, "#75502f"), (9, 6, "#b98b58")]:
        d.rectangle([x, y, x + 16, y + 2], fill=c)
        d.line([(x, y + 2), (x + 16, y + 2)], fill="#52361e")
    outline(im)
    save(im, "planks")

    # Trash bags pile (walkable clutter)
    im, d = new(20, 16)
    d.ellipse([2, 6, 12, 14], fill="#2c3338")
    d.ellipse([8, 4, 18, 14], fill="#23292e")
    d.ellipse([5, 2, 13, 9], fill="#3a454c")
    d.point([(6, 4), (7, 4), (11, 6)], fill="#5d6e78")
    d.rectangle([8, 1, 10, 3], fill="#23292e")
    outline(im)
    save(im, "trashbag")

    # Survivor tent (olive & orange two variants)
    for name, col, hi in (("tent_olive", "#5c6e3f", "#7e9458"), ("tent_red", "#b84735", "#d96b52")):
        im, d = new(40, 32)
        d.ellipse([4, 24, 36, 31], fill=(0, 0, 0, 60))
        # A-frame tent body
        d.polygon([(4, 27), (20, 3), (36, 27)], fill=col)
        d.polygon([(20, 3), (36, 27), (23, 27)], fill=shade_py(col, 0.78))
        d.line([(20, 3), (20, 4)], fill=hi)
        # open dark flap
        d.polygon([(14, 27), (20, 12), (25, 27)], fill="#1c1822")
        d.polygon([(14, 27), (20, 12), (18, 27)], fill=col)
        # wooden ridge pole & pegs
        d.rectangle([19, 2, 21, 5], fill="#8a6038")
        outline(im)
        save(im, name)

    # Roadside biohazard billboard (iconic zombie apocalypse!)
    im, d = new(56, 52)
    # steel posts
    for px in (14, 40):
        d.rectangle([px, 26, px + 3, 50], fill="#4c525c")
        d.line([(px, 26), (px, 50)], fill="#7a828e")
    # board frame + dark face
    d.rectangle([1, 3, 54, 32], fill="#3b3544")
    d.rectangle([3, 5, 52, 30], fill="#25222e")
    # hazard stripes top & bottom
    for x in range(3, 52, 8):
        d.polygon([(x, 5), (min(52, x + 4), 5), (min(52, x), 10)], fill="#e6c038") if False else None
        d.rectangle([x, 5, min(52, x + 3), 6], fill="#e6c038")
        d.rectangle([x, 29, min(52, x + 3), 30], fill="#e6c038")
    # biohazard trefoil in yellow center-left
    trefoil(d, 20, 17, "#e6c038", 1)
    # big pixel "X" / blood marks on right side of sign
    d.line([(33, 12), (45, 24)], fill="#b82928", width=3)
    d.line([(45, 12), (33, 24)], fill="#b82928", width=3)
    d.point([(47, 26), (48, 28), (34, 26)], fill="#b82928")
    outline(im)
    save(im, "billboard")

    # Biohazard warning signpost
    im, d = new(16, 32)
    d.rectangle([7, 12, 8, 30], fill="#8d9298")
    d.polygon([(7, 0), (14, 7), (7, 14), (0, 7)], fill="#231b2b")
    d.polygon([(7, 1), (13, 7), (7, 13), (1, 7)], fill="#e6c038")
    trefoil(d, 7, 7, "#231b2b", 1)
    outline(im)
    save(im, "bio_sign")

    # Blood splatter decals (dark crimson, organic small spatters — not big red polka dots)
    for v in range(3):
        im, d = new(18, 14)
        r = random.Random(700 + v * 31)
        cx, cy = 9, 7
        for _ in range(18):
            ox = int(r.gauss(0, 3.2)); oy = int(r.gauss(0, 2.0))
            x, y = max(1, min(16, cx + ox)), max(1, min(12, cy + oy))
            sz = 1 if r.random() < 0.75 else 2
            col = r.choice(["#5e1219", "#7a1821", "#8d1f28", "#4d0e14"])
            d.rectangle([x, y, x + sz - 1, y], fill=col)
        save(im, f"gore_{v}")

    # Corpses lying on ground (ground decal, non-solid)
    for i, (shirt, skin) in enumerate([("#4b6b9c", "#8fa06e"), ("#9c4440", "#c99878"), ("#5f7a4a", "#95a774")]):
        im, d = new(28, 20)
        # blood pool under body
        d.ellipse([4, 7, 23, 16], fill="#7a1820")
        d.ellipse([7, 8, 20, 13], fill="#9e2229")
        # body lying horizontally
        d.rectangle([9, 8, 20, 13], fill=shirt)
        d.rectangle([9, 12, 20, 13], fill="#2c1f28")
        # legs sticking right with shoes
        d.rectangle([20, 8, 24, 10], fill="#2f3544")
        d.rectangle([20, 11, 24, 13], fill="#2f3544")
        d.point([(25, 8), (25, 12)], fill="#1c1824")
        # head to left
        d.rectangle([5, 8, 9, 12], fill=skin)
        # arms spread
        d.rectangle([10, 5, 12, 8], fill=skin)
        d.rectangle([12, 13, 14, 16], fill=skin)
        outline(im, "#2a1016")
        save(im, f"corpse_{i}")

    # Bones pile decal
    im, d = new(18, 14)
    d.rectangle([3, 6, 14, 8], fill="#d8d2c2")
    d.rectangle([5, 3, 7, 10], fill="#cfc8b5")
    d.ellipse([9, 2, 15, 9], fill="#e6e0d0")
    d.point([(11, 5), (13, 5)], fill="#2a222c")
    outline(im, "#3a3234")
    save(im, "bones")


def shade_py(hexcol, f):
    n = int(hexcol[1:], 16)
    r, g, b = (n >> 16) & 255, (n >> 8) & 255, n & 255
    return "#%02x%02x%02x" % (min(255, int(r * f)), min(255, int(g * f)), min(255, int(b * f)))

if __name__ == "__main__":
    make_ground()
    make_nature()
    make_fences()
    make_props()
    make_furniture()
    make_vehicles()
    make_apocalypse()
    print("Generated", len(os.listdir(OUT)), "PNGs in", OUT)
