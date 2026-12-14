// Promemoria del backup con l'impronta: ogni tanto si chiede di scrivere la password del backup, per essere sicuri
// di ricordarla il giorno in cui servirà (su un telefono nuovo l'impronta non c'è più: il file si apre solo con lei).
// La password si confronta con l'impronta della chiave conservata: non serve il sensore e non si salva nulla in chiaro.

import { apriPannello } from './pannello.js';
import { esc } from '../util/dom.js';
import { icona } from '../util/icone.js';
import { provaPasswordBackup } from '../model/backup-db.js';
import { apriEsportaBackup } from './backup-esporta.js';
import { mostraToast } from './toast.js';

export function apriProvaPassword() {
  const stato = { errore: '', sbagliate: 0, lavoro: false };
  let radice = null;

  const ctrl = apriPannello({
    tipo: 'dialogo',
    etichetta: 'Prova la password del backup',
    riempi(el, c) {
      radice = el;
      disegna();
      el.addEventListener('submit', (e) => { e.preventDefault(); prova(c); });
      el.addEventListener('click', (e) => {
        const az = e.target.closest('[data-az]')?.dataset.az;
        if (az === 'prova') prova(c);
        else if (az === 'chiudi') c.chiudi(undefined);
        else if (az === 'nuova') { c.chiudi(undefined); apriEsportaBackup({ conPassword: true }); }
      });
      requestAnimationFrame(() => radice.querySelector('#prova-pwd')?.focus());
    },
  });
  return ctrl.chiuso;

  function disegna() {
    const scritta = radice.querySelector('#prova-pwd')?.value ?? '';
    radice.innerHTML = `
      <form class="dialogo-corpo" autocomplete="off">
        <h2>Ricordi la password del backup?</h2>
        <p>Scrivila per controllare. Su un telefono nuovo i tuoi backup si apriranno solo con lei.</p>
        <input id="prova-pwd" class="campo-testo" type="password" autocomplete="off" autocapitalize="none" spellcheck="false" aria-label="Password del backup">
        ${stato.errore ? `<p class="flusso-errore" role="alert">${icona('triangle-alert', 18)}<span>${esc(stato.errore)}</span></p>` : ''}
        ${stato.sbagliate >= 2 ? `<p class="flusso-nota">${icona('info', 18)}<span>Non la ricordi? Crea subito un backup con una password nuova e annotala. I backup vecchi restano apribili solo con quella vecchia.</span></p>` : ''}
      </form>
      <div class="dialogo-azioni ${stato.sbagliate >= 2 ? 'dialogo-azioni-colonna' : ''}">
        ${stato.sbagliate >= 2 ? '<button type="button" class="pulsante pulsante-secondario" data-az="nuova">Backup con una password nuova</button>' : ''}
        <button type="button" class="pulsante pulsante-secondario" data-az="chiudi">Più tardi</button>
        <button type="button" class="pulsante" data-az="prova" ${stato.lavoro ? 'disabled' : ''}>Controlla</button>
      </div>`;
    const campo = radice.querySelector('#prova-pwd');
    campo.value = scritta;
  }

  async function prova(c) {
    if (stato.lavoro) return;
    const password = radice.querySelector('#prova-pwd')?.value ?? '';
    if (!password) { stato.errore = 'Scrivi la password.'; disegna(); return; }
    stato.lavoro = true;
    stato.errore = '';
    disegna();
    const giusta = await provaPasswordBackup(password).catch(() => false);
    stato.lavoro = false;
    if (giusta) {
      c.chiudi(true);
      mostraToast('Password giusta. Te la richiedo tra 3 mesi.');
      return;
    }
    stato.sbagliate += 1;
    stato.errore = 'Non è quella giusta. Riprova.';
    disegna();
    radice.querySelector('#prova-pwd').value = '';
    radice.querySelector('#prova-pwd').focus();
  }
}
