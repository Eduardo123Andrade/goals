import type { z } from "zod";
import { type GoalMode, goalCreateSchema } from "../../../shared/schemas";
import { num, useForm } from "../../lib/useForm";
import { Field, FormActions } from "../Field";

const schema = goalCreateSchema.omit({ groupId: true });
export type GoalValues = z.output<typeof schema>;

type Props = {
  initial?: Partial<GoalValues>;
  submitLabel: string;
  onSubmit: (data: GoalValues) => Promise<unknown>;
  onCancel?: () => void;
};

export const modeLabels: Record<GoalMode, string> = {
  count: "Contagem (soma o que fez)",
  position: "Posição (informa onde parou)",
};

export function GoalForm({ initial, submitLabel, onSubmit, onCancel }: Props) {
  const f = useForm({
    initial: {
      name: initial?.name ?? "",
      target: initial?.target?.toString() ?? "",
      unit: initial?.unit ?? "",
      mode: initial?.mode ?? "count",
      pointsPerUnit: initial?.pointsPerUnit?.toString() ?? "10",
      completionBonus: initial?.completionBonus?.toString() ?? "0",
      startDate: initial?.startDate ?? "",
      dueDate: initial?.dueDate ?? "",
      earlyBonus: initial?.earlyBonus?.toString() ?? "0",
      lockAfterDue: initial?.lockAfterDue ? "1" : "",
    },
    schema,
    toPayload: (v) => ({
      name: v.name,
      target: num(v.target),
      unit: v.unit,
      mode: v.mode,
      pointsPerUnit: num(v.pointsPerUnit),
      completionBonus: num(v.completionBonus),
      startDate: v.startDate || null,
      dueDate: v.dueDate || null,
      earlyBonus: num(v.earlyBonus),
      lockAfterDue: v.dueDate !== "" && v.lockAfterDue === "1",
    }),
    onSubmit,
  });
  return (
    <form className="card form" onSubmit={f.handleSubmit} noValidate aria-label="Meta">
      <Field label="Nome da meta" error={f.errors.name}>
        {(p) => <input {...p} value={f.values.name} onChange={f.set("name")} placeholder="Ex.: Ler Clean Code" />}
      </Field>
      <div className="row">
        <Field label="Alvo" error={f.errors.target}>
          {(p) => <input {...p} type="number" min={1} value={f.values.target} onChange={f.set("target")} />}
        </Field>
        <Field label="Unidade" error={f.errors.unit}>
          {(p) => <input {...p} value={f.values.unit} onChange={f.set("unit")} placeholder="páginas, aulas…" />}
        </Field>
        <Field label="Tipo de registro" error={f.errors.mode}>
          {(p) => (
            <select {...p} value={f.values.mode} onChange={f.set("mode")}>
              {Object.entries(modeLabels).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          )}
        </Field>
      </div>
      <div className="row">
        <Field label="Pontos por unidade" error={f.errors.pointsPerUnit}>
          {(p) => (
            <input {...p} type="number" min={0} value={f.values.pointsPerUnit} onChange={f.set("pointsPerUnit")} />
          )}
        </Field>
        <Field label="Bônus ao concluir" error={f.errors.completionBonus}>
          {(p) => (
            <input {...p} type="number" min={0} value={f.values.completionBonus} onChange={f.set("completionBonus")} />
          )}
        </Field>
      </div>
      <div className="row">
        <Field label="Início (opcional)" error={f.errors.startDate}>
          {(p) => <input {...p} type="date" value={f.values.startDate} onChange={f.set("startDate")} />}
        </Field>
        <Field label="Prazo (opcional)" error={f.errors.dueDate}>
          {(p) => <input {...p} type="date" value={f.values.dueDate} onChange={f.set("dueDate")} />}
        </Field>
        <Field label="Bônus se concluir antes do prazo" error={f.errors.earlyBonus}>
          {(p) => <input {...p} type="number" min={0} value={f.values.earlyBonus} onChange={f.set("earlyBonus")} />}
        </Field>
      </div>
      <label className="check">
        <input
          type="checkbox"
          checked={f.values.lockAfterDue === "1"}
          disabled={f.values.dueDate === ""}
          onChange={(e) => f.set("lockAfterDue")({ target: { value: e.target.checked ? "1" : "" } })}
        />{" "}
        Bloquear registros depois do prazo
        <span className="muted"> (para metas semanais: o que não for feito até o prazo fica para a próxima)</span>
      </label>
      <FormActions submitting={f.submitting} submitLabel={submitLabel} onCancel={onCancel} formError={f.formError} />
    </form>
  );
}
