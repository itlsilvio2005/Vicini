import type { ComponentType } from "react";
import { Church, MoonStar, Cross, Building2 } from "lucide-react";
import type { CatLuogo } from "./data";

/** Colori e icone delle categorie di /mappa: usati dall'elenco (Luoghi.tsx) e dai segnaposto (MappaLuoghi.tsx). */
export const CAT_STYLES: Record<
  CatLuogo,
  { color: string; soft: string; label: string; Icon: ComponentType<{ size?: number | string; className?: string }> }
> = {
  chiese: { color: "#c7a262", soft: "rgba(199,162,98,0.14)", label: "Chiesa Cattolica", Icon: Church },
  sanitarie: { color: "#8ea6c8", soft: "rgba(142,166,200,0.13)", label: "Ospedale / Cimitero / Casa Funeraria", Icon: Building2 },
  ortodosso: { color: "#d8b25c", soft: "rgba(216,178,92,0.15)", label: "Luogo Ortodosso", Icon: Cross },
  musulmano: { color: "#7fbf9a", soft: "rgba(127,191,154,0.13)", label: "Luogo Musulmano", Icon: MoonStar },
};
