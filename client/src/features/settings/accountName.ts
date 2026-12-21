/** The rule for user names, in words, from the server's user_name_regex. */
export function nameHint(regex: string | undefined): string {
  if (!regex || regex === '^[a-zA-Z0-9_-]{1,32}$') return 'Letters, digits, - and _.';
  return `It must match ${regex}.`;
}
