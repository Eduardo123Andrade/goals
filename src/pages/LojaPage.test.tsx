import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { db } from "../../test/fake-api";
import { renderPage } from "../../test/render";
import { LojaPage } from "./LojaPage";

describe("LojaPage", () => {
  it("cria recompensa e lista por custo", async () => {
    db.rewards.push({ id: "r-a", name: "Livro", cost: 3000, icon: "🎁", active: true });
    const user = userEvent.setup();
    renderPage(<LojaPage />);

    await user.click(await screen.findByRole("button", { name: "Nova recompensa" }));
    await user.type(screen.getByLabelText("Nome da recompensa"), "Café especial");
    await user.type(screen.getByLabelText("Custo (pontos)"), "300");
    await user.click(screen.getByRole("button", { name: "Criar recompensa" }));

    await screen.findByText("Café especial");
    const itens = screen.getAllByRole("listitem").map((li) => li.querySelector("strong")?.textContent);
    expect(itens).toEqual(["Café especial", "Livro"]);
    expect(screen.getByText("3.000 pontos")).toBeInTheDocument();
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

  it("oculta e exclui recompensa", async () => {
    db.rewards.push({ id: "r-a", name: "Cinema", cost: 800, icon: null, active: true });
    const user = userEvent.setup();
    renderPage(<LojaPage />);

    await user.click(await screen.findByRole("button", { name: "Ocultar" }));
    expect(await screen.findByText("800 pontos · oculta")).toBeInTheDocument();

    await user.click(screen.getByText("Excluir"));
    await user.click(screen.getByRole("button", { name: "Confirmar exclusão" }));
    expect(await screen.findByText(/Cadastre recompensas/)).toBeInTheDocument();
  });
});
