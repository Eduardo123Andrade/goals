import { fireEvent, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "../../test/fake-api";
import { renderPage } from "../../test/render";
import { RegistrarPage } from "./RegistrarPage";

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
      sort: 1,
    },
  );
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2027, 0, 15, 10, 0));
});
afterEach(() => vi.useRealTimers());

describe("RegistrarPage", () => {
  it("sem ciclo ativo, orienta a criar um", async () => {
    renderPage(<RegistrarPage />);
    expect(await screen.findByText(/Nenhum ciclo ativo/)).toBeInTheDocument();
  });

  it("usa a data de hoje e registra +1 com pontos", async () => {
    seed();
    const user = userEvent.setup();
    renderPage(<RegistrarPage />);

    expect(await screen.findByLabelText("Data")).toHaveValue("2027-01-15");
    const aulas = screen.getByRole("article", { name: "Aulas" });
    await user.click(within(aulas).getByRole("button", { name: "+1" }));

    expect(await screen.findByText("Aulas: +15 pontos.")).toBeInTheDocument();
    expect(await within(aulas).findByText("1 / 3 aulas")).toBeInTheDocument();
    expect(db.logs[0]).toMatchObject({ goalId: "aulas", date: "2027-01-15", amount: 1 });
    expect(await screen.findByText("Aulas: +1 aulas")).toBeInTheDocument();
  });

  it("concluir a meta mostra o bônus; desfazer estorna", async () => {
    seed();
    const user = userEvent.setup();
    renderPage(<RegistrarPage />);
    const aulas = await screen.findByRole("article", { name: "Aulas" });

    await user.type(within(aulas).getByLabelText("Aulas: quantidade"), "3");
    await user.click(within(aulas).getByRole("button", { name: "Registrar" }));
    expect(await screen.findByText(/Meta concluída! \+250 de bônus/)).toBeInTheDocument();
    expect(await within(aulas).findByText("Concluída")).toBeInTheDocument();

    const row = (await screen.findByText("Aulas: +3 aulas")).closest("li") as HTMLElement;
    await user.click(within(row).getByRole("button", { name: "Desfazer" }));
    expect(await screen.findByText("Registro desfeito (bônus estornado).")).toBeInTheDocument();
    expect(db.logs).toHaveLength(0);
  });

  it("meta de posição envia a página atual e mostra erro da API", async () => {
    seed();
    const user = userEvent.setup();
    renderPage(<RegistrarPage />);
    const livro = await screen.findByRole("article", { name: "Livro" });
    expect(within(livro).queryByRole("button", { name: "+1" })).not.toBeInTheDocument();

    const input = within(livro).getByLabelText("Livro: onde você parou");
    await user.type(input, "40");
    await user.click(within(livro).getByRole("button", { name: "Registrar" }));
    expect(await screen.findByText("Livro: +80 pontos.")).toBeInTheDocument();
    expect(await screen.findByText("Livro: até 40 páginas (+40)")).toBeInTheDocument();

    await user.type(within(livro).getByLabelText("Livro: onde você parou"), "30");
    await user.click(within(livro).getByRole("button", { name: "Registrar" }));
    expect(await within(livro).findByRole("alert")).toHaveTextContent("maior que a atual (40)");
  });

  it("trocar a data registra no dia escolhido", async () => {
    seed();
    const user = userEvent.setup();
    renderPage(<RegistrarPage />);
    const dateInput = await screen.findByLabelText("Data");
    fireEvent.change(dateInput, { target: { value: "2027-01-10" } });
    await user.click(within(screen.getByRole("article", { name: "Aulas" })).getByRole("button", { name: "+5" }));
    await screen.findByText(/Aulas: \+75 pontos/);
    expect(db.logs[0]?.date).toBe("2027-01-10");
    expect(screen.getByRole("heading", { name: /Registros de 10 de jan/ })).toBeInTheDocument();
  });
});
