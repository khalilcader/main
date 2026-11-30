# WebP copies of the covers' full-size stills (desktop shows these; phones keep
# their -m.jpg copies). Run from the repo root after adding or changing a poster:
#   python3 .claude/skills/project-video/scripts/webp-stills.py
# Writes <poster>.webp beside every poster named in src/content/work/*.md
# (delete the old one along with its JPEG). Quality 90: about half the bytes, no
# visible difference (PSNR ~45 dB against the JPEG).
import glob, os, re
from PIL import Image

posters = set()
for md in glob.glob('src/content/work/*.md'):
    for m in re.finditer(r'^\s*poster:\s*(\S+\.jpe?g)', open(md).read(), re.M):
        posters.add('public/' + m.group(1))

for p in sorted(posters):
    w = re.sub(r'\.jpe?g$', '.webp', p)
    if not os.path.exists(p): continue
    if os.path.exists(w) and os.path.getmtime(w) >= os.path.getmtime(p): continue
    Image.open(p).save(w, quality=90, method=6)
    print(f'{w}: {os.path.getsize(p) // 1024} KB -> {os.path.getsize(w) // 1024} KB')

