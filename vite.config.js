import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    // Nota: Per il prerendering completo (Open Graph per WhatsApp),
    // configura vite-plugin-prerender o react-snap in fase di deploy.
    // Vedi CONFIGURAZIONE_OPEN_GRAPH.md per dettagli.
  ],
  server: {
    host: "0.0.0.0",
    port: 3001,
    strictPort: true,
    hmr: {
      port: 3001,
    },
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) return;
          if (/node_modules\/(react|react-dom|react-router|react-router-dom|scheduler)\//.test(id)) return 'vendor';
          if (id.includes('node_modules/@supabase/')) return 'supabase';
          if (id.includes('node_modules/leaflet/')) return 'leaflet';
        },
      }
    }
  }
});
