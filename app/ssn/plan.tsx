const box = { x: -900, z: -300, width: 1760, height: 760 }

/** The campus as a line drawing (see scripts/ssn/plan.ts), so there is something to look at before anything else has loaded. */
export function Plan({ file }: { file: string }) {
  return (
    <svg viewBox={`${box.x} ${box.z} ${box.width} ${box.height}`} aria-hidden="true" className="h-full w-full overflow-visible" fill="none" stroke="currentColor" strokeLinejoin="round">
      <use href={`${file}#plan`} />
    </svg>
  )
}
