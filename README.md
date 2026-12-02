# SiteInsane

Site pessoal do Gustavo Gaspar. O Porsche 718 Cayman GT4 RS recebe a assinatura **Gaspar** na porta conforme a página rola. No topo, passar o mouse abre uma lente que revela a **edição Gustavo** (livery noturna + assinatura em cromo). Na seção **Giro 360°**, arrastar gira o carro por 8 ângulos.

## Rodar

```bash
npm install
npm run dev      # http://localhost:5173
npm run build    # gera dist/
```

## Onde mexer

- `src/content/site.ts`: textos, links, fotos da galeria, ficha técnica e projetos. A seção de projetos só aparece quando a lista tiver itens.
- `src/hero/placement.ts`: posição, largura e inclinação das assinaturas na porta.
- `src/hero/livery.ts`: grafismos da edição Gustavo, em coordenadas da foto (1774×887).
- `src/hero/shaders.ts`: composição dia/noite, lente, tinta na lataria, desfoque de saída.
- `src/orbit/orbitShaders.ts`: transição do giro (blur direcional, deslocamento, brilho, reflexo, vista de cima).
- `src/sections/Orbit.tsx`: arrastar/inércia, prato giratório, teclado (setas) e a volta de apresentação.
- `src/styles/tokens.css`: paleta e tipografia.

## Assets (rodar só se trocar a foto ou a fonte)

```bash
npm run assets:cutout      # recorte do carro via Vision (macOS): scripts/.cache/car-alpha.png
npm run assets:car         # máscaras, sombra, matte da borda e crops: public/car/
npm run assets:signatures  # assinaturas (Ms Madi, SIL OFL) + centerline: src/signatures/
npm run assets:orbit       # giro 360°: recorta as 7 vistas, espelha 3, corrige os textos e normaliza: public/orbit/
```

### Giro 360°

A folha `assets/source/porsche-gallery.png` tem 7 vistas. O script usa 5 como estão e espelha 3 (lateral esquerda, traseira esquerda, dianteira direita), desespelhando os textos (placas, "PORSCHE", "GT4RS") pela tabela `DECALS`. Se existir `assets/source/porsche-gallery-4k.png` (upscale 4K), ela é usada; senão o script amplia 2× localmente. Ajuste fino de tamanho por vista: `scale` em `VIEWS` (`scripts/prepare-orbit.mjs`).

O renderer aceita qualquer quantidade de quadros igualmente espaçados: para um giro contínuo, gere uma sequência (ex.: 36 ou 72 quadros) com os mesmos nomes de arquivo por ângulo e liste em `src/orbit/views.json`.

As visualizações de conferência ficam em `scripts/.cache/` (`debug-masks.png`, `sig-*.png`, `orbit-sheet.png`, `orbit-decals.png`).
