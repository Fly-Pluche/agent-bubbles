import { snowfall } from './snowfall.mjs';
import { sakuraRain } from './sakura-rain.mjs';
import { starlight } from './starlight.mjs';
import { starship } from './starship.mjs';
import { whaleFall } from './whale-fall.mjs';
import { tokyoRain } from './tokyo-rain.mjs';
import { kyotoAutumn } from './kyoto-autumn.mjs';
import { fireflyForest } from './firefly-forest.mjs';
import { liquidGlass } from './liquid-glass.mjs';
import { manageLayer } from '../layer.mjs';

const particles = {
  snowfall, 'sakura-rain': sakuraRain, starlight, starship,
  'whale-fall': whaleFall, 'tokyo-rain': tokyoRain, 'kyoto-autumn': kyotoAutumn,
  'firefly-forest': fireflyForest, 'liquid-glass': liquidGlass,
};

const FIREFLY_NODES = [
  { x: 9, y: 18, size: 4, dur: 9.4, delay: -1.6, dx: 24, dy: -22, tone: 'gold', path: 'a' },
  { x: 22, y: 74, size: 3.5, dur: 11.2, delay: -6.1, dx: -18, dy: -28, tone: 'emerald', path: 'b' },
  { x: 34, y: 28, size: 3, dur: 8.6, delay: -3.4, dx: 20, dy: 16, tone: 'emerald', path: 'c' },
  { x: 46, y: 82, size: 4.5, dur: 12.4, delay: -8.3, dx: -26, dy: -20, tone: 'gold', path: 'a' },
  { x: 58, y: 16, size: 3.5, dur: 10.2, delay: -4.8, dx: 18, dy: 24, tone: 'gold', path: 'b' },
  { x: 71, y: 64, size: 4, dur: 9.8, delay: -2.2, dx: -22, dy: -18, tone: 'emerald', path: 'c' },
  { x: 84, y: 24, size: 4.5, dur: 11.8, delay: -7.5, dx: -24, dy: 20, tone: 'gold', path: 'a' },
  { x: 91, y: 78, size: 3.5, dur: 10.6, delay: -5.2, dx: -16, dy: -26, tone: 'emerald', path: 'b' },
  { x: 15, y: 48, size: 3, dur: 12.8, delay: -9.4, dx: 26, dy: -14, tone: 'emerald', path: 'c' },
  { x: 64, y: 42, size: 4, dur: 8.9, delay: -0.9, dx: -20, dy: -24, tone: 'gold', path: 'a' },
  { x: 41, y: 56, size: 3, dur: 11.4, delay: -6.8, dx: 22, dy: 18, tone: 'gold', path: 'b' },
  { x: 78, y: 46, size: 3.5, dur: 9.2, delay: -3.9, dx: -18, dy: -22, tone: 'emerald', path: 'c' },
  { x: 27, y: 88, size: 4, dur: 13.2, delay: -10.1, dx: 20, dy: -30, tone: 'gold', path: 'a' },
  { x: 88, y: 54, size: 3, dur: 10.0, delay: -4.2, dx: -24, dy: 16, tone: 'emerald', path: 'b' },
];

