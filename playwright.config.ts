import { defineConfig, devices } from '@playwright/test'

const DEFAULT_DEV_PORT = 3004
const devPort = Number(process.env.E2E_DEV_PORT ?? DEFAULT_DEV_PORT)
const buildPort = Number(process.env.E2E_BUILD_PORT ?? 3204)
const devURL = `http://localhost:${devPort}`
const buildURL = `http://localhost:${buildPort}`

/** `E2E_APP=dev` o `E2E_APP=build` levanta solo ese servidor y sus proyectos; sin ella, los dos. */
const only = process.env.E2E_APP
if (only && only !== 'dev' && only !== 'build') {
  throw new Error(`E2E_APP debe ser "dev" o "build", no "${only}"`)
}

/**
 * La base de datos del entorno local es la de producción: estos valores tapan los de
 * cualquier `.env` (Next no pisa variables ya definidas, ni siquiera vacías). Sin Upstash
 * ni Google la app no los llama; Supabase apunta a un puerto local sin servicio.
 */
const fakeEnv = {
  NEXT_PUBLIC_SUPABASE_URL: 'http://127.0.0.1:59999',
  NEXT_PUBLIC_SUPABASE_ANON_KEY: 'clave-falsa',
  UPSTASH_REDIS_REST_URL: '',
  UPSTASH_REDIS_REST_TOKEN: '',
  GOOGLE_AI_API_KEY: ''
}

const devProjects = [
  { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
  { name: 'Mobile Chrome', use: { ...devices['Pixel 5'] } },
  { name: 'Mobile Safari', use: { ...devices['iPhone 12'] } }
].map((project) => ({
  ...project,
  testMatch: /\/(e2e|integration)\/.*\.spec\.ts/,
  use: { ...project.use, baseURL: devURL }
}))

const buildProject = {
  name: 'app compilada',
  testMatch: /\/produccion\/.*\.spec\.ts/,
  use: { ...devices['Desktop Chrome'], baseURL: buildURL }
}

const devServer = {
  command: `npx next dev -p ${devPort}`,
  url: devURL,
  env: fakeEnv,
  timeout: 120_000,
  reuseExistingServer: !process.env.CI && devPort === DEFAULT_DEV_PORT
}

const buildServer = {
  command: `npm run build && npx next start -p ${buildPort}`,
  url: buildURL,
  env: fakeEnv,
  timeout: 300_000,
  reuseExistingServer: false
}

export default defineConfig({
  testDir: './tests',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 1 : undefined,
  reporter: 'html',
  use: { trace: 'on-first-retry' },
  projects: [
    ...(only === 'dev' ? [] : [buildProject]),
    ...(only === 'build' ? [] : devProjects)
  ],
  webServer: [
    ...(only === 'build' ? [] : [devServer]),
    ...(only === 'dev' ? [] : [buildServer])
  ]
})
