import React from 'react';

interface ConfirmModalProps {
  isOpen: boolean;
  title: string;
  description: string;
  details?: string[];
  confirmLabel?: string;
  isProcessing?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export const ConfirmModal: React.FC<ConfirmModalProps> = ({
  isOpen,
  title,
  description,
  details,
  confirmLabel = 'Confirmar Operação',
  isProcessing = false,
  onConfirm,
  onCancel,
}) => {
  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-modal-title"
    >
      <div className="w-full max-w-lg border border-black bg-white p-8">
        <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[#525252]">
          Confirmação Obrigatória
        </p>
        <h2
          id="confirm-modal-title"
          className="mt-2 border-b border-black pb-3 font-cinzel text-xl font-semibold text-black"
        >
          {title}
        </h2>

        <p className="mt-4 text-sm leading-relaxed text-[#1A1A1A]">{description}</p>

        {details && details.length > 0 && (
          <ul className="mt-4 border border-[#E5E5E5] p-4 text-xs leading-relaxed text-[#1A1A1A] space-y-1.5">
            {details.map((item, idx) => (
              <li key={idx}>{item}</li>
            ))}
          </ul>
        )}

        <div className="mt-6 flex flex-wrap justify-end gap-3 border-t border-[#E5E5E5] pt-5">
          <button
            type="button"
            onClick={onCancel}
            disabled={isProcessing}
            className="min-h-[42px] border border-black bg-white px-5 py-2 text-xs font-semibold uppercase tracking-[0.08em] text-black hover:bg-black hover:text-white transition-colors disabled:opacity-50"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={isProcessing}
            className="min-h-[42px] border border-black bg-black px-5 py-2 text-xs font-semibold uppercase tracking-[0.08em] text-[#FFD800] hover:bg-[#FFD800] hover:text-black transition-colors disabled:opacity-50"
          >
            {isProcessing ? 'Executando...' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
};
