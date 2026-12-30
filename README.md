# My Piano Tutor

Tutor de piano no navegador que junta **Guitar Hero**, **Synthesia** e **partitura** para o teclado **Revas KB-330** (61 teclas, `C2–C7`) em **tablet ou celular Android** na horizontal.

A faixa pode seguir em fluxo contínuo ou pausar no Modo Explorador. Notas caem na pista, a partitura acompanha, e o app escuta o piano pelo microfone ou por USB/BLE-MIDI. Acertos sobem combo, multiplicador e Overdrive; erros não travam a música. Há modo Arcade (efeitos) e modo Zen (estudo limpo), além de quatro níveis gerados a partir da mesma partitura.

## Recursos

- **Portal da Melodia Secreta:** login com 6 notas (invariante de oitava), presets como *Saria's Song*, PIN de 4 dígitos opcional e **Modo Livre (Entrar Direto)**. `C2` limpa os cristais.
- **Biblioteca persistente:** importe `.musicxml`, `.xml`, `.mxl`, `.mid` ou `.midi`. As faixas ficam salvas no perfil, com exclusão e recorde pessoal.
- **Fluxo ⇄ Explorador:** no Fluxo a música segue no ritmo Guitar Hero; no Explorador o relógio pausa na linha de impacto até a tecla certa ser tocada.
- **Ajudas de leitura:** `Dicas: Supl.` mostra o nome só nas notas fora da pauta; `Todas` e `Off` aumentam ou removem essa ajuda.
- **USB-MIDI / BLE-MIDI:** no Chrome (Android ou desktop), o botão MIDI conecta o Revas KB-330 por cabo USB-OTG ou Bluetooth, com latência menor que o microfone.
- **Replay de concerto:** ao terminar, **▶ Assistir Meu Replay** reproduz a melhor execução salva daquele nível.

## Comandos

```bash
pnpm install
pnpm dev      # http://localhost:3000
pnpm test     # Vitest
pnpm build    # build de produção Next.js
```

Outros scripts úteis: `pnpm lint`, `pnpm typecheck`, `pnpm start`.

## Como adicionar músicas

**Na hora, sem alterar o código:** use **Importar Partitura ou MIDI** e escolha `.musicxml`, `.xml`, `.mxl`, `.mid` ou `.midi`. A música entra na biblioteca do perfil ativo.

**No catálogo permanente:**

1. Coloque um MusicXML sem compressão em `public/songs/`, por exemplo `public/songs/minha-musica.musicxml`.
2. Prefira piano a duas pautas: clave de Sol na pauta 1 (mão direita), clave de Fá na pauta 2 (mão esquerda) e `<backup>` em cada compasso.
3. Mantenha as notas entre `C2` e `C7` quando a música for para o Revas KB-330.
4. Registre a faixa em `SEED_SONGS` (`src/data/seed-songs.ts`) com `id`, título, BPM, fórmula de compasso, `xmlUrl: '/songs/minha-musica.musicxml'` e cor de destaque.
5. Rode `pnpm test`. O teste de integração em `src/engine/__tests__/seed-songs.test.ts` lista os arquivos atuais de `public/songs`; atualize essa lista ao incluir uma nova semente.

O parser gera os níveis 1–4 a partir da mesma partitura e aplica o *range guard* de 61 teclas.

## Fluxo Git

- **`dev`**: branch de desenvolvimento. Commits e PRs para `dev` disparam o CI (typecheck, lint, testes e build).
- **`main`**: produção. Abra um PR de `dev` para `main`. O merge dispara o mesmo CI e, se passar, o deploy na Vercel.

O workflow está em `.github/workflows/pipeline.yml`. A Vercel também pode publicar `main` pela integração Git do próprio painel.
