# My Piano Tutor — Especificação: Estúdio de Composições Próprias

> **Visão da Feature:** Transformar o **My Piano Tutor** de um palco de prática em um **estúdio criativo completo**, onde o jovem pianista pode gravar suas próprias ideias musicais no tempo real em que toca (via Microfone no Revas KB-330, cabo USB-MIDI ou toque na tela), ajustar notas arrastando com o dedo, visualizar sua criação escrita em partitura de verdade e **jogar a própria música no Palco Guitar Hero com chamas, combos e fogos de artifício**!

---

## 1. Princípios de Design & Ergonomia (Android Landscape + TEA Nível 1)

Todas as decisões foram validadas em conjunto visando um **pianista de 10 anos (TEA Nível 1)** usando **tablet ou celular Android na horizontal** apoiado no **Revas KB-330 (61 teclas, `C2–C7`)**:

1. **Orientação Horizontal Prioritária (Aviso Gentil):**
   - Tanto o **Palco** quanto o **Estúdio** são otimizados para modo **Paisagem (*Landscape*)**.
   - Se o aparelho for segurado na vertical (`height > width && width < 700px`), exibe um overlay limpo e animado: **"📱 Gire o aparelho para a horizontal para a melhor experiência"**, sempre com um botão discreto *"Continuar na vertical mesmo assim"* para nunca travar o usuário.
2. **Zero Medo de Errar (Criatividade Sem Perfeccionismo Paralizante):**
   - Gravação **não destrutiva** com auto-save contínuo, pilha de **Desfazer / Refazer (`30 passos`)**, botão **`⧉ Duplicar Composição`** para testar variações sem risco, e ajuste manual/automático do tempo após gravar.
3. **Alvos de Toque Grandes (`44px–52px`) & Zero Notas Acidentais:**
   - Separação clara entre **`✋ Mover/Editar`** (arrastar o fundo faz *scroll* suave sem criar nota acidental!) e **`✏️ Desenhar`** (toque na célula cria/apaga nota com som imediato).
4. **Zero Atrito ao Criar:**
   - Tocar em **"➕ Nova Composição"** abre o estúdio **instantaneamente pronto para tocar e gravar** (`100 BPM`, compasso `4/4`, `8 compassos` iniciais que se expandem automaticamente conforme ele grava além do fim, título editável como *"Minha Música #1"*).

---

## 2. Fluxo de Entrada & Navegação (Home Hub)

Ao abrir o aplicativo (ou logo após desbloquear o **Portal da Melodia Secreta de 6 Notas**):

```mermaid
flowchart LR
    OPEN["Abertura / Portal 6 Notas"] --> HUB["Home Hub (Paisagem)\n2 Cartões Grandes de Toque"]
    HUB -->|"🎸 Tocar Música"| STAGE["Palco Guitar Hero\n(Ocarina of Time + Busca Online + Minhas Composições)"]
    HUB -->|"🎼 Compor Música"| STUDIO["Estúdio de Composição\n(Piano Roll Touch + Partitura)"]
    STUDIO -->|"🎸 Jogar Minha Música!"| STAGE
    STAGE <-->|"Botão Rápido no Topo"| STUDIO
```

- **Home Hub:** Exibe o perfil ativo no topo e dois cartões amplos e táteis:
  - **🎸 Tocar Música (Palco):** Abre o Palco Guitar Hero com o catálogo *Ocarina of Time*, Busca Online e a aba *Minhas Composições*.
  - **🎼 Compor Música (Estúdio):** Mostra um botão grande **"➕ Nova Composição"** e a lista das composições salvas dele (com data, BPM, botão `✏️ Editar`, `⧉ Duplicar`, `🎸 Tocar no Palco` e `🗑️ Apagar`).
- **Troca Rápida Sem Voltar ao Hub:** Um botão touch (`min-h-[44px]`) no cabeçalho permite alternar diretamente entre **Palco** e **Estúdio** a qualquer momento.

