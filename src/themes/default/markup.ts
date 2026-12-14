// Shared authoring helpers. Components are written against `createElement`
// because product source runs under Node type stripping, which loads `.ts`
// and not `.tsx`; the release build bundles the same modules.
import { createElement, type ReactNode } from "react";
import type { ThemeComponentProps, ThemeNode } from "../../contract/theme-api.ts";

export const h = createElement;
export type Props = ThemeComponentProps;
/** A slot or part handed over by the runtime, placed as a child. */
export const place = (node: ThemeNode): ReactNode => node as ReactNode;
/** Stable, locale-neutral calendar date. */
export const isoDate = (value: string): string => value.slice(0, 10);
