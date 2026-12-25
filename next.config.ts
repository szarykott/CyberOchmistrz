import type { NextConfig } from "next";

const withPWA = require('next-pwa')({
  publicExcludes: ['!noprecache/**/*', '!.~lock.*', '!~[$]*.xlsx'],
  dest: 'public'
})



const nextConfig: NextConfig = withPWA({
  output: 'export',
  images: { unoptimized: true },
  /* base path is replaced in CI */
  basePath: ''
});

module.exports = nextConfig;