---

## 3. Estúdio de Composição — UX & Interação Touch

### 3.1 Piano Roll Touch Horizontal (Editor Principal)
- **Eixo X (Linear no Tempo):** Régua superior de compassos (`1, 2, 3...`) e subdivisões configuráveis (`1/4`, `1/8`, `1/16`), onde tocar na régua reposiciona a agulha (*Playhead*) instantaneamente.
- **Eixo Y (Janela Vertical Confortável de ~2 Oitavas):**
  - Em vez de espremer 61 linhas minúsculas, o Piano Roll exibe **~2 oitavas confortáveis por vez** (padrão inicial `C4–C6`, altura `~22–28px` por nota — fácil de arrastar com o dedo!), com régua lateral de piano clicável (exibindo `C-D-E` ou `Dó-Ré-Mi` conforme preferência do perfil).
  - **Botões grandes `▲ +1 Oitava` / `▼ -1 Oitava`** e **`🎯 Enquadrar Notas`** (centraliza automaticamente a faixa vertical exatamente nas notas que ele gravou, cobrindo toda a extensão `C2–C7` do Revas KB-330).
- **2 Ferramentas Grandes (`48px`) no Topo:**
  - **`✋ Mover / Editar` (Padrão):**
    - Arrastar o corpo de uma barra move livremente (ou com **Imã `🧲`** opcional) no tempo (eixo X) e na altura (eixo Y, tocando a nota nova como preview!).
    - Puxar a **alça direita (`18px` de alvo touch)** de uma barra selecionada estica ou encurta a duração.
    - Tocar em uma barra a seleciona e mostra uma mini-barra flutuante grande (`44px`) com **`🗑️ Apagar`** e **`⧉ Duplicar`**.
    - Arrastar no fundo vazio da grade faz **scroll horizontal/vertical suave** (nunca cria nota sem querer).
  - **`✏️ Desenhar`:**
    - Tocar em qualquer célula vazia insere uma nota na duração da grade atual (soando imediatamente no `PianoSynth`).
    - Tocar sobre uma nota existente a apaga com 1 toque.

### 3.2 Visualização da Partitura no Estúdio
- Por padrão, o **Piano Roll ocupa 100% da área útil** (máximo espaço para os dedos no celular e tablet).
- Um botão touch no topo alterna com 1 toque entre:
  - **`🎹 Piano Roll`** (padrão em celular e tablet)
  - **`🎼 Partitura`** (renderiza a composição em tempo real no `SheetMusicView` com OSMD + cursor colorido na cabeça da nota durante o playback!)
  - **`◫ Split`** *(disponível em tablets com altura útil suficiente: Partitura compacta no topo + Piano Roll embaixo)*

---

## 4. Gravação em Tempo Real, Metrônomo & Quantização

### 4.1 Entradas Plugáveis Unificadas (`NoteEventBus`)
O Estúdio reaproveita 100% a camada plugável já existente no app:
- **Microfone (`MicInputAdapter`):** Escuta o Revas KB-330 ao vivo (com compensação automática de latência padrão de `45ms`, ajustável em configurações do estúdio).
- **USB-MIDI / BLE-MIDI (`WebMidiAdapter`):** Grava acordes completos (polifonia de 10 dedos) e dinâmica real (*velocity*) com `<3ms` de latência assim que o cabo OTG estiver conectado.
- **Teclado Virtual / Régua Lateral / Grade Touch:** Permite gravar ou retocar notas mesmo sem o teclado físico por perto.

