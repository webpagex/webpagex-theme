import type { ReactNode } from "react";
import { h, place, type Props } from "../markup.ts";
import { callToAction, navigationItems } from "../parts/menu.ts";

/** Every template shares one page frame: header slot, one `main`, footer slot. */
export function frame(props: Props, variant: string, ...children: ReactNode[]): ReactNode {
  return h("div", { className: `site site--${variant}` },
    place(props.part("header")),
    h("main", null, h("div", { id: "content", tabIndex: -1, className: "site-content" }, ...children)),
    place(props.part("footer")));
}

export interface HeroContent {
  readonly title: string;
  readonly lead?: string | null;
  readonly eyebrow?: ReactNode;
  /** Repeat the site's call to action under the headline. */
  readonly action?: boolean;
}

/** The opening band presents a headline, optional lead and authored navigation actions. */
export function hero(props: Props, variant: string, content: HeroContent): ReactNode {
  const action = content.action ? callToAction(props.model.menus.primary ?? []) : null;
  const secondary = content.action ? navigationItems(props.model.menus.primary ?? []).find(item => !item.current && item.href !== action?.href) : null;
  return h("header", { className: `hero hero--${variant}` },
    h("div", { className: "hero__inner" },
      content.eyebrow ? h("p", { className: "eyebrow" }, content.eyebrow) : null,
      h("h1", { className: "hero__title" }, content.title),
      content.lead ? h("p", { className: "hero__lead" }, content.lead) : null,
      action === null || action.current ? null : h("p", { className: "hero__actions" },
        h("a", { className: "button button--primary button--large", href: action.href }, action.label),
        secondary ? h("a", { className: "button button--secondary button--large", href: secondary.href }, secondary.label, " →") : null)));
}
