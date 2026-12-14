// Avvio dell'app: database, dati iniziali, tema, navigazione tra le cinque aree, service worker.

import { apriDb } from './db.js';
import { eseguiSeedSeServe } from './model/seed.js';
import { caricaImpostazioni, impostazioni, applicaTema, seguiTemaDiSistema, assicuraPrimoAvvio } from './model/impostazioni.js';
import { applicaSfondo } from './util/sfondo-app.js';
import { richiediArchiviazionePersistente } from './util/archiviazione.js';
import { promemoriaBackup } from './model/backup.js';
import { promemoriaPassword } from './model/chiave-backup.js';
import { caricaCatalogo } from './model/catalogo.js';
import { oggiIso } from './util/date.js';
import { icona } from './util/icone.js';
import { iconaPiena } from './util/icone-piene.js';
import { esc } from './util/dom.js';
import { apriInserimento } from './components/inserimento.js';
import { impostaGestoreIndietro } from './components/pannello.js';
import { mostraToast } from './components/toast.js';
import { chiediAggiornamento } from './components/aggiornamento.js';
import { mostraSchedeRicorrenti } from './components/schede-ricorrenti.js';
import { elaboraRicorrenti } from './model/ricorrenti-db.js';
import { inizializzaBlocco, controllaBlocco } from './components/blocco.js';
import { VERSIONE_APP } from './versione.js';
import * as mese from './views/mese.js';
import * as altro from './views/altro.js';
import * as categorie from './views/categorie.js';
import * as patrimonio from './views/patrimonio.js';
import * as grafici from './views/grafici.js';
import { conTransizione, transizioneDisponibile, entroAlPiu, nomina } from './util/transizioni.js';


const ROTTE = [
  { id: 'mese', etichetta: 'Mese', icona: 'calendar-days', vista: mese },
  { id: 'grafici', etichetta: 'Grafici', icona: 'chart-no-axes-column', vista: grafici },
  { id: 'patrimonio', etichetta: 'Patrimonio', icona: 'landmark', vista: patrimonio },
  { id: 'categorie', etichetta: 'Categorie', icona: 'layout-grid', vista: categorie },
  { id: 'altro', etichetta: 'Altro', icona: 'ellipsis', vista: altro },
];

const vista = document.getElementById('vista');
let rottaCorrente = null;
let istanza = null;

