import { ART_EXTENSIONS } from '../../lib/artFiles';
import { describe, expect, it } from 'vitest';
import { chipFor, cycleList, listFilters, removeFromList, dateSummary, summarize, colorFilters, colorToken, cycleColor, cycleFileType, cycleToken, DEFAULT_TOLERANCE, extFilters, FILE_TYPES, fileTypeState, mergeTokens, parseColorToken, parseExtToken, parseInput, tagToken, tokenize, withColorTolerance, withExtensions, cycleSite, parseSiteToken, siteFilters, siteState, SOURCE_FLAGS, toggleSourceFlag, withSites, dateFilter, dateToken, parseDateToken, withDate } from './query';

describe('parseInput', () => {
  it('keeps type prefixes and strips custom category prefixes', () => {
    expect(parseInput('series:evangelion clothing:plugsuit meta:highres', ['Clothing']).tokens).toEqual([
      'series:evangelion',
      'plugsuit',
      'meta:highres',
    ]);
  });
  it('pulls out sort', () => {
    expect(parseInput('-sketch sort:random')).toEqual({ tokens: ['-sketch'], text: [], sort: 'sort:random' });
  });
  it('reads plain words as text and tag: as a tag', () => {
    expect(parseInput('dragon tag:wings -sketch ext:png rough\\ draft', [], { plainText: true })).toEqual({
      tokens: ['wings', '-sketch', 'ext:png'],
      text: ['dragon', 'rough', 'draft'],
      sort: null,
    });
    expect(parseInput('dragon text:x').tokens).toEqual(['dragon', 'text:x']);
    expect(parseInput('dragon - artist: -ext:', [], { plainText: true })).toEqual({ tokens: [], text: ['dragon'], sort: null });
  });
  it('keeps escaped spaces together', () => {
    expect(tokenize('a\\ b c')).toEqual(['a\\ b', 'c']);
  });
});

describe('mergeTokens', () => {
  it('replaces single-valued filters and toggles negation', () => {
    expect(mergeTokens(['scarf', 'ar:1.1..'], ['-scarf', 'ar:..0.9'])).toEqual([
      '-scarf',
      'ar:..0.9',
    ]);
  });
});

describe('cycleToken', () => {
  it('goes include, exclude, off and keeps one included shape', () => {
    const a = cycleToken(['ar:1.1..'], 'ar:..0.9');
    expect(a).toEqual(['ar:..0.9']);
    const b = cycleToken(a, 'ar:..0.9');
    expect(b).toEqual(['-ar:..0.9']);
    expect(cycleToken(['-ar:1.1..', ...b], 'ar:0.9..1.1')).toEqual(['-ar:1.1..', '-ar:..0.9', 'ar:0.9..1.1']);
    expect(cycleToken(b, 'ar:..0.9')).toEqual([]);
  });
});

describe('chipFor', () => {
  it('labels negated tokens like included ones', () => {
    expect(chipFor('-artist-count:0')).toMatchObject({ label: 'No artist tag', negated: true });
    expect(chipFor('-ar:..0.9')).toMatchObject({ label: 'Portrait', negated: true });
  });
  it('labels known tokens', () => {
    expect(chipFor('ar:1.1..').label).toBe('Landscape');
    expect(chipFor('-monochrome')).toMatchObject({ label: 'monochrome', negated: true });
    expect(chipFor('artist:hiro').color).toBe('var(--tag-artist)');
    expect(chipFor('scarf', new Map([['scarf', 'general']])).color).toBe('var(--tag-general)');
  });
  it('escapes tag names', () => {
    expect(tagToken('re:zero')).toBe('re\\:zero');
  });
});

