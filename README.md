# Garçon – v0.3.0
Migrazione incrementale dal backend Supabase 0.1.

## Aggiornamento
Eseguire prima 05_migrazione_0_3.sql e, se si vuole importare lo storico,
06_import_storico_PRIVATO.sql, contenuti nello ZIP separato PRIVATE.
Non caricare questi SQL o i dati Excel su GitHub.
Poi caricare nella radice di https://github.com/volpeDelDeserto-tech/Garcon
tutto il contenuto di questa cartella (sostituendo i file omonimi).
Confermare il commit su main e attendere GitHub Pages.
Aprire l'indirizzo già funzionante, ricaricare: la versione deve essere 0.3.0.
I file statici non richiedono npm o compilazione.

## Funzioni 0.3
- Gestione amministrativa dei partecipanti: riutilizzare i profili storici.
  Crea prima l'account Auth dal pannello Supabase, poi Impostazioni >
  Gestisci partecipanti e seleziona il profilo non collegato. Per un nuovo
  membro seleziona Nuovo partecipante. L'API respinge nomi duplicati.
  Password non richiesta; nessuna chiave amministrativa nel client.
- Configurazione annuale grafica di nome, tipo, intervallo, decimali,
  aggregazione (somma/media/soglia), peso, soglia e bonus.
- Classifica annuale, storico normalizzato su 30, spese, visite.
  Lo storico importato incompleto resta in attesa e fuori classifica.
- Modifica metadati cena da organizzatore prima della conclusione,
  amministratore anche dopo; correzione di una scheda pubblicata con motivo
  e revisione; eliminazione cena con conferma e motivo (irreversibile dall'app).
  Le correzioni dopo pubblicazione sono tracciate in database.
  Il ristorante utilizzato non può essere eliminato; si possono rimuovere
  quelli senza cene da Impostazioni > Ristoranti inutilizzati.
- Ricalcola: applica aggregazioni e pesi già salvati ai criteri con la
  stessa chiave delle cene concluse. Non aggiunge voti inesistenti,
  non modifica chi ha votato, non cambia intervalli storici.
- Recupero password: UI implementata. Richiede configurazione Auth
  URL e un servizio email abilitato.

## Recupero password
In Supabase Authentication > URL Configuration impostare Site URL
e aggiungere alle Redirect URLs l'indirizzo esatto della PWA:
https://volpedeldeserto-tech.github.io/Garcon/
La funzione usa il flusso di recupero via e-mail di Supabase.
In assenza di SMTP personalizzato, il servizio email predefinito Supabase
è limitato agli indirizzi dei membri del team Supabase. Non aggiungere
gli amici come amministratori del progetto per aggirarlo. Per ora provare
soltanto sul proprio indirizzo autorizzato; agli altri account il recupero
può richiedere un SMTP configurato. Non è stato attivato alcun servizio
a pagamento. La pagina non conserva il token ricevuto nell'URL.

## Test e limiti
npm test esegue test unitari dominio e API simulate. Nessun segreto,
nessun dato storico incluso. Per vedere l'app su PC senza pubblicarla:
python -m http.server 8080, visitare http://localhost:8080/.
Non aprire index.html con doppio clic.
La migrazione SQL e la PWA aggiornata devono ancora essere verificate
sul server e nei browser reali. Funzionamento base 0.2 verificato da Andrea.
Non ancora inclusi: APK nativo, export Excel/JSON e backup, importatore
Excel generico, correzione del nome organizzatore/presenze dopo invio,
statistiche complete e automazioni GitHub Actions. Note locali e voti in
coda continuano a usare lo storage specifico dell'account.
