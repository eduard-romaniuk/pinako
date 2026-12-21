import { folderIcon } from './icons';

export interface FolderLook {
  kind?: 'folder' | 'smart';
  icon?: string | null;
  color?: string | null;
}

/** A folder's icon in its colour, or the default look for its kind. */
export function FolderGlyph({ folder, size = 15, defaultColor, open }: { folder: FolderLook; size?: number; defaultColor?: string; open?: boolean }) {
  const Icon = folderIcon(folder, open);
  const fallback = defaultColor ?? (folder.kind === 'smart' ? 'var(--smart)' : 'var(--muted)');
  return <Icon size={size} aria-hidden color={folder.color ?? fallback} style={{ flex: 'none' }} />;
}

/** A folder name's colour: the folder colour mixed into the text colour, so it stays readable. */
export function tintedText(color: string | null | undefined): string | undefined {
  return color ? `color-mix(in srgb, ${color} 55%, var(--text))` : undefined;
}