describe('colour filters', () => {
  it('reads hex, short hex, names and tolerance', () => {
    expect(parseColorToken('color:3B6FE0')).toEqual({ hex: '#3b6fe0', tolerance: DEFAULT_TOLERANCE, name: null });
    expect(parseColorToken('colour:#36f~35')).toEqual({ hex: '#3366ff', tolerance: 35, name: null });
    expect(parseColorToken('-color:red')).toEqual({ hex: '#d32f2f', tolerance: DEFAULT_TOLERANCE, name: 'red' });
    expect(parseColorToken('color:red,blue')).toBeNull();
    expect(parseColorToken('color:nope')).toBeNull();
    expect(parseColorToken('red')).toBeNull();
  });

  it('writes tokens without the default tolerance', () => {
    expect(colorToken('#3B6FE0')).toBe('color:3b6fe0');
    expect(colorToken('#3b6fe0', 32.4)).toBe('color:3b6fe0~32');
  });

  it('shows a swatch chip', () => {
    expect(chipFor('color:3b6fe0')).toMatchObject({ label: '#3b6fe0', swatch: '#3b6fe0' });
    expect(chipFor('-color:red~40')).toMatchObject({ label: 'red ±40', swatch: '#d32f2f', negated: true });
  });

  it('keeps one included colour filter when merging', () => {
    expect(mergeTokens(['cat', 'color:red'], ['color:3b6fe0~30'])).toEqual(['cat', 'color:3b6fe0~30']);
    expect(mergeTokens(['-color:red', 'color:blue'], ['-color:green'])).toEqual(['-color:red', 'color:blue', '-color:green']);
  });

  it('cycles a swatch through include, exclude and off', () => {
    const a = cycleColor(['cat', 'color:blue', '-color:green'], '#d32f2f', 30);
    expect(a).toEqual(['cat', '-color:green', 'color:d32f2f~30']);
    expect(cycleColor(['cat', '-color:red'], '#d32f2f')).toEqual(['cat']);
    const b = cycleColor(a, '#d32f2f', 30);
    expect(b).toEqual(['cat', '-color:green', '-color:d32f2f~30']);
    expect(colorFilters(b).inc).toBeNull();
    expect(colorFilters(b).exc.map((c) => c.hex)).toEqual(['#388e3c', '#d32f2f']);
    expect(cycleColor(b, '#d32f2f')).toEqual(['cat', '-color:green']);
  });

  it('sets one tolerance on every colour', () => {
    expect(withColorTolerance(['cat', 'color:red~40', '-color:3b6fe0'], 20)).toEqual(['cat', 'color:red', '-color:3b6fe0']);
    expect(withColorTolerance(['-color:red', 'color:red,blue'], 33)).toEqual(['-color:red~33', 'color:red,blue']);
  });
});

describe('file type filters', () => {
  it('reads ext tokens', () => {
    expect(parseExtToken('ext:PNG,jpeg')).toEqual(['png', 'jpg']);
    expect(parseExtToken('-extension:gif')).toEqual(['gif']);
    expect(parseExtToken('png')).toBeNull();
  });
  it('keeps one included and one excluded ext token', () => {
    expect(withExtensions(['cat', 'ext:png', '-ext:gif'], { inc: ['png', 'jpg'], exc: ['gif'] })).toEqual(['cat', 'ext:png,jpg', '-ext:gif']);
    expect(withExtensions(['cat', 'ext:png'], { inc: [], exc: [] })).toEqual(['cat']);
    expect(mergeTokens(['ext:png', '-ext:gif'], ['ext:jpg'])).toEqual(['-ext:gif', 'ext:jpg']);
  });
  it('reads typed negated ext tokens, excluded winning', () => {
    expect(extFilters(['ext:png,gif', '-extension:gif', '-ext:jpeg'])).toEqual({ inc: ['png'], exc: ['gif', 'jpg'] });
    expect(fileTypeState(extFilters(['-ext:heic,heif']), ['heic', 'heif'])).toBe('exc');
    expect(fileTypeState(extFilters(['-ext:heic']), ['heic', 'heif'])).toBeNull();
  });
  it('cycles a file type through include, exclude and off', () => {
    const a = cycleFileType(['cat', 'ext:png'], ['gif']);
    expect(a).toEqual(['cat', 'ext:png,gif']);
    const b = cycleFileType(a, ['gif']);
    expect(b).toEqual(['cat', 'ext:png', '-ext:gif']);
    expect(cycleFileType(b, ['gif'])).toEqual(['cat', 'ext:png']);
  });
  it('labels ext chips', () => {
    expect(chipFor('ext:png,jpeg')).toMatchObject({ label: 'PNG, JPG files', negated: false });
    expect(chipFor('-ext:heif')).toMatchObject({ label: 'HEIF files', negated: true });
  });
});

describe('FILE_TYPES', () => {
  it('offers every drawing program format', () => {
    const offered = FILE_TYPES.flatMap((f) => f.exts as readonly string[]);
    for (const ext of ART_EXTENSIONS) expect(offered).toContain(ext.slice(1));
  });
});

