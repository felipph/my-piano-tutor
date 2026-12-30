# My Piano Tutor

Tutor de piano no navegador que junta **Guitar Hero**, **Synthesia** e **partitura** para o teclado **Revas KB-330** (61 teclas, `C2–C7`) em **tablet ou celular Android** na horizontal.

A música segue em fluxo contínuo: notas caem na pista, a partitura acompanha, e o app escuta o piano pelo microfone. Acertos sobem combo, multiplicador e Overdrive; erros não travam a faixa. Há modo Arcade (efeitos) e modo Zen (estudo limpo), além de quatro níveis gerados a partir do mesmo MusicXML.

## Comandos

```bash
pnpm install
pnpm dev      # http://localhost:3000
pnpm test     # Vitest
pnpm build    # build de produção Next.js
```

Outros scripts úteis: `pnpm lint`, `pnpm typecheck`, `pnpm start`.

## Como adicionar músicas `.musicxml`

O app lê **MusicXML sem compressão** (`.musicxml` ou `.xml`). Arquivos `.mxl` precisam ser exportados de novo no MuseScore como MusicXML descompactado.

**Na hora, sem alterar o código:** use o botão de importar partitura na interface e escolha o arquivo local.

**No catálogo permanente:**

1. Coloque o arquivo em `public/songs/`, por exemplo `public/songs/minha-musica.musicxml`.
2. Prefira piano a duas pautas: clave de Sol na pauta 1 (mão direita), clave de Fá na pauta 2 (mão esquerda) e `<backup>` em cada compasso.
3. Mantenha as notas entre `C2` e `C7` quando a música for para o Revas KB-330.
4. Registre a faixa em `SEED_SONGS` (`src/data/seed-songs.ts`) com `id`, título, BPM, fórmula de compasso, `xmlUrl: '/songs/minha-musica.musicxml'` e cor de destaque.
5. Rode `pnpm test`. O teste de integração em `src/engine/__tests__/seed-songs.test.ts` lista os arquivos atuais de `public/songs`; atualize essa lista ao incluir uma nova semente.

O parser gera os níveis 1–4 a partir da mesma partitura e aplica o *range guard* de 61 teclas.

## Fluxo Git

- **`dev`**: branch de desenvolvimento. Commits e PRs para `dev` disparam o CI (typecheck, lint, testes e build).
- **`main`**: produção. Abra um PR de `dev` para `main`. O merge dispara o mesmo CI e, se passar, o deploy na Vercel.

O workflow está em `.github/workflows/pipeline.yml`. A Vercel também pode publicar `main` pela integração Git do próprio painel.
