import { describe, expect, it } from 'vitest';
import { newTagBody, newTagName } from './newTag';
import { parseTagNeedle } from './suggest';

describe('newTagName', () => {
  const known = [{ names: ['glowing_eyes', 'shiny_eyes'] }];

  it('offers text no tag or alias has, exactly as typed', () => {
    expect(newTagName(' Glowing_Staff ', known)).toBe('Glowing_Staff');
    expect(newTagName('artist:hiro', known)).toBe('artist:hiro');
  });

  it('offers nothing for an existing name or alias, or no text', () => {
    expect(newTagName('Glowing_Eyes', known)).toBeNull();
    expect(newTagName('shiny_eyes', known)).toBeNull();
    expect(newTagName('  ', known)).toBeNull();
  });
});

describe('newTagBody', () => {
  it('creates typed tags and General tags with a category', () => {
    expect(newTagBody('hiro', 'artist')).toEqual({ names: ['hiro'], type: 'artist' });
    expect(newTagBody('staff', 'general', 'Objects')).toEqual({ names: ['staff'], type: 'general', category: 'Objects' });
  });

  it('keeps a typed prefix in the name', () => {
    expect(newTagBody('artist:hiro', 'meta')).toEqual({ names: ['artist:hiro'], type: 'meta' });
  });

  it('leaves plain General tags to the server', () => {
    expect(newTagBody('staff', 'general')).toBeNull();
  });
});

describe('parseTagNeedle', () => {
  it('keeps a prefix in literal text', () => {
    expect(parseTagNeedle('artist:Hiro')).toEqual({ type: 'artist', needle: 'hiro' });
    expect(parseTagNeedle('artist:Hiro', true)).toEqual({ type: undefined, needle: 'artist:hiro' });
  });
});
