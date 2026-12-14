// Class-based Theme actions and semantic Core-content actions share one
// component. Core content remains opaque; no classes are injected into it.
import { closingBand, linkedCard } from "./section-styles.ts";

const contentAction = `.entry-content--sections > .wp-block-link-only > a,
${closingBand} > .wp-block-link-only:last-child > a`;
const action = `:is(.button, ${contentAction})`;

export const interactionStyles = `
${action} {
  display: inline-flex; align-items: center; justify-content: center; gap: var(--space-xs);
  min-height: var(--measure-control); max-width: 100%; padding: 0.75rem var(--component-action-inset);
  border: 0; border-radius: var(--shape-button);
  background: var(--control-background, var(--action-primary-background));
  color: var(--control-text, var(--action-primary-text));
  font-family: var(--font-sans); font-size: var(--size-small); font-weight: var(--weight-control);
  line-height: 1.25; text-align: center; text-decoration: none; white-space: normal; overflow-wrap: anywhere;
  transition: background-color var(--motion-fast) var(--motion-ease);
}
${action}:visited { color: var(--control-text, var(--action-primary-text)); }
:is(.button--large, ${contentAction}) { min-height: var(--measure-control-large); font-size: var(--size-body); padding-inline: var(--component-action-large-inset); border-radius: var(--shape-button-large); }
.button--secondary {
  --control-background: var(--action-secondary-background); --control-text: var(--action-secondary-text);
  --control-hover: var(--action-secondary-hover); --control-pressed: var(--action-secondary-pressed);
}
@media (hover: hover) {
  ${action}:hover { color: var(--control-text, var(--action-primary-text)); background: var(--control-hover, var(--action-primary-hover)); text-decoration: none; }
  .entry-content--sections > .wp-block-group:has(> h3 a):hover { background: var(--card-hover, var(--color-surface-hover)); }
  .entry-card__title a:hover { text-decoration: underline; text-underline-offset: 0.15em; }
}
${action}:active { color: var(--control-text, var(--action-primary-text)); background: var(--control-pressed, var(--action-primary-pressed)); }
${action}:focus-visible { outline: 2px solid var(--color-focus); outline-offset: 3px; }
.entry-content--sections > .wp-block-group:has(> h3 a:focus-visible) { background: var(--card-hover, var(--color-surface-hover)); }
.entry-card__title a:focus-visible::after { outline: 2px solid var(--color-focus); outline-offset: 5px; }
.menu a { min-height: var(--measure-control); }
.menu--sub a:focus-visible { background: var(--color-surface); }
.pagination__link { min-height: var(--measure-control); display: inline-flex; align-items: center; border: 1px solid var(--color-border); }
.pagination__link:hover { background: var(--color-surface-hover); }
.site-footer__nav a { display: inline-flex; align-items: center; min-height: var(--measure-control); padding-block: var(--space-xs); }
.site-footer__nav ul ul li { margin-bottom: 0; }
@media (forced-colors: active) {
  ${action} { outline: 1px solid ButtonText; outline-offset: -1px; }
  ${action}:focus-visible, :focus-visible, .entry-card__title a:focus-visible::after,
  ${linkedCard} > h3 a:focus-visible::after { outline-color: Highlight; }
}
`;
