// Copia as fontes do Excalidraw para public/ — o app funciona 100% offline (sem CDN).
import { cpSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

// O pacote não exporta package.json; parte do entry (dist/prod/index.js) e sobe até a raiz do pacote
let pkgDir = dirname(fileURLToPath(import.meta.resolve('@excalidraw/excalidraw')));
while (!existsSync(join(pkgDir, 'package.json'))) pkgDir = dirname(pkgDir);
const src = join(pkgDir, 'dist', 'prod', 'fonts');
const dest = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'excalidraw-assets', 'fonts');
if (!existsSync(dest)) {
  cpSync(src, dest, { recursive: true });
  console.log('✔ fontes do Excalidraw copiadas para public/excalidraw-assets');
}
