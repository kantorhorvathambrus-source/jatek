"""A tepuis világ textúráinak generátora: python3 tools/texturak.py

A játékhoz NEM kell lefuttatni, mert a kész képek az assets/tepui/ mappában vannak.
Csak akkor kell, ha a minták változnak. Szükséges hozzá: pip install numpy pillow

Minden minta csempézhető (a széle hézag nélkül folytatódik), és mindig ugyanaz lesz.
Normal map: a felület apró dőléseit színként tároló kép. Itt R = jobbra, G = felfelé
dőlés, B = roughness (érdesség), mert a harmadik irány a másik kettőből kiszámolható.
"""
import os
import numpy as np
from PIL import Image, ImageDraw

OUT = os.path.join(os.path.dirname(__file__), '..', 'assets', 'tepui')


def grid(n):
    t = (np.arange(n) + 0.5) / n
    u, v = np.meshgrid(t, 1 - t)  # a kép teteje a v = 1
    return u, v


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def noise(u, v, fx, fy, seed):
    """Periodikus gradiens zaj, kb. 0..1; fx, fy: hullámok száma a csempén."""
    ang = np.random.default_rng(seed).random((fy, fx)) * 2 * np.pi
    gx, gy = np.cos(ang), np.sin(ang)
    x, y = u * fx, v * fy
    xi, yi = np.floor(x).astype(int), np.floor(y).astype(int)
    xf, yf = x - xi, y - yi

    def dot(i, j):
        a, b = (yi + j) % fy, (xi + i) % fx
        return gx[a, b] * (xf - i) + gy[a, b] * (yf - j)
    s, t = xf**3 * (xf * (xf * 6 - 15) + 10), yf**3 * (yf * (yf * 6 - 15) + 10)
    low, high = dot(0, 0) * (1 - s) + dot(1, 0) * s, dot(0, 1) * (1 - s) + dot(1, 1) * s
    return (low * (1 - t) + high * t) * 0.75 + 0.5


def fbm(u, v, fx, fy, octaves, seed, gain=0.5):
    total, amp, norm = 0, 1, 0
    for i in range(octaves):
        total = total + noise(u, v, fx << i, fy << i, seed * 31 + i) * amp
        norm += amp
        amp *= gain
    return total / norm


def cells(u, v, fx, fy, seed, jitter=0.9):
    """Sejtminta: a legközelebbi pont távolsága, a sejthatár távolsága, sejtenkénti véletlen."""
    r = np.random.default_rng(seed)
    px, py, val = r.random((fy, fx)), r.random((fy, fx)), r.random((fy, fx))
    x, y = u * fx, v * fy
    xi, yi = np.floor(x).astype(int), np.floor(y).astype(int)
    f1, f2, ident = np.full(u.shape, 9.0), np.full(u.shape, 9.0), np.zeros(u.shape)
    for j in (-1, 0, 1):
        for i in (-1, 0, 1):
            a, b = (yi + j) % fy, (xi + i) % fx
            d = np.hypot(xi + i + 0.5 + (px[a, b] - 0.5) * jitter - x, yi + j + 0.5 + (py[a, b] - 0.5) * jitter - y)
            near = d < f1
            f2 = np.where(near, f1, np.minimum(f2, d))
            ident = np.where(near, val[a, b], ident)
            f1 = np.minimum(f1, d)
    return f1, f2 - f1, ident


def blur(a, r):
    for _ in range(2):
        for axis in (0, 1):
            a = sum(np.roll(a, k, axis) for k in range(-r, r + 1)) / (2 * r + 1)
    return a


def normal(height, strength):
    """height: 0..1; strength: a legnagyobb magasság a csempe méretéhez képest."""
    k = strength * height.shape[0] / 2
    dx = (np.roll(height, -1, 1) - np.roll(height, 1, 1)) * k
    dy = (np.roll(height, 1, 0) - np.roll(height, -1, 0)) * k
    size = np.sqrt(dx * dx + dy * dy + 1)
    return -dx / size * 0.5 + 0.5, -dy / size * 0.5 + 0.5


