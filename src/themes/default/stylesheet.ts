// The one stylesheet of the Default Theme, served same-origin by the profile.
// It carries no external reference, so it holds under the profile's
// `style-src 'self'` policy without any fetch a Theme could redirect. The dot
// field and tile arrows are drawn with CSS gradients and borders.
import { colorPresets, declarations, tokens } from "./tokens.ts";
import { pageStyles } from "./page-styles.ts";
import { sectionStyles } from "./section-styles.ts";
import { interactionStyles } from "./interaction-styles.ts";

// Both action contexts inherit a Child's brand accent. Their text, focus
// and neutral secondary actions retain their explicit context pairs.
const primaryFills = {
  primaryBackground: "var(--color-brand)",
  primaryHover: "var(--color-brand-hover)",
  primaryPressed: "var(--color-brand-pressed)",
};

// Every token a preset supplies is an alias of that preset variable, so Site
// preset values and style variations change what the Theme renders.
const preset = (category: string, slug: string) => `var(--wpx--preset--${category}--${slug})`;
const presetAliases = (category: string, values: Readonly<Record<string, string>>) =>
  Object.fromEntries(Object.keys(values).map(name => [name, preset(category, name)]));
const colorAliases = {
  ...Object.fromEntries(colorPresets.map(([slug, , token]) => [token, preset("color", slug)])),
  link: "var(--color-text)", linkHover: "var(--color-text-muted)",
  focus: "var(--color-text)", focusInverse: "var(--color-inverse-text)",
  selection: "var(--color-brand)", selectionText: "var(--color-text)",
};
const actionAliases = {
  primaryText: "var(--color-text)",
  secondaryBackground: "var(--color-surface)", secondaryHover: "var(--color-surface-hover)",
  secondaryPressed: "var(--color-accent-surface-hover)", secondaryText: "var(--color-text)",
};
const inverseActionAliases = {
  primaryText: "var(--color-text)",
  secondaryBackground: "var(--color-feature-surface)", secondaryPressed: "var(--color-inverse-border)",
  secondaryText: "var(--color-inverse-text)",
};

