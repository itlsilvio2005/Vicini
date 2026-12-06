import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  define: {
    __VERSIONE_SITO__: JSON.stringify((process.env.VERCEL_GIT_COMMIT_SHA || "locale").slice(0, 7)),
  },
  plugins: [
    react(),
    tailwindcss(),
    // Le anteprime per WhatsApp/Facebook sono servite da api/manifesto-og.js (vedi vercel.json).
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
        },
      }
    }
  }
});
