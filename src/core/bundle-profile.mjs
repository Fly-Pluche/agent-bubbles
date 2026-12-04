// Capability names mirror the recipe, so the compiler and live-update guard agree.
export function leanModuleIds(recipe) {
  const names = [
    ['backdrop', recipe.backdrop.effect],
    ['typing-fx', recipe.typingFx.effect],
    ...Object.values(recipe.ornaments).map(effect => ['ornaments', effect]),
  ];
  const modules = names.filter(([, effect]) => effect !== 'none').map(([group, effect]) => group + '/' + effect);
  if (recipe.mascot.enabled) {
    modules.push('mascot');
    if (recipe.mascot.assetPack === 'builtin-chibi') modules.push('mascot/builtin-chibi');
  }
  return modules;
}