def mix(a, b, t):
    return np.asarray(a) * (1 - t[..., None]) + np.asarray(b) * t[..., None]


def rgb(*h):
    return np.array(h) / 255


def save(name, img, quality):
    path = os.path.join(OUT, name)
    data = Image.fromarray((np.clip(img, 0, 1) * 255 + 0.5).astype(np.uint8))
    data.save(path, quality=quality, subsampling=0, optimize=True)
    print(f'{name:22} {data.size[0]:5} px {os.path.getsize(path) / 1024:7.0f} KB')


def rock():
    """Közepes lépték: padok, függőleges törések, kipattogzott foltok."""
    n = 1024
    u, v = grid(n)
    r = np.random.default_rng(4)
    warp = (fbm(u, v, 3, 3, 4, 1) - 0.5) * 0.085 + (fbm(u, v, 14, 10, 3, 2) - 0.5) * 0.02
    side = (fbm(u, v, 4, 4, 5, 3) - 0.5) * 0.12
    y = (v + warp) % 1
    # változó vastagságú padok
    cuts = np.sort((np.arange(11) + r.random(11) * 0.85) / 11)
    k = np.searchsorted(cuts, y.ravel()).reshape(y.shape) % 11
    low, high = cuts[k - 1], cuts[k]
    thick = (high - low) % 1
    inside = ((y - low) % 1) / thick
    edge = np.minimum(inside, 1 - inside) * thick
    bed_strength = np.clip(fbm(u, v, 3, 6, 3, 5) * 2.6 - 0.75, 0.05, 1)  # a pad széle helyenként elvész
    seam = 1 - smooth(0, 0.011, edge)
    height = 0.5 + (r.random(11)[k] - 0.5) * 0.24 * bed_strength - seam * 0.24 * bed_strength
    # függőleges törések: megnyújtott sejtek határa, padonként eltolva
    _, e1, id1 = cells((u + side + r.random(11)[k] * 0.35) % 1, y, 6, 2, 11)
    _, e2, id2 = cells((u + side * 0.6 + 0.3) % 1, (y + side) % 1, 9, 6, 12)
    strong = smooth(0.52, 0.7, fbm(u, v, 5, 4, 3, 13))
    crack = (1 - smooth(0.0, 0.04, e1)) * 0.75 * smooth(0.46, 0.6, fbm(u, v, 5, 4, 3, 14)) + (1 - smooth(0, 0.05, e2)) * 0.35 * strong
    crack = np.clip(crack, 0, 1)
    height += (id1 - 0.5) * 0.26 + (id2 - 0.5) * 0.16 * strong - crack * 0.22
    # kipattogzott, lépcsős foltok és durva felszín
    chips = fbm(u, v, 9, 12, 5, 15, 0.55)
    height += (np.floor(chips * 10) / 10 - 0.5) * 0.5 + (chips - 0.5) * 0.28 + (fbm(u, v, 40, 60, 3, 16) - 0.5) * 0.12
    pits = smooth(0.66, 0.76, noise(u, v, 60, 70, 17)) * smooth(0.45, 0.6, noise(u, v, 6, 6, 18))
    height = np.clip(height - pits * 0.12, 0, 1)
    nx, ny = normal(height, 0.05)
    cavity = np.clip(0.5 + (height - blur(height, 9)) * 2.4, 0, 1)
    tone = 0.60 + (cavity - 0.5) * 0.5 + (chips - 0.5) * 0.16 + (id1 - 0.5) * 0.07 - crack * 0.16 - seam * bed_strength * 0.1
    lines = noise(u, y, 2, 90, 19) * 0.6 + noise(u, y, 3, 48, 20) * 0.4  # finom rétegvonalak
    tone += (lines - 0.5) * 0.16
    warm = (fbm(u, v, 5, 8, 4, 21) - 0.5) * 0.16
    color = np.stack([tone * (1 + warm), tone * (1 - warm * 0.1), tone * (1 - warm * 0.9)], -1)
    save('szikla-szin.jpg', color, 80)
    rough = np.clip(0.86 + (0.5 - cavity) * 0.25 + (chips - 0.5) * 0.2, 0, 1)
    save('szikla-normal.jpg', np.stack([nx, ny, rough], -1), 82)


