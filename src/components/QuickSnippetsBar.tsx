import { useMemo, useState } from 'react';
import { BookmarkPlus, Check, Sparkles, X } from 'lucide-react';
import { usePortal } from '../context/portalStore';
import { TASK_PRIORITY_STYLE, type QuickSnippet, type TaskPriority } from '../types/portal';

interface QuickSnippetsBarProps {
  subjectName?: string;
  currentText: string;
  currentPriority: TaskPriority;
  onApplySnippet: (text: string, priority: TaskPriority) => void;
  compact?: boolean;
}

function matchesSubject(snippet: QuickSnippet, subjectName?: string): boolean {
  if (!subjectName) return true;
  if (!snippet.subjectTag || snippet.subjectTag === 'General' || snippet.isCustom) return true;
  const sub = subjectName.toLowerCase();
  const tag = snippet.subjectTag.toLowerCase();
  return sub.includes(tag) || tag.includes(sub.split(' ')[0] ?? '');
}

export function QuickSnippetsBar({
  subjectName,
  currentText,
  currentPriority,
  onApplySnippet,
  compact = false,
}: QuickSnippetsBarProps) {
  const { snippets, addSnippet, deleteSnippet } = usePortal();
  const [showAll, setShowAll] = useState(false);
  const [justSaved, setJustSaved] = useState(false);

  const relevantSnippets = useMemo(() => {
    const matched = snippets.filter((s) => matchesSubject(s, subjectName));
    if (showAll) return snippets;
    return matched.length > 0 ? matched : snippets;
  }, [snippets, subjectName, showAll]);

  const displayed = showAll ? relevantSnippets : relevantSnippets.slice(0, compact ? 4 : 6);
  const canSaveCurrent = currentText.trim().length >= 6;

  const handleSaveCurrent = () => {
    if (!canSaveCurrent) return;
    const shortTitle = currentText
      .trim()
      .replace(/\s+/g, ' ')
      .split(/[.!?\n]/)[0]
      .slice(0, 28)
      .trim();
    const subjectTag = subjectName?.split(' ')[0] || 'General';
    const created = addSnippet({
      title: shortTitle || 'Custom Snippet',
      text: currentText.trim(),
      priority: currentPriority,
      subjectTag,
    });
    if (created) {
      setJustSaved(true);
      window.setTimeout(() => setJustSaved(false), 1800);
    }
  };

  return (
    <div
      className="rounded-[2px] p-2 space-y-1.5"
      style={{
        backgroundColor: 'var(--ps-utility-10)',
        border: '1px solid var(--ps-border-low)',
      }}
    >
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        <span
          className="inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-[0.06em]"
          style={{ color: 'var(--ps-action-text)' }}
        >
          <Sparkles className="h-3 w-3" />
          Quick Snippets
          {subjectName && !showAll && (
            <span className="font-normal normal-case opacity-80">
              · {subjectName.split(' ')[0]}
            </span>
          )}
        </span>

        <div className="flex items-center gap-2">
          {snippets.length > displayed.length && (
            <button
              type="button"
              onClick={() => setShowAll((prev) => !prev)}
              className="text-[10.5px] font-semibold hover:underline"
              style={{ color: 'var(--ps-text-low)' }}
            >
              {showAll ? 'Less' : `All (${snippets.length})`}
            </button>
          )}
          <button
            type="button"
            disabled={!canSaveCurrent}
            onClick={handleSaveCurrent}
            title="Save current note as a reusable snippet"
            className="inline-flex items-center gap-1 rounded-[2px] px-1.5 py-0.5 text-[10.5px] font-semibold transition-opacity disabled:opacity-40"
            style={{
              backgroundColor: justSaved ? 'var(--ps-badge-green-bg)' : 'var(--ps-badge-blue-bg)',
              color: justSaved ? 'var(--ps-badge-green-text)' : 'var(--ps-badge-blue-text)',
              border: `1px solid ${justSaved ? 'var(--ps-badge-green-border)' : 'var(--ps-badge-blue-border)'}`,
            }}
          >
            {justSaved ? <Check className="h-3 w-3" /> : <BookmarkPlus className="h-3 w-3" />}
            {justSaved ? 'Saved' : 'Save Snippet'}
          </button>
        </div>
      </div>

      {displayed.length === 0 ? (
        <p className="text-[11px]" style={{ color: 'var(--ps-text-muted)' }}>
          No saved snippets yet — type feedback below and click <strong>Save Snippet</strong> to reuse it.
        </p>
      ) : (
        <div className="flex flex-wrap gap-1.5">
          {displayed.map((snip) => {
            const prio = TASK_PRIORITY_STYLE[snip.priority];
            return (
              <div
                key={snip.id}
                className="inline-flex max-w-full items-center rounded-[2px]"
                style={{
                  backgroundColor: 'var(--ps-bg-3)',
                  border: '1px solid var(--ps-border-low)',
                }}
              >
                <button
                  type="button"
                  onClick={() => onApplySnippet(snip.text, snip.priority)}
                  title={`${snip.priority}: ${snip.text}`}
                  className="inline-flex max-w-[210px] items-center gap-1.5 px-2 py-1 text-left text-[11px] font-medium transition-colors hover:bg-[var(--ps-utility-20)]"
                  style={{ color: 'var(--ps-text-high)' }}
                >
                  <span
                    className="h-2 w-2 shrink-0 rounded-full"
                    style={{ backgroundColor: prio.barColor }}
                  />
                  <span className="truncate">{snip.title}</span>
                </button>
                {snip.isCustom && (
                  <button
                    type="button"
                    onClick={() => deleteSnippet(snip.id)}
                    aria-label={`Remove snippet ${snip.title}`}
                    title="Remove custom snippet"
                    className="px-1 py-1 opacity-60 hover:opacity-100"
                    style={{ color: 'var(--ps-text-muted)' }}
                  >
                    <X className="h-2.5 w-2.5" />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
