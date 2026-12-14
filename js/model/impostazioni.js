// Impostazioni dell'app (SPEC §4 "Impostazioni"): un unico record nell'archivio `impostazioni`.

import { leggi, salva, tutti } from '../db.js';
import { dataValida } from '../util/date.js';
import { applicaSfondo } from '../util/sfondo-app.js';
import { PROFILO_PREDEFINITO, SFONDO_PREDEFINITO, normalizzaProfilo, normalizzaSfondo, primoAvvioStimato } from './aspetto.js';

export const ID_IMPOSTAZIONI = 'principale';
const CHIAVE_TEMA = 'spese2_tema'; // copia in localStorage: leggibile subito, prima del primo disegno

export const PREDEFINITE = {
  giornoInizioMese: 1,
  tema: 'auto', // "auto" | "chiaro" | "scuro"
  contoPredefinito: 'conto-principale',
  ordineCategorieInserimento: 'frequenza', // "frequenza" | "manuale"
  ultimoPeriodoGrafici: null,
  nascondiImportiPatrimonio: false, // occhio nell'area Patrimonio: copre gli importi con dei pallini
  ultimoBackup: null,
  sicurezza: { attiva: false },
  primoAvvio: null, // giorno in cui si è iniziato a usare l'app (per «Attivo dal…»)
  profilo: PROFILO_PREDEFINITO, // { nome, foto } (model/aspetto.js)
  sfondo: SFONDO_PREDEFINITO, // { id, foto, attenua } (model/aspetto.js)
  suggerimentiVisti: [], // avvisi delle novità già mostrati (es. "tieni-premuto"): ognuno compare una volta sola
  backupImpronta: null, // backup con l'impronta: chiave chiusa con l'impronta (model/chiave-backup.js); solo su questo telefono
};

// Colori di sfondo per la barra di sistema del telefono (stessi valori di --sfondo in tokens.css).
const COLORE_BARRA = { chiaro: '#eaecf3', scuro: '#07080b' };

let correnti = { ...PREDEFINITE };

export const impostazioni = () => correnti;

export async function caricaImpostazioni() {
  const salvate = await leggi('impostazioni', ID_IMPOSTAZIONI);
  correnti = { ...PREDEFINITE, ...(salvate ?? {}) };
  correnti.profilo = normalizzaProfilo(correnti.profilo);
  correnti.sfondo = normalizzaSfondo(correnti.sfondo);
  return correnti;
}

/** Se non c'è ancora, salva il giorno di primo avvio (vedi primoAvvioStimato). */
export async function assicuraPrimoAvvio(oggi) {
  if (dataValida(correnti.primoAvvio)) return;
  await salvaImpostazioni({ primoAvvio: primoAvvioStimato(await tutti('movimenti'), oggi) });
}

// I salvataggi vanno uno alla volta: ognuno parte dai valori lasciati dal precedente. Senza la fila, due salvataggi
// partiti nello stesso istante leggerebbero entrambi i valori vecchi e il secondo cancellerebbe la modifica del primo.
let fila = Promise.resolve();

/** Aggiorna uno o più valori, li salva e avvisa le viste. */
export function salvaImpostazioni(parziale) {
  const esito = fila.then(async () => {
    const nuove = { ...correnti, ...parziale, id: ID_IMPOSTAZIONI };
    await salva('impostazioni', nuove);
    correnti = nuove;
    if ('tema' in parziale) applicaTema(nuove.tema);
    if ('sfondo' in parziale) applicaSfondo(nuove.sfondo);
    document.dispatchEvent(new CustomEvent('spese2:impostazioni', { detail: parziale }));
  });
  fila = esito.catch(() => {}); // un salvataggio fallito non deve bloccare i successivi (l'errore arriva a chi l'ha chiesto)
  return esito;
}

export function applicaTema(tema) {
  const radice = document.documentElement;
  if (tema === 'chiaro' || tema === 'scuro') radice.dataset.tema = tema;
  else delete radice.dataset.tema;
  try { localStorage.setItem(CHIAVE_TEMA, tema); } catch { /* storage non disponibile */ }
  aggiornaColoreBarra(tema);
}

function aggiornaColoreBarra(tema) {
  const scuro = tema === 'scuro' || (tema === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.remove());
  const meta = document.createElement('meta');
  meta.name = 'theme-color';
  meta.content = scuro ? COLORE_BARRA.scuro : COLORE_BARRA.chiaro;
  document.head.append(meta);
}

/** Con tema "auto" il colore della barra deve seguire il sistema anche mentre l'app è aperta. */
export function seguiTemaDiSistema() {
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
    if (correnti.tema === 'auto') aggiornaColoreBarra('auto');
  });
}