describe('list filters (folders, uploaders)', () => {
  it('cycles a folder include, exclude, off as one token each', () => {
    const a = cycleList([], 'folder-tree', '3');
    expect(a).toEqual(['folder-tree:3']);
    const b = cycleList(a, 'folder-tree', '8');
    expect(b).toEqual(['folder-tree:3,8']);
    const c = cycleList(b, 'folder-tree', '3');
    expect(c).toEqual(['folder-tree:8', '-folder-tree:3']);
    expect(cycleList(c, 'folder-tree', '3')).toEqual(['folder-tree:8']);
    expect(removeFromList(c, 'folder-tree', '3')).toEqual(['folder-tree:8']);
  });
  it('reads uploader aliases and ignores case', () => {
    expect(listFilters(['upload:Owner', '-uploader:guest'], 'uploader')).toEqual({ inc: ['owner'], exc: ['guest'] });
    expect(cycleList(['uploader:owner'], 'uploader', 'Owner')).toEqual(['-uploader:owner']);
  });
  it('labels chips with folder names and users', () => {
    const names = { folders: new Map([[3, 'Environments'], [8, 'Photos']]) };
    expect(chipFor('folder-tree:3,8', undefined, names)).toMatchObject({ label: 'Environments, Photos', icon: 'folder', negated: false });
    expect(chipFor('-folder-tree:9', undefined, names)).toMatchObject({ label: 'Deleted folder', negated: true });
    expect(chipFor('folder-tree:3').label).toBe('Folder 3');
    expect(chipFor('uploader:owner')).toMatchObject({ label: 'Uploaded by owner', icon: 'user' });
  });
  it('replaces a typed folder filter of the same kind', () => {
    expect(mergeTokens(['folder-tree:3', '-folder-tree:5'], ['folder-tree:8'])).toEqual(['-folder-tree:5', 'folder-tree:8']);
  });
});

describe('No tags and Not in any folder', () => {
  it('have readable chips', () => {
    expect(chipFor('tag-count:0').label).toBe('No tags');
    expect(chipFor('-folder-count:0')).toMatchObject({ label: 'Not in any folder', negated: true });
  });
});

describe('source filters', () => {
  it('reads site tokens, excluded winning', () => {
    expect(parseSiteToken('site:Pixiv,x')).toEqual(['pixiv', 'x']);
    expect(parseSiteToken('ext:png')).toBeNull();
    expect(siteFilters(['site:pixiv,x', '-site:x', 'cat'])).toEqual({ inc: ['pixiv'], exc: ['x'] });
  });
  it('cycles a site through include, exclude and off', () => {
    const a = cycleSite(['cat', 'site:pixiv'], 'x');
    expect(a).toEqual(['cat', 'site:pixiv,x']);
    const b = cycleSite(a, 'x');
    expect(b).toEqual(['cat', 'site:pixiv', '-site:x']);
    expect(cycleSite(b, 'x')).toEqual(['cat', 'site:pixiv']);
    expect(siteState(siteFilters(b), 'x')).toBe('exc');
  });
  it('keeps one included and one excluded site token', () => {
    expect(withSites(['cat'], { inc: [], exc: [] })).toEqual(['cat']);
    expect(mergeTokens(['site:pixiv', '-site:x'], ['site:other'])).toEqual(['-site:x', 'site:other']);
  });
  it('turns one source flag off when the other is picked', () => {
    const a = toggleSourceFlag(['cat'], SOURCE_FLAGS.any.token);
    expect(a).toEqual(['cat', 'source-count:1..']);
    expect(toggleSourceFlag(a, SOURCE_FLAGS.none.token)).toEqual(['cat', 'source-count:0']);
    expect(toggleSourceFlag(a, SOURCE_FLAGS.any.token)).toEqual(['cat']);
  });
  it('labels source chips', () => {
    expect(chipFor('site:pixiv,i.imgur.com,other')).toMatchObject({ label: 'Source: Pixiv, i.imgur.com, Other', negated: false });
    expect(chipFor('-site:x')).toMatchObject({ label: 'Source: X', negated: true });
    expect(chipFor('source-count:0')).toMatchObject({ label: 'No source' });
    expect(chipFor('source-count:1..')).toMatchObject({ label: 'Has a source' });
  });
});

