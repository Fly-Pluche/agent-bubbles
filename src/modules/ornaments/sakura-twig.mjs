import { manageLayer } from '../layer.mjs';

export function mountSakuraTwig(ctx, layer) {
  const { doc } = ctx;
  for (let i = 0; i < 6; i++) {
    const petal = doc.createElement('i');
    petal.style.left = (i * 100 / 6) + '%';
    petal.style.animationDelay = -(i + Math.random()) + 's';
    petal.style.animationDuration = (5 + Math.random() * 3) + 's';
    layer.append(petal);
  }
  return manageLayer(ctx, layer);
}
