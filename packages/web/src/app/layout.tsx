import type { Metadata, Viewport } from 'next';
import { AuthProvider } from '@/providers/AuthProvider';
import { QueryProvider } from '@/providers/QueryProvider';
import { AppearanceSync, ThemeProvider } from '@/providers/ThemeProvider';
import { appearanceBootScript } from '@/lib/appearance';
import './globals.css';

export const metadata: Metadata = {
  title: 'FitTrackr',
  description: 'Track your workouts, log sets, and get AI-powered training programs',
  manifest: '/manifest.json',
  icons: {
    icon: '/favicon.svg',
    apple: '/apple-touch-icon.png',
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: 'FitTrackr',
  },
  formatDetection: {
    telephone: false,
  },
  other: {
    'color-scheme': 'light dark',
  },
};

// No `themeColor` here: <meta name="theme-color"> belongs to the appearance
// boot script below, which sets it to the chosen background (Phase K) — a
// static one from Next would be put back on every navigation.
export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 5,
  viewportFit: 'cover',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        {/* Appearance (Round 4, Phase K): data-bg / data-accent / data-glass /
            data-motion and .dark on <html> BEFORE first paint — no flash. */}
        <script dangerouslySetInnerHTML={{ __html: appearanceBootScript() }} />
        {/* iOS standalone PWA — Next.js outputs mobile-web-app-capable but iOS needs the apple- prefix */}
        <meta name="apple-mobile-web-app-capable" content="yes" />
        {/* iOS PWA Splash Screens — portrait orientation for all devices */}
        <link rel="apple-touch-startup-image" href="/splash/v2-iPhone_16_Pro_Max.png" media="screen and (device-width: 440px) and (device-height: 956px) and (-webkit-device-pixel-ratio: 3) and (orientation: portrait)" />
        <link rel="apple-touch-startup-image" href="/splash/v2-iPhone_16_Pro.png" media="screen and (device-width: 402px) and (device-height: 874px) and (-webkit-device-pixel-ratio: 3) and (orientation: portrait)" />
        <link rel="apple-touch-startup-image" href="/splash/v2-iPhone_15_Pro_Max.png" media="screen and (device-width: 430px) and (device-height: 932px) and (-webkit-device-pixel-ratio: 3) and (orientation: portrait)" />
        <link rel="apple-touch-startup-image" href="/splash/v2-iPhone_15_Pro.png" media="screen and (device-width: 393px) and (device-height: 852px) and (-webkit-device-pixel-ratio: 3) and (orientation: portrait)" />
        <link rel="apple-touch-startup-image" href="/splash/v2-iPhone_14.png" media="screen and (device-width: 390px) and (device-height: 844px) and (-webkit-device-pixel-ratio: 3) and (orientation: portrait)" />
        <link rel="apple-touch-startup-image" href="/splash/v2-iPhone_X.png" media="screen and (device-width: 375px) and (device-height: 812px) and (-webkit-device-pixel-ratio: 3) and (orientation: portrait)" />
        <link rel="apple-touch-startup-image" href="/splash/v2-iPhone_16_Plus.png" media="screen and (device-width: 428px) and (device-height: 926px) and (-webkit-device-pixel-ratio: 3) and (orientation: portrait)" />
        <link rel="apple-touch-startup-image" href="/splash/v2-iPhone_8_Plus.png" media="screen and (device-width: 414px) and (device-height: 896px) and (-webkit-device-pixel-ratio: 2) and (orientation: portrait)" />
        <link rel="apple-touch-startup-image" href="/splash/v2-iPhone_8_Plus.png" media="screen and (device-width: 414px) and (device-height: 736px) and (-webkit-device-pixel-ratio: 3) and (orientation: portrait)" />
        <link rel="apple-touch-startup-image" href="/splash/v2-iPhone_8.png" media="screen and (device-width: 375px) and (device-height: 667px) and (-webkit-device-pixel-ratio: 2) and (orientation: portrait)" />
        <link rel="apple-touch-startup-image" href="/splash/v2-iPad_Pro_11.png" media="screen and (device-width: 834px) and (device-height: 1194px) and (-webkit-device-pixel-ratio: 2) and (orientation: portrait)" />
        <link rel="apple-touch-startup-image" href="/splash/v2-iPad_Pro_12.png" media="screen and (device-width: 1024px) and (device-height: 1366px) and (-webkit-device-pixel-ratio: 2) and (orientation: portrait)" />
        <link rel="apple-touch-startup-image" href="/splash/v2-iPad_Air_11.png" media="screen and (device-width: 820px) and (device-height: 1180px) and (-webkit-device-pixel-ratio: 2) and (orientation: portrait)" />
        <link rel="apple-touch-startup-image" href="/splash/v2-iPad_mini_6.png" media="screen and (device-width: 744px) and (device-height: 1133px) and (-webkit-device-pixel-ratio: 2) and (orientation: portrait)" />
      </head>
      <body className="text-gray-900 dark:text-gray-100 antialiased">
        {/* The colour fields glass needs behind it to read as glass. */}
        <div aria-hidden className="ft-ambient" />
        <ThemeProvider>
          <QueryProvider>
            <AuthProvider>
              <AppearanceSync />
              {children}
            </AuthProvider>
          </QueryProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
