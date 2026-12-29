import type { NextConfig } from "next";
import createMDX from '@next/mdx'
import { resolve } from 'node:path'
import { prepareMaps } from './scripts/ssn/maps'

const maps = prepareMaps(resolve('./public/ssn'))

const nextConfig: NextConfig = {
  pageExtensions: ['js', 'jsx', 'md', 'mdx', 'ts', 'tsx'],
  redirects: async () => [
    { source: '/:path*', has: [{ type: 'host', value: 'sanjaibalajee\\.me' }], destination: 'https://www.sanjaibalajee.com/:path*', permanent: true },
    { source: '/:path*', has: [{ type: 'host', value: 'www\\.sanjaibalajee\\.me' }], destination: 'https://www.sanjaibalajee.com/:path*', permanent: true },
    { source: '/:path*', has: [{ type: 'host', value: 'sanjaibalajee\\.com' }], destination: 'https://www.sanjaibalajee.com/:path*', permanent: true },
  ],
  headers: async () => [
    // Five minutes, then ask whether there is a newer one.
    { source: '/ssn/:file(.+\\.(?:json|svg))', headers: [{ key: 'Cache-Control', value: 'public, max-age=300, must-revalidate' }] },
    // An address that ends in a mark of what is in the file can be kept for good.
    { source: '/ssn/:file(.+\\.(?:json|svg))', has: [{ type: 'query', key: 'v' }], headers: [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }] },
  ],
  env: { SSN_CAMPUS: maps.campus, SSN_LAND: maps.land, SSN_PLAN: maps.plan },
  outputFileTracingIncludes: {
    '/markdown/**': ['./app/blog/**/page.mdx'],
    '/': ['./app/blog/**/page.mdx'],
    '/index.md': ['./app/blog/**/page.mdx'],
    '/blog': ['./app/blog/**/page.mdx'],
    '/blog/*': ['./app/blog/**/page.mdx'],
  },
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'media.fanpit.app',
        port: '',
        pathname: '/banners/**',
        search: '',
      },
    ],
  },
};

const withMDX = createMDX({
  options: { remarkPlugins: [resolve('./lib/remark-heading-ids.mjs')] },
})

export default withMDX(nextConfig);
