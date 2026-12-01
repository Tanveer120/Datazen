import { X } from "lucide-react";
import { createPortal } from "react-dom";

interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
}

export function Modal({ open, onClose, title, children, footer }: ModalProps) {
  if (!open) return null;

  return createPortal(
    <div className="modal-backdrop">
      <div className="modal-content relative">
        <button
          onClick={onClose}
          className="absolute top-4 right-4 p-2 text-ink-tertiary hover:text-status-error rounded-md hover:bg-surface-hover transition-colors"
        >
          <X size={20} strokeWidth={2} />
        </button>
        <h2 className="font-heading text-xl font-bold text-ink-primary mb-6 sketch-underline inline-block pb-1">
          {title}
        </h2>
        <div className="mb-6 font-body text-ink-secondary">{children}</div>
        {footer && (
          <div className="flex justify-end gap-3 pt-4 border-t-2 border-sketch-border-divider">
            {footer}
          </div>
        )}
      </div>
    </div>,
    document.body
  );
}
