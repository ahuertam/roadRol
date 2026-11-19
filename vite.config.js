import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  plugins: [
    VitePWA({
      registerType: 'autoUpdate',
      // ponytail: icons vacíos por ahora — se añaden en fase 10
      manifest: {
        name: 'RoadRol — Director de partidas',
        short_name: 'RoadRol',
        description: 'Director de partidas de rol en el móvil',
        theme_color: '#1a1a2e',
        background_color: '#1a1a2e',
        display: 'standalone',
        orientation: 'portrait',
        start_url: '/',
        lang: 'es',
        categories: ['games', 'entertainment'],
        // ponytail: el SVG sigue siendo la fuente de verdad (scripts/make-icons.mjs
        // genera los PNG a partir de él), pero el manifest declara PNG porque
        // Chrome pide 192/512 para instalar y iOS no acepta SVG en el
        // apple-touch-icon. El 512 a sangre es el maskable.
        icons: [
          { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: '/icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          { src: '/icons/icon.svg', sizes: 'any', type: 'image/svg+xml' }
        ]
      },
      workbox: {
        // ponytail: por defecto workbox solo precachea js/css/html. Ampliamos a
        // json (packs de /samples/), jpg/svg (librería de imágenes en
        // /images/library/) y png (iconos) para que todo funcione offline tras
        // la 1ª carga.
        globPatterns: ['**/*.{js,css,html,json,jpg,svg,png}'],
        maximumFileSizeToCacheInBytes: 2 * 1024 * 1024
      },
      devOptions: { enabled: true }
    })
  ],
  server: { host: true }
})
