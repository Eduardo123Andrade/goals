import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "../../test/fake-api";
import { renderPage } from "../../test/render";
import { RegistrarRoutes } from "./RegistrarPage";

function seed() {
  db.cycles.push({ id: "c-1", name: "Q1", startDate: "2027-01-01", endDate: "2027-03-31", status: "active" });
  db.groups.push({ id: "g-1", cycleId: "c-1", name: "Estudos", weight: 10, icon: "🎓", sort: 0 });
  db.goals.push(
    {
      id: "aulas",
      groupId: "g-1",
      name: "Aulas",
      target: 3,
      unit: "aulas",
      mode: "count",
      pointsPerUnit: 15,
      completionBonus: 250,
      dueDate: null,
      earlyBonus: 0,
      lockAfterDue: false,
      startDate: null,
      sort: 0,
    },
    {
      id: "livro",
      groupId: "g-1",
      name: "Livro",
      target: 100,
      unit: "páginas",
      mode: "position",
      pointsPerUnit: 2,
      completionBonus: 0,
      dueDate: null,
      earlyBonus: 0,
      lockAfterDue: false,
      startDate: null,
      sort: 1,
    },
  );
}

const corda = {
  id: "corda",
  groupId: "g-2",
  name: "Pular corda",
  target: 12,
  unit: "treinos",
  mode: "count" as const,
  pointsPerUnit: 20,
  completionBonus: 0,
  dueDate: null,
  earlyBonus: 0,
  lockAfterDue: false,
  startDate: null,
  sort: 0,
};

const renderAt = (route: string) => renderPage(<RegistrarRoutes />, { path: "/registrar/*", route });
const openGroup = (date?: string) => renderAt(`/registrar/c-1/g-1${date ? `?data=${date}` : ""}`);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2027, 0, 15, 10, 0));
});
afterEach(() => vi.useRealTimers());

