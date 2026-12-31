import type { NextConfig } from 'next'

const nextConfig: NextConfig = {
  reactStrictMode: true,
  experimental: {},
  serverExternalPackages: ['pg', '@electric-sql/pglite'],
  turbopack: {
    root: process.cwd(),
  },
}

export default nextConfig
