// Transizioni tra due stati della pagina con le View Transitions del browser: il browser fotografa la schermata
// prima e dopo il cambio e anima da solo la differenza (le animazioni stanno in css/transizioni.css).
// Senza supporto, con "Rimuovi animazioni" attivo o con l'app in background il cambio resta istantaneo.

import { movimentoRidotto } from './dom.js';

/** Vero se una transizione animata ha senso adesso. */
export function transizioneDisponibile() {
  return typeof document.startViewTransition === 'function'
    && !movimentoRidotto()
    && document.visibilityState === 'visible';
}

/**
 * Esegue `aggiorna` (che cambia la pagina) dentro una transizione animata.
 * `tipi` sceglie le animazioni nel CSS (per esempio ['sezione', 'avanti']).
 * Ritorna { fatto, finita }: `fatto` quando la pagina è cambiata, `finita` quando l'animazione è conclusa.
 * Nessuna delle due promesse fallisce per colpa della transizione (solo se fallisce `aggiorna`).
 */
export function conTransizione(aggiorna, { tipi = [] } = {}) {
  if (!transizioneDisponibile()) {
    const fatto = Promise.resolve(aggiorna());
    return { fatto, finita: fatto.catch(() => {}) };
  }
  let transizione;
  try {
    transizione = document.startViewTransition({ update: aggiorna, types: tipi });
  } catch {
    transizione = document.startViewTransition(aggiorna); // Chrome senza i "tipi" (prima della 125)
  }
  // Una transizione saltata (ne parte un'altra, o un nome doppio) non è un errore: la pagina cambia lo stesso.
  transizione.ready.catch(() => {});
  return { fatto: transizione.updateCallbackDone, finita: transizione.finished.catch(() => {}) };
}

/** Aspetta `promessa`, ma non oltre `massimo` ms: durante una transizione la schermata resta ferma. */
export function entroAlPiu(promessa, massimo = 300) {
  return Promise.race([Promise.resolve(promessa).catch(() => {}), new Promise((ok) => setTimeout(ok, massimo))]);
}

/** Si risolve quando non ci sono più pannelli aperti né in chiusura; false se dopo `massimo` ms ce n'è ancora uno. */
export function quandoNessunPannello(massimo = 800) {
  const libero = () => !document.body.classList.contains('pannello-aperto');
  if (libero()) return Promise.resolve(true);
  const inizio = performance.now();
  return new Promise((ok) => {
    const controlla = () => {
      if (libero()) ok(true);
      else if (performance.now() - inizio > massimo) ok(false);
      else setTimeout(controlla, 40);
    };
    setTimeout(controlla, 40);
  });
}

/**
 * Dà un nome di transizione agli elementi (per farli muovere da soli) e ritorna la funzione che li toglie.
 * I nomi vanno tolti a transizione finita: un elemento con nome resterebbe fermo nelle transizioni successive.
 */
export function nomina(coppie) {
  const fatti = [];
  for (const [elemento, nome, classe] of coppie) {
    if (!elemento) continue;
    elemento.style.viewTransitionName = nome;
    if (classe) elemento.style.viewTransitionClass = classe;
    fatti.push(elemento);
  }
  return () => fatti.forEach((el) => { el.style.viewTransitionName = ''; el.style.viewTransitionClass = ''; });
}
