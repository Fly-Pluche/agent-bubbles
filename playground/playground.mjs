import { createBubbleEngine } from '/src/core/engine.mjs';
import { normalizeRecipe } from '/src/core/recipe.mjs';
import { REGISTRY } from '/src/core/registry.mjs';
import { BUILTIN_PRESETS } from '/src/presets/index.mjs';
import { BUILTIN_MODEL_BINDINGS, EXTRA_MODEL_BINDINGS, matchModel, validModelId, modelPattern } from '/src/modules/mascot/matcher.mjs';
import { browserBuiltinAvatars } from '/src/modules/mascot/builtin-assets.mjs';
import { renderChibiSvg } from '/src/personas/chibi-svg.mjs';
import { resolveAvatarAsset } from '/src/personas/assets.mjs';
import { commandFor, sameValues } from './command.mjs';
import { I18N } from '/playground/i18n.mjs';

const $ = id => document.getElementById(id);
const states = ['idle', 'thinking', 'done', 'error'];
const controls = [];
const panelRefs = [];
const nestedRefs = [];
const roleLegends = [];
const formLabels = [];
const LANG_KEY = 'agent-bubbles.studio.lang';
let lang = (() => {
  try {
    const saved = localStorage.getItem(LANG_KEY);
    if (saved === 'zh' || saved === 'en') return saved;
  } catch {}
  return navigator.language?.toLowerCase().startsWith('zh') ? 'zh' : 'en';
})();
const dict = () => I18N[lang] || I18N.en;
function human(value) {
  return dict().options[value] || (value.charAt(0).toUpperCase() + value.slice(1).replaceAll('-', ' '));
}
const materials = {
  'qq-chibi': ['#e8e0ff', '#ab9bea', '#6953b1', '#fff6fe'],
  'winter-snow': ['#dcecf6', '#a6c7db', '#6594af', '#f7fcff'],
  'sakura-breeze': ['#f8e4e8', '#f4c9d2', '#bf828b', '#fff4e9'],
  'cyber-neon': ['#26213e', '#9156ca', '#44f6e7', '#292844'],
  'pixel-retro': ['#d7ddc9', '#a9b59a', '#424e38', '#eaf0de'],
  'paper-journal': ['#efe6d6', '#e4d3b2', '#a18c6a', '#fff6e4'],
  'imessage': ['#e1eaf8', '#4984cd', '#7195c6', '#fff'],
};
function el(tag, text, cls) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (cls) node.className = cls;
  return node;
}
function button(text, handler) {
  const node = el('button', text);
  node.type = 'button';
  node.addEventListener('click', handler);
  return node;
}
function fillSelect(node, entries) {
  const prev = node.value;
  node.replaceChildren(...entries.map(item => {
    const [id, name] = Array.isArray(item) ? item : [item, human(item)];
    return new Option(name, id);
  }));
  if (prev) node.value = prev;
}
function notify(text) { $('notice').textContent = text; }
function patchAt(path, value) {
  return path.split('.').reverse().reduce((child, key) => ({ [key]: child }), value);
}
function at(object, path) {
  return path.split('.').reduce((v, key) => v?.[key], object);
}
function panel(id) {
  const node = el('details', undefined, 'panel');
  node.id = 'panel-' + id;
  node.open = id === 'surface';
  const heading = el('summary');
  const caption = el('span');
  const titleEl = el('b', dict().panels[id][0]);
  const subEl = el('small', dict().panels[id][1]);
  caption.append(titleEl, subEl);
  heading.append(caption);
  const fields = el('div', undefined, 'panel-fields');
  node.append(heading, fields);
  $('sections').append(node);
  panelRefs.push({ id, titleEl, subEl });
  return fields;
}
function nested(parent, key) {
  const wrapper = el('details', undefined, 'nested');
  const summaryEl = el('summary', dict().nested[key]);
  const fields = el('div', undefined, 'nested-fields');
  wrapper.append(summaryEl, fields);
  parent.append(wrapper);
  nestedRefs.push({ key, summaryEl });
  return fields;
}

const builtinAvatars = browserBuiltinAvatars();

function studioPreset(basePreset, mode = 'light', persona = 'gemini', status = 'idle') {
  return normalizeRecipe({ basePreset, mode, persona, status, policy: { scope: 'bubbles+composer' } });
}
const engine = createBubbleEngine($('chat'), studioPreset('qq-chibi')).mount();
let recipe = engine.getRecipe();
let editingModel = 'gemini';
let modelSignature = '';
let avatarState = 'default';
let generation = 0;
let studioInfo = { cliPath: 'bin/cli.mjs', savedRecipePath: null, hasSavedFile: false };
const fileRequests = new Map();
const swatchButtons = new Map();
const svgCache = new Map();

