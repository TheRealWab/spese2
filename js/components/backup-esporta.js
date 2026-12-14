// Schermata "Crea un backup cifrato" (SPEC §9.2): password, cifratura e salvataggio del file.
// Dove il browser lo permette si sceglie cartella e nome del file, e si può sostituire il backup della volta
// prima (un solo file invece di tanti); altrimenti il file va nella cartella Download.
// Con il backup con l'impronta attivo (model/chiave-backup.js) la password non si scrive: basta l'impronta.

import { apriPannello } from './pannello.js';
import { esc } from '../util/dom.js';
import { icona } from '../util/icone.js';
import { oggiIso } from '../util/date.js';
import { scaricaFile } from '../util/scarica.js';
import { LUNGHEZZA_MINIMA_PASSWORD, nomeFileBackup, ErroreBackup } from '../model/backup.js';
import {
  creaBackup, creaBackupConChiave, chiaveBackupDaImpronta, segnaBackupFatto,
  attivaImprontaBackup, cambiaPasswordImpronta, disattivaImprontaBackup,
} from '../model/backup-db.js';
import { impostazioni } from '../model/impostazioni.js';
import { passwordCorrisponde } from '../model/chiave-backup.js';
import { segretoImprontaDisponibile } from '../model/impronta.js';
import { conferma } from './selettori.js';
import {
  sceltaFileDisponibile, leggiFileBackup, ricordaFileBackup, dimenticaFileBackup, scegliNuovoFile,
  permessoDiScrittura, scriviSuFile, condivisioneDisponibile,
} from '../model/file-backup.js';

const CHIAVE_MODO = 'spese2_backup_modo'; // "nuovo" | "sovrascrivi": si ricorda l'ultima scelta

const leggiModoPreferito = () => { try { return localStorage.getItem(CHIAVE_MODO) === 'sovrascrivi' ? 'sovrascrivi' : 'nuovo'; } catch { return 'nuovo'; } };
const salvaModoPreferito = (modo) => { try { localStorage.setItem(CHIAVE_MODO, modo); } catch { /* facoltativo */ } };

