// Keep the local/offline builds intact. The Pages entry lives under a project
// directory, opens the classroom story, and loads sample data on demand.
import { copyFile, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { build } from 'vite'

const outDir = 'dist/pages'
await build({ base: './', build: { outDir } })
const index = join(outDir, 'index.html')
const page = (await readFile(index, 'utf8'))
  .replace('<html lang="zh-CN">', '<html lang="zh-CN" data-society="true" data-story="true">')
  .replace('<title>据说 · 微型社会模拟器</title>', '<title>据说 · 微型人类社会实验室 V2.1</title>')
if (!page.includes('data-society="true" data-story="true"') || /(?:src|href)="\//.test(page)) {
  throw new Error('请检查 Pages 入口和项目相对路径')
}
await writeFile(index, page)
await writeFile(join(outDir, '.nojekyll'), '')
for (const name of ['NOTICE.txt', 'society.html', 'jushuo.html']) {
  await copyFile(join('dist', name), join(outDir, name))
}
console.log('GitHub Pages 发布目录已生成', outDir)
