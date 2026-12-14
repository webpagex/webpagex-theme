// Presentation patterns over Core's semantic blocks. No content is inspected,
// rewritten or moved out of its single opaque slot.
const illustratedCard = ".is-style-illustrated-tile";
const cardStart = `${illustratedCard}:not(${illustratedCard} + ${illustratedCard})`;
const broadCards = `:where(${cardStart}, ${cardStart} + ${illustratedCard})`;

// Section shapes are declared block styles. A card is any tile style; the
// linked-card affordance follows whether the card heading holds the card's
// only link, which a single block-style name cannot also express.
export const card = ".wp-block-group:is(.is-style-feature-tile, .is-style-linked-tile, .is-style-illustrated-tile, .is-style-resource-tile, .is-style-showcase-tile)";
export const closingBand = ".entry-content--sections > .wp-block-group.is-style-closing-band";
export const linkedCard = ".entry-content--sections > .wp-block-group:where(:has(> h3 > a):not(:has(> :not(h3) a, > h3 a ~ a, > h3 ~ h3)))";
const storyGroup = ".is-style-image-story";
const imageStory = `.entry-content--sections > ${storyGroup}`;

export const sectionStyles = `
.entry-content--sections {
  width: 100%; display: grid; grid-template-columns: repeat(12,minmax(0,1fr)); gap: 0 var(--component-card-gap);
  padding-bottom: var(--measure-section);
}
.entry-content--sections > * { grid-column: 1 / -1; min-width: 0; margin: 0; }
.entry-content.entry-content--sections > h2 { max-width: 48rem; margin: var(--measure-section) 0 1.25rem; font-size: var(--size-m); line-height: 1.05; letter-spacing: -0.01em; }
.entry-content.entry-content--sections > h2.is-style-section-heading { margin-bottom: 0; }
.entry-content.entry-content--sections > h2:first-child { margin-top: 2rem; }
.entry-content--sections > h2 + p { max-width: 48rem; margin: 0 0 var(--component-section-intro-gap); font-size: var(--size-m); line-height: 1.05; letter-spacing: -0.01em; color: var(--color-text-muted); }
.entry-content--sections > p { max-width: 46rem; margin-bottom: 1.5rem; font-size: var(--size-lead); color: var(--color-text-muted); }
.entry-content.entry-content--sections > h3 { grid-column: 1 / 6; margin: 2rem 0; padding-top: 1.5rem; border-top: 1px solid var(--color-border); font-size: 1.35rem; line-height: 1.3; }
.entry-content--sections > h3 + p { grid-column: 6 / -1; margin: 2rem 0; padding-top: 1.5rem; border-top: 1px solid var(--color-border); font-size: 1rem; }
/* Ordinary feature cards. Only linked headings have an arrow and a stretched link. */
.entry-content--sections > .wp-block-group { grid-column: span 4; position: relative; min-width: 0; margin: 0 0 var(--component-card-gap); padding: var(--component-card-inset); background: var(--card-surface, var(--color-surface)); border: 1px solid var(--component-card-border); border-radius: var(--shape-tile); transition: background-color var(--motion-fast) var(--motion-ease); }
.entry-content--sections > .wp-block-group > h3 { margin: 0 0 var(--component-card-heading-gap); font-size: var(--size-card); line-height: 1.166667; letter-spacing: 0; }
.entry-content--sections > .wp-block-group > h3 + p { margin: 0; font-size: 1rem; line-height: 1.5; color: var(--color-text-muted); }
${linkedCard} > h3 a { color: var(--color-text); text-decoration: none; }
${linkedCard} > h3 a::after { content: ""; position: absolute; inset: 0; z-index: 1; border-radius: var(--shape-tile); }
${linkedCard} > h3 a:focus-visible::after { outline: 2px solid var(--color-focus); outline-offset: -3px; }
${linkedCard} > h3 { padding-right: 2.5rem; }
${linkedCard}::after { content: "↗" / ""; position: absolute; top: var(--component-card-inset); right: var(--component-card-inset); display: grid; place-items: center; width: 2rem; height: 2rem; border-radius: var(--shape-button); background: var(--color-canvas); font-size: 1.125rem; }
.entry-content--sections > .is-style-illustrated-tile { display: flex; flex-direction: column; overflow: hidden; padding-bottom: 0; }
.entry-content--sections > .is-style-illustrated-tile > figure { margin: auto calc(-1 * var(--component-card-inset)) 0; padding-top: 2rem; }
.entry-content--sections > .is-style-illustrated-tile > figure img { width: 100%; border-radius: 0; }
.entry-content--sections > .wp-block-group${broadCards} { grid-column: span 6; }
/* A group of label/caption groups is a compact values band, not a feature grid. */
.entry-content--sections > .is-style-figures-band { grid-column: 1 / -1; display: grid; grid-template-columns: repeat(4,minmax(0,1fr)); gap: 2rem; background: none; padding: 2rem 0; margin: 3rem 0 0; border-block: 1px solid var(--color-border); border-inline: 0; border-radius: 0; }
.entry-content--sections > .is-style-figures-band > .wp-block-group { margin: 0; padding: 0; background: none; border-radius: 0; }
.entry-content--sections > .is-style-figures-band h3 { font-size: 1.375rem; margin: 0 0 0.625rem; }
.entry-content--sections > .is-style-figures-band p { margin: 0; color: var(--color-text-muted); font-size: var(--size-small); }
/* Grouped headings keep a full text column when they do not match a layout. */
.entry-content--sections > :is(.is-style-image-story, .is-style-closing-band, .is-style-structured-panel) { grid-column: 1 / -1; }
/* The grid accepts only a heading, introduction, figure and optional link paragraph. */
${imageStory} { grid-column: 1 / -1; display: grid; grid-template-columns: repeat(12,minmax(0,1fr)); grid-template-rows: 1fr auto auto auto 1fr; gap: 1rem 1.5rem; margin: var(--measure-section) 0 0; padding: 0; background: none; border: 0; }
${imageStory} > h2 { grid-column: 1 / 6; grid-row: 2; align-self: start; margin: 0; font-size: var(--size-s); line-height: 1.142857; letter-spacing: -0.01em; }
${imageStory} > p { grid-column: 1 / 6; grid-row: 3; margin: 0; font-size: var(--size-lead); line-height: 1.55; color: var(--color-text-muted); }
${imageStory} > figure { grid-column: 7 / -1; grid-row: 1 / -1; align-self: center; margin: 0; }
${imageStory} > figure img { width: 100%; aspect-ratio: 1.35; object-fit: contain; background: var(--color-surface); }
${imageStory}:nth-child(even of ${storyGroup}) > :is(h2,p) { grid-column: 8 / -1; }
${imageStory}:nth-child(even of ${storyGroup}) > figure { grid-column: 1 / 7; }
${imageStory} > p.wp-block-link-only:last-child { grid-row: 4; margin: 0; font-size: 1rem; }
${imageStory} > p.wp-block-link-only:last-child a { color: var(--color-link); text-decoration: none; border-bottom: 1px solid; padding-bottom: 0.3rem; }
${imageStory} > p.wp-block-link-only:last-child a::after { content: " →"; }
${imageStory} > p.wp-block-link-only:last-child a:hover { color: var(--color-link-hover); }
/* Closing conversion band: the action remains authored content. */
${closingBand} { grid-column: 1 / -1; margin: var(--measure-section) 0 0; padding: clamp(2rem,5vw,5rem); background: var(--color-accent-surface); border: 0; }
${closingBand} > h2 { max-width: 16ch; margin: 0 0 1.5rem; font-size: var(--size-l); line-height: 1.04; letter-spacing: -0.01em; }
${closingBand} > p { max-width: 36rem; color: var(--color-text-muted); }
${closingBand} > p:last-child { margin: 2rem 0 0; }
.entry-content--sections > .wp-block-link-only { margin: 1.5rem 0; }
.entry-content--sections > figure { max-width: none; margin: 0; }
.entry-content--sections > figure:first-child img { width: 100%; aspect-ratio: 1.8; object-fit: cover; border-radius: var(--shape-tile); }
.entry-content--sections > ol { display: grid; grid-template-columns: repeat(auto-fit,minmax(min(100%,15rem),1fr)); gap: 1.5rem; margin: 0; padding: 0; list-style: none; counter-reset: step; }
.entry-content--sections > ol > li { counter-increment: step; margin: 0; padding: 2rem; background: var(--color-surface); color: var(--color-text-muted); border-radius: var(--shape-tile); }
.entry-content--sections > ol > li::before { content: counter(step,decimal-leading-zero); display: block; margin-bottom: 3rem; font-family: var(--font-mono); font-size: 0.875rem; }
.entry-content--sections > ol > li > strong:first-child { display: block; margin-bottom: 1rem; font-size: var(--size-s); font-weight: 400; color: var(--color-text); }
.entry-content--sections > blockquote { margin: var(--measure-section) 0 0; padding: clamp(2rem,7vw,6rem); border: 0; border-radius: var(--shape-tile); background: var(--color-feature-surface); color: var(--color-inverse-text); }
.entry-content--sections > blockquote p { max-width: 18ch; font-size: var(--size-l); line-height: 1.08; letter-spacing: -0.01em; }
.entry-content--sections > blockquote footer { margin-top: 2rem; color: var(--color-inverse-text-muted); }
.entry-content--sections > pre { margin: 2rem 0 0; padding: clamp(1.5rem,4vw,3rem); font-size: 0.875rem; }
.entry-content--sections > table { margin: 0; width: 100%; }
/* Resource directories use compact two-column cards; showcases give each
   illustrated choice half the canvas. Both reuse the same Core block shape. */
.entry--resource .entry-content--sections > ${card},
.entry--showcase .entry-content--sections > ${card} { grid-column: span 6; }
.entry--resource .entry-content--sections > ${card} { border: 0; border-top: 1px solid var(--color-border); border-radius: 0; --card-surface: transparent; padding-left: 0; }
.entry--showcase .entry-content--sections > ${card} { --card-surface: var(--color-accent-surface); --card-hover: var(--color-accent-surface-hover); }
/* An illustrated solution opens with a split hero. Core's slot stays opaque
   and occurs once; its neutral div simply shares the article grid. */
.entry--solution:has(> .entry-content--sections > .is-style-lead-image) {
  display: grid; grid-template-columns: repeat(12,minmax(0,1fr)); gap: 0 var(--component-card-gap);
  width: 100%; max-width: calc(var(--measure-page) + 2 * var(--measure-gutter));
  margin-inline: auto; padding: 0 var(--measure-gutter) var(--measure-section);
}
.entry--solution:has(> .entry-content--sections > .is-style-lead-image) > .hero {
  grid-column: 1 / 7; grid-row: 1; margin: 0; align-self: center;
}
.entry--solution:has(> .entry-content--sections > .is-style-lead-image) .hero__inner { padding: 5rem 2rem 5rem 0; }
.entry--solution:has(> .entry-content--sections > .is-style-lead-image) .hero__title { font-size: var(--size-l); max-width: 18ch; }
.entry--solution:has(> .entry-content--sections > .is-style-lead-image) > .entry-content--sections { display: contents; }
.entry--solution .entry-content--sections > .is-style-lead-image { grid-column: 7 / -1; grid-row: 1; align-self: center; margin-block: 3rem; }
.entry--solution .entry-content--sections > .is-style-lead-image img { aspect-ratio: 1.15; object-fit: contain; background: var(--color-surface); }
.entry--solution:has(> .entry-content--sections > .is-style-lead-image) > .entry-evidence { grid-column: 1 / -1; margin-top: 2rem; padding: 0; }
@media (max-width: 64rem) {
 .entry-content--sections { --component-card-inset: var(--component-card-inset-compact); }
 ${imageStory} { gap: 1rem; }
}
@media (max-width: 48rem) {
 .entry--solution:has(> .entry-content--sections > .is-style-lead-image) { column-gap: 0; }
 .entry--solution:has(> .entry-content--sections > .is-style-lead-image) > .hero { grid-column: 1 / -1; }
 .entry--solution:has(> .entry-content--sections > .is-style-lead-image) .hero__inner { padding: 3rem 0 2.5rem; }
 .entry--solution .entry-content--sections > .is-style-lead-image { grid-column: 1 / -1; grid-row: 2; margin: 0; }
 .entry--solution .entry-content--sections > .is-style-lead-image img { aspect-ratio: 1.6; }

 .entry-content--sections { column-gap: 0; }
 .entry-content--sections > .wp-block-group,
 .entry-content--sections > .wp-block-group${broadCards},
 .entry--resource .entry-content--sections > ${card},
 .entry--showcase .entry-content--sections > ${card} { grid-column: 1 / -1; }
 .entry-content--sections > .is-style-figures-band { grid-template-columns: repeat(2,minmax(0,1fr)); gap: 2rem 1rem; }
 ${imageStory} { display: flex; flex-direction: column; gap: 1.25rem; }
 ${imageStory} > h2 { align-self: auto; }
 ${imageStory} > figure { order: 4; width: 100%; margin-top: 1rem; }
 ${imageStory} > figure img { aspect-ratio: 1.6; object-fit: contain; }
 .entry-content.entry-content--sections > h3 { grid-column: 1 / -1; margin: 1.5rem 0 0.75rem; }
 .entry-content--sections > h3 + p { grid-column: 1 / -1; margin: 0; padding: 0; border: 0; }
 .entry-content--sections > figure:first-child img { aspect-ratio: 1.6; object-fit: contain; }
 .entry-content--sections > table { font-size: 0.8rem; }
}
`;
