# Plano — App de Metas

App web para acompanhar metas pessoais com dashboards de progresso e um sistema de **pontos trocáveis por recompensas**. Inspirado na planilha original (nov–dez/2025), que serve só de referência: o app começa sem dados.

## Decisões

| Tema | Decisão |
|---|---|
| Plataforma | Web app; **primeiro roda local**, publicação fica para depois |
| Execução local | `npm run dev` → Vite + plugin do Cloudflare (workerd) com D1 local (SQLite em `.wrangler/`), sem conta Cloudflare (o login com Google precisa de internet). Local é só ambiente de dev. |
| Produção (talvez, futuro) | Cloudflare: mesmo código, `wrangler deploy` com D1 remoto |
| Arquitetura | Serverless (Cloudflare Workers); sem estado em memória entre requisições |
| Usuários | Várias pessoas com login desde a v1, cada uma com metas e pontos próprios |
| Front-end | React + Vite + TypeScript |
| Gamificação | Só pontos e recompensas (sem níveis nem sequência de dias) |
| Dados da planilha | Não importar; `seed.js` vira apenas referência |

## Stack

- **Front:** React, Vite, TypeScript, React Router, TanStack Query, Recharts (gráficos)
- **API:** Hono rodando no mesmo Worker, validação com Zod
- **Banco:** Cloudflare D1 + Drizzle ORM (schema e migrations)
- **Login:** Better Auth só com **Google** (OAuth), sessões no D1. Sem senha própria → sem hash pesado (cabe no limite de CPU do plano gratuito) e sem recuperação de senha por e-mail
- **Deploy:** `wrangler deploy`; PWA instalável no celular
- **Lint/format:** Biome
- **Config:** `wrangler.jsonc`. `@cloudflare/vite-plugin` fixado em 1.72.x: a 2.0 (dez/2026) exige o novo `cloudflare.config.ts`, ainda não suportado pelo wrangler/plugin de testes — migrar quando o ecossistema acompanhar.

## Modelo de dados

```
users, sessions, accounts         (Better Auth)
cycles       id, user_id, name, start_date, end_date, status (ativo|encerrado)
groups       id, cycle_id, name, weight, icon, sort
goals        id, group_id, name, target, unit, mode (count|position),
             points_per_unit, completion_bonus, sort
logs         id, user_id, goal_id, date, amount, points_awarded, note, created_at
rewards      id, user_id, name, cost, icon, active
redemptions  id, user_id, reward_id, name_snapshot, cost_snapshot, created_at
```

Regras:
- **mode `count`**: o registro soma unidades (ex.: +2 aulas). **mode `position`**: o registro informa a posição atual (ex.: "estou na página 120") e a API converte para a diferença.
- `points_awarded` é gravado no momento do registro, então mudar os pontos de uma meta depois não altera o histórico.
- Ao bater o `target`, o bônus de conclusão é creditado uma única vez.
- **Saldo** = soma de `points_awarded` (+ bônus) − soma de `cost_snapshot` dos resgates. Não é permitido resgatar com saldo insuficiente.
- **Progresso geral** do ciclo = média dos grupos ponderada por `weight`; progresso do grupo = média das metas.
- Toda consulta é filtrada por `user_id` da sessão (as tabelas de domínio guardam `user_id` direto, sem depender de joins para checar dono).
- Meta de **posição**: a posição precisa avançar e não pode passar do alvo; só o registro mais recente pode ser desfeito (desfazer um do meio bagunçaria as posições seguintes). Não é possível trocar o tipo de uma meta que já tem registros.
- Registros só em ciclo **ativo** e com data dentro do período do ciclo.
- **Bloqueio por prazo** (`lock_after_due`, opcional por meta): com prazo definido, registros com data depois dele são recusados (409 `deadline_passed`); o dia do prazo ainda vale e vale a data do registro, não a de hoje. Para metas semanais (leitura, treinos); metas progressivas deixam desligado e o prazo só orienta.
- **Início da meta** (`start_date`, opcional): registros com data anterior são recusados (409 `not_started`), para não adiantar a cota da semana seguinte. Precisa ser igual ou anterior ao prazo. Na tela Registrar, metas que ainda não começaram ficam em "Próximas".
- **Plano do dia** (`day_plans` + `day_plan_items`): metas com a quantidade a fazer numa data. Cumprindo todos os itens (soma dos registros de progresso da meta naquela data), credita um **bônus fixo** (`settings.daily_plan_bonus`, padrão 20, copiado para o plano ao salvar) guardado em `day_plans.awarded`; desfazer estorna. O plano só muda antes do **primeiro registro do dia** (`locked_at`), e não pode ser criado para um dia que já tem registros. Itens só de metas abertas que aceitem registro na data. O saldo soma `awarded`.
- O bônus fica numa linha própria (`kind = 'bonus'`) com índice único por meta, então o banco impede bônus duplicado mesmo em requisições simultâneas.
- **Vários ciclos ativos** por usuário (ex.: "Estudos" e "Saúde" em paralelo); o saldo de pontos é um só para todos. (Até a fase 7 era um ciclo ativo por vez.)

