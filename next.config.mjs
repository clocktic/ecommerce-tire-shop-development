/** @type {import('next').NextConfig} */
const nextConfig = {
  outputFileTracingIncludes: {
    "/**/*": ["./lib/invoices/fonts/**/*", "./public/apple-icon.png"],
  },
  images: {
    unoptimized: true,
    qualities: [75, 90, 95],
  },
  async rewrites() {
    return [
      {
        source: "/images/blob/:path*",
        destination: "https://tpnykvdnqxyidby1.public.blob.vercel-storage.com/:path*",
      },
    ]
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Strict-Transport-Security", value: "max-age=63072000" },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        ],
      },
    ]
  },
}

export default nextConfig
