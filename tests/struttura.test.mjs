// Controlli di coerenza sul progetto: cose che, se si rompono, l'app si rompe in silenzio sul telefono.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

import { CATEGORIE_INIZIALI, CONTI_INIZIALI } from '../js/model/seed.js';
import { PREDEFINITE } from '../js/model/impostazioni.js';
import { COLORI_CATEGORIA } from '../js/model/palette.js';
import { ICONE } from '../vendor/lucide/icone.js';
import { VERSIONE_APP } from '../js/versione.js';

const radice = join(fileURLToPath(import.meta.url), '..', '..');
const leggi = (percorso) => readFileSync(join(radice, percorso), 'utf8');

function elencaFile(cartella, estensioni) {
  const risultato = [];
  for (const voce of readdirSync(join(radice, cartella))) {
    const percorso = join(cartella, voce);
    if (statSync(join(radice, percorso)).isDirectory()) risultato.push(...elencaFile(percorso, estensioni));
    else if (estensioni.some((e) => voce.endsWith(e))) risultato.push(percorso.split('\\').join('/'));
  }
  return risultato;
}

// ---- Service worker ----

const elencoSw = () => [...leggi('sw.js').matchAll(/^\s+'([^']+)',$/gm)].map((m) => m[1]);

test('sw.js: ogni file in elenco esiste', () => {
  for (const file of elencoSw()) {
    if (file === './') continue;
    assert.ok(existsSync(join(radice, file)), `manca il file ${file}`);
  }
});

test('sw.js: tutti i file dell\'app sono in elenco (offline completo)', () => {
  const inElenco = new Set(elencoSw());
  const necessari = [
    'index.html', 'manifest.webmanifest',
    ...elencaFile('css', ['.css']),
    ...elencaFile('js', ['.js']),
    'vendor/lucide/icone.js', 'vendor/lucide/tag.js',
    ...elencaFile('icons', ['.png', '.svg']),
  ];
  for (const file of necessari) assert.ok(inElenco.has(file), `${file} non è nella cache offline di sw.js`);
});

test('sw.js: stessa versione di js/versione.js e cache con prefisso univoco', () => {
  const sw = leggi('sw.js');
  assert.equal(sw.match(/const VERSIONE = '([^']+)'/)[1], VERSIONE_APP);
  assert.match(sw, /PREFISSO_CACHE = 'spese2-'/);
});

test('manifest: scope e start_url relativi (mai l\'intera origine condivisa), icone esistenti', () => {
  const manifest = JSON.parse(leggi('manifest.webmanifest'));
  assert.equal(manifest.scope, './');
  assert.equal(manifest.start_url, './');
  for (const icona of manifest.icons) assert.ok(existsSync(join(radice, icona.src)), `manca ${icona.src}`);
  assert.ok(manifest.icons.some((i) => i.purpose === 'maskable'));
});

// ---- Prefissi univoci (origine condivisa) ----

