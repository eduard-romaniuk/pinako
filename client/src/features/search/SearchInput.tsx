import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { TextField, type TextFieldProps } from '@/components/ui';
import { useTagSuggestions } from '@/features/tags/suggest';
import { type TagOption, TagSuggestionMenu } from '@/features/tags/TagSuggestionMenu';
import { pickedTagToken, removeTagWord, tagWordAt } from './autocomplete';
import s from './SearchInput.module.css';

/**
 * The board Add items search box, with tag suggestions for the word under the caret.
 * Up/Down move through the suggestions, Tab or Enter picks one, Esc closes
 * the list. A picked tag leaves the box and goes to `onPickTag` as a filter
 * token. Enter with nothing highlighted submits the form as usual.
 */
export function SearchInput({
  value,
  onValueChange,
  onPickTag,
  ...rest
}: Omit<TextFieldProps, 'value' | 'onChange'> & {
  value: string;
  onValueChange: (value: string) => void;
  onPickTag: (token: string, tag: TagOption) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const listId = useId();
  const [caret, setCaret] = useState(0);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const word = tagWordAt(value, caret);
  const [q, setQ] = useState('');
  useEffect(() => {
    const t = setTimeout(() => setQ(word?.q ?? ''), 120);
    return () => clearTimeout(t);
  }, [word?.q]);
  const sugg = useTagSuggestions<TagOption>(q, { limit: 8, fields: 'names,type,usages', enabled: open && !!word });
  const options = word ? sugg.data ?? [] : [];
  const shown = open && options.length > 0;

  const syncCaret = () => setCaret(input.current?.selectionStart ?? 0);

  const pick = (tag: TagOption) => {
    if (!word) return;
    const next = removeTagWord(value, word);
    onValueChange(next.value);
    onPickTag(pickedTagToken(word, tag.names[0]!), tag);
    setOpen(false);
    setActive(-1);
    setCaret(next.caret);
    requestAnimationFrame(() => input.current?.setSelectionRange(next.caret, next.caret));
  };

  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    // Enter with nothing highlighted searches; the list closes so the results show.
    if (e.key === 'Enter' && !(shown && active >= 0)) {
      setOpen(false);
      setActive(-1);
      return;
    }
    if (!shown) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActive((a) => (a + 1) % options.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((a) => (a <= 0 ? options.length - 1 : a - 1));
    } else if (e.key === 'Tab' && !e.shiftKey) {
      e.preventDefault();
      pick(options[Math.max(active, 0)]!);
    } else if (e.key === 'Enter' && active >= 0) {
      e.preventDefault();
      pick(options[active]!);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      setOpen(false);
    }
  };

  return (
    <div className={s.wrap}>
      <TextField
        {...rest}
        ref={input}
        value={value}
        role="combobox"
        aria-expanded={shown}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={shown && active >= 0 ? `${listId}-${active}` : undefined}
        autoComplete="off"
        onChange={(e) => {
          onValueChange(e.target.value);
          setCaret(e.target.selectionStart ?? e.target.value.length);
          setOpen(true);
          setActive(-1);
        }}
        onKeyDown={onKey}
        onKeyUp={(e) => {
          if (e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === 'Home' || e.key === 'End') syncCaret();
        }}
        onClick={syncCaret}
        onBlur={() => setTimeout(() => setOpen(false), 120)}
      />
      {shown && <TagSuggestionMenu id={listId} options={options} active={active} q={word!.q} onPick={pick} onActive={setActive} />}
    </div>
  );
}
