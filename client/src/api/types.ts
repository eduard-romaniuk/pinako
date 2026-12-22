// Resource shapes from doc/API.md.

export type TagType = 'artist' | 'series' | 'character' | 'general' | 'meta';
export const TAG_TYPES: TagType[] = ['artist', 'series', 'character', 'general', 'meta'];

export type Rank = 'stats' | 'restricted' | 'regular' | 'power' | 'moderator' | 'administrator';

export interface Paged<T> {
  query: string;
  offset: number;
  limit: number;
  total: number;
  results: T[];
}

export interface Unpaged<T> {
  results: T[];
}

export interface MicroUser {
  name: string;
  avatarUrl: string;
}

export interface User extends MicroUser {
  version: number;
  email: string | null | false;
  rank: Rank;
  lastLoginTime: string | null;
  creationTime: string;
  avatarStyle: 'gravatar' | 'manual';
  uploadedItemCount: number;
  ratedItemCount: number | false;
}

export interface UserToken {
  user: MicroUser;
  token: string;
  note: string | null;
  enabled: boolean;
  expirationTime: string | null;
  version: number;
  creationTime: string;
  lastEditTime: string | null;
  lastUsageTime: string | null;
  /** What signed in (the browser's User-Agent). */
  userAgent: string | null;
  /** Where it was last used from. */
  lastIp: string | null;
  /** The token this request was made with: this device. */
  current: boolean;
}

export interface MicroTag {
  names: string[];
  type: TagType;
  category: string | null;
  usages: number;
}

export interface ItemTag extends MicroTag {
  source: 'manual' | 'tagger' | 'saucenao' | 'gallery-dl';
  confirmed: boolean;
  confidence: number | null;
}

export interface Tag extends MicroTag {
  version: number;
  implications: MicroTag[];
  suggestions: MicroTag[];
  creationTime: string;
  lastEditTime: string | null;
  description: string | null;
  /** External links, e.g. an artist's profiles, in display order. */
  links: string[];
}

export interface TagCategory {
  version: number;
  name: string;
  color: string;
  usages: number;
  order: number;
  default: boolean;
}

/**
 * The square of a thumbnail that square tiles show: the top-left corner as
 * fractions of the image's width and height, and the side as a fraction of
 * its shorter side.
 */
export interface ThumbCrop {
  x: number;
  y: number;
  size: number;
}

export interface MicroItem {
  id: number;
  /** Null for an item with no image to show and no custom thumbnail. */
  thumbnailUrl: string | null;
  /** The image's most dominant colour ("#rrggbb"), null before colours are extracted; only when asked for. */
  dominantColor?: string | null;
}

export interface MicroFolder {
  id: number;
  name: string;
  kind: 'folder' | 'smart';
  /** Icon name from the folder icon set, or null for the default. */
  icon: string | null;
  /** "#rrggbb", or null for the default colour. */
  color: string | null;
}

export interface Note {
  polygon: [number, number][];
  text: string;
}

export interface Item extends MicroItem {
  version: number;
  /** The same thumbnail at about twice the size, for large tiles. */
  largeThumbnailUrl: string | null;
  /** The item's own name (the original file name without extension), if any. */
  name: string | null;
  creationTime: string;
  lastEditTime: string | null;
  /** Where it came from, one link or text each. */
  sources: string[];
  description: string | null;
  type: 'image' | 'animation';
  checksum: string;
  checksumMD5: string;
  canvasWidth: number;
  canvasHeight: number;
  /** The item's own file; for a drawing program's file, not an image a browser can draw. */
  contentUrl: string;
  /** The image to draw: `contentUrl` for an image, the flattened image inside a drawing program's file, null if it has none. */
  previewUrl: string | null;
  /** Readable file name for downloads, e.g. hiro_sato_rem_123.png. */
  downloadName?: string;
  tags: ItemTag[];
  notes: Note[];
  user: MicroUser | null;
  tagCount: number;
  noteCount: number;
  folders: MicroFolder[];
  folderCount: number;
  /** The boards the item is on, by name (empty without boards:list). */
  boards?: { id: number; name: string }[];
  inbox: boolean;
  trashedTime: string | null;
  hasCustomThumbnail: boolean;
  /** The square of the thumbnail that grid tiles show; null for the centre. */
  thumbnailCrop: ThumbCrop | null;
  /** Dominant colours, most dominant first; ratio is the share of the image. */
  colors?: { color: string; ratio: number; primary: boolean }[];
  mimeType: string;
  fileSize?: number;
  /** Auto-tagging jobs waiting or running for this item. */
  autotag?: { kind: JobKind; status: JobStatus }[];
}