### 4.2 Fluxo de Gravação (`🔴 Gravar`)
1. Ao tocar em **`🔴 Gravar`**:
   - Dispara **1 compasso de contagem regressiva visual + sonora** (`1 - 2 - 3 - 4`) antes de começar a registrar na posição atual da agulha (*Playhead*).
   - **Expansão Automática:** Se o músico continuar tocando ao chegar no último compasso, o estúdio adiciona automaticamente +4 compassos em tempo real sem interromper o *flow*!
   - **Modo `➕ Somar (Overdub)` (Padrão):** Preserva as notas já existentes e soma as novas notas gravadas (ótimo para gravar compassos 1–4, ouvir e depois continuar nos compassos 5–8 ou adicionar harmonia).
   - **Modo `🔁 Substituir Trecho` (Opcional):** Limpa as notas anteriores apenas no intervalo temporal percorrido pela agulha durante aquela tomada.
   - **Desfazer Nota a Nota:** As notas gravadas entram sequencialmente na pilha de **`↩️ Desfazer (Undo)`** (até 120 passos), permitindo desfazer **uma nota por vez** (e usar `🗑️ Limpar` com confirmação para apagar tudo de uma vez).

### 4.3 Metrônomo Seguro para Microfone
- **Metrônomo Visual Forte:** Indicador luminoso pulsante (`● ○ ○ ○` acompanhando `4/4`, `3/4` ou `6/8`) + destaque vertical do tempo atual na grade.
- **Clique Sonoro Opcional & Limpo:** Pulso percussivo curto em frequência aguda (`~2600Hz` / `~3400Hz`, fora da faixa fundamental `65Hz–2100Hz` do detector MPM do piano), com botão de silenciar o clique caso esteja gravando com o microfone do Android sem fones de ouvido.

### 4.4 Tempo Bruto vs. Quantização Não-Destrutiva
- **Gravação Fiel ao Tempo Tocado:** Cada nota guarda `startBeat` e `durationBeats` em ponto flutuante contínuo (ex.: `startBeat = 1.07`, `durationBeats = 0.43`), já compensando a latência da fonte (`sourceLatencyMs`).
- **Imã ao Arrastar (`🧲 Snap: 1/4 | 1/8 | 1/16 | Livre`):** Quando ele arrasta uma nota com o dedo, pode deixar o imã ligado para "grudar" exatamente no tempo da grade, ou `Livre` para posicionamento fino.
- **Botão `"🧲 Encaixar no Tempo"` (Quantizar):** Alinha todas as notas (ou a seleção) para a subdivisão ativa da grade (`1/4`, `1/8` ou `1/16`) — totalmente reversível com `↩️ Desfazer`!
- **Quantização Visual Não-Destrutiva para Partitura / `.musicxml`:** Mesmo que o usuário mantenha o tempo bruto livre no Piano Roll, o conversor `compositionToMusicXml()` aplica um arredondamento limpo (`1/16` ou grade ativa) **apenas na geração do MusicXML**, garantindo que a partitura no OSMD e a exportação `.musicxml` fiquem sempre legíveis, sem fusas/pausas quebradas!

---

## 5. Integração com o Palco, Persistência & Exportação

- **Botão `"🎸 Jogar Minha Música!"`:** Converte a composição ativa via `compositionToMusicXml()`, salva/atualiza o registro na biblioteca pessoal e abre direto o **Palco Guitar Hero** — com Waterfall 60fps, Partitura colorindo cada nota em tempo real, Fogos de Artifício no modo Arcade, Níveis automáticos e pontuação até Rank `S+`!
- **Auto-Save Contínuo (IndexedDB):** Nova object store `'compositions'` em `src/storage/profile-store.ts` vinculada ao `profileId` ativo (com fallback em memória para SSR/testes). Toda alteração salva automaticamente com debounce de `400ms` (indicador discreto `"✓ Salvo"`).
- **Histórico Undo / Redo:** Pilha em memória de até **30 snapshots** da composição ativa (`↩️ Desfazer` / `↪️ Refazer`).
- **Duplicar & Exportar:**
  - **`⧉ Duplicar`** cria uma cópia independente (*"Minha Música #1 (Cópia)"*).
  - **`⬇ Exportar .musicxml`** (Fase C1) e **`⬇ Exportar .mid`** (Fase C2) permitem enviar a partitura/áudio para o professor de piano ou família.

