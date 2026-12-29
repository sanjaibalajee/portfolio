/** A computer: the thing in charge of it is a mouse or a trackpad. */
export const isComputer = () => typeof matchMedia === 'function' && matchMedia('(pointer: fine)').matches
/**
 * Whether the page is out of sight and should be quiet about it. A phone in a pocket should. On a computer people look at
 * another window for a moment, or swipe to another screen, and the music goes on as it does from anything else.
 */
export const quietAway = () => document.hidden && !isComputer()
