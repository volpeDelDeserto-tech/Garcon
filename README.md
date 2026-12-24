# Garçon 0.5

Aggiornamento per registrazione autonoma, approvazione da parte
dell'amministratore e recupero password. Conserva tutte le funzioni v0.4.

## Aggiornamento

1. Eseguire prima la migrazione SQL 08 su Supabase. Configurare il servizio
   e-mail come indicato nel pacchetto SQL (SMTP, conferma e-mail,
   indirizzo di redirect della PWA).
2. Estrarre lo ZIP PWA_ANDROID e caricare i file nella radice di GitHub,
   sovrascrivendo quelli precedenti. Includere scripts/, icons/, tests/,
   file di configurazione. Il file .github/workflows/android-apk.yml deve
   essere aggiornato (anche manualmente in GitHub, se la cartella nascosta
   non viene caricata). La correzione SDK Android già provata è inclusa.
3. Attendere GitHub Pages e riaprire la webapp online; verificare
   la versione 0.5.0. È possibile che serva chiudere e riaprire la webapp
   dopo l'aggiornamento della cache del service worker.
4. GitHub Actions > Genera APK Android > Run workflow.
   Scaricare l'artefatto Garcon_0_5_APK, estrarre Garcon_0_5.apk e
   installare sopra la versione precedente. I due repository secrets
   originali restano invariati: non sostituire la chiave di firma.
   Il versionCode continua a crescere con il numero di esecuzione del
   workflow. Non cambiare nome/percorso del workflow né appId.

## Registrazione e approvazione

Crea account > nome, e-mail, password > conferma e-mail > login.
Fino all'approvazione non sono accessibili cene, voti, archivio o statistiche.
L'amministratore può approvare/rifiutare da Impostazioni > Gestisci
partecipanti, oppure associare un profilo storico non ancora collegato.
L'iscrizione annuale dei nuovi partecipanti è gestita separatamente.

## Recupero password

Usare Password dimenticata? e inserire l'e-mail.
Il link arriva via e-mail e apre la webapp HTTPS su GitHub Pages, anche per
Android. Dopo aver salvato la nuova password, accedere di nuovo nell'app.
La funzione richiede SMTP operativo; nessuna password o credenziale SMTP
è inclusa in questo repository.

## Test

`npm test`: 17 test automatici, incluso flusso di registrazione, approvazione,
rifiuto e reset con DOM/API simulati. Verificare migrazione su Supabase,
recapito effettivo delle e-mail e compilazione/installazione Android.