---

## 6. Arquitetura & Modelo de Dados (Pronto para Banda Multi-Trilhas)

Para suportar a evolução futura para **várias trilhas com instrumentos (Teclado, Bateria, Guitarra, Baixo)** sem nenhuma migração destrutiva, o modelo nasce multi-trilhas por design (exibindo 1 trilha de piano na Fase C1):

```typescript
export type TrackInstrument = 'piano' | 'drums' | 'guitar' | 'bass';

export type GridSubdivision = 1 | 2 | 4; // beats divisor: 1 = 1/4 (semínima), 2 = 1/8 (colcheia), 4 = 1/16 (semicolcheia)

export interface CompositionNote {
  id: string;
  midiNote: number;      // 36..96 (Revas KB-330) ou mapa GM Drum quando instrument === 'drums'
  startBeat: number;     // 0-based em semínimas (ex.: 0.0 = Compasso 1 Tempo 1; 4.5 = Compasso 2 Tempo 1&)
  durationBeats: number; // Em semínimas (ex.: 0.5 = colcheia, 1.0 = semínima, 2.0 = mínima)
  velocity: number;      // 0.0..1.0
}

export interface CompositionTrack {
  id: string;
  name: string;               // Ex.: "Teclado Principal"
  instrument: TrackInstrument; // 'piano' na Fase C1; 'drums' | 'guitar' | 'bass' na Fase C3
  color: string;              // Cor das barras no Piano Roll
  volume: number;             // 0.0..1.0
  muted: boolean;
  solo: boolean;
  notes: CompositionNote[];
}

export interface CompositionDocument {
  id: string;
  profileId: string;
  title: string;
  bpm: number; // 50..180 (padrão 100)
  timeSignature: { beats: number; beatType: number }; // 4/4, 3/4, 6/8
  measureCount: number; // Mínimo 8; cresce automaticamente durante gravação
  gridSubdivision: GridSubdivision; // 1 (1/4), 2 (1/8), 4 (1/16)
  tracks: CompositionTrack[]; // 1 trilha 'piano' na Fase C1; multi-trilhas na Fase C3
  createdAt: number;
  updatedAt: number;
}
```

### Módulos Previstos (Desacoplados)
- `src/engine/composition-engine.ts`:
  - `quantizeNotes(notes, gridSubdivision)` (puro, imutável para Undo/Redo)
  - `compositionToMusicXml(doc)` (gera `<score-partwise version="4.0">` limpo com quantização visual não-destrutiva, divisão automática Treble/Bass `<staff>1/2</staff>` no ponto `C4` = MIDI 60, pronto para OSMD e para o Palco Guitar Hero!)
  - `compositionToMidiBuffer(doc)` (Fase C2 — exportação Standard MIDI `.mid`)
- `src/storage/profile-store.ts`:
  - `listCompositions(profileId)`, `saveComposition(doc)`, `deleteComposition(id)`, `duplicateComposition(id)`
- `src/components/HomeHub.tsx`: Tela inicial com os 2 cartões grandes (`🎸 Tocar Música` vs `🎼 Compor Música`) + lista rápida das composições do perfil.
- `src/components/LandscapeGuard.tsx`: Aviso gentil de rotação horizontal para celular/tablet em modo retrato.
- `src/components/CompositionStudio.tsx` + `src/components/PianoRollCanvas.tsx`: Editor Piano Roll Touch 60fps, gravação ao vivo (Mic/MIDI/Touch), metrônomo visual+sonoro, ferramentas `✋ Mover` / `✏️ Desenhar`, Undo/Redo, visualização `🎼 Partitura`, Export `.musicxml` e botão `🎸 Jogar no Palco`.

---

## 7. Roadmap de Implementação (Composições Próprias)

