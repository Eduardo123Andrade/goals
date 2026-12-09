import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { App } from "./App";

afterEach(() => vi.unstubAllGlobals());

describe("App", () => {
  it("mostra o status da API quando ela responde", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValue(
          new Response(JSON.stringify({ ok: true, environment: "test", db: { now: "2026-12-09 12:00:00" } })),
        ),
    );
    render(<App />);
    expect(await screen.findByText(/API ok \(test\)/)).toBeInTheDocument();
  });

  it("mostra erro quando a API falha", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("", { status: 500 })));
    render(<App />);
    expect(await screen.findByRole("alert")).toHaveTextContent("API respondeu 500");
  });
});
