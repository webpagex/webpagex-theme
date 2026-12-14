import type { ReactNode } from "react";
import { h, type Props } from "../markup.ts";
import { stringsFor } from "../strings.ts";

/** `part-pagination`: previous/next buttons of a paginated list view. */
export function Pagination({ model }: Props): ReactNode {
  if (model.view.kind !== "list" || model.view.pagination.totalPages < 2) return null;
  const text = stringsFor(model.site.locale), { page, totalPages, previousPath, nextPath } = model.view.pagination;
  return h("nav", { className: "pagination", "aria-label": text.pagination },
    previousPath === null ? h("span", { className: "pagination__gap" })
      : h("a", { className: "pagination__link", href: previousPath, rel: "prev" }, text.newer),
    h("span", { className: "pagination__status" }, text.page(page, totalPages)),
    nextPath === null ? h("span", { className: "pagination__gap" })
      : h("a", { className: "pagination__link", href: nextPath, rel: "next" }, text.older));
}
