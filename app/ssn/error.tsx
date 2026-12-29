'use client'

import { useEffect } from 'react'
import Link from 'next/link'

/** For when the page around the campus breaks, rather than the campus itself. */
export default function CampusError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error)
  }, [error])
  const button = 'inline-grid min-h-12 place-items-center rounded-lg px-5 font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#ffcf4a]'
  return (
    <div className="fixed inset-0 z-40 grid place-items-center bg-[#16202a] p-6 text-sm leading-relaxed text-white">
      <div className="max-w-sm">
        <h1 className="text-xl font-semibold">campus is closed for a moment</h1>
        <p className="mt-2 text-white/85">something on this page broke. it wasn&apos;t you, and it won&apos;t affect your attendance.</p>
        <div className="mt-5 flex flex-wrap gap-2.5">
          <button type="button" onClick={retry} className={`${button} bg-[#ffcf4a] text-neutral-950 hover:bg-[#ffdd80]`}>try again</button>
          <Link href="/" className={`${button} border border-white/40 hover:bg-white/10`}>back to the site</Link>
        </div>
      </div>
    </div>
  )
}
