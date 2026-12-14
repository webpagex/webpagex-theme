import type { ReactNode } from "react";
import type { ThemeTerm } from "../../../contract/theme-api.ts";
import { h } from "../markup.ts";

/** Category or tag links; a term without a public archive is plain text. */
export function termList(terms: readonly ThemeTerm[], kind: ThemeTerm["kind"], label: string): ReactNode {
  const selected = terms.filter(term => term.kind === kind);
  if (selected.length === 0) return null;
  return h("ul", { className: `term-list term-list--${kind}`, "aria-label": label }, selected.map((term, index) =>
    h("li", { key: index }, term.path === null ? term.name : h("a", { href: term.path, rel: "tag" }, term.name))));
}
