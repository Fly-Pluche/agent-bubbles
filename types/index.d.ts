/**
 * TypeScript definitions for `agent-bubbles`.
 *
 * Covers the main entry point (`agent-bubbles`), canonical v2 theme recipes,
 * browser/Node runtime engine, zero-dependency recipe validation, share links,
 * native theme export, and desktop/CDP adapters.
 */

// ---------------------------------------------------------------------------
// Core Enum & Primitive Types
// ---------------------------------------------------------------------------

export type PresetId =
  | 'imessage'
  | 'winter-snow'
  | 'qq-chibi'
  | 'sakura-breeze'
  | 'pixel-retro'
  | 'cyber-neon'
  | 'paper-journal';

export type ResolvedColorMode = 'light' | 'dark';
export type ColorMode = 'auto' | ResolvedColorMode;

export type AgentStatus = 'idle' | 'thinking' | 'done' | 'error';
export type StatusSetting = 'auto' | AgentStatus;

export type BuiltinPersonaId = 'gemini' | 'claude' | 'chatgpt' | 'deepseek';
export type ExtraPersonaId = 'qwen' | 'grok' | 'kimi';
export type PersonaId = BuiltinPersonaId | ExtraPersonaId | (string & {});
export type PersonaSetting = 'auto' | PersonaId;

export type SurfaceShape = 'rounded' | 'pill' | 'sharp' | 'pixel' | 'paper';
export type SurfaceBorder = 'none' | 'hairline' | 'double' | 'pixel' | 'glow-thin';
export type SurfacePalette =
  | 'default'
  | 'frost'
  | 'pastel-velvet'
  | 'sakura'
  | 'pixel'
  | 'cyber'
  | 'journal'
  | 'starship'
  | 'whale-fall'
  | 'tokyo-rain'
  | 'kyoto-autumn'
  | 'firefly-forest'
  | 'liquid-glass'
  | 'custom';
export type SurfaceColorSource = 'follow-model' | 'custom' | 'neutral';
export type SurfaceRole = 'user' | 'assistant' | 'composer';

export type BackdropAmbient = 'none' | 'aurora-glow' | 'aurora' | 'fireflies' | 'dot-grid' | 'wallpaper';
export type BackdropEffect =
  | 'none'
  | 'snowfall'
  | 'sakura-rain'
  | 'starlight'
  | 'starship'
  | 'whale-fall'
  | 'tokyo-rain'
  | 'kyoto-autumn'
  | 'firefly-forest'
  | 'liquid-glass';

export type TypingFxEffect =
  | 'none'
  | 'sparkles'
  | 'sakura-burst'
  | 'frost-melt'
  | 'pixel-pop'
  | 'neon-pulse'
  | 'bubble-rise'
  | 'maple-fall'
  | 'prism'
  | 'aurora-ribbon'
  | 'matrix-glyph'
  | 'ink-ripple';
export type TypingFxAnchor = 'composer-rim' | 'caret';
export type TypingFxPalette = 'follow-model' | 'native' | 'custom';

export type OrnamentTail = 'none' | 'imessage' | 'persona-chibi';
export type OrnamentInnerFx = 'none' | 'corner-frost' | 'paper-stitch' | 'hud-reticle';
export type OrnamentCornerCharm =
  | 'none'
  | 'persona-charm'
  | 'sakura-blossom'
  | 'washi-tape'
  | 'pixel-cursor';
export type OrnamentComposerTop = 'none' | 'persona-ears' | 'sakura-twig' | 'snow-drift';

export type MascotBindMode = 'per-model' | 'single';
export type MascotAssetPack = 'builtin-chibi' | 'builtin-svg' | 'custom';
export type MascotAssistantPlacement = 'pop-out' | 'inline' | 'off';
export type MascotComposerPlacement = 'top-right' | 'top-left' | 'off';
export type MascotNameplate = 'none' | 'minimal' | 'pill' | 'pixel' | 'stamp';
export type MascotMotion = 'reactive' | 'static';

export type PolicyScope = 'bubbles-only' | 'bubbles+composer' | 'composer-only';
export type AssistantRestraint = 'strict' | 'balanced' | 'full';
export type StatusSignalMode = 'off' | 'subtle' | 'rail';
export type AttentionState = 'approval' | 'error' | 'thinking' | 'done' | 'idle';

export type DesktopTarget = 'antigravity' | 'codex' | 'dsh';
export type HostTarget = 'generic' | DesktopTarget;
export type HostPlatform = 'darwin' | 'linux' | 'win32' | (string & {});
export type SnowfallIntensity = 'off' | 'gentle' | 'blizzard';
export type AvatarSlotName = 'default' | 'idle' | 'thinking' | 'done' | 'error';
export type NativeThemeTarget =
  | 'codex'
  | 'opencode'
  | 'vscode'
  | 'zed'
  | 'css-vars'
  | 'tailwind'
  | 'base16'
  | 'ghostty'
  | 'alacritty'
  | 'wezterm'
  | 'kitty'
  | 'warp';
export type NativeThemeFormat = NativeThemeTarget;

// ---------------------------------------------------------------------------
// Recipe Schema & Layer Configuration Interfaces
// ---------------------------------------------------------------------------

export interface RecipeMeta {
  id?: string;
  name?: string;
  nameZh?: string;
  description?: string;
  descriptionZh?: string;
  author?: string;
  authorUrl?: string;
  license?: string;
  homepage?: string;
  version?: string;
  published?: string;
  tags?: string[];
  previewMode?: ResolvedColorMode;
  previewPersona?: PersonaId;
  sourcePreset?: PresetId | null;
  host?: HostTarget;
}

export interface SurfaceRoleOverride {
  shape?: SurfaceShape | null;
  border?: SurfaceBorder | null;
  palette?: SurfacePalette | null;
  colorSource?: SurfaceColorSource | null;
  accent?: string | null;
  opacity?: number | null;
  blur?: number | null;
  borderOpacity?: number | null;
  radius?: number | null;
  minHeight?: number | null;
  focusGlow?: number | null;
}

export interface ComposerSurfaceOverride extends SurfaceRoleOverride {}

export interface SurfaceConfig {
  shape: SurfaceShape;
  border: SurfaceBorder;
  palette: SurfacePalette;
  colorSource: SurfaceColorSource;
  accent: string;
  opacity: number;
  blur: number;
  borderOpacity: number;
  radius?: number;
  minHeight?: number;
  focusGlow?: number;
  user: SurfaceRoleOverride;
  assistant: SurfaceRoleOverride;
  composer: ComposerSurfaceOverride;
}

export interface PartialSurfaceConfig {
  shape?: SurfaceShape;
  border?: SurfaceBorder;
  palette?: SurfacePalette;
  colorSource?: SurfaceColorSource;
  accent?: string;
  opacity?: number;
  blur?: number;
  borderOpacity?: number;
  radius?: number | null;
  minHeight?: number | null;
  focusGlow?: number | null;
  user?: SurfaceRoleOverride;
  assistant?: SurfaceRoleOverride;
  composer?: ComposerSurfaceOverride;
}

export interface BackdropConfig {
  ambient: BackdropAmbient;
  effect: BackdropEffect;
  intensity: number;
  wallpaper: string;
  dim: number;
  blur: number;
  respectHostNative: boolean;
  forceEffect: boolean;
}

export type PartialBackdropConfig = Partial<BackdropConfig>;

export interface TypingFxConfig {
  effect: TypingFxEffect;
  anchor: TypingFxAnchor;
  intensity: number;
  palette: TypingFxPalette;
  accent: string;
}

export type PartialTypingFxConfig = Partial<TypingFxConfig>;

export interface OrnamentsConfig {
  tail: OrnamentTail;
  innerFx: OrnamentInnerFx;
  cornerCharm: OrnamentCornerCharm;
  composerTop: OrnamentComposerTop;
}

export type PartialOrnamentsConfig = Partial<OrnamentsConfig>;

export type AvatarSlots = Partial<Record<AvatarSlotName, string | null>>;
export type AvatarSlotInput = string | AvatarSlots | null;
export type CustomAvatars = Record<string, AvatarSlotInput>;
export type NormalizedCustomAvatars = Record<string, Partial<Record<AvatarSlotName, string>>>;

export interface ModelMatchRegex {
  regex: string;
  flags?: string;
}

export type ModelMatchRule = string | RegExp | ModelMatchRegex;
export type NormalizedModelMatchRule = string | { regex: string; flags: string };

export interface ModelBinding {
  id: string;
  name?: string;
  character?: string;
  accent?: string;
  accentDark?: string;
  avatars?: string | AvatarSlots;
  match?: ModelMatchRule | ModelMatchRule[];
}

export interface NormalizedModelBinding {
  id: string;
  name?: string;
  character?: string;
  accent?: string;
  accentDark?: string;
  avatars?: Partial<Record<AvatarSlotName, string>>;
  match?: NormalizedModelMatchRule[];
}

export interface ResolvedModelBinding {
  id: string;
  name: string;
  character: string;
  accent: string;
  accentDark: string;
  label?: string;
  labelZh?: string;
  harnesses?: readonly string[];
  avatars?: Partial<Record<AvatarSlotName, string>>;
  match?: readonly ModelMatchRule[] | ModelMatchRule;
}

export type ModelBindingsInput =
  | ReadonlyArray<string | ModelBinding>
  | Record<string, Omit<ModelBinding, 'id'> & { id?: string }>;

export interface MascotConfig {
  enabled: boolean;
  bindMode: MascotBindMode;
  singlePersona: PersonaId;
  assetPack: MascotAssetPack;
  modelBindings: NormalizedModelBinding[];
  customAvatars: NormalizedCustomAvatars;
  assistantPlacement: MascotAssistantPlacement;
  composerPlacement: MascotComposerPlacement;
  scale: number;
  nameplate: MascotNameplate;
  motion: MascotMotion;
}

export interface PartialMascotConfig {
  enabled?: boolean;
  bindMode?: MascotBindMode;
  singlePersona?: PersonaId;
  assetPack?: MascotAssetPack;
  modelBindings?: ModelBindingsInput;
  customAvatars?: CustomAvatars;
  assistantPlacement?: MascotAssistantPlacement;
  composerPlacement?: MascotComposerPlacement;
  scale?: number;
  nameplate?: MascotNameplate;
  motion?: MascotMotion;
}

export interface PolicyConfig {
  scope: PolicyScope;
  assistantRestraint: AssistantRestraint;
  dedupeTurnMascot: boolean;
  quietOnDialog: boolean;
  statusSignal: StatusSignalMode;
}

export type PartialPolicyConfig = Partial<PolicyConfig>;

/** Canonical normalized v2 theme recipe returned by `normalizeRecipe` and `validateRecipe`. */
export interface Recipe {
  schemaVersion: 2;
  basePreset: PresetId;
  mode: ColorMode;
  persona: PersonaSetting;
  status: StatusSetting;
  surface: SurfaceConfig;
  backdrop: BackdropConfig;
  typingFx: TypingFxConfig;
  ornaments: OrnamentsConfig;
  mascot: MascotConfig;
  policy: PolicyConfig;
}

