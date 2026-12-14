import { NextRequest, NextResponse } from 'next/server';
import { authenticatedUser, supabaseDb } from '@/lib/server/supabase';
import { containsBlockedTerm, ruleViolation, sanitizeMessage } from '@/lib/moderation';

const MAX_LENGTH = 500;

const RATE_WINDOW_MS = 60_000;
const RATE_MAX_MESSAGES = 5;
const DUPLICATE_WINDOW_MS = 5 * 60_000;

/** Chat messages are deleted after this many days (stated in the Privacy Policy). */
const RETENTION_DAYS = 90;

// Data minimization: other users only see a first name, never an ID or email.
function firstName(fullName: unknown) {
  return String(fullName || '').trim().split(/s+/)[0]?.slice(0, 40) || 'User';
}

function publicMessage(row: any) {
  return { id: row.id, full_name: firstName(row.full_name), role: row.role, country: row.country, message: row.message, created_at: row.created_at };
}

async function rateLimitReason(userId: string, message: string): Promise<string | null> {
  const since = new Date(Date.now() - DUPLICATE_WINDOW_MS).toISOString();
  const rows = await supabaseDb(
    'community_messages?user_id=eq.' + encodeURIComponent(userId) + '&created_at=gte.' + encodeURIComponent(since) + '&select=message,created_at&order=created_at.desc&limit=20',
  );
  const recent = Array.isArray(rows) ? rows : [];
  const inWindow = recent.filter((r: any) => Date.now() - new Date(r.created_at).getTime() < RATE_WINDOW_MS);
  if (inWindow.length >= RATE_MAX_MESSAGES) return 'You are sending messages too quickly. Please wait a minute.';
  const lower = message.toLowerCase();
  if (recent.some((r: any) => String(r.message || '').toLowerCase() === lower)) return 'You already sent this message.';
  return null;
}

async function getProfile(userId: string) {
  const rows = await supabaseDb(
    'users?id=eq.' + encodeURIComponent(userId) + '&select=id,full_name,role,country&limit=1',
  );
  return Array.isArray(rows) ? rows[0] : null;
}

export async function GET(request: NextRequest) {
  const user = await authenticatedUser(request);
  if (!user?.id) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  try {
    const url = new URL(request.url);
    const since = url.searchParams.get('since');
    const limit = Math.min(Math.max(Number(url.searchParams.get('limit') || 100), 1), 100);
    const sinceFilter = since ? '&created_at=gte.' + encodeURIComponent(since) : '';
    const rows = await supabaseDb(
      'community_messages?select=id,full_name,role,country,message,created_at&order=created_at.desc&limit=' + limit + sinceFilter,
    );
    return NextResponse.json(Array.isArray(rows) ? rows.reverse().map(publicMessage) : [], {
      headers: { 'Cache-Control': 'no-store' },
    });
  } catch (error) {
    console.error('[Community Chat] GET failed:', error);
    return NextResponse.json({ error: 'Failed to load community messages.' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const user = await authenticatedUser(request);
  if (!user?.id) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  try {
    const body = await request.json().catch(() => null);
    const raw = typeof body?.message === 'string' ? body.message : '';
    const message = sanitizeMessage(raw);

    if (!message) return NextResponse.json({ error: 'Please keep the community chat appropriate and respectful.' }, { status: 400 });
    if (containsBlockedTerm(message)) {
      return NextResponse.json({ error: 'Please keep the community chat appropriate and respectful.' }, { status: 400 });
    }
    if (message.length > MAX_LENGTH) {
      return NextResponse.json({ error: 'Message must be ' + MAX_LENGTH + ' characters or fewer.' }, { status: 400 });
    }
    const rule = ruleViolation(message);
    if (rule) return NextResponse.json({ error: rule }, { status: 400 });
    const limited = await rateLimitReason(String(user.id), message);
    if (limited) return NextResponse.json({ error: limited }, { status: 429 });

    const profile = await getProfile(String(user.id));
    if (!profile?.id || !profile?.role) {
      return NextResponse.json({ error: 'User profile not found.' }, { status: 403 });
    }

    const role = String(profile.role).toLowerCase();
    if (!['student', 'teacher', 'admin'].includes(role)) {
      return NextResponse.json({ error: 'This account cannot use community chat.' }, { status: 403 });
    }

    const country = String(profile.country || '').trim() || 'Unknown';
    const rows = await supabaseDb('community_messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Prefer: 'return=representation',
      },
      body: JSON.stringify({
        user_id: String(profile.id),
        full_name: firstName(profile.full_name),
        role,
        country: country.slice(0, 80),
        message,
      }),
    });

    const created = Array.isArray(rows) ? rows[0] : null;

    // Retention: remove messages older than RETENTION_DAYS. Best effort; never blocks sending.
    const cutoff = new Date(Date.now() - RETENTION_DAYS * 86_400_000).toISOString();
    await supabaseDb('community_messages?created_at=lt.' + encodeURIComponent(cutoff), { method: 'DELETE' }).catch(() => {});

    return NextResponse.json(created ? publicMessage(created) : { message }, { status: 201 });
  } catch (error) {
    console.error('[Community Chat] POST failed:', error);
    return NextResponse.json({ error: 'Failed to send message.' }, { status: 500 });
  }
}
