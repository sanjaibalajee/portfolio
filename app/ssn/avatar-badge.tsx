/** The dock's picture for the outfit panel: a shirt on a hanger. Loads with the page, so it stays this small. */
export function OutfitIcon({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 7.5V6.4a2 2 0 1 0-2-2" />
      <path d="M12 7.5 3.6 13.2a1 1 0 0 0 .6 1.8H6v5h12v-5h1.8a1 1 0 0 0 .6-1.8z" />
    </svg>
  )
}