export type NormalizedRecipe = Recipe;

/** Flexible recipe input accepted by `normalizeRecipe`, `patchRecipe`, `validateRecipe`, and `createBubbleEngine`. */
export interface PartialRecipe {
  $schema?: string;
  schemaVersion?: 1 | 2;
  meta?: RecipeMeta;
  basePreset?: PresetId;
  mode?: ColorMode;
  persona?: PersonaSetting;
  status?: StatusSetting | (string & {});
  surface?: PartialSurfaceConfig;
  backdrop?: PartialBackdropConfig;
  typingFx?: PartialTypingFxConfig;
  ornaments?: PartialOrnamentsConfig;
  mascot?: PartialMascotConfig;
  policy?: PartialPolicyConfig;
  models?: ModelBindingsInput;
  /** @deprecated Legacy v1 alias for `basePreset`. */
  preset?: PresetId;
  /** @deprecated Legacy v1 alias for `basePreset`. */
  skin?: PresetId;
  /** @deprecated Legacy v1 alias for `policy.scope`. */
  scope?: PolicyScope;
  /** @deprecated Legacy v1 alias for `backdrop.effect = 'snowfall'`. */
  snowfall?: SnowfallIntensity;
  /** @deprecated Legacy v1 alias for `snowfall`. */
  snowIntensity?: SnowfallIntensity;
  /** @deprecated Legacy v1 alias for `mascot.composerPlacement`. */
  showComposerMascot?: boolean;
  /** @deprecated Legacy v1 switch (`false` selects `builtin-svg`). */
  characterPack?: boolean | string;
  /** @deprecated Legacy v1 alias for `mascot.customAvatars`. */
  customAvatars?: CustomAvatars | null;
  /** @deprecated Legacy v1 alias for `mascot.modelBindings`. */
  modelBindings?: ModelBindingsInput;
  /** @deprecated Legacy nested recipe wrapper. */
  recipe?: PartialRecipe;
}

export interface NormalizeRecipeOptions {
  strict?: boolean;
}

export interface SurfaceCssVars {
  '--ab-mascot-scale': string;
  '--ab-accent'?: string;
  '--ab-user-opacity': string;
  '--ab-user-blur': string;
  '--ab-user-border-opacity': string;
  '--ab-user-custom-ink': string;
  '--ab-user-opacity-ink': string;
  '--ab-user-accent': string;
  '--ab-assistant-opacity': string;
  '--ab-assistant-blur': string;
  '--ab-assistant-border-opacity': string;
  '--ab-assistant-custom-ink': string;
  '--ab-assistant-opacity-ink': string;
  '--ab-assistant-accent': string;
  '--ab-composer-opacity': string;
  '--ab-composer-blur': string;
  '--ab-composer-border-opacity': string;
  '--ab-composer-custom-ink': string;
  '--ab-composer-opacity-ink': string;
  '--ab-composer-accent': string;
  '--ab-composer-custom-radius': string | null;
  '--ab-composer-min-height': string | null;
  '--ab-composer-focus-glow': string;
  [cssVar: `--ab-${string}`]: string | null | undefined;
}

// ---------------------------------------------------------------------------
// Recipe Validator Types (`agent-bubbles/validate`)
// ---------------------------------------------------------------------------

export type ValidationIssueCode =
  | 'INVALID_TYPE'
  | 'INVALID_STRUCTURE'
  | 'INVALID_FORMAT'
  | 'INVALID_SCHEMA_VERSION'
  | 'INVALID_ENUM'
  | 'OUT_OF_RANGE'
  | 'INVALID_HEX_COLOR'
  | 'UNSAFE_URL'
  | 'UNSAFE_DATA_URL'
  | 'SVG_DATA_URL'
  | 'INSECURE_URL'
  | 'REMOTE_ASSET'
  | 'OVERSIZED_ASSET'
  | 'OVERSIZED_RECIPE'
  | 'UNKNOWN_KEY'
  | 'FORBIDDEN_KEY'
  | 'DEPRECATED_FIELD'
  | 'DEPRECATED_ALIAS'
  | 'MAX_DEPTH_EXCEEDED'
  | 'CIRCULAR_REFERENCE'
  | 'TOO_MANY_ITEMS'
  | 'INVALID_MODEL_ID'
  | 'MISMATCHED_MODEL_ID'
  | 'UNKNOWN_AVATAR_SLOT'
  | 'INVALID_MATCH_RULE'
  | 'INVALID_REGEX'
  | 'UNSAFE_REGEX'
  | 'UNKNOWN_PERSONA'
  | 'MISSING_WALLPAPER'
  | 'DUPLICATE_MODEL_BINDINGS'
  | 'FIELD_TOO_LONG'
  | 'NORMALIZATION_FAILED';

export interface ValidationIssue {
  path: string;
  code: ValidationIssueCode;
  message: string;
}

export interface ValidateRecipeOptions {
  strict?: boolean;
  allowUnknownKeys?: boolean;
  allowRemoteAssets?: boolean;
  allowSvgDataUrls?: boolean;
  allowDeprecated?: boolean;
  maxInlineAssetBytes?: number;
  maxTotalInlineAssetBytes?: number;
  maxTotalBytes?: number;
  maxDepth?: number;
}

export interface ValidationResult {
  valid: boolean;
  errors: ValidationIssue[];
  warnings: ValidationIssue[];
  normalized: Recipe | null;
}

export interface ValidationLimits {
  readonly maxJsonDepth: number;
  readonly maxTotalBytes: number;
  readonly maxInlineAssetBytes: number;
  readonly maxTotalInlineAssetBytes: number;
  readonly maxModelBindings: number;
  readonly maxMatchPatterns: number;
  readonly maxPatternLength: number;
  readonly maxMetaTextChars: number;
}

// ---------------------------------------------------------------------------
// WCAG 2.1 Contrast & Readability Audit Types (`agent-bubbles/contrast`)
// ---------------------------------------------------------------------------

export interface RgbaColor {
  r: number;
  g: number;
  b: number;
  a: number;
}

export type ContrastColorInput = string | { r: number; g: number; b: number; a?: number };

export interface ContrastRatioOptions {
  backdrop?: ContrastColorInput;
}

export interface SuggestReadableAccentOptions {
  minRatio?: number;
  backdrop?: ContrastColorInput;
}

export type ContrastGrade = 'AAA' | 'AA' | 'WARN' | 'FAIL';
export type ContrastAuditMode = 'light' | 'dark' | 'auto' | 'both';
export type ContrastCheckRole = 'user' | 'assistant' | 'composer' | 'nameplate' | 'accent';

export interface ContrastCheck {
  id: string;
  mode: ResolvedColorMode;
  role: ContrastCheckRole;
  label: string;
  foreground: string;
  background: string;
  ratio: number;
  minRatio: number;
  grade: ContrastGrade;
  pass: boolean;
}

export interface ContrastSuggestion {
  checkId: string;
  mode: ResolvedColorMode;
  role: ContrastCheckRole;
  property: string;
  current: string;
  surface: string;
  suggested: string;
  currentRatio: number;
  suggestedRatio: number;
  minRatio: number;
  message: string;
}

export interface AuditRecipeContrastOptions {
  mode?: ContrastAuditMode;
  minRatio?: number;
}

export interface ContrastAuditReport {
  ok: boolean;
  grade: ContrastGrade;
  minRatio: number;
  modes: ResolvedColorMode[];
  checks: ContrastCheck[];
  suggestions: ContrastSuggestion[];
}

// ---------------------------------------------------------------------------
// Recipe Diff & Merge Engine Types (`agent-bubbles/diff`)
// ---------------------------------------------------------------------------

export type RecipeDiffLayer =
  | 'core'
  | 'surface'
  | 'backdrop'
  | 'typingFx'
  | 'ornaments'
  | 'mascot'
  | 'models'
  | 'policy';

export type RecipeDiffChangeKind = 'added' | 'removed' | 'changed';

export interface RecipeDiffChange {
  path: string;
  layer: RecipeDiffLayer;
  kind: RecipeDiffChangeKind;
  before: unknown;
  after: unknown;
}

export interface DiffRecipesOptions {
  strict?: boolean;
  layers?: RecipeDiffLayer | readonly RecipeDiffLayer[] | ReadonlySet<RecipeDiffLayer> | null;
}

export interface RecipeDiffResult {
  equal: boolean;
  count: number;
  layersChanged: RecipeDiffLayer[];
  changes: RecipeDiffChange[];
}

export interface RecipeDiffCountsByKind {
  added: number;
  removed: number;
  changed: number;
}

export interface RecipeDiffSummary extends RecipeDiffResult {
  countsByLayer: Partial<Record<RecipeDiffLayer, number>>;
  countsByKind: RecipeDiffCountsByKind;
  byLayer: Partial<Record<RecipeDiffLayer, RecipeDiffChange[]>>;
  summary: string;
}

export interface ApplyRecipeDiffOptions {
  strict?: boolean;
}

export type RecipeDiffPatchInput = readonly RecipeDiffChange[] | Pick<RecipeDiffResult, 'changes'>;

export type RecipeDiffTextFormat = 'markdown' | 'plain' | 'terminal';

export interface FormatRecipeDiffTextOptions {
  format?: RecipeDiffTextFormat;
  title?: string;
  maxValueLength?: number;
}

// ---------------------------------------------------------------------------
// External Theme Importer Types (`agent-bubbles/import-theme`)
// ---------------------------------------------------------------------------

export type DetectedImportThemeFormat =
  | 'vscode'
  | 'zed'
  | 'base16'
  | 'css-vars'
  | 'ghostty'
  | 'kitty'
  | 'alacritty';
export type ImportThemeFormat = 'auto' | DetectedImportThemeFormat;

export type ImportThemeErrorCode =
  | 'INVALID_INPUT'
  | 'INVALID_OPTIONS'
  | 'UNSUPPORTED_FORMAT'
  | 'UNKNOWN_FORMAT'
  | 'INPUT_TOO_LARGE'
  | 'PROTOTYPE_POLLUTION'
  | 'PARSE_ERROR'
  | 'INVALID_THEME_INDEX'
  | 'NO_COLORS_FOUND'
  | 'VALIDATION_FAILED';

export interface ImportExternalThemeOptions {
  /** Source theme format, or `'auto'` to auto-detect. Defaults to `'auto'`. */
  format?: ImportThemeFormat;
  /** Zero-based index for multi-theme bundles (Zed theme families, scoped VS Code customizations, multi-block CSS). Defaults to `0`. */
  themeIndex?: number;
  /** Optional display name override (sanitized against HTML/CSS injection). */
  name?: string;
  /** Minimum WCAG 2.1 contrast ratio enforced on the synthesized recipe (`1`..`21`). Defaults to `4.5`. */
  minRatio?: number;
  /** Maximum input byte budget before failing with `INPUT_TOO_LARGE`. Defaults to `524288` (512 KiB). */
  maxBytes?: number;
}

