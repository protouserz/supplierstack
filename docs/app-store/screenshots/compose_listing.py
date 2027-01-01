#!/usr/bin/env python3
"""Compose 1600x900 Shopify App Store listing screenshots for SupplierStack."""

from __future__ import annotations

from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = Path(__file__).resolve().parent
W, H = 1600, 900
NAVY = (6, 12, 26)
ELSE = (11, 24, 48)
WHITE = (255, 255, 255)
MUTED = (188, 200, 218)
CHIP = (223, 232, 244)

FONT_BOLD = "/System/Library/Fonts/Supplemental/Arial Bold.ttf"
FONT_REG = "/System/Library/Fonts/Supplemental/Arial.ttf"

SHOTS = [
    (
        "raw-home.png",
        "01-dashboard-1600x900.png",
        "Turn supplier catalogs into live Shopify products",
        "Import, review and sync supplier catalogs with a dry-run diff before anything changes.",
        ["15 file formats", "Diff preview", "Scheduled feeds"],
    ),
    (
        "raw-setup.png",
        "02-setup-1600x900.png",
        "Pet, medical & sports presets included",
        "Start from a category template, then fine-tune variant axes, pricing and attributes.",
        ["Category presets", "Variant axes", "Pricing rules"],
    ),
    (
        "raw-suppliers-1600x900.png",
        "03-suppliers-1600x900.png",
        "Connect supplier feeds on a schedule",
        "Point SupplierStack at a feed URL and pick the sync policy for price and stock.",
        ["Feed URLs", "Sync policies", "SSRF-safe fetch"],
    ),
    (
        "raw-import.png",
        "04-import-1600x900.png",
        "Import any supplier file",
        "CSV, XLSX, XML, JSON, X12 832/846/888, EDIFACT PRICAT and more are auto-detected.",
        ["Auto format detection", "Field mapping", "Validation warnings"],
    ),
    (
        "raw-imports.png",
        "05-history-1600x900.png",
        "Every import, tracked and retryable",
        "See full import history, download error reports and retry failed rows in one click.",
        ["Import history", "Error reports", "One-click retry"],
    ),
]


def font(path: str, size: int) -> ImageFont.FreeTypeFont:
    return ImageFont.truetype(path, size=size)


def wrap(draw: ImageDraw.ImageDraw, text: str, fnt: ImageFont.FreeTypeFont, max_w: int) -> list[str]:
    words = text.split()
    lines: list[str] = []
    cur = ""
    for word in words:
        trial = f"{cur} {word}".strip()
        if draw.textlength(trial, font=fnt) <= max_w or not cur:
            cur = trial
        else:
            lines.append(cur)
            cur = word
    if cur:
        lines.append(cur)
    return lines


def background() -> Image.Image:
    img = Image.new("RGB", (W, H), NAVY)
    d = ImageDraw.Draw(img)
    for y in range(H):
        t = y / (H - 1)
        d.line(
            [(0, y), (W, y)],
            fill=(
                int(NAVY[0] + (ELSE[0] - NAVY[0]) * t),
                int(NAVY[1] + (ELSE[1] - NAVY[1]) * t),
                int(NAVY[2] + (ELSE[2] - NAVY[2]) * t),
            ),
        )
    glow = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    gd = ImageDraw.Draw(glow)
    gd.ellipse([-260, -280, 720, 480], fill=(99, 102, 241, 70))
    gd.ellipse([1040, 420, 1900, 1160], fill=(14, 165, 233, 64))
    glow = glow.filter(ImageFilter.GaussianBlur(140))
    img.paste(glow, (0, 0), glow)
    return img