function commit(patch) {
  engine.applyRecipe(patch);
  recipe = engine.getRecipe();
  studioInfo.hasSavedFile = false;
  refresh();
}
function pickPreset(id) {
  generation++;
  editingModel = BUILTIN_MODEL_BINDINGS.some(m => m.id === recipe.persona) ? recipe.persona : 'gemini';
  commit({ recipe: studioPreset(id, recipe.mode, editingModel, recipe.status) });
  notify('');
}
for (const id of Object.keys(materials)) {
  if (!Object.hasOwn(BUILTIN_PRESETS, id)) continue;
  const swatch = el('span', undefined, 'swatch');
  swatch.setAttribute('aria-hidden', 'true');
  for (const [i, prop] of ['--ground', '--swatch', '--edge', '--reply'].entries()) swatch.style.setProperty(prop, materials[id][i]);
  if (id === 'pixel-retro' || id === 'cyber-neon') swatch.style.setProperty('--curve', '0');
  if (id === 'paper-journal') swatch.style.setProperty('--stroke', 'dashed');
  const select = button('', () => pickPreset(id));
  select.className = 'preset';
  select.append(swatch, el('span', human(id)));
  swatchButtons.set(id, select);
  $('preset-strip').append(select);
}

function control(parent, labelKey, path, type, spec = {}) {
  const row = el('label', undefined, 'control' + (type === 'range' ? ' range' : ''));
  const node = el(type === 'select' ? 'select' : 'input');
  node.id = path.replaceAll('.', '-');
  const output = el('output');
  const labelEl = el('span', dict().labels[labelKey] || labelKey);
  row.append(labelEl);
  if (type === 'select') fillSelect(node, spec.options || []);
  else node.type = type;
  if (type === 'range') {
    Object.assign(node, { min: spec.min ?? 0, max: spec.max ?? 1, step: spec.step ?? .01 });
    output.htmlFor = node.id;
    row.append(output);
  }
  row.append(node);
  parent.append(row);
  node.addEventListener(type === 'range' || type === 'color' ? 'input' : 'change', () => {
    const value = type === 'range' ? Number(node.value) : type === 'checkbox' ? node.checked : node.value;
    commit(spec.patch ? spec.patch(value) : patchAt(path, value));
  });
  controls.push({ path, type, node, row, output, labelEl, labelKey, ...spec });
  return node;
}
const select = (parent, name, path, options, spec) => control(parent, name, path, 'select', { options, ...spec });
const range = (parent, name, path, spec) => control(parent, name, path, 'range', spec);
const percent = value => Math.round(value * 100) + '%';
const px = value => value + ' px';
const formatScale = value => Number(value).toFixed(2) + '×';
const surface = panel('surface');
select(surface, 'shape', 'surface.shape', REGISTRY.surfaces.shape);
select(surface, 'border', 'surface.border', REGISTRY.surfaces.border);
select(surface, 'palette', 'surface.palette', REGISTRY.surfaces.palette);
select(surface, 'colorSource', 'surface.colorSource', REGISTRY.surfaces.colorSource);
control(surface, 'customColor', 'surface.accent', 'color', { visible: r => r.surface.colorSource === 'custom' });
range(surface, 'surfaceOpacity', 'surface.opacity', { format: percent });
range(surface, 'glassBlur', 'surface.blur', { max: 20, step: 1, format: px });
range(surface, 'borderOpacity', 'surface.borderOpacity', { format: percent });

const overrides = nested(surface, 'overrides');
for (const role of ['user', 'assistant']) {
  const fields = el('fieldset', undefined, 'role-group');
  const legend = el('legend', human(role));
  roleLegends.push({ role, legend });
  fields.append(legend);
  overrides.append(fields);
  select(fields, 'colorSource', 'surface.' + role + '.colorSource', ['inherit', ...REGISTRY.surfaces.colorSource], {
    get: r => r.surface[role].colorSource ?? 'inherit',
    patch: value => ({ surface: { [role]: { colorSource: value === 'inherit' ? null : value,
      accent: value === 'custom' ? recipe.surface[role].accent ?? recipe.surface.accent : null } } }),
  });
  control(fields, 'customColor', 'surface.' + role + '.accent', 'color', {
    get: r => r.surface[role].accent ?? r.surface.accent,
    visible: r => r.surface[role].colorSource === 'custom',
  });
  for (const [field, labelKey, format] of [['opacity', 'overrideOpacity', percent], ['blur', 'overrideBlur', px]]) {
    const path = 'surface.' + role + '.' + field;
    const applied = r => r.surface[role]?.[field] != null;
    control(fields, labelKey, path + 'Enabled', 'checkbox', {
      get: applied, patch: enabled => patchAt(path, enabled ? recipe.surface[field] : null),
    });
    range(fields, field, path, {
      visible: applied, format, ...(field === 'blur' ? { max: 24, step: 1 } : {}),
    });
  }
}

