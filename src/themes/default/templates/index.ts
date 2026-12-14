import type { ReactNode } from "react";
import { h, place, type Props } from "../markup.ts";
import { stringsFor } from "../strings.ts";
import { frame, hero } from "./layout.ts";

/**
 * `index`: the generic fallback, and the news index of a site whose posts
 * live on a designated Page. The company's name stays in the header; the
 * heading names the section.
 */
export function Index(props: Props): ReactNode {
  const { view, site } = props.model, text = stringsFor(site.locale);
  return frame(props, "index",
    hero(props, "list", { title: view.kind === "list" && view.heading !== site.name ? view.heading : text.latest }),
    h("section", { className: "section section--list" }, place(props.part("entry-list")), place(props.part("pagination"))));
}
