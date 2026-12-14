import type { ReactNode } from "react";
import { h, isoDate, type Props } from "../markup.ts";
import { stringsFor } from "../strings.ts";

/**
 * `part-entry-list`: borderless tiles, newest first as Core ordered it. The
 * title and excerpt run together as one two-tone headline; the whole tile is
 * the link target.
 */
export function EntryList({ model }: Props): ReactNode {
  if (model.view.kind !== "list") return null;
  const text = stringsFor(model.site.locale);
  if (model.view.entries.length === 0) return h("p", { className: "entry-list__empty" }, text.empty);
  return h("ol", { className: "entry-list" }, model.view.entries.map((entry, index) =>
    h("li", { key: index, className: "entry-card" },
      entry.cover
        ? h("div", { className: "entry-card__art" }, h("img", { ...entry.cover, loading: "lazy", decoding: "async" }))
        : h("div", { className: "entry-card__art", "aria-hidden": "true" },
            h("span", { className: "entry-card__sheet" }), h("span", { className: "entry-card__circle" })),
      h("span", { className: "tile-arrow", "aria-hidden": "true" }),
      h("time", { className: "entry-card__date", dateTime: entry.publishedAt }, isoDate(entry.publishedAt)),
      h("div", { className: "entry-card__text" },
        h("h2", { className: "entry-card__title" }, h("a", { href: entry.path }, entry.title)),
        entry.excerpt === null ? null : h("p", { className: "entry-card__excerpt" }, " ", entry.excerpt)))));
}
