import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { basename } from 'node:path';
import { build } from 'esbuild';

const result = await build({
  entryPoints: ['src/client/game/index.ts', 'src/client/splash.ts', 'src/client/wend.css'],
  entryNames: '[name]',
  bundle: true,
  write: false,
  loader: { '.woff2': 'dataurl' },
  outdir: 'dist/preview',
  format: 'iife',
  target: 'es2022',
  platform: 'browser',
  minify: true,
});
const outputs = new Map(result.outputFiles.map((file) => [basename(file.path), file.text]));
await mkdir('dist/preview', { recursive: true });
for (const [name, script] of [['game', 'index.js'], ['splash', 'splash.js']]) {
  const html = await readFile(`src/client/${name}.html`, 'utf8');
  const styles = outputs.get('wend.css');
  const javascript = outputs.get(script)?.replace(/<\/script/gi, '<\\/script');
  if (!styles || !javascript) throw new Error(`Missing compiled preview assets for ${name}`);
  const inlined = html
    .replace(/<link rel="stylesheet"[^>]+>/, () => `<style>${styles}</style>`)
    .replace(/<script type="module"[^>]+><\/script>/, () => '')
    .replace('</body>', () => `<script>window.WEND_DEMO=true;${javascript}</script></body>`);
  await writeFile(`dist/preview/${name}.html`, inlined);
  // The splash doubles as the landing page when the demo is hosted.
  if (name === 'splash') await writeFile('dist/preview/index.html', inlined);
}
await copyFile('docs/assets/wend-cover.png', 'dist/preview/wend-cover.png');
console.log('Open dist/preview/index.html in a browser, or serve dist/preview as a static site.');
