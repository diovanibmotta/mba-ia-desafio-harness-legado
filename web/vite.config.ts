import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// A porta vem da linha de comando (scripts/up.sh passa --port), uma por cópia do repositório.
export default defineConfig({
  plugins: [react()],
})
