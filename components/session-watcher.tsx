'use client'

import { useEffect, useState } from 'react'

// Pages that only make sense signed in. Live quiz player screens are public so
// guests can join from a teacher's code.
function needsSession(pathname: string) {
  if (pathname.startsWith('/dashboard/student/live-quiz/')) return false
  return pathname.startsWith('/dashboard/') || pathname.startsWith('/settings')
}

const STORED_PROFILE_KEYS = ['current_user', 'supabase_user_id', 'supabase_access_token', 'supabase_refresh_token', 'eduquizlabs_remembered_session']

let verifying: Promise<void> | null = null
const SWITCH_NOTICE_KEY = 'eduquizlabs_account_switched'

function dashboardFor(role: string) {
  return role === 'teacher' ? '/dashboard/teacher' : role === 'parent' ? '/dashboard/parent' : '/dashboard/student'
}

/**
 * The login lives in a cookie that every tab shares, but each tab keeps its own
 * copy of the profile. Signing in to another account in a second tab therefore
 * changes who this tab really is. When that happens, follow the real login and
 * tell the person why, instead of failing with "authentication required".
 */
function followRealAccount(user: { id?: unknown; role?: unknown; full_name?: unknown; fullName?: unknown }) {
  try {
    const raw = window.localStorage.getItem('current_user')
    const stored = raw ? JSON.parse(raw) : null
    const storedId = String(stored?.id ?? stored?.user_id ?? '')
    const realId = String(user?.id ?? '')
    if (!realId || !storedId || storedId === realId) return
    const role = String(user.role || 'student').toLowerCase()
    window.localStorage.setItem('current_user', JSON.stringify({ ...user, fullName: user.fullName || user.full_name }))
    window.localStorage.setItem('supabase_user_id', realId)
    window.sessionStorage.setItem(SWITCH_NOTICE_KEY, JSON.stringify({ name: String(user.full_name || user.fullName || ''), role, previousRole: String(stored?.role || '') }))
    window.location.replace(dashboardFor(role))
  } catch {}
}

function endSession() {
  try {
    for (const key of STORED_PROFILE_KEYS) {
      window.localStorage.removeItem(key)
      window.sessionStorage.removeItem(key)
    }
  } catch {}
  window.location.replace('/?expired=1')
}

// A 401 from one API route can also mean "wrong role for this route", so ask the
// session endpoint before signing the user out.
function verifySession(fetchImpl: typeof window.fetch) {
  if (verifying) return verifying
  verifying = (async () => {
    try {
      const response = await fetchImpl('/api/auth/session', { credentials: 'include', cache: 'no-store' })
      if (response.status === 401) endSession()
      else if (response.ok) {
        const data = await response.json().catch(() => null)
        if (data?.user) followRealAccount(data.user)
      }
    } catch {
      // Offline or server error: leave the page as it is.
    } finally {
      verifying = null
    }
  })()
  return verifying
}

/**
 * Sends people back to sign in when their session has expired, instead of
 * leaving them on a page full of "Unauthorized." errors. The browser keeps a
 * copy of the profile in localStorage, which can outlive the real session.
 */
export function SessionWatcher() {
  const [notice, setNotice] = useState<{ name: string; role: string; previousRole: string } | null>(null)

  useEffect(() => {
    const originalFetch = window.fetch

    window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
      const response = await originalFetch(input, init)
      if (response.status === 401 && needsSession(window.location.pathname)) {
        try {
          const raw = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
          const url = new URL(raw, window.location.href)
          if (url.origin === window.location.origin && url.pathname.startsWith('/api/') && !url.pathname.startsWith('/api/auth/')) {
            void verifySession(originalFetch)
          }
        } catch {}
      }
      return response
    }

    let hasProfile = false
    try { hasProfile = Boolean(window.localStorage.getItem('current_user')) } catch {}
    if (hasProfile && needsSession(window.location.pathname)) void verifySession(originalFetch)

    // Re-check when the person comes back to this tab: they may have signed in elsewhere.
    const onVisible = () => {
      if (document.visibilityState === 'visible' && needsSession(window.location.pathname)) void verifySession(originalFetch)
    }
    document.addEventListener('visibilitychange', onVisible)

    try {
      const raw = window.sessionStorage.getItem(SWITCH_NOTICE_KEY)
      if (raw) { window.sessionStorage.removeItem(SWITCH_NOTICE_KEY); setNotice(JSON.parse(raw)) }
    } catch {}

    return () => { window.fetch = originalFetch; document.removeEventListener('visibilitychange', onVisible) }
  }, [])

  if (!notice) return null
  return (
    <div role="status" className="edu-pop-in fixed inset-x-3 top-3 z-[100] mx-auto max-w-xl rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900 shadow-lg dark:border-amber-900/60 dark:bg-amber-950 dark:text-amber-100">
      <p className="font-semibold">Switched to {notice.name || 'another account'} ({notice.role})</p>
      <p className="mt-1 leading-6">
        Someone signed in to this account in another tab. A browser can only be signed in to one EduQuizLabs account at a time, so every tab now uses it.
        To use a {notice.previousRole || 'second'} account at the same time, open it in a private/incognito window or another browser.
      </p>
      <button type="button" onClick={() => setNotice(null)} className="mt-2 rounded-lg px-2 py-1 text-xs font-semibold underline-offset-2 hover:underline">Got it</button>
    </div>
  )
}