def grain():
    """Közeli lépték: szemcsés homokkő, apró üregek, kavicsok. B = világosság."""
    n = 512
    u, v = grid(n)
    base = fbm(u, v, 6, 7, 4, 31)
    sand = fbm(u, v, 85, 85, 2, 32)
    f1, _, ident = cells(u, v, 34, 34, 33)
    pebble = smooth(0.42, 0.15, f1) * (ident > 0.8)
    hole = smooth(0.4, 0.1, f1) * (ident < 0.14)
    layer = noise(u, (v + (base - 0.5) * 0.12) % 1, 2, 22, 34)
    height = base * 0.45 + sand * 0.3 + pebble * 0.2 - hole * 0.35 + layer * 0.16
    nx, ny = normal(height, 0.03)
    light = 0.5 + (sand - 0.5) * 0.55 + (base - 0.5) * 0.3 + pebble * 0.12 - hole * 0.3 + (layer - 0.5) * 0.14
    save('szemcse.jpg', np.stack([nx, ny, light], -1), 80)


def strata():
    """A hegy rétegsora alulról felfelé: rózsaszín, okker és szürke padok."""
    h, r = 1024, np.random.default_rng(8)
    pink, rose, ochre, sand = rgb(212, 156, 138), rgb(178, 120, 108), rgb(200, 162, 112), rgb(224, 190, 156)
    grey, dark, pale = rgb(158, 148, 144), rgb(116, 92, 90), rgb(222, 206, 192)
    order = [rose, pink, sand, pink, grey, pale, rose, ochre, sand, pink, dark, grey, pink, ochre, rose, sand, grey, pink, dark, rose, ochre, pale]
    size = 0.35 + r.random(len(order)) ** 1.6 * 1.9
    size[[4, 10, 18]] *= 0.45
    cuts = np.cumsum(size) / size.sum() * h
    rows = np.zeros((h, 3))
    for y in range(h):
        i = int(np.searchsorted(cuts, y + 0.5))
        j = (i + 1) % len(order)
        t = smooth(-14, 2, y - cuts[i])
        rows[y] = order[i] * (1 - t * 0.9) + order[j] * t * 0.9
    fine = np.interp(np.arange(h), np.arange(0, h + 1, 4), np.append(r.random(h // 4), 0.5))
    rows *= (0.93 + fine * 0.14)[:, None]
    save('retegek.jpg', np.repeat(rows[::-1, None], 8, 1), 92)


def macro():
    """Három független, lágy foltminta: nagy színfoltok, vízcsíkok, zuzmó."""
    u, v = grid(256)
    layers = [fbm(u, v, 4, 4, 5, s, 0.55) for s in (41, 42, 43)]
    save('foltok.jpg', np.stack([np.clip((a - 0.5) * 2.1 + 0.5, 0, 1) for a in layers], -1), 88)


def wrapped(n, draw_all):
    """Rajzolás úgy, hogy ami a szélen kilóg, a túloldalon folytatódjon."""
    big = Image.new('RGB', (n * 3, n * 3))
    draw_all(ImageDraw.Draw(big))
    return big.crop((n, n, n * 2, n * 2))


def litter():
    """Avar: egymásra hullott levelek, ágak, köztük sötét föld."""
    n, s, r = 512, 2, np.random.default_rng(51)
    size = n * s
    tones = [(128, 88, 52), (104, 70, 44), (150, 104, 58), (92, 66, 46), (136, 112, 66), (116, 96, 50), (164, 126, 78), (98, 104, 54)]
    shapes = []
    for i in range(2600):
        depth = i / 2600
        x, y, a = r.random() * size, r.random() * size, r.random() * 6.283
        length, wide = (24 + r.random() * 34) * s / 2 * 1.2, 0.2 + r.random() * 0.16
        curl = (r.random() - 0.5) * 0.5
        pts = []
        for side in (1, -1):
            ts = np.linspace(0, 1, 8) if side == 1 else np.linspace(1, 0, 8)
            for t in ts:
                w = np.sin(np.pi * t ** 0.8) * wide * length * side
                along = (t - 0.5) * length
                pts.append((along, w + curl * along * along / length))
        cs, sn = np.cos(a), np.sin(a)
        pts = [(x + p * cs - q * sn, y + p * sn + q * cs) for p, q in pts]
        rib = [(x + p * cs - q * sn, y + p * sn + q * cs) for p, q in ((t * length, curl * t * t * length) for t in np.linspace(-0.5, 0.6, 7))]
        k = 0.5 + depth * 0.5 + (r.random() - 0.5) * 0.24
        tone = np.array(tones[r.integers(len(tones))]) * k
        shapes.append((pts, rib, tone, depth))

    def paint(color_of, rib_of):
        def run(d):
            d.rectangle((0, 0, size * 3, size * 3), fill=color_of(None, 0))
            for pts, rib, tone, depth in shapes:
                for ox in (0, 1, 2):
                    for oy in (0, 1, 2):
                        move = [(p[0] + ox * size, p[1] + oy * size) for p in pts]
                        d.polygon(move, fill=color_of(tone, depth))
                        d.line([(p[0] + ox * size, p[1] + oy * size) for p in rib], fill=rib_of(tone, depth), width=2)
        return np.asarray(wrapped(size, run).resize((n, n), Image.LANCZOS)) / 255
    color = paint(lambda t, d: (44, 32, 24) if t is None else tuple(int(c) for c in t),
                  lambda t, d: tuple(int(c * 0.66) for c in t))
    height = paint(lambda t, d: (20,) * 3 if t is None else (int(60 + d * 160),) * 3, lambda t, d: (int(48 + d * 160),) * 3)[..., 0]
    u, v = grid(n)
    height = height * 0.85 + fbm(u, v, 20, 20, 3, 52) * 0.15
    color *= (0.8 + fbm(u, v, 5, 5, 4, 53) * 0.4)[..., None]
    return color, height, 0.02, 0.88 - height * 0.12


def moss():
    """Moha: puha párnák, bennük apró szálak."""
    u, v = grid(512)
    f1, _, ident = cells((u + (fbm(u, v, 6, 6, 3, 61) - 0.5) * 0.1) % 1, v, 12, 12, 62)
    f2, _, _ = cells(u, (v + (fbm(u, v, 9, 9, 3, 63) - 0.5) * 0.08) % 1, 27, 27, 64)
    clump = np.clip(1 - f1 * 0.95, 0, 1) * 0.55 + np.clip(1 - f2, 0, 1) * 0.35
    fuzz = noise(u, v, 128, 128, 65) * 0.6 + noise(u, v, 70, 70, 66) * 0.4
    height = np.clip(clump * 0.8 + fuzz * 0.3 + fbm(u, v, 4, 4, 3, 67) * 0.3 - 0.2, 0, 1)
    t = np.clip(height * 1.5 - 0.35 + (fuzz - 0.5) * 0.9, 0, 1)
    color = mix(rgb(38, 56, 24), rgb(136, 168, 58), t)
    color = mix(color, rgb(158, 152, 72), smooth(0.55, 0.8, fbm(u, v, 5, 5, 4, 68)) * 0.55)
    color *= (0.88 + ident * 0.24)[..., None]
    return color, height, 0.03, np.full(u.shape, 0.95)


def mud():
    """Sár: sima, sötét, nedves foltokkal és beleragadt kavicsokkal."""
    u, v = grid(512)
    base = fbm(u, v, 4, 4, 6, 71)
    bend = (fbm(u, v, 24, 24, 3, 75) - 0.5) * 0.05
    f1, _, ident = cells((u + bend) % 1, (v - bend) % 1, 26, 26, 72)
    stone = smooth(0.4, 0.2, f1) * (ident > 0.9)
    ripple = fbm((u + base * 0.1) % 1, v, 10, 22, 3, 73)
    height = np.clip(base * 0.75 + ripple * 0.15 + stone * 0.22 + noise(u, v, 90, 90, 74) * 0.06, 0, 1)
    wet = smooth(0.5, 0.4, base)
    color = mix(rgb(112, 84, 58), rgb(64, 47, 35), wet)
    color = mix(color, rgb(132, 116, 100), stone * (0.4 + ident * 0.5))
    color *= (0.84 + ripple * 0.32)[..., None]
    return color, height, 0.022, 0.85 - wet * 0.5


def stone():
    """Kő: mállott, lépcsősen letöredezett lap, a mélyedésekben föld."""
    u, v = grid(512)
    wu, wv = (u + (fbm(u, v, 6, 6, 5, 81, 0.6) - 0.5) * 0.3) % 1, (v + (fbm(u, v, 6, 6, 5, 82, 0.6) - 0.5) * 0.3) % 1
    _, edge, ident = cells(wu, wv, 5, 4, 83)
    broad = fbm(u, v, 4, 4, 6, 87, 0.58)
    steps = np.floor(broad * 11) / 11 * 0.7 + broad * 0.3  # réteglapok szintvonalszerű lépcsői
    gap = (1 - smooth(0.0, 0.07, edge)) * smooth(0.42, 0.56, fbm(u, v, 5, 5, 3, 88))
    rough = fbm(u, v, 18, 18, 5, 85, 0.62)
    height = np.clip(0.5 + (steps - 0.5) * 1.1 + (ident - 0.5) * 0.12 + (rough - 0.5) * 0.35 - gap * 0.3, 0, 1)
    color = mix(rgb(138, 112, 100), rgb(204, 172, 150), np.clip(height * 0.8 + rough * 0.4 - 0.12, 0, 1))
    color = mix(color, rgb(154, 148, 142), smooth(0.48, 0.7, fbm(u, v, 5, 5, 4, 86)) * 0.75)
    color = mix(color, rgb(88, 70, 54), np.clip(gap * 0.7 + smooth(0.42, 0.28, height) * 0.7, 0, 1))
    color *= (0.78 + rough * 0.44)[..., None]
    return color, height, 0.04, 0.92 - height * 0.12


def trail():
    """Kitaposott, homokos ösvény kavicsokkal."""
    u, v = grid(512)
    base = fbm(u, v, 5, 5, 5, 91)
    f1, _, ident = cells(u, v, 30, 30, 92)
    bend = (fbm(u, v, 20, 20, 3, 95) - 0.5) * 0.07
    f2, _, ident2 = cells((u + bend) % 1, (v - bend) % 1, 15, 15, 93)
    peb = smooth(0.42, 0.2, f1) * (ident > 0.86)
    big = smooth(0.34, 0.24, f2) * (ident2 > 0.94)
    sand = noise(u, v, 128, 128, 94)
    height = np.clip(base * 0.55 + peb * 0.2 + big * 0.3 + sand * 0.035, 0, 1)
    color = mix(rgb(186, 142, 92), rgb(232, 196, 142), np.clip((base - 0.5) * 1.8 + 0.5 + (sand - 0.5) * 0.35, 0, 1))
    color = mix(color, mix(rgb(158, 122, 92), rgb(210, 178, 136), noise(u, v, 40, 40, 96)), peb * 0.6)
    color = mix(color, mix(rgb(150, 118, 94), rgb(196, 164, 130), noise(u, v, 30, 30, 97)), big * 0.7)
    return color, height, 0.022, np.full(u.shape, 0.9)


if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    rock()
    grain()
    strata()
    macro()
    for name, make in (('avar', litter), ('moha', moss), ('sar', mud), ('ko', stone), ('osveny', trail)):
        color, height, strength, rough = make()
        save(f'{name}-szin.jpg', color, 80)
        nx, ny = normal(height, strength)
        save(f'{name}-normal.jpg', np.stack([nx, ny, np.clip(rough, 0, 1)], -1), 78)
    total = sum(os.path.getsize(os.path.join(OUT, f)) for f in os.listdir(OUT))
    print(f'összesen {total / 1048576:.2f} MB')
