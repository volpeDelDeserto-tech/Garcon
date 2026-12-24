# Garçon 0.9 — Guida pubblica

Due versioni, stesso Supabase e repository GitHub:

- Versione privata (PWA/Android): login, valutazioni e archivio completo.
- Guida pubblica: https://volpedeldeserto-tech.github.io/Garcon/guida/
  accessibile online da Android, iPhone e computer senza installazione o login.

Tutte le funzioni private della 0.8 rimangono invariate. La guida ha
un proprio percorso, interfaccia e client dati anonimo. Non carica
i token o la cache privata. Usa il nuovo endpoint aggregato
garcon_public_guide; nessun dato pubblicato all'inizio. Nessun servizio
aggiuntivo a pagamento. L'uso rimane soggetto ai limiti del piano
Supabase e GitHub.

## Aggiornamento

1. **Prima eseguire** il nuovo script 09_guida_pubblica_0_9.sql in
   Supabase, ottenendo Success. Eseguire anche il test transazionale
   10_verifica_guida_pubblica.sql del pacchetto SUPABASE.
2. Caricare il contenuto della cartella 02_GITHUB nella radice di
   GitHub Garcon; mantenere i percorsi e in particolare caricare
   integralmente la **nuova cartella guida/**.
3. Non caricare i file SQL su GitHub. Il workflow
   .github/workflows/android-apk.yml non è cambiato.
4. Attendere il deploy GitHub Pages. Aprire il link /guida/:
   se non avete ancora autorizzato ristoranti, l'elenco sarà vuoto.
5. Actions > Genera APK Android > Run workflow > main, pubblicazione
   Release attiva. Usare la firma esistente, non cambiare appId.
6. Sul telefono installare l'aggiornamento 0.9 sopra la precedente.
   Per iPhone, riaprire la webapp privata dopo il deploy Pages.
7. Come amministratore: Impostazioni > Guida pubblica > selezionare
   un ristorante, verificare i metadati pubblici, abilitare e salvare.
   Dopo il salvataggio, aprire la guida in una finestra anonima e
   verificare che la scheda sia visibile senza login.

## Criteri pubblici

- Solo ristoranti che l'amministratore ha abilitato espressamente.
- Solo cene concluse con tutte le schede ricevute.
- Una singola media richiede almeno 2 voti numerici validi. Zero vale,
  N/D non entra nelle medie. Medie per visita a due decimali.
- Totale storico: media dei totali delle visite complete; ogni totale è
  somma delle tre medie (0–30). Le classifiche separate (0–10)
  possono includere ulteriori visite con un solo criterio disponibile.
- Costo medio: media dei costi a persona conosciuti, anche zero.
- Qualità/prezzo: media dei rapporti tra totale (0–30) e costo a
  persona positivo delle visite complete.
- Le date sono quelle delle visite; non sono prezzi correnti.
- Categoria gastronomica e località sono metadati pubblici impostabili
  dall'amministratore, non il tema privato del concorso.
- Non sono restituiti nomi dei votanti, schede personali, organizzatori,
  guidatori o temi. Con gruppi piccoli le medie potrebbero comunque
  consentire inferenze a chi conosce voti e presenze: concordare la
  pubblicazione con tutti. I dati pubblici possono essere copiati.
- La guida richiede Internet per leggere dati aggiornati. Non registra
  dati nello storage locale. Rilegge i dati quando torna visibile e
  periodicamente; la revoca è effettiva nelle nuove risposte. È
  impostata come noindex (accesso tramite link, non esclusione sicura).

## Funzioni della guida

Ricerca per nome/località, filtri cucina e costo, ordinamento,
classifiche generali e separate, rapporto qualità/prezzo, grafici di
andamento, schede dettagliate con date e prezzi, confronto di massimo
tre ristoranti, collegamento di ricerca su Google Maps, pagina Chi siamo
e nota sulle opinioni personali. Non è una piattaforma per votare da
parte di estranei. I link Maps aprono il servizio esterno soltanto su
richiesta dell'utente.

## Verifiche

33 test automatici (npm test) su API, autenticazione, navigazione,
pubblicazione amministrativa simulata, calcoli, filtri, rendering
simulato delle schermate, revoca nella guida e coerenza delle versioni.
Le verifiche SQL reali devono essere eseguite su Supabase con il file
di test transazionale fornito. La compilazione Android e la resa
grafica effettiva su dispositivi devono essere confermate dopo il deploy.
