import React, { useEffect, useState } from 'react';
import { AlertTriangle, Check, GitMerge, X } from 'lucide-react';
import type {
  BranchDiffReport,
  ConflictResolutionOption,
  SemanticDiffItem,
} from '../types';

interface DiffViewerModalProps {
  diff: BranchDiffReport;
  onClose: () => void;
  onMerge: (
    rationale: string,
    selections: Array<{
      topic_key: string;
      resolution?: ConflictResolutionOption;
      manual_content?: unknown;
    }>
  ) => Promise<void>;
}

function formatVal(val: unknown): string {
  if (val === null || val === undefined) return '(Not in Main Brain)';
  if (typeof val === 'string') return val;
  return JSON.stringify(val, null, 2);
}

export const DiffViewerModal: React.FC<DiffViewerModalProps> = ({
  diff,
  onClose,
  onMerge,
}) => {
  const [selected, setSelected] = useState<Record<string, boolean>>({});
  const [resolutions, setResolutions] = useState<Record<string, ConflictResolutionOption>>({});
  const [manualText, setManualText] = useState<Record<string, string>>({});
  const [rationale, setRationale] = useState(
    `Selective merge from ${diff.target_branch_name}`
  );
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const initialSel: Record<string, boolean> = {};
    const initialRes: Record<string, ConflictResolutionOption> = {};
    const initialManual: Record<string, string> = {};
    diff.items.forEach((item) => {
      initialSel[item.topic_key] = item.category !== 'Conflict';
      if (item.category === 'Conflict') {
        initialRes[item.topic_key] = 'Accept Branch';
        initialManual[item.topic_key] = formatVal(item.branch_memory?.content);
      }
    });
    setSelected(initialSel);
    setResolutions(initialRes);
    setManualText(initialManual);
  }, [diff]);

  const toggleTopic = (topic: string) => {
    setSelected((prev) => ({ ...prev, [topic]: !prev[topic] }));
  };

  const handleMerge = async () => {
    setError(null);
    const chosen = diff.items.filter((i) => selected[i.topic_key]);
    if (chosen.length === 0) {
      setError('Select at least one memory unit to cherry-pick.');
      return;
    }

    const selections = chosen.map((item: SemanticDiffItem) => {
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
        return { topic_key: item.topic_key, resolution: res, manual_content: parsed };
      }
      return { topic_key: item.topic_key, resolution: res };
    });

    setSubmitting(true);
    try {
      await onMerge(rationale, selections);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  };

  const categoryColor = (cat: SemanticDiffItem['category']) => {
    if (cat === 'Add') return 'working';
    if (cat === 'Update') return 'delta';
    if (cat === 'Conflict') return 'conflict';
    return 'archived';
  };

  return (
    <div className="modal-backdrop">
      <div className="modal-panel">
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <GitMerge size={16} color="#38bdf8" />
            <span style={{ fontWeight: 600, fontSize: 14 }}>
              Brain Diff Viewer — {diff.target_branch_name} vs Main Brain
            </span>
            <span className="tag working">+{diff.summary.add} Add</span>
            <span className="tag delta">~{diff.summary.update} Update</span>
            <span className="tag archived">-{diff.summary.delete} Archived</span>
            <span className="tag conflict">!{diff.summary.conflict} Conflict</span>
          </div>
          <button onClick={onClose}>
            <X size={14} /> Close
          </button>
        </div>

        <div className="modal-body">
          {diff.items.length === 0 ? (
            <div className="panel-card" style={{ color: 'var(--text-secondary)' }}>
              No committed divergences between {diff.target_branch_name} and Main Brain.
            </div>
          ) : (
            diff.items.map((item) => {
              const isChecked = Boolean(selected[item.topic_key]);
              const res = resolutions[item.topic_key] ?? 'Accept Branch';
              return (
                <div
                  key={item.topic_key}
                  className="panel-card"
                  style={{
                    borderColor:
                      item.category === 'Conflict'
                        ? '#7f1d1d'
                        : isChecked
                          ? '#0369a1'
                          : 'var(--border-subtle)',
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      marginBottom: 8,
                    }}
                  >
                    <label
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 8,
                        cursor: 'pointer',
                        fontWeight: 600,
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={isChecked}
                        onChange={() => toggleTopic(item.topic_key)}
                      />
                      <span className="mono">{item.topic_key}</span>
                      <span className={`tag ${categoryColor(item.category)}`}>
                        {item.category}
                      </span>
                    </label>
                    <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                      {item.reason}
                    </span>
                  </div>

                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: '1fr 1fr',
                      gap: 10,
                    }}
                  >
                    <div
                      style={{
                        background: 'var(--bg-canvas)',
                        border: '1px solid var(--border-subtle)',
                        borderRadius: 6,
                        padding: 9,
                      }}
                    >
                      <div
                        style={{
                          fontSize: 10.5,
                          fontWeight: 600,
                          color: '#7dd3fc',
                          marginBottom: 4,
                        }}
                      >
                        MAIN BRAIN (CURRENT)
                      </div>
                      <pre className="json-view">
                        {formatVal(item.main_memory?.content ?? null)}
                      </pre>
                    </div>

                    <div
                      style={{
                        background: 'var(--bg-canvas)',
                        border: '1px solid var(--border-subtle)',
                        borderRadius: 6,
                        padding: 9,
                      }}
                    >
                      <div
                        style={{
                          fontSize: 10.5,
                          fontWeight: 600,
                          color: '#86efac',
                          marginBottom: 4,
                        }}
                      >
                        {diff.target_branch_name.toUpperCase()} (BRANCH DELTA)
                      </div>
                      <pre className="json-view">
                        {item.category === 'Delete'
                          ? '(Marked as Archived / Soft-Deleted)'
                          : formatVal(item.branch_memory?.content ?? null)}
                      </pre>
                    </div>
                  </div>

                  {item.category === 'Conflict' && isChecked && (
                    <div
                      style={{
                        marginTop: 10,
                        paddingTop: 10,
                        borderTop: '1px solid var(--border-subtle)',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 8,
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <AlertTriangle size={14} color="#ef4444" />
                        <span style={{ fontWeight: 600, fontSize: 12 }}>
                          Conflict Resolution:
                        </span>
                        <select
                          value={res}
                          onChange={(e) =>
                            setResolutions((prev) => ({
                              ...prev,
                              [item.topic_key]: e.target.value as ConflictResolutionOption,
                            }))
                          }
                        >
                          <option value="Keep Main">Keep Main</option>
                          <option value="Accept Branch">Accept Branch</option>
                          <option value="Combine / Edit Manual">Combine / Edit Manual</option>
                          <option value="Keep Isolated">Keep Isolated</option>
                        </select>
                      </div>

                      {res === 'Combine / Edit Manual' && (
                        <textarea
                          rows={4}
                          className="mono"
                          value={manualText[item.topic_key] ?? ''}
                          onChange={(e) =>
                            setManualText((prev) => ({
                              ...prev,
                              [item.topic_key]: e.target.value,
                            }))
                          }
                          placeholder="Enter combined JSON or text content..."
                        />
                      )}
                    </div>
                  )}
                </div>
              );
            })
          )}

          {error && (
            <div style={{ color: '#fca5a5', fontSize: 12, fontWeight: 500 }}>{error}</div>
          )}
        </div>

        <div
          style={{
            padding: '12px 18px',
            borderTop: '1px solid var(--border-subtle)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
            background: '#10151e',
          }}
        >
          <input
            style={{ flex: 1 }}
            value={rationale}
            onChange={(e) => setRationale(e.target.value)}
            placeholder="Merge rationale for Main Brain audit log..."
          />
          <button
            className="primary"
            disabled={submitting || diff.items.length === 0}
            onClick={handleMerge}
          >
            <Check size={14} />
            {submitting ? 'Merging...' : 'Selective Merge to Main Brain'}
          </button>
        </div>
      </div>
    </div>
  );
};
