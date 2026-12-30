# My Piano Tutor — Especificação de Produto, Arquitetura & Roadmap

> **Visão do Produto:** Uma aplicação web fluida, neuro-inclusiva e encantadora para prática de piano, que une a estética dos vídeos de *falling notes* (estilo Synthesia/Rousseau) com leitura progressiva de partituras reais, escuta em tempo real (Microfone na v1, USB/Bluetooth MIDI plugável) e gamificação baseada em superação pessoal.

---

## 1. Perfil do Usuário & Princípios de Design (Neuro-inclusivo / TEA Nível 1)

O usuário principal é um **pianista de 10 anos, autista nível 1**, com boa proficiência técnica no instrumento (**Revas KB-330** by Roland Brasil — 61 teclas sensitivas, 5 oitavas `C2–C7`, porta USB-MIDI), usando **tablet ou celular Android** na estante do teclado, com leitura parcial de partituras e interesse por repertório de videogames/cultura geek (ex.: *The Legend of Zelda — Lost Woods*).

Para que o app seja genuinamente encantador para ele, toda decisão de UX segue 5 princípios:

1. **Zero Infantilização, Máximo Encantamento ("Estética Gamer/Estúdio"):**
   - Aos 10 anos (e com boa proficiência), interfaces "infantis" geram rejeição. O visual deve remeter a um instrumento mágico moderno / jogo de ritmo premium (tema escuro *Dark Studio* por padrão, alto contraste suave, tipografia limpa e acentos luminosos inspirados em universos como Zelda/Sci-Fi).
2. **Controle Sensorial Explícito ("Modo Zen" vs. "Modo Guitar Hero / Arcade"):**
   - **Sem feedback punitivo no erro:** Errar uma nota **nunca** dispara sons estridentes (buzzers), vaias ou flashes vermelhos agressivos. Notas erradas apenas passam com opacidade reduzida/cor neutra.
   - **Euforia Visual Positiva Estilo *Guitar Hero* no Acerto:** Quando ele está acertando em sequência (*on a roll*), o palco ganha vida para mostrar que ele está **arrasando**:
     - **Chamas de Energia (*Hit Flames & Sparks*):** Cada nota acertada na linha de impacto (*strike line*) explode em chamas luminosas/faíscas elétricas sobre a tecla correspondente do teclado de 61 teclas (com feixe contínuo faiscando enquanto sustenta notas longas!).
     - **Multiplicador de Combo (`1x` → `2x` → `3x` → `4x`):** Acumular 10, 20 e 30 notas seguidas sobe o multiplicador com mudança de aura nas bordas da pista (Esmeralda → Ciano → Violeta Elétrico → Dourado) e banners comemorativos (`10 NOTE STREAK!`, `25 STREAK — ON FIRE!`, `50 STREAK — LENDÁRIO!`).
     - **Star Power / Modo *OVERDRIVE (`8x`)*:** Sequências especiais de notas brilhantes ("Frases Estelares") carregam a barra de energia. Ao ativar o **Overdrive**, os trilhos da pista eletrificam em dourado/azul neon, o multiplicador dobra (chegando a **`8x`**!) e cada nota deixa rastros estelares!
   - **Botão Rápido *Arcade ⇄ Zen*:** Caso em algum dia ele queira zero partículas para focar apenas na leitura de uma partitura difícil, 1 toque muda do *Modo Arcade (Guitar Hero)* para o *Modo Zen (Estúdio Limpo)*.
3. **Estado de Fluxo Ininterrupto (*Flow State*):**
   - No modo principal (**Modo Performance**), a música **nunca trava** quando ele erra uma nota. O relógio musical continua fluido para que ele mantenha o ritmo, se recupere no compasso seguinte e receba sua pontuação ao final.
4. **Previsibilidade e Transparência nas Regras:**
   - Janelas de tempo claras, contagem regressiva visual previsível antes da música começar (1 compasso de *count-in* visual + metrônomo suave opcional) e métricas exatas no final (precisão por mão e mapa visual de quais compassos foram ótimos e quais precisam de treino).