### Fase C1 — Estúdio v1 (1 Trilha Piano + Home Hub + Jogar no Palco)
- [x] **Contratos & Persistência:** Tipos `CompositionDocument`/`CompositionTrack` em `src/types/music.ts` + object store `'compositions'` em IndexedDB (`profile-store.ts`) com auto-save contínuo e duplicação.
- [x] **Motor de Composição (`composition-engine.ts`):** Quantização configurável (`1/4`, `1/8`, `1/16`), compensação de latência na captura, gerador `compositionToMusicXml()` (com quantização visual não-destrutiva para partitura sempre legível) + testes unitários Vitest.
- [x] **Home Hub & Orientação Horizontal:** Tela inicial (`HomeHub.tsx`) com cartões `🎸 Tocar Música` / `🎼 Compor Música`, troca rápida no topo e `LandscapeGuard.tsx` (aviso gentil para girar o aparelho para a horizontal).
- [x] **Estúdio Piano Roll Touch (`CompositionStudio.tsx` + `PianoRollCanvas.tsx`):**
  - Janela vertical confortável de ~2 oitavas (`▲/▼ Oitava` + `🎯 Enquadrar Notas` nas 61 teclas `C2–C7`).
  - Ferramentas touch `48px` (`✋ Mover/Editar` com arraste de tempo/altura/duração + scroll no fundo vazio, e `✏️ Desenhar`).
  - Gravação ao vivo via Mic / USB-MIDI / Teclado Touch em `➕ Somar (Overdub)` ou `🔁 Substituir`, contagem de 1 compasso, expansão automática de compassos e metrônomo visual + clique agudo seguro para microfone.
  - Botão `🧲 Encaixar no Tempo`, pilha `↩️ Desfazer / ↪️ Refazer` (30 passos), toggle `🎹 Piano Roll ⇄ 🎼 Partitura` (`Split` no tablet), exportação `.musicxml` e **`🎸 Jogar Minha Música no Palco`**.

### Fase C2 — Produtividade Criativa & Acabamento
- [ ] **Copiar / Colar / Duplicar Compassos:** Selecionar um bloco (ex.: Compassos 1–4) e duplicar em 1 toque para montar estrofes e refrões rapidamente.
- [ ] **Gravação em Loop por Trecho:** Repetir um trecho de 2–4 compassos em ciclo para improvisar até acertar a frase perfeita.
- [ ] **Guia de Escala Opcional na Grade:** Destacar suavemente as linhas pertencentes à escala escolhida (ex.: *Dó Maior*, *Ré Menor — estilo Zelda*, *Pentatônica*) ajudando o compositor a descobrir melodias harmoniosas.
- [ ] **Exportação `.mid` (Standard MIDI):** Baixar a composição também em formato `.mid` compatível com qualquer DAW ou teclado.

### Fase C3 — Banda Multi-Trilhas (Teclado, Bateria, Guitarra, Baixo)
- [ ] **Gerenciador de Trilhas + Mixer Touch:** Adicionar/remover trilhas na interface usando `tracks[]`, com cor por instrumento, slider de **Volume**, **Mute** e **Solo** por trilha.
- [ ] **Sintetizadores Web Audio por Instrumento:**
  - **🎹 Teclado / Piano** (harmônico existente + Electric Piano)
  - **🥁 Bateria** (grade percussiva dedicada: Bumbo, Caixa, Chimbal Fechado/Aberto, Prato Crash, Tons)
  - **🎸 Guitarra** (timbre dedilhado/plucked Karplus-Strong / harmônico brilhante)
  - **🎸 Baixo** (grave encorpado e limpo para sustentar a harmonia)
- [ ] **Tocar com a Banda no Palco:** Ao enviar uma composição multi-trilhas para o Palco Guitar Hero, ele escolhe a trilha de Teclado para jogar no Waterfall enquanto **Bateria, Guitarra e Baixo tocam juntos como banda de apoio**!
