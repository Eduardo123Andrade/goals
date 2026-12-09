import type { z } from "zod";
import { rewardCreateSchema } from "../../../shared/schemas";
import { num, useForm } from "../../lib/useForm";
import { Field, FormActions } from "../Field";

const schema = rewardCreateSchema.omit({ active: true });
export type RewardValues = z.output<typeof schema>;

type Props = {
  initial?: Partial<RewardValues>;
  submitLabel: string;
  onSubmit: (data: RewardValues) => Promise<unknown>;
  onCancel?: () => void;
};

export function RewardForm({ initial, submitLabel, onSubmit, onCancel }: Props) {
  const f = useForm({
    initial: { name: initial?.name ?? "", cost: initial?.cost?.toString() ?? "", icon: initial?.icon ?? "" },
    schema,
    toPayload: (v) => ({ name: v.name, cost: num(v.cost), icon: v.icon.trim() || null }),
    onSubmit,
  });
  return (
    <form className="card form" onSubmit={f.handleSubmit} noValidate aria-label="Recompensa">
      <div className="row">
        <Field label="Ícone" error={f.errors.icon}>
          {(p) => (
            <input {...p} className="icon-input" value={f.values.icon} onChange={f.set("icon")} placeholder="☕" />
          )}
        </Field>
        <Field label="Nome da recompensa" error={f.errors.name}>
          {(p) => <input {...p} value={f.values.name} onChange={f.set("name")} placeholder="Ex.: Comer fora" />}
        </Field>
        <Field label="Custo (pontos)" error={f.errors.cost}>
          {(p) => <input {...p} type="number" min={1} value={f.values.cost} onChange={f.set("cost")} />}
        </Field>
      </div>
      <FormActions submitting={f.submitting} submitLabel={submitLabel} onCancel={onCancel} formError={f.formError} />
    </form>
  );
}
