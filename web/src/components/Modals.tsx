import React, { useEffect, useId, useRef, useState } from 'react';
import { AlertTriangle, Database, GitBranch, Plus, Shield, X } from 'lucide-react';
import type { MemoryCheckpoint, SyncMode } from '../types';
import { formatRelativeTime } from '../utils/format';

function isOutsideDialog(dialog: HTMLDialogElement, clientX: number, clientY: number): boolean {
  const rect = dialog.getBoundingClientRect();
  return (
    clientX < rect.left ||
    clientX > rect.right ||
    clientY < rect.top ||
    clientY > rect.bottom
  );
}

function useNativeDialog(
  open: boolean,
  onClose: () => void,
  locked: boolean,
  initialFocusRef?: React.RefObject<HTMLElement | null>
) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const pointerDownOutsideRef = useRef(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
      initialFocusRef?.current?.focus();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open, initialFocusRef]);

  const handleCancel = (e: React.SyntheticEvent<HTMLDialogElement>) => {
    e.preventDefault();
    if (!locked) {
      onClose();
    }
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDialogElement>) => {
    const dialog = dialogRef.current;
    if (!dialog || locked) {
      pointerDownOutsideRef.current = false;
      return;
    }
    pointerDownOutsideRef.current =
      e.target === dialog && isOutsideDialog(dialog, e.clientX, e.clientY);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDialogElement>) => {
    const dialog = dialogRef.current;
    const wasOutside = pointerDownOutsideRef.current;
    pointerDownOutsideRef.current = false;
    if (
      wasOutside &&
      dialog &&
      !locked &&
      e.target === dialog &&
      isOutsideDialog(dialog, e.clientX, e.clientY)
    ) {
      onClose();
    }
  };

  return {
    dialogRef,
    dialogProps: {
      onCancel: handleCancel,
      onPointerDown: handlePointerDown,
      onPointerUp: handlePointerUp,
    },
  };
}

const formShellStyle: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  flex: 1,
  minHeight: 0,
  overflow: 'hidden',
};

export interface CreateMainBrainModalProps {
  open: boolean;
  onClose: () => void;
  onCreate: (input: { name: string; description?: string }) => Promise<void>;
}

