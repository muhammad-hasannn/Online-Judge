import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    // If 5173 is busy, fail loudly instead of silently moving to 5174.
    // The backend only allows the origin http://localhost:5173 (CORS).
    strictPort: true,
  },
})
