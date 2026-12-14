export type EmbedInfo = { src: string; provider: 'canva' | 'google' | 'youtube' };

/**
 * Turns a share link into a URL that can be shown inside the LMS in an iframe,
 * so students do not have to open a second site. Returns null when the link
 * cannot be embedded (the material then opens in a new tab as before).
 */
export function embedFor(link: string): EmbedInfo | null {
  let url: URL;
  try { url = new URL(link.trim()); } catch { return null; }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
  const host = url.hostname.replace(/^www\./, '').toLowerCase();
  const parts = url.pathname.split('/').filter(Boolean);

  // Canva: /design/<id>/<share-token>/(edit|view|watch) -> /design/<id>/<share-token>/view?embed
  if (host === 'canva.com' || host.endsWith('.canva.com') || host === 'canva.link') {
    if (host === 'canva.link') return null; // short links must be opened once to resolve
    const i = parts.indexOf('design');
    if (i < 0 || !parts[i + 1]) return null;
    const id = parts[i + 1];
    const token = parts[i + 2] && !['edit', 'view', 'watch', 'present'].includes(parts[i + 2]) ? parts[i + 2] : '';
    return { provider: 'canva', src: `https://www.canva.com/design/${encodeURIComponent(id)}${token ? `/${encodeURIComponent(token)}` : ''}/view?embed` };
  }

  // Google Docs / Slides / Sheets / Forms / Drive files.
  if (host === 'docs.google.com') {
    const kind = parts[0];
    const d = parts.indexOf('d');
    if (['document', 'presentation', 'spreadsheets'].includes(kind) && d > 0 && parts[d + 1]) {
      return { provider: 'google', src: `https://docs.google.com/${kind}/d/${encodeURIComponent(parts[d + 1])}/preview` };
    }
    if (kind === 'forms' && d > 0 && parts[d + 1]) {
      const prefix = parts[d + 1] === 'e' && parts[d + 2] ? `d/e/${encodeURIComponent(parts[d + 2])}` : `d/${encodeURIComponent(parts[d + 1])}`;
      return { provider: 'google', src: `https://docs.google.com/forms/${prefix}/viewform?embedded=true` };
    }
    return null;
  }
  if (host === 'drive.google.com') {
    const d = parts.indexOf('d');
    if (parts[0] === 'file' && d > 0 && parts[d + 1]) return { provider: 'google', src: `https://drive.google.com/file/d/${encodeURIComponent(parts[d + 1])}/preview` };
    return null;
  }

  // YouTube.
  if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'youtu.be') {
    const id = host === 'youtu.be' ? parts[0] : url.searchParams.get('v') || (parts[0] === 'shorts' || parts[0] === 'embed' ? parts[1] : '');
    if (id && /^[A-Za-z0-9_-]{6,20}$/.test(id)) return { provider: 'youtube', src: `https://www.youtube-nocookie.com/embed/${id}` };
  }
  return null;
}
