import 'server-only';

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

// Use Supabase Auth's one-time codes. Neither the service role nor an existing
// browser session may authorize a password change through account help.
export async function authMailRequest(
  action: 'recover' | 'resend' | 'verify' | 'user' | 'logout',
  body: Record<string, string>,
  token?: string,
) {
  if (!url || !key) throw new Error('Missing Auth configuration');
  return fetch(url + '/auth/v1/' + action, {
    method: action === 'user' ? 'PUT' : 'POST',
    headers: {
      apikey: key,
      'Content-Type': 'application/json',
      ...(token ? { Authorization: 'Bearer ' + token } : {}),
    },
    body: JSON.stringify(body),
    cache: 'no-store',
    signal: AbortSignal.timeout(10000),
  });
}
