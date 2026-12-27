'use client';
import { useEffect, useEffectEvent, useRef } from 'react';

// Single-flight reads with a trailing refresh. A classroom tapping together
// costs one refresh per burst instead of a request per player.
export function useRoomSync(
  quizId: string | undefined,
  audience: 'host' | 'players',
  status: string | undefined,
  refresh: (signal: AbortSignal) => Promise<void | false>,
) {
  const retry = useRef(() => {});
  const read = useEffectEvent(refresh);
  const isIdle = useEffectEvent(
    () => status === 'lobby' || status === 'intermission' || status === 'results',
  );
  const finished = status === 'finished';
  useEffect(() => {
    if (!quizId && audience === 'host') return;
    let closed = false,
      running = false,
      again = false,
      connected = false;
    let timer = 0,
      last = 0,
      finalRetries = 0;
    let disconnect: (() => void) | undefined;
    let controller: AbortController | undefined;
    const delay = () => (connected ? (isIdle() ? 2000 : 1350) : isIdle() ? 900 : 500);
    function schedule(ms: number) {
      if (closed) return;
      window.clearTimeout(timer);
      timer = window.setTimeout(tick, ms);
    }
    function wake() {
      if (closed) return;
      if (running) {
        again = true;
        return;
      }
      schedule(Math.max(0, last + 180 - Date.now()));
    }
    async function tick() {
      if (closed || running) return;
      running = true;
      last = Date.now();
      const request = new AbortController();
      controller = request;
      const timeout = window.setTimeout(
        () => request.abort(new DOMException('Connection timed out', 'TimeoutError')),
        6000,
      );
      let failed = false;
      try {
        failed = (await read(request.signal)) === false;
      } finally {
        window.clearTimeout(timeout);
        running = false;
        if (again) {
          again = false;
          wake();
        } else if (!finished) schedule(delay());
        else if (failed && finalRetries++ < 3) schedule(1500);
      }
    }
    function onVisible() {
      if (!document.hidden) wake();
    }
    window.addEventListener('online', wake);
    document.addEventListener('visibilitychange', onVisible);
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const apikey =
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (quizId && !finished && url && apikey) {
      void import('@supabase/realtime-js')
        .then(({ RealtimeClient }) => {
          if (closed) return;
          const client = new RealtimeClient(url.replace(/^http/, 'ws') + '/realtime/v1', {
            params: { apikey },
          });
          const channel = client.channel(`room-${quizId}-${audience}`);
          disconnect = () => {
            void client.removeChannel(channel);
            void client.disconnect();
          };
          channel.on('broadcast', { event: 'refresh' }, wake).subscribe((state) => {
            if (closed) return;
            connected = state === 'SUBSCRIBED';
            wake();
          });
        })
        .catch(() => {
          connected = false;
        });
    }
    retry.current = wake;
    void tick();
    return () => {
      closed = true;
      controller?.abort();
      window.clearTimeout(timer);
      window.removeEventListener('online', wake);
      document.removeEventListener('visibilitychange', onVisible);
      disconnect?.();
    };
  }, [quizId, audience, finished]);
  return () => retry.current();
}
