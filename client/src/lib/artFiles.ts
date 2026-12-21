/**
 * Files of drawing programs. Pinako shows the flattened image stored inside
 * them (`previewUrl`) and keeps the file itself for download.
 */

interface ArtFormat {
  /** The badge on tiles. */
  badge: string;
  /** The name in the item's details. */
  name: string;
  /** The file extension, with its dot. */
  ext: string;
}

const FORMATS: Record<string, ArtFormat> = {
  'image/vnd.adobe.photoshop': { badge: 'PSD', name: 'Photoshop (PSD)', ext: '.psd' },
  'application/x-krita': { badge: 'KRA', name: 'Krita (KRA)', ext: '.kra' },
  'image/openraster': { badge: 'ORA', name: 'OpenRaster (ORA)', ext: '.ora' },
  'application/x-clip-studio-paint': { badge: 'CLIP', name: 'Clip Studio (CLIP)', ext: '.clip' },
};

/** The drawing program format of a MIME type, or null for a plain image. */
export const artFormat = (mime: string | null | undefined): ArtFormat | null => (mime && FORMATS[mime]) || null;

/** Extensions the upload takes on top of image types (browsers rarely know these types). */
export const ART_EXTENSIONS = Object.values(FORMATS).map((f) => f.ext);

export const hasArtExtension = (fileName: string) => {
  const name = fileName.toLowerCase();
  return ART_EXTENSIONS.some((ext) => name.endsWith(ext));
};

/** The badge of a drawing program's file by its name, or null. */
export const artBadgeOfFile = (fileName: string) => {
  const name = fileName.toLowerCase();
  return Object.values(FORMATS).find((f) => name.endsWith(f.ext))?.badge ?? null;
};

/** Why an item has no image to show. */
export const noPreviewText = (mime: string | null | undefined) =>
  mime === 'image/vnd.adobe.photoshop'
    ? 'This Photoshop file was saved without Maximize Compatibility, so it has no flattened image inside. Save it again with that option on, then replace the file.'
    : 'This file has no flattened image inside.';
