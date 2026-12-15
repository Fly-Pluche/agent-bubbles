// Published artifacts (npm package, Online Studio, and browser extensions) omit
// unlicensed third-party WebP portraits and fall back to the original MIT SVG
// portraits rendered by renderChibiSvg(). Users can still supply custom images
// via customAvatars or --character-pack.
const EMPTY_ASSETS = Object.freeze({});

export function browserBuiltinAvatars() {
  return EMPTY_ASSETS;
}
