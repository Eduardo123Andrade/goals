# Metas

App web para acompanhar metas pessoais com dashboards de progresso e pontos trocáveis por recompensas.

- Stack: React + Vite + TypeScript, Hono em Cloudflare Workers, D1 + Drizzle, login com Google (Better Auth).
- Planejamento completo em [PLANO.md](PLANO.md).
- `referencia/` contém o protótipo e os dados de exemplo da planilha original (não usados pelo app).

## Rodando local

Requer Node 22+.

```sh
npm install
npm run dev          # http://localhost:5173 (front + API em /api, D1 local em .wrangler/)
```

A partir da fase 1 (login), copie `.dev.vars.example` para `.dev.vars` e preencha as credenciais do Google.

## Scripts

| Comando | O que faz |
|---|---|
| `npm run dev` | servidor de desenvolvimento (Vite + workerd) |
| `npm test` | testes (API no runtime dos Workers + componentes React) |
| `npm run typecheck` | checagem de tipos |
| `npm run lint` / `npm run format` | Biome: checar / corrigir |
| `npm run build` | build de produção |
| `npm run db:generate` | gera migration a partir de `worker/db/schema.ts` |
| `npm run db:migrate:local` | aplica migrations no D1 local |
| `npm run cf-typegen` | regenera os tipos dos bindings após mudar o `wrangler.jsonc` |