5. **Ponte Natural entre "Notas Caindo" e "Partitura":**
   - Como ele já lê partituras parcialmente, o app não força a partitura como barreira: ele conecta visualmente a barra que cai à nota escrita na pauta em tempo real, acelerando a leitura por associação natural.

---

## 2. O Ritual de Login: "Melodia Secreta de 6 Notas"

### Avaliação da Ideia
A ideia da senha de 6 notas tocadas no próprio piano é **excelente** — especialmente considerando o repertório que ele assiste (*Lost Woods / Saria's Song* em *The Legend of Zelda: Ocarina of Time*, onde melodias de **exatas 6 notas** como `F - A - B - F - A - B` abrem portais secretos!).

Transformar o login em **"Toque sua Melodia Secreta para abrir o Portal"** cria:
- **Zero atrito físico:** O tablet/notebook já está na estante do Roland; ele não precisa puxar teclado alfabético para digitar senha.
- **Ritual lúdico e treino auditivo:** Reforça memória muscular e reconhecimento melódico toda vez que abre o app.

### Regras Técnicas para o Login Musical Funcionar sem Frustração
1. **Seleção de Perfil + 6 Notas:** A tela inicial mostra o card/avatar dele. Ao clicar (ou simplesmente tocar a primeira nota), 6 cristais/runas musicais acendem conforme ele toca cada nota.
2. **Invariância de Oitava (*Pitch-Class Matching*):**
   - Especialmente no modo Microfone, harmônicos do piano podem fazer um `F4` ser lido ocasionalmente como `F5`.
   - Por padrão, a senha valida a **classe das 6 notas** (`C, C#, D, D#, E, F, F#, G, G#, A, A#, B`), aceitando a melodia em qualquer oitava ($12^6 \approx 2.985.984$ combinações possíveis!).
3. **Sem Exigência de Ritmo Rígido:** Apenas a ordem das 6 notas importa, com *debounce* automático (~180ms para mesma nota repetida) evitando que a ressonância do piano duplique uma nota sem querer.
4. **Botão de Reset Rápido & Fallback:** Se errar a 3ª nota, tocar a tecla mais grave do teclado (`C2`, MIDI 36, no modo 61 teclas) ou tocar no botão "Limpar" / aguardar 4 segundos reseta os 6 cristais suavemente. Há também um PIN numérico discreto de 4 dígitos como fallback caso esteja em ambiente muito barulhento.

---

## 3. Formato de Partituras & Motor de Níveis Automáticos

### 3.1 Formatos Padronizados Suportados
Sim, existem padrões abertos consolidados na indústria musical! O app trabalhará com dois formatos de entrada convertidos para um modelo interno único (`SongDocument`):

| Formato | Extensão | Papel no App | Onde encontrar músicas (Games/Anime/Pop) |
| :--- | :--- | :--- | :--- |
| **MusicXML** *(Recomendado)* | `.musicxml`, `.mxl` | **Padrão Ouro.** Contém a partitura completa (claves de Sol e Fá, compassos, pausas, dedilhado, duração exata) **e** permite gerar automaticamente as notas caindo. | **NinSheetMusic.org** (milhares de partituras gratuitas de Nintendo/Zelda em MusicXML!), **MuseScore.com**, editores como MuseScore Studio (exporta qualquer arquivo para `.mxl`). |
| **Standard MIDI** | `.mid`, `.midi` | Excelente para gerar as notas caindo (*Waterfall*). Para a partitura, o app aplica quantização básica de compasso/clave para exibir uma pauta simplificada. | BitMidi, VGMusic (vastíssimo acervo retrô/games), descrições de vídeos de piano no YouTube. |

### 3.2 Sistema de 4 Níveis por Música
Para que ele possa tocar uma música difícil que ama *hoje* e evoluir nela até a versão completa, o parser do MusicXML gera automaticamente até **4 níveis de dificuldade** a partir da mesma partitura (permitindo também upload de versões curadas):

- **Nível 1 — Melodia (Explorador):** Filtra apenas a voz principal da mão direita (*skyline algorithm* — nota mais aguda de cada tempo, monofônico). O app toca a mão esquerda e harmonia como acompanhamento de fundo! *(Ideal para o Microfone na v1).*
- **Nível 2 — Mão Direita Completa:** Todas as notas e acordes da Clave de Sol; o app acompanha tocando a Clave de Fá.
- **Nível 3 — Duas Mãos (Essencial):** Mão direita completa + apenas a nota fundamental do baixo na mão esquerda nas cabeças de compasso.
- **Nível 4 — Mestre (Original):** Arranjo completo a duas mãos exatamente como escrito na partitura.

> **Modificador de Velocidade Independente:** Em qualquer nível, ele pode ajustar o andamento (`50%`, `75%`, `90%`, `100%`, `110%`) sem alterar a afinação.

### 3.3 Adaptação Inteligente para 61 Teclas (*Smart Range Guard `C2–C7`*)
Como o **Revas KB-330** possui **61 teclas (5 oitavas: `C2` a `C7`, MIDI 36 a 96)** e muitas partituras da internet são escritas para pianos de 88 teclas (`A0` a `C8`), uma nota fora desse alcance (como um baixo em `G1`) seria fisicamente impossível de tocar — o que quebraria o combo injustamente e causaria frustração.
- **Dobramento Automático de Oitava (*Octave Folding*):** Quando o perfil `61 Teclas (C2–C7)` está ativo (padrão), qualquer nota da partitura abaixo de `C2` é transposta automaticamente `+1 oitava` para dentro do alcance físico do teclado (e notas acima de `C7`, `-1 oitava`), marcando discretamente na partitura (`8va` adaptada). Assim, **100% das músicas são 100% possíveis de fechar com Rank `S+`** no teclado dele!
- **Alternância de Layout:** Opção nas configurações para alternar entre `61 Teclas (Revas KB-330)` e `88 Teclas`.

### 3.4 Nomenclatura Musical Alternável (`C-D-E` ⇄ `Dó-Ré-Mi`)
- **Padrão inicial:** Cifras anglo-saxãs (**`C, D, E, F, G, A, B`**), com botão rápido no topo/configurações para alternar instantaneamente toda a interface (guias nas teclas, dicas na partitura e cristais do login de 6 notas) para **`Dó, Ré, Mi, Fá, Sol, Lá, Si`**.

---

## 4. Visualização Sincronizada & Mecânica de Jogo

### 4.1 Três Modos de Tela (Alternáveis com 1 Clique)
1. **Visão Híbrida (*Split View* — Padrão Pedagógico):**
   - **Topo (35%):** Partitura com rolagem horizontal contínua (*smooth scrolling*), destacando o compasso atual e colorindo as notas em sincronia com as barras abaixo.
   - **Centro (50%):** *Waterfall* (notas caindo em 60/120fps) com separação visual clara entre **Mão Direita** (ex.: Azul Ciano / Verde Esmeralda) e **Mão Esquerda** (ex.: Âmbar / Violeta), além de linhas horizontais suaves marcando os compassos.
   - **Base (15%):** Teclado virtual de **61 teclas (`C2–C7`)** espelhando 1:1 o Revas KB-330 dele (com teclas ~44% mais largas e legíveis na tela do Android do que um layout espremido de 88 teclas!), iluminando tanto a nota esperada quanto a nota detectada.
2. **Foco Waterfall (100% Notas Caindo + Teclado):** Igual aos vídeos do YouTube que ele curte — ideal especialmente quando estiver jogando pela tela menor do **celular Android** na horizontal.
3. **Foco Partitura (85% Partitura + Teclado Guia):** Para quando ele quiser desafiar a leitura pura no tablet.

### 4.2 Motor de Pontuação Fluido (Tolerante e Desafiador)
A música segue seu fluxo temporal contínuo. Para cada nota da partitura no instante $t_{esperado}$, o avaliador compara com as notas detectadas dentro de uma janela temporal:

- **Perfeito (`PERFECT` — 100 pts + multiplicador de Combo):** $|\Delta t| \le 70\text{ ms}$ (ajustável automaticamente com compensação de latência do microfone).
- **Bom (`GOOD` — 70 pts, mantém Combo):** $70\text{ ms} < |\Delta t| \le 160\text{ ms}$.
- **Quase / Atrasado (`OK` — 30 pts):** $160\text{ ms} < |\Delta t| \le 250\text{ ms}$.
- **Nota Perdida (`MISS` — 0 pts, reseta Combo suavemente):** Nenhuma correspondência na janela; a música **continua normalmente** sem travar.
- **Notas Extras (Fora da partitura):** Não tiram pontos no nível Fácil/Médio (para não desencorajar e evitar falsos positivos acústicos do microfone); apenas contam na métrica de "Limpeza" no Nível Mestre.

### 4.3 Tela de Resultado & "Loop de Treino Inteligente"
Ao terminar a música:
- **Pontuação Total + Recorde Pessoal (*New Personal Best!*):** Foco em superar a si mesmo.
- **Rank Musical:** `C`, `B`, `A`, `S`, `S+` (Dourado).
- **Mapa Térmico dos Compassos:** Uma linha do tempo mostra todos os compassos da música coloridos por desempenho. Se os compassos `17 a 24` ficaram mais fracos, um botão **"Treinar Trecho (Compassos 17–24)"** abre um *loop* focado só naqueles 8 compassos!

### 4.4 Experiência Mobile/Tablet Android (PWA em Paisagem)
Como o app rodará primariamente em **tablet Android ou celular Android** apoiado na estante do Revas KB-330:
- **Screen Wake Lock API (`navigator.wakeLock`):** Impede que a tela do Android escureça ou bloqueie no meio da música enquanto as mãos dele estão no teclado.
- **PWA Instalável em Tela Cheia (*Landscape Lock*):** Manifesto PWA configurado com `display: "fullscreen"` e `orientation: "landscape"`, eliminando a barra de endereço do Chrome no celular para aproveitar 100% da área vertical.
- **Layout Responsivo Duplo (Tablet vs. Celular):**
  - *Tablet Android ($\ge 768\text{px}$ altura útil):* Exibe confortavelmente o **Split View** completo (Partitura + Waterfall + Teclado 61 teclas).
  - *Celular Android (altura reduzida em paisagem):* Compacta automaticamente a partitura para uma **Faixa de Compasso Único (*Single-Strip Measure*)** acima do Waterfall ou sugere alternância rápida com 1 toque entre Waterfall e Partitura, mantendo os botões grandes e fáceis de tocar.

---

## 5. Arquitetura Técnica & Camada de Entrada Plugável

Hospedagem alvo: **Vercel** (Next.js App Router + processamento 100% Client-Side de baixa latência para áudio/renderização + Vercel Postgres/Supabase para salvar perfil, músicas e recordes).

```mermaid
flowchart LR
    subgraph Inputs["Camada Plugável de Entrada (NoteInputAdapter)"]
        MIC["MicInputAdapter (v1)\nWeb Audio API + AudioWorklet"]
        MIDI["WebMidiAdapter (v2)\nUSB-MIDI OTG Android <-> Revas KB-330"]
        VIRT["VirtualKeyboardAdapter\nTeclado PC / Touch (Debug)"]
    end

    subgraph Engine["Core Musical (60/120 FPS Client-Side)"]
        BUS["NoteEventBus\nnoteOn / noteOff + Timestamp"]
        PARSER["MusicXML & MIDI Parser\n-> SongDocument + Níveis 1-4"]
        SYNC["Sync & Scoring Engine\nJanela de Tolerância + Compensação Latência"]
        SYNTH["Backing Track Synth\nTone.js / Salamander Piano Samples"]
    end

    subgraph Render["Camada Visual"]
        SHEET["Partitura Interativa\nOpenSheetMusicDisplay (SVG)"]
        FALL["Waterfall Canvas\nPixiJS / HTML5 Canvas 2D"]
        KEYS["61-Key Revas KB-330 Mirror\n(ou 88-Key configurável)"]
    end

    MIC --> BUS
    MIDI --> BUS
    VIRT --> BUS
    PARSER --> SYNC
    PARSER --> SHEET
    PARSER --> FALL
    BUS --> SYNC
    SYNC --> SHEET
    SYNC --> FALL
    SYNC --> KEYS
    SYNC --> SYNTH
```

### 5.1 Design da Interface Plugável (`NoteInputAdapter`)
Para garantir que a migração ou adição do cabo USB / Bluetooth MIDI do Roland no futuro exija **zero alteração** no motor do jogo, na partitura ou no login de 6 notas, toda entrada implementa o mesmo contrato TypeScript:

```typescript
export interface NoteEvent {
  midiNote: number;        // Ex: 60 = C4 (Dó Central), range 21 (A0) a 108 (C8)
  pitchClass: number;      // 0..11 (0 = C, 9 = A) — usado no Login de 6 notas
  velocity: number;        // 0.0 a 1.0 (intensidade do toque)
  timestampMs: number;     // Sincronizado com performance.now()
  confidence: number;      // 0.0 a 1.0 (1.0 no MIDI; variável no Microfone)
  source: 'mic' | 'usb-midi' | 'ble-midi' | 'virtual';
}

export interface NoteInputAdapter {
  readonly id: string;
  readonly latencyOffsetMs: number; // Ex: ~45ms no Mic (compensado pelo avaliador!), ~2ms no MIDI
  readonly capabilities: { polyphonic: boolean; velocitySensitive: boolean };

  connect(): Promise<void>;
  disconnect(): Promise<void>;
  onNoteOn(callback: (event: NoteEvent) => void): () => void;
  onNoteOff(callback: (event: NoteEvent) => void): () => void;
}
```

### 5.2 Como Resolver o Desafio do Microfone na v1 (Segredo de Engenharia)
Captar piano pelo microfone do navegador tem dois cenários distintos:
1. **Monofônico (Login de 6 notas & Nível 1 - Melodia):**
   - Rodamos um `AudioWorklet` (fora da thread principal para não engasgar a animação) com o algoritmo **McLeod Pitch Method (MPM) / YIN** (`pitchy`). Detecta notas únicas com latência de **~25–40ms** e altíssima precisão.
   - Desativamos filtros destrutivos do browser: `echoCancellation: false, noiseSuppression: false, autoGainControl: false` (essencial! Caso contrário o navegador corta o som sustentado do piano achando que é ruído).
2. **Polifônico (Acordes nos Níveis 2 a 4 via Microfone — *Score-Informed Spectral Matching*):**
   - Transcrição polifônica "cega" via microfone é pesada e sujeita a erros de harmônicos. Porém, **durante o jogo nós já sabemos quais notas a partitura espera naquele instante!**
   - Combinamos detecção de ataque (*Onset Detection*) com inspeção espectral FFT de alta resolução focada nas frequências fundamentais ($f_0$) das notas esperadas na janela atual. Isso permite validar acordes pelo microfone com muito mais leveza e precisão do que IA pesada, mantendo 60fps em tablets e laptops comuns.
3. **Evolução Plug-and-Play para o Revas KB-330 no Android (Fase futura):**
   - A combinação **Android (Chrome) + Revas KB-330** é tecnicamente perfeita para a Fase 4: diferente do iOS, o **Chrome no Android suporta a Web MIDI API nativamente**, e o **Revas KB-330 possui porta USB-MIDI traseira com teclas sensitivas (3 níveis de dinâmica)**!
   - Quando o `WebMidiAdapter` (`navigator.requestMIDIAccess()`) for ativado no futuro, bastará um cabo simples **USB Tipo-B (impressora) para USB-C (OTG)** ligado direto no celular/tablet Android para ter detecção polifônica de 10 dedos, leitura de força do toque (*velocity*) e **< 3ms de latência**, sem instalar nenhum driver.

### 5.3 Stack Tecnológica Recomendada (100% Compatível com Vercel)
- **Framework:** Next.js (App Router) + TypeScript + Tailwind CSS.
- **Partitura Dinâmica:** `opensheetmusicdisplay` (OSMD) — renderiza arquivos `.musicxml`/`.mxl` completos e expõe a posição exata $(x, y)$ de cada nota e compasso no DOM/SVG.
- **Animação Waterfall (Notas Caindo):** HTML5 `<canvas>` 2D com `requestAnimationFrame` atrelado diretamente ao `AudioContext.currentTime` (garante zero *drift* entre visual e som).
- **Síntese de Piano (Acompanhamento / Preview):** `smplr` ou `Tone.js` carregando samples leves do *Salamander Grand Piano* (para tocar a mão esquerda enquanto ele treina a direita, ou para ele ouvir como a música soa antes de tocar).
- **Persistência & Storage (Vercel Marketplace / Free Tier):**
  - **Supabase** ou **Neon Postgres + Vercel Blob**: guarda os arquivos `.mxl` da biblioteca pessoal dele, o hash/sequência da senha de 6 notas, preferências sensoriais e histórico de recordes por música/nível.

---

## 6. Roadmap de Construção (Focado em Encantamento Rápido)

O roadmap foi dividido em **4 fases incrementais**, garantindo que já no final da **Fase 1** ele possa sentar no Roland, tocar uma música que ama (como *Lost Woods*) e ver as notas reagindo ao som do piano dele.

### Fase 1 — O "Momento Mágico" (MVP Core & Escuta via Microfone)
*Objetivo: Validar a fluidez visual, a captação pelo microfone com o Roland e o brilho nos olhos dele.*
- [x] **Arquitetura Base & `NoteInputAdapter`:** Implementar o barramento de eventos (`NoteEventBus`), `MicInputAdapter` (via `AudioWorklet` + calibração rápida de ruído ambiente/latência) e `VirtualKeyboardAdapter` (para testar no PC sem piano).
- [x] **Importador MusicXML + 3 Músicas Semente:** Suporte a `.musicxml`/`.mxl` já pré-carregado com 3 músicas do gosto dele (ex.: *Zelda - Lost Woods*, *Zelda's Lullaby*, + 1 favorita dele).
- [x] **Visualizador Híbrido 60fps (Otimizado p/ Android Landscape):** Waterfall de notas caindo + Teclado espelhado de **61 teclas (`C2–C7`)** com toggle `C-D-E` ⇄ `Dó-Ré-Mi` + Partitura sincronizada no topo (OSMD) + *Smart Range Guard* (dobramento automático de notas fora das 5 oitavas) + PWA Fullscreen com *Screen Wake Lock* (tela nunca apaga tocando).
- [x] **Motor de Jogo Fluido (Modo Performance):** Contagem inicial clara, rolagem contínua que não trava no erro, cálculo de precisão/combo e tela de pontuação final (`Rank C` a `S+`).

### Fase 2 — Identidade, Níveis & Autonomia ("O Portal Musical")
*Objetivo: Tornar o app o espaço pessoal dele, adaptado ao ritmo de evolução e conforto sensorial.*
- [x] **Login com "Melodia Secreta de 6 Notas":** Tela de abertura temática com os 6 cristais sonoros, cadastro/troca da própria melodia secreta e persistência de perfil no banco.
- [x] **Gerador Automático dos 4 Níveis:** Extração automática de *Nível 1 (Melodia)*, *Nível 2 (Mão Direita)*, *Nível 3 (Duas Mãos Base)* e *Nível 4 (Mestre)* a partir de qualquer MusicXML, com acompanhamento automático da mão que ele não estiver tocando.
- [x] **Biblioteca Pessoal (Upload Drag-and-Drop):** Tela simples para você ou ele arrastarem qualquer arquivo `.mxl` / `.musicxml` / `.mid` baixado do *NinSheetMusic* ou *MuseScore* e gerar instantaneamente os níveis, partitura e waterfall.
- [x] **Painel de Conforto Sensorial:** Persistir preferências dele (Modo Visual *Zen* vs *Arcade*, esquema de cores das mãos, volume do metrônomo/acompanhamento, proporção Partitura vs Waterfall).

### Fase 3 — Prática Deliberada & Evolução da Leitura de Partitura
*Objetivo: Ajudá-lo a transformar a leitura parcial de partituras em leitura fluente de forma orgânica.*
- [x] **Mapa Térmico de Compassos + Loop de Treino (A–B):** Na tela final (e durante a pausa), clicar em um trecho de compassos para praticar só aquele pedaço em loop com retomada suave.
- [x] **Modo Explorador (*Wait Mode* Opcional):** Modo secundário sem cronômetro para quando ele estiver decifrando uma música inédita pela primeira vez (a nota aguarda ele encontrá-la no teclado).
- [x] **Ajudas Visuais Graduais na Partitura:** Opção ligável/desligável de mostrar o nome da nota discreto dentro da cabeça da nota apenas nas notas fora da pauta (linhas suplementares, onde quem lê parcialmente mais trava) e ir ocultando conforme ele ganha Rank `A`/`S`.
- [x] **Detecção Acústica Polifônica Guiada (*Score-Informed FFT*):** Refinar o `MicInputAdapter` para pontuar acordes cheios com ainda mais precisão usando o espectro esperado da partitura.

### Fase 4 — Conexão Direta Roland (USB/BLE MIDI) & Maestria
*Objetivo: Latência zero, precisão de estúdio e recursos avançados do teclado semi-profissional.*
- [x] **Plug-in `WebMidiAdapter` (USB-MIDI & Bluetooth MIDI):** Conectar direto ao Roland pelo navegador (Chrome/Edge/Android/macOS), destravando leitura polifônica de 10 dedos sem interferência de ruído externo na sala.
- [x] **Dinâmica Expressiva (*Forte / Piano*):** Usando a velocidade real das teclas do Roland via MIDI, dar bônus visual quando ele respeitar as dinâmicas (`p`, `mf`, `f`) escritas na partitura!
- [x] **Modo "Gravação de Concerto":** Ao bater um recorde `S`, permitir que ele veja/ouça o replay da própria execução no Waterfall para mostrar para a família.

---

## 7. Decisões Técnicas Consolidadas

1. **Dispositivo Alvo:** **Tablet Android e Celular Android** (foco em PWA *Fullscreen Landscape*, `Screen Wake Lock API` para a tela nunca apagar durante a música, performance 60fps em GPU mobile e layout adaptativo para a altura reduzida do celular na horizontal).
2. **Hardware Musical:** **Revas KB-330** (chancela Roland Brasil) — **61 teclas sensitivas (`C2` a `C7`, 5 oitavas)**, alto-falantes estéreo 2x10W (ótimo volume limpo para o microfone na Fase 1) e porta **USB-MIDI** (compatível nativamente com Chrome no Android via cabo USB-B/USB-C OTG para a Fase 4).
3. **Notação Musical:** Padrão **`C - D - E - F - G - A - B`**, com chaveamento instantâneo na interface para **`Dó - Ré - Mi - Fá - Sol - Lá - Si`**.

---

## 8. Expansão: Estúdio de Composições Próprias
A especificação completa da nova feature de **Composições Próprias** (Home Hub `Tocar` vs. `Compor`, Piano Roll Touch Horizontal, gravação ao vivo via Mic/USB-MIDI/Touch, arraste e quantização não-destrutiva, botão *"Jogar Minha Música no Palco"* e roadmap até a **Banda Multi-Trilhas** com Teclado, Bateria, Guitarra e Baixo) está documentada em [COMPOSITION-SPEC.md](./COMPOSITION-SPEC.md).