export function mountBackdrop(ctx, config) {
  const { host, slots, doc, view } = ctx;
  const scene = particles[config.effect];
  const paint = scene?.paint ?? scene;
  if (config.ambient === 'none' && (!paint || !config.intensity)) return;
  const slot = slots.ensureSlot(host, 'backdrop', { layer: 'backdrop', prepend: true });
  slot.setAttribute('data-ab-ambient', config.ambient);
  slot.setAttribute('data-ab-backdrop-mode', ctx.mode || 'light');
  const viewport = host === doc.body || host === doc.documentElement;
  const wasStatic = !viewport && view.getComputedStyle?.(host)?.position === 'static';
  const prior = host.style.position;
  if (wasStatic) host.style.position = 'relative';
  slot.style.position = viewport ? 'fixed' : 'absolute';
  if (config.ambient === 'wallpaper' && config.wallpaper) {
    // Quoted CSS URL and CSSOM assignment keep each declaration isolated.
    const quoted = config.wallpaper.replace(/[\\"\r\n\f]/g, char => '\\' + char.charCodeAt(0).toString(16) + ' ');
    slot.style.setProperty('--ab-wallpaper', 'url("' + quoted + '")');
    slot.style.setProperty('--ab-wallpaper-dim', String(config.dim));
    slot.style.setProperty('--ab-wallpaper-blur', config.blur + 'px');
  }
  const off = manageLayer(ctx, slot, undefined, { respectQuiet: false, respectReducedMotion: false, respectZen: false });
  let offAmbientMotion;
  if (config.ambient === 'aurora' || config.ambient === 'fireflies') {
    const syncAmbient = () => {
      const s = ctx.signals.state;
      const paused = Boolean(!s.pageVisible || s.zen || s.reducedMotion || s.composerQuiet);
      slot.setAttribute('data-ab-ambient-paused', paused ? 'true' : 'false');
    };
    offAmbientMotion = ctx.signals.on('change', syncAmbient);
    syncAmbient();
  }
  let firefliesLayer;
  if (config.ambient === 'fireflies') {
    slot.querySelector('[data-ab-fireflies]')?.remove();
    firefliesLayer = doc.createElement('span');
    firefliesLayer.dataset.abManaged = 'true';
    firefliesLayer.dataset.abFireflies = 'ambient';
    for (const node of FIREFLY_NODES) {
      const fly = doc.createElement('i');
      fly.dataset.abTone = node.tone;
      fly.dataset.abPath = node.path;
      fly.style.left = node.x + '%';
      fly.style.top = node.y + '%';
      fly.style.setProperty('--ab-ff-size', node.size + 'px');
      fly.style.setProperty('--ab-ff-dur', node.dur + 's');
      fly.style.setProperty('--ab-ff-delay', node.delay + 's');
      fly.style.setProperty('--ab-ff-dx', node.dx + 'px');
      fly.style.setProperty('--ab-ff-dy', node.dy + 'px');
      firefliesLayer.append(fly);
    }
    slot.append(firefliesLayer);
  }
  let offParticles;
  if (paint && config.intensity > 0) {
    const wrapper = doc.createElement('span');
    wrapper.dataset.abManaged = 'true';
    wrapper.dataset.abParticles = config.effect;
    // Only built-in leaves contain artwork. No markup from a recipe is evaluated.
    // Keep the illustration with its particle layer so Zen and reduced motion hide both.
    if (scene.art && config.ambient === 'none') {
      const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 160">' + scene.art + '</svg>';
      wrapper.style.setProperty('--ab-vista', 'url("data:image/svg+xml,' + encodeURIComponent(svg) + '")');
      wrapper.dataset.abVista = 'true';
    }
    slot.append(wrapper);
    offParticles = manageLayer(ctx, wrapper, undefined, { respectQuiet: false });
    const count = Math.ceil(config.intensity * 54);
    for (let i = 0; i < count; i++) {
      const particle = doc.createElement('i');
      const duration = paint(particle);
      particle.style.left = Math.random() * 100 + '%';
      particle.style.setProperty('--ab-duration', duration + 's');
      particle.style.setProperty('--ab-delay', -Math.random() * duration + 's');
      particle.style.setProperty('--ab-drift', Math.round(Math.random() * 72 - 24) + 'px');
      particle.style.opacity = String((0.35 + Math.random() * 0.5) * (0.45 + config.intensity * 0.55));
      wrapper.append(particle);
    }
  }
  return () => {
    offAmbientMotion?.();
    offParticles?.();
    off();
    firefliesLayer?.remove();
    slots.removeSlot(host, 'backdrop');
    if (wasStatic && host.style.position === 'relative') host.style.position = prior;
  };
}
