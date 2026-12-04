import imessage from './imessage.mjs';
import winter_snow from './winter-snow.mjs';
import qq_chibi from './qq-chibi.mjs';
import sakura_breeze from './sakura-breeze.mjs';
import pixel_retro from './pixel-retro.mjs';
import cyber_neon from './cyber-neon.mjs';
import paper_journal from './paper-journal.mjs';

export const BUILTIN_PRESETS = Object.freeze(Object.fromEntries([
  imessage, winter_snow, qq_chibi, sakura_breeze, pixel_retro, cyber_neon, paper_journal
].map(preset => [preset.basePreset, preset])));