export interface ImportedThemeColors {
  canvas: string | null;
  surface: string | null;
  userBg: string | null;
  assistantBg: string | null;
  composerBg: string | null;
  accent: string | null;
  foreground: string | null;
  border: string | null;
}

export interface ImportExternalThemeSuccess {
  ok: true;
  format: DetectedImportThemeFormat;
  name: string;
  mode: ResolvedColorMode;
  recipe: Recipe;
  extractedColors: ImportedThemeColors;
  contrast: ContrastAuditReport;
  warnings: string[];
}

export interface ImportExternalThemeFailure {
  ok: false;
  error: string;
  code: ImportThemeErrorCode;
  warnings: string[];
}

export type ImportExternalThemeResult =
  | ImportExternalThemeSuccess
  | ImportExternalThemeFailure;

// ---------------------------------------------------------------------------
// OKLCH Perceptual Color Harmony Synthesizer Types (`agent-bubbles/harmony`)
// ---------------------------------------------------------------------------

export type HarmonyRule =
  | 'analogous'
  | 'complementary'
  | 'triadic'
  | 'split-complementary'
  | 'monochrome'
  | 'tetradic';

export type HarmonyVibe =
  | 'midnight'
  | 'glass'
  | 'nordic'
  | 'pastel'
  | 'editorial'
  | 'cyber';

export type HarmonyContrastTarget = 'AA' | 'AAA';

export interface OklchColor {
  /** Perceptual lightness in `[0, 1]`. */
  l: number;
  /** Perceptual chroma `>= 0`. */
  c: number;
  /** Hue angle in degrees `[0, 360)`. */
  h: number;
}

export interface OklchColorInput {
  /** Perceptual lightness in `[0, 1]`. */
  l: number;
  /** Perceptual chroma `>= 0`. */
  c: number;
  /** Hue angle in degrees (defaults to `0`). */
  h?: number;
}

export interface HarmonyHues {
  rule: HarmonyRule;
  seedHue: number;
  primary: number;
  secondary: number;
  accent: number;
  companion: number;
  hues: [number, number, number, number];
}

export interface HarmonyPalette {
  background: string;
  surface: string;
  surfaceElevated: string;
  userBubble: string;
  userBubbleText: string;
  assistantBubble: string;
  assistantBubbleText: string;
  composer: string;
  composerText: string;
  text: string;
  muted: string;
  accent: string;
  accentText: string;
  secondary: string;
  tertiary: string;
  companion: string;
  border: string;
  borderSubtle: string;
  codeBg: string;
  codeText: string;
  codeAccent: string;
  codeKeyword: string;
  focusRing: string;
}

export type HarmonySwatchRole =
  | 'background'
  | 'surface'
  | 'userBubble'
  | 'accent'
  | 'secondary'
  | 'tertiary'
  | 'companion'
  | 'text';

export interface HarmonySwatch {
  role: HarmonySwatchRole;
  label: string;
  hex: string;
  oklch: OklchColor;
}

export interface HarmonyPaletteContrastCheck {
  id: string;
  mode: ResolvedColorMode;
  label: string;
  foreground: string;
  background: string;
  ratio: number;
  minRatio: number;
  grade: ContrastGrade;
  pass: boolean;
}

export interface HarmonyModeContrastReport extends ContrastAuditReport {
  recipeMinRatio: number;
  paletteMinRatio: number;
  paletteChecks: HarmonyPaletteContrastCheck[];
}

export interface HarmonyRecipe extends Recipe {
  meta: RecipeMeta;
}

export interface HarmonyThemeOptions {
  /** Seed 3-digit or 6-digit HEX color (e.g. `'#7c3aed'`, `'7c3aed'`, or `'#f0a'`). */
  seed: string;
  /** Color-theory harmony rule. Defaults to `'analogous'`. */
  harmony?: HarmonyRule;
  /** Aesthetic preset/surface vibe profile. Defaults to `'midnight'`. */
  vibe?: HarmonyVibe;
  /** Active color mode for the synthesized recipe. Defaults to `'dark'`. */
  mode?: ColorMode;
  /** Minimum WCAG 2.1 contrast level enforced across dark & light modes. Defaults to `'AA'`. */
  contrastTarget?: HarmonyContrastTarget;
  /** Optional display name override (sanitized). */
  name?: string;
  /** Optional URL-safe slug override (sanitized). */
  slug?: string;
}

export interface HarmonyThemeResult {
  recipe: HarmonyRecipe;
  seed: string;
  harmony: HarmonyRule;
  vibe: HarmonyVibe;
  mode: ColorMode;
  contrastTarget: HarmonyContrastTarget;
  palette: {
    dark: HarmonyPalette;
    light: HarmonyPalette;
  };
  swatches: {
    dark: HarmonySwatch[];
    light: HarmonySwatch[];
  };
  contrast: {
    dark: HarmonyModeContrastReport;
    light: HarmonyModeContrastReport;
  };
}

export interface HarmonyVariantsOptions {
  /** Aesthetic preset/surface vibe profile. Defaults to `'midnight'`. */
  vibe?: HarmonyVibe;
  /** Active color mode for the synthesized recipes. Defaults to `'dark'`. */
  mode?: ColorMode;
  /** Minimum WCAG 2.1 contrast level enforced across dark & light modes. Defaults to `'AA'`. */
  contrastTarget?: HarmonyContrastTarget;
  /** Non-empty subset of harmony rules to synthesize (defaults to all 6 rules). */
  harmonies?: readonly HarmonyRule[];
}

// ---------------------------------------------------------------------------
// Registry, Manifest, Skins & Personas
// ---------------------------------------------------------------------------

export interface Registry {
  readonly surfaces: {
    readonly shape: readonly SurfaceShape[];
    readonly border: readonly SurfaceBorder[];
    readonly palette: readonly SurfacePalette[];
    readonly colorSource: readonly SurfaceColorSource[];
  };
  readonly backdrops: readonly BackdropEffect[];
  readonly ambient: readonly BackdropAmbient[];
  readonly typingFx: readonly TypingFxEffect[];
  readonly anchors: readonly TypingFxAnchor[];
  readonly palettes: readonly TypingFxPalette[];
  readonly ornaments: {
    readonly tail: readonly OrnamentTail[];
    readonly innerFx: readonly OrnamentInnerFx[];
    readonly cornerCharm: readonly OrnamentCornerCharm[];
    readonly composerTop: readonly OrnamentComposerTop[];
  };
  readonly mascot: {
    readonly bindMode: readonly MascotBindMode[];
    readonly assetPack: readonly MascotAssetPack[];
    readonly assistantPlacement: readonly MascotAssistantPlacement[];
    readonly composerPlacement: readonly MascotComposerPlacement[];
    readonly nameplate: readonly MascotNameplate[];
    readonly motion: readonly MascotMotion[];
  };
  readonly scopes: readonly PolicyScope[];
  readonly restraints: readonly AssistantRestraint[];
  readonly statusSignals: readonly StatusSignalMode[];
}

export interface SkinManifest {
  readonly id: PresetId;
  readonly name: string;
  readonly nameZh: string;
  readonly modes: readonly ResolvedColorMode[];
  readonly css: string;
  readonly supportsEffects: readonly string[];
}

export interface PersonaInfo {
  readonly id: BuiltinPersonaId;
  readonly name: string;
  readonly label: string;
  readonly labelZh: string;
  readonly accent: string;
  readonly accentDark: string;
  readonly harnesses: readonly string[];
}

export interface ThemePackManifest {
  schemaVersion: number;
  id: string;
  name: string;
  version: string;
  description: string;
  entry: Record<string, string>;
  scopes: Array<{ id: PolicyScope; label: string; description: string }>;
  skins: SkinManifest[];
  personas: PersonaInfo[];
  targets: HostTarget[];
  hostCompatibility: Record<string, string>;
  defaults: Record<string, unknown>;
  presets: Array<{ id: PresetId; name: string; nameZh: string; recipe: PartialRecipe }>;
  surfaces: Record<string, string[]>;
  backdrops: Record<string, string[]>;
  typingFx: Record<string, string[]>;
  ornaments: Record<string, string[]>;
  mascot: Record<string, string[]>;
  restraints: AssistantRestraint[];
  modelBindings: ModelBinding[];
  recipeFields: Record<string, Record<string, unknown>>;
}

export interface SanitizeImageUrlOptions {
  wallpaper?: boolean;
}

export interface ChibiSvgOptions {
  size?: number;
  idSuffix?: string;
}

// ---------------------------------------------------------------------------
// DOM Engine, Signals & Slots
// ---------------------------------------------------------------------------

export interface CaretRect {
  x: number;
  y: number;
  left: number;
  top: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
}

export interface ComposerEventPayload {
  composerEl: Element;
  caretRect: CaretRect | null;
  textLength: number;
}

export interface SignalState {
  mode: ResolvedColorMode;
  persona: PersonaId;
  activeModel: PersonaId;
  status: AgentStatus;
  agentStatus: AgentStatus;
  zen: boolean;
  composerTextLength: number;
  composerQuiet: boolean;
  browserHole: boolean;
  reducedMotion: boolean;
  pageVisible: boolean;
}

export interface SignalEventMap {
  'change': SignalState;
  'status:change': AgentStatus;
  'persona:change': PersonaId;
  'composer:input': ComposerEventPayload;
  'composer:send': ComposerEventPayload;
  'zen:toggle': undefined;
}

export interface SignalHubOptions {
  mode?: ColorMode;
  persona?: PersonaSetting;
  status?: StatusSetting;
  observe?: boolean;
  editorSelector?: string;
}

export interface SignalHub {
  readonly state: SignalState;
  getState(): SignalState;
  textLengthFor(composerEl: Element, target?: Element | null): number;
  on<K extends keyof SignalEventMap>(type: K, callback: (payload: SignalEventMap[K]) => void): () => boolean | undefined;
  on(type: string, callback: (payload: unknown) => void): () => boolean | undefined;
  emit<K extends keyof SignalEventMap>(type: K, payload?: SignalEventMap[K]): void;
  emit(type: string, payload?: unknown): void;
  set(patch: Partial<SignalState>): void;
  sync(patch?: Partial<Omit<SignalState, 'mode'>> & { mode?: ColorMode; quietOnDialog?: boolean }): void;
  destroy(): void;
}

export interface SlotOptions {
  layer?: string | number;
  position?: string;
  className?: string;
  prepend?: boolean;
}

export interface SlotManager {
  ensureSlot(host: Element, slotName: string, options?: SlotOptions): HTMLSpanElement;
  removeSlot(host: Element, slotName: string): void;
  clearAll(): void;
  isManagedNode(node: Node | null | undefined): boolean;
}

export interface HostState {
  persona?: PersonaId;
  status?: AgentStatus | string;
  mode?: ColorMode;
  effectRoot?: Element | null;
}

export interface ThemeEngineOptions extends PartialRecipe {
  target?: HostTarget;
  effectRoot?: Element | null;
  observe?: boolean;
  builtinAvatars?: CustomAvatars;
  editorSelector?: string;
}

