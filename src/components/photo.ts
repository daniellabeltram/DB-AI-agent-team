// Shared figure for the home and portfolio grids. Built with h() only; text goes in as text nodes.
import { CATEGORY_LABELS, type PortfolioPhoto } from "../content/portfolio";
import { h } from "./dom";

export const WORK_SIZES = "(min-width: 48rem) 33vw, 50vw";

export function workImg(p: PortfolioPhoto, extra: Record<string, string> = {}): HTMLImageElement {
  // The 640 file is 640 px on the longer side: tall for portrait photos, wide for landscape ones.
  const small = p.w >= p.h ? { w: 640, h: Math.round((p.h * 640) / p.w) } : { w: Math.round((p.w * 640) / p.h), h: 640 };
  return h("img", {
    class: "works__img",
    src: `/work/${p.stem}-640.webp`,
    srcset: `/work/${p.stem}-640.webp ${small.w}w, /work/${p.stem}-1280.webp ${p.w}w`,
    sizes: WORK_SIZES,
    alt: p.alt,
    width: p.w,
    height: p.h,
    loading: "lazy",
    decoding: "async",
    ...extra,
  });
}

export function workFigure(p: PortfolioPhoto, inner?: (img: HTMLImageElement) => Node): HTMLElement {
  const img = workImg(p);
  return h("figure", { class: "works__item", "data-category": p.category }, inner ? inner(img) : img, h("figcaption", { class: "works__caption" }, CATEGORY_LABELS[p.category]));
}
