# EduQuizLabs

**A free learning platform where teachers run classes, tests and live quizzes, students see their progress, and parents follow along.**

Live: <https://eduquizlabs.vercel.app>

Built by students of SMP Labschool Cibubur: Aidan Rayka Dewabrata, Atha Badzikh Dodi Elang Permana, Bagas Almer Dzaky, Bilal Abrizam, Maher Akbar Alvarez and Raga Natha Aditya. ISIF Gold Medalist.

## The problem

Many schools juggle a separate tool for class materials, another for tests, another for quizzes, and a group chat for everything else. Teachers lose time, students lose track of their progress, and parents see nothing until report cards. Online tests are also easy to cheat on by switching tabs.

## What EduQuizLabs does

| For | Features |
|---|---|
| **Teachers** | Classes with join codes · courses with materials (Canva, Google Docs/Slides and YouTube open inside the app) · assignments with grading · Test Maker with five question types · per-test analytics (average, median, pass rate against the KKM, score spread, hardest questions) · live quizzes with a QR code and a leaderboard · a feedback inbox |
| **Tests** | Multiple choice, **complex multiple choice** (several correct answers), true/false, fill in the blank, matching · optional time limit with auto-submit · optional password · attempts limit · review after submission · optional **CBT mode**: warns when a student leaves the test tab, auto-submits after 2 warnings, blocks copy/paste |
| **Students** | Dashboard of classes and upcoming work · a progress timeline of every graded test and assignment, filterable by class · live quizzes · moderated community chat |
| **Parents** | Link to a child with the code from the child's Settings · read-only view of the child's classes and progress timeline |
| **Everyone** | Feedback to the teacher or to the EduQuizLabs team · light/dark mode · 8 languages including Malay via Google Translate · works on phones |

## Safety and privacy

- **All data access goes through the server.** The browser never talks to the database tables directly. Each API route checks who is signed in and what they own, for example that a teacher owns the class or that a student is enrolled.
- **Logins** are kept in HttpOnly cookies. Sign-in, sign-up, test passwords and parent codes are rate limited.
- **Children:** students under 18 need a parent or guardian's agreement and email at sign-up. The community chat filters English and Indonesian profanity, links, phone numbers, emails and social handles, and rate-limits messages.
- **Your data:** you can delete your account from Settings. See the [Privacy Policy](app/privacy/page.tsx).
- **CBT limits:** CBT mode notices leaving the tab or window. It cannot see a second device.

## Tech

Next.js 16 (App Router, React 19) · TypeScript · Tailwind CSS 4 · Supabase (Postgres, Auth) · Vercel.

```
app/            pages and API routes (app/api/**/route.ts)
components/     shared UI (analytics, chat, navbar, …)
lib/            scoring, chat moderation, embed links, server helpers
supabase/       SQL migrations
tests/          unit tests (node --test)
```

## Run it locally

1. Install Node.js 24 and pnpm 10.
2. Create `.env.local`:
   ```
   NEXT_PUBLIC_SUPABASE_URL=...
   NEXT_PUBLIC_SUPABASE_ANON_KEY=...
   SUPABASE_SERVICE_ROLE_KEY=...   # server only, never expose
   ```
3. Apply the SQL files in `supabase/migrations/` to your Supabase project in date order.
4. Start the app:
   ```
   pnpm install
   pnpm dev
   ```

Checks (the same as CI): `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`.

## Competition release checklist

- Apply `supabase/migrations/20261227190000_live_answer.sql` before deploying the live answer endpoint. It adds a service-only function that saves a pick and updates the player in one transaction. If you roll back, restore the previous route first. Keep the function until all deployments using it have drained.
- Live quiz functions target Tokyo (`hnd1`) to match the current Supabase database. Update the live quiz region in `vercel.json` if you move the database. The answer API returns `Server-Timing: answer_rpc` for the database request including network time.
- Apply `supabase/migrations/20261227090000_test_deadlines.sql` before using timed deadlines. Existing timestamps with time zone are left alone. Legacy dates keep the midnight UTC cutoff. Check the course card and the student's test list in both Jakarta and Kuala Lumpur. The date may differ, but both must represent the same instant.
- The [account help page](app/account-help/page.tsx) shows the support contact by default. To enable email codes, configure Supabase Auth email confirmation, SMTP delivery, and the **Confirm signup** and **Reset password** [email templates](https://supabase.com/docs/guides/auth/auth-email-templates) to include `{{ .Token }}`. Enable `NEXT_PUBLIC_EMAIL_CODES=true` at build time and runtime in staging first, then rebuild. Test registration, [confirmation resend](https://supabase.com/docs/reference/javascript/auth-resend), password reset, and expired codes with a controlled inbox before enabling production. Existing accounts are not automatically reverified. A verified mailbox does not establish a teacher's identity or verify a guardian's consent.
- Use three separate browser profiles with test data. Create a course, use **Add → Test**, and publish two questions. Submit one correct answer and one wrong answer. Expect 50/100 for all three roles and 50/50 plus 0/50 in the teacher's Results table. Test **Review attempt** and the attempt limit.
- Test **Next** and **Submit** on small screens. With one or three live questions, check that only intermediate results lead to another question, and the last results lead to the podium. Run a rehearsal on real devices with the expected number of participants.
