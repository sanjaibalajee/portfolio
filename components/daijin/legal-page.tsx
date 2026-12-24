import Image from 'next/image'
import Link from 'next/link'
import { Footer } from '@/components/footer'

export const DAIJIN_UPDATED = 'December 24, 2026'
export const DAIJIN_CONTACT_EMAIL = 'sanjaibalajee@icloud.com'
export const DAIJIN_REPO_URL = 'https://github.com/sanjaibalajee/Daijin'

type LegalPageProps = {
  current: 'privacy' | 'tos'
  title: string
  summary: string
  children: React.ReactNode
}

export function DaijinLegalPage({ current, title, summary, children }: LegalPageProps) {
  return (
    <div className="flex min-h-[calc(100vh-200px)] flex-col">
      <div className="grow">
        <article>
          <header className="relative flex items-end justify-between gap-4 border-b border-neutral-300 pb-5 dark:border-neutral-700">
            <div className="min-w-0">
              <p className="mb-2 text-xs uppercase tracking-widest text-[#bc3f14] dark:text-[#ff9166]">
                <Link href="/daijin" className="hover:underline underline-offset-4">
                  daijin
                </Link>
              </p>
              <h1 className="text-3xl font-semibold tracking-tight text-neutral-900 dark:text-neutral-100">
                {title}
              </h1>
              <p className="mt-2 text-xs text-neutral-500 dark:text-neutral-400">
                last updated {DAIJIN_UPDATED.toLowerCase()}
              </p>
            </div>
            <Image
              src="/images/daijin/cat-peek.png"
              alt=""
              width={660}
              height={440}
              priority
              aria-hidden="true"
              className="pointer-events-none -mb-[26px] w-24 shrink-0 select-none sm:w-28"
            />
          </header>

          <p className="mt-8 text-sm leading-relaxed text-neutral-800 dark:text-neutral-200">
            {summary}
          </p>

          <div className="mt-8 space-y-7 text-sm leading-relaxed text-neutral-700 dark:text-neutral-300">
            {children}
          </div>

          <nav
            aria-label="Daijin legal links"
            className="mt-12 flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-neutral-200 pt-6 text-xs text-neutral-500 dark:border-neutral-800 dark:text-neutral-400"
          >
            <Link
              href="/daijin/privacy"
              aria-current={current === 'privacy' ? 'page' : undefined}
              className={
                current === 'privacy'
                  ? 'font-semibold text-neutral-900 dark:text-neutral-100'
                  : 'underline underline-offset-4 hover:text-neutral-900 dark:hover:text-neutral-100'
              }
            >
              privacy policy
            </Link>
            <Link
              href="/daijin/tos"
              aria-current={current === 'tos' ? 'page' : undefined}
              className={
                current === 'tos'
                  ? 'font-semibold text-neutral-900 dark:text-neutral-100'
                  : 'underline underline-offset-4 hover:text-neutral-900 dark:hover:text-neutral-100'
              }
            >
              terms of service
            </Link>
            <Link
              href="/daijin"
              className="underline underline-offset-4 hover:text-neutral-900 dark:hover:text-neutral-100"
            >
              about daijin
            </Link>
          </nav>
        </article>
      </div>
      <Footer />
    </div>
  )
}

export function LegalSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-2.5">
      <h2 className="text-base font-semibold tracking-tight text-neutral-900 dark:text-neutral-100">
        {title}
      </h2>
      {children}
    </section>
  )
}
