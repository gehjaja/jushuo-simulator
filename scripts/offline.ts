// Build a local file:// edition from the production bundle. No network, fetch or service worker.
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { build } from 'vite'

// Online visits load the requested lab on demand. Build the self-contained
// editions in memory, without creating external dynamic imports or preload links.
const standalone = await build({
  logLevel: 'error',
  build: {
    write: false,
    modulePreload: false,
    cssCodeSplit: false,
    rolldownOptions: { output: { codeSplitting: false } },
  },
})
if (Array.isArray(standalone) || !('output' in standalone)) throw new Error('无法生成离线文件')
const files = new Map(
  standalone.output.map((f) => [f.fileName, Buffer.from(f.type === 'chunk' ? f.code : f.source)]),
)
if (standalone.output.filter((f) => f.type === 'chunk').length !== 1)
  throw new Error('离线脚本必须合为单文件')
const load = (url: string) => files.get(url.replace(/^\//, '')) ?? readFileSync(join('dist', url))
function embed(url: string) {
  const mime = url.endsWith('.woff2') ? 'font/woff2' : 'image/svg+xml'
  return 'data:' + mime + ';base64,' + load(url).toString('base64')
}
const notice = [
  '据说 · jushuo-simulator\n\n' + readFileSync('LICENSE', 'utf8'),
  ...['react', 'react-dom', 'scheduler', 'lucide-react', '@fontsource-variable/inter'].map(
    (name) => name + '\n\n' + readFileSync(join('node_modules', name, 'LICENSE'), 'utf8'),
  ),
].join('\n\n')
const html = load('index.html')
  .toString()
  .replace(/<script type="module"[^>]* src="([^"]+)"[^>]*><\/script>/g, (_, src) => {
    const body = load(src)
      .toString()
      .replace(/<\/script/gi, '<\\/script')
    return '<script type="module">' + body + '</script>'
  })
  .replace(/<link rel="stylesheet"[^>]* href="([^"]+)"[^>]*>/g, (_, href) => {
    const css = load(href)
      .toString()
      .replace(/url\(["']?(\/[^)"']+)["']?\)/g, (_, path) => 'url(' + embed(path) + ')')
    return '<style>' + css + '</style>'
  })
  .replaceAll('/mark.svg', embed('/mark.svg'))
  .replace(
    '</body>',
    () =>
      '<template id="third-party-notices">' +
      notice.replaceAll('&', '&amp;').replaceAll('<', '&lt;') +
      '</template></body>',
  )
writeFileSync('dist/jushuo.html', html)
writeFileSync(
  'dist/society.html',
  html.replace('<html lang="zh-CN">', '<html lang="zh-CN" data-society="true">'),
)
writeFileSync('dist/NOTICE.txt', notice)
console.log('离线版已生成  dist/jushuo.html  dist/society.html')
