import { fileURLToPath, URL } from 'node:url'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'

const API = 'http://127.0.0.1:8080' // the Go server: go run ./cmd/api -no-browser

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  // The build goes straight into the folder the Go program embeds.
  build: { outDir: '../frontend/dist', emptyOutDir: true },
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: API,
        changeOrigin: true,
        // The server refuses requests whose Origin is not its own address, so present it as its own.
        configure: (proxy) => proxy.on('proxyReq', (req) => req.setHeader('origin', API)),
      },
    },
  },
})
