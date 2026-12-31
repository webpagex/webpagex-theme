import type { ReactNode } from "react";
import { h, place, type Props } from "../markup.ts";
import { stringsFor } from "../strings.ts";
import { frame, hero } from "./layout.ts";

/**
 * `front-page`: the landing page. With a static front Page, its title and
 * summary become the centered hero over a grid, with the site's calls to action,
 * and its body lays out as landing sections. Without one, the site name leads
 * into the latest entries.
 */
export function FrontPage(props: Props): ReactNode {
  const { model, slots } = props, view = model.view, text = stringsFor(model.site.locale);
  if (view.kind === "list") {
    return frame(props, "front",
      hero(props, "landing", { title: model.site.name, lead: model.site.tagline, action: true }),
      h("section", { className: "section" },
        h("h2", { className: "section__title" }, text.latest),
        place(props.part("entry-list", "section")), place(props.part("pagination"))));
  }
  return frame(props, "front",
    h("article", { className: "entry entry--landing" },
      hero(props, "landing", {
        title: view.title, lead: view.excerpt ?? model.site.tagline, action: true,
        eyebrow: view.title === model.site.name ? null : model.site.name,
      }),
      h("div", { className: "entry-content entry-content--sections" }, place(slots.content)),
      h("div", { className: "entry-evidence" }, place(slots.citations), place(slots.disclosure))));
}
