import Image from 'next/image'
import Link from 'next/link'
import campus from '@/public/images/ssn-campus.jpg'

/** The way in to /ssn from the home page. The page behind it is large, so nothing of it is fetched until it is asked for. */
export function CampusCard() {
  return (
    <Link href="/ssn" prefetch={false} className="group block overflow-hidden rounded-xl border border-neutral-300 transition-colors hover:border-neutral-500 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-blue-600 dark:border-neutral-700 dark:hover:border-neutral-500">
      <Image src={campus} alt="The clock tower at SSN College of Engineering, drawn in 3D" sizes="(min-width: 672px) 624px, 100vw" placeholder="blur" className="aspect-[2/1] w-full object-cover" />
      <div className="flex items-center justify-between gap-4 p-4 max-sm:flex-col max-sm:items-stretch">
        <div>
          <h2 className="text-base font-medium tracking-tight text-neutral-900 dark:text-neutral-100">walk round my college</h2>
          <p className="mt-1 text-sm leading-relaxed text-neutral-600 dark:text-neutral-400">ssn, in 3d, in your browser. start at the clock tower, eat at rishabs, be late for class.</p>
        </div>
        <span className="shrink-0 rounded-lg bg-neutral-900 px-4 text-center py-2.5 text-sm font-medium text-white transition-colors group-hover:bg-neutral-700 dark:bg-neutral-100 dark:text-neutral-900 dark:group-hover:bg-white">walk in <span aria-hidden="true">→</span></span>
      </div>
    </Link>
  )
}