## Backend

Um único Worker (local via `npm run dev`) atende tudo: `/api/*` vai para o Hono, o resto são os arquivos estáticos do React. Front e API na mesma origem → sem CORS, cookie de sessão simples.

### Estrutura

```
worker/
  index.ts            entrada: monta o Hono, /api/auth/* → Better Auth
  db/schema.ts        tabelas Drizzle
  db/migrations/      SQL gerado pelo drizzle-kit, aplicado com wrangler d1 migrations
  middleware/auth.ts  lê a sessão, põe userId no contexto, 401 se não logado
  routes/             um arquivo por recurso (cycles, groups, goals, logs, rewards, redemptions, dashboard)
  services/           regras de negócio puras (pontos, progresso, ritmo) — testadas sem banco
  schemas/            validação Zod compartilhada com o front (src/shared)
```

Camadas: **rota** (valida entrada com Zod, chama serviço) → **serviço** (regras) → **Drizzle/D1**. Toda query recebe `userId` do middleware; um recurso de outro usuário responde 404.

### Endpoints

| Método | Rota | Função |
|---|---|---|
| * | `/api/auth/*` | login com Google, callback, logout, sessão (Better Auth) |
| GET/POST | `/api/cycles` | listar / criar ciclo |
| PATCH/DELETE | `/api/cycles/:id` | editar / apagar; `POST /api/cycles/:id/close` encerra |
| GET | `/api/cycles/:id/tree` | ciclo com grupos e metas (para telas de registro e gestão) |
| POST/PATCH/DELETE | `/api/groups[/:id]` | grupos (nome, peso, ícone, ordem) |
| POST/PATCH/DELETE | `/api/goals[/:id]` | metas (alvo, unidade, modo, pontos, bônus) |
| GET/POST | `/api/logs?cycleId=&date=` | listar / registrar progresso |
| DELETE | `/api/logs/:id` | desfazer registro (estorna pontos e bônus se deixar de estar concluída) |
| GET | `/api/dashboard/:cycleId` | progresso geral, por grupo/meta, série diária, ritmo necessário, saldo |
| GET/POST/PATCH/DELETE | `/api/rewards[/:id]` | recompensas |
| GET/POST | `/api/redemptions` | histórico / resgatar (checa saldo) |
| GET/PUT/DELETE | `/api/plans/:date` | plano do dia (PUT substitui os itens; recusa com 409 depois do primeiro registro) |
| GET/PATCH | `/api/settings` | configurações (valor do bônus do plano do dia) |
| GET | `/api/data/export` · POST `/api/data/import` | backup em JSON dos dados do usuário (importar substitui tudo, numa transação) |

### Regras importantes

- **Registrar** (`POST /api/logs`) roda num `db.batch` (transação do D1): calcula quantidade (em `position`, diferença para a última posição), grava `points_awarded`, e credita o bônus como um log especial se a meta acabou de ser concluída.
- **Resgatar** confere o saldo dentro do mesmo batch, para nunca ficar negativo.
- **Dashboard** é calculado no servidor numa chamada só, com consultas agregadas (`SUM ... GROUP BY`), para o painel abrir rápido.
- Erros padronizados: `{ error: { code, message, fields? } }` com 400/401/404/409.
- Datas guardadas como `YYYY-MM-DD` no fuso do usuário (o front envia a data local).

### Testes

Ver seção **Testes** abaixo.

## Telas (v1)

1. **Painel**: progresso geral do ciclo, barras por grupo e por meta, gráfico de evolução diária, ritmo necessário ("faltam X/dia até a data final"), saldo de pontos.
2. **Registrar**: cards dos grupos de todos os ciclos ativos (uma seção por ciclo; grupo 100% fechado no fim); clicar no grupo abre as metas dele com botões rápidos (+1, +5, valor livre / página atual), metas concluídas recolhidas no fim, data editável (padrão: hoje, guardada na URL) e histórico do dia do grupo com desfazer.
3. **Loja**: recompensas com custo, botão de resgatar, histórico de resgates.
4. **Metas e ciclos**: criar/editar ciclo (nome, datas), grupos (peso, ícone), metas (alvo, unidade, modo, pontos); encerrar ciclo e iniciar outro.
5. **Conta**: entrar com Google, sair.

