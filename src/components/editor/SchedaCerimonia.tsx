import { chipCerimonia, type DatiEditor } from '../../lib/editorManifesto';
import { dataInLettere } from '../../lib/dataFunerale';
import { CampoMaps, Chip, Etichetta, TitoloSezione, inputBase, type PropsScheda } from './campi';

// Scorciatoie: compilano solo nome e indirizzo della struttura, mai gli orari
// (cambiano caso per caso e vanno letti sul manifesto).
const CAMERE_ARDENTI_RAPIDE = [
  { etichetta: 'Terracielo Modena', luogo: 'Terracielo Funeral Home', indirizzo: 'Via Emilia Est 1320, Modena' },
  { etichetta: 'Policlinico Modena', luogo: 'Camere Ardenti Policlinico di Modena', indirizzo: 'Via del Pozzo 71, Modena' },
  { etichetta: 'Osp. Baggiovara', luogo: 'Ospedale Civile di Baggiovara', indirizzo: 'Via Pietro Giardini 1355, Modena' },
  { etichetta: 'Osp. Carpi', luogo: 'Camere Ardenti Ospedale Ramazzini', indirizzo: 'Via Guido Molinari 2, Carpi' },
  { etichetta: 'Osp. Sassuolo', luogo: 'Ospedale di Sassuolo', indirizzo: 'Via Francesco Ruini 2, Sassuolo' },
  { etichetta: 'Abitazione', luogo: 'Abitazione privata', indirizzo: '' },
];
const CIMITERI_RAPIDI = [
  { etichetta: 'Crematorio Modena', tipo: 'Cremazione', luogo: 'Tempio Crematorio di Modena', cimitero: 'Cimitero di San Cataldo (Modena)' },
  { etichetta: 'San Cataldo (Tumulazione)', tipo: 'Tumulazione', luogo: 'Cimitero Monumentale di San Cataldo', cimitero: 'San Cataldo, Modena' },
  { etichetta: 'Cimitero locale', tipo: 'Tumulazione', luogo: 'Cimitero cittadino', cimitero: 'Cimitero comunale' },
];

type CampoDataOra = 'partenza_data' | 'funerale_data' | 'rosario_data' | 'commiato_data';

function DataConChip({
  id, etichetta, campo, d, set, bordo, nota,
}: { id: string; etichetta: string; campo: CampoDataOra } & Pick<PropsScheda, 'd' | 'set' | 'bordo' | 'nota'>) {
  const valore = d[campo];
  return (
    <div>
      <Etichetta id={id}>{etichetta}</Etichetta>
      <input id={id} type="date" value={valore} onChange={(e) => set(campo, e.target.value as DatiEditor[CampoDataOra])} className={`${inputBase} ${bordo(campo)}`} />
      <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
        <Chip onClick={() => set(campo, chipCerimonia.oggi())} attivo={valore === chipCerimonia.oggi()}>Oggi</Chip>
        <Chip onClick={() => set(campo, chipCerimonia.piu1())} attivo={valore === chipCerimonia.piu1()}>+1gg</Chip>
        <Chip onClick={() => set(campo, chipCerimonia.piu2())} attivo={valore === chipCerimonia.piu2()}>+2gg</Chip>
        {valore && <span className="text-[11.5px] text-gray-500">{dataInLettere(valore)}</span>}
      </div>
      {nota(campo)}
    </div>
  );
}

function Testo({
  id, etichetta, campo, d, set, bordo, nota, tipo = 'text', aiuto,
}: { id: string; etichetta: string; campo: keyof DatiEditor; tipo?: 'text' | 'time'; aiuto?: string } & Pick<PropsScheda, 'd' | 'set' | 'bordo' | 'nota'>) {
  return (
    <div>
      <Etichetta id={id} aiuto={aiuto}>{etichetta}</Etichetta>
      <input
        id={id}
        type={tipo}
        value={String(d[campo] ?? '')}
        onChange={(e) => set(campo, e.target.value as never)}
        className={`${inputBase} ${bordo(campo)}`}
        autoComplete="off"
      />
      {nota(campo)}
    </div>
  );
}

