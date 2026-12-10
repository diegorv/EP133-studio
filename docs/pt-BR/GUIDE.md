# Guia da bancada koko.133studio

> [English](../en/GUIDE.md) | [简体中文](../zh-CN/GUIDE.md) | **Português (Brasil)**

A bancada local em React 19 roda por padrão em **`http://127.0.0.1:8133`** (peça ao seu AI Agent para chamar `open_visualiser`, ou inicie de forma independente com `./target/release/koii-studio-server --web`, usando `--port` para mudar a porta; também há um modo de pré-visualização no navegador via `pnpm --dir apps/studio dev:browser`).

Ela é organizada em quatro views (**Beat**, **Song**, **Sounds** e **Device**), então tudo o que o seu AI Agent escreve aparece ao vivo no navegador, e qualquer edição que você fizer na interface fica sincronizada com o servidor e o hardware.

## Barra superior e atalhos globais

A barra superior fica fixa em todas as views:

- **Views (`Beat` / `Song` / `Sounds` / `Device`)**: alternam entre os espaços de trabalho.
- **Transport**: play/stop (`Space`), ativar/desativar loop e a barra de progresso **Now Playing**.
- **Connection**: selecione o seu **EP-133** conectado por USB ou troque para o **Browser Simulator** embutido quando estiver trabalhando sem hardware.
- **USB Audio Live Strip**: ativa o monitoramento ao vivo da saída de áudio USB de 48 kHz do EP-133 (espectro, medidores estéreo e nível de pico).
- **Browser Sound**: ativa o sintetizador Web Audio embutido para ouvir patterns sem hardware.
- **AI Activity Log (`L`)**: inspecione os comandos executados pelo seu AI Agent e pule direto para os patterns escritos.
- **Layout**: entra no modo de edição de layout por view (veja [Layout personalizado](#layout-personalizado)).
- **Mode Toggle (`Beginner` / `Pro`)**: alterna entre o **Guide Mode** (banners contextuais nas views + lições interativas) e o **Pro Mode** (bancada sem distrações).
- **Language (`EN` / `简体中文`)**: troca o idioma da interface na hora.
- **Guide Drawer (`?`)**: abre a gaveta de aprendizado interativo de qualquer lugar.

| Atalho | Ação |
|----------|--------|
| `Space` | Toca ou para o pattern ativo (ou a song, na view Song) |
| `⌘Z` / `Ctrl+Z` | Desfaz a edição do pattern |
| `⇧⌘Z` / `Ctrl+Shift+Z` | Refaz a edição do pattern |
| `L` | Abre/fecha a gaveta AI Activity Log |
| `?` | Abre/fecha a gaveta Interactive Guide |
| `Esc` | Fecha gavetas abertas, sai da edição de layout ou sai do modo de foco |

## Beat: patterns, espelho do hardware e step grid

![Bancada Beat do koko.133studio: unidade EP-133 1:1 e Step Grid multitrilha](../../screenshots/en/overview.png)

- **01 · EP-133 K.O. II**: painel de hardware interativo 1:1 mais uma **Piano Strip** para trilhas com altura definida (pitched). Disparos feitos pelo software/IA piscam em **laranja** (`#f15a22`), enquanto toques físicos nos pads do EP-133 piscam em **azul** (`#5394b5`). Projeto ativo, grupo (A–D), seleção de pad e o BPM do MIDI clock recebido espelham o hardware ao vivo. Clique em qualquer pad virtual para ouvi-lo ou inspecionar suas configurações.
- **02 · Pattern Grid**: edite o pattern ativo simultaneamente nas views **Grid**, **Text** e **Score (MusicXML)**; mudanças em uma atualizam as outras imediatamente.
  - **Pincéis**: pinte `x` (hit), `X` (acento), `o` (ghost note), `-` (hold, efetivo em `KEY`/`LEGATO`), `.` (pausa), `1`–`9` (níveis de velocity) ou use o modo **cycle**. Arraste com Shift para estender holds; clique com o botão direito para apagar.
  - **Live Edit e trilhas pitched**: ajuste BPM, swing, step grid e número de compassos; ative o live edit para trocar edições do pattern de forma limpa nas viradas de compasso, sem parar a reprodução. Trilhas pitched (`chN`) mostram uma sequência `notes` editável, alinhada hit a hit. Veja [NOTATION.md](./NOTATION.md) para a especificação completa do formato de texto.
- **03 · Patterns**: filtre os patterns salvos, carregue no editor, ouça, adicione à timeline da Song ou apague.

## Guia interativo e Super Segment Atlas

![Lições interativas para iniciantes e atlas da tela Super Segment](../../screenshots/en/guide-atlas.png)

No **Beginner (Guide) Mode**, cada view mostra um banner contextual conciso, e clicar em **Guide (`?`)** abre uma gaveta com quatro abas:

- **Lessons**: 5 lições introdutórias interativas e tocáveis, que você pode ouvir e seguir passo a passo.
- **Workflow**: dicas de fluxo de ponta a ponta para fazer beats, configurar trilhas pitched e enviar sons.
- **Screen**: atlas categorizado dos ícones do **Super Segment**, explicando cada símbolo do LCD do EP-133.
- **Combos**: referência rápida das combinações de botões do hardware (`SHIFT + SOUND`, `SHIFT + ERASE` etc.).

## Song: timeline multitrilha e exportação

![Timeline multitrilha da Song e exportação MIDI / MusicXML](../../screenshots/en/song.png)

- **01 · Song Timeline**: organize patterns salvos em seções ordenadas da esquerda para a direita, defina o número de repetições (`xN`) e sobreponha vários patterns na mesma coluna de seção. As mudanças ficam sincronizadas com a sintaxe compacta de arranjo em texto (`intro x2, verse+bass x4, …`).
- **02 · Song Parts**: navegue pela sua biblioteca de patterns para arrastar, adicionar ou sobrepor partes na timeline.
- **03 · Export & Saved Songs**: salve/abra songs e exporte **MIDI** padrão (`.mid`) ou partituras **MusicXML**.

## Sounds: biblioteca de samples, mapa de pads e designer em 46,875 kHz

![Pad Map, Sound Designer em 46,875 kHz, Vary x6 e Morph](../../screenshots/en/sounds.png)

- **Sample Library**: navegador e inspetor responsivos para samples guardados no EP-133 ou em backups locais: busque, ouça, inspecione metadados/formas de onda e atribua direto aos pads.
- **01 · Pad Map**: inspecione todos os pads dos grupos A–D e ajuste ao vivo atribuições de slot, canais MIDI, play modes e níveis.
- **02 · Sound Designer**: três abas especializadas; veja [SOUND_DESIGN.md](./SOUND_DESIGN.md) para todos os detalhes:
  - **Design**: comece do zero ou a partir de 33 presets embutidos, empilhe até 6 camadas em 8 engines (`analog`, `fm`, `pluck`, `modal`, `metal`, `additive`, `noise`, `sample`), encadeie até 10 efeitos, inspecione a análise acústica e os sons mais próximos no aparelho, gere variações com **Vary ×6** ou faça **Morph** entre designs, e envie direto para slots vazios em 46.875 Hz / 16-bit.
  - **Sample**: grave o áudio USB do EP-133, faça bounce de patterns em loops sincronizados ao tempo ou carregue arquivos WAV; aplique edições não destrutivas (trim, fades, reverse, normalize, mono, pitch, stretch) e fatie automaticamente por hits ou em fatias iguais.
  - **Kit**: gere 12 sons de bateria combinando para o Group A com um clique, em 6 estilos (`808`, `909`, `lofi`, `acoustic`, `industrial`, `glitch`), e envie todos em lote.
- **03 · Sound Packs**: navegue, instale e gerencie sound packs selecionados.

## Device: identidade do hardware, snapshot dos bancos e backups

Conecte o seu EP-133 via USB-C (veja [DEVICE.md](./DEVICE.md) para a configuração de hardware e MIDI) para gerenciar a unidade diretamente:

- **01 · Device Identity**: inspecione a porta USB MIDI ativa, o MIDI clock/BPM do hardware ao vivo e troque o projeto ativo.
- **02 · Pad Bank Snapshot**: veja de relance todos os 48 pads dos grupos A–D (slot de sample atribuído, canal MIDI, play mode e nível).
- **03 · MIDI Monitor**: feed ao vivo dos toques nos pads, notas e eventos de MIDI clock/transport recebidos.
- **04 · Backup & Aliases**: rode backups incrementais ou completos do aparelho, verificados por CRC-32, antes de escritas SysEx, e gerencie aliases de kit personalizados (`kick`, `bass`, `chords` etc.).

## Layout personalizado

Clique em **Layout** na barra superior para personalizar cada view de forma independente:

- Reordene os cards de módulo, mude a largura em colunas (`1`–`3`), recolha/expanda ou esconda módulos de que você não precisa no momento.
- Restaure qualquer módulo escondido pela barra **Layout Edit** no topo, ou clique em **Reset View** para voltar ao padrão; clique em **Done** (ou pressione `Esc`) para salvar.
- O layout de cada view (`Beat`, `Song`, `Sounds`, `Device`) fica salvo localmente no seu navegador.
