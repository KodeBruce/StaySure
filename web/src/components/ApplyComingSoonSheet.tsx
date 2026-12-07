import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Sparkles, X } from 'lucide-react';
import './apply-coming-soon.css';

const EVENT_NAME = 'staysho-apply-coming-soon';

/** Open the slide-up "Coming soon" sheet when a student selects an Apply button. */
export function openApplyComingSoon(propertyName?: string) {
  window.dispatchEvent(new CustomEvent(EVENT_NAME, { detail: { propertyName } }));
}

export const ApplyComingSoonSheet: React.FC = () => {
  const [propertyName, setPropertyName] = useState<string | undefined>(undefined);
  const [open, setOpen] = useState(false);
  const [closing, setClosing] = useState(false);
  const closeBtnRef = useRef<HTMLButtonElement>(null);
  const timerRef = useRef<number | null>(null);

  const dismiss = () => {
    if (closing || !open) return;
    setClosing(true);
    timerRef.current = window.setTimeout(() => {
      setOpen(false);
      setClosing(false);
      timerRef.current = null;
    }, 220);
  };

  useEffect(() => {
    const handleOpen = (event: Event) => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      const detail = (event as CustomEvent<{ propertyName?: string }>).detail;
      setPropertyName(detail?.propertyName);
      setClosing(false);
      setOpen(true);
    };
    window.addEventListener(EVENT_NAME, handleOpen);
    return () => window.removeEventListener(EVENT_NAME, handleOpen);
  }, []);

  useEffect(() => {
    if (!open) return;
    const previousFocus = document.activeElement as HTMLElement | null;
    closeBtnRef.current?.focus();

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') dismiss();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
      if (previousFocus && typeof previousFocus.focus === 'function') {
        previousFocus.focus();
      }
    };
  }, [open]);

  if (!open) return null;

  return createPortal(
    <div className={`apply-soon-layer${closing ? ' is-closing' : ''}`}>
      <div className="apply-soon-backdrop" onClick={dismiss} />
      <section
        className="apply-soon-sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby="apply-soon-title"
        aria-describedby="apply-soon-desc"
        onClick={e => e.stopPropagation()}
      >
        <div className="apply-soon-handle" aria-hidden="true" />
        <button
          ref={closeBtnRef}
          type="button"
          className="apply-soon-close"
          onClick={dismiss}
          aria-label="Close coming soon message"
        >
          <X size={18} />
        </button>

        <div className="apply-soon-badge">
          <Sparkles size={15} aria-hidden="true" />
          <span>Coming soon</span>
        </div>

        <h2 id="apply-soon-title" className="apply-soon-title">
          Direct applications are coming soon
        </h2>

        <p id="apply-soon-desc" className="apply-soon-desc">
          {propertyName
            ? `Online applications for ${propertyName} are almost ready on StaySho. In the meantime, you can save or compare residences and check provider contact details.`
            : 'Online applications are almost ready on StaySho. In the meantime, you can save or compare residences and check provider contact details.'}
        </p>

        <button
          type="button"
          className="btn btn--green apply-soon-cta"
          onClick={dismiss}
        >
          Got it
        </button>
      </section>
    </div>,
    document.body
  );
};
