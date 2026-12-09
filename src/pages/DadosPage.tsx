import { useQueryClient } from "@tanstack/react-query";
import { type ChangeEvent, useState } from "react";
import { type Backup, backupSchema, type ImportSummary } from "../../shared/backup";
import { ConfirmAction } from "../components/Field";
import { api, errorMessage } from "../lib/api";

type Pending = { fileName: string; backup: Backup };

function describe(b: Backup) {
  const goals = b.cycles.flatMap((c) => c.groups.flatMap((g) => g.goals));
  const logs = goals.reduce((s, g) => s + g.logs.length, 0);
  return `${b.cycles.length} ciclo(s), ${goals.length} meta(s), ${logs} registro(s), ${b.rewards.length} recompensa(s), ${b.redemptions.length} resgate(s)`;
}

export function DadosPage() {
  const qc = useQueryClient();
  const [pending, setPending] = useState<Pending | null>(null);
  const [status, setStatus] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  async function handleExport() {
    setStatus(null);
    try {
      const backup = await api.get<Backup>("/data/export");
      const blob = new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `metas-${backup.exportedAt.slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      setStatus({ kind: "ok", text: `Exportado: ${describe(backup)}.` });
    } catch (err) {
      setStatus({ kind: "error", text: errorMessage(err) });
    }
  }

  async function handleFile(e: ChangeEvent<HTMLInputElement>) {
    setStatus(null);
    setPending(null);
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      const parsed = backupSchema.safeParse(JSON.parse(await file.text()));
      if (!parsed.success) {
        const issue = parsed.error.issues[0];
        setStatus({ kind: "error", text: `Arquivo inválido: ${issue?.message ?? "formato desconhecido"}` });
        return;
      }
      setPending({ fileName: file.name, backup: parsed.data });
    } catch {
      setStatus({ kind: "error", text: "Não foi possível ler o arquivo (não é um JSON válido)." });
    }
  }

  async function handleImport() {
    if (!pending) return;
    setBusy(true);
    try {
      const summary = await api.post<ImportSummary>("/data/import", pending.backup);
      await qc.invalidateQueries();
      setPending(null);
      setStatus({
        kind: "ok",
        text: `Importado: ${summary.cycles} ciclo(s), ${summary.goals} meta(s), ${summary.logs} registro(s), ${summary.rewards} recompensa(s), ${summary.redemptions} resgate(s).`,
      });
    } catch (err) {
      setStatus({ kind: "error", text: errorMessage(err) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section>
      <h1>Dados</h1>

      <p
        role={status?.kind === "error" ? "alert" : "status"}
        className={status?.kind === "error" ? "form-error" : "toast"}
      >
        {status?.text}
      </p>

      <div className="card">
        <h2>Exportar</h2>
        <p>Baixa um arquivo JSON com todos os seus ciclos, metas, registros, recompensas e resgates.</p>
        <button type="button" className="primary" onClick={handleExport}>
          Baixar backup
        </button>
      </div>

      <div className="card">
        <h2>Importar</h2>
        <p>
          Restaura um backup exportado por este app. <strong>Substitui todos os seus dados atuais</strong> pelos do
          arquivo.
        </p>
        <label className="file-input">
          Escolher arquivo
          <input type="file" accept="application/json,.json" onChange={handleFile} />
        </label>
        {pending && (
          <div className="pending-import">
            <p>
              <strong>{pending.fileName}</strong>: {describe(pending.backup)}.
            </p>
            <div className="actions">
              <ConfirmAction
                label="Importar e substituir"
                confirmLabel="Sim, substituir meus dados"
                onConfirm={handleImport}
                disabled={busy}
              />
              <button type="button" onClick={() => setPending(null)}>
                Cancelar
              </button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
