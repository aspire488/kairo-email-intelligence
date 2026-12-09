import React, { useMemo, useState } from 'react';
import { MagnifyingGlass } from '@phosphor-icons/react';
import { DialogFrame } from './DialogFrame.tsx';

export interface Command {
  id: string;
  label: string;
  group: string;
  run: () => void;
  hint?: string;
}

interface CommandMenuProps {
  commands: Command[];
  onClose: () => void;
}

export const CommandMenu: React.FC<CommandMenuProps> = ({ commands, onClose }) => {
  const [query, setQuery] = useState('');
  const [index, setIndex] = useState(0);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? commands.filter((c) => `${c.group} ${c.label}`.toLowerCase().includes(q)) : commands;
  }, [commands, query]);

  const active = Math.min(index, Math.max(results.length - 1, 0));

  const run = (c: Command | undefined) => {
    if (!c) return;
    onClose();
    c.run();
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setIndex((active + 1) % Math.max(results.length, 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setIndex((active - 1 + results.length) % Math.max(results.length, 1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      run(results[active]);
    }
  };

  return (
    <DialogFrame label="Command menu" onClose={onClose} className="items-start pt-[12vh]">
      <div
        className="kairo-dialog w-full max-w-lg overflow-hidden rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-main)] shadow-xl"
        onKeyDown={onKeyDown}
      >
        <div className="flex items-center gap-2 border-b border-[var(--color-border)] px-3">
          <MagnifyingGlass className="h-5 w-5 shrink-0 text-[var(--color-text-secondary)]" aria-hidden />
          <input
            data-autofocus
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setIndex(0);
            }}
            placeholder="Jump to a view or run an action"
            aria-label="Command"
            role="combobox"
            aria-expanded="true"
            aria-controls="kairo-command-list"
            aria-activedescendant={results[active] ? `cmd-${results[active].id}` : undefined}
            className="h-12 w-full bg-transparent text-base text-[var(--color-text-primary)] outline-none placeholder:text-[var(--color-text-secondary)]"
          />
        </div>
        <ul id="kairo-command-list" role="listbox" aria-label="Commands" className="max-h-80 overflow-y-auto p-2">
          {results.length === 0 && (
            <li className="px-3 py-6 text-center text-sm text-[var(--color-text-secondary)]">
              Nothing matches &ldquo;{query}&rdquo;.
            </li>
          )}
          {results.map((c, i) => (
            <li key={c.id} role="presentation">
              <button
                id={`cmd-${c.id}`}
                role="option"
                aria-selected={i === active}
                tabIndex={-1}
                onMouseMove={() => setIndex(i)}
                onClick={() => run(c)}
                className={`flex h-10 w-full items-center justify-between gap-3 rounded-md px-3 text-left text-sm ${
                  i === active ? 'bg-[var(--color-surface-secondary)] text-[var(--color-text-primary)]' : 'text-[var(--color-text-secondary)]'
                }`}
              >
                <span className="truncate">{c.label}</span>
                <span className="shrink-0 text-xs text-[var(--color-text-tertiary)]">{c.hint ?? c.group}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </DialogFrame>
  );
};
