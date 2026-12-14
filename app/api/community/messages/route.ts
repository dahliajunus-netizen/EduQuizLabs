import { NextRequest, NextResponse } from 'next/server';
import { authenticatedUser, supabaseDb } from '@/lib/server/supabase';

const MAX_LENGTH = 500;

// Moderation terms are intentionally kept server-side so the client cannot bypass the filter.
// The matcher also catches common obfuscation (spacing, punctuation, repeated letters, and
// simple leetspeak) instead of relying on exact substring matches.
const BLOCKED_TERMS = [
  // Profanity / sexual insults
  'fuck', 'shit', 'bitch', 'asshole', 'bastard', 'dick', 'piss', 'cunt', 'slut', 'whore',
  'motherfucker', 'bullshit', 'dumbass', 'jackass', 'dipshit', 'douchebag',
  // Common identity-targeting slurs
  'nigger', 'nigga', 'faggot', 'fag', 'dyke', 'tranny', 'retard', 'spic', 'wetback',
  'chink', 'gook', 'kike', 'raghead', 'beaner', 'cracker', 'coon', 'sandnigger',
  'porn', 'porno', 'nude', 'nudes', 'sex', 'sexy', 'horny', 'penis', 'vagina', 'boobs', 'kys',
  // Indonesian profanity and insults
  'anjing', 'anjg', 'anjir', 'njing', 'bangsat', 'bgst', 'kontol', 'kntl', 'memek', 'mmk', 'ngentot', 'ngentod',
  'entot', 'jembut', 'pepek', 'peler', 'titit', 'goblok', 'goblog', 'tolol', 'bego', 'bodoh', 'idiot', 'babi',
  'bajingan', 'brengsek', 'keparat', 'kampret', 'jancok', 'jancuk', 'cok', 'asu', 'tai', 'taik', 'lonte',
  'pelacur', 'perek', 'sundal', 'bencong', 'banci', 'autis', 'sinting', 'bokep', 'coli',
  'colmek', 'sange', 'bugil', 'telanjang', 'mampus', 'modar',
];

// Strong terms are also caught inside longer words (e.g. "kontolnya", "fuckyou").
const SUBSTRING_TERMS = [
  'fuck', 'shit', 'bitch', 'nigger', 'nigga', 'faggot', 'motherfuck', 'porn',
  'anjing', 'bangsat', 'kontol', 'memek', 'ngentot', 'ngentod', 'jembut', 'pepek', 'goblok', 'goblog',
  'bajingan', 'brengsek', 'jancok', 'jancuk', 'lonte', 'pelacur', 'bokep', 'colmek', 'telanjang',
];

// Links and personal details are blocked to protect students.
const LINK_PATTERN = /(https?:\/\/|www\.|\b[a-z0-9-]+\.(com|net|org|id|io|co|me|ly|gg|xyz|link|site|online|app)\b|discord\.gg|t\.me\/|wa\.me\/)/i;
const EMAIL_PATTERN = /[^\s@]+@[^\s@]+\.[a-z]{2,}/i;
// Indonesian mobile numbers (08…, +62 8…) and other international numbers.
const PHONE_PATTERN = /(?:\+62[\s.-]?|\b0)8\d[\d\s.-]{6,}\d|\+\d{1,3}[\s.-]?\d[\d\s.-]{6,}\d/;
const SOCIAL_PATTERN = /\b(ig|instagram|tiktok|snap(chat)?|whatsapp|wa|line|telegram|discord)\s*[:@]\s*\S+/i;

const RATE_WINDOW_MS = 60_000;
const RATE_MAX_MESSAGES = 5;
const DUPLICATE_WINDOW_MS = 5 * 60_000;

// Short words are matched only as whole words, so they never hit inside ordinary words.
const BLOCKED_SET = new Set(BLOCKED_TERMS.filter((term) => term.length >= 3));

const LEET_MAP: Record<string, string> = {
  '0': 'o',
  '1': 'i',
  '3': 'e',
  '4': 'a',
  '5': 's',
  '7': 't',
  '@': 'a',
  '$': 's',
};

function normalizeForModeration(value: string) {
  return [...value.toLowerCase()]
    .map((char) => LEET_MAP[char] || char)
    .join('');
}

/** 'anjiiing' -> 'anjing'. */
function collapseRepeats(value: string) {
  return value.replace(/(.)\1+/g, '$1');
}

function containsBlockedTerm(input: string) {
  // Check whole alphanumeric tokens after simple leetspeak normalization.
  // The original message is never modified.
  const tokens = input.normalize('NFKC').match(/[A-Za-z0-9@$]+/g) || [];
  for (const token of tokens) {
    const normalized = normalizeForModeration(token);
    if (BLOCKED_SET.has(normalized) || BLOCKED_SET.has(collapseRepeats(normalized))) return true;
  }

  // Strong terms hidden inside a longer word or behind repeated letters. Checked
  // per word, so two innocent words next to each other never combine into a match.
  for (const word of input.normalize('NFKC').split(/\s+/)) {
    const squashed = collapseRepeats(normalizeForModeration(word).replace(/[^a-z]/g, ''));
    if (SUBSTRING_TERMS.some((term) => squashed.includes(collapseRepeats(term)))) return true;
  }

  // Also catch punctuation-separated spellings such as f.u.c.k without
  // touching ordinary words containing the same letters.
  for (const term of BLOCKED_SET) {
    if (term.length < 4) continue; // too short to match safely across separators
    const pattern = new RegExp(
      '(?<![A-Za-z])' +
        [...term]
          .map((char) => {
            const alternatives = [char];
            for (const [leet, normal] of Object.entries(LEET_MAP)) {
              if (normal === char) alternatives.push(leet);
            }
            return '[' + alternatives.join('') + ']';
          })
          .join('[^A-Za-z0-9]*') +
        '(?![A-Za-z])',
      'i',
    );
    if (pattern.test(input)) return true;
  }

  return false;
}

/** Returns a reason when the message breaks a chat rule other than profanity. */
function ruleViolation(message: string): string | null {
  if (LINK_PATTERN.test(message)) return 'Links are not allowed in the community chat.';
  if (EMAIL_PATTERN.test(message) || PHONE_PATTERN.test(message) || SOCIAL_PATTERN.test(message)) {
    return 'For your safety, do not share emails, phone numbers or social media accounts in the community chat.';
  }
  const letters = message.replace(/[^A-Za-z]/g, '');
  if (letters.length >= 12 && letters === letters.toUpperCase()) return 'Please do not write in all capital letters.';
  if (/(.)\1{7,}/.test(message)) return 'Please do not spam repeated characters.';
  return null;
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

function sanitizeMessage(input: string) {
  return input
    .normalize('NFKC')
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .trim()
    .replace(/\s+/g, ' ');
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
      'community_messages?select=id,user_id,full_name,role,country,message,created_at&order=created_at.desc&limit=' + limit + sinceFilter,
    );
    return NextResponse.json(Array.isArray(rows) ? rows.reverse() : [], {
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
        full_name: String(profile.full_name || user.email || 'EduQuizLabs User').slice(0, 120),
        role,
        country: country.slice(0, 80),
        message,
      }),
    });

    const created = Array.isArray(rows) ? rows[0] : null;
    return NextResponse.json(created || { message }, { status: 201 });
  } catch (error) {
    console.error('[Community Chat] POST failed:', error);
    return NextResponse.json({ error: 'Failed to send message.' }, { status: 500 });
  }
}
