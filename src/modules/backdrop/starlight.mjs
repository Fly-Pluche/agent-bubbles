export function starlight(particle) {
  particle.style.setProperty('--ab-size', (1 + Math.random() * 3) + 'px');
  return 13 + Math.random() * 11;
}
