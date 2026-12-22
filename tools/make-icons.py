"""Рисует иконки расширения: python3 tools/make-icons.py  (нужен Pillow)."""
from PIL import Image, ImageDraw, ImageFont
import os

FONT = next(p for p in (
    "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
    "C:/Windows/Fonts/arialbd.ttf",
    "/System/Library/Fonts/Supplemental/Arial Bold.ttf",
) if os.path.exists(p))
S = 1024  # рисуем крупно и уменьшаем — получается гладко


def lerp(a, b, t):
    return tuple(int(a[i] + (b[i] - a[i]) * t) for i in range(3))


def draw():
    img = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    # фон: скруглённый квадрат с вертикальным градиентом
    bg = Image.new("RGBA", (S, S))
    px = bg.load()
    top, bot = (73, 117, 255), (33, 66, 196)
    for y in range(S):
        c = lerp(top, bot, y / (S - 1)) + (255,)
        for x in range(S):
            px[x, y] = c
    mask = Image.new("L", (S, S), 0)
    ImageDraw.Draw(mask).rounded_rectangle((24, 24, S - 24, S - 24), radius=230, fill=255)
    img.paste(bg, (0, 0), mask)
    d = ImageDraw.Draw(img)
    # буквы «Аб»
    f = ImageFont.truetype(FONT, 560)
    text = "Аб"
    w = d.textlength(text, font=f)
    d.text(((S - w) / 2 - 20, 150), text, font=f, fill=(255, 255, 255, 255))
    # волнистая «красная» линия под словом, как у ошибки
    import math
    pts = [(150 + i * 6, 760 + 26 * math.sin(i / 4.2)) for i in range(int((S - 300) / 6))]
    d.line(pts, fill=(255, 107, 107, 255), width=34, joint="curve")
    # зелёный значок-галочка
    cx, cy, r = 800, 800, 190
    d.ellipse((cx - r - 22, cy - r - 22, cx + r + 22, cy + r + 22), fill=(255, 255, 255, 255))
    d.ellipse((cx - r, cy - r, cx + r, cy + r), fill=(34, 160, 84, 255))
    d.line([(cx - 95, cy + 5), (cx - 25, cy + 78), (cx + 100, cy - 75)], fill=(255, 255, 255, 255), width=46, joint="curve")
    for x, y in [(cx - 95, cy + 5), (cx - 25, cy + 78), (cx + 100, cy - 75)]:
        d.ellipse((x - 23, y - 23, x + 23, y + 23), fill=(255, 255, 255, 255))
    return img


os.makedirs("icons", exist_ok=True)
big = draw()
for size in (16, 32, 48, 96, 128):
    big.resize((size, size), Image.LANCZOS).save(f"icons/icon-{size}.png")
print("готово: icons/icon-{16,32,48,96,128}.png")