describe("Registrar — visão geral", () => {
  it("sem ciclo ativo, orienta a criar um", async () => {
    renderAt("/registrar");
    expect(await screen.findByText(/Nenhum ciclo ativo/)).toBeInTheDocument();
  });

  it("mostra um card por grupo com progresso e próximo prazo; concluídos fechados no fim", async () => {
    seed();
    Object.assign(db.goals[0] ?? {}, { dueDate: "2027-01-20" });
    db.groups.push({ id: "g-2", cycleId: "c-1", name: "Saúde", weight: 10, icon: null, sort: 1 });
    db.groups.push({ id: "g-3", cycleId: "c-1", name: "Leitura", weight: 10, icon: null, sort: 2 });
    db.goals.push(corda, { ...corda, id: "feito", groupId: "g-1", name: "Feito", target: 1, sort: 2 });
    db.goals.push({ ...corda, id: "lido", groupId: "g-3", name: "Lido", target: 1 });
    db.logs.push(
      {
        id: "l-1",
        goalId: "feito",
        date: "2027-01-02",
        kind: "progress",
        amount: 1,
        position: null,
        points: 20,
        note: null,
        createdAt: 1,
      },
      {
        id: "l-2",
        goalId: "lido",
        date: "2027-01-02",
        kind: "progress",
        amount: 1,
        position: null,
        points: 20,
        note: null,
        createdAt: 2,
      },
    );
    renderAt("/registrar");

    const estudos = await screen.findByRole("link", { name: "Estudos" });
    // Média das metas: 0% + 0% + 100% → 33%.
    expect(within(estudos).getByText("33% · 1 de 3 metas concluídas")).toBeInTheDocument();
    expect(within(estudos).getByText("Próximo prazo: 20 de jan. (faltam 5 dias)")).toBeInTheDocument();
    expect(within(estudos).queryByRole("article")).not.toBeInTheDocument();

    const cards = screen
      .getAllByRole("link")
      .filter((a) => a.classList.contains("group-card"))
      .map((a) => a.getAttribute("aria-label"));
    expect(cards).toEqual(["Estudos", "Saúde", "Leitura (concluído)"]);
    expect(
      within(screen.getByRole("link", { name: "Leitura (concluído)" })).getByText("✓ Concluído"),
    ).toBeInTheDocument();
  });

  it("clicar no grupo abre a tela dele mantendo a data; voltar preserva a data", async () => {
    seed();
    const user = userEvent.setup();
    renderAt("/registrar");
    fireEvent.change(await screen.findByLabelText("Data"), { target: { value: "2027-01-10" } });
    await user.click(await screen.findByRole("link", { name: "Estudos" }));

    expect(await screen.findByRole("heading", { name: /Estudos/, level: 1 })).toBeInTheDocument();
    expect(screen.getByLabelText("Data")).toHaveValue("2027-01-10");
    await user.click(within(screen.getByRole("article", { name: "Aulas" })).getByRole("button", { name: "+1" }));
    await screen.findByText("Aulas: +15 pontos.");
    expect(db.logs[0]?.date).toBe("2027-01-10");

    await user.click(screen.getByRole("link", { name: "← Voltar" }));
    expect(await screen.findByRole("link", { name: "Estudos" })).toBeInTheDocument();
    expect(screen.getByLabelText("Data")).toHaveValue("2027-01-10");
  });

  it("vários ciclos ativos: uma seção por ciclo; ciclo fora do período avisa", async () => {
    seed();
    db.cycles.push({ id: "c-2", name: "Saúde", startDate: "2027-01-10", endDate: "2027-01-31", status: "active" });
    db.groups.push({ id: "g-2", cycleId: "c-2", name: "Exercício", weight: 10, icon: null, sort: 0 });
    db.goals.push(corda);
    renderAt("/registrar");

    const saude = await screen.findByRole("region", { name: "Saúde" });
    expect(screen.getByRole("heading", { name: "Q1", level: 2 })).toBeInTheDocument();
    expect(await within(saude).findByRole("link", { name: "Exercício" })).toHaveAttribute(
      "href",
      "/registrar/c-2/g-2?data=2027-01-15",
    );

    fireEvent.change(screen.getByLabelText("Data"), { target: { value: "2027-02-10" } });
    expect(await within(saude).findByText(/Fora do período deste ciclo/)).toBeInTheDocument();
    expect(within(saude).queryByRole("link")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Estudos" })).toBeInTheDocument();
  });
});

describe("Registrar — tela do grupo", () => {
  it("usa a data de hoje e registra +1 com pontos", async () => {
    seed();
    const user = userEvent.setup();
    openGroup();

    expect(await screen.findByLabelText("Data")).toHaveValue("2027-01-15");
    expect(screen.getByText("Q1")).toBeInTheDocument();
    const aulas = await screen.findByRole("article", { name: "Aulas" });
    await user.click(within(aulas).getByRole("button", { name: "+1" }));

    expect(await screen.findByText("Aulas: +15 pontos.")).toBeInTheDocument();
    expect(await within(aulas).findByText("1 / 3 aulas")).toBeInTheDocument();
    expect(db.logs[0]).toMatchObject({ goalId: "aulas", date: "2027-01-15", amount: 1 });
    expect(await screen.findByText("Aulas: +1 aulas")).toBeInTheDocument();
  });

  it("concluir move a meta para Concluídas no fim; desfazer estorna e reabre", async () => {
    seed();
    const user = userEvent.setup();
    openGroup();
    const aulas = await screen.findByRole("article", { name: "Aulas" });

    await user.type(within(aulas).getByLabelText("Aulas: quantidade"), "3");
    await user.click(within(aulas).getByRole("button", { name: "Registrar" }));
    expect(await screen.findByText(/Meta concluída! \+250 de bônus/)).toBeInTheDocument();
    const concluidas = (await screen.findByText("Concluídas (1)")).closest("details") as HTMLElement;
    expect(concluidas).not.toHaveAttribute("open");
    expect(within(concluidas).getByRole("article", { name: "Aulas" })).toBeInTheDocument();

    const row = (await screen.findByText("Aulas: +3 aulas")).closest("li") as HTMLElement;
    await user.click(within(row).getByRole("button", { name: "Desfazer" }));
    expect(await screen.findByText("Registro desfeito (bônus estornado).")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText(/Concluídas/)).not.toBeInTheDocument());
    expect(db.logs).toHaveLength(0);
  });

  it("concluir antes do prazo mostra o bônus antecipado", async () => {
    seed();
    Object.assign(db.goals[0] ?? {}, { dueDate: "2027-01-20", earlyBonus: 40 });
    const user = userEvent.setup();
    openGroup();
    const aulas = await screen.findByRole("article", { name: "Aulas" });

    await user.type(within(aulas).getByLabelText("Aulas: quantidade"), "3");
    await user.click(within(aulas).getByRole("button", { name: "Registrar" }));
    expect(await screen.findByText(/Antes do prazo: \+40/)).toBeInTheDocument();
    expect(await screen.findByText("Aulas: bônus antes do prazo")).toBeInTheDocument();
  });

  it("mostra o prazo em relação à data escolhida e some após vencer", async () => {
    seed();
    // Hoje (fake timers) é 15/01/2027.
    Object.assign(db.goals[0] ?? {}, { dueDate: "2027-01-20", earlyBonus: 40 });
    Object.assign(db.goals[1] ?? {}, { dueDate: "2027-01-16", earlyBonus: 10 });
    openGroup();
    const aulas = await screen.findByRole("article", { name: "Aulas" });
    const livro = screen.getByRole("article", { name: "Livro" });
    expect(within(aulas).getByText("Prazo 20 de jan. · faltam 5 dias · +40 se concluir antes")).toBeInTheDocument();
    expect(within(livro).getByText("Prazo amanhã · último dia para o bônus antecipado (+10)")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Data"), { target: { value: "2027-01-16" } });
    expect(await within(livro).findByText("Prazo hoje")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Data"), { target: { value: "2027-01-17" } });
    await within(aulas).findByText(/faltam 3 dias/);
    expect(within(livro).queryByText(/Prazo/)).not.toBeInTheDocument();
  });

  it("prazo com bloqueio: depois dele a meta vai para Prazo encerrado, sem botões", async () => {
    seed();
    // Hoje (fake timers) é 15/01/2027.
    Object.assign(db.goals[0] ?? {}, { dueDate: "2027-01-14", lockAfterDue: true });
    Object.assign(db.goals[1] ?? {}, { dueDate: "2027-01-14" });
    openGroup();
    const aulas = await screen.findByRole("article", { name: "Aulas" });
    expect(within(aulas).getByText("Prazo encerrado")).toBeInTheDocument();
    expect(within(aulas).getByText(/Registros bloqueados/)).toBeInTheDocument();
    expect(within(aulas).queryByRole("button")).not.toBeInTheDocument();
    expect(screen.getByText("Prazo encerrado (1)")).toBeInTheDocument();
    // Sem bloqueio, a meta continua aberta mesmo com o prazo vencido.
    expect(
      within(screen.getByRole("article", { name: "Livro" })).getByRole("button", { name: "Registrar" }),
    ).toBeInTheDocument();

    // Voltando para o dia do prazo, ainda dá para registrar.
    fireEvent.change(screen.getByLabelText("Data"), { target: { value: "2027-01-14" } });
    // O cartão sai de "Prazo encerrado" e volta para as abertas (novo elemento).
    const reopened = await screen.findByRole("button", { name: "+1" });
    expect(reopened.closest("article")).toHaveAccessibleName("Aulas");
    expect(screen.queryByText(/Prazo encerrado/)).not.toBeInTheDocument();
  });

  it("meta que ainda não começou fica em Próximas, sem botões", async () => {
    seed();
    // Hoje (fake timers) é 15/01/2027.
    Object.assign(db.goals[0] ?? {}, { startDate: "2027-01-16", dueDate: "2027-01-22" });
    openGroup();
    const aulas = await screen.findByRole("article", { name: "Aulas" });
    expect(within(aulas).getByText("Ainda não começou")).toBeInTheDocument();
    expect(within(aulas).getByText(/Registros a partir de/)).toBeInTheDocument();
    expect(within(aulas).queryByRole("button")).not.toBeInTheDocument();
    expect(screen.getByText("Próximas (1)")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Data"), { target: { value: "2027-01-16" } });
    const plus = await screen.findByRole("button", { name: "+1" });
    expect(plus.closest("article")).toHaveAccessibleName("Aulas");
    expect(screen.queryByText(/Próximas/)).not.toBeInTheDocument();
  });

  it("meta de posição envia a página atual e mostra erro da API", async () => {
    seed();
    const user = userEvent.setup();
    openGroup();
    const livro = await screen.findByRole("article", { name: "Livro" });
    expect(within(livro).queryByRole("button", { name: "+1" })).not.toBeInTheDocument();

    await user.type(within(livro).getByLabelText("Livro: onde você parou"), "40");
    await user.click(within(livro).getByRole("button", { name: "Registrar" }));
    expect(await screen.findByText("Livro: +80 pontos.")).toBeInTheDocument();
    expect(await screen.findByText("Livro: até 40 páginas (+40)")).toBeInTheDocument();

    await user.type(within(livro).getByLabelText("Livro: onde você parou"), "30");
    await user.click(within(livro).getByRole("button", { name: "Registrar" }));
    expect(await within(livro).findByRole("alert")).toHaveTextContent("maior que a atual (40)");
  });

  it("data na URL: registra no dia escolhido e lista só os registros do grupo", async () => {
    seed();
    db.groups.push({ id: "g-2", cycleId: "c-1", name: "Saúde", weight: 10, icon: null, sort: 1 });
    db.goals.push(corda);
    db.logs.push({
      id: "l-x",
      goalId: "corda",
      date: "2027-01-10",
      kind: "progress",
      amount: 1,
      position: null,
      points: 20,
      note: null,
      createdAt: 1,
    });
    const user = userEvent.setup();
    openGroup("2027-01-10");

    expect(await screen.findByLabelText("Data")).toHaveValue("2027-01-10");
    await user.click(within(await screen.findByRole("article", { name: "Aulas" })).getByRole("button", { name: "+5" }));
    await screen.findByText(/Aulas: \+75 pontos/);
    expect(db.logs.at(-1)?.date).toBe("2027-01-10");
    expect(screen.getByRole("heading", { name: /Registros de 10 de jan/ })).toBeInTheDocument();
    expect(await screen.findByText("Aulas: +5 aulas")).toBeInTheDocument();
    expect(screen.queryByText(/Pular corda/)).not.toBeInTheDocument();
  });

  it("grupo inexistente mostra aviso e link de volta", async () => {
    seed();
    renderAt("/registrar/c-1/nao-existe");
    expect(await screen.findByText("Grupo não encontrado.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "← Voltar" })).toHaveAttribute("href", "/registrar");
  });
});
