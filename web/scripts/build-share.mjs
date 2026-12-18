// 打一个「分享版」：给没有开发环境的人一个能直接打开的静态页面（比如发布成 Claude Artifact）。
// 和开发版的区别：
// - 资源路径都是相对的（base: './'），放在任何子路径下都能打开；
// - 不带 MediaPipe 的 wasm 和模型（分享环境里没有摄像头，演示展厅用不到它们）；
// - CSS 内联进页面，入口脚本是同目录下的 assets/*.js。
// 用法：node scripts/build-share.mjs  → 输出到 dist-share/
import { build } from 'vite';
import { mkdir, cp, readFile, writeFile, readdir } from 'node:fs/promises';
import { join, resolve, dirname } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const out = join(root, 'dist-share');

await build({
  root,
  base: './',
  configFile: false,
  define: { 'import.meta.env.VITE_STATIC_SHARE': JSON.stringify('true') },
  publicDir: false,
  logLevel: 'warn',
  build: { outDir: out, emptyOutDir: true, target: 'es2022', assetsInlineLimit: 0, rollupOptions: { input: join(root, 'index.html') } },
});

// 四间展厅、底图和建筑与展品一起发布，保留原图和照片著作权说明。
for (const name of ['exhibits', 'mimi.svg', 'tour/rooms', 'tour/map-models/paper.png',
  ...['tokyo', 'seoul', 'london', 'newyork'].map(city => 'models/map.' + city + '.glb')]) {
  const dest = join(out, name);
  await mkdir(dirname(dest), { recursive: true });
  await cp(join(root, 'public', name), dest, { recursive: true });
}

// 把 CSS 内联，去掉 html/head/body 外壳，只留页面内容（Artifact 会自己包一层）
let html = await readFile(join(out, 'index.html'), 'utf8');
html = html.replaceAll('"/mimi.svg"', '"./mimi.svg"');
const cssLinks = [...html.matchAll(/<link rel="stylesheet"[^>]*href="(\.\/assets\/[^"]+\.css)"[^>]*>/g)];
for (const m of cssLinks) {
  const css = await readFile(join(out, m[1]), 'utf8');
  html = html.replace(m[0], `<style>\n${css}\n</style>`);
}
const title = html.match(/<title>[\s\S]*?<\/title>/)?.[0] || '<title>跟着咪去看展</title>';
const head = html.split(/<body[^>]*>/)[0];
const body = html.split(/<body[^>]*>/)[1].split('</body>')[0];
const headTags = [...head.matchAll(/<(?:link[^>]*>|style>[\s\S]*?<\/style>|script[^>]*>[\s\S]*?<\/script>|meta name="description"[^>]*>)/g)].map(m => m[0]);
const page = ['<!doctype html>', '<meta charset="utf-8">', title,
  '<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">',
  '<meta name="claude:viewport-fit-sides" content="cover">', ...headTags, body].join('\n');
await writeFile(join(out, 'index.html'), page);

const files = [];
async function walk(dir, rel = '') {
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const p = join(dir, e.name), r = rel ? `${rel}/${e.name}` : e.name;
    if (e.isDirectory()) await walk(p, r); else if (r !== 'index.html') files.push(r);
  }
}
await walk(out);
await writeFile(join(out, 'files.json'), JSON.stringify(files, null, 1));
console.log(`分享版已输出到 ${out}，${files.length} 个附带文件`);
