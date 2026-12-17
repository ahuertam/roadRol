#!/usr/bin/env node
// Genera los PNG de la PWA a partir de public/icons/icon.svg.
//
// Por qué: el manifest con iconos SVG no instala bien en iOS (el
// apple-touch-icon tiene que ser PNG) y Chrome pide 192 y 512 para la
// instalación. El SVG sigue siendo la fuente de verdad; estos PNG se
// regeneran cuando cambie.
//
// Usa Chrome headless por CDP (mismo patrón que scripts/e2e.mjs). Sin
// dependencias nuevas.
//
// Uso: node scripts/make-icons.mjs
// Exit code 1 si falla.

import { spawn } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const SVG_PATH = join(ROOT, 'public', 'icons', 'icon.svg')
const OUT_DIR = join(ROOT, 'public', 'icons')

const SIZES = [
  { size: 192, name: 'icon-192.png' },                // Android / manifest
  { size: 512, name: 'icon-512.png' },                // Android / splash
  { size: 180, name: 'apple-touch-icon.png', opaque: true },  // iOS (compone sobre negro)
  { size: 512, name: 'icon-maskable-512.png', opaque: true }  // maskable: fondo a sangre
]

const CHROME_CANDIDATES = [
  process.env.CHROME_PATH,
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Chromium.app/Contents/MacOS/Chromium',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser'
].filter(Boolean)

const chromeBin = CHROME_CANDIDATES.find(p => existsSync(p))
if (!chromeBin) {
  console.error('No se encuentra Chrome. Define CHROME_PATH con la ruta al binario.')
  process.exit(1)
}

const PORT = Number(process.env.CDP_PORT || 9334)
const PROFILE = join(ROOT, 'node_modules', '.cache', 'roadrol-icons')

const svg = readFileSync(SVG_PATH, 'utf8')

// ponytail: para `purpose: maskable` el fondo tiene que llenar todo el canvas
// (la plataforma recorta las esquinas), así que el rounded rect se va.
const svgMaskable = svg.replace(/rx="\d+"/, 'rx="0"')

function htmlFor(markup) {
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><style>
html,body{margin:0;padding:0;background:transparent}
svg{width:100%;height:100%;display:block}
</style></head><body>${markup}</body></html>`
}

const chrome = spawn(chromeBin, [
  '--headless=new', `--remote-debugging-port=${PORT}`,
  `--user-data-dir=${PROFILE}`,
  '--no-first-run', '--no-default-browser-check', '--disable-gpu',
  '--hide-scrollbars', '--default-background-color=00000000',
  ...(process.getuid && process.getuid() === 0 ? ['--no-sandbox'] : []),
  'about:blank'
], { stdio: 'ignore' })

const sleep = (ms) => new Promise(r => setTimeout(r, ms))

let fail = 0
let ws

try {
  // Esperar a DevTools
  let up = false
  for (let i = 0; i < 60 && !up; i++) {
    try {
      const r = await fetch(`http://127.0.0.1:${PORT}/json/version`)
      up = r.ok
    } catch { /* todavia no responde */ }
    if (!up) await sleep(250)
  }
  if (!up) throw new Error('Chrome no arrancó DevTools')

  const res = await fetch(`http://127.0.0.1:${PORT}/json/new?about:blank`, { method: 'PUT' })
  const target = await res.json()
  ws = new WebSocket(target.webSocketDebuggerUrl)
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = j })

  let msgId = 0
  const pending = new Map()
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data)
    if (m.id && pending.has(m.id)) {
      const { resolve, reject } = pending.get(m.id)
      pending.delete(m.id)
      m.error ? reject(new Error(JSON.stringify(m.error))) : resolve(m.result)
    }
  }
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++msgId
    pending.set(id, { resolve, reject })
    ws.send(JSON.stringify({ id, method, params }))
  })

  await send('Page.enable')

  // Sin esto Chrome pone fondo blanco donde el SVG no pinta. Las esquinas
  // redondeadas tienen que ser transparentes, no blancas.
  await send('Emulation.setDefaultBackgroundColorOverride', { color: { r: 0, g: 0, b: 0, a: 0 } })

  for (const { size, name, opaque } of SIZES) {
    await send('Emulation.setDeviceMetricsOverride', {
      width: size, height: size, deviceScaleFactor: 1, mobile: false
    })
    const markup = opaque ? svgMaskable : svg
    await send('Page.navigate', {
      url: `data:text/html;charset=utf-8,${encodeURIComponent(htmlFor(markup))}`
    })
    await sleep(400)

    const shot = await send('Page.captureScreenshot', {
      format: 'png',
      clip: { x: 0, y: 0, width: size, height: size, scale: 1 },
      captureBeyondViewport: true
    })
    const out = join(OUT_DIR, name)
    writeFileSync(out, Buffer.from(shot.data, 'base64'))
    console.log(`  ✓ ${name} (${size}x${size})`)
  }
} catch (err) {
  console.error('Fallo:', err.message)
  fail++
} finally {
  chrome.kill()
}

console.log(fail > 0 ? '\n1 fallo(s)' : '\nIconos generados')
process.exit(fail > 0 ? 1 : 0)
