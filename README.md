# Garçon 0.8 — Statistiche

Grafica rustica della 0.7 invariata. Le statistiche aggiungono:

- Indietro contestuale: dalla statistica si torna all'elenco delle
  statistiche, dal dettaglio di una cena alla classifica precedente.
  I pulsanti Totale, Menù, Location e Conto non creano pagine intermedie.
- Classifica assoluta per ristorante, di tutti gli anni, su 30 punti:
  somma delle medie dei tre criteri storici. Ogni visita valida conta
  allo stesso modo quando il ristorante è stato visitato più volte.
  Le cene senza voti validi per almeno uno dei tre criteri sono escluse
  dal totale, ma restano disponibili per eventuali classifiche separate.
- Classifiche separate Menù, Location e Conto su 10; classifica delle
  singole visite; classifica annuale secondo le regole originali.
- Rapporto qualità/prezzo = punteggio storico / costo a persona (€).
  Un costo non registrato o zero non è un divisore valido.
- Grafici a barre, a colonne e a linee con andamenti annuali,
  confronti e legenda. Tutti i dati rimangono disponibili nelle liste
  o tabelle complete. I grafici delle classifiche mostrano fino a 8
  voci, quelli di partecipanti/criteri fino a 10.
- Spiegazione e formule nelle nuove pagine delle statistiche.
- Solo cene pubblicate. N/D non entra nelle medie; zero conta.

Grafici Canvas locali: nessuna libreria esterna o servizio a pagamento,
nessun cambiamento alle regole annuali o alla banca dati.

## Aggiornamento dalla 0.7

1. Nessuna migrazione SQL. Non rieseguire gli script precedenti.
2. Estrarre lo ZIP. Caricare i file e le cartelle di 02_GITHUB nella
   radice del repository Garcon sovrascrivendo quelli esistenti.
   Includere il nuovo file charts.js e mantenere la cartella assets/.
3. Il workflow .github/workflows/android-apk.yml non è cambiato dalla 0.7.
   Non occorre caricarlo nuovamente se è già presente.
4. Actions > Genera APK Android > Run workflow > main, lasciando attiva
   l'opzione di pubblicazione Release. Attendere sia build sia publish.
5. Sul telefono che ha la 0.7, aprire Garçon o premere Impostazioni >
   Controlla aggiornamenti. Dovrebbe essere proposta la 0.8. Premere
   Scarica aggiornamento, aprire il file nel browser/download e
   confermare l'installazione sopra la 0.7. Non disinstallare l'app.
   In alternativa il download è disponibile in GitHub Releases.
6. Su iPhone riaprire Garçon online dopo il deploy GitHub Pages; se serve
   chiudere e riaprire la webapp per completare l'aggiornamento della cache.

Usare la stessa firma e lo stesso appId della 0.7. I dati del gruppo,
procedure di voto, account, archivio, backup e note locali rimangono
compatibili. Configurazione SMTP rimane da completare.

## Verifiche

29 test automatici: npm test.
Inclusi casi con più visite allo stesso ristorante, parità, voti N/D
e zero, costi mancanti/zero, cene non pubblicate, navigazione simulata,
grafici Canvas tramite contesto simulato, coerenza versioni, asset
locali e preparazione del bundle Android.
La compilazione APK su GitHub e le verifiche di rendering su dispositivi
Android e iPhone devono ancora essere eseguite.
