import Image from 'next/image'
import Link from 'next/link'
import still from '@/public/images/ssn-campus-film.jpg'
import { CampusFilm } from './campus-film'

/** The way in to /ssn from the home page: a small moving poster, a day going by over the clock tower. The page behind it is large, so nothing of it is fetched until it is asked for. */
export function CampusCard() {
  return (
    <div className="group relative isolate aspect-[8/5] overflow-hidden rounded-xl border border-neutral-300 transition-colors hover:border-neutral-500 sm:aspect-[5/2] dark:border-neutral-700 dark:hover:border-neutral-500">
      <Image src={still} alt="The clock tower at SSN College of Engineering at dusk, drawn in 3D" fill sizes="(min-width: 672px) 624px, 100vw" placeholder="blur" className="object-cover" />
      <CampusFilm src="/images/ssn-campus-film.mp4" />
      <Link href="/ssn" prefetch={false} className="absolute inset-0 flex items-end justify-between gap-2 sm:gap-4 rounded-xl bg-gradient-to-t from-black/75 via-black/15 via-55% to-transparent p-4 text-white max-sm:p-3.5 focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-white">
        <div className="[text-shadow:0_1px_3px_rgb(0_0_0/.8)]">
          <h2 className="text-base font-medium tracking-tight">walk round my college</h2>
          <p className="mt-0.5 text-xs leading-snug sm:text-sm text-white/90">you can be late to class too</p>
        </div>
        <span className="shrink-0 rounded-lg bg-white px-3 py-2 text-xs sm:px-3.5 sm:text-sm font-medium text-neutral-900 transition-colors group-hover:bg-neutral-200">walk in <span aria-hidden="true">→</span></span>
      </Link>
    </div>
  )
}