const composerPanel = panel('composer');
control(composerPanel, 'styleComposer', 'composerEnabled', 'checkbox', {
  get: r => r.policy.scope !== 'bubbles-only',
  patch: enabled => ({ policy: { scope: enabled ? 'bubbles+composer' : 'bubbles-only' } }),
});
select(composerPanel, 'shape', 'surface.composer.shape', ['inherit', ...REGISTRY.surfaces.shape], {
  get: r => r.surface.composer.shape ?? 'inherit',
  patch: value => ({ surface: { composer: { shape: value === 'inherit' ? null : value } } }),
});
select(composerPanel, 'border', 'surface.composer.border', ['inherit', ...REGISTRY.surfaces.border], {
  get: r => r.surface.composer.border ?? 'inherit',
  patch: value => ({ surface: { composer: { border: value === 'inherit' ? null : value } } }),
});
select(composerPanel, 'palette', 'surface.composer.palette', ['inherit', ...REGISTRY.surfaces.palette], {
  get: r => r.surface.composer.palette ?? 'inherit',
  patch: value => ({ surface: { composer: { palette: value === 'inherit' ? null : value } } }),
});
select(composerPanel, 'colorSource', 'surface.composer.colorSource', ['inherit', ...REGISTRY.surfaces.colorSource], {
  get: r => r.surface.composer.colorSource ?? 'inherit',
  patch: value => ({ surface: { composer: { colorSource: value === 'inherit' ? null : value,
    accent: value === 'custom' ? recipe.surface.composer.accent ?? recipe.surface.accent : null } } }),
});
control(composerPanel, 'customColor', 'surface.composer.accent', 'color', {
  get: r => r.surface.composer.accent ?? r.surface.accent,
  visible: r => r.surface.composer.colorSource === 'custom',
});
range(composerPanel, 'surfaceOpacity', 'surface.composer.opacity', {
  get: r => r.surface.composer.opacity ?? r.surface.opacity,
  format: percent,
});
range(composerPanel, 'glassBlur', 'surface.composer.blur', {
  get: r => r.surface.composer.blur ?? r.surface.blur,
  max: 24, step: 1, format: px,
});
range(composerPanel, 'borderOpacity', 'surface.composer.borderOpacity', {
  get: r => r.surface.composer.borderOpacity ?? r.surface.borderOpacity,
  format: percent,
});
range(composerPanel, 'focusGlow', 'surface.composer.focusGlow', {
  get: r => r.surface.composer.focusGlow ?? 0.25,
  format: percent,
});
control(composerPanel, 'overrideRadius', 'surface.composer.radiusEnabled', 'checkbox', {
  get: r => r.surface.composer.radius != null,
  patch: enabled => ({ surface: { composer: { radius: enabled ? 18 : null } } }),
});
range(composerPanel, 'radius', 'surface.composer.radius', {
  visible: r => r.surface.composer.radius != null,
  min: 0, max: 36, step: 1, format: px,
});
control(composerPanel, 'overrideMinHeight', 'surface.composer.minHeightEnabled', 'checkbox', {
  get: r => r.surface.composer.minHeight != null,
  patch: enabled => ({ surface: { composer: { minHeight: enabled ? 72 : null } } }),
});
range(composerPanel, 'minHeight', 'surface.composer.minHeight', {
  visible: r => r.surface.composer.minHeight != null,
  min: 40, max: 180, step: 1, format: px,
});
select(composerPanel, 'composerTop', 'ornaments.composerTop', REGISTRY.ornaments.composerTop);
select(composerPanel, 'composerPlacement', 'mascot.composerPlacement', REGISTRY.mascot.composerPlacement);
const resetComposerBtn = button(dict().labels.resetComposer, () => {
  commit({ surface: { composer: { shape: null, border: null, palette: null, colorSource: null, accent: null,
    opacity: null, blur: null, borderOpacity: null, radius: null, minHeight: null, focusGlow: null } } });
});
composerPanel.append(resetComposerBtn);

