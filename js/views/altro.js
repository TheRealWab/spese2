// Area "Altro" (SPEC §6.5), pensata come il profilo di chi usa l'app: in cima la scheda con foto e nome, poi aspetto
// (tema e sfondo), preferenze, automazioni, dati e sicurezza, informazioni, e la firma del creatore.

import { $, esc } from '../util/dom.js';
import { icona, cerchioIcona } from '../util/icone.js';
import { impostazioni, salvaImpostazioni } from '../model/impostazioni.js';
import { contiAttivi, contoPerId } from '../model/catalogo.js';
import { scegliConto, scegliNumero, scegliAbbinamento } from '../components/selettori.js';
import { apriImportazione } from '../components/importa-guidata.js';
import { apriRicorrenti } from '../components/ricorrenti-elenco.js';
import { apriSicurezza } from '../components/sicurezza-ui.js';
import { sicurezza } from '../model/blocco.js';
import { apriEsportaBackup } from '../components/backup-esporta.js';
import { apriRipristinaBackup } from '../components/backup-ripristina.js';
import { statoUltimoBackup, descriviUltimoBackup, promemoriaBackup } from '../model/backup.js';
import { promemoriaPassword } from '../model/chiave-backup.js';
import { apriProvaPassword } from '../components/prova-password.js';
import { statoArchiviazione } from '../util/archiviazione.js';
import { oggiIso, dataValida } from '../util/date.js';
import { VERSIONE_APP, CREATORE } from '../versione.js';
import { dataLunga } from '../util/formato.js';
import { marchioHtml } from '../util/marchio.js';
import { htmlAvatar } from '../components/avatar.js';
import { apriEditorProfilo } from '../components/editor-profilo.js';
import { apriScegliSfondo } from '../components/scegli-sfondo.js';
import { nomeSfondo } from '../model/aspetto.js';

const TEMI = [['auto', 'Automatico'], ['chiaro', 'Chiaro'], ['scuro', 'Scuro']];
const ORDINI = [['frequenza', 'Più usate'], ['manuale', 'Manuale']];

const segmentato = (opzioni, attivo, nome) => `
  <div class="segmentato" role="group" aria-label="${nome}">
    ${opzioni.map(([valore, etichetta]) => `<button type="button" data-${nome === 'Tema' ? 'tema' : 'ordine'}="${valore}" aria-pressed="${valore === attivo}">${etichetta}</button>`).join('')}
  </div>`;

