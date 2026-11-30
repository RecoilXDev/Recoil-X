"""Generate native launcher assets from the approved RECOIL X coastal icon.
Source is a compact resized copy of the approved artwork, not a replacement design.
"""
from pathlib import Path
from hashlib import sha256
from collections import deque
from PIL import Image
root = Path(__file__).resolve().parent
source = root / "coastal-icon.webp"
assert sha256(source.read_bytes()).hexdigest() == "60bd90b6a8774557e81003e2beca5b833341377c8560fb3bf1a0f4fcb0a5c4c6", "Icon source checksum mismatch"
im = Image.open(source).convert("RGBA")
assert im.size == (160, 160)
pixels = im.load()
q = deque([(0,0),(159,0),(0,159),(159,159)])
seen = set()
while q:
    x,y = q.popleft()
    if not (0 <= x < 160 and 0 <= y < 160) or (x,y) in seen:
        continue
    seen.add((x,y))
    r,g,b,a = pixels[x,y]
    if max(r,g,b) >= 36:
        continue
    pixels[x,y] = (r,g,b,0)
    q.extend([(x-1,y),(x+1,y),(x,y-1),(x,y+1)])
resample = Image.Resampling.LANCZOS
sizes = [16,24,32,48,64,128,256]
ico = root / "windows" / "RecoilX.ico"
im.resize((256,256),resample).save(ico,sizes=[(s,s) for s in sizes])
with Image.open(ico) as check:
    assert set(check.ico.sizes()) == {(s,s) for s in sizes}
for density,size in [("mdpi",48),("hdpi",72),("xhdpi",96),("xxhdpi",144),("xxxhdpi",192)]:
    p = root / "android/app/src/main/res" / ("mipmap-"+density) / "recoil_icon.png"
    p.parent.mkdir(parents=True,exist_ok=True)
    im.resize((size,size),resample).save(p,optimize=True)
    with Image.open(p) as check:
        assert check.size == (size,size) and check.mode == "RGBA"
print("Native app icons generated from approved artwork.")
