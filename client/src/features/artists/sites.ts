import {
  siArtstation,
  siBehance,
  siBilibili,
  siBluesky,
  siBoosty,
  siBuymeacoffee,
  siCarrd,
  siDeviantart,
  siDiscord,
  siDribbble,
  siEtsy,
  siFacebook,
  siFlickr,
  siFuraffinity,
  siGithub,
  siGumroad,
  siInstagram,
  siKofi,
  siLinktree,
  siMastodon,
  siNewgrounds,
  siNiconico,
  siPatreon,
  siPinterest,
  siPixiv,
  siReddit,
  siSinaweibo,
  siTelegram,
  siThreads,
  siTiktok,
  siTumblr,
  siTwitch,
  siVimeo,
  siVk,
  siX,
  siYoutube,
} from 'simple-icons';

/** A site an artist link points at. */
export interface Site {
  name: string;
}

/** A site's logo: one path in a 24 x 24 box. */
export interface SiteIcon {
  path: string;
  /** The site's own colour, or null to use the text colour. */
  color: string | null;
}

const brand = (i: { path: string; hex: string }): SiteIcon => ({ path: i.path, color: `#${i.hex}` });
/** For logos that are black, or too dark or too pale to read on one of the themes. */
const plain = (i: { path: string }): SiteIcon => ({ path: i.path, color: null });

interface KnownSite extends Site {
  /** Missing when the icon set has no logo for the site; it gets the generic icon. */
  icon?: SiteIcon;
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

// Logos come from the simple-icons package and are built into the app, so showing one
// never asks another server.
const KNOWN: KnownSite[] = [
  // pixiv profile links carry a number, not a name; pixiv.me/name has the name
  { key: 'pixiv', name: 'Pixiv', icon: brand(siPixiv), hosts: ['pixiv.net', 'pixiv.me'], user: (u) => (u.hostname.endsWith('pixiv.me') ? seg(u) : after('users', 'member.php')(u) ?? u.searchParams.get('id')) },
  { key: 'fanbox', name: 'Fanbox', hosts: ['fanbox.cc'], user: (u, sub) => sub ?? first([])(u) },
  { key: 'x', name: 'X', icon: plain(siX), hosts: ['x.com', 'twitter.com'], user: first(['home', 'i', 'intent', 'search', 'hashtag', 'explore', 'share']) },
  { key: 'bluesky', name: 'Bluesky', icon: brand(siBluesky), hosts: ['bsky.app'], user: after('profile') },
  { key: 'danbooru', name: 'Danbooru', hosts: ['danbooru.donmai.us'], user: (u) => tagsParam(u) ?? u.searchParams.get('search[name]') },
  { key: 'gelbooru', name: 'Gelbooru', hosts: ['gelbooru.com'], user: tagsParam },
  { key: 'deviantart', name: 'DeviantArt', icon: brand(siDeviantart), hosts: ['deviantart.com'], user: (u, sub) => sub ?? first(['art', 'tag', 'search', 'watch'])(u) },
  { key: 'artstation', name: 'ArtStation', icon: brand(siArtstation), hosts: ['artstation.com'], user: (u, sub) => sub ?? first(['artwork', 'search', 'learning', 'marketplace', 'jobs'])(u) },
  { key: 'instagram', name: 'Instagram', icon: brand(siInstagram), hosts: ['instagram.com'], user: first(['p', 'reel', 'reels', 'explore', 'stories']) },
  { key: 'tumblr', name: 'Tumblr', icon: plain(siTumblr), hosts: ['tumblr.com'], user: (u, sub) => sub ?? (seg(u) === 'blog' ? after('view')(u) ?? seg(u, 1) : first(['tagged', 'search', 'dashboard'])(u)) },
  { key: 'patreon', name: 'Patreon', icon: plain(siPatreon), hosts: ['patreon.com'], user: (u) => after('c', 'cw')(u) ?? first(['posts', 'user', 'home', 'search', 'checkout'])(u) },
  { key: 'fantia', name: 'Fantia', hosts: ['fantia.jp'], user: after('fanclubs') },
  { key: 'skeb', name: 'Skeb', hosts: ['skeb.jp'], user: first(['works', 'search']) },
  { key: 'youtube', name: 'YouTube', icon: brand(siYoutube), hosts: ['youtube.com', 'youtu.be'], user: (u) => after('c', 'user', 'channel')(u) ?? (seg(u)?.startsWith('@') ? seg(u)!.slice(1) : null) },
];

// Sites that only get an icon: they are still labelled and filtered by their domain.
const ICON_ONLY: { hosts: string[]; icon: SiteIcon }[] = [
  { hosts: ['facebook.com', 'fb.com'], icon: brand(siFacebook) },
  { hosts: ['threads.net', 'threads.com'], icon: plain(siThreads) },
  { hosts: ['pinterest.com'], icon: brand(siPinterest) },
  { hosts: ['tiktok.com'], icon: plain(siTiktok) },
  { hosts: ['twitch.tv'], icon: brand(siTwitch) },
  { hosts: ['reddit.com'], icon: brand(siReddit) },
  { hosts: ['discord.gg', 'discord.com'], icon: brand(siDiscord) },
  { hosts: ['mastodon.social', 'mastodon.art'], icon: brand(siMastodon) },
  { hosts: ['weibo.com', 'weibo.cn'], icon: brand(siSinaweibo) },
  { hosts: ['bilibili.com'], icon: brand(siBilibili) },
  { hosts: ['nicovideo.jp'], icon: plain(siNiconico) },
  { hosts: ['vk.com'], icon: brand(siVk) },
  { hosts: ['t.me', 'telegram.me'], icon: brand(siTelegram) },
  { hosts: ['behance.net'], icon: brand(siBehance) },
  { hosts: ['dribbble.com'], icon: brand(siDribbble) },
  { hosts: ['newgrounds.com'], icon: brand(siNewgrounds) },
  { hosts: ['furaffinity.net'], icon: plain(siFuraffinity) },
  { hosts: ['flickr.com'], icon: brand(siFlickr) },
  { hosts: ['vimeo.com'], icon: brand(siVimeo) },
  { hosts: ['github.com'], icon: plain(siGithub) },
  { hosts: ['ko-fi.com'], icon: brand(siKofi) },
  { hosts: ['buymeacoffee.com'], icon: plain(siBuymeacoffee) },
  { hosts: ['boosty.to'], icon: brand(siBoosty) },
  { hosts: ['gumroad.com'], icon: brand(siGumroad) },
  { hosts: ['etsy.com'], icon: brand(siEtsy) },
  { hosts: ['linktr.ee'], icon: plain(siLinktree) },
  { hosts: ['carrd.co'], icon: brand(siCarrd) },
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
  return hit ? { name: hit.site.name } : null;
}

/** The known site with the server's site key, or null for any other key. */
export function siteByKey(key: string): Site | null {
  const site = KNOWN.find((k) => k.key === key);
  return site ? { name: site.name } : null;
}

const iconOfHost = (host: string) => ICON_ONLY.find((o) => o.hosts.some((h) => host === h || host.endsWith(`.${h}`)))?.icon ?? null;

/** The logo for a link's site, or null when there is none. */
export function siteIcon(url: string): SiteIcon | null {
  const hit = match(url);
  if (hit) return hit.site.icon ?? null;
  const host = linkHost(url);
  return host ? iconOfHost(host) : null;
}

/** The logo for the server's site key, which is the domain for sites it doesn't know. */
export function siteIconByKey(key: string): SiteIcon | null {
  const site = KNOWN.find((k) => k.key === key);
  return site ? (site.icon ?? null) : iconOfHost(key);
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
