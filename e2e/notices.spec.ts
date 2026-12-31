import { expect, test } from '@playwright/test'
import { readFile } from 'node:fs/promises'

test('both standalone documents and the distributed NOTICE retain the project and dependency licenses', async () => {
  const notice = await readFile('dist/NOTICE.txt', 'utf8')
  for (const path of [
    'LICENSE',
    ...['react', 'react-dom', 'scheduler', 'lucide-react', '@fontsource-variable/inter'].map(
      (name) => 'node_modules/' + name + '/LICENSE',
    ),
  ]) {
    const license = (await readFile(path, 'utf8')).trim()
    expect(notice.includes(license), path).toBe(true)
  }
  for (const name of ['jushuo', 'society']) {
    const html = await readFile('dist/' + name + '.html', 'utf8')
    expect(html.includes(notice.replaceAll('&', '&amp;').replaceAll('<', '&lt;')), name).toBe(true)
  }
})
