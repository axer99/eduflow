import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
// Dev: `npm run dev` proxies API + websocket to the gateway published on :8080 by docker compose.
export default defineConfig({
  plugins: [react()],
  server: { port: 5173, proxy: { '/api': 'http://localhost:8080', '/socket.io': { target: 'http://localhost:8080', ws: true } } },
});
