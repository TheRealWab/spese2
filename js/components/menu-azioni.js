// Menu breve di azioni attaccato a un elemento (per esempio tenendo premuta una riga di Mese).
//
// È un popover nativo del browser: sta sopra a tutto, si chiude toccando fuori, con Esc e (su Android) con il tasto
// indietro. La posizione la decide il CSS con l'ancoraggio (anchor positioning): sotto la riga, oppure sopra se sotto
// non c'è spazio (css/components.css, .menu-azioni).

import { esc } from '../util/dom.js';
import { icona } from '../util/icone.js';

let aperto = null; // { menu, ancora, risolvi } del menu aperto (ce n'è al massimo uno)

/** Chiude il menu aperto, se c'è (per esempio quando l'elenco sotto viene ridisegnato). */
export function chiudiMenuAzioni() {
  aperto?.menu.hidePopover?.();
}

/**
 * Apre il menu sotto (o sopra) `ancora`.
 * @param {HTMLElement} ancora
 * @param {{id: string, etichetta: string, icona: string, pericolo?: boolean}[]} voci
 * @param {{etichetta?: string}} opzioni  etichetta: cosa descrive il menu, per i lettori di schermo
 * @returns {Promise<string|null>} l'id della voce scelta, oppure null se il menu si chiude senza scelta
 */
export function apriMenuAzioni(ancora, voci, { etichetta = 'Azioni' } = {}) {
  chiudiMenuAzioni();
  // Il popover è un velo trasparente a tutto schermo con il menu dentro: un tocco fuori dal menu cade sul velo e
  // chiude soltanto, senza aprire per sbaglio la riga che sta sotto.
  const menu = document.createElement('div');
  menu.className = 'menu-velo';
  menu.popover = 'auto';
  menu.innerHTML = `<div class="menu-azioni" role="menu" aria-label="${esc(etichetta)}">${voci.map((v) => `
    <button type="button" role="menuitem" class="menu-voce${v.pericolo ? ' menu-voce-pericolo' : ''}" data-voce="${esc(v.id)}">
      ${icona(v.icona, 20)}<span>${esc(v.etichetta)}</span>
    </button>`).join('')}</div>`;

  ancora.style.anchorName = '--menu-azioni';
  ancora.classList.add('menu-ancora');
  document.body.append(menu);

  return new Promise((risolvi) => {
    let scelta = null;
    aperto = { menu, ancora, risolvi };

    menu.addEventListener('click', (e) => {
      const voce = e.target.closest('[data-voce]');
      if (!voce && e.target.closest('.menu-azioni')) return; // tocco nel menu ma non su una voce
      scelta = voce?.dataset.voce ?? null;
      menu.hidePopover();
    });
    menu.addEventListener('toggle', (e) => {
      if (e.newState !== 'closed') return;
      ancora.style.anchorName = '';
      ancora.classList.remove('menu-ancora');
      menu.remove();
      if (aperto?.menu === menu) aperto = null;
      risolvi(scelta);
    });

    menu.showPopover();
    menu.querySelector('[data-voce]')?.focus({ preventScroll: true });
  });
}

// Se "indietro" cambia la cronologia mentre il menu è aperto (browser senza chiusura nativa col tasto indietro),
// il menu non deve restare appeso a una schermata che non c'è più.
window.addEventListener('popstate', chiudiMenuAzioni);
