/**
 * "walk in" can be pressed before the page's own code has arrived. The browser would then send the form itself and load /ssn afresh,
 * and whoever came by a friend's link would lose the code in it and end up among strangers. So the form goes nowhere by itself
 * (method="dialog"), and this, written into the page, remembers the press until there is somebody to answer it.
 */
export const LISTEN = 'addEventListener("submit",function(){if(window.ssnWalk===undefined)window.ssnWalk=true},true)'

type Page = { ssnWalk?: boolean }

/** Whether they pressed before we were here. Only the first to ask is told, and presses from then on are the page's own. */
export function pressedEarly(page: Page = window as Page) {
  const pressed = page.ssnWalk === true
  page.ssnWalk = false
  return pressed
}
