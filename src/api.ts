export type Health = {
  ok: boolean;
  environment: string;
  db: { now: string | null };
};

export async function fetchHealth(): Promise<Health> {
  const res = await fetch("/api/health");
  if (!res.ok) throw new Error(`API respondeu ${res.status}`);
  return res.json();
}