export const stylesheet = `\
:root {
  color-scheme: light;
${declarations("color", tokens.color, colorAliases)}
${declarations("font", tokens.font, { sans: preset("font-family", "sans"), mono: preset("font-family", "mono") })}
${declarations("size", tokens.size, presetAliases("font-size", tokens.size))}
${declarations("measure", tokens.measure)}
${declarations("shape", tokens.shape)}
${declarations("action", { ...tokens.action, ...primaryFills }, actionAliases)}
${declarations("weight", tokens.weight)}
${declarations("space", tokens.space, presetAliases("spacing", tokens.space))}
${declarations("component", tokens.component)}
${declarations("motion", tokens.motion)}
${declarations("shadow", tokens.shadow, { menu: preset("shadow", "menu") })}
}
*, *::before, *::after { box-sizing: border-box; }
html { -webkit-text-size-adjust: 100%; text-size-adjust: 100%; }
body {
  margin: 0;
  font-family: var(--font-sans);
  font-size: var(--size-body);
  font-weight: var(--weight-body);
  line-height: 1.5;
  color: var(--color-text);
  background: var(--color-canvas);
  -webkit-font-smoothing: antialiased;
  -moz-osx-font-smoothing: grayscale;
}
body > main { max-width: var(--measure-reading); margin: 0 auto; padding: var(--measure-section) var(--measure-gutter); }
/* The header of a page Core writes (the search page): the way home, in line with the page and big enough to tap. */
body > header { max-width: var(--measure-reading); margin: 0 auto; padding: var(--space-sm) var(--measure-gutter) 0; }
body > header p { margin: 0; }
body > header a { display: inline-flex; align-items: center; min-height: var(--measure-control); font-weight: 600; text-decoration: none; }
/* Under that header the page's title follows its home link closely, not a whole section below. */
body > header + main { padding-top: var(--space-xl); }
::selection { background: var(--color-selection); color: var(--color-selection-text); }
a { color: inherit; text-decoration-thickness: 1px; text-underline-offset: 0.2em; }
:focus-visible { outline: 2px solid var(--color-focus); outline-offset: 3px; border-radius: var(--shape-focus); }
h1, h2, h3, h4, h5, h6 { margin: 0; font-weight: var(--weight-heading); text-wrap: balance; }
p { margin: 0 0 1.25rem; }
ul, ol { margin: 0 0 1.25rem; padding-left: 1.25rem; }
li { margin-bottom: 0.375rem; }
strong, b { font-weight: 600; }

/* Frame */
.site { min-height: 100vh; display: flex; flex-direction: column; }
.site > main { flex: 1; }
.site-header__inner, .site-footer__inner, .hero__inner, .section, .entry-content--sections, .entry-evidence {
  width: 100%;
  max-width: calc(var(--measure-page) + 2 * var(--measure-gutter));
  margin-left: auto;
  margin-right: auto;
  padding-left: var(--measure-gutter);
  padding-right: var(--measure-gutter);
}
.skip-link {
  position: absolute; left: var(--measure-gutter); top: -4rem; z-index: 10;
  padding: 0.5rem 0.875rem; font-size: var(--size-small);
  color: var(--color-inverse-text); background: var(--color-inverse-surface); border-radius: 0 0 var(--shape-button) var(--shape-button); text-decoration: none;
}
.skip-link:focus { top: 0; }
#content { scroll-margin-top: calc(var(--measure-header) + 1px); }
#content:focus { outline: none; }
.eyebrow { margin: 0 0 1.5rem; font-size: var(--size-eyebrow); line-height: 1.4; letter-spacing: 0.08em; text-transform: uppercase; color: var(--color-text-muted); }

/* Inverse surfaces provide complete semantic pairs to every descendant. */
.site-footer, .hero--spotlight, .entry-content--sections > blockquote, pre, .content-preview-banner {
  --color-focus: var(--color-focus-inverse);
  --color-link: var(--color-inverse-text); --color-link-hover: var(--color-inverse-text-muted);
${declarations("action", { ...tokens.inverseAction, ...primaryFills }, inverseActionAliases)}
}

/* Header */
.site-header { position: sticky; top: 0; z-index: 5; background: var(--color-canvas); border-bottom: 1px solid var(--color-border); }
.site-header__inner { display: flex; align-items: center; gap: 2.5rem; height: var(--measure-header); }
.site-brand { margin: 0; flex-shrink: 0; font-size: 1.375rem; font-weight: 600; letter-spacing: -0.05em; line-height: 1; }
.site-brand a { text-decoration: none; }
.site-lockup { display: inline-flex; align-items: center; max-width: 100%; }
.site-lockup__logo { display: block; width: auto; height: 2rem; max-width: min(18rem, 40vw); object-fit: contain; }
.site-lockup__name { overflow-wrap: anywhere; }
.site-nav { min-width: 0; font-size: var(--size-small); }
.site-mobile-nav { display: none; }
.menu { display: flex; align-items: center; gap: 0.25rem 2rem; margin: 0; padding: 0; list-style: none; }
.menu-item { position: relative; margin: 0; }
.menu a, .menu-disclosure > summary { display: inline-flex; align-items: center; height: 2.5rem; text-decoration: none; white-space: nowrap; }
.menu a:hover { text-decoration: underline; }
.menu a[aria-current="page"], .menu-disclosure > summary[aria-current="page"] { text-decoration: underline; }
.menu-item--parent > a::after, .menu-disclosure > summary::after { content: ""; width: 0.35em; height: 0.35em; margin-left: 0.5em; border-right: 1px solid currentColor; border-bottom: 1px solid currentColor; transform: translateY(-0.15em) rotate(45deg); }
.menu--sub {
  display: none; position: absolute; left: -1rem; top: 100%; z-index: 1;
  flex-direction: column; align-items: stretch; gap: 0; min-width: 14rem; padding: 0.5rem;
  background: var(--color-canvas); border-radius: var(--shape-tile); box-shadow: 0 0 0 1px var(--color-border), var(--shadow-menu);
}
.menu--sub a { display: flex; height: auto; padding: 0.5rem 0.625rem; border-radius: var(--shape-button); }
.menu--sub a:hover { background: var(--color-surface); text-decoration: none; }
.menu-disclosure > summary { min-height: var(--measure-control); list-style: none; cursor: pointer; }
.menu-disclosure > summary::-webkit-details-marker { display: none; }
.menu-disclosure > summary:hover { text-decoration: underline; }
.menu-disclosure[open] > .menu--sub { display: flex; }
.menu--sub .menu--sub { position: static; display: flex; padding: 0 0 0 0.75rem; box-shadow: none; }
.site-header__actions { display: flex; align-items: center; gap: 0.5rem; margin-left: auto; }

.site-nav > .menu > li > a, .site-nav > .menu > li > details > summary {
  font-family: var(--font-mono); font-size: .75rem; text-transform: uppercase; letter-spacing: -.02em;
}
.site .site-header__action {
  --control-background: var(--color-brand); --control-text: var(--color-text);
  --control-hover: var(--color-brand-hover); --control-pressed: var(--color-brand-pressed);
  font-family: var(--font-mono); font-size: .75rem; text-transform: uppercase; border-radius: 99px;
}

/* Hero */
.hero { position: relative; overflow: hidden; }
.hero__inner { position: relative; z-index: 1; padding-top: clamp(4rem, 8vw, 6.5rem); padding-bottom: clamp(3rem, 6vw, 4.5rem); }
.hero__title { max-width: 21ch; font-size: var(--size-l); line-height: 1.04; letter-spacing: -0.02em; }
.hero__lead { max-width: 40rem; margin: 1.5rem 0 0; font-size: var(--size-lead); line-height: 1.45; color: var(--color-text-muted); }
.hero__actions { display: flex; flex-wrap: wrap; gap: var(--space-sm); margin: 2rem 0 0; }
.hero--page .hero__inner { text-align: center; padding-top: 5rem; padding-bottom: 4rem; }
.hero--page .hero__title { max-width: 20ch; margin-inline: auto; font-size: var(--size-xl); }
.hero--page .hero__lead { margin-inline: auto; }
.hero--page .hero__actions { justify-content: center; }
.hero--list .hero__title { font-size: var(--size-xl); }
.hero--landing {
  margin: clamp(1.25rem, 4.5vw, 4.5rem) auto 0;
  width: min(calc(100% - 2 * clamp(1rem, 2vw, 2rem)), calc(var(--measure-page) + 2 * var(--measure-gutter)));
  border: 1px solid var(--color-border);
  background: var(--color-canvas);
}
.hero--landing .hero__inner {
  display: grid; justify-items: center; text-align: center;
  padding-block: clamp(3.3rem, 7.6vw, 7rem) clamp(3rem, 5vw, 5.4rem);
}
.hero--landing .hero__title {
  max-width: 21ch; font-size: clamp(2.65rem, 5.5vw, 5.6rem); line-height: .99; letter-spacing: -.06em; overflow-wrap: anywhere;
}
.hero--landing .hero__lead { max-width: 43rem; margin: 1.55rem 0 0; font-size: clamp(1.08rem, 2.05vw, 1.42rem); text-wrap: pretty; }
.hero--landing .eyebrow {
  width: fit-content; margin: 0 0 1.6rem; padding: .45rem .75rem; border: 1px solid var(--color-border);
  background: var(--color-canvas); font-family: var(--font-mono); color: var(--color-text);
}
.hero--landing .hero__actions { width: min(100%, 48rem); justify-content: center; flex-wrap: nowrap; margin-top: 2.1rem; }
.hero--landing .hero__actions > a { flex: 1 1 0; min-height: 3.7rem; font-size: clamp(1rem, 1.8vw, 1.25rem); }
.hero--landing .button--secondary {
  --control-background: var(--color-inverse-surface); --control-text: var(--color-inverse-text);
  --control-hover: var(--color-feature-surface); --control-pressed: var(--color-inverse-border);
}
.hero--landing::after {
  content: ""; position: absolute; inset: 0; pointer-events: none; opacity: .9;
  background-image: linear-gradient(90deg, var(--color-border) 1px, transparent 1px),
    linear-gradient(var(--color-border) 1px, transparent 1px),
    radial-gradient(circle, var(--color-border) .8px, transparent .9px);
  background-size: 12.5% 100%, 100% 2rem, .5rem .5rem;
  mask-image: radial-gradient(ellipse at center, transparent 32%, #000 97%);
}
.hero--list .hero__inner { padding-bottom: 2.5rem; }

/* Declared Page templates: presentation choices, independent of site copy. */
.hero--solution { background: var(--color-canvas); margin-bottom: 3rem; }
.hero--solution .hero__inner { display: block; }
.hero--solution .eyebrow { grid-column: 1 / -1; }
.hero--solution .hero__title { grid-row: span 2; font-size: var(--size-xl); max-width: 16ch; }
.hero--solution .hero__lead { margin-top: 1.5rem; }
.hero--solution .hero__actions { margin-top: 2rem; }
/* Shared section frame and the portable marketing patterns. */
.section { padding-bottom: var(--measure-section); }
.section__title { margin-bottom: 2.5rem; font-size: var(--size-m); }
${sectionStyles}
.entry--landing > .entry-content--sections { padding-top: clamp(1rem, 2.6vw, 2rem); }
.entry--landing > .entry-content--sections > .is-style-lead-image {
  padding: clamp(.6rem, 2vw, 1.75rem); border: 1px solid var(--color-border); background: var(--color-surface);
}
.entry--landing > .entry-content--sections > .is-style-lead-image img { aspect-ratio: 2.65; object-fit: contain; }
.entry--landing .entry-content--sections > h2 { letter-spacing: -.045em; }
.entry--landing .entry-content--sections > .is-style-illustrated-tile {
  --card-surface: var(--color-canvas);
  box-shadow: inset 0 0 0 1px var(--color-border);
}
.entry--landing .entry-content--sections > .is-style-illustrated-tile > figure { background: var(--color-surface); }

/* Reading column: news, insights and updates */
.entry--single, .entry--note { width: 100%; max-width: calc(var(--measure-reading) + 2 * var(--measure-gutter)); margin: 0 auto; padding: clamp(4rem, 8vw, 6rem) var(--measure-gutter) var(--measure-section); }
.entry-header { margin-bottom: 3rem; }
.entry-title { font-size: var(--size-l); line-height: 1.04; letter-spacing: -0.02em; }
.entry-lead { margin: 1.5rem 0 0; font-size: 1.25rem; line-height: 1.4; color: var(--color-text-muted); }
.entry-meta time { font-variant-numeric: tabular-nums; }
.entry--note .entry-title { font-size: var(--size-m); }
.entry--single .entry-content, .entry--note .entry-content { font-size: var(--size-lead); line-height: 1.6; }
.entry-footer { margin-top: 3rem; padding-top: 1.5rem; border-top: 1px solid var(--color-border); }
.term-list { display: flex; flex-wrap: wrap; gap: 0.5rem; margin: 0; padding: 0; list-style: none; font-size: var(--size-small); }
.entry-header .term-list { margin-top: 2rem; }
.term-list li { margin: 0; }
.term-list a, .term-list li:not(:has(a)) { display: inline-flex; align-items: center; height: 2rem; padding: 0 0.75rem; background: var(--color-surface); border-radius: var(--shape-button); text-decoration: none; }
.term-list a:hover { background: var(--color-surface-hover); }


.entry--single { max-width: calc(var(--measure-page) + 2 * var(--measure-gutter)); }
.entry--single .entry-header { max-width: 58rem; margin: 0 auto 3rem; text-align: center; }
.entry--single .entry-title { font-size: var(--size-xl); }
.entry--single .entry-header .term-list { justify-content: center; }
.entry--single .entry-content { max-width: var(--measure-reading); margin-inline: auto; }
.entry--single .entry-evidence, .entry--single .entry-footer { max-width: var(--measure-reading); margin-inline: auto; padding-inline: 0; }

/* Core content body */
/* A long address or word breaks rather than widening the page past a phone screen. */
.entry-header, .entry-content, .entry-card__text { overflow-wrap: anywhere; }
/* A table keeps its words whole: breaking anywhere would stack its cells a letter per line. On a narrow screen a wide table scrolls inside itself instead. */
.entry-content table { overflow-wrap: normal; }
.entry-content > :last-child { margin-bottom: 0; }
.entry-content h2 { margin: 3rem 0 1rem; font-size: var(--size-s); line-height: 1.15; letter-spacing: -0.01em; }
.entry-content h3 { margin: 2.25rem 0 0.75rem; font-size: 1.25rem; line-height: 1.25; }
.entry-content h4, .entry-content h5, .entry-content h6 { margin: 1.75rem 0 0.5rem; font-size: var(--size-body); font-weight: 500; }
.entry-content a { color: var(--color-link); text-decoration: underline; }
.entry-content a:hover { color: var(--color-link-hover); }
blockquote { margin: 2.5rem 0; padding: 0 0 0 1.5rem; border-left: 2px solid var(--color-text); font-size: var(--size-s); line-height: 1.2; letter-spacing: -0.01em; }
blockquote p { margin: 0 0 0.75rem; }
blockquote p:last-of-type { margin-bottom: 0; }
blockquote footer { margin-top: 1rem; font-size: var(--size-small); letter-spacing: 0; color: var(--color-text-muted); }
blockquote cite { font-style: normal; }
code { font-family: var(--font-mono); font-size: 0.875em; }
:not(pre) > code { padding: 0.125em 0.375em; color: var(--color-text); background: var(--color-surface); border-radius: var(--shape-focus); }
pre { margin: 2rem 0; padding: 1.25rem 1.5rem; overflow-x: auto; color: var(--color-inverse-text); background: var(--color-inverse-surface); border-radius: var(--shape-tile); font-size: var(--size-small); line-height: 1.65; tab-size: 2; }
pre code { font-size: inherit; }
figure { margin: 2.5rem 0; }
figure img, .entry-content img { display: block; max-width: 100%; height: auto; border-radius: var(--shape-tile); }
figcaption { margin-top: 0.75rem; font-size: var(--size-small); color: var(--color-text-muted); }
table { width: 100%; margin: 2rem 0; border-collapse: collapse; font-size: var(--size-small); font-variant-numeric: tabular-nums; }
caption { margin-bottom: 1rem; text-align: left; color: var(--color-text-muted); }
th, td { padding: 1rem 1rem 1rem 0; text-align: left; vertical-align: top; border-bottom: 1px solid var(--color-border); }
thead th, tr:first-child th { padding-top: 0; font-size: var(--size-eyebrow); font-weight: 400; letter-spacing: 0.08em; text-transform: uppercase; color: var(--color-text-muted); }
hr { height: 1px; margin: 3rem 0; border: 0; background: var(--color-border); }
.wp-block-group { margin: 2rem 0; padding: 1.5rem; background: var(--color-surface); border-radius: var(--shape-tile); }
.wp-block-group > :last-child { margin-bottom: 0; }

/* Portable ADR-0062 marketing blocks (zero external fetches; style-src 'self'). */
.wpx-actions { display: flex; flex-wrap: wrap; flex-wrap: balance; gap: var(--space-sm); margin-block-start: var(--space-lg); }
.wpx-action, .entry-content a.wpx-action {
  display: inline-flex; align-items: center; justify-content: center; gap: var(--space-xs);
  min-block-size: var(--measure-control); max-inline-size: 100%; padding: 0.75rem var(--component-action-inset);
  border: 1px solid transparent; border-radius: var(--shape-button);
  font-family: var(--font-sans); font-size: var(--size-small); font-weight: 500;
  line-height: 1.25; text-align: center; text-decoration: none; overflow-wrap: anywhere;
  transition: background-color var(--motion-fast) var(--motion-ease), border-color var(--motion-fast) var(--motion-ease);
}
.wpx-action-primary, .entry-content a.wpx-action-primary {
  background: var(--action-primary-background); color: var(--action-primary-text);
}
.wpx-action-secondary, .entry-content a.wpx-action-secondary {
  background: var(--action-secondary-background); color: var(--action-secondary-text); border-color: var(--color-text-muted);
}
@media (hover: hover) {
  .wpx-action-primary:hover, .entry-content a.wpx-action-primary:hover { background: var(--action-primary-hover); color: var(--action-primary-text); text-decoration: none; }
  .wpx-action-secondary:hover, .entry-content a.wpx-action-secondary:hover { background: var(--action-secondary-hover); color: var(--action-secondary-text); text-decoration: none; }
}
.wpx-action-primary:active, .entry-content a.wpx-action-primary:active { background: var(--action-primary-pressed); }
.wpx-action-secondary:active, .entry-content a.wpx-action-secondary:active { background: var(--action-secondary-pressed); }
.wpx-action:focus-visible { outline: 2px solid var(--color-focus); outline-offset: 3px; }
span.wpx-action { cursor: default; }

.wpx-hero {
  margin-block: 2.5rem; padding: clamp(2rem, 5vw, 4rem);
  background: var(--color-surface); border: 1px solid var(--color-border); border-radius: var(--shape-tile);
  display: grid; gap: clamp(1.5rem, 3vw, 3rem); align-items: center;
}
.wpx-hero-centered { text-align: center; justify-items: center; }
.wpx-hero-centered .wpx-hero-subtitle { margin-inline: auto; }
.wpx-hero-centered .wpx-actions { justify-content: center; }
.wpx-hero-banner { background: var(--color-accent-surface); border-color: var(--color-text); }
.wpx-hero-split:has(.wpx-hero-media) { grid-template-columns: minmax(0, 1.15fr) minmax(0, 1fr); }
.wpx-hero-body { min-inline-size: 0; }
.wpx-hero-headline, .entry-content h2.wpx-hero-headline { margin: 0; font-size: var(--size-l); line-height: 1.06; letter-spacing: -0.02em; }
.wpx-hero-subtitle { margin: var(--space-md) 0 0; max-inline-size: 42rem; font-size: var(--size-lead); line-height: 1.5; color: var(--color-text-muted); }
.wpx-hero-media { margin: 0; min-inline-size: 0; }
.wpx-hero-media img { display: block; inline-size: 100%; block-size: auto; aspect-ratio: 16 / 10; object-fit: cover; border-radius: var(--shape-tile); }

.wpx-cta {
  margin-block: 2.5rem; padding: clamp(1.75rem, 4vw, 3.5rem);
  border-radius: var(--shape-tile); border: 1px solid var(--color-border);
}
.wpx-cta-subtle { background: var(--color-surface); }
.wpx-cta-standard { background: var(--color-accent-surface); }
.wpx-cta-strong {
  background: var(--color-inverse-surface); color: var(--color-inverse-text); border-color: var(--color-inverse-border);
  --color-focus: var(--color-focus-inverse);
  --color-text-muted: var(--color-inverse-text-muted);
${declarations("action", { ...tokens.inverseAction, ...primaryFills }, inverseActionAliases)}
}
.wpx-cta-heading, .entry-content h2.wpx-cta-heading { margin: 0; font-size: var(--size-m); line-height: 1.12; letter-spacing: -0.015em; }
.wpx-cta-summary { margin: var(--space-sm) 0 0; max-inline-size: 40rem; font-size: var(--size-lead); color: var(--color-text-muted); }

.wpx-columns { display: grid; gap: var(--component-card-gap); margin-block: 2rem; }
.wpx-columns-2 { grid-template-columns: repeat(2, minmax(0, 1fr)); }
.wpx-columns-3 { grid-template-columns: repeat(3, minmax(0, 1fr)); }
.wpx-columns-4 { grid-template-columns: repeat(4, minmax(0, 1fr)); }
.wpx-column { min-inline-size: 0; }
.wpx-column > :first-child { margin-block-start: 0; }
.wpx-column > :last-child { margin-block-end: 0; }

.wpx-card-grid {
  display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 16rem), 1fr));
  gap: var(--component-card-gap); margin-block: 2rem;
}
.wpx-card {
  display: flex; flex-direction: column; min-inline-size: 0; padding: var(--component-card-inset-compact);
  background: var(--color-surface); border: 1px solid var(--color-border); border-radius: var(--shape-tile);
}
.wpx-card-media { margin-block-end: var(--space-md); }
.wpx-card-media img { display: block; inline-size: 100%; block-size: auto; aspect-ratio: 16 / 10; object-fit: cover; border-radius: var(--shape-tile); }
.wpx-card-title, .entry-content h3.wpx-card-title { margin: 0 0 var(--space-xs); font-size: 1.25rem; line-height: 1.25; }
.wpx-card-summary { margin: 0 0 var(--space-md); font-size: var(--size-body); line-height: 1.5; color: var(--color-text-muted); }
.wpx-card-action { margin-block-start: auto; }

.wpx-callout {
  margin-block: 2rem; padding: var(--space-lg);
  border: 1px solid var(--color-border); border-inline-start: 4px solid var(--color-text);
  border-radius: var(--shape-tile); background: var(--color-surface); color: var(--color-text);
}
.wpx-callout-info { border-inline-start-color: #1d4ed8; background: #eff6ff; }
.wpx-callout-tip { border-inline-start-color: #15803d; background: #f0fdf4; }
.wpx-callout-warning { border-inline-start-color: #b45309; background: #fffbeb; }
.wpx-callout-highlight { border-inline-start-color: var(--color-brand); background: var(--color-surface); }
.wpx-callout-title { margin: 0 0 var(--space-xs); font-size: var(--size-body); }
.wpx-callout-content { margin: 0; }
.wpx-callout > :last-child { margin-block-end: 0; }

.wpx-embed {
  display: flex; flex-direction: column; gap: var(--space-md); margin-block: 2rem; padding: var(--space-md);
  background: var(--color-surface); border: 1px solid var(--color-border); border-radius: var(--shape-tile);
}
.wpx-embed-media { min-inline-size: 0; }
.wpx-embed-media img { display: block; inline-size: 100%; block-size: auto; aspect-ratio: 16 / 9; object-fit: cover; border-radius: var(--shape-tile); }
.wpx-embed-body { display: flex; flex-direction: column; gap: 0.375rem; min-inline-size: 0; }
.wpx-embed-provider { font-family: var(--font-mono); font-size: var(--size-eyebrow); text-transform: uppercase; letter-spacing: 0.06em; color: var(--color-text-muted); }
.wpx-embed-title { font-size: 1.125rem; font-weight: 500; line-height: 1.3; overflow-wrap: anywhere; }
.wpx-embed-summary { margin: 0; font-size: var(--size-small); line-height: 1.5; color: var(--color-text-muted); }
@media (min-width: 48rem) {
  .wpx-embed:has(.wpx-embed-media) { flex-direction: row; align-items: center; }
  .wpx-embed-media { flex: 0 0 12rem; }
}

/* Core evidence slots */
.entry-evidence:empty { display: none; }
.entry--single .entry-evidence, .entry--note .entry-evidence { padding: 0; }
.entry-content--sections + .entry-evidence { margin-top: calc(-1 * var(--measure-section) + 2rem); padding-bottom: var(--measure-section); }
.citations { max-width: var(--measure-reading); margin-top: 3rem; padding-top: 1.5rem; border-top: 1px solid var(--color-border); font-size: var(--size-small); }
.citations h2 { margin: 0 0 1rem; font-size: var(--size-eyebrow); letter-spacing: 0.08em; text-transform: uppercase; color: var(--color-text-muted); }
.citations ol { margin: 0; }
.citations a { overflow-wrap: anywhere; }
.citation-key { font-weight: 500; }
.disclosure { max-width: var(--measure-reading); margin-top: 2rem; padding: 1rem 1.25rem; background: var(--color-surface); border-radius: var(--shape-tile); font-size: var(--size-small); }
.disclosure p { margin: 0; }
.content-preview-banner { margin: 0; padding: 0.625rem var(--measure-gutter); font-size: var(--size-small); text-align: center; color: var(--color-inverse-text); background: var(--color-inverse-surface); }

/* Editorial collection: a lead story followed by a quieter card grid. */
.entry-list { display: grid; grid-template-columns: repeat(2,minmax(0,1fr)); gap: 3rem 1.5rem; margin: 0; padding: 0; list-style: none; }
.entry-list__empty { padding: 3rem; background: var(--color-surface); }
.entry-card { position: relative; margin: 0; min-width: 0; }
.entry-card__text { min-width: 0; }
.entry-card:first-child { grid-column: 1 / -1; display: grid; grid-template-columns: 1.25fr 1fr; gap: 0 3rem; padding-bottom: 3rem; border-bottom: 1px solid var(--color-border); }
.entry-card__art { position: relative; overflow: hidden; height: 18rem; margin-bottom: 1.5rem; background: var(--color-accent-surface); border-radius: var(--shape-tile); }
.entry-card__art > img { display: block; width: 100%; height: 100%; object-fit: cover; }
.entry-card:first-child .entry-card__art { grid-row: 1 / 3; height: 28rem; margin-bottom: 0; }
.entry-card:nth-child(3n + 2) .entry-card__art { background: var(--color-feature-surface); }
.entry-card:nth-child(3n) .entry-card__art { background: var(--color-surface); }
.entry-card__sheet { position: absolute; width: 58%; height: 72%; top: 20%; left: 22%; transform: rotate(-9deg); border-radius: 8px; background: var(--color-canvas); box-shadow: 0 18px 30px -22px var(--color-text); }
.entry-card__sheet::before { content: ""; position: absolute; inset: 16% 12% 45%; background: repeating-linear-gradient(0deg,var(--color-border) 0 2px,transparent 2px 18px); }
.entry-card__circle { position: absolute; width: 9rem; height: 9rem; right: 10%; bottom: -2rem; border-radius: 50%; background: var(--color-brand); }
.entry-card__date { display: block; margin-bottom: 1rem; font-family: var(--font-mono); font-size: var(--size-eyebrow); color: var(--color-text-muted); }
.entry-card:first-child .entry-card__date { align-self: end; margin-top: 2rem; }
.entry-card__title { font-size: var(--size-s); line-height: 1.15; letter-spacing: -0.01em; }
.entry-card:first-child .entry-card__title { font-size: var(--size-m); }
.entry-card__title a { text-decoration: none; }
.entry-card__title a::after { content: ""; position: absolute; inset: 0; }
.entry-card__excerpt { margin: 1rem 0 0; font-size: 1rem; color: var(--color-text-muted); }
.tile-arrow { display: none; }
.pagination { display: flex; align-items: center; justify-content: space-between; gap: 1rem; margin-top: 3rem; font-size: var(--size-small); }
.pagination__gap { min-width: 5rem; }
.pagination__link { padding: 0.75rem 1rem; background: var(--color-surface); border-radius: var(--shape-button); text-decoration: none; }

/* Footer: the night field */
.site-footer { color: var(--color-inverse-text); background: var(--color-inverse-surface); font-size: var(--size-small); }
.site-footer__inner { padding-top: clamp(4rem, 8vw, 6rem); padding-bottom: 3rem; }
.site-footer p { margin: 0; }
.site-footer a { text-decoration: none; }
.site-footer a:hover { text-decoration: underline; }
.site-footer__cta { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 1.5rem; padding-bottom: 4rem; border-bottom: 1px solid var(--color-inverse-border); }
.site-footer__closing { max-width: 17ch; font-size: var(--size-l); line-height: 1.05; letter-spacing: -0.01em; }
.site-footer__brand { padding: 2rem 0 3rem; font-size: clamp(3rem,12vw,10rem); line-height: 1; letter-spacing: -0.06em; overflow-wrap: anywhere; }
.site-footer__nav { padding: 3rem 0; }
.site-footer__nav > ul { display: grid; grid-template-columns: repeat(auto-fill, minmax(11rem, 1fr)); gap: 1.5rem 1rem; margin: 0; padding: 0; list-style: none; }
.site-footer__nav li { margin: 0; }
.site-footer__nav ul ul { margin: 0.75rem 0 0; padding: 0; list-style: none; }
.site-footer__nav ul ul li { margin-bottom: 0.5rem; }
.site-footer__nav ul ul a { color: var(--color-inverse-text-muted); }
.site-footer__legal { display: flex; flex-wrap: wrap; gap: 0.75rem 2rem; padding-top: 1.5rem; border-top: 1px solid var(--color-inverse-border); font-size: 0.75rem; color: var(--color-inverse-text-muted); }
.site-footer__digest { overflow-wrap: anywhere; }
.site-footer__digest code { padding: 0; background: transparent; color: inherit; }

/* Shared interaction rules follow content and surface styles so their
   explicit colour pairs cannot be replaced by ordinary link inheritance. */
${interactionStyles}

@media (max-width: 64rem) {
  .site-header__inner { gap: 1.5rem; }
  .menu { column-gap: 1rem; }
  .hero--solution .hero__inner { gap: 0 2rem; }
  .wpx-columns-4 { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
@media (max-width: 48rem) {
  :root { --component-hero-top: 3rem; --component-section-intro-gap: 2rem; }
  .hero--solution .hero__inner { display: block; }
  .hero--solution .hero__lead { margin-top: 1.5rem; }
  .site-header { position: static; }
  #content { scroll-margin-top: 0; }
  .entry-list { grid-template-columns: 1fr; }
  .entry-card:first-child { display: block; }
  .entry-card:first-child .entry-card__art { height: 18rem; margin-bottom: 1.5rem; }
  .hero--page .hero__inner { padding-top: 3rem; }
  .entry--single .entry-content > figure:first-child { width: 100%; }
  .site-header__inner { position: relative; flex-wrap: wrap; height: auto; gap: 0 var(--space-sm); padding-block: 0.75rem; }
  .site-header__actions { margin-right: 3.5rem; }
  .site-nav { display: none; }
  .site-mobile-nav { display: block; order: 3; flex-basis: 100%; font-size: var(--size-small); }
  .site-mobile-nav summary { position: absolute; top: 0.75rem; right: var(--measure-gutter); display: grid; place-items: center; width: 2.75rem; min-height: 2.75rem; padding: 0; cursor: pointer; list-style: none; background: var(--color-surface); border-radius: var(--shape-button); }
  .site-mobile-nav summary::-webkit-details-marker { display: none; }
  .site-mobile-nav[open] { padding-top: 1rem; }
  .menu { flex-wrap: wrap; align-items: flex-start; gap: 0 1.5rem; }
  .menu--sub { position: static; display: flex; min-width: 0; padding: 0 0 0.75rem 0.75rem; box-shadow: none; }
  .menu a { white-space: normal; }
  .hero--landing::after { opacity: 0.55; }
  .hero--landing .hero__actions { flex-wrap: wrap; }
  .hero--landing .hero__actions > a { flex-basis: min(100%, 13rem); }
  .entry--landing > .entry-content--sections > .is-style-lead-image img { aspect-ratio: 1.6; }
  .wpx-hero-split:has(.wpx-hero-media) { grid-template-columns: minmax(0, 1fr); }
  .wpx-columns-2, .wpx-columns-3, .wpx-columns-4 { grid-template-columns: minmax(0, 1fr); }
  .entry-content table:not(.is-style-structured-panel > table) { display: block; max-width: 100%; overflow-x: auto; }
}
${pageStyles}

@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after { transition: none !important; }
}
@media (forced-colors: active) {
  .wpx-action, .entry-content a.wpx-action, .entry-content a.wpx-action-secondary, .wpx-callout, .wpx-embed, .wpx-card { border-color: CanvasText; }
  .wpx-action:focus-visible { outline-color: Highlight; }
}
@media print {
  .site-header, .site-footer, .pagination, .skip-link, .content-preview-banner, .hero__actions, .tile-arrow { display: none; }
  .hero--landing::after, .wp-block-group::before, .wp-block-group::after { display: none; }
}
`;
