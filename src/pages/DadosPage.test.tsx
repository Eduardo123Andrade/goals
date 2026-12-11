import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse, http } from "msw";
import { describe, expect, it } from "vitest";
import { type Backup, backupSchema } from "../../shared/backup";
import { server } from "../../test/fake-api";
import { renderPage } from "../../test/render";
import { DadosPage } from "./DadosPage";

const backup: Backup = {
  format: "metas-backup",
  version: 1,
  exportedAt: "2027-01-05T10:00:00.000Z",
  cycles: [
    {
      name: "Q1",
      startDate: "2027-01-01",
      endDate: "2027-03-31",
      status: "active",
      groups: [
        {
          name: "G",
          weight: 1,
          icon: null,
          sort: 0,
          goals: [
            {
              name: "M",
              target: 10,
              unit: "u",
              mode: "count",
              pointsPerUnit: 1,
              completionBonus: 0,
              sort: 0,
              logs: [
                {
                  date: "2027-01-02",
                  kind: "progress",
                  amount: 2,
                  position: null,
                  points: 2,
                  note: null,
                  createdAt: 1,
                },
              ],
            },
          ],
        },
      ],
    },
  ],
  rewards: [],
  redemptions: [],
};

const file = (content: string) => new File([content], "backup.json", { type: "application/json" });

describe("DadosPage", () => {
  it("mostra o resumo do arquivo e só importa após confirmar", async () => {
    let recebido: unknown = null;
    server.use(
      http.post("/api/data/import", async ({ request }) => {
        recebido = await request.json();
        return HttpResponse.json({ cycles: 1, goals: 1, logs: 1, rewards: 0, redemptions: 0 });
      }),
    );
    const user = userEvent.setup();
    renderPage(<DadosPage />);

    await user.upload(screen.getByLabelText("Escolher arquivo"), file(JSON.stringify(backup)));
    expect(await screen.findByText(/1 ciclo\(s\), 1 meta\(s\), 1 registro\(s\), 0 recompensa/)).toBeInTheDocument();
    expect(recebido).toBeNull();

    await user.click(screen.getByText("Importar e substituir"));
    await user.click(screen.getByRole("button", { name: "Sim, substituir meus dados" }));
    expect(await screen.findByText(/^Importado: 1 ciclo/)).toBeInTheDocument();
    // Envia o arquivo já normalizado: campos novos (prazo, bônus antecipado) recebem o padrão.
    expect(recebido).toEqual(backupSchema.parse(backup));
  });

  it("recusa arquivo que não é backup do app", async () => {
    const user = userEvent.setup();
    renderPage(<DadosPage />);
    await user.upload(screen.getByLabelText("Escolher arquivo"), file('{"format":"outro"}'));
    expect(await screen.findByRole("alert")).toHaveTextContent("Arquivo inválido");

    await user.upload(screen.getByLabelText("Escolher arquivo"), file("não é json"));
    expect(await screen.findByRole("alert")).toHaveTextContent("não é um JSON válido");
    expect(screen.queryByText("Importar e substituir")).not.toBeInTheDocument();
  });

  it("mostra o erro da API na importação", async () => {
    server.use(
      http.post("/api/data/import", () =>
        HttpResponse.json({ error: { code: "validation", message: "Dados inválidos" } }, { status: 400 }),
      ),
    );
    const user = userEvent.setup();
    renderPage(<DadosPage />);
    await user.upload(screen.getByLabelText("Escolher arquivo"), file(JSON.stringify(backup)));
    await user.click(await screen.findByText("Importar e substituir"));
    await user.click(screen.getByRole("button", { name: "Sim, substituir meus dados" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Dados inválidos");
  });
});