export function apriEsportaBackup({ conPassword = false } = {}) {
  const conImpronta = Boolean(impostazioni().backupImpronta);
  const stato = {
    fase: 'form', errore: '', mostra: false,
    metodo: conImpronta && !conPassword ? 'impronta' : 'password', // "impronta" | "password"
    password: null, // dopo un backup con la password, finché il pannello è aperto: serve per attivare l'impronta
    offerta: null, // dopo il backup: "attiva" | "aggiorna" l'impronta con la password appena usata
    lavoro: false, // attivazione dell'impronta in corso
    esitoImpronta: null, // { ok, testo }
    scelta: sceltaFileDisponibile(), // il browser sa far scegliere dove salvare?
    precedente: null, // il file scelto la volta prima, se c'è ancora
    modo: 'nuovo', // "nuovo" | "sovrascrivi"
    esito: null, // { tipo: "file" | "download", nome, sostituito, condivisibile }
  };
  let radice = null;

  const ctrl = apriPannello({
    tipo: 'pieno',
    etichetta: 'Crea un backup cifrato',
    riempi(el, c) {
      radice = el;
      el.addEventListener('click', (e) => suTocco(e, c));
      el.addEventListener('submit', (e) => { e.preventDefault(); crea(); });
      disegna();
      if (stato.scelta) {
        leggiFileBackup().then((handle) => {
          if (!handle || !radice?.isConnected || stato.fase !== 'form') return;
          stato.precedente = handle;
          stato.modo = leggiModoPreferito();
          conservandoICampi(disegna);
        });
      }
    },
  });
  ctrl.chiuso.then(() => { stato.password = null; });
  return ctrl.chiuso;

  // ------------------------------------------------------------------------------------------

  /** Ridisegna senza perdere le password già scritte. */
  function conservandoICampi(azione) {
    const valori = [radice.querySelector('#pwd1')?.value ?? '', radice.querySelector('#pwd2')?.value ?? ''];
    azione();
    const [p1, p2] = [radice.querySelector('#pwd1'), radice.querySelector('#pwd2')];
    if (p1) p1.value = valori[0];
    if (p2) p2.value = valori[1];
  }

  function disegna() {
    const corpo = { form: corpoForm, attesa: corpoAttesa, fatto: corpoFatto }[stato.fase]();
    radice.innerHTML = `
      <div class="flusso">
        <header class="flusso-testata">
          <button type="button" class="btn-icona" data-az="chiudi" aria-label="Chiudi">${icona('x', 24)}</button>
          <h2 class="flusso-titolo">Backup cifrato</h2>
        </header>
        <div class="flusso-corpo">${corpo.html}</div>
        <footer class="flusso-piede">${corpo.piede}</footer>
      </div>`;
  }

  function htmlDoveSalvare() {
    if (!stato.scelta) {
      return `<p class="flusso-nota">${icona('info', 18)}<span>Su questo browser il file viene salvato nella cartella Download. Dopo il salvataggio potrai condividerlo o spostarlo dove vuoi.</span></p>`;
    }
    const opzione = (modo, titolo, sotto) => `
      <button type="button" class="opzione" role="radio" aria-checked="${stato.modo === modo}" data-modo="${modo}">
        <span class="opzione-testo">${titolo}<br><span class="riga-sotto">${sotto}</span></span>
        ${stato.modo === modo ? `<span class="opzione-spunta">${icona('check', 22)}</span>` : ''}
      </button>`;
    return `
      <section class="gruppo">
        <h3 class="gruppo-titolo">Dove salvarlo</h3>
        <div class="opzioni" role="radiogroup" aria-label="Dove salvare il backup">
          ${opzione('nuovo', 'Scegli dove salvare', 'Si apre la scelta della cartella e del nome del file')}
          ${stato.precedente ? opzione('sovrascrivi', 'Sostituisci il backup precedente', `«${esc(stato.precedente.name)}» viene sostituito: terrai un solo file`) : ''}
        </div>
      </section>`;
  }

  function corpoFormImpronta() {
    return {
      html: `
        <section class="scheda flusso-intro">
          <span class="cerchio col-indaco" style="--dim:56px">${icona('fingerprint-pattern', 28)}</span>
          <h3>Backup con l'impronta</h3>
          <p>Il file viene cifrato con la tua password del backup, conservata su questo telefono e apribile solo con la tua impronta. Su un altro telefono il file si apre con la password.</p>
        </section>

        ${htmlDoveSalvare()}

        <div class="chip-riga">
          <button type="button" class="chip" data-az="usa-password">${icona('pencil', 16)} Scrivi la password</button>
          <button type="button" class="chip" data-az="disattiva-impronta">${icona('x', 16)} Disattiva l'impronta</button>
        </div>
        ${stato.errore ? `<p class="flusso-errore" role="alert">${icona('triangle-alert', 18)}<span>${esc(stato.errore)}</span></p>` : ''}`,
      piede: `<button type="button" class="pulsante pulsante-grande" data-az="crea">${icona('fingerprint-pattern', 20)} Salva con l'impronta</button>`,
    };
  }

  function corpoForm() {
    if (stato.metodo === 'impronta') return corpoFormImpronta();
    const tipo = stato.mostra ? 'text' : 'password';
    return {
      html: `
        <section class="scheda flusso-intro">
          <span class="cerchio col-indaco" style="--dim:56px">${icona('download', 28)}</span>
          <h3>Metti i tuoi dati al sicuro</h3>
          <p>Il backup è un file cifrato con una password che scegli ora. Senza la password nessuno può leggerlo.</p>
        </section>

        <form id="form-backup" class="campo-gruppo" autocomplete="off">
          <div class="campo">
            <label for="pwd1">Password (almeno ${LUNGHEZZA_MINIMA_PASSWORD} caratteri)</label>
            <input id="pwd1" class="campo-testo" type="${tipo}" autocomplete="new-password" autocapitalize="none" spellcheck="false">
          </div>
          <div class="campo">
            <label for="pwd2">Ripeti la password</label>
            <input id="pwd2" class="campo-testo" type="${tipo}" autocomplete="new-password" autocapitalize="none" spellcheck="false">
          </div>
          <div class="chip-riga">
            <button type="button" class="chip" data-az="mostra" aria-pressed="${stato.mostra}">${icona(stato.mostra ? 'check' : 'search', 16)} Mostra le password</button>
            ${impostazioni().backupImpronta ? `<button type="button" class="chip" data-az="usa-impronta">${icona('fingerprint-pattern', 16)} Usa l'impronta</button>` : ''}
          </div>
        </form>

        ${htmlDoveSalvare()}

        <p class="flusso-nota flusso-nota-avviso">${icona('triangle-alert', 18)}<span>Se dimentichi la password, il backup <strong>non si può recuperare</strong>: nessuno può farlo, nemmeno questa app. Annotala in un posto sicuro.${stato.modo === 'sovrascrivi' && stato.precedente ? ' Sostituendo il vecchio file, vale la password che scrivi adesso.' : ''}</span></p>
        ${stato.errore ? `<p class="flusso-errore" role="alert">${icona('triangle-alert', 18)}<span>${esc(stato.errore)}</span></p>` : ''}`,
      piede: '<button type="button" class="pulsante pulsante-grande" data-az="crea">Crea e salva il backup</button>',
    };
  }

  function corpoAttesa() {
    return {
      html: `<div class="stato-vuoto flusso-attesa" role="status">${icona('refresh-cw', 32)}<h2>Cifratura e verifica in corso…</h2><p>${stato.metodo === 'impronta' ? 'Conferma con l\'impronta: poi il backup' : 'Il backup'} viene creato e subito riaperto per controllo. Può servire qualche secondo.</p></div>`,
      piede: '',
    };
  }

  function corpoFatto() {
    const e = stato.esito;
    const dove = e.tipo === 'file'
      ? `<li>${esc(e.nome)}</li><li>${e.sostituito ? 'Il backup precedente è stato sostituito' : 'nella posizione che hai scelto'}</li>`
      : `<li>${esc(e.nome)}</li><li>nella cartella Download del telefono</li>`;
    return {
      html: `
        <div class="flusso-esito" role="status">
          <span class="cerchio col-verde" style="--dim:64px">${icona('check', 32)}</span>
          <h2>Backup salvato</h2>
          <ul>${dove}</ul>
        </div>
        <p class="flusso-nota flusso-nota-avviso">${icona('triangle-alert', 18)}<span>Copia il file anche fuori dal telefono (computer, cavo USB, altro dispositivo): se perdi il telefono, perdi anche il backup.</span></p>
        ${htmlOffertaImpronta()}`,
      piede: `
        <div class="sic-azioni">
          ${e.condivisibile ? `<button type="button" class="pulsante pulsante-grande pulsante-secondario" data-az="condividi">Condividi o sposta il file</button>` : ''}
          <button type="button" class="pulsante pulsante-grande" data-az="chiudi">Fine</button>
        </div>`,
    };
  }

  /** Dopo un backup con la password: proporre l'impronta per i prossimi (o aggiornarla), e com'è andata. */
  function htmlOffertaImpronta() {
    const esito = stato.esitoImpronta
      ? `<p class="${stato.esitoImpronta.ok ? 'flusso-nota' : 'flusso-errore'}" role="status">${icona(stato.esitoImpronta.ok ? 'check' : 'triangle-alert', 18)}<span>${esc(stato.esitoImpronta.testo)}</span></p>`
      : '';
    if (!stato.offerta) return esito;
    const aggiorna = stato.offerta === 'aggiorna';
    return `
      <section class="scheda flusso-intro">
        <span class="cerchio col-indaco" style="--dim:48px">${icona('fingerprint-pattern', 24)}</span>
        <h3>${aggiorna ? 'Password diversa da quella dell\'impronta' : 'La prossima volta, solo l\'impronta'}</h3>
        <p>${aggiorna
          ? 'Hai usato una password diversa da quella conservata con l\'impronta. Vuoi usare questa anche per i prossimi backup con l\'impronta?'
          : 'Wallet conserva questa password sul telefono, chiusa con la tua impronta: dai prossimi backup non dovrai più scriverla. Ogni 3 mesi ti chiederà di provarla, così non la dimentichi.'}</p>
        <button type="button" class="pulsante" data-az="attiva-impronta" ${stato.lavoro ? 'disabled' : ''}>${icona('fingerprint-pattern', 20)} ${aggiorna ? 'Usa questa password' : 'Attiva l\'impronta'}</button>
      </section>
      ${esito}`;
  }

  /** Che cosa proporre dopo un backup fatto con la password. */
  async function offertaImpronta(password) {
    const record = impostazioni().backupImpronta;
    if (record) return (await passwordCorrisponde(password, record)) ? null : 'aggiorna';
    return (await segretoImprontaDisponibile()) === false ? null : 'attiva';
  }

  async function attivaImpronta() {
    if (!stato.password || stato.lavoro) return;
    stato.lavoro = true;
    stato.esitoImpronta = null;
    disegna();
    try {
      if (stato.offerta === 'aggiorna') await cambiaPasswordImpronta(stato.password);
      else await attivaImprontaBackup(stato.password);
      stato.esitoImpronta = { ok: true, testo: 'Fatto: dal prossimo backup basta l\'impronta.' };
      stato.offerta = null;
      stato.password = null;
    } catch (e) {
      console.warn('Impronta per il backup non attivata:', e);
      if (e?.message === 'prf-non-supportata') {
        stato.offerta = null;
        stato.password = null;
        stato.esitoImpronta = { ok: false, testo: 'Questo telefono non permette di usare l\'impronta per il backup: continua a usare la password.' };
      } else if (e?.name === 'NotAllowedError') {
        stato.esitoImpronta = { ok: false, testo: 'Impronta annullata. Puoi riprovare.' };
      } else {
        stato.esitoImpronta = { ok: false, testo: 'Non sono riuscito ad attivare l\'impronta. Riprova.' };
      }
    }
    stato.lavoro = false;
    disegna();
  }

  /** Il messaggio per un backup non riuscito. */
  function messaggioErrore(e, file) {
    if (e?.name === 'NotAllowedError') return 'Impronta annullata o non riconosciuta. Riprova, oppure scrivi la password.';
    if (e?.message === 'prf-non-supportata') return 'Il telefono non ha restituito la chiave dell\'impronta. Scrivi la password.';
    if (e instanceof ErroreBackup && e.message.startsWith('L\'impronta')) return `${e.message} Scrivi la password e riattiva l'impronta.`;
    if (e instanceof ErroreBackup) return `Il backup creato non ha superato la verifica, quindi non è stato salvato. ${e.message}`;
    return file ? 'Non sono riuscito a scrivere il file. Riprova, magari scegliendo un\'altra posizione.' : 'Non sono riuscito a creare il backup. Riprova.';
  }

  // ---- Salvataggio ----

  /**
   * Il file su cui scrivere: quello della volta prima (se si è scelto di sostituirlo e c'è ancora) oppure uno nuovo,
   * scelto con la finestra di sistema. Va chiamata subito dopo il tocco dell'utente. Lancia AbortError se annulla.
   */
  async function ottieniFile(nomeFile) {
    if (stato.modo === 'sovrascrivi' && stato.precedente) {
      const attuale = stato.precedente;
      let disponibile = await permessoDiScrittura(attuale);
      if (disponibile) {
        try { await attuale.getFile(); } catch { disponibile = false; /* il file è stato spostato o cancellato */ }
      }
      if (disponibile) return attuale;
      await dimenticaFileBackup();
      stato.precedente = null;
    }
    return scegliNuovoFile(nomeFile);
  }

  async function crea() {
    let password = null;
    if (stato.metodo === 'password') {
      const [p1, p2] = [radice.querySelector('#pwd1')?.value ?? '', radice.querySelector('#pwd2')?.value ?? ''];
      if (p1.length < LUNGHEZZA_MINIMA_PASSWORD) { errore(`La password deve avere almeno ${LUNGHEZZA_MINIMA_PASSWORD} caratteri.`); return; }
      if (p1 !== p2) { errore('Le due password non coincidono.'); return; }
      password = p1;
    }

    const nomeFile = nomeFileBackup(oggiIso());
    const sostituisce = stato.modo === 'sovrascrivi' && Boolean(stato.precedente);
    let file = null;
    if (stato.scelta) {
      try {
        file = await ottieniFile(nomeFile);
      } catch (e) {
        if (e?.name === 'AbortError') return; // ha chiuso la finestra senza scegliere: resta tutto com'è
        console.warn('Scelta del file non riuscita, si usa il download:', e);
      }
    }

    stato.fase = 'attesa';
    disegna();
    try {
      // Prima il file (la scelta va fatta subito dopo il tocco), poi l'impronta.
      const testo = password ? await creaBackup(password) : await creaBackupConChiave(await chiaveBackupDaImpronta());
      if (file) {
        await scriviSuFile(file, testo);
        await ricordaFileBackup(file);
        salvaModoPreferito(sostituisce ? 'sovrascrivi' : 'nuovo');
        stato.esito = { tipo: 'file', nome: file.name, sostituito: sostituisce && file === stato.precedente, condivisibile: null };
      } else {
        scaricaFile(nomeFile, testo);
        const condivisibile = new File([testo], nomeFile, { type: 'application/json' });
        stato.esito = { tipo: 'download', nome: nomeFile, sostituito: false, condivisibile: condivisioneDisponibile(condivisibile) ? condivisibile : null };
      }
      await segnaBackupFatto();
      if (password) {
        try { stato.offerta = await offertaImpronta(password); } catch { stato.offerta = null; }
        stato.password = stato.offerta ? password : null;
      }
      stato.fase = 'fatto';
    } catch (e) {
      console.error(e);
      stato.fase = 'form';
      stato.errore = messaggioErrore(e, file);
    }
    disegna();
  }

  async function disattiva() {
    const si = await conferma({
      titolo: 'Disattivare l\'impronta per il backup?',
      testo: 'I prossimi backup chiederanno di nuovo la password. I file già salvati non cambiano.',
      etichettaConferma: 'Disattiva',
    });
    if (!si || !radice?.isConnected) return;
    await disattivaImprontaBackup();
    stato.metodo = 'password';
    stato.errore = '';
    disegna();
  }

  function errore(testo) {
    stato.errore = testo;
    conservandoICampi(disegna);
  }

  async function condividi() {
    const file = stato.esito?.condivisibile;
    if (!file) return;
    try {
      await navigator.share({ files: [file], title: 'Backup di Wallet' });
    } catch (e) {
      if (e?.name !== 'AbortError') console.warn('Condivisione non riuscita:', e);
    }
  }

  function suTocco(e, c) {
    const az = e.target.closest('[data-az]')?.dataset.az;
    const modo = e.target.closest('[data-modo]')?.dataset.modo;
    if (modo && modo !== stato.modo) {
      stato.modo = modo;
      conservandoICampi(disegna);
    } else if (az === 'chiudi') {
      c.chiudi(undefined);
    } else if (az === 'crea') {
      crea();
    } else if (az === 'condividi') {
      condividi();
    } else if (az === 'attiva-impronta') {
      attivaImpronta();
    } else if (az === 'usa-password' || az === 'usa-impronta') {
      stato.metodo = az === 'usa-password' ? 'password' : 'impronta';
      stato.errore = '';
      disegna();
    } else if (az === 'disattiva-impronta') {
      disattiva();
    } else if (az === 'mostra') {
      stato.mostra = !stato.mostra;
      stato.errore = '';
      conservandoICampi(disegna);
    }
  }
}