test('chiavi di localStorage e nome del database hanno il prefisso spese2_', () => {
  const sorgenti = [...elencaFile('js', ['.js']), 'index.html'].map(leggi).join('\n');
  const chiavi = [...sorgenti.matchAll(/(?:getItem|setItem)\(\s*(?:'([^']+)'|(\w+))/g)];
  assert.ok(chiavi.length > 0);
  assert.match(leggi('js/db.js'), /NOME_DB = 'spese2_db'/);
  assert.match(leggi('js/model/impostazioni.js'), /CHIAVE_TEMA = 'spese2_tema'/);
  assert.match(leggi('js/avvio.js'), /getItem\('spese2_tema'\)/); // letto prima del primo disegno
});

// ---- Palette e seed ----

test('ogni colore della palette ha token e classe CSS', () => {
  const tokens = leggi('css/tokens.css');
  const componenti = leggi('css/components.css');
  for (const colore of COLORI_CATEGORIA) {
    assert.match(tokens, new RegExp(`--cat-${colore}:`), `manca --cat-${colore} in tokens.css`);
    assert.match(componenti, new RegExp(`\\.col-${colore} \\{ --c: var\\(--cat-${colore}\\); \\}`), `manca .col-${colore}`);
  }
});

test('seed: id unici, icone Lucide esistenti, colori in palette', () => {
  const tutti = [...CATEGORIE_INIZIALI, ...CONTI_INIZIALI];
  assert.equal(new Set(tutti.map((x) => x.id)).size, tutti.length, 'id duplicati');
  for (const x of tutti) {
    assert.ok(x.icona in ICONE, `icona "${x.icona}" non presente in vendor/lucide/icone.js (${x.nome})`);
    assert.ok(COLORI_CATEGORIA.includes(x.colore), `colore "${x.colore}" non in palette (${x.nome})`);
  }
});

test('seed: categorie e conti attesi', () => {
  assert.equal(CATEGORIE_INIZIALI.filter((c) => c.tipo === 'spesa').length, 12);
  assert.equal(CATEGORIE_INIZIALI.filter((c) => c.tipo === 'entrata').length, 5);
  assert.equal(CATEGORIE_INIZIALI.filter((c) => c.ruolo === 'stipendio').length, 1);
  assert.deepEqual(CONTI_INIZIALI.map((c) => c.nome),
    ['Conto principale', 'Conto secondario', 'Conto investimenti', 'Investito', 'Contanti']);
  assert.ok(CONTI_INIZIALI.some((c) => c.id === PREDEFINITE.contoPredefinito), 'conto predefinito inesistente');
  assert.ok(CONTI_INIZIALI.some((c) => c.tipo === 'investimenti'));
});

// ---- Regole del progetto ----

test('nessuna emoji nell\'interfaccia (solo icone Lucide)', () => {
  const file = [...elencaFile('js', ['.js']), ...elencaFile('css', ['.css']), 'index.html'];
  for (const f of file) {
    const trovata = leggi(f).match(/\p{Extended_Pictographic}/u);
    assert.ok(!trovata, `emoji "${trovata?.[0]}" in ${relative(radice, join(radice, f))}`);
  }
});

test('.gitignore esclude la cartella privata e i backup', () => {
  const gitignore = leggi('.gitignore');
  assert.match(gitignore, /^_privato\/$/m);
  assert.match(gitignore, /^spese-backup-\*\.json$/m);
  assert.match(gitignore, /^wallet-backup-\*\.json$/m);
});

test('ogni file JavaScript dell\'app ha una sintassi valida (un errore qui bloccherebbe l\'intera app)', () => {
  const elenco = [];
  const visita = (cartella) => {
    for (const nome of readdirSync(cartella)) {
      const percorso = join(cartella, nome);
      if (statSync(percorso).isDirectory()) visita(percorso);
      else if (nome.endsWith('.js')) elenco.push(percorso);
    }
  };
  visita(join(radice, 'js'));
  elenco.push(join(radice, 'sw.js'));
  for (const file of elenco) {
    const esito = spawnSync(process.execPath, ['--check', file], { encoding: 'utf8' });
    assert.equal(esito.status, 0, `${relative(radice, file)}: ${esito.stderr.split('\n').slice(0, 4).join(' | ')}`);
  }
});

// ---- Regola di sicurezza della pagina (CSP, meta in index.html) ----
// Se si rompe, sul telefono il browser blocca il codice in silenzio e l'app resta vuota.

const contenutoCsp = () => leggi('index.html').match(/<meta http-equiv="Content-Security-Policy" content="([^"]+)">/)?.[1];

test('CSP: c\'è, viene prima di script e fogli di stile e contiene le protezioni chiave', () => {
  const html = leggi('index.html');
  const csp = contenutoCsp();
  assert.ok(csp, 'manca la regola di sicurezza in index.html');
  const posizione = html.indexOf('Content-Security-Policy');
  assert.ok(posizione < html.indexOf('<script') && posizione < html.indexOf('<link'), 'la CSP deve stare prima di script e stili');
  const direttive = Object.fromEntries(csp.split(';').map((d) => d.trim().split(/\s+/)).map(([nome, ...valori]) => [nome, valori]));
  assert.deepEqual(direttive['script-src'], ["'self'"], 'niente codice inline né da altri siti');
  assert.deepEqual(direttive['connect-src'], ["'self'"], 'la pagina non deve poter inviare dati altrove');
  assert.deepEqual(direttive['object-src'], ["'none'"]);
  assert.deepEqual(direttive['base-uri'], ["'none'"]);
});

test('CSP: nessuno script dentro index.html e nessun gestore on…= nell\'HTML generato', () => {
  const html = leggi('index.html');
  for (const [, attributi] of html.matchAll(/<script([^>]*)>/g)) assert.match(attributi, /\ssrc="/, 'in index.html ogni script deve essere un file (src)');
  const gestore = /\son[a-z]+\s*=\s*["'`]/;
  assert.doesNotMatch(html, gestore, 'gestore on…= in index.html');
  for (const file of elencaFile('js', ['.js'])) assert.doesNotMatch(leggi(file), gestore, `gestore on…= in ${file}: usa addEventListener`);
});

test('Transizioni: la barra in basso ha un nome di transizione solo durante una transizione', () => {
  // Un elemento con view-transition-name isola la sua sfocatura (backdrop-filter): se la barra lo avesse sempre,
  // non sfocherebbe più il contenuto che le scorre sotto.
  for (const file of elencaFile('css', ['.css'])) {
    for (const regola of leggi(file).split('}')) {
      if (!/view-transition-name/.test(regola)) continue;
      const selettore = regola.slice(0, regola.indexOf('{'));
      if (/\.nav\b|#fab|#strato-toast|#vista/.test(selettore)) {
        assert.match(selettore, /:active-view-transition-type\(/, `${file}: nome di transizione permanente su "${selettore.trim()}"`);
      }
    }
  }
});

test('Transizioni: chi le usa ha anche un cambio istantaneo (nessuna chiamata diretta al browser fuori dal modulo)', () => {
  for (const file of elencaFile('js', ['.js'])) {
    if (file.endsWith('transizioni.js')) continue;
    assert.doesNotMatch(leggi(file), /startViewTransition/, `${file}: usa conTransizione() di js/util/transizioni.js`);
  }
});
