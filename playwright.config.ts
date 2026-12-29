import { defineConfig } from '@playwright/test'
import { existsSync } from 'node:fs'

const executablePath =
  process.env.CHROMIUM_PATH || (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined)
export default defineConfig({
  testDir: 'e2e',
  use: {
    baseURL: 'http://127.0.0.1:4173',
    viewport: { width: 1440, height: 900 },
    launchOptions: { executablePath },
    screenshot: 'only-on-failure',
    locale: 'zh-CN',
    trace: 'retain-on-failure',
  },
  expect: { timeout: 4000 },
  timeout: 45000,
  fullyParallel: true,
  workers: 2,
  webServer: {
    command: 'npm run preview -- --host 127.0.0.1 --port 4173 --bypass-lock',
    url: 'http://127.0.0.1:4173',
    timeout: 30000,
  },
})
