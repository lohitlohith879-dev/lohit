<<<<<<< HEAD
﻿import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')

  return {
    plugins: [react()],
    build: {
      outDir: 'dist',
      sourcemap: false,
      rollupOptions: {
        output: {
          manualChunks: (id) => {
            if (
              id.includes('node_modules/react/') ||
              id.includes('node_modules/react-dom/')
            ) {
              return 'vendor'
            }

            if (id.includes('node_modules/socket.io-client/')) {
              return 'socket'
            }
          }
        }
      }
    },
    server: {
      port: 5173,
      proxy: mode === 'development' ? {
        '/api': {
          target: env.VITE_API_URL?.replace('/api', '') || 'http://localhost:5000',
          changeOrigin: true
        }
      } : undefined
    },
    define: {
      // Make env vars explicit for production builds
      __APP_VERSION__: JSON.stringify('2.0.0')
    }
  }
})

=======
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
})
>>>>>>> 1d1d60a1cf7a134fda7e699e97349a93772c6e5c