export function monta(radice) {
  function disegna() {
    const imp = impostazioni();
    const conto = contoPerId(imp.contoPredefinito);
    const giorno = imp.giornoInizioMese;
    const backup = statoUltimoBackup(imp.ultimoBackup, oggiIso());
    const blocco = sicurezza();

    const profilo = imp.profilo;
    const haNome = Boolean(profilo.nome);

    const promemoria = promemoriaBackup(imp.ultimoBackup, imp.primoAvvio, oggiIso());
    const provaPassword = promemoriaPassword(imp.backupImpronta, oggiIso());

    radice.innerHTML = `
      <h1 class="solo-sr">Altro</h1>

      ${promemoria ? `
        <div class="scheda promemoria-backup" role="status">
          <span class="cerchio promemoria-icona" style="--dim:44px">${icona('triangle-alert', 22)}</span>
          <span class="riga-testo">
            <span class="riga-titolo">Backup da fare</span>
            <span class="riga-sotto">${promemoria.mai ? 'Non ne hai ancora fatto nessuno' : descriviUltimoBackup(promemoria)}</span>
          </span>
          <button type="button" class="pulsante pulsante-piccolo" data-az="backup-ora">Crea backup</button>
        </div>` : ''}

      ${provaPassword ? `
        <div class="scheda promemoria-backup" role="status">
          <span class="cerchio promemoria-icona" style="--dim:44px">${icona('fingerprint-pattern', 22)}</span>
          <span class="riga-testo">
            <span class="riga-titolo">Ricordi la password del backup?</span>
            <span class="riga-sotto">Su un telefono nuovo servirà lei</span>
          </span>
          <button type="button" class="pulsante pulsante-piccolo" data-az="prova-password">Provala</button>
        </div>` : ''}

      <button type="button" class="scheda profilo-scheda" data-az="profilo" aria-label="Il tuo profilo">
        ${htmlAvatar(profilo, 72)}
        <span class="profilo-testo">
          <span class="profilo-nome ${haNome ? '' : 'profilo-invito'}">${haNome ? esc(profilo.nome) : 'Il tuo profilo'}</span>
          <span class="profilo-sotto">${haNome ? (dataValida(imp.primoAvvio) ? `Attivo dal ${dataLunga(imp.primoAvvio)}` : '&nbsp;') : 'Aggiungi il tuo nome e una foto'}</span>
        </span>${icona('chevron-right', 18)}
      </button>

      <section class="gruppo">
        <h2 class="gruppo-titolo">Aspetto</h2>
        <div class="scheda">
          <div class="riga-lista riga-colonna">
            <span class="riga-titolo">Tema</span>
            ${segmentato(TEMI, imp.tema, 'Tema')}
          </div>
          <button type="button" class="riga-lista" data-az="sfondo">
            <span class="cerchio cerchio-neutro">${icona('palette', 20)}</span>
            <span class="riga-testo"><span class="riga-titolo">Sfondo</span><span class="riga-sotto">${esc(nomeSfondo(imp.sfondo))}</span></span>${icona('chevron-right', 18)}
          </button>
        </div>
      </section>

      <section class="gruppo">
        <h2 class="gruppo-titolo">Preferenze</h2>
        <div class="scheda">
          <button type="button" class="riga-lista" data-az="ciclo">
            <span class="cerchio cerchio-neutro">${icona('calendar-days', 20)}</span>
            <span class="riga-testo">
              <span class="riga-titolo">Inizio del mese</span>
              <span class="riga-sotto">${giorno === 1 ? 'Mese di calendario' : `Il periodo parte il giorno ${giorno}`}</span>
            </span>
            <span class="riga-valore">${giorno === 1 ? '1°' : giorno}</span>${icona('chevron-right', 18)}
          </button>

          <button type="button" class="riga-lista" data-az="conto">
            ${cerchioIcona(conto?.icona ?? 'landmark', conto?.colore, 40)}
            <span class="riga-testo">
              <span class="riga-titolo">Conto predefinito</span>
              <span class="riga-sotto">${esc(conto?.nome ?? '—')}</span>
            </span>${icona('chevron-right', 18)}
          </button>

          <div class="riga-lista riga-colonna">
            <span class="riga-titolo">Ordine delle categorie nell'inserimento</span>
            ${segmentato(ORDINI, imp.ordineCategorieInserimento, 'Ordine')}
          </div>
        </div>
      </section>

      <section class="gruppo">
        <h2 class="gruppo-titolo">Automazioni</h2>
        <div class="scheda">
          <button type="button" class="riga-lista" data-az="ricorrenti">
            <span class="cerchio cerchio-neutro">${icona('repeat', 20)}</span>
            <span class="riga-testo"><span class="riga-titolo">Movimenti ricorrenti</span><span class="riga-sotto">Stipendio, PAC, abbonamenti</span></span>${icona('chevron-right', 18)}
          </button>
        </div>
      </section>

      <section class="gruppo">
        <h2 class="gruppo-titolo">Dati e sicurezza</h2>
        <div class="scheda">
          <button type="button" class="riga-lista" data-az="importa">
            <span class="cerchio cerchio-neutro">${icona('upload', 20)}</span>
            <span class="riga-testo"><span class="riga-titolo">Importa dalla vecchia app</span><span class="riga-sotto">Porta qui movimenti, categorie e conti</span></span>${icona('chevron-right', 18)}
          </button>
          <button type="button" class="riga-lista" data-az="backup">
            <span class="cerchio cerchio-neutro">${icona('download', 20)}</span>
            <span class="riga-testo"><span class="riga-titolo">Backup</span><span class="riga-sotto">${descriviUltimoBackup(backup)}</span></span>
            ${promemoria ? '<span class="badge badge-avviso">Da fare</span>' : ''}${icona('chevron-right', 18)}
          </button>
          <button type="button" class="riga-lista" data-az="sicurezza">
            <span class="cerchio cerchio-neutro">${icona('shield-check', 20)}</span>
            <span class="riga-testo"><span class="riga-titolo">Sicurezza</span><span class="riga-sotto">${blocco.attiva ? (blocco.impronta ? 'Blocco attivo con PIN e impronta' : 'Blocco attivo con PIN') : 'Sblocco con impronta e PIN'}</span></span>${icona('chevron-right', 18)}
          </button>
        </div>
      </section>

      <section class="gruppo">
        <h2 class="gruppo-titolo">Informazioni</h2>
        <div class="scheda">
          <div class="riga-lista">
            <span class="cerchio cerchio-neutro">${icona('info', 20)}</span>
            <span class="riga-testo">
              <span class="riga-titolo">${marchioHtml()}</span>
              <span class="riga-sotto">Versione ${VERSIONE_APP}</span>
            </span>
          </div>
          <div class="riga-lista">
            <span class="cerchio cerchio-neutro">${icona('smartphone', 20)}</span>
            <span class="riga-testo">
              <span class="riga-titolo">Uso offline</span>
              <span class="riga-sotto" data-r="offline">Verifica in corso…</span>
            </span>
          </div>
          <div class="riga-lista">
            <span class="cerchio cerchio-neutro">${icona('database', 20)}</span>
            <span class="riga-testo">
              <span class="riga-titolo">Protezione dei dati</span>
              <span class="riga-sotto" data-r="archiviazione">Verifica in corso…</span>
            </span>
          </div>
        </div>
        <p class="nota-fondo">I tuoi dati restano su questo dispositivo. Nessun server, nessun invio.</p>
      </section>

      <p class="creatore">Creata da <strong>${esc(CREATORE)}</strong></p>`;

    mostraStatoOffline();
    mostraStatoArchiviazione();
  }

  /** Se il browser ha concesso la protezione dei dati dalla pulizia automatica (vedi util/archiviazione.js). */
  async function mostraStatoArchiviazione() {
    const campo = $('[data-r="archiviazione"]', radice);
    if (!campo) return;
    const stato = await statoArchiviazione();
    if (!campo.isConnected) return;
    campo.textContent = stato === true
      ? 'Protetti dalla cancellazione automatica'
      : (stato === false ? 'Non garantita: il backup è l\'unica salvezza' : 'Non verificabile in questo browser');
  }

  async function mostraStatoOffline() {
    const campo = $('[data-r="offline"]', radice);
    if (!campo) return;
    try {
      const registrazione = await navigator.serviceWorker?.getRegistration();
      campo.textContent = registrazione?.active
        ? 'Funziona anche offline'
        : 'Non ancora disponibile offline';
    } catch {
      campo.textContent = 'Non disponibile in questo browser';
    }
  }

  radice.addEventListener('click', async (e) => {
    const az = e.target.closest('[data-az]')?.dataset.az;
    const tema = e.target.closest('[data-tema]')?.dataset.tema;
    const ordine = e.target.closest('[data-ordine]')?.dataset.ordine;
    const imp = impostazioni();

    if (tema) {
      await salvaImpostazioni({ tema });
      disegna();
    } else if (ordine) {
      await salvaImpostazioni({ ordineCategorieInserimento: ordine });
      disegna();
    } else if (az === 'ciclo') {
      const scelto = await scegliNumero({
        titolo: 'Il mese inizia il giorno',
        descrizione: '1 = mese di calendario. Se ricevi lo stipendio il 27, scegli 27: ogni periodo andrà dal 27 al 26.',
        da: 1,
        a: 28,
        selezionato: imp.giornoInizioMese,
      });
      if (scelto && scelto !== imp.giornoInizioMese) {
        await salvaImpostazioni({ giornoInizioMese: scelto });
        disegna();
      }
    } else if (az === 'profilo') {
      await apriEditorProfilo();
      disegna();
    } else if (az === 'sfondo') {
      await apriScegliSfondo();
      disegna();
    } else if (az === 'ricorrenti') {
      apriRicorrenti();
    } else if (az === 'importa') {
      apriImportazione();
    } else if (az === 'sicurezza') {
      apriSicurezza();
    } else if (az === 'prova-password') {
      apriProvaPassword();
    } else if (az === 'backup-ora') {
      apriEsportaBackup();
    } else if (az === 'backup') {
      const scelta = await scegliAbbinamento({
        titolo: 'Backup',
        opzioni: [
          { id: 'esporta', nome: 'Crea un backup cifrato', icona: 'download', colore: 'indaco', sotto: 'Un file protetto da password, da conservare al sicuro' },
          { id: 'ripristina', nome: 'Ripristina da un backup', icona: 'upload', colore: 'azzurro', sotto: 'Unisci o sostituisci i dati con un file di backup' },
        ],
      });
      if (scelta === 'esporta') apriEsportaBackup();
      else if (scelta === 'ripristina') apriRipristinaBackup();
    } else if (az === 'conto') {
      const scelto = await scegliConto({ titolo: 'Conto predefinito', conti: contiAttivi(), selezionatoId: imp.contoPredefinito });
      if (scelto && scelto !== imp.contoPredefinito) {
        await salvaImpostazioni({ contoPredefinito: scelto });
        disegna();
      }
    }
  });

  disegna();
  return { aggiorna: disegna };
}
