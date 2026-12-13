// Area "Categorie" (SPEC §6.4): quanto si è speso (o incassato) per categoria nel periodo, e il dettaglio di ognuna.

import { $, esc } from '../util/dom.js';
import { icona, cerchioIcona } from '../util/icone.js';
import { euro, euroCompatto, percentuale } from '../util/formato.js';
import { oggiIso } from '../util/date.js';
import { animaCifre, attrCifra } from '../util/animazione.js';
import { abilitaSwipe } from '../util/swipe.js';
import { impostazioni } from '../model/impostazioni.js';
import { movimentiPeriodo } from '../model/movimenti.js';
import { categoriaPerId } from '../model/catalogo.js';
import { totaliPerCategoria } from '../model/categorie.js';
import { periodoContenente, periodoValido } from '../model/periodi.js';
import { creaSelettorePeriodo } from '../components/selettore-periodo.js';
import { apriDettaglioCategoria } from '../components/dettaglio-categoria.js';
import { apriEditorCategoria } from '../components/editor-categoria.js';
import { apriGestioneCategorie } from '../components/gestione-categorie.js';

// Stato che sopravvive al cambio di area: tornando su Categorie si ritrova lo stesso periodo e lo stesso tipo.
let periodo = null;
let tipo = 'spesa';
const cifreMostrate = new Map(); // ultime cifre viste: la prossima animazione parte da lì (la prima volta da 0)

const plurale = (n, uno, molti) => `${n} ${n === 1 ? uno : molti}`;

/**
 * Da chiamare PRIMA di aprire l'area per arrivarci su un periodo e un tipo precisi (per esempio dalle schede
 * Entrate e Spese di Mese). Un periodo non valido viene scartato da monta().
 */
export function preimposta({ periodo: nuovoPeriodo = null, tipo: nuovoTipo = null, cifra = null } = {}) {
  if (nuovoPeriodo) periodo = nuovoPeriodo;
  if ((nuovoTipo === 'spesa' || nuovoTipo === 'entrata') && nuovoTipo !== tipo) {
    tipo = nuovoTipo;
    cifreMostrate.clear();
  }
  // La cifra arriva "in volo" dalla scheda di Mese con il suo valore: non deve ripartire da 0.
  if (Number.isFinite(cifra)) cifreMostrate.set('hero', cifra);
}

