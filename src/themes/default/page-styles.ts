// Page roles change the composition of existing Core blocks. The first
// figure or code block can share the hero grid while staying in the one
// opaque content slot and in its original reading order.
const setupCard = ".is-style-setup-card";
const withLead = `:where(
  .entry--spotlight:has(> .entry-content--sections > .is-style-lead-image),
  .entry--story:has(> .entry-content--sections > .is-style-lead-image),
  .entry--technical:has(> .entry-content--sections > .is-style-setup-card)
)`;
const leadBlock = `:is(
  .entry--spotlight > .entry-content--sections > .is-style-lead-image,
  .entry--story > .entry-content--sections > .is-style-lead-image,
  .entry--technical > .entry-content--sections > ${setupCard}
)`;
const structuredPanel = ".is-style-structured-panel";
const articleWithCover = ".entry--single:has(> .entry-content > .is-style-lead-image)";

export const pageStyles = `
/* A product introduction stages its cover above a lean capability strip. */
.hero--feature { background: linear-gradient(var(--color-surface), var(--color-canvas)); }
.hero--feature .hero__inner { padding-block: clamp(3rem, 7vw, 6rem) 2rem; text-align: center; }
.hero--feature .hero__title { max-width: 24ch; margin-inline: auto; font-size: var(--size-xl); }
.hero--feature .hero__lead { margin-inline: auto; }
.hero--feature .hero__actions { justify-content: center; }
.entry--feature > .entry-content--sections > .is-style-lead-image { grid-column: 2 / -2; margin-top: 1rem; }
.entry--feature > .entry-content--sections > .is-style-lead-image img { aspect-ratio: 2; object-fit: contain; background: var(--color-accent-surface); }
.entry--feature > .entry-content--sections > .wp-block-group:is(.is-style-feature-tile, .is-style-linked-tile, .is-style-resource-tile) {
  grid-column: span 6; background: transparent; border: 0; border-top: 1px solid var(--color-border);
  border-radius: 0; padding-inline: 0; padding-bottom: 0;
}

/* Spotlight, narrative and developer pages share the asymmetric lead grid. */
${withLead} {
  display: grid; grid-template-columns: repeat(12,minmax(0,1fr)); gap: 0 var(--component-card-gap);
  max-width: calc(var(--measure-page) + 2 * var(--measure-gutter));
  margin-inline: auto; padding: 2rem var(--measure-gutter) var(--measure-section);
}
${withLead} > .hero { grid-column: 1 / 6; grid-row: 1; align-self: center; }
${withLead} > .hero .hero__inner { padding: clamp(2rem, 5vw, 5rem) 0; }
${withLead} > .entry-content--sections { display: contents; }
${withLead} > .entry-content--sections + .entry-evidence { grid-column: 1 / -1; padding: 0; margin: 2rem 0 0; }
${leadBlock} { grid-column: 7 / -1; grid-row: 1; align-self: center; margin: 0; min-width: 0; }
.hero--technical .hero__title, .hero--story .hero__title { max-width: 20ch; }
.hero--technical .hero__title { font-size: var(--size-l); }
:where(.hero--technical, .hero--story) .hero__inner { padding-bottom: 2rem; }
/* The command and its documentation stay together when the lead stacks. */
.entry--technical > .entry-content--sections > ${setupCard} {
  grid-column: 7 / -1; padding: 0; margin: 0; background: var(--color-surface); overflow: hidden;
}
.entry--technical > .entry-content--sections > ${setupCard} > pre {
  margin: 0; border-radius: 0; padding: clamp(1rem, 3vw, 2rem);
  white-space: pre-wrap; overflow-wrap: anywhere;
}
.entry--technical > .entry-content--sections > ${setupCard} > p { margin: 0; padding: 0.75rem 1.25rem; }
.entry--technical > .entry-content--sections > ${setupCard} > p a {
  display: inline-flex; align-items: center; min-height: var(--measure-control);
}
.entry--technical > .entry-content--sections > .wp-block-group:is(.is-style-feature-tile, .is-style-linked-tile, .is-style-resource-tile) { grid-column: span 6; }
.entry--story > .entry-content--sections > .is-style-lead-image img { aspect-ratio: 1.3; object-fit: contain; background: var(--color-surface); }
.entry--story > .entry-content--sections > blockquote { background: var(--color-surface); color: var(--color-text); }
.entry--story > .entry-content--sections > blockquote footer { color: var(--color-text-muted); }
.entry--story > .entry-content--sections > blockquote {
  --color-focus: var(--color-text); --color-link: var(--color-text); --color-link-hover: var(--color-text-muted);
}

/* A single dark surface brings the operational illustration into the hero. */
.hero--spotlight { background: var(--color-feature-surface); color: var(--color-inverse-text); }
.hero--spotlight .hero__title { font-size: var(--size-l); max-width: 20ch; }
.hero--spotlight :is(.hero__lead, .eyebrow) { color: var(--color-inverse-text-muted); }
.entry--spotlight:has(> .entry-content--sections > .is-style-lead-image)::before {
  content: ""; grid-area: 1 / 1 / 2 / -1; border-radius: var(--shape-tile);
  background: repeating-linear-gradient(127deg, transparent 0 5rem, rgb(255 255 255 / 0.035) 5rem 10rem), var(--color-feature-surface);
}
.entry--spotlight:has(> .entry-content--sections > .is-style-lead-image) > .hero { grid-column: 1 / 7; background: none; }
.entry--spotlight:has(> .entry-content--sections > .is-style-lead-image) > .hero .hero__inner {
  padding-inline: clamp(1.5rem, 4vw, 4rem) 0;
}
.entry--spotlight > .entry-content--sections > .is-style-lead-image {
  z-index: 1; padding: clamp(1.5rem, 4vw, 4rem) clamp(1.5rem, 4vw, 4rem) clamp(1.5rem, 4vw, 4rem) 0;
  --color-focus: var(--color-focus-inverse);
  --color-link: var(--color-inverse-text); --color-link-hover: var(--color-inverse-text-muted);
  color: var(--color-inverse-text);
}
.entry--spotlight > .entry-content--sections > .is-style-lead-image figcaption { color: var(--color-inverse-text-muted); }
.entry--spotlight > .entry-content--sections > .is-style-lead-image img { aspect-ratio: auto; object-fit: contain; }


/* Code, decision and sequence sections have their own reading patterns. */
.entry-content--sections > ${structuredPanel} {
  grid-column: 1 / -1; display: grid; grid-template-columns: minmax(0, 5fr) minmax(0, 6fr);
  column-gap: clamp(1.5rem, 5vw, 4rem); align-content: center;
  margin: clamp(3rem, 7vw, 6rem) 0 0; padding: 0; border: 0; background: none;
}
.entry-content--sections > ${structuredPanel} > h2 {
  grid-column: 1; grid-row: 1; align-self: start; margin: 0; font-size: var(--size-m); line-height: 1.05;
}
.entry-content--sections > .is-style-structured-panel { grid-template-rows: auto auto 1fr; }
.entry-content--sections > .is-style-structured-panel > p {
  grid-column: 1; grid-row: 2; margin: 1rem 0 0; align-self: start; color: var(--color-text-muted);
}
.entry-content--sections > .is-style-structured-panel > pre {
  grid-column: 2; grid-row: 1 / 4; margin: 0; min-width: 0;
  white-space: pre-wrap; overflow-wrap: anywhere;
}
.entry-content--sections > .is-style-structured-panel > table {
  grid-column: 2; grid-row: 1; margin: 0; table-layout: fixed; overflow-wrap: anywhere;
}
.entry-content--sections > .is-style-structured-panel > ol {
  grid-column: 2; grid-row: 1; margin: 0; padding-left: 1.5rem;
}
.entry-content--sections > .is-style-structured-panel > ol li {
  margin: 0; padding: 1rem 0 1rem 0.5rem; border-top: 1px solid var(--color-border);
}
.entry-content--sections > .is-style-structured-panel > ol strong { display: block; margin-bottom: 0.25rem; }

/* Directory and gallery start with the choices, with a quieter heading. */
.hero--resource .hero__inner { padding-block: clamp(3rem, 7vw, 6rem) 2rem; text-align: center; }
.hero--resource .hero__title { max-width: 26ch; margin-inline: auto; font-size: var(--size-xl); }
.hero--resource .hero__lead { max-width: 38rem; margin-inline: auto; }
.entry--resource > .entry-content--sections > .wp-block-group:is(.is-style-feature-tile, .is-style-linked-tile, .is-style-illustrated-tile, .is-style-resource-tile, .is-style-showcase-tile) { grid-column: span 3; }
.entry--resource > .entry-content--sections > .wp-block-group:is(.is-style-feature-tile, .is-style-linked-tile, .is-style-illustrated-tile, .is-style-resource-tile, .is-style-showcase-tile) > h3 { font-size: var(--size-lead); line-height: 1.3; }
.entry--resource > .entry-content--sections > .wp-block-group:has(> h3 a)::after { right: 0; background: var(--color-surface); }
.hero--showcase { background: var(--color-surface); }
.hero--showcase .hero__inner { display: grid; grid-template-columns: 7fr 4fr; align-items: end; gap: 2rem 4rem; }
.hero--showcase .hero__title { max-width: 18ch; font-size: var(--size-xl); }
.hero--showcase .hero__lead { margin: 0; }
.entry--showcase > .entry-content--sections { padding-top: 2rem; }
.entry--showcase > .entry-content--sections > .wp-block-group.is-style-illustrated-tile { --card-surface: var(--color-surface); }
.entry--showcase > .entry-content--sections > .wp-block-group.is-style-illustrated-tile:nth-child(2) { --card-surface: var(--color-accent-surface); }

/* News and articles give headlines and dates a distinct editorial rhythm. */
.site--index .hero--list { background: var(--color-surface); }
.site--index .section--list { padding-top: 2rem; }
${articleWithCover} {
  display: grid; grid-template-columns: repeat(12,minmax(0,1fr)); gap: 0 var(--component-card-gap);
}
${articleWithCover} > .entry-header { grid-column: 1 / 6; grid-row: 1; text-align: left; margin: 0; align-self: center; }
${articleWithCover} .entry-title { font-size: var(--size-l); }
${articleWithCover} .entry-header .term-list { justify-content: flex-start; }
${articleWithCover} > .entry-content { display: contents; }
${articleWithCover} > .entry-content > * { grid-column: 5 / -1; width: 100%; max-width: var(--measure-reading); min-width: 0; overflow-wrap: anywhere; }
${articleWithCover} > .entry-content > .is-style-lead-image {
  grid-column: 7 / -1; grid-row: 1; max-width: none; margin: 0; align-self: center;
}
${articleWithCover} > .entry-content > .is-style-lead-image img { width: 100%; }
${articleWithCover} > .entry-content > .is-style-lead-image + * { margin-top: clamp(2.5rem, 6vw, 5rem); }
${articleWithCover} > :is(.entry-evidence, .entry-footer) { grid-column: 5 / -1; width: 100%; margin-inline: 0; }

@media (max-width: 64rem) {
  .entry--resource > .entry-content--sections > .wp-block-group:is(.is-style-feature-tile, .is-style-linked-tile, .is-style-illustrated-tile, .is-style-resource-tile, .is-style-showcase-tile) { grid-column: span 6; }
}
@media (max-width: 48rem) {
  ${withLead}, ${articleWithCover} { column-gap: 0; }
  ${withLead} { padding-top: 1rem; }
  ${withLead} > .hero, .entry--spotlight:has(> .entry-content--sections > .is-style-lead-image) > .hero {
    grid-column: 1 / -1;
  }
  ${withLead} > .hero .hero__inner { padding-block: 2rem; }
  ${leadBlock} { grid-column: 1 / -1; grid-row: 2; }
  .entry--spotlight:has(> .entry-content--sections > .is-style-lead-image)::before { grid-row: 1 / 3; }
  .entry--spotlight:has(> .entry-content--sections > .is-style-lead-image) > .hero .hero__inner { padding-inline: 1.5rem; }
  .entry--spotlight > .entry-content--sections > .is-style-lead-image { padding: 0 1.5rem 1.5rem; }
  .entry--technical > .entry-content--sections > ${setupCard},
  .entry--technical > .entry-content--sections > .wp-block-group:is(.is-style-feature-tile, .is-style-linked-tile, .is-style-resource-tile),
  .entry--feature > .entry-content--sections > .is-style-lead-image,
  .entry--feature > .entry-content--sections > .wp-block-group:is(.is-style-feature-tile, .is-style-linked-tile, .is-style-resource-tile),
  .entry--resource > .entry-content--sections > .wp-block-group:is(.is-style-feature-tile, .is-style-linked-tile, .is-style-illustrated-tile, .is-style-resource-tile, .is-style-showcase-tile) { grid-column: 1 / -1; }
  .entry--feature > .entry-content--sections > .is-style-lead-image img { aspect-ratio: 1.6; }
  .entry-content--sections > ${structuredPanel} {
    display: flex; flex-direction: column; gap: 1rem;
  }
  .entry-content--sections > .is-style-structured-panel > p { margin: 0; }
  .hero--showcase .hero__inner { grid-template-columns: minmax(0, 1fr); gap: 1rem; padding-block: 3rem; }
  ${articleWithCover} > .entry-header,
  ${articleWithCover} > .entry-content > *,
  ${articleWithCover} > .entry-content > .is-style-lead-image,
  ${articleWithCover} > :is(.entry-evidence, .entry-footer) { grid-column: 1 / -1; }
  ${articleWithCover} > .entry-content > .is-style-lead-image { grid-row: 2; margin-top: 2rem; }
}
`;