def draw_logo(img: Image.Image, x: int, y: int, size: int = 46) -> None:
    logo = Image.new("RGBA", (size * 4, size * 4), (0, 0, 0, 0))
    ld = ImageDraw.Draw(logo)
    s = size * 4
    for yy in range(s):
        for xx in range(s):
            t = (xx + yy) / (2 * (s - 1))
            ld.point(
                (xx, yy),
                fill=(
                    int(99 + (14 - 99) * t),
                    int(102 + (165 - 102) * t),
                    int(241 + (233 - 241) * t),
                    255,
                ),
            )
    mask = Image.new("L", (s, s), 0)
    ImageDraw.Draw(mask).rounded_rectangle([0, 0, s - 1, s - 1], radius=int(s * 9 / 32), fill=255)
    logo.putalpha(mask)
    ld = ImageDraw.Draw(logo)
    k = s / 32.0
    gs = 1.85
    cx, cy = 16, 16.1

    def T(px: float, py: float) -> tuple[float, float]:
        return ((cx + (px - cx) * gs) * k, (cy + (py - cy) * gs) * k)

    ld.polygon([T(9, 12.2), T(16, 8), T(23, 12.2), T(16, 16.4)], fill=(255, 255, 255, 255))
    lw = int(2.0 * gs * k * 0.92)

    def stroke(points: list[tuple[float, float]], alpha: int) -> None:
        pts = [T(*p) for p in points]
        ld.line(pts, fill=(255, 255, 255, alpha), width=lw, joint="curve")
        r = lw / 2
        for p in pts:
            ld.ellipse([p[0] - r, p[1] - r, p[0] + r, p[1] + r], fill=(255, 255, 255, alpha))

    stroke([(9, 16.3), (16, 20.5), (23, 16.3)], 200)
    stroke([(9, 20.2), (16, 24.2), (23, 20.2)], 120)
    logo = logo.resize((size, size), Image.LANCZOS)
    img.paste(logo, (x, y), logo)


def draw_check(d: ImageDraw.ImageDraw, cx: int, cy: int) -> None:
    d.ellipse([cx - 12, cy - 12, cx + 12, cy + 12], fill=(99, 102, 241, 255))
    d.line([(cx - 5, cy), (cx - 1, cy + 5), (cx + 6, cy - 5)], fill=(255, 255, 255, 255), width=3, joint="curve")


def compose(raw_path: Path, out_path: Path, headline: str, body: str, chips: list[str]) -> None:
    img = background()
    d = ImageDraw.Draw(img)

    # Left column copy
    x0 = 88
    draw_logo(img, x0, 74, 44)
    d.text((x0 + 58, 84), "SupplierStack", font=font(FONT_BOLD, 26), fill=WHITE)

    hfont = font(FONT_BOLD, 56)
    y = 190
    for line in wrap(d, headline, hfont, 470):
        d.text((x0, y), line, font=hfont, fill=WHITE)
        y += 66

    y += 22
    bfont = font(FONT_REG, 23)
    for line in wrap(d, body, bfont, 460):
        d.text((x0, y), line, font=bfont, fill=MUTED)
        y += 33

    y += 28
    cfont = font(FONT_BOLD, 19)
    for chip_item in chips:
        draw_check(d, x0 + 13, y + 13)
        d.text((x0 + 38, y), chip_item, font=cfont, fill=CHIP)
        y += 44

    d.text(
        (x0, H - 74),
        "Free on the Shopify App Store",
        font=font(FONT_BOLD, 18),
        fill=(140, 156, 180),
    )

    # Right: app screenshot card
    shot = Image.open(raw_path).convert("RGB")
    card_w = 1000
    card_h = int(round(card_w * 9 / 16))
    card_x, card_y = 596, (H - card_h) // 2
    shot = shot.resize((card_w, card_h), Image.LANCZOS)

    radius = 22
    card_mask = Image.new("L", (card_w, card_h), 0)
    ImageDraw.Draw(card_mask).rounded_rectangle([0, 0, card_w - 1, card_h - 1], radius=radius, fill=255)

    shadow = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    ImageDraw.Draw(shadow).rounded_rectangle(
        [card_x - 6, card_y + 18, card_x + card_w + 6, card_y + card_h + 30],
        radius=radius + 6,
        fill=(0, 0, 0, 170),
    )
    shadow = shadow.filter(ImageFilter.GaussianBlur(38))
    img.paste(shadow, (0, 0), shadow)

    img.paste(shot, (card_x, card_y), card_mask)
    d2 = ImageDraw.Draw(img)
    d2.rounded_rectangle(
        [card_x - 1, card_y - 1, card_x + card_w, card_y + card_h],
        radius=radius + 1,
        outline=(255, 255, 255),
        width=2,
    )

    img.save(out_path, optimize=True)
    print("wrote", out_path.name, out_path.stat().st_size)


def main() -> None:
    for raw, out, headline, body, chips in SHOTS:
        raw_file = ROOT / raw.replace("raw-suppliers-1600x900.png", "raw-suppliers.png")
        compose(raw_file, ROOT / out, headline, body, chips)


if __name__ == "__main__":
    main()
