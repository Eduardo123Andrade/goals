import type { z } from "zod";
import { groupCreateSchema } from "../../../shared/schemas";
import { num, useForm } from "../../lib/useForm";
import { Field, FormActions } from "../Field";

const schema = groupCreateSchema.omit({ cycleId: true });
export type GroupValues = z.output<typeof schema>;

type Props = {
  initial?: Partial<GroupValues>;
  submitLabel: string;
  onSubmit: (data: GroupValues) => Promise<unknown>;
  onCancel?: () => void;
};

export function GroupForm({ initial, submitLabel, onSubmit, onCancel }: Props) {
  const f = useForm({
    initial: {
      name: initial?.name ?? "",
      weight: initial?.weight?.toString() ?? "10",
      icon: initial?.icon ?? "",
    },
    schema,
    toPayload: (v) => ({ name: v.name, weight: num(v.weight), icon: v.icon.trim() || null }),
    onSubmit,
  });
  return (
    <form className="card form" onSubmit={f.handleSubmit} noValidate aria-label="Grupo">
      <div className="row">
        <Field label="Ícone" error={f.errors.icon}>
          {(p) => (
            <input {...p} className="icon-input" value={f.values.icon} onChange={f.set("icon")} placeholder="📚" />
          )}
        </Field>
        <Field label="Nome do grupo" error={f.errors.name}>
          {(p) => <input {...p} value={f.values.name} onChange={f.set("name")} placeholder="Ex.: Livros" />}
        </Field>
        <Field label="Peso" error={f.errors.weight} hint="Importância no progresso geral">
          {(p) => <input {...p} type="number" min={0} value={f.values.weight} onChange={f.set("weight")} />}
        </Field>
      </div>
      <FormActions submitting={f.submitting} submitLabel={submitLabel} onCancel={onCancel} formError={f.formError} />
    </form>
  );
}
