/** A site an artist link points at, with the letter mark shown as its icon. */
export interface Site {
  name: string;
  mark: string;
  color: string;
}

interface KnownSite extends Site {
  /** The server's key for the site (server/pinako/func/sites.py), used by `site:` search tokens. */
  key: string;
  hosts: string[];
  /** Reads the account name from a profile link, or returns null. */
  user?: (u: URL, sub: string | null) => string | null;
}

const seg = (u: URL, i = 0) => {
  const parts = u.pathname.split('/').filter(Boolean).map((p) => decodeURIComponent(p));
  return parts[i] ?? null;
};
/** First path part, skipping site pages that aren't profiles. */
const first = (skip: string[]) => (u: URL) => {
  const s = seg(u);
  return s && !skip.includes(s.toLowerCase()) ? s.replace(/^@/, '') : null;
};
/** "name" from "/key/name" anywhere in the path, e.g. /profile/name. */
const after = (...keys: string[]) => (u: URL) => {
  const parts = u.pathname.split('/').filter(Boolean);
  const i = parts.findIndex((p) => keys.includes(p.toLowerCase()));
  return i >= 0 && parts[i + 1] ? decodeURIComponent(parts[i + 1]!).replace(/^@/, '') : null;
};
const tagsParam = (u: URL) => u.searchParams.get('tags')?.split(' ')[0] || null;

// Letter marks instead of real logos, so no brand assets are fetched or shipped.
const KNOWN: KnownSite[] = [
  // pixiv profile links carry a number, not a name; pixiv.me/name has the name
  { key: 'pixiv', name: 'Pixiv', mark: 'P', color: '#0096fa', hosts: ['pixiv.net', 'pixiv.me'], user: (u) => (u.hostname.endsWith('pixiv.me') ? seg(u) : after('users', 'member.php')(u) ?? u.searchParams.get('id')) },
  { key: 'fanbox', name: 'Fanbox', mark: 'F', color: '#2b5a8f', hosts: ['fanbox.cc'], user: (u, sub) => sub ?? first([])(u) },
  { key: 'x', name: 'X', mark: 'X', color: '#3a3c44', hosts: ['x.com', 'twitter.com'], user: first(['home', 'i', 'intent', 'search', 'hashtag', 'explore', 'share']) },
  { key: 'bluesky', name: 'Bluesky', mark: 'B', color: '#1f6fd6', hosts: ['bsky.app'], user: after('profile') },
  { key: 'danbooru', name: 'Danbooru', mark: 'D', color: '#a0612a', hosts: ['danbooru.donmai.us'], user: (u) => tagsParam(u) ?? u.searchParams.get('search[name]') },
  { key: 'gelbooru', name: 'Gelbooru', mark: 'G', color: '#2a6aa0', hosts: ['gelbooru.com'], user: tagsParam },
  { key: 'deviantart', name: 'DeviantArt', mark: 'D', color: '#058a4a', hosts: ['deviantart.com'], user: (u, sub) => sub ?? first(['art', 'tag', 'search', 'watch'])(u) },
  { key: 'artstation', name: 'ArtStation', mark: 'A', color: '#1a7cb8', hosts: ['artstation.com'], user: (u, sub) => sub ?? first(['artwork', 'search', 'learning', 'marketplace', 'jobs'])(u) },
  { key: 'instagram', name: 'Instagram', mark: 'I', color: '#b8327a', hosts: ['instagram.com'], user: first(['p', 'reel', 'reels', 'explore', 'stories']) },
  { key: 'tumblr', name: 'Tumblr', mark: 'T', color: '#34526f', hosts: ['tumblr.com'], user: (u, sub) => sub ?? (seg(u) === 'blog' ? after('view')(u) ?? seg(u, 1) : first(['tagged', 'search', 'dashboard'])(u)) },
  { key: 'patreon', name: 'Patreon', mark: 'P', color: '#c2413a', hosts: ['patreon.com'], user: (u) => after('c', 'cw')(u) ?? first(['posts', 'user', 'home', 'search', 'checkout'])(u) },
  { key: 'fantia', name: 'Fantia', mark: 'F', color: '#c2366a', hosts: ['fantia.jp'], user: after('fanclubs') },
  { key: 'skeb', name: 'Skeb', mark: 'S', color: '#1d8a80', hosts: ['skeb.jp'], user: first(['works', 'search']) },
  { key: 'youtube', name: 'YouTube', mark: 'Y', color: '#c4302b', hosts: ['youtube.com', 'youtu.be'], user: (u) => after('c', 'user', 'channel')(u) ?? (seg(u)?.startsWith('@') ? seg(u)!.slice(1) : null) },
];

/** Hostname without "www.", or null when the text isn't an http(s) address. */
export function linkHost(url: string): string | null {
  try {
    const u = new URL(url);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
    return u.hostname.replace(/^www\./, '').toLowerCase() || null;
  } catch {
    return null;
  }
}

function match(url: string) {
  const host = linkHost(url);
  if (!host) return null;
  for (const site of KNOWN)
    for (const h of site.hosts) {
      if (host === h) return { site, sub: null };
      if (host.endsWith(`.${h}`)) {
        const sub = host.slice(0, -h.length - 1);
        return { site, sub: sub === 'm' || sub === 'mobile' ? null : sub };
      }
    }
  return null;
}

/** The known site for a link, or null for any other site. Subdomains count (e.g. name.fanbox.cc). */
export function siteOf(url: string): Site | null {
  const hit = match(url);
  return hit ? { name: hit.site.name, mark: hit.site.mark, color: hit.site.color } : null;
}

/** The known site with the server's site key, or null for any other key. */
export function siteByKey(key: string): Site | null {
  const site = KNOWN.find((k) => k.key === key);
  return site ? { name: site.name, mark: site.mark, color: site.color } : null;
}

/** The account name in a known site's profile link, or null when there is none. */
export function linkUser(url: string): string | null {
  const hit = match(url);
  if (!hit?.site.user) return null;
  try {
    return hit.site.user(new URL(url), hit.sub)?.trim() || null;
  } catch {
    return null;
  }
}

/** What to show on a link: the account name for known sites (or the site name when the
 * link has none), else the domain. */
export function linkLabel(url: string): string {
  const site = siteOf(url);
  if (site) return linkUser(url) ?? site.name;
  return linkHost(url) ?? url;
}

/** Tidy typed input into an address: trims it and adds https:// when the scheme is missing. */
export function normalizeLink(input: string): string {
  const t = input.trim();
  if (!t) return '';
  return /^[a-z][a-z0-9+.-]*:\/\//i.test(t) ? t : `https://${t}`;
}

/** Why an address can't be added, or null when it can. Mirrors the server's checks. */
export function linkProblem(url: string, existing: string[]): string | null {
  if (!url) return 'Enter an address.';
  if (!linkHost(url) || /\s/.test(url)) return 'That is not a web address.';
  if (existing.includes(url)) return 'That link is already there.';
  if (existing.length >= 50) return 'An artist can have at most 50 links.';
  return null;
}
