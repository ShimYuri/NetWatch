import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

const backendTarget = process.env.NETWATCH_API_TARGET ?? 'http://127.0.0.1:8080'
export default defineConfig({
  plugins: [react()],
  server: {
    host: '127.0.0.1',
    proxy: {
      '/api': {
        target: backendTarget,
        changeOrigin: true,
      },

      '/ws': {
        target: backendTarget,
        changeOrigin: true,
        ws: true,
      },
    },
  },
})
