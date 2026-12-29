import type { Viewport } from 'next'
import { connection } from 'next/server'
import { githubUrl, pageMetadata, siteName } from '@/lib/site'
import { Campus } from './campus'
import { LISTEN } from './first-tap'
import { Plan } from './plan'

export const metadata = {
  ...pageMetadata('/ssn', 'ssn campus', 'A small live game set on a walkable 3D model of SSN College of Engineering. Made by Sanjai Balajee. Walk it, cycle it, be late for class in it.',
  { url: '/images/ssn-campus.jpg', width: 1200, height: 630, alt: 'The clock tower at SSN College of Engineering, drawn in 3D' }),
  authors: [{ name: siteName, url: githubUrl }],
  creator: siteName,
  // From an icon on the home screen it opens with no browser round it. On an iPhone that is the only way to the whole screen.
  manifest: '/ssn/app.webmanifest',
  icons: { apple: '/ssn/icon-180.png' },
  appleWebApp: { capable: true, title: 'ssn campus', statusBarStyle: 'black-translucent' as const },
  // Next writes only the newer name for it, and older iphones know this one.
  other: { 'apple-mobile-web-app-capable': 'yes' },
}
export const viewport: Viewport = { viewportFit: 'cover', interactiveWidget: 'resizes-content', themeColor: '#16202a' }

// Worked out by next.config.ts from what is in the files, and written in here when the site is built.
const maps = { campus: process.env.SSN_CAMPUS ?? '/ssn/campus.json', land: process.env.SSN_LAND ?? '/ssn/land.json' }
const plan = process.env.SSN_PLAN ?? '/ssn/plan.svg'

/** Where everyone meets. `SSN_LIVE_URL` goes before it, and set to nothing it turns the shared campus off. Previews and local copies are one-player unless told otherwise. */
const live = process.env.VERCEL_ENV === 'production' ? 'https://sanjai-ssn.sanjaigiri5.workers.dev' : ''

export default async function Page() {
  // Read per request, so changing the live server doesn't need a new build.
  await connection()
  return (
    <>
      <script dangerouslySetInnerHTML={{ __html: LISTEN }} />
      <Campus endpoint={(process.env.SSN_LIVE_URL ?? live).trim()} maps={maps} plan={<Plan file={plan} />} />
    </>
  )
}
