import test from 'node:test';
import assert from 'node:assert/strict';
import { cifraConChiave, decifra, decifraConChiave, ricavaChiaveBackup, pacchettoDati, ErroreBackup } from '../js/model/backup.js';
import {
  chiudiChiave, apriChiave, recordImpronta, chiaveDalRecord, passwordCorrisponde, promemoriaPassword, GIORNI_PROVA_PASSWORD,
} from '../js/model/chiave-backup.js';

// Dati inventati; poche iterazioni perché la derivazione è lenta apposta.
const VELOCE = { iterazioni: 1000 };
const APRI = { minimoIterazioni: 1 };
const PASSWORD = 'password-di-prova-1';
const segreto = (n) => new Uint8Array(32).fill(n); // finto segreto restituito dall'impronta
const dati = () => ({
  app: 'spese2', versioneDati: 1,
  conti: [{ id: 'c1' }], categorie: [{ id: 'k1' }], valoriInvestimento: [], ricorrenti: [], impostazioni: [{ id: 'app' }],
  movimenti: [{ id: 'm1', tipo: 'spesa', importo: 250, data: '2026-02-03', categoriaId: 'k1', contoId: 'c1' }],
});

test('un backup fatto con la chiave ricavata si apre con la password, come uno normale', async () => {
  const ricavata = await ricavaChiaveBackup(PASSWORD, VELOCE);
  const testo = await cifraConChiave(dati(), ricavata);
  assert.deepEqual((await decifra(testo, PASSWORD, APRI)).movimenti, dati().movimenti);
  await assert.rejects(decifra(testo, 'password-sbagliata', APRI), ErroreBackup);
  assert.deepEqual((await decifraConChiave(testo, ricavata, APRI)).conti, dati().conti);
});

test('la chiave chiusa si riapre solo con lo stesso segreto dell\'impronta', async () => {
  const { chiave } = await ricavaChiaveBackup(PASSWORD, VELOCE);
  const chiusa = await chiudiChiave(chiave, segreto(7));
  assert.deepEqual(await apriChiave(chiusa, segreto(7)), chiave);
  await assert.rejects(apriChiave(chiusa, segreto(8)), ErroreBackup);
});

test('dal record conservato: chiave giusta, password riconosciuta, niente chiave in chiaro', async () => {
  const ricavata = await ricavaChiaveBackup(PASSWORD, VELOCE);
  const record = await recordImpronta(ricavata, { credenziale: 'cred', prfSale: 'sale', segreto: segreto(3) }, '2026-12-14');
  assert.equal(JSON.stringify(record).includes(Buffer.from(ricavata.chiave).toString('base64')), false);
  const riaperta = await chiaveDalRecord(record, segreto(3));
  const testo = await cifraConChiave(dati(), riaperta);
  assert.equal((await decifra(testo, PASSWORD, APRI)).app, 'spese2');
  assert.equal(await passwordCorrisponde(PASSWORD, record), true);
  assert.equal(await passwordCorrisponde('un\'altra-password', record), false);
  assert.equal(await passwordCorrisponde('corta', record), false);
  assert.equal(await passwordCorrisponde('', record), false);
});

test('promemoria della password: ogni tre mesi, solo con l\'impronta attiva', () => {
  assert.equal(promemoriaPassword(null, '2026-12-14'), null);
  const record = { attivataIl: '2026-01-01', provataIl: '2026-09-01' };
  assert.equal(promemoriaPassword(record, '2026-11-29'), null); // 89 giorni
  assert.deepEqual(promemoriaPassword(record, '2026-11-30'), { giorni: GIORNI_PROVA_PASSWORD });
  assert.deepEqual(promemoriaPassword({ attivataIl: '2026-01-01' }, '2026-06-01'), { giorni: 151 });
});

test('la chiave chiusa con l\'impronta non finisce mai nel file di backup', () => {
  const pacchetto = pacchettoDati({
    conti: [], categorie: [], movimenti: [], valoriInvestimento: [], ricorrenti: [],
    impostazioni: [{ id: 'app', tema: 'scuro', backupImpronta: { cifrata: 'x' }, sicurezza: {}, ultimoBackup: '2026-12-01' }],
  });
  assert.deepEqual(pacchetto.impostazioni, [{ id: 'app', tema: 'scuro' }]);
});
