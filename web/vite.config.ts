import { svelte } from '@sveltejs/vite-plugin-svelte'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'
import path from 'node:path'

export default defineConfig({
  plugins: [tailwindcss(), svelte()],
  resolve: { alias: { $lib: path.resolve('./src/lib') } },
  server: {
    fs: { allow: ['..'] }, // copy/en.json lives at the repo root
    // In dev, the Express server (port 3000) handles the API and Auth0 routes.
    proxy: Object.fromEntries(['/api', '/login', '/signup', '/logout', '/callback']
      .map(p => [p, 'http://localhost:3000'])),
  },
})
