import { Highlight } from '@/components/ui';
import { matchPositions } from './suggest';
import { tagLabel } from './tagMeta';

/**
 * A suggested tag's name with the typed letters marked. When the tag matched
 * through an alias, the alias follows in muted text and carries the marks.
 * `spaced` shows underscores as spaces (same length, so the marks still fit).
 */
export function TagMatchName({ names, matchedName, q, literal, spaced }: { names: string[]; matchedName?: string; q: string; literal?: boolean; spaced?: boolean }) {
  const main = names[0] ?? '';
  const show = spaced ? tagLabel : (n: string) => n;
  const alias = matchedName && matchedName.toLowerCase() !== main.toLowerCase() ? matchedName : null;
  return (
    <>
      {alias ? show(main) : <Highlight text={show(main)} positions={matchPositions(q, main, literal)} />}
      {alias && (
        <span style={{ color: 'var(--subtle)', marginLeft: 6 }}>
          <Highlight text={show(alias)} positions={matchPositions(q, alias, literal)} />
        </span>
      )}
    </>
  );
}
