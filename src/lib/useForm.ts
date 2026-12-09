import { type FormEvent, useState } from "react";
import type { z } from "zod";
import { ApiError, errorMessage } from "./api";

type Values = Record<string, string>;

/**
 * Estado de formulário com validação Zod no cliente e exibição dos erros
 * de campo devolvidos pela API (`error.fields`).
 */
export function useForm<V extends Values, S extends z.ZodType>(opts: {
  initial: V;
  schema: S;
  toPayload: (values: V) => unknown;
  onSubmit: (data: z.output<S>) => Promise<unknown>;
}) {
  const [values, setValues] = useState<V>(opts.initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const set = (key: keyof V) => (e: { target: { value: string } }) =>
    setValues((v) => ({ ...v, [key]: e.target.value }));

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setFormError(null);
    const parsed = opts.schema.safeParse(opts.toPayload(values));
    if (!parsed.success) {
      const fields: Record<string, string> = {};
      for (const issue of parsed.error.issues) fields[issue.path.join(".")] ??= issue.message;
      setErrors(fields);
      return;
    }
    setErrors({});
    setSubmitting(true);
    try {
      await opts.onSubmit(parsed.data);
    } catch (err) {
      if (err instanceof ApiError && Object.keys(err.fields).length) setErrors(err.fields);
      setFormError(errorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  return { values, set, errors, formError, submitting, handleSubmit };
}

/** Converte texto de input numérico; vazio vira NaN para o Zod acusar. */
export const num = (s: string) => (s.trim() === "" ? Number.NaN : Number(s));
