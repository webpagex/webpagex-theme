import type { ReactNode } from "react";
import { h, type Props } from "../markup.ts";
import { BrandLink } from "./brand.ts";
import { stringsFor } from "../strings.ts";
import { callToAction, navigationItems } from "./menu.ts";

/**
 * `footer`: a closing call-to-action band, the site links in columns and, on
 * a singular view, its public content digest — all on the night field.
 */
export function Footer({ model, part }: Props): ReactNode {
  const text = stringsFor(model.site.locale), action = callToAction(model.menus.primary ?? []);
  const links = navigationItems(model.menus.primary ?? []);
  return h("footer", { className: "site-footer" },
    h("div", { className: "site-footer__inner" },
      h("div", { className: "site-footer__cta" },
        h("p", { className: "site-footer__closing" }, text.closing),
        action === null ? null : h("a", { className: "button button--primary button--large", href: action.href }, action.label)),
      links.length === 0 && model.site.feedPath === null ? null
        : h("nav", { className: "site-footer__nav", "aria-label": text.footerMenu },
          h("ul", null,
            links.map((item, index) => h("li", { key: index },
              h("a", { href: item.href }, item.label),
              item.children.length === 0 ? null
                : h("ul", null, item.children.map((child, at) => h("li", { key: at }, h("a", { href: child.href }, child.label)))))),
            model.site.feedPath === null ? null : h("li", { key: "feed" }, h("a", { href: model.site.feedPath }, text.feed)))),
      h("p", { className: "site-footer__brand" }, BrandLink({ model, part })),
      h("div", { className: "site-footer__legal" },
        h("p", null, `© ${model.site.name}`),
        model.view.kind === "singular"
          ? h("p", { className: "site-footer__digest" }, `${text.digest}: `, h("code", null, model.view.contentDigest)) : null)));
}
