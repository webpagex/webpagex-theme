// Theme-owned interface text. Content, citations and disclosure wording
// belong to Core and never appear here.
const en = {
  skip: "Skip to content", primaryMenu: "Primary", footerMenu: "Footer", pagination: "Pagination", newer: "Newer", older: "Older",
  page: (page: number, total: number) => `Page ${page} of ${total}`,
  empty: "Nothing has been published here yet.", feed: "Feed", digest: "Content digest",
  categories: "Categories", tags: "Tags", latest: "News and insights", menu: "Menu", closing: "Your next chapter starts here.",
  archive: { category: "Category", tag: "Tag", author: "Author", date: "Archive" },
};
const zh: typeof en = {
  skip: "跳到正文", primaryMenu: "主导航", footerMenu: "页脚导航", pagination: "分页", newer: "较新", older: "较早",
  page: (page, total) => `第 ${page} / ${total} 页`,
  empty: "这里还没有发布内容。", feed: "订阅", digest: "内容摘要值",
  categories: "分类", tags: "标签", latest: "新闻与洞察", menu: "菜单", closing: "从这里，开启下一篇章。",
  archive: { category: "分类", tag: "标签", author: "作者", date: "归档" },
};

export type Strings = typeof en;
export function stringsFor(locale: string): Strings {
  return /^zh(?:-|$)/i.test(locale) ? zh : en;
}
