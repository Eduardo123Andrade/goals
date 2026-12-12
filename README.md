# Metas

App web para acompanhar metas pessoais com dashboards de progresso e pontos trocáveis por recompensas.

- Stack: React + Vite + TypeScript, Hono em Cloudflare Workers, D1 + Drizzle, login com Google (Better Auth).
- Planejamento completo em [PLANO.md](PLANO.md).
- `referencia/` contém o protótipo e os dados de exemplo da planilha original (não usados pelo app).

## Arquitetura

Frontend e backend ficam no mesmo projeto e no mesmo deploy, servidos pelo mesmo domínio. Mas existe um servidor: o **Cloudflare Worker**. O Hono e o acesso ao D1 rodam nele, nunca no navegador.

```
Navegador (React)                 Cloudflare (edge)
┌──────────────┐   fetch /api/*   ┌────────────────────────────┐
│ src/         │ ───────────────► │ Worker (worker/index.ts)   │
│ React + Vite │ ◄─────────────── │  Hono → rotas → Drizzle ───┼──► D1 (SQLite)
└──────────────┘      JSON        │                            │
       ▲                          │ Assets estáticos (dist/)   │
       └──── HTML/JS/CSS ─────────┤  index.html, JS, CSS       │
                                  └────────────────────────────┘
```

- **Frontend (`src/`)**: React no navegador. Não sabe que o D1 existe; só chama `fetch('/api/...')` (`src/lib/api.ts`).
- **Backend (`worker/`)**: Worker com **Hono** (`worker/app.ts`) servindo as rotas da API (`/cycles`, `/groups`, `/goals`, `/logs`, `/points`, `/rewards`, `/redemptions`, `/dashboard`…), login com Google no servidor (`worker/auth.ts`, sessão no banco) e **Drizzle** para falar com o D1 pelo binding `DB`.
- **D1**: SQLite gerenciado pela Cloudflare. Só o Worker acessa, pelo binding; não tem URL pública. As rotas filtram tudo por `user_id` da sessão, então cada usuário só vê os próprios dados.

**Roteamento** (`wrangler.jsonc`): `/api/*` vai primeiro para o Worker (`run_worker_first`); o resto (`/`, `/registrar`…) é servido como arquivo estático do build do React, com fallback de SPA para o `index.html`.

**Em desenvolvimento**: o `@cloudflare/vite-plugin` (`vite.config.ts`) roda o Worker dentro do processo do Vite, no runtime da Cloudflare (workerd), com o D1 **local** em `.wrangler/`. Parece uma coisa só, mas são dois ambientes: o React no navegador e o Worker no processo do Vite.

## Rodando local

Requer Node 22+.

```sh
npm install
npm run dev          # http://localhost:5173 (front + API em /api, D1 local em .wrangler/)
```

### Login com Google

1. Crie um OAuth Client ID (aplicação Web) no Google Cloud Console — passo a passo em [PLANO.md](PLANO.md#login-com-google--configuração).
   - Origem autorizada: `http://localhost:5173`
   - Redirecionamento: `http://localhost:5173/api/auth/callback/google`
2. `cp .dev.vars.example .dev.vars` e preencha `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` e `BETTER_AUTH_SECRET` (`openssl rand -hex 32`).
3. `npm run db:migrate:local` para criar as tabelas no D1 local.

## Backup

- **Pelo app** (por usuário): tela **Dados** → "Baixar backup" gera um JSON; "Importar" restaura um JSON exportado, substituindo os dados atuais do usuário.
- **Banco local inteiro**: `npm run db:backup` grava um dump SQL em `backups/` (fora do git). Os dados ficam em `.wrangler/` e sobrevivem a reinícios; apagar essa pasta apaga o banco local.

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
| `npm run db:backup` | dump SQL do D1 local em `backups/` |
| `npm run cf-typegen` | regenera os tipos dos bindings após mudar o `wrangler.jsonc` |
