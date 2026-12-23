import sys
from PIL import Image, ImageChops
a, b = (Image.open(p).convert('RGB') for p in sys.argv[1:3])
if a.size != b.size: print('999 size', a.size, b.size); sys.exit()
d = ImageChops.difference(a, b).convert('L'); h = d.histogram(); n = sum(h)
print(round(sum(i * v for i, v in enumerate(h)) / n, 3), f'{sum(h[25:]) / n * 100:.2f}%')
