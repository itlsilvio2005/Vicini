import { Helmet } from "react-helmet-async";
import type { Manifesto } from "./data";
import { VistaManifesto } from "./Bacheca";

export const CHIAVE_ANTEPRIMA = "vicini:anteprima-manifesto";

function leggi(): Manifesto | null {
  try {
    const g = JSON.parse(sessionStorage.getItem(CHIAVE_ANTEPRIMA) ?? "null");
    return g && typeof g === "object" && typeof g.nome === "string" ? (g as Manifesto) : null;
  } catch {
    return null;
  }
}

/**
 * Anteprima dell'editor: la STESSA pagina pubblica del manifesto (VistaManifesto), dentro un riquadro
 * largo come un telefono o come un computer. Legge solo i dati che l'editor ha appena messo nella
 * sessione del browser: non chiama il database e non contiene recapiti della famiglia.
 */
export function AnteprimaManifesto() {
  const m = leggi();
  return (
    <div className="paper-ambient min-h-screen">
      <Helmet>
        <title>Anteprima manifesto · Vicini</title>
        <meta name="robots" content="noindex" />
      </Helmet>
      {m ? (
        <div className="pointer-events-none select-none" aria-label="Anteprima, non cliccabile">
          <VistaManifesto m={m} anteprima />
        </div>
      ) : (
        <p className="p-10 text-center text-sm text-ink-faint">Nessuna anteprima disponibile: torna all&apos;editor e riprova.</p>
      )}
    </div>
  );
}
