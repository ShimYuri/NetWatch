import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// 브라우저 테스트에서는 격리된 메모리 DB 백엔드로 전환한다.
const backendTarget = process.env.NETWATCH_API_TARGET ?? 'http://localhost:8080'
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
