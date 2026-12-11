/* Copia as bibliotecas de node_modules para vendor/, para o app abrir sem internet.
   Rode com `npm run vendor` depois de atualizar chart.js ou @fontsource/manrope. */
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const out = path.join(root, 'vendor');
const nm = (...p) => path.join(root, 'node_modules', ...p);
fs.mkdirSync(path.join(out, 'fonts'), { recursive: true });

fs.copyFileSync(nm('chart.js', 'dist', 'chart.umd.js'), path.join(out, 'chart.umd.js'));

const weights = [400, 500, 600, 700, 800];
let css = '/* Manrope (SIL Open Font License 1.1), servida localmente */\n';
for (const w of weights) {
  const file = `manrope-latin-${w}-normal.woff2`;
  fs.copyFileSync(nm('@fontsource', 'manrope', 'files', file), path.join(out, 'fonts', file));
  css += `@font-face { font-family: Manrope; font-style: normal; font-weight: ${w}; font-display: swap; src: url(fonts/${file}) format('woff2'); }\n`;
}
fs.writeFileSync(path.join(out, 'manrope.css'), css);
console.log('vendor/ atualizado');
