import { snowfall } from './snowfall.mjs';
import { sakuraRain } from './sakura-rain.mjs';
import { starlight } from './starlight.mjs';
import { manageLayer } from '../layer.mjs';

const particles = { snowfall, 'sakura-rain': sakuraRain, starlight };

export function mountBackdrop(ctx, config) {
  const { host, slots, doc, view } = ctx;
  const paint = particles[config.effect];
  if (config.ambient === 'none' && (!paint || !config.intensity)) return;
  const slot = slots.ensureSlot(host, 'backdrop', { layer: 'backdrop', prepend: true });
  slot.setAttribute('data-ab-layer', 'backdrop');
  slot.setAttribute('data-ab-ambient', config.ambient);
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
  let offParticles;
  if (paint && config.intensity > 0) {
    const wrapper = doc.createElement('span');
    wrapper.dataset.abManaged = 'true';
    wrapper.dataset.abParticles = config.effect;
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
    offParticles?.();
    off();
    slots.removeSlot(host, 'backdrop');
    if (wasStatic && host.style.position === 'relative') host.style.position = prior;
  };
}