const backdrop = panel('backdrop');
select(backdrop, 'particles', 'backdrop.effect', REGISTRY.backdrops, {
  patch: effect => ({ backdrop: { effect, forceEffect: effect !== 'none' } }),
});
range(backdrop, 'intensity', 'backdrop.intensity', { format: percent });
select(backdrop, 'ambientLayer', 'backdrop.ambient', REGISTRY.ambient);
const wallpaperShown = r => r.backdrop.ambient === 'wallpaper';
const imageTypes = ['image/png', 'image/webp', 'image/gif', 'image/svg+xml'];
const wallpaperTypes = [...imageTypes, 'image/jpeg', 'image/avif'];
function acceptDrop(node, action) {
  node.addEventListener('dragover', event => { event.preventDefault(); node.classList.add('over'); });
  node.addEventListener('dragleave', () => node.classList.remove('over'));
  node.addEventListener('drop', event => {
    event.preventDefault();
    node.classList.remove('over');
    if (event.dataTransfer.files[0]) action(event.dataTransfer.files[0]);
  });
}
function upload(parent, caption, action, allowed) {
  const label = el('label', caption, 'drop');
  const input = el('input', undefined, 'sr');
  input.type = 'file';
  input.accept = allowed.join(',');
  input.addEventListener('change', () => {
    if (input.files[0]) action(input.files[0]);
    input.value = '';
  });
  acceptDrop(label, action);
  label.append(input);
  parent.append(label);
  return label;
}
async function readImage(file, key, allowed, onload) {
  const ticket = Symbol();
  const started = generation;
  fileRequests.set(key, ticket);
  try {
    if (!allowed.includes(file.type)) throw new Error(dict().unsupportedFormat);
    const data = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(new Error(dict().fileReadError));
      reader.readAsDataURL(file);
    });
    const image = new Image();
    image.src = data;
    await image.decode();
    if (started !== generation || fileRequests.get(key) !== ticket) return;
    onload(data);
    notify(dict().loadedFile(file.name));
  } catch (error) {
    if (started === generation && fileRequests.get(key) === ticket) notify(dict().uploadFailed(error.message));
  } finally {
    if (fileRequests.get(key) === ticket) fileRequests.delete(key);
  }
}
const wallpaper = upload(backdrop, '', file => {
  readImage(file, 'wallpaper', wallpaperTypes, data => commit({ backdrop: { ambient: 'wallpaper', wallpaper: data } }));
}, wallpaperTypes);
const wallpaperCaption = el('span', dict().labels.chooseWallpaper);
wallpaper.append(wallpaperCaption);
range(backdrop, 'wallpaperDim', 'backdrop.dim', { max: .9, format: percent, visible: wallpaperShown });
range(backdrop, 'wallpaperBlur', 'backdrop.blur', { max: 24, step: 1, format: px, visible: wallpaperShown });
control(backdrop, 'respectHostSnow', 'backdrop.respectHostNative', 'checkbox');

const typing = panel('typing');
select(typing, 'effect', 'typingFx.effect', REGISTRY.typingFx);
select(typing, 'anchor', 'typingFx.anchor', REGISTRY.anchors);
range(typing, 'intensity', 'typingFx.intensity', { format: percent });
select(typing, 'fxPalette', 'typingFx.palette', REGISTRY.palettes);
control(typing, 'customFxColor', 'typingFx.accent', 'color', { visible: r => r.typingFx.palette === 'custom' });

const ornaments = panel('ornaments');
for (const id of ['tail', 'innerFx', 'cornerCharm', 'composerTop']) {
  select(ornaments, id, 'ornaments.' + id, REGISTRY.ornaments[id]);
}

const mascot = panel('mascot');
control(mascot, 'showMascots', 'mascot.enabled', 'checkbox');
select(mascot, 'binding', 'mascot.bindMode', REGISTRY.mascot.bindMode);
const singleChoice = select(mascot, 'singleMascot', 'mascot.singlePersona', [], { visible: r => r.mascot.bindMode === 'single' });
select(mascot, 'characterPack', 'mascot.assetPack', REGISTRY.mascot.assetPack);
select(mascot, 'assistantPlacement', 'mascot.assistantPlacement', REGISTRY.mascot.assistantPlacement);
select(mascot, 'composerPlacement', 'mascot.composerPlacement', REGISTRY.mascot.composerPlacement);
range(mascot, 'mascotScale', 'mascot.scale', { min: .6, max: 1.5, step: .05, format: formatScale });
select(mascot, 'nameplate', 'mascot.nameplate', REGISTRY.mascot.nameplate);
select(mascot, 'motion', 'mascot.motion', REGISTRY.mascot.motion);

