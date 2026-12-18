// npm run build:offline → 可用浏览器双击打开的单文件版。无相机、无服务器。
import { build } from 'vite';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { join, extname, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const out = join(root, 'dist-offline');
const assets = Object.create(null);
const types = { '.jpg': 'image/jpeg', '.png': 'image/png', '.json': 'application/json', '.glb': 'model/gltf-binary' };
const read = name => readFile(join(root, 'public', name));
async function include(name) {
  const bytes = await read(name);
  assets[name] = [types[extname(name)], bytes.toString('base64')];
  return name.endsWith('.json') ? JSON.parse(bytes) : null;
}
const { cards } = await include('exhibits/index.json');
for (const card of cards) {
  const dir = 'exhibits/' + card.id + '/';
  const ex = await include(dir + 'exhibit.json');
  await include(dir + (ex.image || 'art.jpg'));
  await include(dir + (ex.thumb || 'thumb.jpg'));
}
for (const id of ['tokyo-stair', 'seoul-path', 'london-room4', 'ny-engelhard']) {
  const dir = 'tour/rooms/' + id + '/';
  const room = await include(dir + 'room.json');
  await include(dir + room.photo);
  await include('models/map.' + room.city + '.glb');
}
await include('tour/map-models/paper.png');

// 只在离线构建中改写本地文件引用。保留原来的卡片、展签、镜头和场景代码。
// 路径写法有调整时中止构建，以免生成缺图的网页。
const paths = {
  'app/main.js': [
    [/(fetch\()(`\$\{BASE\}exhibits\/index\.json`)(\))/, '$1mimiFile($2)$3'],
    [/(fetch\()(`\$\{BASE\}exhibits\/\$\{id\}\/exhibit\.json`)(\))/, '$1mimiFile($2)$3'],
    [/(ex\.imageUrl = )([^;\n]+);/, '$1mimiFile($2);'],
    [/(ex\.thumbUrl = )([^;\n]+);/, '$1mimiFile($2);'],
    [/(const thumb = )(`\$\{BASE\}exhibits\/[^\n]+`);/, '$1mimiFile($2);'],
    [/const listener = createListener\([^\n]+;/, 'const listener = null;'],
  ],
  'app/tour.js': [
    [/(fetch\()(`\$\{BASE\}tour\/rooms\/\$\{id\}\/room\.json`)(\))/, '$1mimiFile($2)$3'],
    [/(paperBase: )(`\$\{BASE\}tour\/map-models\/paper\.png`)/, '$1mimiFile($2)'],
  ],
  'tour/map.js': [
    [/(const url = )(`\$\{modelBase\}map\.\$\{b\.city\}\.glb`);/, '$1mimiFile($2);'],
    ['if (!(await hasModel(url)) || disposed)', 'if (disposed)'],
  ],
  'tour/room.js': [
    [/(const photo = await loadImage\()(joinUrl\([^\n]+\))(\);)/, '$1mimiFile($2)$3'],
  ],
};
const bundled = await build({
  root, configFile: false, base: './', publicDir: false, logLevel: 'error',
  define: { 'import.meta.env.VITE_STATIC_SHARE': JSON.stringify('true') },
  plugins: [{
    name: 'mimi-embed', enforce: 'pre',
    transform(code, id) {
      const key = id.replaceAll('\\', '/').split('/src/').at(-1);
      if (!Object.hasOwn(paths, key)) return;
      for (const [from, to] of paths[key]) {
        const result = code.replace(from, to);
        if (result === code) this.error('无法定位离线资源 ' + key + ' ' + from);
        code = result;
      }
      return code;
    },
  }],
  build: {
    write: false, target: 'es2022', modulePreload: false, cssCodeSplit: false,
    rollupOptions: { input: join(root, 'index.html'), output: { inlineDynamicImports: true } },
  },
});
const entry = bundled.output.find(item => item.type === 'chunk' && item.isEntry);
const css = bundled.output.find(item => item.fileName.endsWith('.css'));
const page = bundled.output.find(item => item.fileName === 'index.html');
if (!entry || !page || !css || entry.imports.length || entry.dynamicImports.length)
  throw Error('离线版需要单个脚本和内联样式');
const icon = 'data:image/svg+xml;base64,' + (await read('mimi.svg')).toString('base64');

// 同一资源只解码一次。Blob 地址由浏览器在文档关闭后回收。
function mimiFile(url) {
  const path = url.replace(/^\.?\//, '');
  const entry = mimiData[path];
  if (!entry) throw Error('缺少离线资源 ' + path);
  if (typeof entry === 'string') return entry;
  const [type, base64] = entry;
  const raw = atob(base64);
  const bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return mimiData[path] = URL.createObjectURL(new Blob([bytes], { type })) + '#' + path;
}
const script = 'const mimiData=' + JSON.stringify(assets) + ';\n' + mimiFile.toString() + '\n' + entry.code;
const html = page.source
  .replace(/<link[^>]*?fonts\.(googleapis|gstatic)\.com[^>]*>\s*/g, '')
  .replace(/"\.?\/mimi\.svg"/g, '"' + icon + '"')
  .replace(/<link rel="stylesheet"[^>]*>/, () => '<style>' + css.source + '</style>')
  .replace(/<script type="module"[^>]*><\/script>/, () => '<script type="module">\n' +
    script.replace(/<\/script/gi, '<\\/script') + '\n</script>');
if (html.length < script.length || html.includes('src="./assets/')) throw Error('资源未完整内嵌');
await mkdir(out, { recursive: true });
const dest = join(out, '跟着咪去看展.html');
await writeFile(dest, html);
console.log('已导出 ' + dest + '，内嵌 ' + Object.keys(assets).length + ' 项资源');
