import { Analytics } from '@vercel/analytics/next'
import type { Metadata, Viewport } from 'next'
import { Instrument_Serif, Inter } from 'next/font/google'
import { ThemeProvider } from '@/components/theme-provider'
import { LanguageProvider } from '@/components/language-provider'
import { SupabaseAuthFetch } from '@/components/supabase-auth-fetch'
import { SessionWatcher } from '@/components/session-watcher'
import { IntroScreen } from '@/components/intro-screen'
import './globals.css'

const inter = Inter({
  subsets: ['latin'],
  variable: '--font-inter',
  display: 'swap',
})

const instrumentSerif = Instrument_Serif({
  subsets: ['latin'],
  weight: '400',
  style: ['normal', 'italic'],
  variable: '--font-instrument-serif',
  preload: false,
  display: 'swap',
})

export const metadata: Metadata = {
  title: { default: 'EduQuizLabs: classes, tests and live quizzes for schools', template: '%s · EduQuizLabs' },
  description: 'EduQuizLabs is a free learning platform where teachers run classes, tests with optional CBT mode and live quizzes, students track their progress, and parents follow along.',
  applicationName: 'EduQuizLabs',
  keywords: ['LMS', 'quiz', 'online test', 'CBT', 'live quiz', 'education', 'Indonesia', 'students', 'teachers'],
  openGraph: { title: 'EduQuizLabs', description: 'Classes, tests with CBT mode, live quizzes, score analytics and a parent view in one place.', siteName: 'EduQuizLabs', type: 'website' },
  icons: {
    icon: '/image-removebg-preview (3) (2).png',
    shortcut: '/image-removebg-preview (3) (2).png',
    apple: '/image-removebg-preview (3) (2).png',
  },
}

export const viewport: Viewport = {
  colorScheme: 'light dark',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#f2f7fb' },
    { media: '(prefers-color-scheme: dark)', color: '#0f1b2b' },
  ],
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${inter.variable} ${instrumentSerif.variable} bg-background`}
    >
      <body className="font-sans antialiased">
        <ThemeProvider
          attribute="class"
          defaultTheme="system"
          enableSystem
          disableTransitionOnChange
        >
          <LanguageProvider>
            <SupabaseAuthFetch />
            <SessionWatcher />
            {children}
          </LanguageProvider>

          {process.env.NODE_ENV === 'production' && <Analytics />}
          <IntroScreen />
        </ThemeProvider>
      </body>
    </html>
  )
}
