// Primo script della pagina: gira PRIMA del primo disegno (script classico nel <head>, non un modulo).
// Applica subito il tema scelto, per evitare il lampo di colore sbagliato, e con il blocco attivo nasconde i dati fin
// dal primo istante (js/model/blocco.js). Le chiavi hanno il prefisso spese2_ perché l'origine è condivisa con altre app.
//
// Sta in un file e non dentro index.html: la regola di sicurezza della pagina (CSP) accetta solo script da file.

try {
  var tema = localStorage.getItem('spese2_tema');
  if (tema === 'chiaro' || tema === 'scuro') document.documentElement.dataset.tema = tema;
} catch (e) { /* storage non disponibile: vale il tema di sistema */ }

try {
  if (localStorage.getItem('spese2_blocco') === '1' && sessionStorage.getItem('spese2_sbloccato') !== '1') {
    document.documentElement.dataset.bloccato = '1';
  }
} catch (e) { /* storage non disponibile */ }
