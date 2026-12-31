import type { ReactNode } from "react";
import { h, shownDate, type Props } from "../markup.ts";
import { stringsFor } from "../strings.ts";

/**
 * `part-entry-list`: borderless tiles, newest first as Core ordered it. The
 * title and excerpt run together as one two-tone headline; the whole tile is
 * the link target. Each title is a level-2 heading under the page's own
 * heading; `part-entry-list-section` puts them one level lower, under a
 * section heading.
 */
export function EntryList(props: Props): ReactNode {
  return entryList(props, "h2");
}

export function SectionEntryList(props: Props): ReactNode {
  return entryList(props, "h3");
}

function entryList({ model }: Props, title: "h2" | "h3"): ReactNode {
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
      h("time", { className: "entry-card__date", dateTime: entry.publishedAt }, shownDate(entry)),
      h("div", { className: "entry-card__text" },
        h(title, { className: "entry-card__title" }, h("a", { href: entry.path }, entry.title)),
        entry.excerpt === null ? null : h("p", { className: "entry-card__excerpt" }, " ", entry.excerpt)))));
}
