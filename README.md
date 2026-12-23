# Garçon 0.4

App privata per il gruppo di amici: GitHub Pages (iPhone e browser) e APK Android.
Supabase contiene i dati; questi file non contengono lo storico o le credenziali
amministrative. La chiave pubblicabile non dà accesso ai dati senza login.

## Aggiornamento

1. Eseguire prima la migrazione SQL 07 della versione 0.4 su Supabase.
2. Estrarre lo ZIP PWA_ANDROID e caricare i suoi file e cartelle nella radice
   del repository Garcon, sovrascrivendo le versioni precedenti.
   Includere .github/workflows/android-apk.yml, .nojekyll, .gitignore e scripts/.
   Se il trascinamento nel browser non carica .github, creare il file con
   Add file > Create new file, nome .github/workflows/android-apk.yml,
   e incollare il contenuto dello stesso file presente nello ZIP.
3. Attendere il deploy GitHub Pages e riaprire la PWA. Controllare la versione
   nelle Impostazioni (0.4.0). Se compare 0.3.0 chiudere e riaprire la PWA online.

## Prima generazione dell'APK
Seguire il LEGGIMI dell'archivio di firma PRIVATO. Non caricare mai la chiave
o la password nel repository. Impostare i due repository secrets.
GitHub: Actions > Genera APK Android > Run workflow > Run workflow.
Quando il job termina con esito positivo, aprirlo e scaricare l'artefatto
Garcon_0_4_APK. Estrarlo: contiene Garcon_0_4.apk firmato.
Trasferire il solo APK agli amici Android. Android potrebbe chiedere di
autorizzare l'installazione da browser o file manager.
Per gli aggiornamenti mantenere sempre stesso appId e stessa firma. Il
versionCode cresce con il numero di esecuzione del workflow.
Il progetto nativo incorpora i file dell'app: non è un semplice link al sito.
La prima autenticazione e la sincronizzazione richiedono una connessione.
Su iPhone resta valido l'indirizzo GitHub Pages già utilizzato.

## Funzioni
- Archivio con filtri per anno, organizzatore, tema, costo e punteggio storico.
- Statistiche: classifiche, spese, medie per persona e criterio, presenze,
  chi guida, chi organizza, costo annuale, rapporto punti/euro.
- Esporta Excel (.xlsx): tabelle Cene, Voti, Criteri. Solo cene concluse.
- Backup JSON riservato all'admin. Sincronizzare prima di esportare.
  Il ripristino è additivo, non sostituisce le cene già presenti.
  Non è un dump completo del database: include solo cene pubblicate e catalogo;
  niente login, cene aperte, voti in attesa, audit, note personali.
- Nessuna notifica.

## Test
`npm test`: test logica, autenticazione simulata, archivio, Excel e backup.
Compilazione Android eseguita da Actions; verificare l'APK su un telefono.