const modelGrid = el('div', undefined, 'model-grid');
modelGrid.setAttribute('role', 'group');
modelGrid.setAttribute('aria-label', 'Model portraits');
mascot.append(modelGrid);
const slotLabel = el('label', undefined, 'asset-state');
const slotLabelText = el('span', dict().labels.portraitSlot);
const slotSelect = el('select');
fillSelect(slotSelect, [['default', dict().options.allStates], ...states]);
slotSelect.addEventListener('change', () => { avatarState = slotSelect.value; refresh(); });
slotLabel.append(slotLabelText, slotSelect);
mascot.append(slotLabel);
function modelList() {
  const ids = new Set([...BUILTIN_MODEL_BINDINGS, ...recipe.mascot.modelBindings].map(m => m.id));
  return [...ids].map(id => matchModel(id, recipe.mascot.modelBindings));
}
function uploadAvatar(file, id = editingModel) {
  const state = avatarState;
  readImage(file, id + '/' + state, imageTypes, source => {
    commit({ mascot: { customAvatars: { [id]: { [state]: source } } } });
  });
}
const avatarDrop = upload(mascot, '', file => uploadAvatar(file), imageTypes);
const dropCaption = el('span');
avatarDrop.append(dropCaption);
const resetImage = button(dict().labels.resetPortraitSlot, () => {
  fileRequests.delete(editingModel + '/' + avatarState);
  const { customAvatars, modelBindings } = structuredClone(recipe.mascot);
  if (customAvatars[editingModel]) {
    delete customAvatars[editingModel][avatarState];
    if (!Object.keys(customAvatars[editingModel]).length) delete customAvatars[editingModel];
  }
  const binding = modelBindings.find(m => m.id === editingModel);
  if (binding?.avatars) delete binding.avatars[avatarState];
  commit({ customAvatars, mascot: { modelBindings } });
  notify(dict().portraitRestored);
});
mascot.append(resetImage);
const ruleFields = nested(mascot, 'addModelRule');
const ruleForm = el('form', undefined, 'nested-fields');
ruleFields.append(ruleForm);
function formField(labelKey, node) {
  const row = el('label', undefined, 'control');
  const span = el('span', dict().labels[labelKey]);
  formLabels.push({ key: labelKey, span });
  row.append(span, node);
  ruleForm.append(row);
  return node;
}
const ruleTemplate = formField('startFrom', el('select'));
fillSelect(ruleTemplate, [['', dict().options.customModel], ...EXTRA_MODEL_BINDINGS.map(m => [m.id, m.name])]);
const ruleId = formField('modelId', el('input'));
ruleId.placeholder = dict().labels.modelIdPlaceholder;
const ruleName = formField('displayName', el('input'));
const ruleMatch = formField('keywordsOrRegex', el('textarea'));
ruleMatch.placeholder = dict().labels.keywordsPlaceholder;
ruleMatch.rows = 2;
const ruleCharacter = formField('character', el('select'));
fillSelect(ruleCharacter, [...BUILTIN_MODEL_BINDINGS, ...EXTRA_MODEL_BINDINGS].map(m => [m.character, m.name]));
const ruleAccent = formField('lightAccent', el('input'));
const ruleDark = formField('darkAccent', el('input'));
ruleAccent.type = ruleDark.type = 'color';
ruleAccent.value = '#7764cf';
ruleDark.value = '#b9a9ff';
ruleTemplate.addEventListener('change', () => {
  const rule = EXTRA_MODEL_BINDINGS.find(m => m.id === ruleTemplate.value);
  ruleId.value = rule?.id ?? '';
  ruleName.value = rule?.name ?? '';
  ruleMatch.value = rule?.match.join('\n') ?? '';
  ruleCharacter.value = rule?.character || 'gemini';
  ruleAccent.value = rule?.accent || '#7764cf';
  ruleDark.value = rule?.accentDark || '#b9a9ff';
});
const add = el('button', dict().labels.addModelRuleBtn);
add.type = 'submit';
ruleForm.append(add);
const ruleError = el('p', '', 'rule-error');
ruleError.setAttribute('role', 'status');
ruleForm.append(ruleError);
ruleForm.addEventListener('submit', event => {
  event.preventDefault();
  const id = ruleId.value.trim();
  try {
    if (!validModelId(id)) throw new Error(dict().invalidModelId);
    if (modelList().some(m => m.id.toLowerCase() === id.toLowerCase())) throw new Error(dict().duplicateModelId);
    const match = ruleMatch.value.split('\n').map(value => value.trim()).filter(Boolean);
    match.forEach(modelPattern);
    const rule = { id, name: ruleName.value.trim() || id, character: ruleCharacter.value,
      match: match.length ? match : [id], accent: ruleAccent.value, accentDark: ruleDark.value };
    editingModel = id;
    commit({ persona: id, mascot: { modelBindings: [...recipe.mascot.modelBindings, rule] } });
    ruleError.textContent = dict().addedModel(rule.name);
  } catch (error) { ruleError.textContent = error.message; }
});
function imageFor(model) {
  const state = avatarState === 'default' ? 'idle' : avatarState;
  const source = resolveAvatarAsset(model.id, state, recipe.mascot.customAvatars)
    || resolveAvatarAsset(model.id, state, { [model.id]: model.avatars })
    || (recipe.mascot.assetPack === 'builtin-chibi' && resolveAvatarAsset(model.character, state, builtinAvatars));
  if (source) return source;
  const key = model.character + '/' + state;
  if (!svgCache.has(key)) svgCache.set(key, 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(renderChibiSvg(model.character, state)));
  return svgCache.get(key);
}
function syncModels() {
  const models = modelList();
  const choices = models.map(m => [m.id, m.name]);
  const signature = JSON.stringify(choices);
  if (modelSignature !== signature) {
    modelSignature = signature;
    fillSelect($('active-model'), [['auto', human('auto')], ...choices]);
    fillSelect(singleChoice, choices);
    modelGrid.replaceChildren(...models.map(m => {
      const choice = button('', () => {
        editingModel = m.id;
        commit({ persona: m.id });
      });
      choice.className = 'model-choice';
      choice.dataset.model = m.id;
      choice.title = dict().chooseOrDropTitle(m.name);
      choice.append(el('img'), el('span', m.name));
      choice.firstChild.alt = '';
      acceptDrop(choice, file => uploadAvatar(file, m.id));
      return choice;
    }));
  }
  const active = models.find(m => m.id === editingModel) || models[0];
  editingModel = active.id;
  dropCaption.textContent = dict().dropPortrait(active.name);
  resetImage.disabled = !fileRequests.has(editingModel + '/' + avatarState)
    && !recipe.mascot.customAvatars[editingModel]?.[avatarState] && !active.avatars?.[avatarState];
  $('active-model').value = recipe.persona;
  for (const [index, choice] of [...modelGrid.children].entries()) {
    choice.setAttribute('aria-pressed', String(models[index].id === editingModel));
    const src = imageFor(models[index]);
    if (choice.firstChild.getAttribute('src') !== src) choice.firstChild.src = src;
  }
}

