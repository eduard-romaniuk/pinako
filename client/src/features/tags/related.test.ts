import { describe, expect, it } from 'vitest';
import type { MicroTag } from '@/api/types';
import { relatedTags, type Relations } from './related';

const micro = (name: string) => ({ names: [name] }) as MicroTag;
const library: Record<string, { implies?: string[]; suggests?: string[] }> = {
  fern: { implies: ['frieren'], suggests: ['staff', 'frieren'] },
  stark: { implies: ['frieren'], suggests: ['axe', 'staff'] },
  frieren: { implies: ['fantasy'], suggests: ['elf'] },
  fantasy: { implies: ['fern'] },
};
const lookup = async (name: string): Promise<Relations> => {
  const tag = library[name.toLowerCase()];
  if (!tag) throw new Error('not found');
  return { implications: (tag.implies ?? []).map(micro), suggestions: (tag.suggests ?? []).map(micro) };
};

describe('relatedTags', () => {
  it('follows implications through other tags, also in circles', async () => {
    expect(await relatedTags(['fern'], lookup)).toEqual({ implied: ['frieren', 'fantasy'], suggested: ['staff'] });
  });
  it('looks at every tag of a list and names each result once', async () => {
    expect(await relatedTags(['new_tag', 'Stark', 'Fern'], lookup)).toEqual({ implied: ['frieren', 'fantasy'], suggested: ['axe', 'staff'] });
  });
  it('leaves out what is in the list already', async () => {
    expect((await relatedTags(['fern', 'frieren'], lookup)).implied).toEqual(['fantasy']);
  });
});
