import type { Rank } from '@/api/types';

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';

/** A random password that is easy to read out: no 0/O, 1/l/I. */
export function generatePassword(length = 16, random: (n: number) => Uint32Array = (n) => crypto.getRandomValues(new Uint32Array(n))): string {
  return Array.from(random(length), (v) => ALPHABET[v % ALPHABET.length]).join('');
}

/** Delete is enabled once the typed name matches exactly. */
export const deleteConfirmed = (typed: string, name: string) => typed.trim() === name;

const ORDER: Rank[] = ['stats', 'restricted', 'regular', 'power', 'moderator', 'administrator'];

/** Someone you may manage: not you, and not ranked above you. */
export const canManage = (me: { name: string; rank: Rank } | undefined, them: { name: string; rank: Rank }) =>
  !!me && me.name !== them.name && ORDER.indexOf(them.rank) <= ORDER.indexOf(me.rank);

/** Ranks self-registration can hand out. */
export const REGISTRATION_RANKS: Rank[] = ['restricted', 'regular', 'power', 'moderator'];
