import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  devIndicators: false,
  headers: async () => [
    {
      source: '/(.*)',
      headers: [
        {
          key: 'Permissions-Policy',
          value: 'microphone=(self), midi=(self), screen-wake-lock=(self)',
        },
      ],
    },
  ],
};

export default nextConfig;
