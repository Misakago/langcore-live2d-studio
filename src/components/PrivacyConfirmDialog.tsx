import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ShieldAlert } from 'lucide-react';
import { useI18n } from '../i18n/translations';

interface PrivacyConfirmDialogProps {
  open: boolean;
  onCancel: () => void;
  onConfirm: (dontShowAgain: boolean) => void;
}

export const PrivacyConfirmDialog: React.FC<PrivacyConfirmDialogProps> = ({
  open,
  onCancel,
  onConfirm,
}) => {
  const { t } = useI18n();
  const [dontShowAgain, setDontShowAgain] = useState(false);
  const cancelBtnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setDontShowAgain(false);
    const raf = window.requestAnimationFrame(() => {
      cancelBtnRef.current?.focus();
    });
    return () => window.cancelAnimationFrame(raf);
  }, [open]);

  if (!open) return null;

  const host = document.getElementById('root') ?? document.body;
  const bleed = document.documentElement.classList.contains('safari-bleed');

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="privacy-off-confirm-title"
      aria-describedby="privacy-off-confirm-body"
      className={`${bleed ? 'absolute' : 'fixed'} inset-0 z-[80] flex items-center justify-center`}
      style={{
        background: 'rgba(10, 15, 28, 0.44)',
        backdropFilter: 'blur(6px)',
        paddingTop: 'max(16px, env(safe-area-inset-top))',
        paddingRight: 16,
        paddingBottom: 'max(16px, env(safe-area-inset-bottom))',
        paddingLeft: 16,
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
    >
      <div className="w-full max-w-[360px] max-h-full overflow-y-auto rounded-[22px] hig-material-elevated p-4 flex flex-col gap-3 palette-enter">
        <div className="flex items-start gap-2.5">
          <ShieldAlert className="w-4 h-4 mt-0.5 shrink-0 text-[var(--md-sys-color-error)]" />
          <div className="min-w-0">
            <h2 id="privacy-off-confirm-title" className="text-[14px] font-semibold leading-tight">
              {t.privacyOffPromptTitle}
            </h2>
            <p
              id="privacy-off-confirm-body"
              className="mt-1 text-[12px] leading-snug text-[var(--md-sys-color-on-surface-variant)]"
            >
              {t.privacyOffPromptBody}
            </p>
          </div>
        </div>

        <label className="inline-flex items-center gap-2 pl-0.5 text-[11.5px] text-[var(--md-sys-color-on-surface-variant)] select-none cursor-pointer w-fit">
          <input
            type="checkbox"
            checked={dontShowAgain}
            onChange={(e) => setDontShowAgain(e.target.checked)}
            className="w-3.5 h-3.5 rounded cursor-pointer accent-[var(--md-sys-color-primary)]"
          />
          <span>{t.privacyOffPromptDontShow}</span>
        </label>

        <div className="flex items-center justify-end gap-2">
          <button
            ref={cancelBtnRef}
            type="button"
            onClick={onCancel}
            className="md3-interactive h-8 px-3 rounded-full text-[12px] font-medium cursor-pointer"
            style={{
              background: 'var(--md-sys-color-surface-container-high)',
              color: 'var(--md-sys-color-on-surface)',
            }}
          >
            {t.privacyOffPromptCancel}
          </button>
          <button
            type="button"
            onClick={() => onConfirm(dontShowAgain)}
            className="md3-interactive h-8 px-3 rounded-full text-[12px] font-medium cursor-pointer"
            style={{
              background: 'var(--md-sys-color-error-container)',
              color: 'var(--md-sys-color-on-error-container)',
            }}
          >
            {t.privacyOffPromptConfirm}
          </button>
        </div>
      </div>
    </div>,
    host,
  );
};
