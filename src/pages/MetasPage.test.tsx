import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Route, Routes } from "react-router";
import { describe, expect, it } from "vitest";
import { db } from "../../test/fake-api";
import { renderPage } from "../../test/render";
import { CyclePage } from "./CyclePage";
import { MetasPage } from "./MetasPage";

function renderMetas() {
  return renderPage(
    <Routes>
      <Route path="/metas" element={<MetasPage />} />
      <Route path="/metas/:cycleId" element={<CyclePage />} />
    </Routes>,
    { path: "/*", route: "/metas" },
  );
}

describe("MetasPage", () => {
  it("sem ciclos, mostra o formulário e cria o primeiro ciclo", async () => {
    const user = userEvent.setup();
    renderMetas();
    expect(await screen.findByText(/Nenhum ciclo ainda/)).toBeInTheDocument();

    await user.type(screen.getByLabelText("Nome do ciclo"), "Q1 2027");
    await user.type(screen.getByLabelText("Início"), "2027-01-01");
    await user.type(screen.getByLabelText("Fim"), "2027-03-31");
    await user.click(screen.getByRole("button", { name: "Criar ciclo" }));

    // Vai para o detalhe do ciclo criado.
    expect(await screen.findByRole("heading", { name: /Q1 2027/ })).toBeInTheDocument();
    expect(db.cycles).toHaveLength(1);
  });

  it("valida no cliente antes de enviar", async () => {
    const user = userEvent.setup();
    renderMetas();
    await screen.findByText(/Nenhum ciclo ainda/);
    await user.type(screen.getByLabelText("Início"), "2027-02-01");
    await user.type(screen.getByLabelText("Fim"), "2027-01-01");
    await user.click(screen.getByRole("button", { name: "Criar ciclo" }));

    expect(screen.getByLabelText("Nome do ciclo")).toHaveAccessibleDescription("Obrigatório");
    expect(screen.getByLabelText("Fim")).toHaveAccessibleDescription(/posterior à inicial/);
    expect(db.cycles).toHaveLength(0);
  });

  it("mostra o erro da API quando já existe ciclo ativo", async () => {
    db.cycles.push({ id: "c-x", name: "Atual", startDate: "2027-01-01", endDate: "2027-02-01", status: "active" });
    const user = userEvent.setup();
    renderMetas();
    const item = await screen.findByText("Atual");
    expect(within(item.closest("li") as HTMLElement).getByText("Ativo")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Novo ciclo" }));
    await user.type(screen.getByLabelText("Nome do ciclo"), "Outro");
    await user.type(screen.getByLabelText("Início"), "2027-03-01");
    await user.type(screen.getByLabelText("Fim"), "2027-04-01");
    await user.click(screen.getByRole("button", { name: "Criar ciclo" }));

    expect(await screen.findByRole("alert")).toHaveTextContent('Já existe um ciclo ativo ("Atual")');
  });
});

describe("CyclePage", () => {
  it("adiciona grupo e meta, e mostra a participação do peso", async () => {
    db.cycles.push({ id: "c-1", name: "Q1", startDate: "2027-01-01", endDate: "2027-03-31", status: "active" });
    db.groups.push({ id: "g-0", cycleId: "c-1", name: "Inglês", weight: 10, icon: null, sort: 0 });
    const user = userEvent.setup();
    renderPage(<CyclePage />, { path: "/metas/:cycleId", route: "/metas/c-1" });

    await user.click(await screen.findByRole("button", { name: "Adicionar grupo" }));
    await user.type(screen.getByLabelText("Nome do grupo"), "Livros");
    await user.clear(screen.getByLabelText("Peso"));
    await user.type(screen.getByLabelText("Peso"), "30");
    await user.type(screen.getByLabelText("Ícone"), "📚");
    await user.click(screen.getByRole("button", { name: "Criar grupo" }));

    const livros = await screen.findByRole("article", { name: "Grupo Livros" });
    expect(within(livros).getByText("peso 30 · 75% do total")).toBeInTheDocument();
    expect(screen.getByText("peso 10 · 25% do total")).toBeInTheDocument();

    await user.click(within(livros).getByRole("button", { name: "+ Meta" }));
    await user.type(within(livros).getByLabelText("Nome da meta"), "Clean Code");
    await user.type(within(livros).getByLabelText("Alvo"), "464");
    await user.type(within(livros).getByLabelText("Unidade"), "páginas");
    await user.selectOptions(within(livros).getByLabelText("Tipo de registro"), "position");
    await user.clear(within(livros).getByLabelText("Pontos por unidade"));
    await user.type(within(livros).getByLabelText("Pontos por unidade"), "2");
    await user.clear(within(livros).getByLabelText("Bônus ao concluir"));
    await user.type(within(livros).getByLabelText("Bônus ao concluir"), "250");
    await user.click(within(livros).getByRole("button", { name: "Criar meta" }));

    expect(await within(livros).findByText("Clean Code")).toBeInTheDocument();
    expect(within(livros).getByText(/464 páginas · Posição .* · 2 pts\/páginas · bônus 250/)).toBeInTheDocument();
    expect(db.goals[0]).toMatchObject({ groupId: "g-1", target: 464, mode: "position", completionBonus: 250 });
  });

  it("meta sem alvo não é enviada", async () => {
    db.cycles.push({ id: "c-1", name: "Q1", startDate: "2027-01-01", endDate: "2027-03-31", status: "active" });
    db.groups.push({ id: "g-0", cycleId: "c-1", name: "Inglês", weight: 10, icon: null, sort: 0 });
    const user = userEvent.setup();
    renderPage(<CyclePage />, { path: "/metas/:cycleId", route: "/metas/c-1" });

    await user.click(await screen.findByRole("button", { name: "+ Meta" }));
    await user.type(screen.getByLabelText("Nome da meta"), "Aulas");
    await user.click(screen.getByRole("button", { name: "Criar meta" }));
    expect(screen.getByLabelText("Alvo")).toHaveAccessibleDescription("Número inválido");
    expect(screen.getByLabelText("Unidade")).toHaveAccessibleDescription("Obrigatório");
    expect(db.goals).toHaveLength(0);
  });

  it("encerra o ciclo", async () => {
    db.cycles.push({ id: "c-1", name: "Q1", startDate: "2027-01-01", endDate: "2027-03-31", status: "active" });
    const user = userEvent.setup();
    renderPage(<CyclePage />, { path: "/metas/:cycleId", route: "/metas/c-1" });
    await user.click(await screen.findByRole("button", { name: "Encerrar ciclo" }));
    expect(await screen.findByRole("button", { name: "Reabrir ciclo" })).toBeInTheDocument();
    expect(screen.getByText("Encerrado")).toBeInTheDocument();
  });

  it("ciclo inexistente mostra erro", async () => {
    renderPage(<CyclePage />, { path: "/metas/:cycleId", route: "/metas/nao-existe" });
    expect(await screen.findByRole("alert")).toHaveTextContent("Não encontrado");
  });
});
