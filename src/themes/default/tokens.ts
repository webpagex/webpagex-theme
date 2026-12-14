// Paper white surfaces, graphite type and a signal-orange accent.
// Every action owns its foreground/background pair in both contexts.
// The host-side artwork generator consumes this same token export.
const palette = Object.freeze({
  white: "#ffffff", paper: "#f7f7f6", fog: "#efefed", fogHover: "#e8e7e5",
  ink: "#101010", muted: "#565652", line: "#dddbd7",
  signal: "#ff521b", signalHover: "#fc4c16", signalPressed: "#f0440d",
  black: "#111111", charcoal: "#222222", charcoalHover: "#383838",
  inverseMuted: "#c5c4c1", inverseRule: "#464646",
});

const primaryAction = Object.freeze({
  primaryBackground: palette.signal, primaryHover: palette.signalHover, primaryPressed: palette.signalPressed,
  primaryText: palette.ink,
});

export const tokens = Object.freeze({
  color: Object.freeze({
    canvas: palette.white, surface: palette.paper, surfaceHover: palette.fog,
    accentSurface: palette.fog, accentSurfaceHover: palette.fogHover,
    text: palette.ink, textMuted: palette.muted, border: palette.line,
    brand: primaryAction.primaryBackground, brandHover: primaryAction.primaryHover, brandPressed: primaryAction.primaryPressed,
    link: palette.ink, linkHover: palette.muted,
    inverseSurface: palette.black, featureSurface: palette.charcoal,
    inverseText: palette.white, inverseTextMuted: palette.inverseMuted, inverseBorder: palette.inverseRule,
    focus: palette.ink, focusInverse: palette.white,
    selection: palette.signal, selectionText: palette.ink,
  }),
  action: Object.freeze({
    ...primaryAction,
    secondaryBackground: palette.paper, secondaryHover: palette.fog, secondaryPressed: palette.fogHover,
    secondaryText: palette.ink,
  }),
  inverseAction: Object.freeze({
    ...primaryAction,
    secondaryBackground: palette.charcoal, secondaryHover: palette.charcoalHover, secondaryPressed: palette.inverseRule,
    secondaryText: palette.white,
  }),
  component: Object.freeze({
    actionInset: "1rem", actionLargeInset: "1.25rem", cardInset: "2rem", cardInsetCompact: "1.5rem",
    cardGap: "1.5rem", cardHeadingGap: "0.75rem", sectionIntroGap: "4rem", heroTop: "4rem",
    cardBorder: "rgb(33 33 33 / 0.1)",
  }),
  font: Object.freeze({
    sans: '"Instrument Sans", "Helvetica Neue", Arial, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans CJK SC", sans-serif',
    mono: '"SF Mono", ui-monospace, Menlo, Consolas, monospace',
  }),
  weight: Object.freeze({ body: "400", heading: "400", control: "400" }),
  size: Object.freeze({
    xl: "clamp(2.65rem, 1.4rem + 4.2vw, 4.75rem)",
    l: "clamp(2.25rem, 1.5rem + 2.6vw, 3rem)",
    m: "clamp(2rem, 1.4rem + 2vw, 2.5rem)",
    s: "clamp(1.5rem, 1.3rem + 0.7vw, 1.75rem)",
    xs: "1.5rem", lead: "1.125rem", body: "1rem", small: "0.875rem", eyebrow: "0.75rem", card: "1.5rem",
  }),
  space: Object.freeze({ xs: "0.5rem", sm: "0.75rem", md: "1rem", lg: "1.5rem", xl: "2rem" }),
  measure: Object.freeze({ page: "82rem", reading: "42.5rem", gutter: "clamp(1rem, 4.45vw, 4rem)", section: "clamp(4rem, 9vw, 7rem)", header: "4rem", control: "2.75rem", controlLarge: "3.25rem" }),
  shape: Object.freeze({ tile: "2px", button: "2px", buttonLarge: "0px", focus: "2px" }),
  motion: Object.freeze({ fast: "160ms", ease: "cubic-bezier(0.2, 0, 0, 1)" }),
  shadow: Object.freeze({ menu: "0 12px 36px -12px rgb(25 25 25 / 0.16)" }),
});

const kebab = (value: string): string => value.replace(/[A-Z]/g, letter => `-${letter.toLowerCase()}`);

/** Palette presets: slug, display name and the color token that supplies the value. */
export const colorPresets = Object.freeze([
  ["canvas", "Canvas", "canvas"],
  ["surface", "Surface", "surface"],
  ["surface-hover", "Surface hover", "surfaceHover"],
  ["accent-surface", "Accent surface", "accentSurface"],
  ["ink", "Ink", "text"],
  ["muted", "Muted", "textMuted"],
  ["border", "Border", "border"],
  ["brand", "Brand", "brand"],
  ["brand-hover", "Brand hover", "brandHover"],
  ["inverse-surface", "Inverse surface", "inverseSurface"],
  ["feature-surface", "Feature surface", "featureSurface"],
  ["inverse-text", "Inverse text", "inverseText"],
] as const satisfies readonly (readonly [string, string, keyof typeof tokens.color])[]);

/**
 * Custom-property declarations for one semantic token group. A token named in
 * `aliases` is defined by that reference (a preset variable or another token)
 * instead of its literal, so Site preset values reach it.
 */
export function declarations(
  group: string,
  values: Readonly<Record<string, string>>,
  aliases: Readonly<Record<string, string>> = {},
): string {
  return Object.entries(values).map(([name, value]) => `  --${group}-${kebab(name)}: ${aliases[name] ?? value};`).join("\n");
}
