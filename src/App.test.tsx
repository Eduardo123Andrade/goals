import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AppRoutes } from "./App";

type Session = { user: { name: string; image: string | null } } | null;

const state = vi.hoisted(() => ({ session: null as Session, isPending: false }));
const signInWithGoogle = vi.hoisted(() => vi.fn());

vi.mock("./lib/auth-client", () => ({
  authClient: { useSession: () => ({ data: state.session, isPending: state.isPending }) },
  signInWithGoogle,
  signOut: vi.fn(),
}));

function renderAt(path: string) {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={[path]}>
        <AppRoutes />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  state.session = null;
  state.isPending = false;
  signInWithGoogle.mockReset();
});

describe("rotas protegidas", () => {
  it("sem sessão, redireciona para o login", () => {
    renderAt("/");
    expect(screen.getByRole("button", { name: "Entrar com Google" })).toBeInTheDocument();
  });

  it("com sessão, mostra o painel e o nome do usuário", async () => {
    state.session = { user: { name: "Ana Souza", image: null } };
    renderAt("/");
    expect(screen.getByText("Ana Souza")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Sair" })).toBeInTheDocument();
    expect(await screen.findByRole("heading", { name: "Painel" })).toBeInTheDocument();
  });

  it("enquanto carrega a sessão, não redireciona", () => {
    state.isPending = true;
    renderAt("/");
    expect(screen.getByText("Carregando…")).toBeInTheDocument();
  });

  it("logado, /login volta para o início", async () => {
    state.session = { user: { name: "Ana", image: null } };
    renderAt("/login");
    expect(await screen.findByRole("heading", { name: "Painel" })).toBeInTheDocument();
  });
});

describe("login", () => {
  it("botão inicia o login com Google", async () => {
    signInWithGoogle.mockReturnValue(new Promise(() => {}));
    renderAt("/login");
    await userEvent.click(screen.getByRole("button", { name: "Entrar com Google" }));
    expect(signInWithGoogle).toHaveBeenCalledOnce();
    expect(screen.getByRole("button", { name: "Redirecionando…" })).toBeDisabled();
  });

  it("mostra erro se o login falhar", async () => {
    signInWithGoogle.mockResolvedValue({ error: { message: "Falhou" } });
    renderAt("/login");
    await userEvent.click(screen.getByRole("button", { name: "Entrar com Google" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Falhou");
  });
});