const policy = panel('policy');
select(policy, 'styleScope', 'policy.scope', REGISTRY.scopes);
select(policy, 'assistantRestraint', 'policy.assistantRestraint', REGISTRY.restraints);
control(policy, 'oneMascotPerTurn', 'policy.dedupeTurnMascot', 'checkbox');
control(policy, 'quietOnDialogs', 'policy.quietOnDialog', 'checkbox');
select(policy, 'liveStatus', 'status', ['auto', ...states]);

function applyLocale() {
  const t = dict();
  document.documentElement.lang = lang === 'zh' ? 'zh-CN' : 'en';
  document.title = t.pageTitle;
  for (const radio of document.querySelectorAll('[name=lang]')) radio.checked = radio.value === lang;
  for (const node of document.querySelectorAll('[data-i18n]')) {
    const key = node.dataset.i18n;
    if (typeof t[key] === 'string') node.textContent = t[key];
  }
  $('reset').title = t.resetTitle;
  $('message').dataset.placeholder = t.composerPlaceholder;
  for (const [id, btn] of swatchButtons) btn.lastChild.textContent = human(id);
  for (const { id, titleEl, subEl } of panelRefs) {
    titleEl.textContent = t.panels[id][0];
    subEl.textContent = t.panels[id][1];
  }
  for (const { key, summaryEl } of nestedRefs) summaryEl.textContent = t.nested[key];
  for (const { role, legend } of roleLegends) legend.textContent = human(role);
  for (const field of controls) {
    if (field.labelEl) field.labelEl.textContent = t.labels[field.labelKey] || field.labelKey;
    if (field.type === 'select' && field.options?.length) fillSelect(field.node, field.options);
  }
  wallpaperCaption.textContent = t.labels.chooseWallpaper;
  slotLabelText.textContent = t.labels.portraitSlot;
  fillSelect(slotSelect, [['default', t.options.allStates], ...states]);
  slotSelect.value = avatarState;
  resetImage.textContent = t.labels.resetPortraitSlot;
  resetComposerBtn.textContent = t.labels.resetComposer;
  for (const { key, span } of formLabels) span.textContent = t.labels[key];
  fillSelect(ruleTemplate, [['', t.options.customModel], ...EXTRA_MODEL_BINDINGS.map(m => [m.id, m.name])]);
  ruleId.placeholder = t.labels.modelIdPlaceholder;
  ruleMatch.placeholder = t.labels.keywordsPlaceholder;
  add.textContent = t.labels.addModelRuleBtn;
  modelSignature = '';
  refresh();
}
for (const radio of document.querySelectorAll('[name=lang]')) {
  radio.addEventListener('change', () => {
    lang = radio.value === 'zh' ? 'zh' : 'en';
    try { localStorage.setItem(LANG_KEY, lang); } catch {}
    applyLocale();
  });
}

