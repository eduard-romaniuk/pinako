/** Which kind of list an item grid shows; actions on selected items depend on it. */
export type ListContext = { kind: 'library' } | { kind: 'inbox' } | { kind: 'trash' } | { kind: 'folder'; folderId: number; subfolders?: boolean };
