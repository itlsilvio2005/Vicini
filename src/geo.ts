/* Coordinate geografiche dei luoghi (WGS84).
   Verificate l'8 dicembre 2026 su OpenStreetMap (edificio o numero civico) e,
   dove serviva, sui siti ufficiali dei luoghi. Accanto a ogni punto: la fonte.
   Per correggere un punto: cercare il luogo su openstreetmap.org, tasto destro
   "Mostra indirizzo" e copiare lat/lng con 5-6 decimali. */

export interface GeoPoint {
  lat: number;
  lng: number;
}

export const CENTRO_MODENA: [number, number] = [44.6463, 10.9255];

/* Riquadro del comune di Modena (con Baggiovara e Fossalta): ogni punto deve
   cadere qui dentro, lo controlla tests/mappaLuoghi.test.mjs. */
export const RIQUADRO_MODENA = { sud: 44.58, nord: 44.72, ovest: 10.83, est: 11.0 };

export const GEO: Record<string, GeoPoint> = {
  /* Chiese cattoliche di Modena */
  "l-duomo": { lat: 44.64631, lng: 10.92551 }, // OSM way 548995705, Duomo
  "l-sanpietro": { lat: 44.64212, lng: 10.92782 }, // Via San Pietro 7 (OSM); it.wikipedia 44°38′31.8″N 10°55′39.3″E
  "l-sanfrancesco": { lat: 44.64333, lng: 10.92233 }, // OSM way 192468343, Rua dei Frati Minori
  "l-santagostino": { lat: 44.64786, lng: 10.92143 }, // OSM way 443339045, Largo Sant'Agostino
  "l-sanvincenzo": { lat: 44.64591, lng: 10.92929 }, // OSM way 545478858, Corso Canalgrande
  "l-sangiuseppe": { lat: 44.65149, lng: 10.93365 }, // OSM way 167305597, Tempio monumentale, P.le Natale Bruni
  "l-sanpiox": { lat: 44.64522, lng: 10.94067 }, // OSM way 167120757, Via Vincenzo Bellini
  "l-madonnina": { lat: 44.63402, lng: 10.92477 }, // OSM way 167120399, Viale Don Minzoni
  "l-sanbiagio": { lat: 44.64485, lng: 10.93015 }, // OSM way 167306206, San Biagio nel Carmine
  "l-sanfaustino": { lat: 44.64027, lng: 10.91168 }, // OSM way 167120236, Via Pietro Giardini 231

  /* Cimiteri */
  "l-sancataldo": { lat: 44.66142, lng: 10.90353 }, // OSM way 984857469, Cimitero Nuovo "Aldo Rossi" (complesso di San Cataldo)

  /* Ospedali e case funerarie */
  "l-terracielo": { lat: 44.62557, lng: 10.97484 }, // OSM way 167122396, Via Emilia Est 1320, Fossalta
  "l-policlinico": { lat: 44.63535, lng: 10.94215 }, // OSM way 440058720, Via del Pozzo 71
  "l-baggiovara": { lat: 44.60488, lng: 10.87095 }, // OSM way 537450843, Via Pietro Giardini 1355

  /* Luogo ortodosso */
  "l-sandemetrio": { lat: 44.63941, lng: 10.89381 }, // Via Stanislao Cannizzaro 90 (OSM), indirizzo da ortodossia.it

  /* Luoghi musulmani */
  "l-repartoislamico": { lat: 44.66048, lng: 10.90894 }, // Strada Cimitero San Cataldo 80, ingresso (OSM)
  "l-misericordia": { lat: 44.66625, lng: 10.9421 }, // Via Portogallo 16 (OSM), indirizzo da mawaqit/canal212
  "l-takwah": { lat: 44.62311, lng: 10.93596 }, // OSM node 2077403636, Via Alassio 228
  "l-turco": { lat: 44.65279, lng: 10.93389 }, // OSM relation 2228149, Via Pellegrino Munari 9
};

/** Link a Google Maps che porta al punto esatto (non a una ricerca per nome, che può sbagliare luogo). */
export function urlIndicazioni(p: GeoPoint): string {
  return `https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lng}`;
}
