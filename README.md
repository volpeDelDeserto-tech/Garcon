# Garçon 0.6 - Aggiornamenti Android via GitHub Releases

Tutte le funzioni della 0.5 sono conservate. Nessuna migrazione SQL aggiuntiva:
la migrazione 08 della versione 0.5 deve essere già installata.
La configurazione SMTP può essere completata più avanti.

## Caricamento

1. Estrarre questo ZIP e caricare i file e le cartelle nella radice di Garcon
   su GitHub, sostituendo la 0.5. Includere il file updates.js, scripts/ con
   la nuova sottocartella android-native/, tests/ e tutti i file pubblici.
2. Aggiornare manualmente il file esistente .github/workflows/android-apk.yml
   incollando per intero il nuovo contenuto. Non rinominare il workflow/file:
   il numero di esecuzione continua a essere il versionCode dell'APK.
3. I secrets GARCON_ANDROID_KEYSTORE_B64 e GARCON_ANDROID_KEYSTORE_PASSWORD
   devono restare quelli già configurati. Non caricare la chiave privata.
4. Actions > Genera APK Android > Run workflow > main.
   L'opzione di pubblicazione Release è attiva per impostazione predefinita.
   Disattivarla se si vuole solo compilare e provare l'APK senza annunciare
   una nuova versione. La pubblicazione avviene solo dal branch predefinito.
5. Con pubblicazione attiva devono risultare riusciti sia build sia publish.
   Il workflow crea prima la bozza, allega il solo APK firmato Garcon.apk
   e quindi pubblica v0.6.0. In Releases sarà disponibile l'APK.
   Il file è disponibile anche come artifact Garcon_0.6.0_APK.

Dopo il primo rilascio, collegamento diretto:
https://github.com/volpeDelDeserto-tech/Garcon/releases/latest/download/Garcon.apk

Il repository è pubblico: chiunque può scaricare l'APK, ma soltanto gli utenti
approvati possono accedere ai dati Supabase. Non mettere file privati nelle
Releases. I log/artifact di compilazione non sono il canale di distribuzione.

## Primo test

Installare la 0.6 sopra la 0.5, senza disinstallare. In Impostazioni >
Aggiornamenti Android, premere Controlla aggiornamenti. Se v0.6.0 è la release
più recente, deve apparire il messaggio che la versione è aggiornata.
Per verificare veramente il download di un aggiornamento, servirà la prossima
release con versione maggiore (es. 0.6.1 o 0.7.0) sul repository.

Alla successiva apertura online, la 0.6 controlla le release pubblicate.
Una nuova versione viene mostrata nella Home e nelle Impostazioni.
Il pulsante Scarica aggiornamento apre l'indirizzo verificato del file nel
browser di sistema. Aprire il file scaricato e autorizzare l'installazione se
Android lo chiede; non disabilitare globalmente la protezione del dispositivo.
Android verifica firma e versioneCode. Non è prevista installazione silenziosa.
Nessun aggiornamento Android viene proposto su iPhone/PWA.
Offline, si può continuare a usare l'app senza controllo aggiornamenti.

## Versioni successive

Incrementare lo stesso numero in config.js, package.json e sw.js.
Il workflow verifica la coerenza di questi numeri, imposta versionName dal
package.json e aumenta versionCode con GITHUB_RUN_NUMBER.
Pubblicare una nuova release vX.Y.Z per ogni versione: una release esistente
non viene sovrascritta. Per ricompilare lo stesso numero disattivare la
pubblicazione. Se il passaggio publish si interrompe dopo la creazione della
bozza, controllare la Release in GitHub prima di ritentare.
Non cambiare appId, chiave di firma o nome del workflow.

## Test

`npm test`: 24 test automatici, incluso confronto versioni, rilevamento APK,
limiti API, URL non autorizzati e apertura download simulata.
Il nuovo bridge Android va collaudato con la build reale GitHub Actions e
l'installazione su un telefono; la pubblicazione Release non è stata
effettuata da questo ambiente.