describe('date added', () => {
  it('reads presets and ranges', () => {
    expect(parseDateToken('date:7d')).toEqual({ preset: '7d' });
    expect(parseDateToken('creation-date:2026-03-01..2026-05-31')).toEqual({ from: '2026-03-01', to: '2026-05-31' });
    expect(parseDateToken('date:2026-03-01..')).toEqual({ from: '2026-03-01', to: null });
    expect(parseDateToken('date:..2026-05-31')).toEqual({ from: null, to: '2026-05-31' });
    expect(parseDateToken('date:2026-02')).toEqual({ from: '2026-02-01', to: '2026-02-28' });
    expect(parseDateToken('date:2026')).toEqual({ from: '2026-01-01', to: '2026-12-31' });
    expect(parseDateToken('date:2026-3-5')).toEqual({ from: '2026-03-05', to: '2026-03-05' });
  });

  it("leaves what the panel can't show", () => {
    expect(parseDateToken('date:yesterday')).toBeNull();
    expect(parseDateToken('date:2025,2026')).toBeNull();
    expect(parseDateToken('date:2026-13')).toBeNull();
    expect(parseDateToken('ext:png')).toBeNull();
  });

  it('writes tokens, swapping a reversed range', () => {
    expect(dateToken({ preset: 'today' })).toBe('date:today');
    expect(dateToken({ from: '2026-05-31', to: '2026-03-01' })).toBe('date:2026-03-01..2026-05-31');
    expect(dateToken({ from: '2026-03-01', to: null })).toBe('date:2026-03-01..');
    expect(dateToken({ from: null, to: '2026-03-01' })).toBe('date:..2026-03-01');
    expect(dateToken({ from: '2026-03-01', to: '2026-03-01' })).toBe('date:2026-03-01');
    expect(dateToken({ from: null, to: null })).toBeNull();
  });

  it('keeps one included date filter', () => {
    const tokens = ['scarf', 'date:today', '-date:2020'];
    expect(withDate(tokens, { preset: '7d' })).toEqual(['scarf', '-date:2020', 'date:7d']);
    expect(withDate(tokens, null)).toEqual(['scarf', '-date:2020']);
    expect(dateFilter(['-date:7d', 'time:30d'])).toEqual({ preset: '30d' });
    expect(mergeTokens(['date:today'], ['date:7d'])).toEqual(['date:7d']);
  });

  it('labels chips', () => {
    expect(chipFor('date:today').label).toBe('Added today');
    expect(chipFor('date:7d').label).toBe('Added in the last 7 days');
    expect(chipFor('date:this-year').label).toBe('Added this year');
    expect(chipFor('date:yesterday').label).toBe('Added yesterday');
    expect(chipFor('date:2026').label).toBe('Added in 2026');
    expect(chipFor('date:2026-03').label).toBe('Added in Mar 2026');
    expect(chipFor('date:2026-03-01..2026-05-31').label).toBe('Added 1 Mar – 31 May 2026');
    expect(chipFor('date:2025-12-01..2026-01-31').label).toBe('Added 1 Dec 2025 – 31 Jan 2026');
    expect(chipFor('date:2026-03-01..').label).toBe('Added since 1 Mar 2026');
    expect(chipFor('date:..2026-05-31').label).toBe('Added until 31 May 2026');
    expect(chipFor('date:2026-03-01').label).toBe('Added on 1 Mar 2026');
    expect(chipFor('-date:7d')).toMatchObject({ label: 'Added in the last 7 days', negated: true });
  });
});

describe('Filters panel line summaries', () => {
  it('lists values in use, excluded ones with a minus', () => {
    expect(summarize([{ label: 'PNG', state: 'inc' }, { label: 'GIF', state: 'exc' }, { label: 'JPG', state: null }])).toBe('PNG, \u2212GIF');
    expect(summarize([{ label: 'PNG', state: null }])).toBe('');
  });
  it('shows date added presets and ranges', () => {
    expect(dateSummary(null)).toBe('');
    expect(dateSummary({ preset: '30d' })).toBe('Last 30 days');
    expect(dateSummary({ from: '2026-12-03', to: null })).toBe('Since 3 Dec 2026');
    expect(dateSummary({ from: null, to: '2026-12-03' })).toBe('Until 3 Dec 2026');
    expect(dateSummary({ from: '2026-12-03', to: '2026-12-03' })).toBe('On 3 Dec 2026');
  });
});
