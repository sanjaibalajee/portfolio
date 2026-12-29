/**
 * The campus covers the whole page, so the rest of the site is out of sight behind it. This takes that out of reach
 * of Tab and of screen readers too. Returns how to put it all back.
 */
export function aloneOnPage(root: HTMLElement) {
  const hushed: HTMLElement[] = []
  for (let here = root; here !== document.body && here.parentElement; here = here.parentElement) {
    for (const each of here.parentElement.children) {
      if (each === here || !(each instanceof HTMLElement) || each.inert || /^(SCRIPT|STYLE|LINK|NEXT-ROUTE-ANNOUNCER)$/.test(each.tagName)) continue
      each.inert = true
      hushed.push(each)
    }
  }
  return () => hushed.forEach(each => {
    each.inert = false
  })
}
