import { describe, expect, it } from 'vitest';
import { readForm } from './received';

const form = (fields: Record<string, string | File>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) f.append(k, v);
  return f;
};

describe('readForm', () => {
  it('finds the link inside the text or the title', () => {
    expect(readForm(form({ title: 'Look', text: 'Autumn study | Tan #pixiv https://www.pixiv.net/artworks/123' })).links).toEqual(['https://www.pixiv.net/artworks/123']);
    expect(readForm(form({ title: 'https://x.com/a/status/1?s=20', text: '' })).links).toEqual(['https://x.com/a/status/1?s=20']);
  });
  it('takes a link given twice once', () => {
    expect(readForm(form({ title: 'See https://a.example/1', text: 'https://a.example/1', url: 'https://a.example/1' })).links).toEqual(['https://a.example/1']);
  });
  it('has nothing for plain text and empty files', () => {
    expect(readForm(form({ text: 'hello', files: new File([], '') }))).toEqual({ files: [], links: [] });
  });
  it('corrects a type that is not a real one', () => {
    const types = (file: File) => readForm(form({ files: file })).files.map((f) => f.type);
    expect(types(new File(['1'], 'a', { type: 'image/jpg' }))).toEqual(['image/jpeg']);
    expect(types(new File(['1'], 'A.PNG', { type: 'image/*' }))).toEqual(['image/png']);
    expect(types(new File(['1'], 'a.webp', { type: 'image/webp' }))).toEqual(['image/webp']);
  });
});