function colorInput(value) {
  return value?.length === 4 ? '#' + [...value.slice(1)].map(c => c + c).join('') : value;
}
function refresh() {
  const mode = recipe.mode === 'auto' ? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light') : recipe.mode;
  document.documentElement.dataset.uiMode = mode;
  for (const radio of document.querySelectorAll('[name=mode]')) radio.checked = radio.value === mode;
  for (const [id, choice] of swatchButtons) choice.setAttribute('aria-pressed', String(recipe.basePreset === id));
  const baseline = studioPreset(recipe.basePreset, recipe.mode, recipe.persona, recipe.status);
  $('custom').hidden = ['surface', 'backdrop', 'typingFx', 'ornaments', 'mascot', 'policy'].every(key => sameValues(recipe[key], baseline[key]));
  if (recipe.policy.assistantRestraint === 'full') $('progress').dataset.abRole = 'assistant';
  else $('progress').removeAttribute('data-ab-role');
  syncModels();
  wallpaper.hidden = !wallpaperShown(recipe);
  for (const field of controls) {
    field.row.hidden = field.visible ? !field.visible(recipe) : false;
    if (field.row.hidden) continue;
    const value = field.get ? field.get(recipe) : at(recipe, field.path);
    if (field.type === 'checkbox') field.node.checked = value;
    else {
      if (field.type === 'range' && Number(value) > Number(field.node.max)) field.node.max = value;
      field.node.value = field.type === 'color' ? colorInput(value) : value;
      if (field.format) field.output.value = field.format(value);
    }
  }
  refreshCommands();
  if ($('recipe-source').open) $('json').textContent = JSON.stringify(recipe, null, 2);
}
function refreshCommands() {
  const target = $('target-host').value;
  const antigravity = target === 'antigravity';
  const { command, needsRecipeFile, launchCommand, standaloneCommand } = commandFor(recipe, studioInfo, target);
  for (const button of document.querySelectorAll('[data-apply-live], #uninstall-live')) button.hidden = !antigravity;
  $('launch-instructions').hidden = antigravity || !launchCommand;
  $('launch-command').textContent = launchCommand;
  $('launch-hint').textContent = studioInfo.platform === 'darwin' ? dict().launchHint : dict().launchPathHint;
  $('standalone-instructions').hidden = !antigravity;
  $('standalone-command').textContent = standaloneCommand;
  $('command').textContent = command;
  const exportRequired = needsRecipeFile && !studioInfo.hasSavedFile;
  const hint = antigravity
    ? (exportRequired ? dict().cliHintWithFile : dict().cliHint)
    : (exportRequired ? dict().injectFileHint : dict().injectHint);
  $('cli-hint').textContent = hint;
}
$('target-host').addEventListener('change', () => {
  refreshCommands();
  notify('');
});
$('recipe-source').addEventListener('toggle', () => {
  $('json').textContent = $('recipe-source').open ? JSON.stringify(recipe, null, 2) : '';
});
$('active-model').addEventListener('change', event => {
  const persona = event.target.value;
  if (persona !== 'auto') editingModel = persona;
  commit({ persona });
});
for (const radio of document.querySelectorAll('[name=mode]')) radio.addEventListener('change', () => commit({ mode: radio.value }));
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { if (recipe.mode === 'auto') refresh(); });
$('reset').addEventListener('click', () => pickPreset(recipe.basePreset));
$('import').addEventListener('click', () => $('recipe-file').click());
$('recipe-file').addEventListener('change', async event => {
  const file = event.target.files[0];
  event.target.value = '';
  if (!file) return;
  const ticket = ++generation;
  try {
    const imported = normalizeRecipe(JSON.parse(await file.text()), { strict: true });
    if (generation !== ticket) return;
    editingModel = imported.persona;
    commit({ recipe: imported });
    notify(dict().importedFile(file.name));
  } catch (error) { if (generation === ticket) notify(dict().importFailed(error.message)); }
});
for (const trigger of document.querySelectorAll('[data-export]')) trigger.addEventListener('click', () => {
  const url = URL.createObjectURL(new Blob([JSON.stringify(recipe, null, 2) + '\n'], { type: 'application/json' }));
  const download = el('a');
  download.href = url;
  download.download = 'recipe.json';
  document.body.append(download);
  download.click();
  download.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});