export interface ThemeEngine {
  mount(): ThemeEngine;
  update(patch?: ThemeEngineOptions): ThemeEngine;
  applyRecipe(patch?: ThemeEngineOptions): ThemeEngine;
  destroy(): void;
  getRecipe(): Recipe;
  refresh(state?: HostState, patch?: ThemeEngineOptions): ThemeEngine;
  setZen(enabled: boolean): boolean;
  toggleZen(): boolean;
  isZen(): boolean;
  setPreset(basePreset: PresetId): ThemeEngine;
  setSkin(skin: PresetId): ThemeEngine;
  setScope(scope: PolicyScope): ThemeEngine;
  setPersona(persona: PersonaSetting): ThemeEngine;
  setStatus(status: StatusSetting): ThemeEngine;
  setMode(mode: ColorMode): ThemeEngine;
  setCustomAvatars(customAvatars: CustomAvatars | null): ThemeEngine;
  setSurface(surface: PartialSurfaceConfig): ThemeEngine;
  setBackdrop(backdrop: PartialBackdropConfig): ThemeEngine;
  setTypingFx(typingFx: PartialTypingFxConfig): ThemeEngine;
  setOrnaments(ornaments: PartialOrnamentsConfig): ThemeEngine;
  setMascot(mascot: PartialMascotConfig): ThemeEngine;
  setPolicy(policy: PartialPolicyConfig): ThemeEngine;
}

export type BubbleEngine = ThemeEngine;

// ---------------------------------------------------------------------------
// Compiler & Legacy Effects
// ---------------------------------------------------------------------------

export interface CompileOptions extends Omit<PartialRecipe, 'recipe'> {
  recipe?: string | PartialRecipe;
  target?: HostTarget;
  characterPack?: string | boolean;
  builtinAvatars?: CustomAvatars;
  lean?: boolean;
  bundleAllModules?: boolean;
}

export interface BuildArtifactsOptions extends CompileOptions {
  out?: string;
}

export interface EffectHandle {
  update(patch?: Record<string, unknown>): void;
  destroy(): void;
}

export interface SnowEffectOptions {
  intensity?: SnowfallIntensity;
}

export interface FrostCardOptions {
  role?: SurfaceRole;
  mode?: ResolvedColorMode;
  interactive?: boolean;
}

export interface FrostEffectController {
  mountCardFrost(host: Element, options?: FrostCardOptions): EffectHandle;
}

export interface SakuraComposerOptions {
  mode?: ResolvedColorMode;
}

export interface SakuraController {
  mountComposerPetals(host: Element, options?: SakuraComposerOptions): EffectHandle;
}

export interface SparkleComposerOptions {
  persona?: PersonaId;
}

export interface SparkleController {
  mountComposerSparkles(host: Element, options?: SparkleComposerOptions): EffectHandle;
}

// ---------------------------------------------------------------------------
// Hosts, Adapters, CDP, Doctor, Launch, Watch, Backup, Autostart & Relaunch
// ---------------------------------------------------------------------------

export interface HostConfig {
  readonly id: HostTarget;
  readonly name: string;
  readonly defaultPersona: BuiltinPersonaId;
  readonly defaultPort: number | null;
  readonly profileNames: readonly string[];
  readonly selectors: string | null;
  readonly attach: string;
  readonly launch: Readonly<Partial<Record<'darwin' | 'win32' | 'linux', string>>>;
  readonly matchesUrl?: (url: URL, type: string, title?: string) => boolean;
  readonly matchesDocument?: () => unknown;
}

export interface HostRuntimeContext {
  metrics?: { model?: string };
  onCleanup?: (cleanup: () => void) => void;
}

export type AttachRuntimeHandle = Omit<ThemeEngine, 'mount' | 'refresh'>;

export interface CodexThemeIntegrationPayload {
  css: string;
  js: string;
}

export interface CodexThemeOptions extends CompileOptions {
  userDir?: string;
  studio?: boolean;
}

export interface IntegrationFileInspection {
  path: string;
  exists?: boolean;
  installed: boolean;
  error: string | null;
}

export interface CodexThemeInstallResult {
  userDir: string;
  changed: string[];
}

export interface CdpProbeOptions {
  target?: DesktopTarget;
  port?: number | string;
  portFile?: string;
  appPath?: string;
  signal?: AbortSignal;
}

export interface CdpProbeResult {
  target: DesktopTarget;
  reachable: boolean;
  port: number | null;
  windowCount: number;
  totalTargets: number;
  status: 'ready' | 'no-chat-window' | 'unreachable';
  error: string | null;
}

export interface CdpInjectOptions extends CompileOptions {
  target?: DesktopTarget;
  port?: number | string;
  portFile?: string;
  appPath?: string;
  clean?: boolean;
  watchDigest?: string;
  deferToHostIntegration?: boolean;
  timeoutMs?: number;
  signal?: AbortSignal;
}

export interface CdpTargetFailure {
  id: string;
  error: string;
}

export interface CdpInjectResult {
  port: number;
  targets: string[];
  clean: boolean;
  updated: string[];
  unchanged?: string[];
  hostManaged?: string[];
  skipped: string[];
  failed: CdpTargetFailure[];
}

export interface DetectInstalledAppOptions {
  platform?: HostPlatform;
  exists?: (path: string) => boolean;
  env?: Record<string, string | undefined>;
  appPath?: string;
  homeDir?: string;
}

export interface DetectInstalledAppResult {
  installed: boolean;
  appPath: string | null;
}

export interface DoctorOptions {
  target?: DesktopTarget;
  port?: number | string;
  portFile?: string;
  userDir?: string;
  nodeVersion?: string;
  platform?: HostPlatform;
  exists?: (path: string) => boolean;
  env?: Record<string, string | undefined>;
  appPath?: string;
  probe?: (options: CdpProbeOptions) => Promise<CdpProbeResult>;
  detectApp?: (target: DesktopTarget, options?: DetectInstalledAppOptions) => DetectInstalledAppResult | Promise<DetectInstalledAppResult>;
  inspectAutostart?: (options?: AutostartOptions) => AutostartStatus | Promise<AutostartStatus>;
}

export interface DoctorNodeCheck {
  ok: boolean;
  current: string;
  required: string;
}

export interface DoctorPortFileCheck {
  path: string;
  exists: boolean;
}

export interface DoctorSavedRecipeCheck {
  path: string;
  exists: boolean;
  valid: boolean;
  error: string | null;
  recipe?: Recipe;
}

export interface DoctorHostReport {
  target: DesktopTarget;
  installed: boolean;
  appPath: string | null;
  savedRecipe: DoctorSavedRecipeCheck;
  portFiles: DoctorPortFileCheck[];
  cdp: CdpProbeResult;
  status: 'ready' | 'not-connected' | 'no-chat-window' | 'corrupt';
  nextSteps: string[];
  autostart?: AutostartStatus;
  codexThemeInstalled?: boolean;
  markers?: IntegrationFileInspection[];
  markersOk?: boolean;
  installedInFiles?: boolean;
}

export interface DoctorReport {
  ok: boolean;
  node: DoctorNodeCheck;
  hosts: DoctorHostReport[];
}

export interface LaunchCommandSpec {
  command: string;
  args: string[];
  appPath: string;
  displayCommand: string;
}

export interface LaunchOptions extends CompileOptions {
  target?: DesktopTarget;
  platform?: HostPlatform;
  exists?: (path: string) => boolean;
  appPath?: string;
  port?: number | string;
  dryRun?: boolean;
  noInject?: boolean;
  userDir?: string;
  wait?: number | string;
  waitMs?: number | string;
  pollIntervalMs?: number;
  probe?: (options: CdpProbeOptions) => Promise<CdpProbeResult>;
  inject?: (options: CdpInjectOptions) => Promise<CdpInjectResult>;
  isRunning?: (target: DesktopTarget, platform: HostPlatform) => boolean | Promise<boolean>;
  spawnProcess?: (command: string, args: string[], options: Record<string, unknown>) => Promise<{ unref(): void }>;
}

export interface LaunchDryRunResult extends LaunchCommandSpec {
  action: 'dry-run';
  target: DesktopTarget;
  port: number;
}

export interface LaunchResult {
  action: 'reused' | 'launched';
  target: DesktopTarget;
  port: number | null;
  probe: CdpProbeResult;
  injected: boolean;
  recipeSource?: string;
  injection?: CdpInjectResult;
}

export type WatchEvent =
  | ({ type: 'applied'; target: DesktopTarget } & CdpInjectResult)
  | { type: 'waiting'; target: DesktopTarget; error: string; status?: string; port?: number | null }
  | { type: 'relaunched'; target: DesktopTarget; pid: number; elapsedSec: number; reason: string }
  | { type: 'exempt'; target: DesktopTarget; pid: number; elapsedSec: number; reason: string }
  | { type: 'error'; target: DesktopTarget; error: string }
  | { type: 'stopped' };

export interface WatchOptions extends Omit<CompileOptions, 'target'> {
  target?: DesktopTarget | (string & {});
  port?: number | string;
  portFile?: string;
  userDir?: string;
  interval?: number | string;
  intervalMs?: number | string;
  maxBackoffMs?: number;
  autoRelaunch?: boolean;
  appPath?: string;
  relaunchController?: RelaunchController;
  deferToHostIntegration?: boolean;
  fastWatchMs?: number;
  fastWatchDurationMs?: number;
  cleanOnStop?: boolean;
  onEvent?: (event: WatchEvent) => void;
}

export interface WatchController {
  targets: DesktopTarget[];
  done: Promise<void>;
  stop(): Promise<void>;
}

export interface BackupFileEntry {
  relPath: string;
  sha256: string;
  bytes: number;
}

export interface BackupManifest {
  schemaVersion: 1;
  createdAt: string;
  platform: HostPlatform;
  files: BackupFileEntry[];
}

export interface CreateBackupOptions {
  userDir?: string;
  out?: string;
  now?: Date | number | string;
  platform?: HostPlatform;
}

export interface CreateBackupResult {
  ok: true;
  id: string;
  path: string;
  userDir: string;
  createdAt: string;
  platform: HostPlatform;
  fileCount: number;
  files: BackupFileEntry[];
}

export interface BackupSnapshotSummary {
  id: string;
  path: string;
  createdAt: string;
  fileCount: number;
}

export interface RestoreBackupOptions {
  from: string;
  userDir?: string;
  dryRun?: boolean;
  writeFileAtomic?: (destPath: string, data: Uint8Array | string, mode?: number) => void;
}

export interface RestoreBackupResult {
  ok: true;
  from: string;
  userDir: string;
  restoredCount: number;
  files: string[];
  dryRun: boolean;
}

export interface DesktopBundleLimits {
  readonly maxBundleBytes: number;
  readonly maxJsonDepth: number;
}

export interface DesktopBundle {
  schemaVersion: 1;
  createdAt: string;
  generator: 'agent-bubbles';
  hosts: Partial<Record<DesktopTarget, Recipe>>;
  sha256: string;
}

