import { describe, expect, it } from 'vitest';
import { linkLabel, linkProblem, linkUser, normalizeLink, siteIcon, siteIconByKey, siteOf } from './sites';

describe('artist link sites', () => {
  it('recognises known sites, including subdomains and www', () => {
    expect(siteOf('https://www.pixiv.net/users/1')?.name).toBe('Pixiv');
    expect(siteOf('https://twitter.com/a')?.name).toBe('X');
    expect(siteOf('https://someone.fanbox.cc/')?.name).toBe('Fanbox');
    expect(siteOf('https://notpixiv.net/')).toBeNull();
  });

  it('finds the logo of a link, and none for sites without one', () => {
    expect(siteIcon('https://www.pixiv.net/users/1')?.color).toBe('#0096FA');
    expect(siteIcon('https://twitter.com/a')).toEqual(siteIcon('https://x.com/a'));
    expect(siteIcon('https://x.com/a')?.color).toBeNull();
    expect(siteIcon('https://moko.gumroad.com/')).not.toBeNull();
    expect(siteIcon('https://moko.fanbox.cc/')).toBeNull();
    expect(siteIcon('https://notko-fi.com/')).toBeNull();
    expect(siteIcon('not a link')).toBeNull();
  });

  it('finds the same logo by site key', () => {
    expect(siteIconByKey('pixiv')).toBe(siteIcon('https://pixiv.net/users/1'));
    expect(siteIconByKey('ko-fi.com')).toBe(siteIcon('https://ko-fi.com/moko'));
    expect(siteIconByKey('other')).toBeNull();
  });

  it('labels other sites by their domain', () => {
    expect(linkLabel('https://www.hirosato.art/about')).toBe('hirosato.art');
  });

  it.each([
    ['https://x.com/MokoCreate', 'MokoCreate'],
    ['https://twitter.com/MokoCreate/status/1', 'MokoCreate'],
    ['https://bsky.app/profile/moko.bsky.social', 'moko.bsky.social'],
    ['https://www.pixiv.net/users/123456', '123456'],
    ['https://www.pixiv.net/en/users/123456/artworks', '123456'],
    ['https://www.pixiv.net/member.php?id=42', '42'],
    ['https://pixiv.me/moko', 'moko'],
    ['https://moko.fanbox.cc/', 'moko'],
    ['https://www.fanbox.cc/@moko', 'moko'],
    ['https://danbooru.donmai.us/posts?tags=moko_create', 'moko_create'],
    ['https://gelbooru.com/index.php?page=post&s=list&tags=moko_create', 'moko_create'],
    ['https://www.deviantart.com/moko', 'moko'],
    ['https://moko.deviantart.com/', 'moko'],
    ['https://www.artstation.com/moko', 'moko'],
    ['https://www.instagram.com/moko/', 'moko'],
    ['https://moko.tumblr.com/', 'moko'],
    ['https://www.patreon.com/c/moko', 'moko'],
    ['https://www.patreon.com/moko', 'moko'],
    ['https://fantia.jp/fanclubs/9876', '9876'],
    ['https://skeb.jp/@moko', 'moko'],
    ['https://www.youtube.com/@moko', 'moko'],
  ])('shows the account name of %s', (url, name) => {
    expect(linkUser(url)).toBe(name);
    expect(linkLabel(url)).toBe(name);
  });

  it('falls back to the site name when a known link has no account', () => {
    expect(linkUser('https://x.com/')).toBeNull();
    expect(linkLabel('https://x.com/i/bookmarks')).toBe('X');
    expect(linkLabel('https://www.instagram.com/p/abc')).toBe('Instagram');
  });

  it('adds https:// when the scheme is missing', () => {
    expect(normalizeLink('  pixiv.net/users/1 ')).toBe('https://pixiv.net/users/1');
    expect(normalizeLink('http://a.example')).toBe('http://a.example');
    expect(normalizeLink('')).toBe('');
  });

  it('refuses bad, repeated and too many links', () => {
    expect(linkProblem('https://a.example', [])).toBeNull();
    expect(linkProblem('ftp://a.example', [])).not.toBeNull();
    expect(linkProblem('https://a.example', ['https://a.example'])).not.toBeNull();
    expect(linkProblem('https://b.example', Array.from({ length: 50 }, (_, i) => `https://${i}.example`))).not.toBeNull();
  });
});