export type JobKind = 'autotag' | 'saucenao' | 'colors' | 'import' | 'thumbnail' | 'disk_usage' | 'backup';
export type JobStatus = 'queued' | 'running' | 'done' | 'failed' | 'cancelled';

export interface JobResult {
  added?: string[];
  unconfirmed?: string[];
  confirmed?: string[];
  skipped?: string;
  waiting?: string;
  match?: string | null;
  similarity?: number;
  bestSimilarity?: number;
  urls?: string[];
  /** import jobs */
  file?: string;
  item?: number;
  duplicate?: number;
  failed?: string;
  removed?: boolean;
  similar?: { item: number; distance: number }[];
}

export interface Job {
  id: number;
  kind: JobKind;
  status: JobStatus;
  item: MicroItem | null;
  payload: { source?: string; path?: string } | null;
  result: JobResult | null;
  error: string | null;
  attempts: number;
  creationTime: string;
  runAfter: string | null;
  startTime: string | null;
  finishTime: string | null;
}

export interface TaggerStatus {
  state: 'starting' | 'downloading' | 'loading' | 'ready' | 'error' | 'off';
  model?: string;
  file?: string;
  done?: number;
  total?: number;
  error?: string;
  /** When the tagger first failed to load. */
  since?: string;
}

export interface AutotagStatus {
  worker: { online: boolean; lastSeen: string | null; tagger: TaggerStatus | null };
  counts: Partial<Record<JobKind, Partial<Record<JobStatus, number>>>>;
  needsReview: number;
  doneToday: number;
  saucenao: {
    enabled: boolean;
    dailyLimit: number;
    dailyUsed: number;
    shortLimit: number;
    shortWindow: number;
    shortUsed: number;
    nextSlot: string | null;
    blockedUntil: string | null;
    lastError: string | null;
    /** The last test search of a new API key. */
    keyCheck: { checkedAt: string; dailyRemaining: number | null } | null;
  };
}

export interface ImportFolderStatus {
  workerOnline: boolean;
  enabled: boolean;
  /** inside the worker container */
  path: string;
  error: null | 'disabled' | 'missing' | string;
  lastScan: string | null;
  settling: string[];
  settlingCount: number;
  counts: { queued: number; running: number; failed: number; doneToday: number; duplicatesToday: number };
  settings: {
    failedDir: string;
    pollSeconds: number;
    settleSeconds: number;
    user: string | null;
    /** The chosen user is gone or can't upload, so the first administrator adds items. */
    userFallback?: boolean;
    similar: 'import' | 'fail';
    autotag: boolean;
    saucenao: boolean;
  };
}

export interface ItemAutotagStatus {
  jobs: { id: number; kind: JobKind; status: JobStatus; ahead: number; runAfter: string | null; waiting: string | null }[];
}

export interface Folder {
  version: number;
  id: number;
  parent: number | null;
  kind: 'folder' | 'smart';
  name: string;
  description: string | null;
  position: number;
  query: string | null;
  sort: string | null;
  /** Icon name from the folder icon set, or null for the default. */
  icon: string | null;
  /** "#rrggbb", or null for the default colour. */
  color: string | null;
  /** Items filed here; for a smart folder, items its search finds (null if it can't run). */
  itemCount: number | null;
  /** Items in the folder and all its subfolders, each counted once. */
  treeItemCount: number | null;
  coverItem: MicroItem | null;
  /** Tags items filed here get (besides inheritedAutoTags). */
  autoTags: MicroTag[];
  /** Parent folders' auto-tags, nearest parent first. */
  inheritedAutoTags: { tag: MicroTag; folder: MicroFolder }[];
  creationTime: string;
  lastEditTime: string | null;
}

/** What `/info` gives to someone who isn't signed in. */
export interface PublicInfo {
  registrationOpen: boolean;
  /** Nobody has an account yet; the first one becomes the administrator. */
  firstAccount: boolean;
  config: Pick<Info['config'], 'name' | 'userNameRegex' | 'passwordRegex' | 'contactEmail' | 'canSendMails' | 'passwordResetExpiry'>;
}

export interface Info {
  /** null for a development build */
  version: string | null;
  itemCount: number;
  /** As the worker last counted it; null before the first count. */
  diskUsage: number | null;
  serverTime: string;
  config: {
    userNameRegex: string;
    passwordRegex: string;
    tagNameRegex: string;
    tagCategoryNameRegex: string;
    defaultUserRank: Rank;
    name: string;
    contactEmail: string | null;
    canSendMails: boolean;
    /** How long a password reset link works, in seconds. */
    passwordResetExpiry: number;
    trashDays: number;
    /** Shorter side of `thumbnailUrl` images, in px. */
    thumbnailSize: number;
    saucenaoEnabled?: boolean;
    privileges: Record<string, Rank>;
  };
}
