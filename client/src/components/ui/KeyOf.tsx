import type { ReactNode } from 'react';
import { useKeyHint } from '@/lib/shortcuts';
import { Kbd } from './index';

/** The user's key for a shortcut as a key cap, followed by `children`; nothing when the action has no key. */
export function KeyOf({ id, children }: { id: string; children?: ReactNode }) {
  const key = useKeyHint(id);
  if (!key) return null;
  return (
    <>
      <Kbd>{key}</Kbd>
      {children}
    </>
  );
}
