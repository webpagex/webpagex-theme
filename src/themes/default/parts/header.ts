import type { ReactNode } from "react";
import { h, place, type Props } from "../markup.ts";
import { BrandLink } from "./brand.ts";
import { stringsFor } from "../strings.ts";
import { callToAction } from "./menu.ts";

/** `header`: wordmark and navigation on the left, the call to action on the right. */
export function Header({ model, part }: Props): ReactNode {
  const action = callToAction(model.menus.primary ?? []);
  return h("header", { className: "site-header" },
    h("a", { className: "skip-link", href: "#content" }, stringsFor(model.site.locale).skip),
    h("div", { className: "site-header__inner" },
      h("p", { className: "site-brand" }, BrandLink({ model, part })),
      place(part("menu")),
      action === null ? null : h("div", { className: "site-header__actions" },
        h("a", { className: "button button--primary site-header__action", href: action.href }, action.label))));
}
