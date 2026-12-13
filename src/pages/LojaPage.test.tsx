import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { db } from "../../test/fake-api";
import { renderPage } from "../../test/render";
import { LojaPage } from "./LojaPage";

const reward = (id: string, name: string, cost: number, active = true) => ({ id, name, cost, icon: null, active });

describe("LojaPage — cadastro", () => {
  it("cria recompensa e lista por custo", async () => {
    db.rewards.push({ ...reward("r-a", "Livro", 3000), icon: "🎁" });
    const user = userEvent.setup();
    renderPage(<LojaPage />);

    await user.click(await screen.findByRole("button", { name: "Nova recompensa" }));
    await user.type(screen.getByLabelText("Nome da recompensa"), "Café especial");
    await user.type(screen.getByLabelText("Custo (pontos)"), "300");
    await user.click(screen.getByRole("button", { name: "Criar recompensa" }));

    await screen.findByText("Café especial");
    const nomes = within(screen.getByRole("list"))
      .getAllByRole("listitem")
      .map((li) => li.querySelector("strong")?.textContent);
    expect(nomes).toEqual(["Café especial", "Livro"]);
  });

  it("custo zero é rejeitado no cliente", async () => {
    const user = userEvent.setup();
    renderPage(<LojaPage />);
    await user.click(await screen.findByRole("button", { name: "Nova recompensa" }));
    await user.type(screen.getByLabelText("Nome da recompensa"), "Grátis");
    await user.type(screen.getByLabelText("Custo (pontos)"), "0");
    await user.click(screen.getByRole("button", { name: "Criar recompensa" }));
    expect(screen.getByLabelText("Custo (pontos)")).toHaveAccessibleDescription("Mínimo 1");
    expect(db.rewards).toHaveLength(0);
  });

  it("oculta e exclui pelo menu de gerenciar", async () => {
    db.rewards.push(reward("r-a", "Cinema", 800));
    const user = userEvent.setup();
    renderPage(<LojaPage />);

    await user.click(await screen.findByLabelText("Gerenciar Cinema"));
    await user.click(screen.getByRole("button", { name: "Ocultar" }));
    expect(await screen.findByText("800 pontos · oculta")).toBeInTheDocument();
    expect(screen.queryByText("Resgatar")).not.toBeInTheDocument();

    await user.click(screen.getByText("Excluir"));
    await user.click(screen.getByRole("button", { name: "Confirmar exclusão" }));
    expect(await screen.findByText(/Cadastre recompensas/)).toBeInTheDocument();
  });
});

describe("LojaPage — resgates", () => {
  it("mostra o saldo, quanto falta e bloqueia o que não dá para pagar", async () => {
    db.bonusPoints = 500;
    db.rewards.push(reward("r-1", "Café", 300), reward("r-2", "Jantar", 800));
    renderPage(<LojaPage />);

    expect(await screen.findByText("⭐ 500 pontos")).toBeInTheDocument();
    const jantar = screen.getByRole("listitem", { name: "Jantar" });
    expect(within(jantar).getByText("800 pontos · faltam 300")).toBeInTheDocument();
    expect(within(jantar).getByRole("button", { name: "Resgatar" })).toBeDisabled();
    expect(within(jantar).getByRole("progressbar")).toHaveAttribute("aria-valuetext", "63%");
  });

  it("resgata em dois cliques, desconta o saldo e entra no histórico; desfazer devolve", async () => {
    db.bonusPoints = 500;
    db.rewards.push(reward("r-1", "Café", 300));
    const user = userEvent.setup();
    renderPage(<LojaPage />);

    const cafe = await screen.findByRole("listitem", { name: "Café" });
    await user.click(within(cafe).getByText("Resgatar"));
    await user.click(within(cafe).getByRole("button", { name: "Gastar 300 pontos" }));

    expect(await screen.findByText("🎉 Café resgatada! Aproveite.")).toBeInTheDocument();
    expect(await screen.findByText("⭐ 200 pontos")).toBeInTheDocument();
    const historico = screen.getByRole("heading", { name: "Resgates" }).parentElement as HTMLElement;
    expect(within(historico).getByText("−300 pts")).toBeInTheDocument();

    await user.click(within(historico).getByText("Desfazer"));
    await user.click(within(historico).getByRole("button", { name: "Devolver os pontos" }));
    expect(await screen.findByText("Resgate desfeito: Café.")).toBeInTheDocument();
    expect(await screen.findByText("⭐ 500 pontos")).toBeInTheDocument();
    expect(db.redemptions).toHaveLength(0);
  });
});