export const CreateMainBrainModal: React.FC<CreateMainBrainModalProps> = ({
  open,
  onClose,
  onCreate,
}) => {
  const titleId = useId();
  const nameId = useId();
  const descId = useId();
  const nameInputRef = useRef<HTMLInputElement>(null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const { dialogRef, dialogProps } = useNativeDialog(open, onClose, submitting, nameInputRef);

  useEffect(() => {
    if (open) {
      setError(null);
    } else {
      setName('');
      setDescription('');
      setSubmitting(false);
    }
  }, [open]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      await onCreate({
        name: name.trim(),
        description: description.trim() || undefined,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      className="mum-dialog"
      aria-labelledby={titleId}
      {...dialogProps}
    >
      <div className="mum-dialog-header">
        <div className="view-header-title">
          <div className="view-header-icon" style={{ width: 36, height: 36 }}>
            <Database size={18} aria-hidden="true" />
          </div>
          <div>
            <h1 id={titleId} className="headline-md">
              Create Main Brain
            </h1>
            <p className="body-sm text-secondary">
              Initialize a protected core knowledge repository
            </p>
          </div>
        </div>
        <button
          type="button"
          className="btn btn-icon btn-secondary"
          aria-label="Close"
          disabled={submitting}
          onClick={onClose}
        >
          <X size={16} aria-hidden="true" />
        </button>
      </div>

      <form onSubmit={handleSubmit} style={formShellStyle}>
        <div className="mum-dialog-body">
          {error && (
            <div className="banner banner-danger" role="alert">
              <AlertTriangle size={15} style={{ flexShrink: 0, marginTop: 1 }} aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          <div className="field">
            <label htmlFor={nameId} className="field-label">
              Repository Name
            </label>
            <input
              ref={nameInputRef}
              id={nameId}
              className="input"
              type="text"
              maxLength={200}
              placeholder="e.g. Project Nebula"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
            />
          </div>

          <div className="field">
            <label htmlFor={descId} className="field-label">
              Description (optional)
            </label>
            <textarea
              id={descId}
              className="textarea"
              rows={3}
              maxLength={4000}
              placeholder="Core architecture rules, domain conventions, and shared constraints..."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>

          <div className="banner banner-info">
            <Shield size={15} style={{ flexShrink: 0, marginTop: 1 }} aria-hidden="true" />
            <span>
              Main Brain starts protected under Zero Direct Write. Add AI Variants later to
              stage changes and promote via Selective Merge.
            </span>
          </div>
        </div>

        <div className="mum-dialog-footer">
          <button
            type="button"
            className="btn btn-secondary"
            disabled={submitting}
            onClick={onClose}
          >
            Cancel
          </button>
          <button
            type="submit"
            className="btn btn-primary"
            disabled={!name.trim() || submitting}
          >
            <Plus size={15} aria-hidden="true" />
            <span>{submitting ? 'Creating...' : 'Create Main Brain'}</span>
          </button>
        </div>
      </form>
    </dialog>
  );
};

export interface CreateBranchModalProps {
  open: boolean;
  mainCheckpoints: MemoryCheckpoint[];
  onClose: () => void;
  onCreate: (input: {
    name: string;
    roleDescription: string;
    syncMode: SyncMode;
    pinnedCheckpointId?: string;
  }) => Promise<void>;
}

export const CreateBranchModal: React.FC<CreateBranchModalProps> = ({
  open,
  mainCheckpoints,
  onClose,
  onCreate,
}) => {
  const titleId = useId();
  const nameId = useId();
  const roleId = useId();
  const syncId = useId();
  const pinId = useId();
  const nameInputRef = useRef<HTMLInputElement>(null);

  const [name, setName] = useState('');
  const [roleDescription, setRoleDescription] = useState('');
  const [syncMode, setSyncMode] = useState<SyncMode>('Follow Main');
  const [pinnedCheckpointId, setPinnedCheckpointId] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const { dialogRef, dialogProps } = useNativeDialog(open, onClose, submitting, nameInputRef);

  const sortedMainCheckpoints = [...mainCheckpoints].sort(
    (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
  );

  useEffect(() => {
    if (open) {
      setError(null);
      if (sortedMainCheckpoints.length > 0 && !pinnedCheckpointId) {
        setPinnedCheckpointId(sortedMainCheckpoints[0].id);
      }
    } else {
      setName('');
      setRoleDescription('');
      setSyncMode('Follow Main');
      setPinnedCheckpointId('');
      setSubmitting(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      await onCreate({
        name: name.trim(),
        roleDescription: roleDescription.trim(),
        syncMode,
        pinnedCheckpointId:
          syncMode === 'Pinned Snapshot' && pinnedCheckpointId
            ? pinnedCheckpointId
            : undefined,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      className="mum-dialog"
      aria-labelledby={titleId}
      {...dialogProps}
    >
      <div className="mum-dialog-header">
        <div className="view-header-title">
          <div className="view-header-icon" style={{ width: 36, height: 36 }}>
            <GitBranch size={18} aria-hidden="true" />
          </div>
          <div>
            <h1 id={titleId} className="headline-md">
              Create AI Context
            </h1>
            <p className="body-sm text-secondary">
              Branch an isolated AI Variant inheriting from Main Brain
            </p>
          </div>
        </div>
        <button
          type="button"
          className="btn btn-icon btn-secondary"
          aria-label="Close"
          disabled={submitting}
          onClick={onClose}
        >
          <X size={16} aria-hidden="true" />
        </button>
      </div>

      <form onSubmit={handleSubmit} style={formShellStyle}>
        <div className="mum-dialog-body">
          {error && (
            <div className="banner banner-danger" role="alert">
              <AlertTriangle size={15} style={{ flexShrink: 0, marginTop: 1 }} aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          <div className="field">
            <label htmlFor={nameId} className="field-label">
              AI Variant Name
            </label>
            <input
              ref={nameInputRef}
              id={nameId}
              className="input"
              type="text"
              maxLength={120}
              placeholder="e.g. Claude Architect, ChatGPT Frontend, Gemini Research"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
            />
          </div>

          <div className="field">
            <label htmlFor={roleId} className="field-label">
              Specialist Role Description
            </label>
            <input
              id={roleId}
              className="input"
              type="text"
              maxLength={400}
              placeholder="e.g. Owns API contracts and backend architecture review"
              value={roleDescription}
              onChange={(e) => setRoleDescription(e.target.value)}
            />
          </div>

          <div className="field">
            <label htmlFor={syncId} className="field-label">
              Inheritance Sync Mode
            </label>
            <select
              id={syncId}
              className="select"
              value={syncMode}
              onChange={(e) => {
                const next = e.target.value as SyncMode;
                setSyncMode(next);
                if (
                  next === 'Pinned Snapshot' &&
                  !pinnedCheckpointId &&
                  sortedMainCheckpoints.length > 0
                ) {
                  setPinnedCheckpointId(sortedMainCheckpoints[0].id);
                }
              }}
            >
              <option value="Follow Main">Follow Main — auto-inherit Main Brain updates</option>
              <option value="Pinned Snapshot">
                Pinned Snapshot — freeze base at a Main Brain checkpoint
              </option>
              <option value="Manual Sync">
                Manual Sync — advance base only on explicit sync
              </option>
            </select>
          </div>

          {syncMode === 'Pinned Snapshot' && (
            <div className="field">
              <label htmlFor={pinId} className="field-label">
                Pinned Main Brain Checkpoint
              </label>
              <select
                id={pinId}
                className="select mono"
                value={pinnedCheckpointId}
                onChange={(e) => setPinnedCheckpointId(e.target.value)}
              >
                {sortedMainCheckpoints.map((cp) => (
                  <option key={cp.id} value={cp.id}>
                    {cp.version_label} — {cp.commit_rationale.slice(0, 48)} (
                    {formatRelativeTime(cp.created_at)})
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="banner banner-info">
            <Shield size={15} style={{ flexShrink: 0, marginTop: 1 }} aria-hidden="true" />
            <span>
              Strict Isolation: this variant reads only its own Working Context, its Delta
              layer, and the selected Main Brain snapshot.
            </span>
          </div>
        </div>

        <div className="mum-dialog-footer">
          <button
            type="button"
            className="btn btn-secondary"
            disabled={submitting}
            onClick={onClose}
          >
            Cancel
          </button>
          <button
            type="submit"
            className="btn btn-primary"
            disabled={!name.trim() || submitting}
          >
            <Plus size={15} aria-hidden="true" />
            <span>{submitting ? 'Creating...' : 'Create AI Context'}</span>
          </button>
        </div>
      </form>
    </dialog>
  );
};

export interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  danger?: boolean;
  requireRationale?: boolean;
  rationalePlaceholder?: string;
  defaultRationale?: string;
  onClose: () => void;
  onConfirm: (rationale?: string) => Promise<void>;
}

export const ConfirmDialog: React.FC<ConfirmDialogProps> = ({
  open,
  title,
  description,
  confirmLabel,
  danger = false,
  requireRationale = false,
  rationalePlaceholder = 'Explain why this action is being taken...',
  defaultRationale = '',
  onClose,
  onConfirm,
}) => {
  const titleId = useId();
  const rationaleId = useId();
  const cancelBtnRef = useRef<HTMLButtonElement>(null);
  const rationaleInputRef = useRef<HTMLInputElement>(null);
  const confirmBtnRef = useRef<HTMLButtonElement>(null);
  const [rationale, setRationale] = useState(defaultRationale);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const initialFocusRef = danger
    ? cancelBtnRef
    : requireRationale
      ? rationaleInputRef
      : confirmBtnRef;

  const { dialogRef, dialogProps } = useNativeDialog(
    open,
    onClose,
    submitting,
    initialFocusRef
  );

  useEffect(() => {
    if (open) {
      setRationale(defaultRationale);
      setError(null);
    } else {
      setSubmitting(false);
    }
  }, [open, defaultRationale]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    if (requireRationale && !rationale.trim()) return;
    setSubmitting(true);
    setError(null);
    try {
      await onConfirm(requireRationale ? rationale.trim() : undefined);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      className="mum-dialog"
      aria-labelledby={titleId}
      {...dialogProps}
    >
      <div className="mum-dialog-header">
        <div className="view-header-title">
          <div
            className="view-header-icon"
            style={
              danger
                ? {
                    width: 36,
                    height: 36,
                    background: 'rgba(239, 68, 68, 0.14)',
                    borderColor: 'rgba(239, 68, 68, 0.4)',
                    color: 'var(--danger)',
                  }
                : { width: 36, height: 36 }
            }
          >
            <AlertTriangle size={18} aria-hidden="true" />
          </div>
          <h1 id={titleId} className="headline-md">
            {title}
          </h1>
        </div>
        <button
          type="button"
          className="btn btn-icon btn-secondary"
          aria-label="Close"
          disabled={submitting}
          onClick={onClose}
        >
          <X size={16} aria-hidden="true" />
        </button>
      </div>

      <form onSubmit={handleSubmit} style={formShellStyle}>
        <div className="mum-dialog-body">
          {error && (
            <div className="banner banner-danger" role="alert">
              <AlertTriangle size={15} style={{ flexShrink: 0, marginTop: 1 }} aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          <p className="body-sm text-secondary">{description}</p>

          {requireRationale && (
            <div className="field">
              <label htmlFor={rationaleId} className="field-label">
                Audit Rationale
              </label>
              <input
                ref={rationaleInputRef}
                id={rationaleId}
                className="input"
                type="text"
                placeholder={rationalePlaceholder}
                value={rationale}
                onChange={(e) => setRationale(e.target.value)}
                required
              />
            </div>
          )}
        </div>

        <div className="mum-dialog-footer">
          <button
            ref={cancelBtnRef}
            type="button"
            className="btn btn-secondary"
            disabled={submitting}
            onClick={onClose}
          >
            Cancel
          </button>
          <button
            ref={confirmBtnRef}
            type="submit"
            className={`btn ${danger ? 'btn-danger' : 'btn-primary'}`}
            disabled={submitting || (requireRationale && !rationale.trim())}
          >
            {submitting ? 'Working...' : confirmLabel}
          </button>
        </div>
      </form>
    </dialog>
  );
};