export type OmittedBundleAssetKind = 'wallpaper' | 'custom-avatar' | 'model-avatar';

export interface OmittedBundleAsset {
  target: DesktopTarget;
  path: string;
  kind: OmittedBundleAssetKind;
}

export type DesktopBundleTargetsInput =
  | DesktopTarget
  | (string & {})
  | readonly DesktopTarget[]
  | readonly string[];

export interface ExportDesktopBundleOptions {
  userDir?: string;
  targets?: DesktopBundleTargetsInput | null;
  includeInlineAssets?: boolean;
  out?: string | null;
  force?: boolean;
  platform?: HostPlatform;
  now?: Date | number | string;
}

export interface ExportDesktopBundleResult {
  ok: true;
  bundle: DesktopBundle;
  json: string;
  userDir: string;
  platform: HostPlatform;
  out: string | null;
  written: boolean;
  targets: DesktopTarget[];
  missingTargets: DesktopTarget[];
  includeInlineAssets: boolean;
  omittedAssets: OmittedBundleAsset[];
  sha256: string;
}

export type DesktopBundleIssueCode =
  | ValidationIssueCode
  | 'OVERSIZED_BUNDLE'
  | 'INVALID_JSON'
  | 'INVALID_TIMESTAMP'
  | 'INVALID_GENERATOR'
  | 'INVALID_DIGEST'
  | 'UNKNOWN_HOST'
  | 'DIGEST_MISMATCH';

export interface DesktopBundleIssue {
  path: string;
  code: DesktopBundleIssueCode;
  message: string;
}

export interface VerifyDesktopBundleValidResult {
  valid: true;
  errors: [];
  warnings: DesktopBundleIssue[];
  bundle: DesktopBundle;
  normalizedHosts: Partial<Record<DesktopTarget, Recipe>>;
  targets: DesktopTarget[];
  sha256: string;
}

export interface VerifyDesktopBundleInvalidResult {
  valid: false;
  errors: DesktopBundleIssue[];
  warnings: DesktopBundleIssue[];
  bundle: null;
  normalizedHosts: null;
  targets: [];
  sha256: null;
}

export type VerifyDesktopBundleResult =
  | VerifyDesktopBundleValidResult
  | VerifyDesktopBundleInvalidResult;

export type ImportBundleHostAction = 'create' | 'update' | 'unchanged' | 'replace-invalid';

export interface ImportDesktopBundleHostReport {
  target: DesktopTarget;
  path: string;
  action: ImportBundleHostAction;
  existed: boolean;
  changed: boolean;
  previousError?: string;
  diff: RecipeDiffSummary;
}

export interface ImportDesktopBundleOptions {
  userDir?: string;
  targets?: DesktopBundleTargetsInput | null;
  backup?: boolean;
  dryRun?: boolean;
  platform?: HostPlatform;
  writeFileAtomic?: (destPath: string, data: Uint8Array | string, mode?: number) => void;
}

export interface ImportDesktopBundleResult {
  ok: true;
  dryRun: boolean;
  userDir: string;
  platform: HostPlatform;
  targets: DesktopTarget[];
  skippedTargets: DesktopTarget[];
  backup: CreateBackupResult | null;
  backupPlanned: boolean;
  hosts: Partial<Record<DesktopTarget, ImportDesktopBundleHostReport>>;
  diffs: Partial<Record<DesktopTarget, RecipeDiffSummary>>;
  files: string[];
  appliedCount: number;
  plannedCount: number;
  sha256: string;
}

export interface AutostartIds {
  readonly macLabel: string;
  readonly linuxUnit: string;
  readonly winTaskName: string;
  readonly winVbsName: string;
}

export interface AutostartPaths {
  servicePath: string;
  stdoutPath?: string;
  stderrPath?: string;
  taskName?: string;
}

export interface AutostartOptions {
  platform?: HostPlatform;
  userDir?: string;
  homeDir?: string;
  tmpDir?: string;
  uid?: number;
  execFileSyncImpl?: (command: string, args: string[], options?: Record<string, unknown>) => unknown;
}

export interface WatchServiceArgsOptions {
  cliPath?: string;
  target?: DesktopTarget | (string & {});
  userDir?: string;
  interval?: number | string;
  appPath?: string;
  autoRelaunch?: boolean;
  deferToHostIntegration?: boolean;
  lean?: boolean;
  bundleAllModules?: boolean;
}

export interface LaunchAgentPlistOptions {
  label?: string;
  nodeExecPath: string;
  args: string[];
  pathEnv?: string;
  stdoutPath: string;
  stderrPath: string;
}

export interface SystemdUnitOptions {
  nodeExecPath: string;
  args: string[];
  pathEnv?: string;
}

export interface WindowsVbsOptions {
  nodeExecPath: string;
  args: string[];
}

export interface AutostartInstallOptions
  extends AutostartOptions,
    Omit<WatchServiceArgsOptions, 'target'>,
    Omit<CompileOptions, 'target'> {
  target?: DesktopTarget | (string & {});
  start?: boolean;
  dryRun?: boolean;
  nodeExecPath?: string;
  pathEnv?: string;
}

export interface AutostartDryRunResult {
  action: 'dry-run';
  platform: HostPlatform;
  target: string;
  servicePath: string;
  content: string;
  args: string[];
  savedRecipePaths: string[];
}

export interface AutostartInstallResult {
  ok: true;
  action: 'installed';
  platform: HostPlatform;
  targets: DesktopTarget[];
  userDir: string;
  servicePath: string;
  autoRelaunch: boolean;
  deferToHostIntegration: boolean;
  started: boolean;
  savedRecipePaths: string[];
  logs: { stdoutPath: string; stderrPath: string } | null;
}

export interface AutostartStatus {
  installed: boolean;
  running: boolean;
  matchesUserDir: boolean;
  targets: DesktopTarget[];
  autoRelaunch: boolean;
  userDir: string | null;
  servicePath: string;
  error: string | null;
}

export interface AutostartUninstallResult {
  ok: true;
  action: 'uninstalled' | 'not-installed';
  platform: HostPlatform;
  servicePath: string;
  removed: boolean;
}

export interface AutostartStatusOptions {
  target?: DesktopTarget;
  userDir?: string;
  platform?: HostPlatform;
  homeDir?: string;
  appData?: string;
  uid?: number;
  run?: (command: string, args: string[], options?: Record<string, unknown>) => unknown;
  execFileSyncImpl?: (command: string, args: string[], options?: Record<string, unknown>) => unknown;
}

export interface AutostartStatusResult {
  target: DesktopTarget;
  platform: HostPlatform;
  installed: boolean;
  running: boolean;
  servicePath: string;
  recipePath: string;
  recipeExists: boolean;
  recipeValid: boolean;
  recipeError: string | null;
  label: string;
  healthy: boolean;
  error: string | null;
  targets: DesktopTarget[];
  matchesUserDir: boolean;
  matchesTarget: boolean;
  summary: string;
}

export interface AntigravityProcessInfo {
  pid: number;
  cmd: string;
  appPath: string;
  exePath: string;
  elapsedSec: number;
  channel: 'stable' | 'insiders';
  hasCdpFlag: boolean;
  hasUpdatedFlag: boolean;
}

export interface RelaunchGuardState {
  lastRelaunchAtMs?: number;
  lastAttachedAtMs?: number;
  handledPids?: number[];
}

export interface ColdStartInput {
  proc: AntigravityProcessInfo | null | undefined;
  hasActivePort?: boolean;
  hasActiveWal?: boolean;
  guard?: RelaunchGuardState;
  externalGuard?: RelaunchGuardState;
  codexDaemonRunning?: boolean;
  nowMs?: number;
  systemUptimeSec?: number;
  daemonUptimeSec?: number;
  isIgnored?: boolean;
  coldStartWindowSec?: number;
  updatedWindowSec?: number;
  bootSystemMaxSec?: number;
  bootDaemonMaxSec?: number;
  bootProcMaxSec?: number;
  codexYieldSec?: number;
}

export interface ColdStartDecision {
  action: 'skip' | 'exempt' | 'wait' | 'relaunch';
  reason: string;
  maxWindowSec?: number;
  deltaMs?: number;
  cooldownMs?: number;
  waitUntilSec?: number;
}

export interface RelaunchControllerOptions {
  platform?: HostPlatform;
  homeDir?: string;
  appPath?: string;
  guardFile?: string;
  externalGuardFile?: string;
  now?: () => number;
  getSystemUptimeSec?: () => number;
  probeProcesses?: (options?: { platform?: HostPlatform; appPath?: string }) => AntigravityProcessInfo[];
  checkActiveWal?: (dirs?: string[], options?: Record<string, unknown>) => boolean;
  checkCodexDaemon?: (options?: { platform?: HostPlatform }) => boolean;
  isPidAlive?: (pid: number) => boolean;
  killProcess?: (pid: number, signal?: string | number) => void;
  sleep?: (ms: number) => Promise<void>;
  spawnSyncImpl?: (command: string, args: string[], options?: Record<string, unknown>) => { status: number | null; error?: Error };
  spawnImpl?: (command: string, args: string[], options?: Record<string, unknown>) => { once?: (event: string, listener: (...args: unknown[]) => void) => void; unref(): void };
}

export type RelaunchOutcome =
  | { action: 'idle' }
  | { action: 'relaunched'; pid: number; elapsedSec: number; reason: string }
  | { action: 'wait'; pid: number; elapsedSec: number; reason: string }
  | { action: 'exempt'; pid: number; elapsedSec: number; reason: string; firstNotice: boolean }
  | { action: 'error'; error: string };

export interface RelaunchController {
  maybeAutoRelaunch(options?: { hasActivePort?: boolean }): Promise<RelaunchOutcome>;
  markCdpAttached(): void;
}

// ---------------------------------------------------------------------------
// Share Links & Native Theme Export (`agent-bubbles/share`, `agent-bubbles/native-theme`)
// ---------------------------------------------------------------------------

export interface ShareEncodeResult {
  version: 1;
  token: string;
  hash: string;
  omitted: string[];
  recipe: Recipe;
}

export interface ShareDecodeResult {
  version: 1;
  recipe: Recipe;
  omitted: string[];
}

export interface NativeThemePalette {
  paper: string;
  ink: string;
  accent: string;
  muted: string;
  added: string;
  removed: string;
  warning: string;
  info: string;
  skill: string;
}

export interface ExportNativeThemeOptions {
  /** Export target format. Takes precedence over `format` if both are supplied. Defaults to `'codex'`. */
  target?: NativeThemeTarget;
  /** Alias for `target` (`'codex' | 'opencode' | 'vscode' | 'zed' | 'css-vars' | 'tailwind' | 'base16' | 'ghostty' | 'alacritty' | 'wezterm' | 'kitty' | 'warp'`). */
  format?: NativeThemeTarget;
  /** Appearance mode (`'light' | 'dark'`). Defaults to the recipe's mode (`'auto'` resolves to `'dark'`). */
  mode?: ResolvedColorMode;
  /** Optional display name used in Zed, Base16, Ghostty, Alacritty, WezTerm, Kitty, Warp, and CSS header comments/titles. */
  name?: string;
  /** Optional URL-safe slug used in filenames and `[data-theme="<slug>"]` CSS variable selectors. */
  slug?: string;
}

