import type { FitMode, WheelMode } from '@/features/item/zoom';
import type { LayoutKind } from '@/features/items/layout';
import { DEFAULT_COLUMNS, type ColumnId } from '@/features/items/listColumns';
import { useAccountPref } from './accountPrefs';
import { useDevicePref } from './devicePref';
import type { TransparentBg } from './transparentBg';

/*
 * Display preferences. Account ones follow the signed-in user to every
 * device; device ones depend on the screen or the connection and stay
 * in this browser.
 */

/** Account. */
export const usePrefLayout = () => useAccountPref<LayoutKind>('pref.layout', 'masonry');
/** Account. The List layout's shown columns. */
export const usePrefListColumns = () => useAccountPref<ColumnId[]>('pref.listColumns', DEFAULT_COLUMNS, Array.isArray);
/** Device. Tile size (Ctrl + wheel, slider). */
export const usePrefSize = () => useDevicePref<number>('pref.size', 220);
/** Device. The phone layout's tile size, as columns held upright. */
export const usePrefPhoneColumns = () => useDevicePref<number>('pref.phoneColumns', 2);
/** Account. */
export const usePrefGroupGeneral = () => useAccountPref<boolean>('pref.groupGeneral', true);
/** Account. Folder views also show the items in their subfolders. */
export const usePrefIncludeSubfolders = () => useAccountPref<boolean>('pref.includeSubfolders', false);
/** Account. Hovering a tile's magnifier icon shows the whole image. */
export const usePrefHoverZoom = () => useAccountPref<boolean>('pref.hoverZoom', true);
/** Account. Where uploads go by default; null is the Inbox. */
export const usePrefUploadFolder = () => useAccountPref<number | null>('pref.uploadFolder', null);
/** Large tiles load the sharper thumbnail (quality) or never do (speed). */
export type ThumbnailMode = 'quality' | 'speed';
/** Device: a phone on mobile data may want speed while the PC wants quality. */
export const usePrefThumbnails = () => useDevicePref<ThumbnailMode>('pref.thumbnails', 'quality');
/** Device. The inspector panel on item lists (wide windows). */
export const usePrefInspector = () => useDevicePref<boolean>('pref.inspector', true);
/** Account. What shows behind the transparent parts of thumbnails and the viewer. */
export const usePrefTransparentBg = () => useAccountPref<TransparentBg>('pref.transparentBg', 'none');
/** Account. The Subfolders section at the top of a folder view is collapsed. */
export const usePrefSubfoldersCollapsed = () => useAccountPref<boolean>('pref.subfoldersCollapsed', false);
/** Account. How the item page fits the image before any zoom. */
export const usePrefFit = () => useAccountPref<FitMode>('pref.fit', 'width');
/** Account. What the mouse wheel does over the image on the item page (Ctrl + wheel always zooms). */
export const usePrefWheel = () => useAccountPref<WheelMode>('pref.wheel', 'zoom');
/** Account. The sort item lists start with: a sort token, '' is newest first. */
export const usePrefSort = () => useAccountPref<string>('pref.sort', '', (v) => typeof v === 'string');
