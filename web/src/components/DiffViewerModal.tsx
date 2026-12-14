import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Check, GitMerge, X } from 'lucide-react';
import type {
  BranchDiffReport,
  ConflictResolutionOption,
  SelectiveMergeSelection,
  SemanticDiffItem,
} from '../types';
import { formatContent } from '../utils/format';

export interface DiffViewerModalProps {
  diff: BranchDiffReport | null;
  onClose: () => void;
  onMerge: (
    rationale: string,
    selections: SelectiveMergeSelection[]
  ) => Promise<void>;
}

function formatDiffValue(val: unknown, emptyLabel: string): string {
  if (val === null || val === undefined) return emptyLabel;
  return formatContent(val);
}

function categoryBadgeClass(cat: SemanticDiffItem['category']): string {
  if (cat === 'Add') return 'badge-success';
  if (cat === 'Update') return 'badge-warning';
  if (cat === 'Conflict') return 'badge-danger';
  return 'badge-muted';
}

export const DiffViewerModal: React.FC<DiffViewerModalProps> = ({
  diff,
  onClose,
  onMerge,
}) => {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const pointerDownOutsideRef = useRef(false);

  const [selected, setSelected] = useState<Record<string, boolean>>({});
  const [resolutions, setResolutions] = useState<
    Record<string, ConflictResolutionOption>
  >({});
  const [manualText, setManualText] = useState<Record<string, string>>({});
  const [rationale, setRationale] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Control native <dialog> via showModal() / close()
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (diff) {
      if (!dialog.open) {
        dialog.showModal();
      }
    } else if (dialog.open) {
      dialog.close();
    }
  }, [diff]);

  // Reset form state whenever a new diff report opens
  useEffect(() => {
    if (!diff) return;
    const initialSel: Record<string, boolean> = {};
    const initialRes: Record<string, ConflictResolutionOption> = {};
    const initialManual: Record<string, string> = {};

    diff.items.forEach((item) => {
      initialSel[item.topic_key] = item.category !== 'Conflict';
      if (item.category === 'Conflict') {
        initialRes[item.topic_key] = 'Accept Branch';
        initialManual[item.topic_key] = formatDiffValue(
          item.branch_memory?.content,
          ''
        );
      }
    });

    setSelected(initialSel);
    setResolutions(initialRes);
    setManualText(initialManual);
    setRationale(`Selective merge from ${diff.target_branch_name}`);
    setError(null);
    setSubmitting(false);
  }, [diff]);

  const selectedCount = useMemo(() => {
    if (!diff) return 0;
    return diff.items.filter((item) => selected[item.topic_key]).length;
  }, [diff, selected]);

  const toggleTopic = (topicKey: string) => {
    setSelected((prev) => ({ ...prev, [topicKey]: !prev[topicKey] }));
  };

  const setAllSelected = (value: boolean) => {
    if (!diff) return;
    const next: Record<string, boolean> = {};
    diff.items.forEach((item) => {
      next[item.topic_key] = value;
    });
    setSelected(next);
  };

  const isOutsideDialog = (e: React.PointerEvent<HTMLDialogElement>) => {
    const dialog = dialogRef.current;
    if (!dialog || e.target !== dialog) return false;
    const rect = dialog.getBoundingClientRect();
    return (
      e.clientX < rect.left ||
      e.clientX > rect.right ||
      e.clientY < rect.top ||
      e.clientY > rect.bottom
    );
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDialogElement>) => {
    pointerDownOutsideRef.current = isOutsideDialog(e);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDialogElement>) => {
    if (pointerDownOutsideRef.current && isOutsideDialog(e) && !submitting) {
      onClose();
    }
    pointerDownOutsideRef.current = false;
  };

  const handleCancel = (e: React.SyntheticEvent<HTMLDialogElement>) => {
    e.preventDefault();
    if (!submitting) {
      onClose();
    }
  };

  const handleMerge = async () => {
    if (!diff || submitting) return;
    setError(null);

    const chosen = diff.items.filter((item) => selected[item.topic_key]);
    if (chosen.length === 0) {
      setError('Select at least one memory unit to cherry-pick into Main Brain.');
      return;
    }

    const selections: SelectiveMergeSelection[] = chosen.map((item) => {
      if (item.category !== 'Conflict') {
        return { topic_key: item.topic_key };
      }
      const res = resolutions[item.topic_key] ?? 'Accept Branch';
      if (res === 'Combine / Edit Manual') {
        const raw = manualText[item.topic_key] ?? '';
        let parsed: unknown = raw;
        try {
          parsed = JSON.parse(raw);
        } catch {
          parsed = raw;
        }
        return {
          topic_key: item.topic_key,
          resolution: res,
          manual_content: parsed,
        };
      }
      return { topic_key: item.topic_key, resolution: res };
    });

    setSubmitting(true);
    try {
      await onMerge(
        rationale.trim() || `Selective merge from ${diff.target_branch_name}`,
        selections
      );
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      className="mum-dialog mum-dialog--wide"
      aria-labelledby="diff-modal-title"
      onCancel={handleCancel}
      onPointerDown={handlePointerDown}
      onPointerUp={handlePointerUp}
    >
      {diff && (
        <>
          {/* Dialog Header */}
          <div className="mum-dialog-header">
            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                gap: 10,
                minWidth: 0,
              }}
            >
              <GitMerge
                size={18}
                strokeWidth={1.75}
                style={{ color: 'var(--primary-glow)', flexShrink: 0 }}
                aria-hidden="true"
              />
              <h1 id="diff-modal-title" className="headline-md">
                Brain Diff &amp; Selective Merge — {diff.target_branch_name}
              </h1>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                <span className="badge badge-success tabular-nums">
                  +{diff.summary.add} Add
                </span>
                <span className="badge badge-warning tabular-nums">
                  ~{diff.summary.update} Update
                </span>
                <span className="badge badge-muted tabular-nums">
                  -{diff.summary.delete} Archived
                </span>
                <span className="badge badge-danger tabular-nums">
                  !{diff.summary.conflict} Conflict
                </span>
              </div>
            </div>

            <button
              type="button"
              className="btn btn-secondary btn-icon"
              aria-label="Close diff modal"
              disabled={submitting}
              onClick={onClose}
            >
              <X size={16} strokeWidth={1.75} aria-hidden="true" />
            </button>
          </div>

          {/* Dialog Body */}
          <div className="mum-dialog-body">
            {diff.items.length === 0 ? (
              <div className="empty-state">
                <GitMerge
                  size={24}
                  strokeWidth={1.75}
                  style={{ color: 'var(--connection)' }}
                  aria-hidden="true"
                />
                <p className="title-sm">No committed divergences</p>
                <p className="body-sm text-secondary">
                  {diff.target_branch_name} has no committed memory differences relative to Main Brain. Commit staged working context drafts first if you want to promote them.
                </p>
              </div>
            ) : (
              <>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 12,
                    flexWrap: 'wrap',
                  }}
                >
                  <span className="body-sm text-secondary tabular-nums">
                    {selectedCount} of {diff.items.length}{' '}
                    {diff.items.length === 1 ? 'topic' : 'topics'} selected for merge into Main Brain
                  </span>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => setAllSelected(true)}
                    >
                      Select All
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => setAllSelected(false)}
                    >
                      Clear Selection
                    </button>
                  </div>
                </div>

                {diff.items.map((item) => {
                  const isChecked = Boolean(selected[item.topic_key]);
                  const res = resolutions[item.topic_key] ?? 'Accept Branch';
                  const topicIdSafe = item.topic_key.replace(/[^a-zA-Z0-9_-]/g, '_');

                  return (
                    <article
                      key={item.topic_key}
                      className="card"
                      style={{
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 12,
                        borderColor:
                          item.category === 'Conflict'
                            ? 'rgba(239, 68, 68, 0.5)'
                            : isChecked
                              ? 'rgba(139, 92, 246, 0.55)'
                              : 'var(--border-subtle)',
                      }}
                    >
                      {/* Topic Header */}
                      <div
                        style={{
                          display: 'flex',
                          flexWrap: 'wrap',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 8,
                        }}
                      >
                        <label
                          htmlFor={`diff-chk-${topicIdSafe}`}
                          className="checkbox-row"
                          style={{ color: 'var(--on-surface)' }}
                        >
                          <input
                            id={`diff-chk-${topicIdSafe}`}
                            type="checkbox"
                            checked={isChecked}
                            onChange={() => toggleTopic(item.topic_key)}
                          />
                          <span className="mono-sm">{item.topic_key}</span>
                          <span className={`badge ${categoryBadgeClass(item.category)}`}>
                            {item.category === 'Delete' ? 'Archive' : item.category}
                          </span>
                        </label>
                        <span className="body-sm text-secondary">{item.reason}</span>
                      </div>

                      {/* 3-Way Common Ancestor (Base Snapshot) */}
                      {item.base_memory && (
                        <details open={item.category === 'Conflict'}>
                          <summary
                            className="label-sm text-secondary"
                            style={{ cursor: 'pointer', userSelect: 'none' }}
                          >
                            Base Snapshot (Common Ancestor)
                          </summary>
                          <div className="untrusted-frame" style={{ marginTop: 6 }}>
                            <div className="untrusted-tag">
                              <span>&lt;untrusted_memory_data&gt; · Base</span>
                              <span className="mono-xs">{item.base_memory.status}</span>
                            </div>
                            <pre
                              className="code-block"
                              style={{ border: 0, borderRadius: 0 }}
                            >
                              {formatDiffValue(item.base_memory.content, '(Empty)')}
                            </pre>
                          </div>
                        </details>
                      )}

                      {/* Side-by-Side Main vs Branch Comparison */}
                      <div className="diff-grid">
                        <div className="diff-col">
                          <span className="label-sm" style={{ color: 'var(--connection)' }}>
                            Main Brain (Current)
                          </span>
                          <div className="untrusted-frame">
                            <div className="untrusted-tag">
                              <span>&lt;untrusted_memory_data&gt;</span>
                              <span>{item.main_memory?.status ?? 'Absent'}</span>
                            </div>
                            <pre
                              className="code-block"
                              style={{ border: 0, borderRadius: 0 }}
                            >
                              {formatDiffValue(
                                item.main_memory?.content ?? null,
                                '(Not present in Main Brain)'
                              )}
                            </pre>
                          </div>
                        </div>

                        <div className="diff-col">
                          <span className="label-sm" style={{ color: 'var(--success)' }}>
                            {diff.target_branch_name} (Branch Delta)
                          </span>
                          <div className="untrusted-frame">
                            <div className="untrusted-tag">
                              <span>&lt;untrusted_memory_data&gt;</span>
                              <span>
                                {item.category === 'Delete'
                                  ? 'Archived'
                                  : item.branch_memory?.status ?? 'Delta'}
                              </span>
                            </div>
                            <pre
                              className="code-block"
                              style={{ border: 0, borderRadius: 0 }}
                            >
                              {item.category === 'Delete'
                                ? '(Marked as Archived / Soft-Deleted)'
                                : formatDiffValue(
                                    item.branch_memory?.content ?? null,
                                    '(No content)'
                                  )}
                            </pre>
                          </div>
                        </div>
                      </div>

                      {/* Conflict Resolution Controls */}
                      {item.category === 'Conflict' && isChecked && (
                        <div
                          style={{
                            paddingTop: 10,
                            borderTop: '1px solid var(--border-subtle)',
                            display: 'flex',
                            flexDirection: 'column',
                            gap: 10,
                          }}
                        >
                          <div
                            style={{
                              display: 'flex',
                              flexWrap: 'wrap',
                              alignItems: 'center',
                              gap: 10,
                            }}
                          >
                            <AlertTriangle
                              size={15}
                              strokeWidth={1.75}
                              style={{ color: 'var(--danger)', flexShrink: 0 }}
                              aria-hidden="true"
                            />
                            <label
                              htmlFor={`diff-res-${topicIdSafe}`}
                              className="label-lg"
                            >
                              Conflict Resolution
                            </label>
                            <select
                              id={`diff-res-${topicIdSafe}`}
                              className="select"
                              style={{ width: 'auto', minWidth: 220 }}
                              value={res}
                              onChange={(e) =>
                                setResolutions((prev) => ({
                                  ...prev,
                                  [item.topic_key]: e.target
                                    .value as ConflictResolutionOption,
                                }))
                              }
                            >
                              <option value="Keep Main">Keep Main</option>
                              <option value="Accept Branch">Accept Branch</option>
                              <option value="Combine / Edit Manual">
                                Combine / Edit Manual
                              </option>
                              <option value="Keep Isolated">Keep Isolated</option>
                            </select>
                          </div>

                          {res === 'Combine / Edit Manual' && (
                            <div className="field">
                              <label
                                htmlFor={`diff-manual-${topicIdSafe}`}
                                className="field-label"
                              >
                                Combined Memory Content (JSON or text)
                              </label>
                              <textarea
                                id={`diff-manual-${topicIdSafe}`}
                                rows={4}
                                className="textarea mono-sm"
                                value={manualText[item.topic_key] ?? ''}
                                onChange={(e) =>
                                  setManualText((prev) => ({
                                    ...prev,
                                    [item.topic_key]: e.target.value,
                                  }))
                                }
                                placeholder="Enter combined JSON object or plain text..."
                              />
                            </div>
                          )}
                        </div>
                      )}
                    </article>
                  );
                })}
              </>
            )}

            {error && (
              <div className="banner banner-danger" role="alert">
                <AlertTriangle
                  size={15}
                  strokeWidth={1.75}
                  style={{ flexShrink: 0, marginTop: 1 }}
                  aria-hidden="true"
                />
                <span>{error}</span>
              </div>
            )}
          </div>

          {/* Dialog Footer */}
          <div className="mum-dialog-footer" style={{ justifyContent: 'space-between' }}>
            <div style={{ flex: 1, minWidth: 220 }}>
              <label htmlFor="diff-merge-rationale" className="visually-hidden">
                Merge commit rationale
              </label>
              <input
                id="diff-merge-rationale"
                className="input"
                value={rationale}
                onChange={(e) => setRationale(e.target.value)}
                placeholder="Merge rationale for Main Brain audit log..."
              />
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <button
                type="button"
                className="btn btn-secondary"
                disabled={submitting}
                onClick={onClose}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-primary"
                disabled={submitting || diff.items.length === 0 || selectedCount === 0}
                onClick={handleMerge}
              >
                <Check size={15} strokeWidth={1.75} aria-hidden="true" />
                <span>
                  {submitting
                    ? 'Merging...'
                    : `Selective Merge (${selectedCount})`}
                </span>
              </button>
            </div>
          </div>
        </>
      )}
    </dialog>
  );
};