/** Backward-compatible alias for `ExportNativeThemeOptions`. */
export type NativeThemeOptions = ExportNativeThemeOptions;

export interface NativeThemeExport {
  target: NativeThemeTarget;
  format: NativeThemeTarget;
  mode: ResolvedColorMode;
  filename: string;
  mime: string;
  text: string;
  colors: NativeThemePalette;
}

export interface ExportNativeThemeFn {
  (recipe: PartialRecipe, options?: ExportNativeThemeOptions): NativeThemeExport;
  /** Frozen ordered list of supported native export targets. */
  readonly formats: readonly NativeThemeTarget[];
}

// ---------------------------------------------------------------------------
// Custom Element / Web Component (`agent-bubbles/web-component`)
// ---------------------------------------------------------------------------

export type FlagshipThemeId =
  | 'starship'
  | 'whale-fall'
  | 'tokyo-rain'
  | 'kyoto-autumn'
  | 'firefly-forest'
  | 'liquid-glass';

export type DeveloperClassicThemeId =
  | 'harness-focus'
  | 'catppuccin-mocha'
  | 'tokyo-night-storm'
  | 'rose-pine-moon'
  | 'nord-aurora'
  | 'gruvbox-warm'
  | 'dracula-prism'
  | 'one-dark-pro'
  | 'solarized-dusk'
  | 'monokai-pro'
  | 'everforest-moss';

export type BuiltinThemeId = PresetId | FlagshipThemeId | DeveloperClassicThemeId;

export type ChatElementMascotInput =
  | boolean
  | MascotAssetPack
  | PartialMascotConfig
  | 'on'
  | 'off'
  | 'none'
  | 'true'
  | 'false'
  | '0'
  | '1';

export type ChatElementTypingFxInput =
  | TypingFxEffect
  | PartialTypingFxConfig
  | 'off'
  | 'false'
  | '';

export interface AgentBubblesChangeEventDetail {
  reason:
    | 'mount'
    | 'attribute'
    | 'theme'
    | 'recipe'
    | 'status'
    | 'model'
    | 'mode'
    | 'typing-fx'
    | 'mascot'
    | 'zen'
    | (string & {});
  theme: string;
  recipe: Recipe;
  zen: boolean;
  status: StatusSetting;
  model: PersonaSetting;
  attribute?: string;
  oldValue?: string | null;
  newValue?: string | null;
}

export interface AgentBubblesChatElement extends HTMLElement {
  readonly engine: ThemeEngine | null;
  theme: BuiltinThemeId | (string & {});
  preset: BuiltinThemeId | (string & {});
  mode: ColorMode;
  typingFx: TypingFxEffect;
  mascot: string;
  zen: boolean;
  status: StatusSetting;
  model: PersonaSetting;
  persona: PersonaSetting;
  connectedCallback(): void;
  disconnectedCallback(): void;
  attributeChangedCallback(name: string, oldValue: string | null, newValue: string | null): void;
  setTheme(id: BuiltinThemeId | (string & {})): this;
  applyRecipe(patch?: PartialRecipe): this;
  getRecipe(): Recipe;
  auditContrast(options?: AuditRecipeContrastOptions): ContrastAuditReport;
  validate(options?: ValidateRecipeOptions): ValidationResult;
  setStatus(status: StatusSetting | (string & {})): this;
  setModel(model: PersonaSetting | (string & {}) | null | undefined): this;
  setPersona(persona: PersonaSetting | (string & {}) | null | undefined): this;
  setMode(mode: ColorMode): this;
  setTypingFx(value: ChatElementTypingFxInput): this;
  setMascot(value: ChatElementMascotInput): this;
  setZen(enabled: boolean): boolean;
  toggleZen(): boolean;
  isZen(): boolean;
  refresh(hostState?: HostState, patch?: PartialRecipe): this;
}

export interface AgentBubblesChatElementConstructor {
  new (): AgentBubblesChatElement;
  readonly prototype: AgentBubblesChatElement;
  readonly observedAttributes: readonly string[];
}

// ---------------------------------------------------------------------------
// Main Module Runtime Exports (`agent-bubbles` -> `./src/index.mjs`)
// ---------------------------------------------------------------------------

// Core compile
export declare function getThemePackManifest(): ThemePackManifest;
export declare function resolveCompileRecipe(options?: CompileOptions): Recipe;
export declare function compileThemeCss(options?: CompileOptions): string;
export declare function compileRuntimeScript(options?: CompileOptions): string;
export declare function buildArtifacts(options?: BuildArtifactsOptions): Promise<string[]>;

// Core detect
export declare function resolvePersona(
  input: unknown,
  fallback?: PersonaId,
  modelBindings?: ModelBindingsInput,
): PersonaId;
export declare function normalizeStatus<F extends string | null = 'idle'>(
  raw: unknown,
  fallback?: F,
): AgentStatus | F;

// Core engine
export declare function createBubbleEngine(root: Element | Document, options?: ThemeEngineOptions): ThemeEngine;

// Skins
export declare const SKINS: Readonly<Record<PresetId, SkinManifest>>;
export declare function listSkins(): SkinManifest[];
export declare function getSkin(id?: PresetId): SkinManifest;
export declare function readSkinCss(id?: PresetId): string;

// Personas & avatars
export declare const PERSONAS: Readonly<Record<BuiltinPersonaId, PersonaInfo>>;
export declare function listPersonas(): PersonaInfo[];
export declare function getPersona(id: string): PersonaInfo | null;
export declare function sanitizeImageUrl(input: unknown, options?: SanitizeImageUrlOptions): string | null;
export declare function resolveAvatarAsset(
  personaId: string,
  state: AvatarSlotName | (string & {}),
  customAvatars?: CustomAvatars | null,
): string | null;
export declare function loadCharacterPack(
  filePath: string,
  modelBindings?: ModelBindingsInput,
): NormalizedCustomAvatars;
export declare function renderChibiSvg(
  personaId?: PersonaId,
  state?: AgentStatus,
  opts?: ChibiSvgOptions,
): string;

// Legacy effect entry points
export declare function mountSnowEffect(root: Element | null | undefined, options?: SnowEffectOptions): () => void;
export declare function getSnowEffectInlineCode(): string;
export declare function createFrostEffectController(): FrostEffectController;
export declare function getFrostEffectInlineCode(): string;
export declare function createSparkleController(): SparkleController;
export declare function getSparkleInlineCode(): string;
export declare function createSakuraController(): SakuraController;
export declare function getSakuraInlineCode(): string;

// Antigravity codex-theme adapter & runtime
export declare function getCodexThemeIntegrationPayload(options?: CompileOptions): CodexThemeIntegrationPayload;
export declare function inspectIntegrationFile(userDir: string, type: 'css' | 'js'): IntegrationFileInspection;
export declare function installToCodexTheme(options?: CodexThemeOptions): CodexThemeInstallResult;
export declare function uninstallFromCodexTheme(options?: CodexThemeOptions): CodexThemeInstallResult;
export declare function generateRuntimeScript(options?: CompileOptions): string;

// Recipe, presets & registry
export declare const RECIPE_SCHEMA_VERSION: 2;
export declare const DEFAULT_RECIPE: Readonly<Recipe>;
export declare const BUILTIN_PRESETS: Readonly<Record<PresetId, Readonly<PartialRecipe>>>;
export declare const REGISTRY: Registry;
export declare function freezeCatalog<T>(value: T): Readonly<T>;
export declare function normalizeRecipe(input?: PartialRecipe, options?: NormalizeRecipeOptions): Recipe;
export declare function patchRecipe(
  current: Recipe,
  patch?: PartialRecipe,
  options?: NormalizeRecipeOptions,
): Recipe;
export declare function resolveSurfaceVars(
  recipe: Recipe,
  mode?: ColorMode,
  accent?: string,
): SurfaceCssVars;
export declare function recipeToCssVars(recipe: Recipe): SurfaceCssVars;

// Recipe validation & WCAG 2.1 contrast audit
export declare const VALIDATION_LIMITS: ValidationLimits;
export declare function validateRecipe(input: unknown, options?: ValidateRecipeOptions): ValidationResult;
export declare function parseHexColor(input: unknown): RgbaColor | null;
export declare function relativeLuminance(color: ContrastColorInput, backdrop?: ContrastColorInput): number;
export declare function contrastRatio(
  foreground: ContrastColorInput,
  background: ContrastColorInput,
  options?: ContrastRatioOptions,
): number;
export declare function suggestReadableAccent(
  accentHex: ContrastColorInput,
  surfaceHex: ContrastColorInput,
  options?: SuggestReadableAccentOptions,
): string;
export declare function auditRecipeContrast(
  recipe?: PartialRecipe,
  options?: AuditRecipeContrastOptions,
): ContrastAuditReport;

// Recipe diff & merge engine
export declare const RECIPE_DIFF_LAYERS: readonly RecipeDiffLayer[];
export declare function diffRecipes(
  before?: PartialRecipe,
  after?: PartialRecipe,
  options?: DiffRecipesOptions,
): RecipeDiffResult;
export declare function summarizeRecipeDiff(
  before?: PartialRecipe,
  after?: PartialRecipe,
  options?: DiffRecipesOptions,
): RecipeDiffSummary;
export declare function applyRecipeDiff(
  base: PartialRecipe | undefined,
  changes: RecipeDiffPatchInput,
  options?: ApplyRecipeDiffOptions,
): Recipe;
export declare function formatRecipeDiffText(
  diff: Pick<RecipeDiffResult, 'changes'>,
  options?: FormatRecipeDiffTextOptions,
): string;

// External theme importer
export declare const IMPORT_THEME_FORMATS: readonly ImportThemeFormat[];
export declare function detectImportFormat(input: unknown): DetectedImportThemeFormat | null;
export declare function importExternalTheme(
  input: string | Record<string, unknown>,
  options?: ImportExternalThemeOptions,
): ImportExternalThemeResult;

// OKLCH color harmony synthesizer
export declare const HARMONY_RULES: readonly HarmonyRule[];
export declare const HARMONY_VIBES: readonly HarmonyVibe[];
export declare function srgbToOklch(hex: string): OklchColor;
export declare function oklchToHex(color: OklchColorInput): string;
export declare function deriveHarmonyHues(seedHue: number, rule?: HarmonyRule): HarmonyHues;
export declare function generateHarmonyTheme(options: HarmonyThemeOptions): HarmonyThemeResult;
export declare function generateHarmonyVariants(
  seed: string,
  options?: HarmonyVariantsOptions,
): HarmonyThemeResult[];

// Signals & slots
export declare function createSignalHub(root: Element | Document, options?: SignalHubOptions): SignalHub;
export declare function isManagedNode(node: Node | null | undefined): boolean;
export declare function hasHostMutation(records: readonly MutationRecord[]): boolean;
export declare function createSlotManager(doc: Document): SlotManager;

