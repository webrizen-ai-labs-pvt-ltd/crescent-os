/** @type {import('next').NextConfig} */
const nextConfig = {
    // The self-contained server is for Docker. Vercel does its own packaging.
    output: process.env.VERCEL ? undefined : "standalone",
    poweredByHeader: false,
    outputFileTracingRoot: import.meta.dirname,
    outputFileTracingIncludes: { "/*": ["./drizzle/**/*"] },
    experimental: {
        optimizePackageImports: ["@untitledui/icons"],
        // Room for a 4 MB document plus the form around it. Vercel refuses anything over 4.5 MB.
        serverActions: { bodySizeLimit: "4.3mb" },
    },
    async headers() {
        return [
            {
                source: "/:path*",
                headers: [
                    { key: "X-Content-Type-Options", value: "nosniff" },
                    { key: "X-Frame-Options", value: "DENY" },
                    { key: "Content-Security-Policy", value: "frame-ancestors 'none'; base-uri 'self'; object-src 'none'" },
                    { key: "Referrer-Policy", value: "same-origin" },
                ],
            },
        ];
    },
};

export default nextConfig;
