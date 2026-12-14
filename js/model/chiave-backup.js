// Backup con l'impronta: la chiave ricavata dalla password (ricavaChiaveBackup in backup.js) resta sul telefono,
// chiusa con un segreto che il telefono restituisce solo dopo l'impronta (estensione PRF delle passkey, impronta.js).
// Solo funzioni pure + Web Crypto: niente database né sensore, così si testa tutto in Node.
//
// Cosa si conserva (impostazioni.backupImpronta, mai copiato nel file di backup):
//   { credenziale, prfSale, iv, cifrata, sale, iterazioni, verifica, attivataIl, provataIl }
//   - iv + cifrata: la chiave del backup chiusa con AES-GCM; la chiave che la chiude nasce dal segreto dell'impronta;
//   - sale + iterazioni: quelli della password, scritti in ogni file (così il file si apre con la password);
//   - verifica: impronta (SHA-256) della chiave, per il promemoria "provi la password?" senza chiedere l'impronta.
//     Chi la ruba non ottiene più di quanto otterrebbe da un file di backup: deve comunque indovinare la password.

import { aBase64, daBase64, ricavaChiaveBackup, ErroreBackup } from './backup.js';
import { dataValida, giorniTra } from '../util/date.js';

export const GIORNI_PROVA_PASSWORD = 90; // ogni quanto si propone di provare la password del backup

const codifica = new TextEncoder();
const INFO_CHIUSURA = codifica.encode('spese2-backup-impronta-v1');
const PREFISSO_VERIFICA = codifica.encode('spese2-backup-verifica-v1');

/** La chiave AES che chiude la chiave del backup, ricavata (HKDF) dal segreto restituito dall'impronta. */
async function chiaveDaSegreto(segreto) {
  const base = await crypto.subtle.importKey('raw', segreto, 'HKDF', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(32), info: INFO_CHIUSURA },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

/** Chiude la chiave del backup con il segreto dell'impronta: { iv, cifrata } in base64. */
export async function chiudiChiave(chiave, segreto) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cifrata = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await chiaveDaSegreto(segreto), chiave);
  return { iv: aBase64(iv), cifrata: aBase64(new Uint8Array(cifrata)) };
}

/** Riapre la chiave del backup. Lancia ErroreBackup se il segreto non è quello giusto (altra passkey, dati alterati). */
export async function apriChiave({ iv, cifrata }, segreto) {
  try {
    const chiaro = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: daBase64(iv) }, await chiaveDaSegreto(segreto), daBase64(cifrata));
    return new Uint8Array(chiaro);
  } catch {
    throw new ErroreBackup('L\'impronta non apre la chiave del backup salvata su questo telefono.');
  }
}

/** Impronta (SHA-256) della chiave: permette di riconoscere la password giusta senza conservare la chiave in chiaro. */
export async function verificaChiave(chiave) {
  const dati = new Uint8Array(PREFISSO_VERIFICA.length + chiave.length);
  dati.set(PREFISSO_VERIFICA);
  dati.set(chiave, PREFISSO_VERIFICA.length);
  return aBase64(new Uint8Array(await crypto.subtle.digest('SHA-256', dati)));
}

/** Il record da conservare, a partire dalla chiave ricavata e dal segreto dell'impronta. */
export async function recordImpronta({ chiave, sale, iterazioni }, { credenziale, prfSale, segreto }, oggi) {
  return {
    credenziale,
    prfSale,
    ...(await chiudiChiave(chiave, segreto)),
    sale: aBase64(sale),
    iterazioni,
    verifica: await verificaChiave(chiave),
    attivataIl: oggi,
    provataIl: oggi,
  };
}

/** Dal record conservato e dal segreto dell'impronta, la chiave pronta per cifraConChiave. */
export async function chiaveDalRecord(record, segreto) {
  return { chiave: await apriChiave(record, segreto), sale: daBase64(record.sale), iterazioni: record.iterazioni };
}

/** La password scritta è quella conservata? (Per il promemoria: non serve l'impronta.) */
export async function passwordCorrisponde(password, record) {
  if (typeof password !== 'string' || !password) return false;
  try {
    const { chiave } = await ricavaChiaveBackup(password, { sale: daBase64(record.sale), iterazioni: record.iterazioni });
    return (await verificaChiave(chiave)) === record.verifica;
  } catch {
    return false; // per esempio una password troppo corta: di sicuro non è quella
  }
}

/**
 * Promemoria "provi la password del backup?": solo con il backup con l'impronta attivo (altrimenti la password si
 * scrive a ogni backup) e dopo GIORNI_PROVA_PASSWORD giorni dall'ultima prova. null oppure { giorni }.
 */
export function promemoriaPassword(record, oggi) {
  if (!record) return null;
  const ultima = dataValida(record.provataIl) ? record.provataIl : record.attivataIl;
  if (!dataValida(ultima)) return { giorni: null };
  const giorni = Math.max(0, giorniTra(ultima, oggi));
  return giorni >= GIORNI_PROVA_PASSWORD ? { giorni } : null;
}
