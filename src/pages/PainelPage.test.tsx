import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse, http } from "msw";
import { describe, expect, it } from "vitest";
import type { DashboardResponse } from "../../shared/dashboard";
import { db, server } from "../../test/fake-api";
import { renderPage } from "../../test/render";
import { PainelPage } from "./PainelPage";

const dashboard: DashboardResponse = {
  cycle: { id: "c-1", name: "Q1", startDate: "2027-01-01", endDate: "2027-01-10", status: "active" },
  today: "2027-01-05",
  balance: 1200,
  overall: 0.55,
  cyclePoints: 210,
  time: { total: 10, elapsed: 5, left: 6, ratio: 0.5 },
  series: [
    { date: "2027-01-01", points: 0, overall: 0, ideal: 0.1 },
    { date: "2027-01-02", points: 80, overall: 0.3, ideal: 0.2 },
  ],
  groups: [
    {
      id: "g-1",
      name: "Livros",
      icon: "📚",
      weight: 30,
      ratio: 0.4,
      goals: [
        {
          id: "m-1",
          name: "Clean Code",
          unit: "páginas",
          target: 100,
          progress: 40,
          ratio: 0.4,
          completed: false,
          remaining: 60,
          perDay: 10,
          status: "behind",
        },
      ],
    },
    {
      id: "g-2",
      name: "Inglês",
      icon: null,
      weight: 10,
      ratio: 1,
      goals: [
        {
          id: "m-2",
          name: "Aulas",
          unit: "aulas",
          target: 2,
          progress: 2,
          ratio: 1,
          completed: true,
          remaining: 0,
          perDay: null,
          status: "done",
        },
      ],
    },
  ],
};

describe("PainelPage", () => {
  it("sem ciclos, orienta a começar", async () => {
    renderPage(<PainelPage />);
    expect(await screen.findByText(/ainda não tem ciclos/)).toBeInTheDocument();
  });

  it("mostra KPIs, metas com status e ritmo, e a tabela dos gráficos", async () => {
    db.cycles.push(dashboard.cycle);
    let requested = "";
    server.use(
      http.get("/api/dashboard/:id", ({ request }) => {
        requested = request.url;
        return HttpResponse.json(dashboard);
      }),
    );
    const user = userEvent.setup();
    renderPage(<PainelPage />);

    expect(await screen.findByText("55%")).toBeInTheDocument();
    expect(requested).toMatch(/\/api\/dashboard\/c-1\?today=\d{4}-\d{2}-\d{2}$/);
    expect(screen.getByText("dia 5 de 10 · 6 restantes")).toBeInTheDocument();
    expect(screen.getByText("1.200")).toBeInTheDocument();

    const livros = screen.getByRole("article", { name: "Grupo Livros" });
    expect(within(livros).getByText(/Atrasada/)).toBeInTheDocument();
    expect(within(livros).getByText(/10 páginas\/dia/)).toBeInTheDocument();
    expect(within(screen.getByRole("article", { name: "Grupo Inglês" })).getByText(/Concluída/)).toBeInTheDocument();

    await user.click(screen.getByText("Ver dados em tabela"));
    const rows = within(screen.getByRole("table")).getAllByRole("row");
    expect(rows[2]).toHaveTextContent(/02 de jan.*30%.*20%.*80/);
  });

  it("permite trocar de ciclo quando há mais de um", async () => {
    db.cycles.push(dashboard.cycle, { ...dashboard.cycle, id: "c-0", name: "Q4", status: "closed" });
    const pedidos: string[] = [];
    server.use(
      http.get("/api/dashboard/:id", ({ params }) => {
        pedidos.push(String(params.id));
        return HttpResponse.json({
          ...dashboard,
          cycle: { ...dashboard.cycle, id: params.id, name: `Ciclo ${params.id}` },
        });
      }),
    );
    const user = userEvent.setup();
    renderPage(<PainelPage />);
    await screen.findByText(/Ciclo c-1/);
    await user.selectOptions(screen.getByLabelText("Ciclo"), "c-0");
    expect(await screen.findByText(/Ciclo c-0/)).toBeInTheDocument();
    expect(pedidos).toEqual(["c-1", "c-0"]);
  });
});
