import { after } from 'next/server';

// Send only a wake-up signal. Never publish player data, game codes, answers
// or state transitions. Each recipient must read its own authorized endpoint.
export function signalRoom(quizId: string, audience: 'host' | 'players') {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const apikey =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !apikey) return;
  after(async () => {
    try {
      const response = await fetch(url + '/realtime/v1/api/broadcast', {
        method: 'POST',
        headers: { apikey, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: [{ topic: `room-${quizId}-${audience}`, event: 'refresh', payload: {}, private: false }],
        }),
        signal: AbortSignal.timeout(2500),
        cache: 'no-store',
      });
      await response.body?.cancel();
      if (!response.ok) console.warn('[Live] Realtime unavailable, using polling', response.status);
    } catch {
      /* Polling also covers networks with WebSockets disabled. */
    }
  });
}
