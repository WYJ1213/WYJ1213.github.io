// Text that sits straight on the radar: no ancestor paints a (nearly) solid background behind it.
export function exposedText(): Set<Element> {
  const found = new Set<Element>();
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const parent = node.parentElement;
    if (!parent || !node.textContent?.trim() || parent.closest("script,style,noscript,svg,nav")) continue;
    let covered = false;
    for (let el: Element | null = parent; el && el !== document.body; el = el.parentElement) {
      const alpha = getComputedStyle(el).backgroundColor.match(/^rgba\(.*?([\d.]+)\)$/)?.[1] ?? "1";
      if (parseFloat(alpha) >= .75) { covered = true; break; }
    }
    if (covered) continue;
    found.add(parent);
  }
  return found;
}