export function monta(radice) {
  radice.classList.add('vista-categorie');
  radice.innerHTML = `
    <h1 class="solo-sr">Categorie</h1>
    <section class="scheda sel-scheda"><div data-r="selettore"></div></section>
    <div class="mese-contenuto" data-r="contenuto"></div>`;

  const contenuto = $('[data-r="contenuto"]', radice);
  const giornoInizio = () => impostazioni().giornoInizioMese;
  if (!periodoValido(periodo, giornoInizio())) periodo = periodoContenente('mese', oggiIso(), giornoInizio());
  let sequenza = 0;

  const selettore = creaSelettorePeriodo($('[data-r="selettore"]', radice), {
    periodo,
    giornoInizio,
    alCambio: (nuovo, direzione) => { periodo = nuovo; disegna({ direzione }); },
  });
  abilitaSwipe(radice, (direzione) => selettore.vai(direzione));

  function htmlRiga(r, indice) {
    const categoria = categoriaPerId(r.categoriaId);
    return `
      <button type="button" class="riga-cat col-${esc(categoria?.colore ?? 'ardesia')}" data-id="${esc(r.categoriaId)}">
        ${cerchioIcona(categoria?.icona ?? 'package', categoria?.colore ?? 'ardesia', 44)}
        <span class="ct-testo">
          <span class="ct-nome">${esc(categoria?.nome ?? 'Categoria eliminata')}${categoria?.archiviata ? ' <span class="badge">Archiviata</span>' : ''}</span>
          <span class="ct-sotto">${plurale(r.conteggio, 'movimento', 'movimenti')} · ${percentuale(r.percentuale)}</span>
          <span class="ct-barra" aria-hidden="true"><span class="ct-barra-riempi" style="--l:${r.percentuale.toFixed(1)}%; --i:${indice}"></span></span>
        </span>
        <span class="ct-importo" ${attrCifra(`${tipo}:${r.categoriaId}`, r.totale)}>${euro(r.totale)}</span>
      </button>`;
  }

  function htmlAzioni() {
    const entrata = tipo === 'entrata';
    return `
      <div class="scheda ct-azioni">
        <button type="button" class="riga-lista" data-azcat="nuova">
          <span class="cerchio col-indaco" style="--dim:40px">${icona('plus', 20)}</span>
          <span class="riga-testo"><span class="riga-titolo">Nuova categoria</span><span class="riga-sotto">Aggiungi una categoria di ${entrata ? 'entrata' : 'spesa'}</span></span>${icona('chevron-right', 18)}
        </button>
        <button type="button" class="riga-lista" data-azcat="gestisci">
          <span class="cerchio cerchio-neutro">${icona('layers', 20)}</span>
          <span class="riga-testo"><span class="riga-titolo">Gestisci categorie</span><span class="riga-sotto">Modifica, archivia, unisci</span></span>${icona('chevron-right', 18)}
        </button>
      </div>`;
  }

  async function disegna({ direzione = 0 } = {}) {
    const mia = ++sequenza;
    const corrente = periodo;
    const movimenti = await movimentiPeriodo(corrente.da, corrente.a);
    if (mia !== sequenza) return; // nel frattempo l'utente ha cambiato periodo o tipo

    const t = totaliPerCategoria(movimenti, tipo);
    // La scelta Spese/Entrate sta dentro la scheda del totale: è la cifra che cambia, e fa anche da etichetta.
    contenuto.innerHTML = `
      <section class="scheda indicatore ct-totale ${tipo === 'spesa' ? 'tono-spesa' : 'tono-entrata'}">
        <div class="segmentato ct-tipo" role="group" aria-label="Spese o entrate">
          <button type="button" data-tipo="spesa" aria-pressed="${tipo === 'spesa'}">Spese</button>
          <button type="button" data-tipo="entrata" aria-pressed="${tipo === 'entrata'}">Entrate</button>
        </div>
        <div class="ind-riga"><span class="ind-valore" data-r="hero" ${attrCifra('hero', t.totale, 'compatto')}>${euroCompatto(t.totale)}</span></div>
        <p class="ind-sotto">${t.conteggio ? `${plurale(t.conteggio, 'movimento', 'movimenti')} in ${plurale(t.righe.length, 'categoria', 'categorie')}` : 'Nessun movimento in questo periodo'}</p>
      </section>
      ${t.righe.length
        ? `<div class="scheda lista-cat">${t.righe.map(htmlRiga).join('')}</div>`
        : `<div class="stato-vuoto">
             <span class="cerchio cerchio-neutro" style="--dim:64px">${icona('inbox', 30)}</span>
             <h2>${tipo === 'spesa' ? 'Nessuna spesa' : 'Nessuna entrata'}</h2>
             <p>In questo periodo non c'è ancora nulla da mostrare per categoria.</p>
           </div>`}
      ${htmlAzioni()}`;

    contenuto.classList.remove('slide-avanti', 'slide-indietro');
    if (direzione) {
      void contenuto.offsetWidth;
      contenuto.classList.add(direzione > 0 ? 'slide-avanti' : 'slide-indietro');
    }
    animaCifre(contenuto, cifreMostrate);

    // Le barre partono da 0 e si riempiono (la transizione CSS fa il resto).
    requestAnimationFrame(() => requestAnimationFrame(() => contenuto.querySelectorAll('.ct-barra-riempi').forEach((b) => b.classList.add('piena'))));
  }

  radice.addEventListener('click', (e) => {
    const nuovoTipo = e.target.closest('[data-tipo]')?.dataset.tipo;
    if (nuovoTipo && nuovoTipo !== tipo) {
      tipo = nuovoTipo;
      cifreMostrate.clear(); // cambiando tra spese ed entrate le cifre ripartono da 0
      disegna();
      return;
    }
    const azioneCategorie = e.target.closest('[data-azcat]')?.dataset.azcat;
    if (azioneCategorie === 'nuova') { apriEditorCategoria({ tipo }); return; }
    if (azioneCategorie === 'gestisci') { apriGestioneCategorie({ tipo }); return; }
    const riga = e.target.closest('.riga-cat');
    if (riga) apriDettaglioCategoria({ categoriaId: riga.dataset.id, periodo, tipo });
  });

  // pronto: la prima volta che la sezione ha i dati disegnati (serve alla transizione d'ingresso).
  const pronto = disegna();

  return {
    pronto,
    /** Chiamata quando cambiano movimenti o impostazioni. */
    aggiorna(dettaglio = {}) {
      if (dettaglio.evento === 'impostazioni' && !periodoValido(periodo, giornoInizio())) {
        periodo = periodoContenente('mese', oggiIso(), giornoInizio());
        selettore.imposta(periodo);
      } else if (dettaglio.evento === 'impostazioni') {
        selettore.aggiorna();
      }
      disegna();
    },
  };
}
