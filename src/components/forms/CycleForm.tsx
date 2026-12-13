import { type CycleCreate, cycleCreateSchema } from "../../../shared/schemas";
import { useForm } from "../../lib/useForm";
import { Field, FormActions } from "../Field";

type Props = {
  initial?: Partial<CycleCreate>;
  submitLabel: string;
  onSubmit: (data: CycleCreate) => Promise<unknown>;
  onCancel?: () => void;
};

export function CycleForm({ initial, submitLabel, onSubmit, onCancel }: Props) {
  const f = useForm({
    initial: { name: initial?.name ?? "", startDate: initial?.startDate ?? "", endDate: initial?.endDate ?? "" },
    schema: cycleCreateSchema,
    toPayload: (v) => v,
    onSubmit,
  });
  return (
    <form className="card form" onSubmit={f.handleSubmit} noValidate aria-label="Ciclo">
      <Field label="Nome do ciclo" error={f.errors.name}>
        {(p) => <input {...p} value={f.values.name} onChange={f.set("name")} placeholder="Ex.: 1º trimestre" />}
      </Field>
      <div className="row">
        <Field label="Início" error={f.errors.startDate}>
          {(p) => <input {...p} type="date" value={f.values.startDate} onChange={f.set("startDate")} />}
        </Field>
        <Field label="Fim" error={f.errors.endDate}>
          {(p) => <input {...p} type="date" value={f.values.endDate} onChange={f.set("endDate")} />}
        </Field>
      </div>
      <FormActions submitting={f.submitting} submitLabel={submitLabel} onCancel={onCancel} formError={f.formError} />
    </form>
  );
}
