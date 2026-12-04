export function snowfall(particle) {
  particle.style.setProperty('--ab-size', (2 + Math.random() * 3) + 'px');
  return 7 + Math.random() * 7;
}
