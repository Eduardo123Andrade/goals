import { type ReactNode, useId } from "react";

type Props = {
  label: string;
  error?: string;
  hint?: string;
  children: (props: { id: string; "aria-invalid": boolean; "aria-describedby"?: string }) => ReactNode;
};

export function Field({ label, error, hint, children }: Props) {
  const id = useId();
  const descId = `${id}-desc`;
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {children({ id, "aria-invalid": Boolean(error), "aria-describedby": error || hint ? descId : undefined })}
      {error ? (
        <small id={descId} className="field-error">
          {error}
        </small>
      ) : (
        hint && <small id={descId}>{hint}</small>
      )}
    </div>
  );
}

export function FormActions({
  submitting,
  submitLabel,
  onCancel,
  formError,
}: {
  submitting: boolean;
  submitLabel: string;
  onCancel?: () => void;
  formError: string | null;
}) {
  return (
    <>
      {formError && (
        <p role="alert" className="form-error">
          {formError}
        </p>
      )}
      <div className="actions">
        <button type="submit" className="primary" disabled={submitting}>
          {submitting ? "Salvando…" : submitLabel}
        </button>
        {onCancel && (
          <button type="button" onClick={onCancel}>
            Cancelar
          </button>
        )}
      </div>
    </>
  );
}

/** Botão de exclusão em dois cliques (sem diálogos do navegador). */
export function ConfirmDelete({ onConfirm, label = "Excluir" }: { onConfirm: () => void; label?: string }) {
  return (
    <details className="confirm">
      <summary>{label}</summary>
      <button type="button" className="danger" onClick={onConfirm}>
        Confirmar exclusão
      </button>
    </details>
  );
}