// Mascot model matcher
export declare const BUILTIN_MODEL_BINDINGS: readonly ResolvedModelBinding[];
export declare const EXTRA_MODEL_BINDINGS: readonly ResolvedModelBinding[];
export declare function validModelId(id: unknown): id is string;
export declare function modelPattern(rule: ModelMatchRule): RegExp;
export declare function modelEntries(bindings?: ModelBindingsInput | null): ModelBinding[];
export declare function matchModel(
  label: unknown,
  bindings?: ModelBindingsInput,
  fallback?: PersonaId | null,
): ResolvedModelBinding | null;

// Hosts, CDP, doctor, launch, watch, autostart & relaunch
export declare const HOSTS: Readonly<Record<HostTarget, HostConfig>>;
export declare const TARGETS: readonly HostTarget[];
export declare function getHost(id: HostTarget | (string & {})): HostConfig;
export declare function injectIntoHost(options?: CdpInjectOptions): Promise<CdpInjectResult>;
export declare function injectIntoAntigravity(options?: Omit<CdpInjectOptions, 'target'>): Promise<CdpInjectResult>;
export declare function injectIntoCodex(options?: Omit<CdpInjectOptions, 'target'>): Promise<CdpInjectResult>;
export declare function injectIntoDsh(options?: Omit<CdpInjectOptions, 'target'>): Promise<CdpInjectResult>;
export declare function runDoctor(options?: DoctorOptions): Promise<DoctorReport>;
export declare function launchHost(options: LaunchOptions & { dryRun: true }): Promise<LaunchDryRunResult>;
export declare function launchHost(options?: LaunchOptions): Promise<LaunchResult>;
export declare function watchHost(options?: WatchOptions): WatchController;
export declare function installAutostart(options: AutostartInstallOptions & { dryRun: true }): AutostartDryRunResult;
export declare function installAutostart(options?: AutostartInstallOptions): AutostartInstallResult;
export declare function uninstallAutostart(options?: AutostartOptions): AutostartUninstallResult;
export declare function inspectAutostart(options?: AutostartOptions): AutostartStatus;
export declare function createAntigravityRelaunchController(options?: RelaunchControllerOptions): RelaunchController;
export declare function evaluateColdStartDecision(input: ColdStartInput): ColdStartDecision;

// ---------------------------------------------------------------------------
// Subpath Export Module Contracts (`package.json` `exports`)
// ---------------------------------------------------------------------------

/** Module contract for `agent-bubbles/validate` (`./src/core/validate.mjs`). */
export interface ValidateSubpathModule {
  readonly VALIDATION_LIMITS: typeof VALIDATION_LIMITS;
  validateRecipe: typeof validateRecipe;
}

/** Module contract for `agent-bubbles/contrast` (`./src/core/contrast.mjs`). */
export interface ContrastSubpathModule {
  parseHexColor: typeof parseHexColor;
  relativeLuminance: typeof relativeLuminance;
  contrastRatio: typeof contrastRatio;
  suggestReadableAccent: typeof suggestReadableAccent;
  auditRecipeContrast: typeof auditRecipeContrast;
}

/** Module contract for `agent-bubbles/diff` (`./src/core/diff.mjs`). */
export interface DiffSubpathModule {
  readonly RECIPE_DIFF_LAYERS: typeof RECIPE_DIFF_LAYERS;
  diffRecipes: typeof diffRecipes;
  summarizeRecipeDiff: typeof summarizeRecipeDiff;
  applyRecipeDiff: typeof applyRecipeDiff;
  formatRecipeDiffText: typeof formatRecipeDiffText;
}

/** Module contract for `agent-bubbles/import-theme` (`./src/core/import-theme.mjs`). */
export interface ImportThemeSubpathModule {
  readonly IMPORT_THEME_FORMATS: typeof IMPORT_THEME_FORMATS;
  detectImportFormat: typeof detectImportFormat;
  importExternalTheme: typeof importExternalTheme;
}

/** Module contract for `agent-bubbles/harmony` (`./src/core/harmony.mjs`). */
export interface HarmonySubpathModule {
  readonly HARMONY_RULES: typeof HARMONY_RULES;
  readonly HARMONY_VIBES: typeof HARMONY_VIBES;
  srgbToOklch: typeof srgbToOklch;
  oklchToHex: typeof oklchToHex;
  deriveHarmonyHues: typeof deriveHarmonyHues;
  generateHarmonyTheme: typeof generateHarmonyTheme;
  generateHarmonyVariants: typeof generateHarmonyVariants;
}

/** Module contract for `agent-bubbles/share` (`./src/core/share.mjs`). */
export interface ShareSubpathModule {
  readonly SHARE_VERSION: 1;
  readonly MAX_SHARE_TOKEN_CHARS: number;
  readonly MAX_DECOMPRESSED_BYTES: number;
  readonly MAX_JSON_DEPTH: number;
  encodeShareRecipe(inputRecipe: PartialRecipe): Promise<ShareEncodeResult>;
  decodeShareRecipe(input: string): Promise<ShareDecodeResult>;
}

/** Module contract for `agent-bubbles/native-theme` (`./src/core/native-theme.mjs`). */
export interface NativeThemeSubpathModule {
  exportNativeTheme: ExportNativeThemeFn;
}

/** Module contract for `agent-bubbles/engine` (`./src/core/engine.mjs`). */
export interface EngineSubpathModule {
  createBubbleEngine: typeof createBubbleEngine;
}

/** Module contract for `agent-bubbles/recipe` (`./src/core/recipe.mjs`). */
export interface RecipeSubpathModule {
  readonly BUILTIN_PRESETS: typeof BUILTIN_PRESETS;
  readonly REGISTRY: typeof REGISTRY;
  readonly RECIPE_SCHEMA_VERSION: typeof RECIPE_SCHEMA_VERSION;
  readonly DEFAULT_RECIPE: typeof DEFAULT_RECIPE;
  normalizeRecipe: typeof normalizeRecipe;
  patchRecipe: typeof patchRecipe;
  resolveSurfaceVars: typeof resolveSurfaceVars;
  recipeToCssVars: typeof recipeToCssVars;
}

/** Module contract for `agent-bubbles/presets` (`./src/presets/index.mjs`). */
export interface PresetsSubpathModule {
  readonly BUILTIN_PRESETS: typeof BUILTIN_PRESETS;
}

/** Module contract for `agent-bubbles/registry` (`./src/core/registry.mjs`). */
export interface RegistrySubpathModule {
  readonly REGISTRY: typeof REGISTRY;
  freezeCatalog: typeof freezeCatalog;
}

/** Module contract for `agent-bubbles/signals` (`./src/core/signals.mjs`). */
export interface SignalsSubpathModule {
  createSignalHub: typeof createSignalHub;
}

/** Module contract for `agent-bubbles/slots` (`./src/core/slots.mjs`). */
export interface SlotsSubpathModule {
  isManagedNode: typeof isManagedNode;
  hasHostMutation: typeof hasHostMutation;
  createSlotManager: typeof createSlotManager;
}

/** Module contract for `agent-bubbles/matcher` (`./src/modules/mascot/matcher.mjs`). */
export interface MatcherSubpathModule {
  readonly BUILTIN_MODEL_BINDINGS: typeof BUILTIN_MODEL_BINDINGS;
  readonly EXTRA_MODEL_BINDINGS: typeof EXTRA_MODEL_BINDINGS;
  validModelId: typeof validModelId;
  matchModel: typeof matchModel;
  modelPattern: typeof modelPattern;
  modelEntries: typeof modelEntries;
}

/** Module contract for `agent-bubbles/detect` (`./src/core/detect.mjs`). */
export interface DetectSubpathModule {
  resolvePersona: typeof resolvePersona;
  normalizeStatus: typeof normalizeStatus;
}

/** Module contract for `agent-bubbles/skins` (`./src/skins/index.mjs`). */
export interface SkinsSubpathModule {
  readonly SKINS: typeof SKINS;
  listSkins: typeof listSkins;
  getSkin: typeof getSkin;
  readSkinCss: typeof readSkinCss;
}

/** Module contract for `agent-bubbles/personas` (`./src/personas/index.mjs`). */
export interface PersonasSubpathModule {
  readonly PERSONAS: typeof PERSONAS;
  listPersonas: typeof listPersonas;
  getPersona: typeof getPersona;
  sanitizeImageUrl: typeof sanitizeImageUrl;
  resolveAvatarAsset: typeof resolveAvatarAsset;
  loadCharacterPack: typeof loadCharacterPack;
  renderChibiSvg: typeof renderChibiSvg;
}

/** Module contract for `agent-bubbles/chibi-svg` (`./src/personas/chibi-svg.mjs`). */
export interface ChibiSvgSubpathModule {
  renderChibiSvg: typeof renderChibiSvg;
  getChibiInlineCode(): string;
}

/** Module contract for `agent-bubbles/effects/snow` (`./src/effects/snow-effect.mjs`). */
export interface SnowEffectSubpathModule {
  mountSnowEffect: typeof mountSnowEffect;
  getSnowEffectInlineCode: typeof getSnowEffectInlineCode;
}

/** Module contract for `agent-bubbles/effects/frost` (`./src/effects/frost-effect.mjs`). */
export interface FrostEffectSubpathModule {
  createFrostEffectController: typeof createFrostEffectController;
  getFrostEffectInlineCode: typeof getFrostEffectInlineCode;
}

/** Module contract for `agent-bubbles/effects/sakura` (`./src/effects/sakura-effect.mjs`). */
export interface SakuraEffectSubpathModule {
  createSakuraController: typeof createSakuraController;
  getSakuraInlineCode: typeof getSakuraInlineCode;
}

/** Module contract for `agent-bubbles/effects/sparkle` (`./src/effects/sogou-sparkle.mjs`). */
export interface SparkleEffectSubpathModule {
  createSparkleController: typeof createSparkleController;
  getSparkleInlineCode: typeof getSparkleInlineCode;
}

/** Module contract for `agent-bubbles/adapters/codex-theme`. */
export interface CodexThemeSubpathModule {
  getCodexThemeIntegrationPayload: typeof getCodexThemeIntegrationPayload;
  inspectIntegrationFile: typeof inspectIntegrationFile;
  installToCodexTheme: typeof installToCodexTheme;
  uninstallFromCodexTheme: typeof uninstallFromCodexTheme;
}

/** Module contract for `agent-bubbles/adapters/codex` and `agent-bubbles/adapters/dsh`. */
export interface HostAttachSubpathModule {
  attachRuntime(config?: ThemeEngineOptions & { modules?: string[] }, host?: HostRuntimeContext): AttachRuntimeHandle | undefined;
}

/** Module contract for `agent-bubbles/adapters/doctor`. */
export interface DoctorSubpathModule {
  detectInstalledApp(target: DesktopTarget, options?: DetectInstalledAppOptions): DetectInstalledAppResult;
  runDoctor: typeof runDoctor;
  formatDoctorReport(report: Pick<DoctorReport, 'node' | 'hosts'>): string;
}