for (const button of document.querySelectorAll('[data-copy]')) button.addEventListener('click', async () => {
  const code = $(button.dataset.copy);
  try {
    await navigator.clipboard.writeText(code.textContent);
    button.textContent = dict().copied;
    setTimeout(() => { button.textContent = dict().copyCommand; }, 1300);
  } catch {
    const range = document.createRange();
    range.selectNodeContents(code);
    const selection = getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
    notify(dict().copyFallback);
  }
});
// Handle editing after the hub has captured the caret and emitted its send signal.
$('chat').addEventListener('keydown', event => {
  if (event.target !== $('message') || event.key !== 'Enter' || event.shiftKey || event.isComposing || event.keyCode === 229) return;
  event.preventDefault();
  $('composer').requestSubmit();
});
$('chat').addEventListener('submit', event => {
  if (event.target !== $('composer')) return;
  event.preventDefault();
  const text = $('message').textContent.trim();
  if (!text) return;
  const turn = el('div', text);
  turn.dataset.abRole = 'user';
  $('transcript').append(turn);
  $('message').replaceChildren();
  $('message').dispatchEvent(new Event('input', { bubbles: true }));
  $('message').focus();
});

fetch('/api/studio-info')
  .then(r => (r.ok ? r.json() : null))
  .then(info => {
    if (!info?.cliPath) return;
    studioInfo = { ...studioInfo, cliPath: info.cliPath, platform: info.platform, savedRecipePath: info.savedRecipePath, codexThemeInstalled: info.codexThemeInstalled };
    refresh();
  })
  .catch(() => {});

const studioHeaders = {
  'Content-Type': 'application/json',
  'X-AB-Studio-Token': document.querySelector('meta[name="ab-studio-token"]')?.content ?? '',
};

for (const trigger of document.querySelectorAll('[data-apply-live]')) {
  trigger.addEventListener('click', async () => {
    const buttons = [...document.querySelectorAll('[data-apply-live]')];
    for (const b of buttons) { b.disabled = true; b.textContent = dict().applyingLive; }
    try {
      const submittedRecipe = recipe;
      const res = await fetch('/api/apply-codex-theme', {
        method: 'POST',
        headers: studioHeaders,
        body: JSON.stringify({ recipe: submittedRecipe }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) throw new Error(data.error || `HTTP ${res.status}`);
      studioInfo.hasSavedFile = recipe === submittedRecipe;
      if (data.recipePath) studioInfo.savedRecipePath = data.recipePath;
      studioInfo.codexThemeInstalled = data.codexThemeInstalled;
      notify(studioInfo.codexThemeInstalled ? dict().appliedLive : dict().savedForHost);
      refresh();
    } catch (error) {
      notify(dict().applyFailed(error.message));
    } finally {
      for (const b of buttons) { b.disabled = false; b.textContent = dict().applyLive; }
    }
  });
}

$('uninstall-live')?.addEventListener('click', async () => {
  const btn = $('uninstall-live');
  btn.disabled = true;
  btn.textContent = dict().uninstallingLive;
  try {
    const res = await fetch('/api/uninstall-codex-theme', { method: 'POST', headers: studioHeaders, body: '{}' });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.ok) throw new Error(data.error || `HTTP ${res.status}`);
    notify(data.codexThemeInstalled ? dict().uninstalledLive : dict().removedLocal);
  } catch (error) {
    notify(dict().applyFailed(error.message));
  } finally {
    btn.disabled = false;
    btn.textContent = dict().uninstallLive;
  }
});

applyLocale();
