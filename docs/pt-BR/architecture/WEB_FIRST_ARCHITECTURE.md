# Arquitetura técnica do koko.133studio Web-First (edição principal só no navegador)

> **Documento do upstream.** Tradução de um documento escrito para o [EP-133 Studio](https://github.com/Loosand/EP133-studio), de Loosand, mantida aqui como registro do design dele. Descreve os planos do upstream, não os deste fork, e alguns caminhos e links citados (como `apps/site` e o workflow de deploy na Vercel) não existem mais neste repositório.

> [中文](../../architecture/WEB_FIRST_ARCHITECTURE.md) | [English](../../en/architecture/WEB_FIRST_ARCHITECTURE.md) | **Português (Brasil)**

- Data do documento: 2026-11-30
- Repositório: [Loosand / EP133-studio](https://github.com/Loosand/EP133-studio)
- Nota de evolução: partindo do design anterior de dois shells, este documento define a **edição web só no navegador (`/studio`) como o único alvo oficial de entrega**. O acesso de Agents externos (Codex / Claude Code / Cursor) passa a ser feito por um **relay leve de Remote MCP com Cloudflare Workers + Durable Objects (`apps/mcp-relay`)**, que se conecta diretamente à bancada no navegador via WebSocket. Com o domínio de produção no ar e o Remote MCP validado, o antigo backend local em Rust `apps/server/` e o ponto de entrada dual-mode do frontend foram oficialmente aposentados.

---

## 1. Contexto e posicionamento do produto em três fases

O koko.133studio é voltado para o Teenage Engineering EP-133 K.O. II (e para a família EP-1320 / EP-40, que usa o mesmo protocolo). É publicado sob a **licença open source MIT** (sem vínculo com o fabricante) e evolui nas três fases abaixo, a partir do aprendizado para iniciantes, da colaboração com o hardware e da engenharia exclusivamente no navegador:

1. **Fase 1 (funcionalidades básicas: um companheiro de dispositivo completo só no navegador e uma bancada sem hardware)**
   - Uso imediato sem hardware: inclui 222 samples licenciados como CC0-1.0 / MIT e 5 kits de 48 pads, com programação de batidas, audição, mixagem M/S e exportação para MIDI / MusicXML direto no navegador.
   - Colaboração com o hardware real: pela Chrome Web MIDI API, você navega pelos 999 slots de sample, grava samples a partir de áudio local ou de uma aba do navegador / microfone em WAV 46.875 Hz 16-bit, arrasta e solta para atribuir a pads e faz backup e **restauração** do dispositivo inteiro ou de um projeto (com compatibilidade com `.pak` / `.ppak`).
2. **Fase 2 (experiência central: ensino interativo e assistente de IA)**
   - Incorporar um tutorial sistemático diretamente numa bancada de hardware interativa 1:1: sincronização bidirecional de teclas físicas / seleção de grupo / seleção de pad, validação automática de cada passo e um coach de IA embutido na web (BYOK) que chama o conjunto de ferramentas diretamente para ajudar a programar batidas, configurar canais e explicar teoria musical (posicionado como coach interativo e assistente do dispositivo, e não como "IA que escreve a música para você com um clique").
3. **Fase 3 (compartilhamento leve, sem o peso de operação nem de direitos autorais)**
   - Primeiro consolidar as duas primeiras fases e concluir o aceite funcional. Se no longo prazo houver demanda por compartilhamento, a preferência é o **compartilhamento de partituras via hash de URL, sem backend** (notação em texto puro codificada no `#hash`, sem áudio e sem samples de fábrica). Não montar cedo uma comunidade com hospedagem de áudio nem um sistema de contas, para evitar o risco de direitos autorais de redistribuir os samples de fábrica da TE.

---

## 2. Inventário da base de código e escolhas centrais de arquitetura

### 2.1 Módulos de código atuais e estado de evolução

| Caminho do módulo | Responsabilidades atuais e implementação concluída | Direção de evolução |
| :--- | :--- | :--- |
| `crates/koii-notation` | Parsing de notação, expansão, geração de Score, exportação para MIDI / MusicXML | Zero dependências de SO; totalmente compilado para WASM |
| `crates/koii-studio` | `synth/` (síntese com 7 engines + análise FFT + reamostragem), `kit`, `variation`, `design` e `library`; feature gating de `fs` concluído | Computação pura e biblioteca em memória totalmente compiladas para WASM |
| `crates/koii-device` | Protocolo SysEx proprietário do EP-133, codificação/decodificação de WAV, backup incremental; feature gating de `native` e separação Sans-IO de `protocol.rs` / `wav.rs` concluídos | `protocol.rs` e `wav.rs` compilados para WASM e acionados pelo lado só-navegador |
| `crates/koii-wasm` | Exporta notação, síntese, a máquina de estados do protocolo e a codificação de WAV para o Web Worker; compilado automaticamente no CI (gera `koii_wasm_bg.wasm`, cerca de 3,14 MB / gzip 1,00 MB) | Atualizado junto com o build de navegador de `apps/studio`, com foco em controlar o tamanho do bundle e o custo de inicialização do Worker |
| `apps/studio` | Bancada de viewport inteiro com quatro views em React 19 + TS + Tailwind v4 + Zustand v5; `StudioTransport` abstraído; inclui `BrowserSynth`, `public/samples/cc0/` (222 samples / 5 kits) e a ponte WebSocket `RemoteMcpDrawer` | **A única bancada de frontend e o entregável oficial**; concentra a operação manual na web, o coach de IA embutido e os comandos de Agents externos via Remote MCP |
| `apps/mcp-relay` | Relay de Remote MCP ultrafino com Cloudflare Workers + Durable Objects (SQLite + WebSocket Hibernation); expõe Streamable HTTP `/mcp/:token` e encaminha 35 chamadas de ferramentas da bancada e do hardware por `/ws/:token` | **Relay oficial para acesso de Agents externos**; zero instalação local, integração em tempo real entre a UI web e um EP-133 via USB |
| `packages/*` | `@ep133/core`, `@ep133/hardware`, `@ep133/ui` e o workspace de componentes `storybook` | Base compartilhada de UI / painel de hardware para o site, a bancada e os tutoriais |
| `apps/site` | Site em Next.js 16; a antiga cópia independente de `/studio` foi removida e, após a sincronização do build, `/studio` é reescrito via `next.config.ts` para `apps/site/public/studio/index.html` | Mantém o papel de porta de entrada do site, da documentação e dos tutoriais; publicado junto com os artefatos estáticos de build da bancada |
| `apps/server` | Antigo backend local em binário único (Axum HTTP/SSE, agendamento com `midir`, ferramentas MCP via stdio) | **Aposentado e removido** (junto com `tests/backend-contract.test.mjs`, `browser-main.tsx` e o proxy `/api` do Vite) |

### 2.2 Por que Rust Core → WASM em vez de reescrever tudo em TS puro?

Comparando três abordagens: "reescrever todo o Rust Core de cerca de 9.000 linhas em TypeScript puro", "usar WASM só para DSP e escrever o protocolo à parte em TS" e "compilar o Rust Core para WASM + um único frontend em TS":

1. **Fonte única da verdade, evitando que o protocolo binário e o DSP se dividam em duas implementações**: as 7 engines de síntese, a análise espectral por FFT, a reamostragem para `46.875 Hz`, o empacotamento SysEx de 7 bits, a verificação CRC-32 e a codificação/decodificação de `.pak` são lógicas fortemente dependentes de ordem de bytes e de precisão numérica. Manter a computação central em Rust evita que o lado do navegador e as ferramentas MCP locais mantenham cada um seu próprio parser e acabem com comportamentos inconsistentes.
2. **O WASM roda em segundo plano num Worker e não afeta a interação da primeira tela**: o `koii_wasm_bg.wasm` compilado atualmente tem `3.14 MB` (`1.00 MB` após gzip) e roda dentro de uma thread de Web Worker. Junto com a reprodução de samples via Web Audio do `BrowserSynth`, a thread principal da UI não fica bloqueada por DSP pesado nem por parsing.
3. **O navegador mantém só uma camada ultrafina de adaptação ao host web**: envio/recebimento Web MIDI, pré-agendamento com timestamps de hardware, o cache incremental de 128 MB no OPFS e a captura de aba/microfone via `AudioWorklet` são cola de I/O pura, mais direta de escrever em TypeScript; toda a computação central e a máquina de estados do protocolo ficam no Worker WASM.
4. **Manter fronteiras claras sem arcar com o custo de um app desktop**: depois que o `StudioTransport` separa transporte de computação, o projeto só precisa manter a versão web online nesta fase. Se um dia houver necessidade real de captura de áudio no nível do sistema ou de uma distribuição desktop independente, ainda é possível acoplar um shell de execução local sem mexer na lógica central.

---

## 3. Limites de capacidade da versão web e estratégia de host no navegador

| Capacidade | Implementação no navegador | Restrições rígidas e estratégia de fallback |
| :--- | :--- | :--- |
| **Programação de batidas e audição de kits sem hardware, pronta para uso** | `public/samples/cc0/` guarda 222 samples CC0-1.0 / MIT (`3.71 MB` no total) e 5 presets de 48 pads; o `BrowserSynth` carrega `catalog.json` sob demanda com base em `BASE_URL` e pré-aquece a decodificação por kit, com mapeamento de altura por pad, silenciamento mutuamente exclusivo do OpenHat (Choke) e síntese procedural como fallback | Os samples são carregados sob demanda para o kit e o pad selecionados, evitando baixar todo o áudio de uma vez na primeira tela; offline ou se a requisição falhar, volta automaticamente para a síntese procedural de formas de onda |
| **Gerenciamento dos 999 slots / upload / exclusão e edição / atribuição a pads** | `navigator.requestMIDIAccess({ sysex: true })` + a máquina de estados Sans-IO `koii-device::protocol` | Incompatível com o Safari (um aviso no topo da interface pede explicitamente para trocar para Chrome / Edge / Arc); abas da mesma origem usam Web Locks para manter a sessão do dispositivo em exclusividade, e o `BroadcastChannel` avisa o estado de ocupação. O usuário é orientado a fechar o Sample Tool oficial da TE e outros clientes do dispositivo |
| **Persistência de dados no navegador e prevenção de perda (backup do dispositivo + estado de criação)** | Lado do dispositivo: o **OPFS** do navegador armazena um cache incremental de slots de 128 MB e snapshots de projeto, e a **File System Access API** exporta/lê arquivos `.pak`/`.ppak` locais.<br>Lado da criação: Pattern, troca de Kit e mapeamentos personalizados de sons dos pads ficam temporariamente no `localStorage` | Limpar os dados do site no navegador apaga o OPFS e o `localStorage`. O M4 vai adicionar **exportação/importação do workspace com um clique** (incluindo o texto do Pattern e a configuração de mapeamento dos pads) e vai sugerir ao usuário baixar um arquivo local antes do backup |
| **Gravar áudio local e som do computador como WAV** | Decodificação de áudio local arrastado + gravação por microfone/interface de áudio USB + captura interna do áudio de abas do navegador com `getDisplayMedia({ audio: true })` → reamostragem via `AudioWorklet` / `koii-device::wav` para PCM 46.875 Hz 16-bit | No macOS o navegador não consegue capturar silenciosamente a mixagem do sistema de qualquer app desktop que não seja o navegador; a interface explica isso e orienta "use a captura de áudio da aba (YouTube / Bilibili / BeepBox) ou faça o retorno por cabo de áudio/USB Audio" |
| **Reprodução de sequências MIDI com baixo jitter** | O Worker gera lotes de notas; a página mantém a porta MIDI e chama `MIDIOutput.send(bytes, timestamp)` no clock principal, com uma fila de pré-agendamento de 80 ms e limpeza no panic | É preciso medir separadamente em primeiro plano, ao alternar para segundo plano e se sobram notas presas após um panic; quando a página congela, tratar como pausa e retomada |
| **Coach de IA / arranjo embutido na web** | BYOK no frontend conectando direto ao modelo + Tool Calling, com semântica de ferramentas isomórfica ao conjunto de ferramentas MCP existente | Não precisa de relay próprio na nuvem; custo zero de manutenção de estado no servidor |
| **Controle por Agents externos (Codex / Claude Code / Cursor)** | Cloudflare Workers + Durable Objects (`apps/mcp-relay`) expõem Remote MCP via Streamable HTTP (`/mcp/:token`) e encaminham as chamadas de ferramentas por WebSocket (`/ws/:token`) para o `BrowserStudioTransport` do navegador aberto, controlando a UI e o hardware USB em tempo real | Zero instalação de binário local; o clock de tempo e a síntese ficam locais no navegador, sem jitter da nuvem. Exige manter a aba do Chrome aberta; permite redefinir com um clique o Token de alta entropia e tem uma chave de segurança "Permitir gravação no hardware" |

---

## 4. Arquitetura-alvo e design das interfaces centrais

```mermaid
flowchart TD
  subgraph AGENT["Clientes de agentes externos"]
    CODEX["Codex / Claude Code / Cursor"]
  end

  subgraph RELAY["Cloudflare relay ultrafino apps/mcp-relay"]
    CFW["Rotas do Worker (/mcp/:token · /ws/:token)"]
    DO["Durable Object (McpRelayRoom · WebSocket Hibernation)"]
    CFW --> DO
  end

  subgraph UI["Bancada front-end única apps/studio (React 19 + TS)"]
    VIEWS["Beat / Song / Sounds / Device / RemoteMcpDrawer"]
    STORE["Zustand Stores (studio / editor / sample-bank / remote-mcp)"]
    PORT["Interface de contrato StudioTransport"]
    VIEWS --> STORE --> PORT
  end

  subgraph WEB["Runtime web puro BrowserTransport (único alvo oficial de entrega)"]
    WORKER["Web Worker + koii-wasm"]
    SYNTH["BrowserSynth + biblioteca de 222 samples CC0/MIT"]
    WEBMIDI["Web MIDI API + agendamento com lookahead de 80ms"]
    STORAGE_WEB["Cache OPFS + localStorage + importação/exportação de workspace/.pak"]
    CAPTURE["AudioCapture (microfone / captura de áudio da aba / arrastar arquivo)"]
    PORT -- "único ponto de entrada (main.tsx)" --> WORKER
    PORT --> SYNTH
    WORKER <--> WEBMIDI
    WORKER --> STORAGE_WEB
    WORKER --> CAPTURE
  end

  subgraph CORE["Rust Core compartilhado (~9.000 LOC)"]
    N["koii-notation"]
    S["koii-studio (--no-default-features: computação pura + biblioteca de músicas em memória)"]
    D["koii-device::protocol & wav (--no-default-features: Sans-IO + WAV)"]
  end

  CODEX -- "Streamable HTTP (POST /mcp/:token)" --> CFW
  DO <-- "WSS (mcp_call / mcp_result)" --> STORE
  WORKER --> N & S & D
```

### 4.1 Regras de isolamento multiplataforma do Rust Core

1. **`koii-notation`**: manter zero dependências de SO; deve passar em `cargo check --target wasm32-unknown-unknown` incondicionalmente.
2. **`koii-studio`**:
   - Manter `default = ["fs"]`, `fs = ["dep:chrono", "dep:getrandom", "dep:tempfile"]`.
   - Os métodos de persistência com abertura/lock de sistema de arquivos de `design_store`, `json_file`, `source_index` e `Library` ficam atrás de `#[cfg(feature = "fs")]`.
   - `design`, `kit`, `synth` (todo o DSP das 7 engines + FFT + análise), `variation` e `LibraryData` continuam compilados incondicionalmente; o host é responsável por fornecer o horário de salvamento, a persistência da biblioteca e as seeds aleatórias.
3. **`koii-device`**:
   - Manter `default = ["native"]`, `native = ["dep:chrono", "dep:midir", "dep:tempfile"]`.
   - Mover para `crates/koii-device/src/protocol.rs` as constantes do protocolo EP-133, o `pack7`/`unpack7` de 7 bits, a construção de frames de requisição, a decodificação de respostas, a lógica de verificação e os tipos `Sound` / `Node` que não dependem de SO / `midir` / `std::fs` / `Instant`.
   - `wav.rs` e `protocol.rs` compilam em `wasm32-unknown-unknown`, com o host do navegador controlando o clock e o I/O.

### 4.2 Contrato de transporte do frontend: `StudioTransport`

[apps/studio/src/api/transport.ts](file:///Volumes/ssd/EP133-studio/apps/studio/src/api/transport.ts) abstrai todas as fronteiras de comandos, estado e leitura/escrita binária; componentes de UI e stores do Zustand não podem fixar `fetch("/api/...")` diretamente no código:

```ts
export interface StudioTransport {
  readonly mode: "http" | "browser";
  command<K extends CommandName>(
    name: K,
    body?: CommandMap[K]["req"],
  ): Promise<CommandMap[K]["res"]>;
  getState(): Promise<FullState>;
  listenEvents(
    onEvent: (event: StudioEvent) => void,
    onStatus: (online: boolean) => void,
  ): () => void;
  exportScore(format: ScoreFormat, what: string): Promise<BinaryAsset>;
  fetchSampleWav(slot: number, options?: SampleReadOptions): Promise<BinaryAsset>;
}
```

- **Execução só na web (`BrowserStudioTransport`)**: injetado diretamente em `main.tsx` como o único runtime; comunica-se com o `koii-wasm` dentro do Web Worker via `postMessage`, mapeando o diretório do dispositivo, o cache OPFS, o progresso de reprodução Web MIDI e as notificações de pads do hardware para o mesmo `CommandMap` e o mesmo fluxo de eventos `StudioEvent`. Toda a audição de áudio e a reprodução dos 222 samples CC0 ficam a cargo do `BrowserSynth` em Web Audio na thread principal.
- **Fronteira de stub de teste (`http-transport.ts`)**: o antigo backend `apps/server/` foi removido; resta apenas o `http-transport.ts` de 75 linhas, usado como stub pelos testes unitários existentes com `fetch("/api/...")`. Ele pode ser removido depois que esses testes migrarem para um mock de `setStudioTransport`.

---

## 5. Arquitetura de build e publicação e orçamento de performance da versão web

### 5.1 Pipeline de build e deploy (GitHub Actions → Vercel Prebuilt)

O domínio principal de produção (`ep133-studio.vercel.app`) precisa servir, no mesmo domínio, tanto o site em Next.js (`/`) quanto a bancada só no navegador (`/studio`). Como a imagem de build Node padrão da Vercel não inclui a toolchain de Rust (`cargo`, `wasm32-unknown-unknown`, `wasm-bindgen-cli 0.2.130`), depender diretamente do build Git nativo da Vercel faria o site cair na página de aviso de desenvolvimento, por faltar `apps/site/public/studio/index.html`.

Atualmente usamos um pipeline de **pré-compilação no CI + publicação Prebuilt**:

1. **Desativar o build Git nativo da Vercel**: [apps/site/vercel.json](file:///Volumes/ssd/EP133-studio/apps/site/vercel.json) define `"git": { "deploymentEnabled": false }`, evitando que as máquinas de build padrão da Vercel sobrescrevam os artefatos completos.
2. **Orquestração unificada no GitHub Actions**: [.github/workflows/deploy-web.yml](file:///Volumes/ssd/EP133-studio/.github/workflows/deploy-web.yml) roda em `push main` (publica Production), `push feat/**` e PRs (publicam Preview):
   - Instala Node 22 / pnpm 10, Rust `wasm32-unknown-unknown` e `wasm-bindgen-cli 0.2.130` (todos com cache de build configurado);
   - Executa [sync-studio.mjs](file:///Volumes/ssd/EP133-studio/apps/site/scripts/sync-studio.mjs), que compila o `koii-wasm` e o bundle de navegador de `apps/studio` com `STUDIO_BASE=/studio/` e os sincroniza em `apps/site/public/studio/`;
   - Publica os artefatos integrados via `vercel pull` → `vercel build` → `vercel deploy --prebuilt`.

### 5.2 Métricas de bundle da versão web e orçamento de performance da primeira tela

Com base na saída de build medida na execução mais recente do GitHub Actions (`build:browser`):

| Categoria de artefato | Tamanho medido atual | Estratégia de carregamento e restrições |
| :--- | :--- | :--- |
| `koii_wasm_bg.wasm` | `3.14 MB` (gzip `1.00 MB`) | Baixado e inicializado de forma assíncrona apenas dentro do Web Worker; nunca pode bloquear a renderização da primeira tela |
| JS principal da aplicação (`index.js`) | `1.14 MB` (gzip `366 KB`) | Já dispara o aviso `> 500 kB` do Vite; no M4 é preciso separar por view (`Song` / `Sounds` / `Device`) e painéis grandes em `import()` dinâmico |
| CSS (`index.css`) | `101.5 kB` (gzip `19.6 kB`) | Arquivo único carregado de forma síncrona; manter a saída do Tailwind sem redundância |
| Biblioteca de samples CC0/MIT (`public/samples/cc0/`) | 222 MP3, `3.71 MB` no total | A primeira tela baixa só o `catalog.json` e pré-carrega os sons dos pads usados pelo Kit atual; os demais sons só são baixados sob demanda ao ouvir ou trocar de kit |

### 5.3 Deploy do relay de Remote MCP na nuvem e baseline medida ponta a ponta

- **URL do Worker em produção**: `https://ep133-mcp-relay.loosandzzz.workers.dev` (`23.44 KiB` / gzip `6.50 KiB`, Durable Object `RELAY_ROOM / McpRelayRoom`, com WebSocket Hibernation e Workers Logs/Traces ativados).
- **Fluxo verificado na prática**:
  1. **Protocolo e proteção offline**: `/health` retorna `35` ferramentas e `initialize` negocia a versão de protocolo `2025-03-26`; chamar uma ferramenta sem navegador conectado retorna uma orientação offline explícita com `isError: true`.
  2. **Integração com um navegador real no Vercel Preview**: depois de abrir no Chrome o `/studio` do Preview protegido por SSO e ativar o relay "MCP" no canto superior direito, chamadas externas via Streamable HTTP executaram em sequência `status` → `save_pattern` → `list_sample_bank` → `select_kit("electronic-808")` → `play`, escrevendo no step sequencer em tempo real, trocando o kit da biblioteca de 222 samples e disparando a reprodução local via Web Audio, sem nenhum jitter de clock da nuvem do início ao fim.

---

## 6. Roadmap de implementação em fases e portões de aceite (M1–M4)

| Marco | Status | Trabalho principal | Critérios de aceite Go / No-Go |
| :--- | :---: | :--- | :--- |
| **M1: Desacoplamento do núcleo e consolidação das fronteiras** | Concluído | 1. Validar a permissão de SysEx do Chrome Web MIDI, o handshake e a paginação do diretório<br>2. Extrair a camada de protocolo Sans-IO e um Rust Core sem dependência de `fs`<br>3. Unificar comandos, eventos e leituras binárias do frontend por meio do `StudioTransport` | `cargo test --workspace --locked` e as verificações `wasm32` dos três crates passam; `pnpm typecheck` e `pnpm test:studio` passam |
| **M2: Empacotamento WASM e validação de Web MIDI SysEx** | Concluído | 1. Criar `crates/koii-wasm` e exportar as funcionalidades via `wasm-bindgen`<br>2. Fazer funcionar, numa página Web MIDI independente, a leitura do diretório, o upload em slot vazio, a releitura com CRC-32 e a reprodução com Lookahead | Chrome desktop + EP-133 real passa em 10/10 verificações consecutivas de upload em slot vazio com releitura |
| **M3: Bancada web de quatro views e validação de CI/CD** | Concluído | 1. Conectar as quatro views ao `BrowserStudioTransport` e aposentar a antiga cópia de `/studio` em `apps/site`<br>2. Integrar a biblioteca de 222 samples CC0/MIT, o `BrowserSynth`, a barra lateral de três seções e o layout DAW de viewport inteiro<br>3. Montar o pipeline automatizado de build e publicação GitHub Actions → Vercel Prebuilt e validar `/studio` e `catalog.json` no ambiente de Preview | O `/studio` do Preview retorna a bancada WASM completa e o catálogo de 222 samples; `pnpm lint:studio` e os testes unitários das views principais passam todos |
| **M4: Lançamento em produção, validação do Remote MCP e encerramento da aposentadoria** | Em andamento | **Já verificado e concluído**:<br>1. `apps/mcp-relay` publicado no Cloudflare Workers, com a integração ponta a ponta em tempo real de `status` / `save_pattern` / `select_kit` / `play` validada numa aba do Chrome no Vercel Preview<br>2. O guia de acesso do site (`apps/site`) e o README bilíngue foram unificados no discurso web-only + Remote MCP<br>3. `feat/web-first-studio` (`cef257a`) foi mesclado em `main` e publicado em produção; o acesso anônimo a `https://ep133-studio.vercel.app`, `/studio` e `catalog.json` retorna `HTTP/2 200` em todos<br>4. Foram oficialmente aposentados `apps/server/`, `tests/backend-contract.test.mjs`, `browser-main.tsx` e o ramo de build dual-mode do Vite<br>**Pendências de encerramento**:<br>5. Adicionar **exportação/importação com um clique da configuração do workspace (Pattern + mapeamentos de pads)** e dividir o código de rotas de `apps/studio` para eliminar o aviso de chunk `> 500 kB` | O `/studio` no domínio principal funciona de imediato e permite acesso público anônimo (atingido); o código do backend antigo foi aposentado sem problemas e sem regressões funcionais (atingido); a exportação/importação do backup do workspace restaura por completo as partituras e os mapeamentos de sons; o build de produção não tem bundle principal acima do limite |

> [!NOTE]
> **Novas funcionalidades das camadas superiores evoluem de forma independente** (mantidas desacopladas da bancada central da primeira camada):
> - **Ensino interativo e engine de demonstração do simulador**: veja [INTERACTIVE_TUTORIAL_DESIGN.md](./INTERACTIVE_TUTORIAL_DESIGN.md) (evolui de forma independente nas etapas T1–T4).
> - **Copiloto colaborativo de IA na web (BYOK)**: separado da camada de ensino, será desenvolvido de forma independente mais adiante.
> - **Compartilhamento de partituras via `#hash` só no frontend**: será agendado separadamente conforme a necessidade.