## Fases

| # | Entrega | Pronto quando |
|---|---|---|
| 0 | Esqueleto: Vite + React + Hono no Worker, D1 e Drizzle configurados, `npm run dev` rodando | página "olá" servida pelo Worker local consultando o D1 |
| 1 | Autenticação (Better Auth) + rotas protegidas | duas contas diferentes não veem os dados uma da outra |
| 2 | CRUD de ciclos, grupos, metas e recompensas | dá para montar um ciclo igual ao da planilha pela interface |
| 3 | Registro diário + cálculo de pontos e bônus | registrar e desfazer atualiza pontos corretamente |
| 4 | Painel com gráficos e ritmo | números batem com um cálculo manual |
| 5 | Loja e resgates | saldo nunca fica negativo |
| 6 | Exportação/importação JSON por usuário (tela Dados) + `npm run db:backup` do banco local | dados sobrevivem a reinício e há backup |
| 7 (futuro) | Deploy no Cloudflare + PWA | app publicado, instalado no celular |

Cada fase só fecha com os testes dela passando no CI.

## Testes

Tudo com **Vitest** (mesma ferramenta no back e no front) + **Playwright** para ponta a ponta.

| Camada | Ferramenta | O que cobre | Onde |
|---|---|---|---|
| Regras de negócio | Vitest puro | pontos, bônus de conclusão (uma vez só, estorno ao desfazer), modo `position`, progresso ponderado, ritmo necessário, saldo | `worker/services/*.test.ts` |
| API | Vitest + `@cloudflare/vitest-plugin` | rotas reais rodando no workerd com D1 isolado por teste e migrations aplicadas: validação, 401/404/409, transações, **isolamento entre usuários** | `worker/routes/*.test.ts` |
| Front (componentes) | Vitest + Testing Library + MSW | formulários, botões de registro rápido, estados de carregando/erro, loja bloqueando resgate sem saldo | `src/**/*.test.tsx` |
| Ponta a ponta | Playwright | fluxos completos no navegador contra `npm run dev`: criar ciclo → registrar → ver painel → resgatar | `e2e/` |

### Login nos testes

O Google não entra em nenhum teste automatizado.
- **API:** helper `createTestUser()` grava usuário + sessão direto no D1 e devolve o cookie.
- **E2E:** rota `POST /api/test/login` que só existe quando `ENVIRONMENT=test` (nunca registrada em dev/prod), cria a sessão e devolve o cookie; o Playwright usa isso no `storageState`.

### Abordagem

- **TDD nas regras de negócio**: os testes de `services/` são escritos antes do código — é onde mora o risco (pontos errados, bônus duplicado, saldo negativo).
- Dados de teste via *factories* (`makeCycle`, `makeGoal`, …), sem depender de seed fixo.
- Datas controladas (`vi.setSystemTime`) para ritmo e "hoje".
- Cobertura mínima de 90% em `services/`; no resto, cobrir os fluxos, sem meta numérica.

### Scripts e CI

- `npm test` (unit + API + componentes), `npm run test:e2e`, `npm run typecheck`, `npm run lint`.
- **GitHub Actions** em cada push/PR: typecheck, lint, testes e build; E2E com Playwright num job separado.

## Login com Google — configuração

1. Google Cloud Console → criar projeto → *Google Auth Platform* → tela de consentimento (tipo Externo; em modo Teste, adicionar os e-mails das pessoas como usuários de teste).
2. Criar credencial **OAuth Client ID** (aplicação Web):
   - Origem autorizada: `http://localhost:5173`
   - URI de redirecionamento: `http://localhost:5173/api/auth/callback/google`
   - (prod, no futuro: adicionar o domínio real)
3. Colocar em `.dev.vars` (fora do git): `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL=http://localhost:5173`.
4. Testes automatizados não usam o Google: criam usuário e sessão direto no D1 de teste.

## Referência

`referencia/` guarda o protótipo anterior (`index.html`) e os dados da planilha (`seed.js`); não são usados pelo app novo.

## Em aberto

- (Só no deploy) Domínio próprio ou subdomínio `*.workers.dev`?
- As pessoas devem ver algo umas das outras (ex.: ranking) ou é tudo isolado?
