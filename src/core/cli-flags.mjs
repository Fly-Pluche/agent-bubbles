export const moduleFlags = {
  shape: 'surface.shape', border: 'surface.border', palette: 'surface.palette', 'color-source': 'surface.colorSource', accent: 'surface.accent',
  opacity: 'surface.opacity', 'user-opacity': 'surface.user.opacity', 'assistant-opacity': 'surface.assistant.opacity',
  'composer-opacity': 'surface.composer.opacity', blur: 'surface.blur', 'border-opacity': 'surface.borderOpacity',
  'composer-radius': 'surface.composer.radius', 'composer-min-height': 'surface.composer.minHeight',
  'composer-focus-glow': 'surface.composer.focusGlow',
  backdrop: 'backdrop.effect', ambient: 'backdrop.ambient', 'backdrop-intensity': 'backdrop.intensity', wallpaper: 'backdrop.wallpaper',
  'typing-fx': 'typingFx.effect', 'typing-anchor': 'typingFx.anchor', 'typing-intensity': 'typingFx.intensity',
  'typing-palette': 'typingFx.palette', 'typing-accent': 'typingFx.accent',
  tail: 'ornaments.tail', 'inner-fx': 'ornaments.innerFx', 'corner-charm': 'ornaments.cornerCharm', 'composer-top': 'ornaments.composerTop',
  'mascot-bind': 'mascot.bindMode', 'mascot-scale': 'mascot.scale', nameplate: 'mascot.nameplate',
  'assistant-placement': 'mascot.assistantPlacement', 'composer-placement': 'mascot.composerPlacement',
  'single-persona': 'mascot.singlePersona', 'quiet-on-dialog': 'policy.quietOnDialog',
  'dedupe-turn-mascot': 'policy.dedupeTurnMascot', scope: 'policy.scope',
  'mascot-motion': 'mascot.motion', restraint: 'policy.assistantRestraint',
};

// Shared by the CLI parser and Studio so copied commands use the same flag semantics.
export function optionsFromFlags(values) {
  const options = {};
  for (const [key, value] of Object.entries(values)) {
    if (key === 'mascot') {
      const enabled = ['on', 'true', 'off', 'false', 'none'].includes(value);
      options.mascot = { ...options.mascot, enabled: !['off', 'false', 'none'].includes(value),
        ...(!enabled && { assetPack: value }) };
    } else if (Object.hasOwn(moduleFlags, key)) {
      const parts = moduleFlags[key].split('.');
      const last = parts.pop();
      let group = options;
      for (const part of parts) group = group[part] ??= {};
      if (key === 'quiet-on-dialog' || key === 'dedupe-turn-mascot') {
        if (!['true', 'false'].includes(value)) throw new TypeError('--' + key + ' expects true or false');
        group[last] = value === 'true';
      } else group[last] = value;
    } else {
      const prop = key === 'preset' ? 'basePreset' : key.replace(/-([a-z])/g, (_, c) => c.toUpperCase());
      options[prop] = value;
    }
  }
  if (values.backdrop !== undefined) options.backdrop.forceEffect = true;
  if (values.wallpaper !== undefined) options.backdrop.ambient = 'wallpaper';
  if (values.accent !== undefined && values['color-source'] === undefined) options.surface.colorSource = 'custom';
  return options;
}

export function shellQuote(value, windows) {
  if (/^[a-zA-Z0-9_./:=+-]+$/.test(value)) return value;
  if (windows) {
    // PowerShell treats typographic quotes as delimiters too.
    if (/["“”„`$]/u.test(value)) return "'" + value.replace(/['‘’‚‛]/gu, "'$&") + "'";
    return '"' + value + '"';
  }
  if (value.includes('!')) return "'" + value.replaceAll("'", "'\\''") + "'";
  return '"' + value.replace(/["\\$`]/g, '\\$&') + '"';
}
