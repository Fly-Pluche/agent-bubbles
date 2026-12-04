export function sakuraRain(particle) {
  particle.style.setProperty('--ab-size', (4 + Math.random() * 5) + 'px');
  particle.style.setProperty('--ab-rotate', (80 + Math.random() * 140) + 'deg');
  return 10 + Math.random() * 8;
}
