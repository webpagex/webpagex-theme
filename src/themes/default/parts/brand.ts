import type { ReactNode } from "react";
import { h, place, type Props } from "../markup.ts";

/** A home link with the Site logo, a Theme lockup, or the Site name. */
export function BrandLink({ model, part }: Pick<Props, "model" | "part">): ReactNode {
  const identity = model.site.logo
    ? h("img", { className: "site-lockup__logo", src: model.site.logo.src, alt: model.site.logo.alt, width: model.site.logo.width, height: model.site.logo.height })
    : place(part("brand-lockup")) ?? h("span", { className: "site-lockup__name" }, model.site.name);
  return h("a", { className: "site-lockup", href: model.site.homePath, rel: "home" }, identity);
}
