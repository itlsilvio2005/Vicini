import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

// Indirizzo pubblico del sito per l'anteprima social della home (og:image deve essere un URL assoluto).
// Ordine come in api/_dominio.js: dominio definitivo, poi quello di produzione impostato da Vercel.
function origineSito() {
  const grezzo =
    process.env.SITE_URL ||
    process.env.VITE_PUBLIC_URL ||
    (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "");
  try {
    const u = new URL(grezzo);
    return u.protocol === "https:" || u.protocol === "http:" ? u.origin : "";
  } catch {
    return "";
  }
}

/** Sostituisce %ORIGINE_SITO% in index.html (vuoto = percorso relativo, solo in locale). */
function anteprimaSocial() {
  return {
    name: "vicini-anteprima-social",
    transformIndexHtml(html) {
      return html.replaceAll("%ORIGINE_SITO%", origineSito());
    },
  };
}

export default defineConfig({
  define: {
    __VERSIONE_SITO__: JSON.stringify((process.env.VERCEL_GIT_COMMIT_SHA || "locale").slice(0, 7)),
  },
  plugins: [
    react(),
    tailwindcss(),
    anteprimaSocial(),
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
