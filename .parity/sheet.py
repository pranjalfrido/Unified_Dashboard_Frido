import sys, os
from PIL import Image
# sheet.py DIR ID STATE WIDTH [CHUNK] [SCALE] -> DIR/_sheet/ID__STATE__WIDTH.png : page cut into columns of CHUNK px side by side
d, i, st, w = sys.argv[1], sys.argv[2], sys.argv[3], int(sys.argv[4])
chunk = int(sys.argv[5]) if len(sys.argv) > 5 else 1700
sc = float(sys.argv[6]) if len(sys.argv) > 6 else 1.0
p = f'{d}/{i}__{w}__{st}.png'
if not os.path.exists(p): sys.exit(1)
im = Image.open(p).convert('RGB')
n = max(1, -(-im.height // chunk))
n = min(n, 6)
out = Image.new('RGB', (n * im.width + 8 * (n - 1), min(chunk, im.height)), (190, 190, 190))
for k in range(n):
    out.paste(im.crop((0, k * chunk, im.width, min(im.height, (k + 1) * chunk))), (k * (im.width + 8), 0))
if sc != 1.0: out = out.resize((int(out.width * sc), int(out.height * sc)), Image.LANCZOS)
os.makedirs(f'{d}/_sheet', exist_ok=True)
out.save(f'{d}/_sheet/{i}__{st}__{w}.png')
print(out.size, im.size)