/** Module contract for `agent-bubbles/adapters/launch`. */
export interface LaunchSubpathModule {
  resolveLaunchCommand(
    target: DesktopTarget,
    options?: Pick<LaunchOptions, 'platform' | 'port' | 'appPath' | 'exists' | 'dryRun'>,
  ): LaunchCommandSpec;
  launchHost: typeof launchHost;
}

/** Module contract for `agent-bubbles/adapters/backup`. */
export interface BackupSubpathModule {
  validateBackupRelPath(relPath: string, userDir: string): string;
  createBackup(options?: CreateBackupOptions): CreateBackupResult;
  listBackups(options?: { userDir?: string }): BackupSnapshotSummary[];
  restoreBackup(options: RestoreBackupOptions): RestoreBackupResult;
}

/** Module contract for `agent-bubbles/adapters/export-bundle` (`./src/adapters/export-bundle.mjs`). */
export interface ExportBundleSubpathModule {
  readonly BUNDLE_SCHEMA_VERSION: 1;
  readonly DESKTOP_TARGETS: readonly DesktopTarget[];
  readonly BUNDLE_LIMITS: DesktopBundleLimits;
  exportDesktopBundle(options?: ExportDesktopBundleOptions): ExportDesktopBundleResult;
  verifyDesktopBundle(bundleOrJson: unknown): VerifyDesktopBundleResult;
  importDesktopBundle(
    bundleOrPath: string | DesktopBundle | Record<string, unknown>,
    options?: ImportDesktopBundleOptions,
  ): ImportDesktopBundleResult;
}

/** Module contract for `agent-bubbles/adapters/cdp`. */
export interface CdpSubpathModule {
  getPortFileCandidates(target?: DesktopTarget, appPath?: string): string[];
  getDefaultPortFile(target?: DesktopTarget): string;
  parsePort(value: number | string): number;
  probeHost(options?: CdpProbeOptions): Promise<CdpProbeResult>;
  injectIntoHost: typeof injectIntoHost;
  injectIntoAntigravity: typeof injectIntoAntigravity;
  injectIntoCodex: typeof injectIntoCodex;
  injectIntoDsh: typeof injectIntoDsh;
}

/** Module contract for `agent-bubbles/adapters/standalone-cdp`. */
export interface StandaloneCdpSubpathModule {
  getDefaultPortFile(target?: DesktopTarget): string;
  injectIntoAntigravity: typeof injectIntoAntigravity;
}

/** Module contract for `agent-bubbles/adapters/autostart`. */
export interface AutostartSubpathModule {
  readonly AUTOSTART_IDS: AutostartIds;
  getAutostartPaths(options?: Pick<AutostartOptions, 'platform' | 'homeDir' | 'userDir' | 'tmpDir'>): AutostartPaths;
  buildWatchServiceArgs(options?: WatchServiceArgsOptions): string[];
  renderLaunchAgentPlist(options: LaunchAgentPlistOptions): string;
  renderSystemdUnit(options: SystemdUnitOptions): string;
  renderWindowsVbs(options: WindowsVbsOptions): string;
  installAutostart: typeof installAutostart;
  inspectAutostart: typeof inspectAutostart;
  uninstallAutostart: typeof uninstallAutostart;
  getAutostartStatus(options?: AutostartStatusOptions): AutostartStatusResult;
}

/** Module contract for `agent-bubbles/adapters/relaunch`. */
export interface RelaunchSubpathModule {
  readonly CDP_RELAUNCH_GUARD_FILE: string;
  readonly CODEX_THEME_GUARD_FILE: string;
  parsePosixEtimeSeconds(raw: string): number;
  hasActiveConversationWal(
    conversationsDirs?: string[],
    options?: { windowSec?: number; procElapsedSec?: number; nowMs?: number; fsImpl?: Record<string, unknown> },
  ): boolean;
  evaluateColdStartDecision: typeof evaluateColdStartDecision;
  probeAntigravityProcesses(options?: {
    platform?: HostPlatform;
    appPath?: string;
    execFileSyncImpl?: (command: string, args: string[], options?: Record<string, unknown>) => string;
  }): AntigravityProcessInfo[];
  isCodexThemeDaemonRunning(options?: {
    platform?: HostPlatform;
    execFileSyncImpl?: (command: string, args: string[], options?: Record<string, unknown>) => string;
  }): boolean;
  createAntigravityRelaunchController: typeof createAntigravityRelaunchController;
}

/** Module contract for `agent-bubbles/adapters/watch`. */
export interface WatchSubpathModule {
  watchHost: typeof watchHost;
}

export type SyncDirectTarget = 'opencode' | 'zed' | 'ghostty' | 'alacritty' | 'wezterm' | 'kitty' | 'warp' | 'base16';
export type SyncPasteTarget = 'codex' | 'vscode' | 'tailwind' | 'css-vars';
export type SyncTarget = SyncDirectTarget | SyncPasteTarget;
export type SyncMode = 'dark' | 'light' | 'both';

export interface DetectedSyncTarget {
  target: SyncDirectTarget;
  kind: 'direct';
  label: string;
  detected: boolean;
  configDir: string;
  themesDir: string;
}

export interface NativeSyncWritePlan {
  target: SyncDirectTarget;
  label: string;
  kind: 'direct';
  mode: ResolvedColorMode;
  dir: string;
  filename: string;
  path: string;
  mime: string;
  exists: boolean;
  action: 'create' | 'overwrite';
  activation: string;
  bytes: number;
  colors: NativeThemeColors;
  text: string;
}

export interface NativeSyncPastePlan {
  target: SyncPasteTarget;
  label: string;
  kind: 'paste';
  mode: ResolvedColorMode;
  filename: string;
  mime: string;
  outPath: string | null;
  exists: boolean;
  action: 'paste-only' | 'write-out-dir' | 'overwrite-out-dir';
  activation: string;
  bytes: number;
  colors: NativeThemeColors;
  text: string;
}

export interface NativeSyncWrittenEntry {
  target: SyncTarget;
  kind: 'direct' | 'paste';
  mode: ResolvedColorMode;
  path: string;
  bytes: number;
  overwrote: boolean;
  backupPath: string | null;
}

export interface NativeSyncBackupEntry {
  target: SyncTarget;
  mode: ResolvedColorMode;
  sourcePath: string;
  backupPath: string;
}

export interface NativeSyncOptions {
  targets?: 'auto' | 'all' | string | readonly SyncTarget[];
  mode?: SyncMode;
  slug?: string;
  name?: string;
  homeDir?: string;
  outDir?: string | null;
}

export interface NativeSyncPlan {
  ok: true;
  dryRun: boolean;
  slug: string;
  name: string;
  modes: ResolvedColorMode[];
  homeDir: string;
  outDir: string | null;
  targetSelection: 'auto' | 'all' | 'explicit';
  detectedTargets: SyncDirectTarget[];
  availableDirectTargets: SyncDirectTarget[];
  contrast: {
    ok: boolean;
    grade: ContrastGrade;
    minRatio: number;
    modes: ResolvedColorMode[];
  };
  writes: NativeSyncWritePlan[];
  paste: NativeSyncPastePlan[];
  written: NativeSyncWrittenEntry[];
  backups: NativeSyncBackupEntry[];
}

/** Module contract for `agent-bubbles/adapters/native-sync`. */
export interface NativeSyncSubpathModule {
  readonly SYNC_DIRECT_TARGETS: readonly SyncDirectTarget[];
  readonly SYNC_PASTE_TARGETS: readonly SyncPasteTarget[];
  readonly SYNC_ALL_TARGETS: readonly SyncTarget[];
  readonly SYNC_MODES: readonly SyncMode[];
  detectSyncTargets(options?: { homeDir?: string }): DetectedSyncTarget[];
  planNativeSync(recipeInput: PartialRecipe, options?: NativeSyncOptions): NativeSyncPlan;
  executeNativeSync(plan: NativeSyncPlan, options?: { dryRun?: boolean }): NativeSyncPlan;
}

/** Module contract for `agent-bubbles/web-component` (`./src/web-component.mjs`). */
export interface WebComponentSubpathModule {
  readonly DEFAULT_ELEMENT_NAME: 'agent-bubbles-chat';
  readonly THEME_CSS_SPECIFIER: 'agent-bubbles/theme.css';
  readonly THEME_CSS_HREF: string;
  readonly BUILTIN_THEMES: Readonly<Record<BuiltinThemeId, Readonly<Recipe>>>;
  readonly AgentBubblesChatElement: AgentBubblesChatElementConstructor;
  registerAgentBubblesElement(
    name?: string,
    registry?: CustomElementRegistry,
  ): AgentBubblesChatElementConstructor | CustomElementConstructor | null;
  registerTheme(id: string, recipe: PartialRecipe): Recipe;
  resolveBuiltinTheme(id: string): Recipe | null;
  listBuiltinThemes(): string[];
  createChatElementStyles(tagName?: string): string;
  createThemeStylesheetLink(doc?: Document, href?: string): HTMLLinkElement | null;
}

/** Complete map of all `package.json` subpath exports. */
export interface PackageSubpathExports {
  './manifest': ThemePackManifest;
  './schema': Record<string, unknown>;
  './detect': DetectSubpathModule;
  './skins': SkinsSubpathModule;
  './personas': PersonasSubpathModule;
  './chibi-svg': ChibiSvgSubpathModule;
  './effects/snow': SnowEffectSubpathModule;
  './effects/frost': FrostEffectSubpathModule;
  './effects/sakura': SakuraEffectSubpathModule;
  './effects/sparkle': SparkleEffectSubpathModule;
  './adapters/codex-theme': CodexThemeSubpathModule;
  './adapters/codex': HostAttachSubpathModule;
  './adapters/dsh': HostAttachSubpathModule;
  './adapters/doctor': DoctorSubpathModule;
  './adapters/launch': LaunchSubpathModule;
  './adapters/backup': BackupSubpathModule;
  './adapters/export-bundle': ExportBundleSubpathModule;
  './adapters/cdp': CdpSubpathModule;
  './adapters/standalone-cdp': StandaloneCdpSubpathModule;
  './adapters/autostart': AutostartSubpathModule;
  './adapters/relaunch': RelaunchSubpathModule;
  './adapters/watch': WatchSubpathModule;
  './adapters/native-sync': NativeSyncSubpathModule;
  './engine': EngineSubpathModule;
  './share': ShareSubpathModule;
  './native-theme': NativeThemeSubpathModule;
  './recipe': RecipeSubpathModule;
  './validate': ValidateSubpathModule;
  './contrast': ContrastSubpathModule;
  './diff': DiffSubpathModule;
  './import-theme': ImportThemeSubpathModule;
  './harmony': HarmonySubpathModule;
  './presets': PresetsSubpathModule;
  './registry': RegistrySubpathModule;
  './signals': SignalsSubpathModule;
  './slots': SlotsSubpathModule;
  './matcher': MatcherSubpathModule;
  './web-component': WebComponentSubpathModule;
}