const rottaDaHash = () => ROTTE.find((r) => r.id === location.hash.replace(/^#\/?/, '')) ?? ROTTE[0];

function costruisciNavigazione() {
  // L'indicatore (il cerchio colorato dietro la voce attiva) è uno solo e scorre da una voce all'altra.
  document.getElementById('nav').innerHTML = '<span class="nav-indicatore" aria-hidden="true"></span>' + ROTTE.map((r) => `
    <button type="button" class="nav-voce" data-rotta="${r.id}">
      <span class="nav-pillola"><span class="nav-ic nav-ic-linea">${icona(r.icona, 22)}</span><span class="nav-ic nav-ic-piena">${iconaPiena(r.icona, 22)}</span></span><span class="nav-etichetta">${r.etichetta}</span>
    </button>`).join('');
  document.getElementById('nav').addEventListener('click', (e) => {
    const id = e.target.closest('[data-rotta]')?.dataset.rotta;
    if (id) naviga(id);
  });
  document.getElementById('fab').innerHTML = icona('plus', 28);
  document.getElementById('fab').addEventListener('click', () => apriInserimento());
}

/** Il puntino arancione sulla voce "Altro" quando è ora di fare il backup (la scheda con il pulsante sta in Altro). */
function aggiornaPromemoriaBackup() {
  const voce = document.querySelector('.nav-voce[data-rotta="altro"]');
  if (!voce) return;
  const { ultimoBackup, primoAvvio, backupImpronta } = impostazioni();
  const serve = Boolean(promemoriaBackup(ultimoBackup, primoAvvio, oggiIso()) || promemoriaPassword(backupImpronta, oggiIso()));
  voce.toggleAttribute('data-promemoria', serve);
  if (serve) voce.setAttribute('aria-label', 'Altro, backup da fare');
  else voce.removeAttribute('aria-label');
}

/**
 * La barra in basso resta ferma ma si compatta (solo icone) quando si scorre verso il basso e si riespande
 * (icone e nomi) quando si risale o si torna in cima. Il pulsante + la segue.
 */
function inizializzaBarra() {
  const SOGLIA_CIMA = 24; // sotto questa posizione la barra è sempre estesa
  const SCATTO = 10; // quanto si deve scorrere prima di cambiare stato (evita sfarfallii)
  let ultimaY = window.scrollY;
  let inAttesa = false;
  const imposta = (compatta) => { document.documentElement.dataset.nav = compatta ? 'compatta' : 'estesa'; };
  window.addEventListener('scroll', () => {
    if (inAttesa) return;
    inAttesa = true;
    requestAnimationFrame(() => {
      inAttesa = false;
      const y = window.scrollY;
      const dy = y - ultimaY;
      if (y < SOGLIA_CIMA) imposta(false);
      else if (dy > SCATTO) imposta(true);
      else if (dy < -SCATTO) imposta(false);
      if (Math.abs(dy) > SCATTO || y < SOGLIA_CIMA) ultimaY = y;
    });
  }, { passive: true });
}

/** Cambio d'area chiesto dall'utente (tocco sulla barra): aggiorna la cronologia e la schermata. */
function naviga(id, opzioni = {}) {
  const rotta = ROTTE.find((r) => r.id === id) ?? ROTTE[0];
  if (rotta === rottaCorrente) {
    window.scrollTo({ top: 0, behavior: 'smooth' });
    return;
  }
  aggiornaCronologia(rotta);
  mostra(rotta, opzioni);
}

/**
 * Cronologia: base (Mese) → app (Mese) → area (un'altra area). Mese è sempre la voce sotto le altre aree,
 * così "indietro" da un'area ci torna da solo. Qui si fanno push SOLO dentro un tocco (vedi preparaCronologia).
 */
function aggiornaCronologia(rotta) {
  const tipo = history.state?.spese2;
  const url = `#/${rotta.id}`;
  if (rotta.id === 'mese') {
    if (tipo === 'area') history.back(); // torna alla voce Mese che sta sotto
    else history.replaceState(history.state, '', url);
  } else if (tipo === 'app') {
    history.pushState({ spese2: 'area' }, '', url);
  } else {
    history.replaceState(history.state, '', url);
  }
}

// Ogni cambio di sezione ha un numero: se ne arriva un altro prima che il primo sia disegnato, il primo rinuncia.
let generazione = 0;
// Dopo il "volo" di una cifra da una sezione all'altra, tornando subito indietro la cifra rifà il volo al contrario.
let ritorno = null;

/**
 * Disegna un'area senza toccare la cronologia. Con le transizioni attive la vecchia sezione esce di lato e la nuova
 * entra dall'altro, nella direzione della barra in basso (css/transizioni.css).
 * `legame`: { da, a } = selettori di una cifra nella sezione che si lascia e della stessa cifra in quella nuova:
 * la cifra "vola" dalla sua posizione alla nuova invece di scorrere con il resto.
 */
function mostra(rotta, { legame = null } = {}) {
  if (rotta === rottaCorrente) return;
  const precedente = rottaCorrente;
  rottaCorrente = rotta;
  const mia = ++generazione;
  aggiornaVoceAttiva(rotta);

  if (legame) ritorno = { da: rotta.id, a: precedente?.id, legame: { da: legame.a, a: legame.da } };
  else if (ritorno && precedente?.id === ritorno.da && rotta.id === ritorno.a) { legame = ritorno.legame; ritorno = null; }
  else ritorno = null;

  const animata = Boolean(precedente) && transizioneDisponibile();
  let togliNomi = () => {};
  let centPartenza = null;
  if (animata) {
    // La vecchia sezione va fotografata dov'era sullo schermo, anche se si era scesi nella pagina.
    document.documentElement.style.setProperty('--vt-scorri', `${-window.scrollY}px`);
    const partenza = legame ? vista.querySelector(legame.da) : null;
    centPartenza = partenza?.dataset.cent ?? null;
    togliNomi = nomina([[partenza, 'cifra']]);
  }

  const disegna = async () => {
    if (mia !== generazione) return;
    const contenitore = document.createElement('div');
    if (!animata) contenitore.className = 'vista-entra';
    vista.replaceChildren(contenitore);
    istanza = rotta.vista.monta(contenitore) ?? {};
    window.scrollTo(0, 0);
    if (!animata) return;
    await entroAlPiu(istanza.pronto); // la foto della nuova sezione va fatta con i dati già disegnati
    const arrivo = legame ? contenitore.querySelector(legame.a) : null;
    // Vola solo se è proprio la stessa cifra (tornando indietro, nel frattempo si può aver cambiato periodo o tipo).
    if (arrivo && arrivo.dataset.cent === centPartenza) {
      const togliPrima = togliNomi;
      const togliArrivo = nomina([[arrivo, 'cifra']]);
      togliNomi = () => { togliPrima(); togliArrivo(); };
    }
  };

  if (!animata) { disegna(); return; }
  const verso = ROTTE.indexOf(rotta) > ROTTE.indexOf(precedente) ? 'avanti' : 'indietro';
  conTransizione(disegna, { tipi: ['sezione', verso] }).finita.then(() => togliNomi());
}

/** Voce attiva della barra in basso e posizione del cerchio colorato. */
function aggiornaVoceAttiva(rotta) {
  document.querySelectorAll('.nav-voce').forEach((b) => {
    if (b.dataset.rotta === rotta.id) b.setAttribute('aria-current', 'page');
    else b.removeAttribute('aria-current');
  });
  const barra = document.getElementById('nav');
  barra.style.setProperty('--voce-attiva', ROTTE.indexOf(rotta));
  // Al primo disegno l'indicatore va subito al suo posto; l'animazione vale solo dai cambi successivi.
  if (!barra.dataset.animata) requestAnimationFrame(() => requestAnimationFrame(() => { barra.dataset.animata = '1'; }));
}

// ---- Tasto indietro ----
// La cronologia ha tre livelli: base (Mese) → app (Mese) → area (un'altra area). Mese sta sempre sotto
// le altre aree, quindi "indietro" da un'area ci torna da solo. Da Mese si arriva sulla voce di base:
// qui compare l'avviso e la pagina RESTA lì, così un secondo "indietro" esce dall'app in modo nativo.
//
// REGOLA D'ORO: push solo dentro un tocco. Chrome (Android) salta col tasto indietro le voci su cui la
// pagina fa pushState senza azione dell'utente ("history manipulation intervention"): un push dentro
// l'evento popstate faceva saltare la voce di base e il secondo "indietro" usciva senza avviso.

const MESSAGGIO_USCITA = 'Premi ancora il tasto indietro per uscire dall\'app';

// Dopo una ricarica la cronologia c'è già se la voce corrente è una delle nostre (app/area/base) o di un pannello.
let cronologiaPronta = false;

/** A ogni tocco: se la cronologia non è pronta (primo tocco) o siamo rimasti sulla base (dopo l'avviso), la ripristina. */
function preparaCronologia() {
  const tipo = history.state?.spese2;
  if (tipo === 'base') {
    history.pushState({ spese2: 'app' }, '', '#/mese'); // l'utente è rimasto: si risale sopra la base
    cronologiaPronta = true;
    return;
  }
  // Con un pannello aperto lo stato è { pannello }, non { spese2 }: senza questo segno ogni tocco dentro
  // un pannello rifarebbe la cronologia da capo.
  if (cronologiaPronta || tipo || history.state?.pannello !== undefined) { cronologiaPronta = true; return; }
  cronologiaPronta = true;
  const area = rottaCorrente?.id ?? 'mese';
  history.replaceState({ spese2: 'base' }, '', '#/mese');
  history.pushState({ spese2: 'app' }, '', '#/mese');
  if (area !== 'mese') history.pushState({ spese2: 'area' }, '', `#/${area}`);
}

/** Chiamata dal gestore unico di popstate quando "indietro" non riguarda un pannello. */
function suCronologia() {
  const tipo = history.state?.spese2;
  if (tipo === 'base') {
    mostra(ROTTE[0]);
    mostraToast(MESSAGGIO_USCITA, { durata: 5000 }); // niente push qui: resta sulla base
    return;
  }
  mostra(rottaDaHash()); // app o area: la schermata segue la voce raggiunta
}

function mostraErrore(errore) {
  console.error(errore);
  vista.innerHTML = `
    <div class="scheda stato-vuoto" role="alert">
      <h2>Non riesco ad aprire i dati</h2>
      <p>Il database del browser non è disponibile. Succede, ad esempio, in navigazione privata.</p>
      <p class="riga-sotto">${esc(errore?.message ?? '')}</p>
      <button type="button" class="pulsante" data-az="riprova">Riprova</button>
    </div>`;
  // Il tocco si collega qui e non con un attributo nell'HTML: la regola di sicurezza (CSP, in index.html) vieta il codice inline.
  vista.querySelector('[data-az="riprova"]').addEventListener('click', () => location.reload());
}

const CHIAVE_AGGIORNATA = 'spese2_aggiornata';

/** Esegue l'azione subito, oppure appena si chiude l'ultimo pannello: mai mentre si sta compilando un movimento. */
function quandoLibero(azione) {
  const pannelloAperto = () => document.querySelector('.pannello-sfondo:not(.avviso-app)') !== null;
  if (!pannelloAperto()) { azione(); return; }
  const attesa = setInterval(() => {
    if (pannelloAperto()) return;
    clearInterval(attesa);
    azione();
  }, 1000);
}

/** Ricarica l'app per usare i file della nuova versione. */
function ricaricaQuandoLibero() {
  quandoLibero(() => {
    try { sessionStorage.setItem(CHIAVE_AGGIORNATA, '1'); } catch { /* facoltativo: serve solo al messaggio */ }
    location.reload();
  });
}

function avvisaSeAggiornata() {
  try {
    if (sessionStorage.getItem(CHIAVE_AGGIORNATA) !== '1') return;
    sessionStorage.removeItem(CHIAVE_AGGIORNATA);
    mostraToast(`App aggiornata alla versione ${VERSIONE_APP}`);
  } catch { /* storage non disponibile */ }
}

/** Chiede alla versione in attesa il proprio numero (per scriverlo nell'avviso); senza risposta entro 1 s, nessun numero. */
function versioneInAttesa(lavoratore) {
  return new Promise((ok) => {
    const canale = new MessageChannel();
    const timer = setTimeout(() => ok(''), 1000);
    canale.port1.onmessage = (e) => { clearTimeout(timer); ok(String(e.data ?? '')); };
    try { lavoratore.postMessage({ tipo: 'versione' }, [canale.port2]); } catch { clearTimeout(timer); ok(''); }
  });
}

async function registraServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  const avevaControllo = Boolean(navigator.serviceWorker.controller);
  try {
    // Nessun "scope" esplicito: è la cartella dell'app (es. /spese2/), mai l'intera origine condivisa.
    const registrazione = await navigator.serviceWorker.register('./sw.js');

    // Aggiornamento su conferma: la nuova versione si scarica e resta "in attesa". Appena è pronta si chiede
    // all'utente; solo con "Aggiorna" si attiva (messaggio 'attiva' a sw.js) e, quando prende il controllo,
    // la pagina si ricarica per usare i file nuovi.
    let ricaricato = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!avevaControllo || ricaricato) return; // la prima installazione non deve ricaricare la pagina
      ricaricato = true;
      ricaricaQuandoLibero();
    });

    let inAttesaDiRisposta = false;
    let rifiutatoAlle = 0;
    const PAUSA_DOPO_RIFIUTO = 30 * 60 * 1000; // dopo "Più tardi" si richiede al massimo ogni mezz'ora
    const proponi = () => {
      const nuova = registrazione.waiting;
      if (!nuova || !navigator.serviceWorker.controller || inAttesaDiRisposta || ricaricato) return;
      if (Date.now() - rifiutatoAlle < PAUSA_DOPO_RIFIUTO) return;
      inAttesaDiRisposta = true;
      versioneInAttesa(nuova).then((versione) => {
        quandoLibero(async () => {
          const aggiorna = await chiediAggiornamento({ versione });
          inAttesaDiRisposta = false;
          if (aggiorna) nuova.postMessage({ tipo: 'attiva' });
          else rifiutatoAlle = Date.now();
        });
      });
    };
    const osservaInstallazione = (lavoratore) => {
      lavoratore?.addEventListener('statechange', () => { if (lavoratore.state === 'installed') proponi(); });
    };
    osservaInstallazione(registrazione.installing);
    registrazione.addEventListener('updatefound', () => osservaInstallazione(registrazione.installing));
    proponi(); // una versione già scaricata e in attesa dall'ultima volta
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState !== 'visible') return;
      registrazione.update().catch(() => {});
      proponi();
    });
  } catch (errore) {
    console.warn('Service worker non registrato:', errore);
  }
}