export function SchedaCerimonia(p: PropsScheda) {
  const { d, set } = p;
  const base = { d, set, bordo: p.bordo, nota: p.nota };
  return (
    <div className="space-y-9">
      <section>
        <TitoloSezione numero={1}>Chiusura feretro e partenza</TitoloSezione>
        <div className="grid gap-4 sm:grid-cols-2">
          <Testo id="ed-chiusura" etichetta="Chiusura feretro (ora)" campo="chiusura_feretro_ora" tipo="time" {...base} />
          <DataConChip id="ed-part-data" etichetta="Data di partenza" campo="partenza_data" {...base} />
          <Testo id="ed-part-ora" etichetta="Ora di partenza" campo="partenza_ora" tipo="time" {...base} />
          <Testo id="ed-part-luogo" etichetta="Luogo di partenza" campo="partenza_luogo" {...base} />
          <div className="sm:col-span-2">
            <CampoMaps id="ed-part-maps" valore={d.partenza_maps_url} onCambia={(v) => set('partenza_maps_url', v)} luogo={d.partenza_luogo} />
          </div>
        </div>
      </section>

      <section>
        <TitoloSezione numero={2}>Funerale</TitoloSezione>
        <div className="grid gap-4 sm:grid-cols-2">
          <DataConChip id="ed-fun-data" etichetta="Data del funerale *" campo="funerale_data" {...base} />
          <Testo id="ed-fun-ora" etichetta="Ora del funerale *" campo="funerale_ora" tipo="time" {...base} />
          <div className="sm:col-span-2">
            <Testo id="ed-fun-luogo" etichetta="Chiesa / luogo del funerale *" campo="funerale_luogo" {...base} />
          </div>
          <div className="sm:col-span-2">
            <Testo id="ed-fun-ind" etichetta="Indirizzo" campo="funerale_indirizzo" {...base} />
          </div>
          <div className="sm:col-span-2">
            <CampoMaps id="ed-fun-maps" valore={d.funerale_maps_url} onCambia={(v) => set('funerale_maps_url', v)} luogo={d.funerale_luogo} indirizzo={d.funerale_indirizzo} />
          </div>
          <div className="sm:col-span-2">
            <Etichetta id="ed-fun-det" aiuto="(facoltativo)">Dettagli</Etichetta>
            <textarea id="ed-fun-det" rows={2} value={d.funerale_dettagli} onChange={(e) => set('funerale_dettagli', e.target.value)} className={`${inputBase} border-gray-300 bg-white`} />
          </div>
          <div className="sm:col-span-2">
            <Testo id="ed-diretta" etichetta="Link alla diretta" campo="diretta_url" aiuto="(facoltativo, https://…)" {...base} />
          </div>
        </div>
      </section>

      <section>
        <TitoloSezione numero={3}>Rosario</TitoloSezione>
        <div className="grid gap-4 sm:grid-cols-2">
          <DataConChip id="ed-ros-data" etichetta="Data" campo="rosario_data" {...base} />
          <Testo id="ed-ros-ora" etichetta="Ora" campo="rosario_ora" tipo="time" {...base} />
          <div className="sm:col-span-2">
            <Testo id="ed-ros-luogo" etichetta="Luogo" campo="rosario_luogo" {...base} />
          </div>
          <div className="sm:col-span-2">
            <CampoMaps id="ed-ros-maps" valore={d.rosario_maps_url} onCambia={(v) => set('rosario_maps_url', v)} luogo={d.rosario_luogo} />
          </div>
        </div>
      </section>

      <section>
        <TitoloSezione numero={4}>Sepoltura / Cremazione</TitoloSezione>
        <div className="mb-3 flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] font-bold uppercase tracking-wider text-gray-500">Scorciatoie</span>
          {CIMITERI_RAPIDI.map((c) => (
            <Chip key={c.etichetta} onClick={() => { set('commiato_tipo', c.tipo); set('commiato_luogo', c.luogo); set('commiato_cimitero', c.cimitero); }}>{c.etichetta}</Chip>
          ))}
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <Etichetta id="ed-com-tipo">Tipo</Etichetta>
            <select id="ed-com-tipo" value={d.commiato_tipo} onChange={(e) => set('commiato_tipo', e.target.value)} className={`${inputBase} border-gray-300 bg-white`}>
              <option value="">Non indicato</option>
              <option value="Tumulazione">Tumulazione</option>
              <option value="Inumazione">Inumazione</option>
              <option value="Cremazione">Cremazione</option>
            </select>
          </div>
          <Testo id="ed-com-ora" etichetta="Ora" campo="commiato_ora" tipo="time" {...base} />
          <DataConChip id="ed-com-data" etichetta="Data" campo="commiato_data" {...base} />
          <Testo id="ed-com-luogo" etichetta="Luogo" campo="commiato_luogo" {...base} />
          <Testo id="ed-com-cim" etichetta="Cimitero" campo="commiato_cimitero" {...base} />
          <Testo id="ed-com-pos" etichetta="Posizione nel cimitero" campo="commiato_posizione" aiuto="(es. Campo 4, fila B)" {...base} />
          <div className="sm:col-span-2">
            <Testo id="ed-com-acc" etichetta="Accompagnamento" campo="commiato_accompagnamento" aiuto="(es. Solo parenti stretti)" {...base} />
          </div>
          <div className="sm:col-span-2">
            <CampoMaps id="ed-com-maps" valore={d.commiato_maps_url} onCambia={(v) => set('commiato_maps_url', v)} luogo={d.commiato_luogo || d.commiato_cimitero} indirizzo={d.commiato_luogo ? d.commiato_cimitero : ''} />
          </div>
        </div>
      </section>

      <section>
        <TitoloSezione numero={5}>Camera ardente / Luogo di riposo</TitoloSezione>
        <div className="mb-3 flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] font-bold uppercase tracking-wider text-gray-500">Scorciatoie</span>
          {CAMERE_ARDENTI_RAPIDE.map((c) => (
            <Chip key={c.etichetta} onClick={() => { set('camera_ardente_luogo', c.luogo); set('camera_ardente_indirizzo', c.indirizzo); }}>{c.etichetta}</Chip>
          ))}
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <Testo id="ed-ca-luogo" etichetta="Luogo" campo="camera_ardente_luogo" {...base} />
          </div>
          <div className="sm:col-span-2">
            <Testo id="ed-ca-ind" etichetta="Indirizzo" campo="camera_ardente_indirizzo" {...base} />
          </div>
          <Testo id="ed-ca-orari" etichetta="Orari di visita" campo="camera_ardente_orari" aiuto="(es. 8:30 - 19:00)" {...base} />
          <Testo id="ed-ca-ind2" etichetta="Indicazioni" campo="camera_ardente_indicazioni" {...base} />
          <div className="sm:col-span-2">
            <CampoMaps id="ed-ca-maps" valore={d.camera_ardente_maps_url} onCambia={(v) => set('camera_ardente_maps_url', v)} luogo={d.camera_ardente_luogo} indirizzo={d.camera_ardente_indirizzo} />
          </div>
        </div>
      </section>
    </div>
  );
}
