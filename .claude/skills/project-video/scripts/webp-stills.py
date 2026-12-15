# WebP copies of the covers' full-size stills (desktop shows these; phones keep
# their -m.jpg copies). Run from the repo root after adding or changing a poster:
#   python3 .claude/skills/project-video/scripts/webp-stills.py
# Writes <poster>.webp beside every poster named in src/content/work/*.md
# (delete the old one along with its JPEG). Quality 90: about half the bytes, no
# visible difference (PSNR ~45 dB against the JPEG).
# Also <poster>-a.webp, 120 px wide: the cover's ambient glow (Cover.astro),
# drawn blurred 40px, where a bigger copy looks the same and costs 20x the bytes.
import glob, os, re
from PIL import Image

posters, ambient = set(), set()
for md in glob.glob('src/content/work/*.md'):
    found = [m.group(1) for m in re.finditer(r'^\s*poster:\s*(\S+\.jpe?g)', open(md).read(), re.M)]
    posters.update('public/' + f for f in found)
    if found: ambient.add('public/' + found[0])   # the glow uses the light poster

for p in sorted(posters):
    w = re.sub(r'\.jpe?g$', '.webp', p)
    if not os.path.exists(p): continue
    if os.path.exists(w) and os.path.getmtime(w) >= os.path.getmtime(p): continue
    Image.open(p).save(w, quality=90, method=6)
    print(f'{w}: {os.path.getsize(p) // 1024} KB -> {os.path.getsize(w) // 1024} KB')


for p in sorted(ambient):
    a = re.sub(r'\.jpe?g$', '-a.webp', p)
    if not os.path.exists(p): continue
    if os.path.exists(a) and os.path.getmtime(a) >= os.path.getmtime(p): continue
    im = Image.open(p).convert('RGB')
    im.resize((120, round(120 * im.height / im.width)), Image.LANCZOS).save(a, quality=80, method=6)
    print(f'{a}: {os.path.getsize(a) // 1024} KB')
