import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Goal } from "../../shared/schemas";
import { db } from "../../test/fake-api";
import { renderPage } from "../../test/render";
import { PlanejarPage } from "./PlanejarPage";
import { RegistrarRoutes } from "./RegistrarPage";

const goal = (over: Partial<Goal> & Pick<Goal, "id" | "name">): Goal => ({
  groupId: "g-1",
  target: 14,
  unit: "leituras",
  mode: "count",
  pointsPerUnit: 10,
  completionBonus: 0,
  startDate: null,
  dueDate: null,
  earlyBonus: 0,
  lockAfterDue: false,
  sort: 0,
  ...over,
});

function seed() {
  db.cycles.push({ id: "c-1", name: "Saúde", startDate: "2027-01-01", endDate: "2027-03-31", status: "active" });
  db.groups.push({ id: "g-1", cycleId: "c-1", name: "Leitura", weight: 10, icon: "📚", sort: 0 });
  db.goals.push(
    goal({ id: "leitura", name: "Semana 3", startDate: "2027-01-15", dueDate: "2027-01-21", lockAfterDue: true }),
    goal({ id: "corda", name: "Corda", target: 4, unit: "treinos", sort: 1 }),
    // Não aparecem: semana vencida, semana futura, meta concluída.
    goal({ id: "velha", name: "Semana 2", startDate: "2027-01-08", dueDate: "2027-01-14", lockAfterDue: true }),
    goal({ id: "futura", name: "Semana 4", startDate: "2027-01-22", dueDate: "2027-01-28", lockAfterDue: true }),
    goal({ id: "feita", name: "Feita", target: 1 }),
  );
  db.logs.push({
    id: "l-0",
    goalId: "feita",
    date: "2027-01-02",
    kind: "progress",
    amount: 1,
    position: null,
    points: 10,
    note: null,
    createdAt: 1,
  });
}

const renderPlanner = (route = "/planejar") => renderPage(<PlanejarPage />, { path: "/planejar", route });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2027, 0, 15, 10, 0));
});
afterEach(() => vi.useRealTimers());

describe("Planejar o dia", () => {
  it("lista só as metas que aceitam registro no dia e salva o plano", async () => {
    seed();
    const user = userEvent.setup();
    renderPlanner();
    const form = await screen.findByRole("form", { name: "Plano do dia" });
    await within(form).findByText(/Semana 3/);
    expect(within(form).queryByText(/Semana 2/)).not.toBeInTheDocument();
    expect(within(form).queryByText(/Semana 4/)).not.toBeInTheDocument();
    expect(within(form).queryByText(/Feita/)).not.toBeInTheDocument();

    await user.click(within(form).getByRole("checkbox", { name: /Semana 3/ }));
    await user.click(within(form).getByRole("checkbox", { name: /Corda/ }));
    const amount = within(form).getByLabelText("Semana 3: quantidade no dia");
    await user.clear(amount);
    await user.type(amount, "2");
    await user.click(within(form).getByRole("button", { name: "Salvar plano" }));

    expect(await screen.findByText("Plano salvo com 2 metas · +20 ao cumprir tudo.")).toBeInTheDocument();
    expect(db.plans).toEqual([
      expect.objectContaining({
        date: "2027-01-15",
        items: [
          { goalId: "leitura", amount: 2 },
          { goalId: "corda", amount: 1 },
        ],
      }),
    ]);
  });

  it("sem meta escolhida não salva", async () => {
    seed();
    const user = userEvent.setup();
    renderPlanner();
    await user.click(await screen.findByRole("button", { name: "Salvar plano" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Escolha ao menos uma meta");
  });

  it("plano travado mostra o andamento", async () => {
    seed();
    db.plans.push({
      date: "2027-01-15",
      bonus: 20,
      awarded: 0,
      locked: true,
      items: [
        { goalId: "leitura", amount: 2 },
        { goalId: "corda", amount: 1 },
      ],
    });
    db.logs.push({
      id: "l-1",
      goalId: "corda",
      date: "2027-01-15",
      kind: "progress",
      amount: 1,
      position: null,
      points: 10,
      note: null,
      createdAt: 2,
    });
    renderPlanner();
    expect(await screen.findByText("1 de 2 itens · +20 ao cumprir tudo")).toBeInTheDocument();
    expect(screen.getByText("Travado")).toBeInTheDocument();
    expect(screen.getByText("0 / 2 leituras")).toBeInTheDocument();
    expect(screen.queryByRole("form", { name: "Plano do dia" })).not.toBeInTheDocument();
  });

  it("muda o valor do bônus", async () => {
    seed();
    const user = userEvent.setup();
    renderPlanner();
    const input = await screen.findByLabelText("Bônus por dia cumprido");
    await user.clear(input);
    await user.type(input, "35");
    await user.click(screen.getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(db.dailyPlanBonus).toBe(35));
  });
});

describe("Plano do dia na tela Registrar", () => {
  it("mostra o andamento e avisa quando o plano é cumprido", async () => {
    seed();
    db.plans.push({
      date: "2027-01-15",
      bonus: 20,
      awarded: 0,
      locked: false,
      items: [{ goalId: "corda", amount: 1 }],
    });
    const user = userEvent.setup();
    renderPage(<RegistrarRoutes />, { path: "/registrar/*", route: "/registrar" });
    expect(await screen.findByText(/Plano do dia: 0 de 1 item · \+20 ao cumprir tudo/)).toBeInTheDocument();

    await user.click(screen.getByRole("link", { name: "Leitura" }));
    const corda = await screen.findByRole("article", { name: "Corda" });
    await user.click(within(corda).getByRole("button", { name: "+1" }));
    expect(await screen.findByText(/Plano do dia cumprido! \+20/)).toBeInTheDocument();
    expect(db.plans[0]).toMatchObject({ awarded: 20, locked: true });
  });

  it("sem plano, oferece planejar", async () => {
    seed();
    renderPage(<RegistrarRoutes />, { path: "/registrar/*", route: "/registrar" });
    expect(await screen.findByRole("link", { name: "Planejar o dia" })).toHaveAttribute(
      "href",
      "/planejar?data=2027-01-15",
    );
  });
});