// ---- Movimenti ricorrenti ----
// L'app non gira in background: all'apertura (e quando si torna dopo un cambio di giorno) si registrano le scadenze
// dovute e si chiede conferma per quelle "con conferma". Mai doppioni: lo garantisce elaboraRicorrenti.

let ricorrentiElaboratiIl = null;
let elaborazioneInCorso = false;

async function eseguiRicorrenti({ forza = false } = {}) {
  const oggi = oggiIso();
  if (elaborazioneInCorso || (!forza && ricorrentiElaboratiIl === oggi)) return;
  elaborazioneInCorso = true;
  try {
    const esito = await elaboraRicorrenti(oggi);
    ricorrentiElaboratiIl = oggi;
    if (esito.registrati) mostraToast(`Registrati ${esito.registrati} ${esito.registrati === 1 ? 'movimento ricorrente' : 'movimenti ricorrenti'}`, { durata: 4500 });
    if (esito.problemi.length) mostraToast(`${esito.problemi.length === 1 ? 'Un ricorrente non è stato registrato' : `${esito.problemi.length} ricorrenti non sono stati registrati`}: controllali in Altro`, { durata: 6000 });
    if (esito.altre) setTimeout(() => eseguiRicorrenti({ forza: true }), 1500); // oltre il tetto per apertura: si continua a blocchi
    if (esito.inAttesa.length) quandoLibero(() => mostraSchedeRicorrenti(esito.inAttesa));
  } catch (errore) {
    console.error('Ricorrenti non elaborati:', errore);
  } finally {
    elaborazioneInCorso = false;
  }
}

