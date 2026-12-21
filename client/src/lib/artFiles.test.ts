import { describe, expect, it } from 'vitest';
import { artBadgeOfFile, artFormat, hasArtExtension, noPreviewText } from './artFiles';

describe('art files', () => {
  it('knows the drawing program formats by MIME type', () => {
    expect(artFormat('image/vnd.adobe.photoshop')?.badge).toBe('PSD');
    expect(artFormat('application/x-krita')?.name).toBe('Krita (KRA)');
    expect(artFormat('image/openraster')?.ext).toBe('.ora');
    expect(artFormat('application/x-clip-studio-paint')?.badge).toBe('CLIP');
    expect(artFormat('image/png')).toBeNull();
    expect(artFormat(null)).toBeNull();
  });

  it('recognises their file names', () => {
    expect(hasArtExtension('Drawing.PSD')).toBe(true);
    expect(hasArtExtension('a.clip')).toBe(true);
    expect(hasArtExtension('a.png')).toBe(false);
    expect(hasArtExtension('psd')).toBe(false);
    expect(artBadgeOfFile('sketch.kra')).toBe('KRA');
    expect(artBadgeOfFile('sketch.png')).toBeNull();
  });

  it('explains a missing preview', () => {
    expect(noPreviewText('image/vnd.adobe.photoshop')).toContain('Maximize Compatibility');
    expect(noPreviewText('application/x-krita')).toBe('This file has no flattened image inside.');
  });
});
