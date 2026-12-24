import Image from 'next/image'
import Link from 'next/link'
import { Footer } from '@/components/footer'
import { DAIJIN_REPO_URL } from '@/components/daijin/legal-page'
import { pageMetadata } from '@/lib/site'

export const metadata = pageMetadata(
  '/daijin',
  'daijin',
  'private iphone spending tracker for india. everything stays on your device.',
)

export default function DaijinPage() {
  return (
    <div className="flex min-h-[calc(100vh-200px)] flex-col">
      <div className="grow">
        <section className="py-4">
          <Image
            src="/images/daijin/cat-sit.png"
            alt="Daijin cat illustration"
            width={660}
            height={550}
            priority
            className="mb-6 w-28 select-none sm:w-32"
          />
          <h1 className="text-3xl font-semibold tracking-tight text-neutral-900 dark:text-neutral-100">
            daijin
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-neutral-700 dark:text-neutral-300">
            private iphone spending tracker for india. tracks cards, apple pay, upi, bank alerts,
            and statements on-device — with no servers, no accounts, and no tracking.
          </p>

          <div className="mt-8 flex flex-wrap gap-x-6 gap-y-2 border-t border-neutral-200 pt-6 text-sm dark:border-neutral-800">
            <Link
              href="/daijin/privacy"
              className="underline underline-offset-4 text-neutral-900 hover:text-[#bc3f14] dark:text-neutral-100 dark:hover:text-[#ff9166]"
            >
              privacy policy
            </Link>
            <Link
              href="/daijin/tos"
              className="underline underline-offset-4 text-neutral-900 hover:text-[#bc3f14] dark:text-neutral-100 dark:hover:text-[#ff9166]"
            >
              terms of service
            </Link>
            <a
              href={DAIJIN_REPO_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="underline underline-offset-4 text-neutral-600 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-neutral-100"
            >
              github ↗
            </a>
          </div>
        </section>
      </div>
      <Footer />
    </div>
  )
}
