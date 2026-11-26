import React from 'react';
import ReactDOM from 'react-dom';

export interface ConfirmDialogState {
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: 'danger' | 'primary';
  onConfirm: () => void | Promise<void>;
}

interface ConfirmDialogProps {
  dialog: ConfirmDialogState | null;
  onClose: () => void;
}

export const ConfirmDialog: React.FC<ConfirmDialogProps> = ({ dialog, onClose }) => {
  if (!dialog) return null;
  const isDanger = dialog.variant === 'danger';

  return ReactDOM.createPortal(
    <div
      className="modal-overlay"
      style={{ zIndex: 4200 }}
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="acc-confirm-title"
    >
      <div
        className="glass-card"
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '100%',
          maxWidth: '430px',
          background: 'var(--dropdown-bg)',
          border: `1px solid ${isDanger ? 'var(--acc-red-border)' : 'var(--acc-accent-border)'}`,
          borderRadius: '16px',
          boxShadow: 'var(--dropdown-shadow)',
          padding: '22px 24px',
          display: 'flex',
          flexDirection: 'column',
          gap: '14px'
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <div
            style={{
              width: '40px',
              height: '40px',
              borderRadius: '12px',
              background: isDanger ? 'var(--acc-red-soft)' : 'var(--acc-accent-soft)',
              border: `1px solid ${isDanger ? 'var(--acc-red-border)' : 'var(--acc-accent-border)'}`,
              color: isDanger ? 'var(--acc-red-text)' : 'var(--acc-accent)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: '1.05rem',
              flexShrink: 0
            }}
          >
            <i className={`fa-solid ${isDanger ? 'fa-triangle-exclamation' : 'fa-circle-question'}`}></i>
          </div>
          <h3
            id="acc-confirm-title"
            style={{
              margin: 0,
              fontSize: '1.02rem',
              fontWeight: 800,
              color: 'var(--acc-brand-heading)',
              lineHeight: 1.3
            }}
          >
            {dialog.title}
          </h3>
        </div>

        <p style={{ margin: 0, fontSize: '0.86rem', color: 'var(--text-muted)', lineHeight: 1.55 }}>
          {dialog.message}
        </p>

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '4px', flexWrap: 'wrap' }}>
          <button
            type="button"
            className="action-btn-secondary"
            onClick={onClose}
            style={{ padding: '8px 16px', fontSize: '0.82rem' }}
          >
            {dialog.cancelLabel || 'Cancel'}
          </button>
          <button
            type="button"
            onClick={() => {
              const fn = dialog.onConfirm;
              onClose();
              fn();
            }}
            className={isDanger ? undefined : 'action-btn-primary'}
            style={
              isDanger
                ? {
                    padding: '8px 16px',
                    borderRadius: '10px',
                    background: '#b91c1c',
                    color: '#ffffff',
                    fontWeight: 700,
                    fontSize: '0.82rem',
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '6px'
                  }
                : { padding: '8px 16px', fontSize: '0.82rem' }
            }
          >
            <i className={`fa-solid ${isDanger ? 'fa-trash-can' : 'fa-check'}`}></i>
            <span>{dialog.confirmLabel || (isDanger ? 'Delete' : 'Confirm')}</span>
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};
