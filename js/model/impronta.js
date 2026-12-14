// Impronta digitale tramite WebAuthn con autenticatore "di piattaforma" (il sensore del telefono).
//
// Non c'è un server che verifichi la risposta: se il telefono conferma l'impronta, il blocco si apre.
// È coerente con lo scopo (barriera dell'interfaccia) e con l'avviso mostrato all'utente in Sicurezza.

import { aBase64Url, daBase64Url } from './sicurezza.js';

const casuali = (n) => crypto.getRandomValues(new Uint8Array(n));

/** Il telefono ha un sensore di impronte (o altro sblocco biometrico) utilizzabile da una pagina web? */
export async function improntaDisponibile() {
  try {
    return Boolean(window.PublicKeyCredential) && await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
  } catch {
    return false;
  }
}

/** Crea la credenziale (il telefono chiede l'impronta). Restituisce il suo identificativo, oppure lancia un errore. */
export async function registraImpronta() {
  const credenziale = await navigator.credentials.create({
    publicKey: {
      challenge: casuali(32),
      rp: { name: 'Wallet', id: location.hostname },
      user: { id: casuali(16), name: 'spese2', displayName: 'Wallet' },
      pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
      authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'discouraged' },
      timeout: 60_000,
      attestation: 'none',
    },
  });
  return aBase64Url(new Uint8Array(credenziale.rawId));
}

/** Chiede l'impronta. true se confermata; false se annullata, fallita o non disponibile. */
export async function verificaImpronta(idCredenziale) {
  try {
    await navigator.credentials.get({
      publicKey: {
        challenge: casuali(32),
        rpId: location.hostname,
        allowCredentials: [{ type: 'public-key', id: daBase64Url(idCredenziale), transports: ['internal'] }],
        userVerification: 'required',
        timeout: 60_000,
      },
    });
    return true;
  } catch {
    return false;
  }
}

// ---- Impronta che produce un segreto (backup con l'impronta) ----
//
// Per lo sblocco basta che il telefono dica "è lui". Per il backup serve di più: una chiave che senza impronta non
// esista. La dà l'estensione PRF delle passkey: con la stessa credenziale e lo stesso "sale" il telefono restituisce,
// dopo l'impronta, sempre gli stessi 32 byte segreti. È una credenziale separata da quella dello sblocco.

/** Il segreto dei 32 byte restituito dall'estensione PRF, oppure null se il telefono non l'ha dato. */
const segretoDaRisposta = (credenziale) => {
  const risultato = credenziale?.getClientExtensionResults?.().prf?.results?.first;
  return risultato ? new Uint8Array(risultato) : null;
};

/**
 * Il browser sa usare l'impronta per produrre un segreto? true, false, oppure null se non lo dichiara (lo si scopre
 * solo provando a registrare la credenziale).
 */
export async function segretoImprontaDisponibile() {
  if (!(await improntaDisponibile())) return false;
  try {
    const capacita = await PublicKeyCredential.getClientCapabilities?.();
    if (capacita && 'extension:prf' in capacita) return Boolean(capacita['extension:prf']);
  } catch { /* non dichiarato */ }
  return null;
}

/**
 * Registra la credenziale per il backup (il telefono chiede l'impronta, a volte due volte) e ne ottiene il segreto.
 * Restituisce { credenziale, prfSale, segreto }. Lancia Error('prf-non-supportata') se il telefono non sa farlo,
 * oppure l'errore del browser (NotAllowedError se l'utente annulla).
 */
export async function registraImprontaBackup() {
  const sale = casuali(32);
  const credenziale = await navigator.credentials.create({
    publicKey: {
      challenge: casuali(32),
      rp: { name: 'Wallet', id: location.hostname },
      user: { id: casuali(16), name: 'spese2-backup', displayName: 'Wallet · backup' },
      pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
      authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'discouraged' },
      timeout: 60_000,
      attestation: 'none',
      extensions: { prf: { eval: { first: sale } } },
    },
  });
  const prf = credenziale.getClientExtensionResults?.().prf;
  if (!prf?.enabled) throw new Error('prf-non-supportata');
  const id = aBase64Url(new Uint8Array(credenziale.rawId));
  // Alcuni telefoni danno il segreto già alla registrazione; gli altri solo a una seconda impronta.
  const segreto = segretoDaRisposta(credenziale) ?? await segretoImpronta(id, aBase64Url(sale));
  return { credenziale: id, prfSale: aBase64Url(sale), segreto };
}

/** Chiede l'impronta e restituisce il segreto della credenziale del backup. Lancia un errore se annullata o fallita. */
export async function segretoImpronta(idCredenziale, prfSale) {
  const risposta = await navigator.credentials.get({
    publicKey: {
      challenge: casuali(32),
      rpId: location.hostname,
      allowCredentials: [{ type: 'public-key', id: daBase64Url(idCredenziale), transports: ['internal'] }],
      userVerification: 'required',
      timeout: 60_000,
      extensions: { prf: { eval: { first: daBase64Url(prfSale) } } },
    },
  });
  const segreto = segretoDaRisposta(risposta);
  if (!segreto) throw new Error('prf-non-supportata');
  return segreto;
}
