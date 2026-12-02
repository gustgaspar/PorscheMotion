import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  build: {
    // React + GSAP + WebGL + as duas assinaturas ficam ~185 kB gzip; é o esperado para este site
    chunkSizeWarningLimit: 600,
  },
})
