import { Fragment, type ReactNode } from "react";
import type { ThemeMenuItem } from "../../../contract/theme-api.ts";
import { h, type Props } from "../markup.ts";
import { stringsFor } from "../strings.ts";

export function callToAction(primary: readonly ThemeMenuItem[]): ThemeMenuItem | null {
  if (primary.some(item => item.primaryAction !== undefined)) return primary.find(item => item.primaryAction) ?? null;
  const last = primary.at(-1);
  return primary.length >= 2 && last !== undefined && last.children.length === 0 ? last : null;
}

/** The primary items that are navigation, not the call to action. */
export function navigationItems(primary: readonly ThemeMenuItem[]): readonly ThemeMenuItem[] {
  const action = callToAction(primary);
  return action ? primary.filter(item => item !== action) : primary;
}

function itemLink(item: ThemeMenuItem): ReactNode {
  return h("a", { href: item.href, ...(item.current ? { "aria-current": "page" } : {}) }, item.label);
}

function items(values: readonly ThemeMenuItem[], depth: number, desktop = false): ReactNode {
  return h("ul", { className: depth === 0 ? "menu" : "menu menu--sub" }, values.map((item, index) => {
    const { children } = item;
    if (desktop && depth === 0 && children.length > 0) {
      // Keep the parent landing page accessible after its label becomes the disclosure control.
      const links = children.some(child => child.href === item.href) ? children : [{ ...item, children: [] }, ...children];
      return h("li", { key: index, className: "menu-item" },
        h("details", { className: "menu-disclosure", name: "desktop-primary-menu" },
          h("summary", item.current ? { "aria-current": "page" } : null, item.label),
          items(links, depth + 1)));
    }
    return h("li", { key: index, className: children.length ? "menu-item menu-item--parent" : "menu-item" },
      itemLink(item), children.length ? items(children, depth + 1) : null);
  }));
}

/** `part-menu`: the primary navigation without its call to action. */
export function Menu({ model }: Props): ReactNode {
  const links = navigationItems(model.menus.primary ?? []);
  if (links.length === 0) return null;
  const text = stringsFor(model.site.locale);
  return h(Fragment, null,
    h("nav", { className: "site-nav", "aria-label": text.primaryMenu }, items(links, 0, true)),
    h("details", { className: "site-mobile-nav" },
      h("summary", null, text.menu),
      h("nav", { "aria-label": text.primaryMenu }, items(links, 0))));
}
