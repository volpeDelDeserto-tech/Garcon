# Garçon – v0.2.0
Prima versione web/PWA collegata al backend Supabase 0.1 (già installato
e verificato tramite 04_test_transazionale.sql).

## 1. Pubblicazione su GitHub Pages
1. Estrarre lo ZIP in una cartella Windows.
2. Aprire https://github.com/volpeDelDeserto-tech/Garcon
3. Nella scheda Code scegliere Add file > Upload files.
4. Trascinare **il contenuto** della cartella Garcon_0_2, non la cartella
   Garcon_0_2 in blocco: index.html deve trovarsi nella radice del repository
   accanto a styles.css, app.js, sw.js, config.js, ecc. Caricare anche icons
   (con entrambe le PNG), tests e tutti gli altri file.
   .nojekyll è incluso; non è indispensabile per questi nomi di file.
5. Premere Commit changes (sul branch main).
6. In Settings > Pages, Build and deployment:
   Source = Deploy from a branch, Branch = main, Folder = / (root).
   Salvare. Se il branch principale ha un nome diverso, selezionare quello.
7. Attendere la pubblicazione, poi usare il collegamento indicato in Pages.
   L'indirizzo atteso è https://volpedeldeserto-tech.github.io/Garcon/
   (non è stato ancora pubblicato né verificato).
   Nessun piano a pagamento; repository pubblico. Non inserire mai file Excel
   storici, password, backup, chiavi secret/service_role o dati personali su GitHub.

La PWA non richiede npm o compilazione per essere pubblicata. Sono inclusi
la chiave **publishable** e il Project URL già forniti da Andrea.
L'accesso è controllato dal backend; non usare il ruolo amministrativo Supabase
nell'app. Il sito pubblico mostra il login, non i dati del gruppo.

## 2. Primo accesso
Usare l'email e la password dell'utente Supabase già associato a Garçon.
Non è l'accesso al pannello Supabase o GitHub. Non serve comunicarli a ChatGPT.
Il backend deve avere la Data API attiva sullo schema public; garcon_private
non deve essere esposto. Disabilitare la registrazione pubblica in Authentication.
Per il primo accesso serve Internet.

Confermare che:
- Andrea compare nella home come amministratore.
- Un utente normale non può accedere alle impostazioni annuali.
- Anche con il secondo account il login funziona.
- La dicitura Sincronizzato compare dopo aver scaricato lo snapshot.

## 3. Prova del flusso cena
Se non esiste ancora alcun anno, in Impostazioni > Configura nuovo anno
selezionare i due utenti già associati, indicare un tema e salvare.
I criteri di prova sono quelli del 2026: menu, location, conto, tema sì/no,
aperitivo 0/1/2, presenza scenica; **le formule annuali non sono ancora
validate**. L'editor JSON è temporaneo: verrà sostituito dalla pagina
di configurazione grafica completa.

Creare una cena da Dopo la cena > Nuova cena. Usare un nome inequivocabile
come "PROVA GARCON", scegliere gli utenti presenti, data e tema.
Con Andrea inserire e condividere i voti; con il secondo account verificare
che compaia solo lo stato Ricevuto, senza punteggi. Inviare l'altro voto.
Aggiornare entrambi i telefoni: la cena diventa conclusa. L'app mostra
i voti e una classifica storica normalizzata su 30 (somma delle tre medie).
**La cena creata dall'app resta nel database**, diversamente dal test SQL
transazionale. Per evitare confusione, fare una sola cena fittizia:
la funzione di eliminazione amministrativa arriverà in una prossima versione.
La configurazione annuale è modificabile dall'admin; le cene già registrate
conservano i propri criteri e voti.

Note personali: non vengono inviate al server. Rimangono in IndexedDB;
se si cancellano dati del sito o si cambia telefono possono andare perse.

## 4. Installazione PWA (dopo pubblicazione)
iPhone: aprire il link in Safari, Condividi > Aggiungi alla schermata Home.
Android: aprire in Chrome e scegliere Installa applicazione/Aggiungi alla
schermata Home se disponibile (PWA provvisoria). Il pacchetto APK nativo
Capacitor sarà la fase seguente, dopo il test reale del collegamento.
La prima visita online scarica i file della PWA. Solo dopo un login e una
sincronizzazione riusciti è possibile consultare lo storico offline e
compilare/inviare una scheda in coda. La coda è conservata localmente
e ritentata con app aperta quando torna la connessione; nessun processo
background o notifica. Si può creare una cena e modificare l'anno solo online.
La scadenza/revoca della sessione può essere rilevata solo online.
Su iPhone la memoria locale può essere rimossa dal sistema.

## 5. Funzioni presenti e limiti
- Login email/password Supabase, profilo admin/partecipante, logout.
- Home antracite/salvia, indicatore sincronizzazione; niente notifiche.
- Creazione anno e cena, voto individuale con tre decimali, null espliciti,
  invio e attesa, risultati soltanto se pubblicati dal server.
- Archivio sincronizzato con ricerca, classifica storica provvisoria su 30,
  spese e conteggi per anno; nessuna formula annuale definitiva.
- Blocco note personale e bozze/coda locali, PWA installabile.
- Non ancora inclusi: APK, importazione Excel e JSON, export, backup,
  ricalcolo annuale retroattivo, editor criteri grafico completo, modifiche
  amministrative a cene/voti, statistiche complete e pipeline GitHub Actions.
- Non ancora testato su un iPhone o Android reale. Nessuna modifica remota
  del repository o del database è stata effettuata da ChatGPT.
- Installazione e test da fare in questo ordine; non rieseguire la migrazione 0.1.

## Test locali
Se si dispone di Node.js, npm test esegue test unitari dominio e API simulate.
Per vedere l'app su PC senza pubblicarla: aprire il prompt in questa cartella,
eseguire python -m http.server 8080 e visitare http://localhost:8080/.
Non aprire index.html con doppio clic (moduli ES e service worker richiedono HTTP).
Login reale e sincronizzazione dipendono da Supabase. Non immettere credenziali
in test automatici o nei file di progetto.
