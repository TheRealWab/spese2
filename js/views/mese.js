// Area "Mese" (SPEC §6.1): indicatore stipendio, riepilogo del ciclo ed elenco dei movimenti per giorno.

import { $, vibra } from '../util/dom.js';
import { conTransizione, transizioneDisponibile, quandoNessunPannello, nomina } from '../util/transizioni.js';
import { icona } from '../util/icone.js';
import { euro, euroCompatto, euroArrotondato, euroConSegno, etichettaCiclo, etichettaGiorno, percentuale } from '../util/formato.js';
import { oggiIso, cicloContenente, cicloPrecedente, cicloSuccessivo, dentroCiclo } from '../util/date.js';
import { animaCifre, attrCifra } from '../util/animazione.js';
import { impostazioni, salvaImpostazioni } from '../model/impostazioni.js';
import { movimentiPeriodo, eliminaMovimento, ripristinaMovimento } from '../model/movimenti.js';
import { mappaDelleCategorie, mappaDeiConti, categoriaStipendio } from '../model/catalogo.js';
import { indicatoreStipendio, totaliPeriodo, raggruppaPerGiorno } from '../model/calcoli.js';
import { htmlRigaMovimento } from '../components/riga-movimento.js';
import { apriInserimento } from '../components/inserimento.js';
import { apriDettaglioRisparmio } from '../components/dettaglio-risparmio.js';
import { apriMenuAzioni, chiudiMenuAzioni } from '../components/menu-azioni.js';
import { mostraToast } from '../components/toast.js';

// Stato che sopravvive al cambio di area: tornando su Mese si ritrova lo stesso periodo.
let ciclo = null;
const cifreMostrate = new Map(); // ultime cifre viste: la prossima animazione parte da lì (la prima volta da 0)

const SOGLIA_SWIPE = 70;

function cicloValido(giornoInizio) {
  return ciclo && cicloContenente(ciclo.inizio, giornoInizio).inizio === ciclo.inizio;
}

// Ogni riga dell'elenco (e ogni giorno) ha una chiave stabile: serve a riconoscerla prima e dopo un cambio.
// Solo lettere, cifre, - e _: deve valere come nome CSS (view-transition-name).
const chiaveRiga = (el) => (el.dataset.id ? `r-${el.dataset.id}` : `g-${el.dataset.data}`).replace(/[^\w-]/g, '_');
const sulloSchermo = (el) => { const r = el.getBoundingClientRect(); return r.bottom > -150 && r.top < innerHeight + 150; };

// Il gesto "tieni premuto" si spiega una volta sola, la prima volta che Mese mostra dei movimenti. Il "già visto" sta
// nelle impostazioni (database), non nel localStorage: sul telefono il localStorage non sempre sopravvive alla
// chiusura dell'app, e l'avviso ricompariva a ogni apertura.
const SUGGERIMENTO = 'tieni-premuto';
let suggerimentoMostrato = false; // anche se il salvataggio fallisse, in questa apertura non si ripete

/** Avvisa del movimento cambiato: Mese e le altre sezioni si aggiornano da sole. */
const avvisaMovimento = (m, azione) => document.dispatchEvent(new CustomEvent('spese2:movimenti', { detail: { id: m.id, data: m.data, azione } }));