async function avvia() {
  try {
    await apriDb();
    await eseguiSeedSeServe(oggiIso());
    await caricaImpostazioni();
    await assicuraPrimoAvvio(oggiIso());
    await caricaCatalogo();
  } catch (errore) {
    mostraErrore(errore);
    return;
  }

  applicaTema(impostazioni().tema);
  applicaSfondo(impostazioni().sfondo);
  seguiTemaDiSistema();
  richiediArchiviazionePersistente(); // senza attendere: protegge i dati dalla pulizia automatica del browser
  costruisciNavigazione();
  aggiornaPromemoriaBackup();
  inizializzaBarra();
  inizializzaBlocco();
  controllaBlocco(); // con il blocco attivo, copre subito tutto: i dati non restano visibili
  impostaGestoreIndietro(suCronologia);
  const rottaIniziale = rottaDaHash();
  mostra(rottaIniziale);
  history.replaceState(history.state, '', `#/${rottaIniziale.id}`);
  // click e tasti (non Esc) sono azioni "vere" per Chrome: solo lì si può modificare la cronologia.
  window.addEventListener('click', preparaCronologia, true);
  window.addEventListener('keydown', (e) => { if (e.key !== 'Escape') preparaCronologia(); }, true);
  avvisaSeAggiornata();

  document.addEventListener('spese2:movimenti', (e) => istanza?.aggiorna?.({ evento: 'movimenti', ...e.detail }));
  document.addEventListener('spese2:impostazioni', (e) => {
    aggiornaPromemoriaBackup(); // un backup appena fatto (o ripristinato) spegne il puntino
    istanza?.aggiorna?.({ evento: 'impostazioni', ...e.detail });
  });
  // Tornando all'app dopo qualche giorno il promemoria può essere scattato nel frattempo.
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') aggiornaPromemoriaBackup(); });
  document.addEventListener('spese2:categorie', (e) => istanza?.aggiorna?.({ evento: 'categorie', ...e.detail }));
  document.addEventListener('spese2:conti', (e) => istanza?.aggiorna?.({ evento: 'conti', ...e.detail }));
  // Una schermata chiede di passare a un'altra area, magari già impostata (da Mese a Categorie sullo stesso periodo).
  document.addEventListener('spese2:vai', (e) => {
    const rotta = ROTTE.find((r) => r.id === e.detail?.rotta);
    if (!rotta) return;
    rotta.vista.preimposta?.(e.detail);
    naviga(rotta.id, { legame: e.detail.legame ?? null });
  });
  // Un ricorrente nuovo, modificato o ripreso si elabora subito (le sue scadenze passate si registrano senza aspettare).
  document.addEventListener('spese2:ricorrenti', (e) => {
    istanza?.aggiorna?.({ evento: 'ricorrenti', ...e.detail });
    if (['creato', 'modificato', 'ripreso'].includes(e.detail?.azione)) eseguiRicorrenti({ forza: true });
  });
  // Tornando all'app dopo ore (o a mezzanotte passata) "Oggi" e i totali vanno riletti.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    istanza?.aggiorna?.({ evento: 'visibile' });
    eseguiRicorrenti(); // se è cambiato il giorno, ci sono nuove scadenze
  });

  eseguiRicorrenti();
  registraServiceWorker();
}

avvia();
