'use client'

import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { GraduationCap, CheckCircle2, Maximize2 } from 'lucide-react'
import { LoginForm } from '@/components/login-form'
import { ThemeToggle } from '@/components/theme-toggle'

const highlights = ['Create quizzes and tests', 'Track student grades', 'Share with your class']

function getDashboardPath(user: any) {
  const role = String(user?.role || 'student').toLowerCase()
  return role === 'teacher' ? '/dashboard/teacher' : role === 'parent' ? '/dashboard/parent' : '/dashboard/student'
}

export default function Page() {
  const router = useRouter()
  const [checkingSession, setCheckingSession] = useState(true)
  const promoVideoRef = useRef<HTMLVideoElement>(null)

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      try {
        const response = await fetch('/api/auth/session', { credentials: 'include', cache: 'no-store' })
        if (response.ok) {
          const data = await response.json()
          if (data?.user?.role) {
            localStorage.setItem('current_user', JSON.stringify(data.user))
            localStorage.setItem('supabase_user_id', String(data.user.id))
            if (!cancelled) {
              router.replace(getDashboardPath(data.user))
              return
            }
          }
        }
        const raw = localStorage.getItem('current_user')
        if (raw) {
          const user = JSON.parse(raw)
          if (user?.role && !cancelled) {
            router.replace(getDashboardPath(user))
            return
          }
        }
      } catch {}
      if (!cancelled) setCheckingSession(false)
    })()
    return () => { cancelled = true }
  }, [router])

  // The promo video (about 3 MB) only downloads and plays once it is on screen,
  // so the sign-in form loads fast on mobile data.
  useEffect(() => {
    const video = promoVideoRef.current
    if (!video || checkingSession) return
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) void video.play().catch(() => {})
        else video.pause()
      }
    }, { threshold: 0.35 })
    observer.observe(video)
    return () => observer.disconnect()
  }, [checkingSession])

  if (checkingSession) {
    return <main className="flex min-h-screen items-center justify-center bg-background" aria-label="Loading account" />
  }

  return (
    // On phones the sign-in form comes first so returning users don't scroll past
    // the marketing; from lg up the two halves sit side by side as before.
    <main className="flex min-h-screen flex-col bg-background lg:grid lg:grid-cols-2">
      <section className="relative order-2 flex flex-col overflow-hidden bg-primary px-6 py-10 text-primary-foreground sm:px-10 lg:order-none lg:min-h-screen lg:px-16 lg:py-10">

        <div className="relative z-10 hidden flex-wrap items-center gap-3 lg:flex">
          <span className="flex size-10 items-center justify-center rounded-xl bg-primary-foreground/15 ring-1 ring-primary-foreground/10">
            <GraduationCap className="size-5" />
          </span>
          <span className="text-lg font-bold tracking-tight">EduQuizLabs</span>
          <span className="ml-1 inline-flex items-center gap-1.5 text-xs font-medium tracking-wide text-primary-foreground/70">
            <span aria-hidden="true" className="size-1.5 rounded-full bg-amber-300/80" />
            ISIF Gold Medalist
          </span>
        </div>

        <div className="relative z-10 flex flex-1 items-center lg:py-16">
          <div className="edu-stagger w-full max-w-2xl">
            <h1 className="text-balance text-5xl font-normal italic leading-[1.08] tracking-tight sm:text-6xl lg:text-7xl" style={{ fontFamily: 'Georgia, serif' }}>
              Where curiosity becomes knowledge
            </h1>
            <p className="mt-5 max-w-xl text-base leading-7 text-primary-foreground/75 sm:text-lg">
              Create, share, and manage quizzes, tests, and assignments in one place.
            </p>

            <ul className="edu-stagger mt-8 grid gap-2.5 sm:grid-cols-3 lg:max-w-2xl">
              {highlights.map((item) => (
                <li key={item} className="flex items-center gap-2.5 rounded-xl transition-colors duration-300 hover:bg-primary-foreground/[0.12] bg-primary-foreground/[0.07] px-3.5 py-3 text-sm font-medium ring-1 ring-primary-foreground/10">
                  <CheckCircle2 className="size-4 shrink-0" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>

            <div className="relative mt-8 w-full max-w-2xl overflow-hidden rounded-2xl border border-primary-foreground/15 bg-black/10 shadow-xl">
              <video
                ref={promoVideoRef}
                className="block aspect-video w-full object-cover"
                src="/why-eduquizlabs-standard.mp4"
                muted
                loop
                playsInline
                preload="none"
                aria-label="Why EduQuizLabs promotional video"
              />
              <button
                type="button"
                onClick={async () => {
                  const video = promoVideoRef.current
                  if (!video) return
                  try {
                    if (document.fullscreenElement) {
                      await document.exitFullscreen()
                    } else if (video.requestFullscreen) {
                      await video.requestFullscreen()
                    } else if ((video as HTMLVideoElement & { webkitEnterFullscreen?: () => void }).webkitEnterFullscreen) {
                      ;(video as HTMLVideoElement & { webkitEnterFullscreen: () => void }).webkitEnterFullscreen()
                    }
                  } catch (error) {
                    console.error('Unable to enter fullscreen:', error)
                  }
                }}
                className="absolute bottom-3 right-3 inline-flex size-10 items-center justify-center rounded-lg bg-black/65 text-white shadow-md transition hover:bg-black/85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-black"
                aria-label="View promotional video fullscreen"
                title="Fullscreen"
              >
                <Maximize2 className="size-5" />
              </button>
            </div>
          </div>
        </div>
      </section>

      <section className="relative order-1 flex justify-center px-5 pb-10 pt-5 sm:px-10 sm:pt-8 lg:order-none lg:min-h-screen lg:items-center lg:px-16 lg:py-12">
        <div className="absolute right-5 top-5 sm:right-8 sm:top-8">
          <ThemeToggle />
        </div>

        <div className="edu-enter w-full max-w-md">
          <div className="mb-6">
            <div className="mb-8 flex min-h-10 flex-wrap items-center gap-x-2.5 gap-y-1 pr-14 lg:hidden">
              <span className="flex size-10 items-center justify-center rounded-xl bg-primary/10 text-primary ring-1 ring-primary/10">
                <GraduationCap className="size-5" />
              </span>
              <span className="text-lg font-bold tracking-tight text-foreground">EduQuizLabs</span>
              <span className="ml-1 inline-flex items-center gap-1.5 text-xs font-medium tracking-wide text-muted-foreground">
                <span aria-hidden="true" className="size-1.5 rounded-full bg-amber-300/80" />
                ISIF Gold Medalist
              </span>
            </div>
            <h2 className="text-3xl font-bold tracking-tight text-foreground sm:text-4xl">Sign in</h2>
          </div>

          <div className="edu-pop-in rounded-2xl border border-border bg-card p-5 shadow-sm sm:p-7">
            <LoginForm />
          </div>
        </div>
      </section>
    </main>
  )
}
