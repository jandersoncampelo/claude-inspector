# Distribuição via `npx` — Claude Inspector como CLI web

**Data:** 2026-07-30
**Status:** Aprovado (design)

## Objetivo

Permitir distribuir o Claude Inspector com `npx claude-inspector`, sem exigir
instaladores nativos nem o download do binário do Electron (~150 MB). O comando
sobe um servidor HTTP local leve que serve a UI React existente e abre o
navegador padrão.

## Decisões travadas

| Decisão | Escolha |
|---|---|
| Electron desktop | **Congelado.** A distribuição web/npx passa a ser a principal. O `apps/electron` permanece no repo mas fora de foco. |
| Browser | **Abre automático** na URL após subir o servidor. |
| Stack do servidor | **`node:http` puro (zero-dependência)** para manter o pacote npm minúsculo e a instalação via npx rápida. |
| Reuso de serviços | **Import direto** dos serviços do `apps/electron/src` pelo `apps/server`, empacotados via esbuild. Sem lib Nx formal, sem duplicação. |
| `onFsChanged` (live reload) | **No-op** no web (YAGNI). Gancho comentado para SSE futuro. |

## Arquitetura

```
npx claude-inspector
   └─ bin/claude-inspector.js        (#!/usr/bin/env node)
        ├─ resolve ~/.claude (os.homedir), flags --dir / --port / --no-open
        ├─ sobe apps/server (node:http) numa porta efêmera
        └─ abre o browser na URL

apps/server (node:http, zero-dep)
   ├─ POST /api/:channel  → dispatch p/ os mesmos 11 handlers (read-only)
   └─ GET  *              → serve dist/apps/claude-inspector + SPA fallback

apps/claude-inspector (React, inalterado exceto 2 arquivos)
   └─ window.api → shim fetch('/api/:channel')
```

## Componentes

### `apps/server` (novo)

- `apps/server/src/main.ts`:
  - `createServer(claudeDir: string): http.Server` — monta o servidor e o mapa
    de handlers.
  - `start(opts: { port?: number; open?: boolean; claudeDir?: string })` —
    escuta na porta (efêmera se omitida), retorna a URL, opcionalmente abre o
    browser.
- Mapa `handlers[channel] = async (args) => ...` que **espelha exatamente** o
  `registerIpcHandlers` atual (`apps/electron/src/ipc/handlers.ts`), reusando as
  mesmas instâncias de `FileSystemService`, `JsonParserService`,
  `SessionParserService`, `PlanService` e `ANATOMY_DESCRIPTIONS`.
- Roteamento manual:
  - `POST /api/:channel` — body JSON `{ args }`; despacha para o handler; devolve
    JSON.
  - Qualquer outra rota — serve arquivo estático de `dist/apps/claude-inspector`;
    se não existir, devolve `index.html` (fallback SPA para o React Router).
- Build: `apps/server/esbuild.config.mjs` (espelha o do electron) — `platform:
  node`, bundle único, importando os serviços por caminho relativo de
  `apps/electron/src`. A regra de fronteira de módulo do Nx é relaxada para este
  app.

### `bin/claude-inspector.js` (novo)

- Shebang `#!/usr/bin/env node`.
- Resolve `~/.claude` via `os.homedir()`; aceita `--dir <path>` (ou
  `CLAUDE_DIR`), `--port <n>`, `--no-open`.
- Importa o bundle do server (`dist/apps/server/main.js`) e chama `start(...)`.
- Porta efêmera por padrão (`listen(0)` → lê `server.address().port`).
- Abre o browser sem dependências: `start ""` (win32), `open` (darwin),
  `xdg-open` (linux).

### `apps/claude-inspector` (frontend — 2 arquivos)

- Novo `src/api/web-api.ts` — implementa a interface `ElectronApi`
  (`invoke`, `onFsChanged`) via `fetch('/api/:channel')`. `onFsChanged` retorna
  um unsubscribe no-op.
- `src/main.tsx` — bootstrap `if (!window.api) window.api = webApi;` antes do
  render. Nenhum componente ou hook (`use-ipc.ts`) muda.

### Empacotamento

- Runtime zero-dep → `package.json` de publicação minúsculo: `name:
  claude-inspector`, `version`, `bin`, `main`, `files`.
- `nx build server` produz em `dist/publish/`: o bundle do server, uma cópia de
  `dist/apps/claude-inspector` (estáticos) e o `bin`, mais um `package.json`
  gerado para publicação.
- Publicação: `npm publish dist/publish` (padrão Nx — evita expor o workspace
  raiz `private: true`).

## Fluxo de dados

1. React chama `useIpc('get-projects')` → `window.api.invoke('get-projects')`.
2. Shim faz `POST /api/get-projects` com `{ args }`.
3. Server despacha para o handler correspondente, que roda o serviço Node
   read-only sobre `~/.claude`.
4. Resultado volta como JSON; `useIpc` popula `data`.

## Tratamento de erros

- Handler lança → `500 { error: string }`. O `useIpc` já expõe `error`.
- Canal desconhecido → `400`.
- Rota não-API inexistente → `index.html` (SPA).
- `--port` ocupado → mensagem clara em `EADDRINUSE`. Porta efêmera evita isso por
  padrão.

## Testes

- **Unit:** dispatch de cada um dos 11 canais contra um diretório-fixture no
  formato `~/.claude`, reusando o padrão de teste já existente para
  `json-parser`. (Vitest.)
- **Smoke:** sobe o server em porta efêmera, faz `fetch` em 2–3 canais, valida
  `200` + shape esperado.

## Escopo / Não-escopo

- **Escopo:** 1 app novo (`apps/server`), 2 arquivos tocados no React, 1 `bin`,
  config de publish, testes unit + smoke.
- **Não-escopo:** reescrever qualquer lógica de negócio; live reload via SSE;
  remover o `apps/electron`; autenticação/rede externa (servidor só escuta em
  localhost).
