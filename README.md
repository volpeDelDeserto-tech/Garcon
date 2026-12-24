# Garçon 0.7 — Osteria

Home rustica approvata: mattoni a vista, ferro brunito, edera, lampada
ambrata, pulsanti color ferro e rame, verde oliva, caratteri avorio.
I pulsanti sono veri controlli HTML; nomi utente, conteggi, stato di
sincronizzazione e aggiornamenti rimangono dinamici.

- Valuta ristorante (prima Dopo la cena)
- Archivio ristoranti
- Statistiche
- Note personali
- Impostazioni

Le pagine interne adottano la stessa palette con superfici più semplici e
leggibili. Il carattere Playfair Display, le icone e lo sfondo sono inclusi
localmente. La texture è un asset WebP ottimizzato. Licenza OFL del carattere:
assets/fonts/OFL-Playfair-Display.txt.

## Aggiornamento dalla 0.6

1. Nessuna migrazione SQL. Non rieseguire gli script precedenti.
2. Estrarre lo ZIP. Caricare i file e le cartelle nella radice di GitHub
   Garcon, sovrascrivendo la versione precedente. **Includere la nuova
   cartella assets/** con le sottocartelle fonts/ e ui/.
3. Il workflow .github/workflows/android-apk.yml non è cambiato dalla 0.6:
   se quello della 0.6 è già su GitHub, non serve sostituirlo. Se manca,
   copiarlo integralmente dal pacchetto con lo stesso nome/percorso.
4. Actions > Genera APK Android > Run workflow > main, lasciando attiva
   l'opzione di pubblicazione Release. Attendere sia build sia publish.
5. Sul telefono che ha la 0.6, aprire Garçon o premere Impostazioni >
   Controlla aggiornamenti. Dovrebbe essere proposta la 0.7. Premere
   Scarica aggiornamento, aprire il file nel browser/download e confermare
   l'installazione sopra la 0.6. Non disinstallare l'app.
   In alternativa il download è disponibile in GitHub Releases.
6. Su iPhone riaprire Garçon online dopo il deploy GitHub Pages; se serve
   chiudere e riaprire la webapp per completare l'aggiornamento della cache.

Usare la stessa firma e lo stesso appId della 0.6. I dati del gruppo,
procedure di voto, account, archivio, statistiche, backup e note locali
non sono stati modificati. Configurazione SMTP rimane da completare.

## Verifiche

`npm test`: 26 test automatici, compreso routing simulato di tutti i cinque
pulsanti della Home, asset offline e coerenza versioni. Testato anche che
gli asset siano copiati nella directory www destinata all'APK.
I layout e il rendering effettivo su telefono (Android/iPhone) devono
essere confermati dopo l'installazione; la compilazione è effettuata su
GitHub Actions.
