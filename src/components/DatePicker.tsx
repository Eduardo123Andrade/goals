import { useSearchParams } from "react-router";
import { clampDate, todayLocal } from "../lib/date";

/**
 * Data escolhida para registrar, guardada na URL (`?data=AAAA-MM-DD`) para não se perder
 * ao entrar num grupo e voltar. Sem data na URL, usa hoje limitado ao período.
 */
export function useEntryDate(min: string, max: string) {
  const [params, setParams] = useSearchParams();
  const raw = params.get("data");
  const date = clampDate(raw && /^\d{4}-\d{2}-\d{2}$/.test(raw) ? raw : todayLocal(), min, max);
  const setDate = (value: string) => setParams({ data: value }, { replace: true });
  return [date, setDate] as const;
}

export function DatePicker({
  date,
  min,
  max,
  onChange,
}: {
  date: string;
  min: string;
  max: string;
  onChange: (d: string) => void;
}) {
  return (
    <label className="date-picker">
      Data{" "}
      <input
        type="date"
        value={date}
        min={min}
        max={max}
        onChange={(e) => e.target.value && onChange(e.target.value)}
      />
    </label>
  );
}
