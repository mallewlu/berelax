import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

// berelax.space and /dev share one front door (logo, heart, mode toggle):
// both pages carry <!--landing:style--> and <!--landing:body--> markers, filled
// from src/landing/ at serve and build time, so the two stay identical.
const landing = () => ({
  name: 'berelax-landing',
  transformIndexHtml(html) {
    if (!html.includes('<!--landing:')) return html
    const dir = resolve(import.meta.dirname, 'src/landing')
    const css = readFileSync(resolve(dir, 'landing.css'), 'utf8')
    const body = readFileSync(resolve(dir, 'landing.html'), 'utf8')
    return html.replace('<!--landing:style-->', () => `<style>\n${css}</style>`).replace('<!--landing:body-->', () => body)
  },
})

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), landing()],
  build: {
    rolldownOptions: {
      input: {
        main: resolve(import.meta.dirname, 'index.html'),
        bubbleGenesis: resolve(import.meta.dirname, 'bubble-genesis.html'),
        dev: resolve(import.meta.dirname, 'dev/index.html'),
      },
      output: {
        // three.js changes far less often than app code: keep it in its own
        // long-cacheable vendor chunks (only pages that import it load them).
        // Split along three's own file boundary (three.core.js vs the WebGL
        // renderer + examples) so neither chunk exceeds the 500 kB warning.
        codeSplitting: {
          groups: [
            {
              name: 'three-core',
              test: /[\\/]node_modules[\\/]three[\\/]build[\\/]three\.core\.js$/,
              priority: 2,
            },
            {
              name: 'three',
              test: /[\\/]node_modules[\\/]three[\\/]/,
              priority: 1,
            },
          ],
        },
      },
    },
  },
})
