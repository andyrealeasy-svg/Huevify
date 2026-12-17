import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vitejs.dev/config/
export default defineConfig({
  base: './',
  plugins: [react()],
  server: {
    host: true, // Enables access from mobile phone on the same network
    port: 3000,
    hmr: false
  }
})
