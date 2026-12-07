from PIL import Image
from pathlib import Path

src = Image.open("logo/Screenshot 2026-11-26 113721.png").convert("RGBA")
w, h = src.size
side = max(w, h)
canvas = Image.new("RGBA", (side, side), (0, 0, 0, 0))
canvas.alpha_composite(src, ((side - w) // 2, (side - h) // 2))

out = Path("apps/desktop/src-tauri/icons")
out.mkdir(parents=True, exist_ok=True)


def save_square(size, name):
    canvas.resize((size, size), Image.LANCZOS).save(out / name)


save_square(512, "icon.png")
save_square(256, "128x128@2x.png")
save_square(128, "128x128.png")
save_square(32, "32x32.png")

canvas.resize((256, 256), Image.LANCZOS).save(
    out / "icon.ico", format="ICO", sizes=[(16, 16), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)]
)

brand = Path("apps/desktop/public/brand")
brand.mkdir(parents=True, exist_ok=True)
canvas.resize((256, 256), Image.LANCZOS).save(brand / "inferno-icon.png")
print("icons generated")
