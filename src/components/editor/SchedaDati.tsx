import { useState } from 'react';
import { Plus } from 'lucide-react';
import { COMUNI, RITI } from '../../data';
import { TIPI_AVVISO, chipDecesso, emailValida, telefonoValido, type TipoAvviso } from '../../lib/editorManifesto';
import { Chip, Etichetta, ListaMulti, TitoloSezione, inputBase, type PropsScheda } from './campi';

export interface Sede {
  id: string;
  nome: string;
}

export function SchedaDati({
  d, set, bordo, nota, sedi, onNuovaSede, nomeAuto, onNomeAuto, etaAuto, onEtaAuto, agenzie, agenziaId, onAgenzia,
}: PropsScheda & {
  sedi: Sede[];
  onNuovaSede: (nome: string) => Promise<string | null>;
  nomeAuto: boolean;
  onNomeAuto: () => void;
  etaAuto: boolean;
  onEtaAuto: () => void;
  agenzie?: { id: string; nome: string }[];
  agenziaId: string;
  onAgenzia: (id: string) => void;
}) {
  const [nuovaSede, setNuovaSede] = useState('');
  const [erroreSede, setErroreSede] = useState('');
  const [sedeAperta, setSedeAperta] = useState(false);
  return (
    <div className="space-y-8">
      {agenzie && agenzie.length > 0 && (
        <div className="rounded-xl border border-bronze-200 bg-orange-50/30 p-4">
          <Etichetta id="ed-agenzia">Assegna all&apos;agenzia funebre *</Etichetta>
          <select id="ed-agenzia" value={agenziaId} onChange={(e) => onAgenzia(e.target.value)} className={`${inputBase} border-bronze-300 bg-white`}>
            {agenzie.map((a) => (
              <option key={a.id} value={a.id}>{a.nome}</option>
            ))}
          </select>
        </div>
      )}

      <section>
        <TitoloSezione>Il defunto</TitoloSezione>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <Etichetta id="ed-nome">Nome</Etichetta>
            <input id="ed-nome" value={d.nome} onChange={(e) => set('nome', e.target.value)} className={`${inputBase} border-gray-300 bg-white`} autoComplete="off" />
          </div>
          <div>
            <Etichetta id="ed-cognome">Cognome</Etichetta>
            <input id="ed-cognome" value={d.cognome} onChange={(e) => set('cognome', e.target.value)} className={`${inputBase} border-gray-300 bg-white`} autoComplete="off" />
          </div>
          <div className="sm:col-span-2">
            <Etichetta id="ed-nomevis" aiuto="(compilato da nome e cognome, puoi modificarlo)">Nome visualizzato *</Etichetta>
            <input id="ed-nomevis" value={d.nome_visualizzato} onChange={(e) => set('nome_visualizzato', e.target.value)} className={`${inputBase} ${bordo('nome_visualizzato')} text-base font-medium`} autoComplete="off" />
            {nota('nome_visualizzato')}
            {!nomeAuto && (d.nome || d.cognome) && (
              <button type="button" onClick={onNomeAuto} className="mt-1 text-[11.5px] font-semibold text-bronze-700 hover:underline">
                Ricompila da nome e cognome
              </button>
            )}
          </div>

          <div>
            <Etichetta id="ed-nascita">Data di nascita</Etichetta>
            <input id="ed-nascita" type="date" value={d.data_nascita} onChange={(e) => set('data_nascita', e.target.value)} className={`${inputBase} border-gray-300 bg-white`} />
            {!d.data_nascita && d.data_nascita_testo && (
              <p className="mt-1 text-[11px] text-amber-800">Salvata come testo: «{d.data_nascita_testo}». Scegli la data per correggerla.</p>
            )}
          </div>
          <div>
            <Etichetta id="ed-morte">Data del decesso *</Etichetta>
            <input id="ed-morte" type="date" value={d.data_morte} onChange={(e) => set('data_morte', e.target.value)} className={`${inputBase} ${bordo('data_morte')}`} />
            <div className="mt-1.5 flex gap-1.5">
              <Chip onClick={() => set('data_morte', chipDecesso.ieri())} attivo={d.data_morte === chipDecesso.ieri()}>Ieri</Chip>
              <Chip onClick={() => set('data_morte', chipDecesso.oggi())} attivo={d.data_morte === chipDecesso.oggi()}>Oggi</Chip>
            </div>
            {!d.data_morte && d.data_morte_testo && (
              <p className="mt-1 text-[11px] text-amber-800">Letta come testo: «{d.data_morte_testo}». Scegli la data per confermarla.</p>
            )}
            {nota('data_morte')}
          </div>
          <div>
            <Etichetta id="ed-eta" aiuto="(calcolata dalle date, puoi modificarla)">Età</Etichetta>
            <input id="ed-eta" type="number" min={0} max={125} value={d.anni} onChange={(e) => set('anni', e.target.value)} className={`${inputBase} ${bordo('anni')}`} />
            {nota('anni')}
            {!etaAuto && d.data_nascita && d.data_morte && (
              <button type="button" onClick={onEtaAuto} className="mt-1 text-[11.5px] font-semibold text-bronze-700 hover:underline">Ricalcola dalle date</button>
            )}
          </div>
          <div>
            <Etichetta id="ed-titolo" aiuto="(es. Dott., Prof.)">Titolo</Etichetta>
            <input id="ed-titolo" value={d.titolo} maxLength={40} onChange={(e) => set('titolo', e.target.value)} className={`${inputBase} border-gray-300 bg-white`} />
          </div>
          <div>
            <Etichetta id="ed-riga2" aiuto="(es. ved. Rossi)">Seconda riga</Etichetta>
            <input id="ed-riga2" value={d.seconda_riga} maxLength={160} onChange={(e) => set('seconda_riga', e.target.value)} className={`${inputBase} border-gray-300 bg-white`} />
          </div>
          <div>
            <Etichetta id="ed-riga3" aiuto="(facoltativa)">Terza riga</Etichetta>
            <input id="ed-riga3" value={d.terza_riga} maxLength={160} onChange={(e) => set('terza_riga', e.target.value)} className={`${inputBase} border-gray-300 bg-white`} />
          </div>
        </div>
      </section>

      <section>
        <TitoloSezione>Impresa, sede e tipo di avviso</TitoloSezione>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <Etichetta id="ed-sede" aiuto="(facoltativo)">Sede dell&apos;impresa</Etichetta>
            <select id="ed-sede" value={d.sede_nome} onChange={(e) => set('sede_nome', e.target.value)} className={`${inputBase} border-gray-300 bg-white`}>
              <option value="">Nessuna sede indicata</option>
              {sedi.map((s) => (
                <option key={s.id} value={s.nome}>{s.nome}</option>
              ))}
              {d.sede_nome && !sedi.some((s) => s.nome === d.sede_nome) && <option value={d.sede_nome}>{d.sede_nome}</option>}
            </select>
            {!sedeAperta ? (
              <button
                type="button"
                onClick={() => setSedeAperta(true)}
                className="mt-1.5 inline-flex min-h-[36px] items-center gap-1 text-[13px] font-semibold text-bronze-700 hover:underline"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden /> Aggiungi nuova sede
              </button>
            ) : (
            <div className="mt-2 flex flex-col gap-1.5 sm:flex-row">
              <input
                autoFocus
                aria-label="Nome della nuova sede"
                value={nuovaSede}
                onChange={(e) => { setNuovaSede(e.target.value); setErroreSede(''); }}
                placeholder="Nuova sede (es. Sede di Carpi)"
                className={`${inputBase} w-full border-gray-300 bg-white`}
              />
              <div className="flex shrink-0 gap-1.5">
              <button
                type="button"
                disabled={!nuovaSede.trim()}
                onClick={async () => {
                  const nome = nuovaSede.trim();
                  const errore = await onNuovaSede(nome);
                  if (errore) setErroreSede(errore);
                  else { set('sede_nome', nome); setNuovaSede(''); setSedeAperta(false); }
                }}
                className="flex min-h-[40px] flex-1 items-center justify-center gap-1 rounded-lg bg-night-800 px-3 text-[13px] font-semibold text-paper hover:bg-night-700 disabled:opacity-50 sm:flex-none"
              >
                <Plus className="h-3.5 w-3.5" /> Aggiungi
              </button>
              <button
                type="button"
                onClick={() => { setSedeAperta(false); setNuovaSede(''); setErroreSede(''); }}
                className="min-h-[40px] rounded-lg px-3 text-[13px] font-semibold text-gray-600 hover:bg-gray-100"
              >
                Annulla
              </button>
              </div>
            </div>
            )}
            {erroreSede && <p className="mt-1 text-[11px] font-semibold text-red-700">{erroreSede}</p>}
          </div>
          <div>
            <Etichetta id="ed-tipo">Tipo di avviso</Etichetta>
            <select id="ed-tipo" value={d.tipo_avviso} onChange={(e) => set('tipo_avviso', e.target.value as TipoAvviso)} className={`${inputBase} border-gray-300 bg-white`}>
              {TIPI_AVVISO.map((t) => (
                <option key={t} value={t}>{t}</option>
              ))}
            </select>
          </div>
        </div>
      </section>

      <section>
        <TitoloSezione>Luogo e rito</TitoloSezione>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <Etichetta id="ed-comune">Comune *</Etichetta>
            <select id="ed-comune" value={d.comune} onChange={(e) => set('comune', e.target.value)} className={`${inputBase} ${bordo('comune')}`}>
              <option value="">Scegli il comune</option>
              {COMUNI.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
            {nota('comune')}
          </div>
          <div>
            <Etichetta id="ed-rito">Rito *</Etichetta>
            <select id="ed-rito" value={d.rito} onChange={(e) => set('rito', e.target.value)} className={`${inputBase} ${bordo('rito')}`}>
              <option value="">Scegli il rito</option>
              {RITI.map((r) => (
                <option key={r} value={r}>{r}</option>
              ))}
            </select>
            {nota('rito')}
          </div>
          <div>
            <Etichetta id="ed-localita" aiuto="(come lo vedono i cittadini, facoltativo)">Località / paese visualizzato</Etichetta>
            <input id="ed-localita" value={d.localita} maxLength={120} onChange={(e) => set('localita', e.target.value)} className={`${inputBase} border-gray-300 bg-white`} />
          </div>
          <div>
            <Etichetta id="ed-altri" aiuto="(facoltativo)">Altri comuni collegati</Etichetta>
            <ListaMulti id="ed-altri" valori={d.altri_comuni} onCambia={(v) => set('altri_comuni', v)} segnaposto="Es. Carpi" max={10} />
          </div>
        </div>
      </section>

      <section className="rounded-xl border border-night-700/20 bg-stone-50 p-4">
        <TitoloSezione>Recapiti della famiglia — riservati</TitoloSezione>
        <p className="mb-3 text-xs leading-snug text-gray-600">
          Servono solo a voi (per future comunicazioni). <strong>Non compaiono mai sul sito</strong> e non vengono salvati nel browser.
        </p>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <Etichetta id="ed-email">Email famiglia</Etichetta>
            <ListaMulti id="ed-email" tipo="email" valori={d.email_famiglia} onCambia={(v) => set('email_famiglia', v)} segnaposto="nome@esempio.it" max={5} valida={emailValida} />
          </div>
          <div>
            <Etichetta id="ed-tel">Telefono / WhatsApp famiglia</Etichetta>
            <ListaMulti id="ed-tel" tipo="tel" valori={d.telefono_famiglia} onCambia={(v) => set('telefono_famiglia', v)} segnaposto="+39 333 1234567" max={5} valida={telefonoValido} />
          </div>
        </div>
      </section>

      <section>
        <TitoloSezione>Visibilità</TitoloSezione>
        <div className="max-w-xs">
          <Etichetta id="ed-scadenza" aiuto="(facoltativa)">Scadenza di visibilità personalizzata</Etichetta>
          <input id="ed-scadenza" type="date" value={d.scadenza_visibilita} onChange={(e) => set('scadenza_visibilita', e.target.value)} className={`${inputBase} border-gray-300 bg-white`} />
          <p className="mt-1 text-[11px] leading-snug text-gray-600">
            Vuota: vale la regola standard (visibile fino a 30 giorni dopo il funerale, poi resta raggiungibile dal link per 12 mesi).
          </p>
        </div>
      </section>
    </div>
  );
}
