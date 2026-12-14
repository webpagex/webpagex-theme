import type { ReactNode } from "react";
import { h, isoDate, place, type Props } from "../markup.ts";
import { termList } from "../parts/terms.ts";
import { stringsFor } from "../strings.ts";
import { frame, hero } from "./layout.ts";

/** All Page layouts preserve the same opaque Core slots and document frame. */
type PageVariant = "page" | "feature" | "solution" | "spotlight" | "technical" | "resource" | "showcase" | "story";

function page(props: Props, variant: PageVariant): ReactNode {
  const { model, slots } = props, view = model.view;
  if (view.kind !== "singular") return null;
  const action = variant === "page" || variant === "feature" || variant === "solution" || variant === "spotlight";
  return frame(props, variant,
    h("article", { className: `entry entry--page${variant === "page" ? "" : ` entry--${variant}`}` },
      hero(props, variant, { title: view.title, lead: view.excerpt, action, eyebrow: action ? model.site.name : null }),
      h("div", { className: "entry-content entry-content--sections" }, place(slots.content)),
      h("div", { className: "entry-evidence" }, place(slots.citations), place(slots.disclosure))));
}

export const Page = (props: Props): ReactNode => page(props, "page");
export const FeaturePage = (props: Props): ReactNode => page(props, "feature");
export const SpotlightPage = (props: Props): ReactNode => page(props, "spotlight");
export const TechnicalPage = (props: Props): ReactNode => page(props, "technical");
export const StoryPage = (props: Props): ReactNode => page(props, "story");
export const SolutionPage = (props: Props): ReactNode => page(props, "solution");
export const ResourcePage = (props: Props): ReactNode => page(props, "resource");
export const ShowcasePage = (props: Props): ReactNode => page(props, "showcase");

/** A dated entry in the reading column: news, insights and short updates. */
function entry(props: Props, variant: string): ReactNode {
  const { model, slots } = props, view = model.view;
  if (view.kind !== "singular") return null;
  const text = stringsFor(model.site.locale), tags = termList(view.terms, "tag", text.tags);
  return frame(props, variant,
    h("article", { className: `entry entry--${variant}` },
      h("header", { className: "entry-header" },
        h("p", { className: "eyebrow entry-meta" },
          h("time", { dateTime: view.publishedAt }, isoDate(view.publishedAt))),
        h("h1", { className: "entry-title" }, view.title),
        view.excerpt === null ? null : h("p", { className: "entry-lead" }, view.excerpt),
        termList(view.terms, "category", text.categories)),
      h("div", { className: "entry-content" }, place(slots.content)),
      h("div", { className: "entry-evidence" }, place(slots.citations), place(slots.disclosure)),
      tags === null ? null : h("footer", { className: "entry-footer" }, tags)));
}

/** `single` and the `singular` fallback. */
export const Single = (props: Props): ReactNode => entry(props, "single");
/** `single-short-post`: a compact update. */
export const ShortPost = (props: Props): ReactNode => entry(props, "note");
