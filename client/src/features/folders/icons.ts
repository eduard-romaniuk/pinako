import {
  Anchor, Archive, Bird, Book, BookOpen, Bookmark, Bot, Box, Brain, Briefcase, Brush, Bug, Cake, Camera, Castle, Cat, Clock, Cloud, Coffee,
  Crown, Dog, Droplet, Eye, Feather, Film, Fish, Flag, Flame, Flower2, Folder, FolderOpen, Gamepad2, Gem, Ghost, Gift, Globe, Heart, House,
  Filter, Image, Inbox, Layers, Leaf, Lightbulb, Lock, MapPin, Moon, Mountain, Music, Palette, PawPrint, Pencil, PenTool, Plane, Puzzle, Rabbit,
  Rocket, Shapes, Shield, Shirt, Skull, Smile, Snowflake, Sparkles, Sprout, Star, Sun, Swords, Tag, Target, Trees, Trophy, User, Users, Waves, Zap,
  type LucideIcon,
} from 'lucide-react';

/** Icons a folder can wear, by the name the server stores. */
export const FOLDER_ICONS: Record<string, LucideIcon> = {
  folder: Folder,
  star: Star,
  heart: Heart,
  bookmark: Bookmark,
  sparkles: Sparkles,
  flame: Flame,
  crown: Crown,
  gem: Gem,
  trophy: Trophy,
  target: Target,
  flag: Flag,
  tag: Tag,
  palette: Palette,
  brush: Brush,
  pencil: Pencil,
  'pen-tool': PenTool,
  shapes: Shapes,
  layers: Layers,
  image: Image,
  camera: Camera,
  film: Film,
  book: Book,
  'book-open': BookOpen,
  user: User,
  users: Users,
  smile: Smile,
  eye: Eye,
  brain: Brain,
  lightbulb: Lightbulb,
  puzzle: Puzzle,
  'gamepad': Gamepad2,
  music: Music,
  bot: Bot,
  ghost: Ghost,
  skull: Skull,
  swords: Swords,
  shield: Shield,
  castle: Castle,
  rocket: Rocket,
  plane: Plane,
  globe: Globe,
  'map-pin': MapPin,
  house: House,
  mountain: Mountain,
  trees: Trees,
  leaf: Leaf,
  sprout: Sprout,
  flower: Flower2,
  sun: Sun,
  moon: Moon,
  cloud: Cloud,
  snowflake: Snowflake,
  droplet: Droplet,
  waves: Waves,
  zap: Zap,
  cat: Cat,
  dog: Dog,
  'paw-print': PawPrint,
  bird: Bird,
  fish: Fish,
  rabbit: Rabbit,
  bug: Bug,
  feather: Feather,
  anchor: Anchor,
  shirt: Shirt,
  coffee: Coffee,
  cake: Cake,
  gift: Gift,
  briefcase: Briefcase,
  clock: Clock,
  lock: Lock,
  archive: Archive,
  box: Box,
  inbox: Inbox,
};

/** Search words beyond the icon's own name. */
export const ICON_KEYWORDS: Record<string, string> = {
  star: 'favourite favorite',
  heart: 'love like favourite',
  palette: 'colour color art paint',
  brush: 'paint art',
  pencil: 'draw sketch',
  'pen-tool': 'vector draw',
  image: 'picture photo',
  camera: 'photo',
  user: 'person character people',
  users: 'people group characters',
  gamepad: 'game',
  swords: 'fight battle',
  house: 'home',
  trees: 'forest nature',
  leaf: 'nature plant',
  flower: 'plant nature',
  'paw-print': 'animal pet',
  cat: 'animal pet',
  dog: 'animal pet',
  lock: 'private',
  film: 'movie anime',
  book: 'comic manga',
  'book-open': 'comic manga read',
};

/** Colours offered in the folder menu; null is the default grey. */
export const FOLDER_COLORS: { name: string; value: string }[] = [
  { name: 'Red', value: '#e5484d' },
  { name: 'Orange', value: '#f76b15' },
  { name: 'Yellow', value: '#e2b308' },
  { name: 'Green', value: '#46a758' },
  { name: 'Cyan', value: '#0bb3d6' },
  { name: 'Blue', value: '#3b6fe0' },
  { name: 'Purple', value: '#8e4ec6' },
  { name: 'Pink', value: '#d6409f' },
];

/**
 * The icon to draw for a folder: its own, or the default for its kind.
 * `open` shows the default folder icon open (an expanded folder in the tree).
 */
export function folderIcon(folder: { kind?: 'folder' | 'smart'; icon?: string | null }, open = false): LucideIcon {
  const own = folder.icon ? FOLDER_ICONS[folder.icon] : undefined;
  if (own) return own;
  if (folder.kind === 'smart') return Filter;
  return open ? FolderOpen : Folder;
}

export function searchIcons(query: string): string[] {
  const q = query.trim().toLowerCase();
  const names = Object.keys(FOLDER_ICONS);
  if (!q) return names;
  return names.filter((n) => n.includes(q) || (ICON_KEYWORDS[n] ?? '').includes(q));
}