export function monta(radice) {
  radice.classList.add('vista-mese');
  radice.innerHTML = `
    <header class="mese-testata">
      <button type="button" class="btn-icona" data-az="prec" aria-label="Periodo precedente">${icona('chevron-left', 24)}</button>
      <button type="button" class="mese-titolo" data-az="oggi" data-r="titolo" aria-label="Torna al periodo corrente"></button>
      <button type="button" class="btn-icona" data-az="succ" aria-label="Periodo successivo">${icona('chevron-right', 24)}</button>
    </header>
    <div class="mese-contenuto" data-r="contenuto"></div>`;

  const contenuto = $('[data-r="contenuto"]', radice);
  const titolo = $('[data-r="titolo"]', radice);
  let sequenza = 0;
  let movimentiMostrati = new Map();

  const giornoInizio = () => impostazioni().giornoInizioMese;
  if (!cicloValido(giornoInizio())) ciclo = cicloContenente(oggiIso(), giornoInizio());

  function htmlIndicatore(ind, valoreEroe) {
    const eroe = `<span class="ind-valore" data-r="hero" ${attrCifra('hero', valoreEroe, 'compatto')}>${euroCompatto(valoreEroe)}</span>`;
    if (ind.stato === 'assente') {
      return `
        <section class="scheda indicatore indicatore-assente" aria-label="Indicatore stipendio">
          <p class="ind-et">Uscite del periodo</p>
          <div class="ind-riga">${eroe}</div>
          <button type="button" class="ind-avviso" data-az="registra-stipendio">
            ${icona('circle-alert', 18)}<span>Stipendio non ancora registrato</span><strong>Registralo</strong>
          </button>
        </section>`;
    }
    const superato = ind.stato === 'superato';
    return `
      <section class="scheda indicatore stato-${ind.stato}" aria-label="Indicatore stipendio">
        <p class="ind-et">${superato ? 'Hai superato di' : 'Ti restano'}</p>
        <div class="ind-riga">
          ${eroe}
          <span class="ind-di">di <span ${attrCifra('stipendio', ind.stipendio, 'compatto')}>${euroCompatto(ind.stipendio)}</span></span>
        </div>
        <div class="barra" role="progressbar" aria-valuemin="0" aria-valuemax="100"
             aria-valuenow="${Math.min(100, Math.round(ind.percentuale))}" aria-label="Uscite rispetto allo stipendio">
          <div class="barra-riempi" data-larghezza="${Math.min(100, ind.percentuale).toFixed(1)}"></div>
        </div>
        <p class="ind-sotto">Uscite <span ${attrCifra('uscite', ind.uscite, 'compatto')}>${euroCompatto(ind.uscite)}</span> (${percentuale(ind.percentuale)})</p>
      </section>`;
  }

  function htmlRiepilogo(t) {
    // Sono pulsanti: Entrate e Spese portano a Categorie su questo stesso periodo, Risparmio apre la spiegazione del conto.
    const scheda = (et, chiave, cent, nomeIcona, classe) => `
      <button type="button" class="scheda mini ${classe}" data-az="scheda-${chiave}" aria-label="${et}: ${euroArrotondato(cent)}. ${chiave === 'risparmio' ? 'Vedi il conto' : 'Vedi per categoria'}">
        <span class="mini-et">${icona(nomeIcona, 16)}${et}</span>
        <span class="mini-valore" ${attrCifra(chiave, cent, 'arrotondato')}>${euroArrotondato(cent)}</span>
      </button>`;
    return `
      <div class="riepilogo" aria-label="Riepilogo del periodo">
        ${scheda('Entrate', 'entrate', t.entrate, 'arrow-down-left', 'tono-entrata')}
        ${scheda('Spese', 'spese', t.spese, 'arrow-up-right', 'tono-spesa')}
        ${scheda('Risparmio', 'risparmio', t.risparmio, 'piggy-bank', t.risparmio < 0 ? 'tono-negativo' : 'tono-risparmio')}
      </div>`;
  }

  function htmlElenco(gruppi, oggi, evidenziaId) {
    if (!gruppi.length) {
      return `
        <div class="stato-vuoto">
          <span class="cerchio cerchio-neutro" style="--dim:64px">${icona('inbox', 30)}</span>
          <h2>Nessun movimento</h2>
          <p>In questo periodo non c'è ancora nulla. Tocca il pulsante + per aggiungere una spesa.</p>
        </div>`;
    }
    return gruppi.map((g) => `
      <section class="giorno" data-data="${g.data}">
        <header class="giorno-testata">
          <h2>${etichettaGiorno(g.data, oggi)}</h2>
          ${g.haTotale ? `<span class="giorno-totale">${g.totale === 0 ? euro(0) : euroConSegno(g.totale)}</span>` : ''}
        </header>
        <div class="scheda lista-mov">
          ${g.movimenti.map((m) => htmlRigaMovimento(m, { evidenzia: m.id === evidenziaId })).join('')}
        </div>
      </section>`).join('');
  }

  async function disegna({ direzione = 0, evidenziaId = null, riassesta = false } = {}) {
    const mia = ++sequenza;
    const corrente = ciclo;
    const movimenti = await movimentiPeriodo(corrente.inizio, corrente.fine);
    if (mia !== sequenza) return; // nel frattempo l'utente ha cambiato periodo

    const oggi = oggiIso();
    const categorie = mappaDelleCategorie();
    const ind = indicatoreStipendio(movimenti, categorie, mappaDeiConti());
    const valoreEroe = ind.stato === 'assente' ? ind.uscite : Math.abs(ind.restano);

    const scrivi = () => {
      chiudiMenuAzioni();
      movimentiMostrati = new Map(movimenti.map((m) => [m.id, m]));
      titolo.textContent = etichettaCiclo(corrente, giornoInizio());
      contenuto.innerHTML = htmlIndicatore(ind, valoreEroe) + htmlRiepilogo(totaliPeriodo(movimenti))
        + htmlElenco(raggruppaPerGiorno(movimenti), oggi, evidenziaId);
    };
    // Un movimento aggiunto, cambiato o tolto: le righe scivolano al loro posto invece di saltare.
    // Si aspetta che il pannello dell'inserimento sia chiuso, così il movimento si vede accadere.
    if (riassesta && !direzione && transizioneDisponibile() && await quandoNessunPannello()) {
      if (mia !== sequenza) return;
      await riassestaElenco(scrivi);
      if (mia !== sequenza) return;
    } else {
      scrivi();
    }

    contenuto.classList.remove('slide-avanti', 'slide-indietro');
    if (direzione) {
      void contenuto.offsetWidth;
      contenuto.classList.add(direzione > 0 ? 'slide-avanti' : 'slide-indietro');
    }

    animaCifre(contenuto, cifreMostrate);

    // La barra parte da 0 e si riempie (la transizione CSS fa il resto).
    const barra = $('.barra-riempi', contenuto);
    if (barra) requestAnimationFrame(() => requestAnimationFrame(() => { barra.style.width = `${barra.dataset.larghezza}%`; }));

    if (evidenziaId) $('.appena-aggiunto', contenuto)?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }

  /**
   * Riscrive l'elenco dentro una transizione: le righe visibili prima e dopo hanno un nome (il loro id), così il
   * browser le fa scivolare dalla vecchia alla nuova posizione; quelle nuove entrano, quelle tolte escono.
   * Solo le righe vicine allo schermo: dare un nome a centinaia di righe renderebbe lenta la foto.
   */
  async function riassestaElenco(scrivi) {
    const nomiRighe = (vicine) => [...contenuto.querySelectorAll('.riga-mov[data-id], .giorno[data-data]')]
      .filter((el) => vicine.has(chiaveRiga(el)) || sulloSchermo(el))
      .map((el) => [el, `m${chiaveRiga(el)}`, 'riga']);
    const prima = nomiRighe(new Set());
    const visti = new Set(prima.map(([el]) => chiaveRiga(el)));
    const togliPrima = nomina(prima);
    let togliDopo = () => {};
    const { fatto, finita } = conTransizione(() => {
      scrivi();
      togliDopo = nomina(nomiRighe(visti));
    }, { tipi: ['elenco'] });
    await fatto;
    finita.then(() => { togliPrima(); togliDopo(); });
  }

  function vai(direzione) {
    ciclo = direzione > 0 ? cicloSuccessivo(ciclo, giornoInizio()) : cicloPrecedente(ciclo, giornoInizio());
    disegna({ direzione });
  }

  function tornaAdOggi() {
    const corrente = cicloContenente(oggiIso(), giornoInizio());
    if (corrente.inizio === ciclo.inizio) return;
    const direzione = corrente.inizio > ciclo.inizio ? 1 : -1;
    ciclo = corrente;
    disegna({ direzione });
  }

  radice.addEventListener('click', (e) => {
    const az = e.target.closest('[data-az]')?.dataset.az;
    if (az === 'prec') vai(-1);
    else if (az === 'succ') vai(1);
    else if (az === 'oggi') tornaAdOggi();
    else if (az === 'scheda-entrate' || az === 'scheda-spese') {
      const valore = $(`[data-az="${az}"] .mini-valore`, radice);
      document.dispatchEvent(new CustomEvent('spese2:vai', {
        detail: {
          rotta: 'categorie',
          periodo: { modo: 'mese', da: ciclo.inizio, a: ciclo.fine },
          tipo: az === 'scheda-entrate' ? 'entrata' : 'spesa',
          cifra: Number(valore?.dataset.cent),
          // La cifra della scheda "vola" fino al totale di Categorie (vedi mostra in app.js).
          legame: { da: `[data-az="${az}"] .mini-valore`, a: '.ct-totale [data-r="hero"]' },
        },
      }));
    } else if (az === 'scheda-risparmio') {
      apriDettaglioRisparmio({ ciclo, giornoInizio: giornoInizio() });
    } else if (az === 'registra-stipendio') {
      const stipendio = categoriaStipendio();
      apriInserimento({ iniziale: { tipo: 'entrata', categoriaId: stipendio?.id ?? null } });
    } else {
      const riga = e.target.closest('.riga-mov');
      // Subito dopo una pressione lunga il dito che si alza non deve anche aprire la modifica.
      if (riga && Date.now() - ultimaPressione > 600) apriInserimento({ movimento: movimentiMostrati.get(riga.dataset.id) });
    }
  });

  // ---- Tieni premuto su una riga: Modifica, Duplica, Elimina ----
  // Su Android tenere premuto genera lo stesso evento del clic destro del mouse (contextmenu): è il browser a
  // distinguere la pressione lunga dallo scorrimento, e col mouse funziona anche il tasto destro.
  let ultimaPressione = 0;
  radice.addEventListener('contextmenu', (e) => {
    const riga = e.target.closest('.riga-mov');
    const movimento = riga && movimentiMostrati.get(riga.dataset.id);
    if (!movimento) return;
    e.preventDefault(); // niente menu di Chrome (Copia, Seleziona…)
    ultimaPressione = Date.now();
    vibra(12);
    azioniRiga(riga, movimento);
  });

  async function azioniRiga(riga, m) {
    const scelta = await apriMenuAzioni(riga, [
      { id: 'modifica', etichetta: 'Modifica', icona: 'pencil' },
      { id: 'duplica', etichetta: 'Duplica', icona: 'copy' },
      { id: 'elimina', etichetta: 'Elimina', icona: 'trash-2', pericolo: true },
    ], { etichetta: 'Azioni sul movimento' });
    if (scelta === 'modifica') apriInserimento({ movimento: m });
    else if (scelta === 'duplica') duplica(m);
    else if (scelta === 'elimina') eliminaConAnnulla(m);
  }

  /** Nuovo movimento uguale a questo ma con la data di oggi: si controlla e si salva (l'importo si può riscrivere). */
  function duplica(m) {
    const { tipo, importo, categoriaId, contoId, contoDestinazioneId, nota } = m;
    apriInserimento({ iniziale: { tipo, importo, categoriaId, contoId, contoDestinazioneId, nota } });
  }

  /** Elimina subito, senza chiedere conferma: per qualche secondo "Annulla" lo rimette esattamente com'era. */
  async function eliminaConAnnulla(m) {
    try {
      await eliminaMovimento(m.id);
    } catch (errore) {
      console.error(errore);
      mostraToast('Non sono riuscito a eliminare. Riprova.');
      return;
    }
    vibra(15);
    avvisaMovimento(m, 'eliminato');
    mostraToast('Movimento eliminato', {
      durata: 6000,
      azione: {
        etichetta: 'Annulla',
        alClick: async () => {
          try {
            await ripristinaMovimento(m);
            avvisaMovimento(m, 'creato'); // torna al suo posto, evidenziato
          } catch (errore) {
            console.error(errore);
            mostraToast('Non sono riuscito a rimetterlo. Riprova.');
          }
        },
      },
    });
  }

  /** La prima volta che ci sono movimenti da mostrare, si spiega il gesto (una volta sola). */
  function suggerisciPressioneLunga() {
    const visti = impostazioni().suggerimentiVisti ?? [];
    if (suggerimentoMostrato || visti.includes(SUGGERIMENTO) || !movimentiMostrati.size) return;
    suggerimentoMostrato = true;
    salvaImpostazioni({ suggerimentiVisti: [...visti, SUGGERIMENTO] }).catch((errore) => console.error(errore));
    setTimeout(() => mostraToast('Novità: tieni premuto un movimento per duplicarlo o eliminarlo', { durata: 7000 }), 1500);
  }

  // Scorrimento orizzontale = cambio periodo (solo gesti decisamente orizzontali).
  let inizioX = 0;
  let inizioY = 0;
  let inizioT = 0;
  radice.addEventListener('touchstart', (e) => {
    if (e.touches.length !== 1) return;
    inizioX = e.touches[0].clientX;
    inizioY = e.touches[0].clientY;
    inizioT = Date.now();
  }, { passive: true });
  radice.addEventListener('touchend', (e) => {
    const t = e.changedTouches[0];
    const dx = t.clientX - inizioX;
    const dy = t.clientY - inizioY;
    if (Math.abs(dx) > SOGLIA_SWIPE && Math.abs(dx) > Math.abs(dy) * 1.6 && Date.now() - inizioT < 700) {
      vai(dx < 0 ? 1 : -1);
    }
  }, { passive: true });

  // pronto: la prima volta che la sezione ha i dati disegnati (serve alla transizione d'ingresso).
  const pronto = disegna();
  pronto.then(suggerisciPressioneLunga);

  return {
    pronto,
    /** Chiamata quando cambiano movimenti o impostazioni. */
    aggiorna(dettaglio = {}) {
      if (dettaglio.evento === 'impostazioni') {
        if (Object.keys(dettaglio).every((k) => k === 'evento' || k === 'suggerimentiVisti')) return; // nulla da ridisegnare
        if (!cicloValido(giornoInizio())) ciclo = cicloContenente(oggiIso(), giornoInizio());
        disegna();
        return;
      }
      // Dopo un salvataggio il movimento dev'essere visibile: se è fuori dal periodo mostrato, ci si sposta.
      const salvato = dettaglio.azione === 'creato' || dettaglio.azione === 'modificato';
      let direzione = 0;
      if (salvato && dettaglio.data && !dentroCiclo(dettaglio.data, ciclo)) {
        const nuovo = cicloContenente(dettaglio.data, giornoInizio());
        direzione = nuovo.inizio > ciclo.inizio ? 1 : -1;
        ciclo = nuovo;
      }
      disegna({ direzione, evidenziaId: salvato ? dettaglio.id : null, riassesta: true });
    },
  };
}
