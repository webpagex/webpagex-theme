import type { ReactNode } from "react";
import { h, place, type Props } from "../markup.ts";
import { stringsFor } from "../strings.ts";
import { frame, hero } from "./layout.ts";

/** `archive`: category, tag, author and date archives. */
export function Archive(props: Props): ReactNode {
  const view = props.model.view;
  if (view.kind !== "list") return null;
  return frame(props, "archive",
    hero(props, "list", {
      title: view.heading,
      eyebrow: view.archive === null ? null : stringsFor(props.model.site.locale).archive[view.archive],
    }),
    h("section", { className: "section section--list" }, place(props.part("entry-list")), place(props.part("pagination"))));
}
