import { useId, useState, type KeyboardEvent } from 'react';
import { Button, TextField } from '@/components/ui';
import { useTagSuggestions } from './suggest';
import { type TagOption, TagSuggestionMenu } from './TagSuggestionMenu';
import { sameName } from './tagNames';
import { typedName, typedValue } from './typing';
import s from './TagsPage.module.css';

/** Finds the tag to merge into. Picking one only fills the field; the button does the merge. */
export function MergeBox({ name, busy, onMerge }: { name: string; busy: boolean; onMerge: (into: string) => void }) {
  const [text, setText] = useState('');
  const [picked, setPicked] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const listId = useId();
  const raw = typedName(text, true);
  const sugg = useTagSuggestions<TagOption>(raw, { limit: 8, fields: 'names,type,usages', literal: true });
  const options = (raw ? sugg.data ?? [] : []).filter((t) => !sameName(t.names[0]!, name));
  // A full name typed by hand is as good as a picked one.
  const into = picked ?? options.find((t) => sameName(t.names[0]!, raw))?.names[0];
  const listed = open && options.length > 0;

  const pick = (t: TagOption) => {
    setText(t.names[0]!);
    setPicked(t.names[0]!);
    setOpen(false);
  };

  const onKey = (e: KeyboardEvent) => {
    if (!listed) return;
    if (e.key === 'ArrowDown') setActive((a) => (a + 1) % options.length);
    else if (e.key === 'ArrowUp') setActive((a) => (a - 1 + options.length) % options.length);
    else if (e.key === 'Enter') pick(options[active] ?? options[0]!);
    else if (e.key === 'Escape') {
      // Closes the list, not the panel around it.
      e.stopPropagation();
      setOpen(false);
    } else return;
    e.preventDefault();
  };

  return (
    <div className={s.mergeBox}>
      <TextField
        label="Tag to keep"
        placeholder="Tag to keep"
        value={text}
        autoFocus
        autoComplete="off"
        role="combobox"
        aria-expanded={listed}
        aria-controls={listId}
        aria-activedescendant={listed ? `${listId}-${active}` : undefined}
        aria-autocomplete="list"
        onChange={(e) => {
          setText(typedValue(e.target, (e.nativeEvent as InputEvent).isComposing, true));
          setPicked(null);
          setActive(0);
          setOpen(true);
        }}
        onKeyDown={onKey}
      />
      {listed && <TagSuggestionMenu id={listId} options={options} active={active} q={raw} literal onPick={pick} onActive={setActive} />}
      <Button size="sm" variant="primary" disabled={!into || busy} onClick={() => into && onMerge(into)}>
        Merge
      </Button>
    </div>
  );
}
