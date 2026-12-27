# Karaoke Night

Karaoke in italiano per browser. Apri una stanza sullo schermo principale, collega i telefoni tramite QR e usa il microfono di ciascun dispositivo per il punteggio. Il player riproduce l’audio sullo schermo principale. Il telefono ospite mostra il microfono 3D della home e analizza la voce senza amplificarla. Il testo e i punteggi in diretta restano sullo schermo dell’host.

## Avvio rapido

Con Node.js 20 o successivo esegui nella cartella del progetto

```sh
npm ci
npm test
npm start
```

Apri [localhost sulla porta 3000](http://localhost:3000). Per i telefoni usa un indirizzo HTTPS raggiungibile da tutti. Le opzioni per server e GitHub Pages sono in [DEPLOY.md](DEPLOY.md).

## Una serata in quattro passaggi

1. Premi **Crea stanza** e mostra il QR. In alternativa usa **Unisciti** e il codice a otto cifre. La stanza ammette fino a 12 ospiti. Condividi il codice solo con i partecipanti.
2. Ogni ospite sceglie un nome e tocca il microfono per accenderlo o spegnerlo. Mantieni aperte le pagine. Dove supportato, l’app chiede di tenere lo schermo acceso durante la riproduzione e quando il microfono è attivo. Per provare da solo puoi attivare il microfono direttamente nel player.
3. Cerca un titolo su YouTube, incolla un link oppure apri **Basi KaraFun** o **Carica brano**. Usa **Sincronizza** per correggere titolo e artista, cercare su LRCLIB o importare un LRC. Il tasto + anticipa le righe di 250 ms, il tasto − le ritarda. Se il file Enhanced LRC include i tempi delle parole, la parola corrente viene evidenziata sullo schermo principale. Se manca un testo temporizzato, il testo semplice si legge a scorrimento solo sull’host.
4. Avvia il brano. Il risultato compare alla fine o con **Termina**. Chi ascolta senza attivare il microfono resta fuori dalla classifica. I risultati restano fissi anche se un ospite esce. I microfoni si spengono al termine. Riattivali per un altro giro. La stanza resta aperta finché l’host la chiude o si disconnette.

## Schermo intero dell’host

Nel player tocca le quattro frecce in alto. Se il browser non consente lo schermo intero, la vista occupa lo spazio disponibile nella pagina. Usa lo stesso pulsante o Esc per uscire. Restano disponibili l’invito tramite QR e il microfono dell’host. Se canti anche tu, puoi impostare il tuo nome in **Impostazioni** prima del turno. Il nome rimane fino al ricaricamento della pagina.

I cantanti con una voce rilevata negli ultimi 600 ms appaiono per primi, anche in duetto. Il punteggio su 100 compare dopo i primi 15 campioni validi. L’indicatore si aggiorna circa cinque volte al secondo. A fine brano i telefoni mostrano la classifica e tornano al microfono al turno successivo.

La schermata della stanza indica quali microfoni sono accesi. Se PeerJS perde il servizio di segnalazione, l’app prova a riconnettersi mantenendo i canali già aperti. Se il collegamento dati si interrompe durante il canto, rientra dalla stessa scheda, senza ricaricarla, e riattiva il microfono. Se la stanza e il brano sono ancora attivi, l’host recupera il punteggio tramite un identificativo casuale temporaneo. Il tempo trascorso fuori dalla stanza conta come assenza.

## Base karaoke automatica

Con l’opzione attiva, la ricerca per titolo dà precedenza alle versioni karaoke. Per un link YouTube, un preferito o un brano in scaletta, l’app cerca una versione alternativa con lo stesso titolo e artista quando il player fornisce i metadati. L’app usa le descrizioni dei video per riconoscere le basi. Alcune contengono cori o una voce guida.

Se trova una corrispondenza prima dell’avvio, apre la base e mostra **Torna all’originale**. Se stai già cantando, propone **Passa alla base** senza interromperti. Il cambio apre l’altro video dall’inizio e azzera il punteggio del turno. Se i dati sono incerti o il servizio non risponde, rimane l’originale. Puoi usare **Cerca versione karaoke** o disattivare l’opzione nella home.

## Basi KaraFun

YouTube resta la ricerca predefinita. Con **Basi KaraFun** puoi scegliere tra 30 titoli in cinque categorie o cercare nel [catalogo italiano](https://www.karafun.it/karaoke/). Il pulsante **Cerca** apre il sito ufficiale in una nuova scheda. L’accesso completo richiede un abbonamento a KaraFun.

Tocca un titolo oppure inserisci una ricerca e premi **Prepara il turno**. Apri la base e regola la voce su KaraFun. Lascia Karaoke Night in primo piano sull’host, preferibilmente riproducendo la base su un secondo dispositivo. Premi Play in Karaoke Night quando parte il brano, metti in pausa il timer durante le interruzioni e premi **Termina** alla fine. Il timer è manuale e indipendente da KaraFun. Un eventuale LRC segue il timer. Karaoke Night non riceve audio né credenziali da KaraFun.

## Audio e valutazione

| Sorgente | Controllo voce | Punteggio |
| --- | --- | --- |
| YouTube | Player ufficiale e selezione di un video karaoke alternativo | Canto libero |
| KaraFun | Volume della voce sul servizio esterno, quando disponibile | Canto libero con timer manuale |
| File stereo | Filtro stereo in tempo reale. Può ridurre anche strumenti al centro | Canto libero |
| File mono | Volume generale | Canto libero |
| Base strumentale e voce isolata | Volume indipendente della voce, anche a zero | Confronto con la voce guida |

In **Carica brano**, l’opzione **Riduci la voce all’apertura** imposta il cursore al 20% su stereo e tracce separate. Con un file stereo, il filtro confronta canali e frequenze su finestre di 1024 campioni per attenuare il centro nella banda vocale. Il valore esprime la regolazione del filtro, senza garantire una precisa percentuale di voce residua. A 100% il mix è integro. Se AudioWorklet non è disponibile, viene usato un filtro centrale più semplice.

Per il confronto carica due file locali già allineati allo stesso istante iniziale. La voce guida deve essere monofonica, preferibilmente pulita e senza cori. L’analisi usa il primo canale. Il limite complessivo è 125 MB e il browser decodifica l’audio in memoria. L’app non crea copie audio su disco. Home, cambio brano e uscita dalla pagina rilasciano i riferimenti ai file e fermano il filtro. I file originali sul dispositivo rimangono intatti. YouTube rimane nel player ufficiale, senza download, estrazione o cache dell’audio.

Ogni 100 ms il rilevatore YIN cerca una frequenza nel segnale del microfono. Con la guida il voto considera la distanza dalla nota di riferimento, accetta altre ottave e ignora le pause della guida. Due semitoni di errore azzerano il credito del singolo campione. In canto libero misura la stabilità tra campioni consecutivi e, se possibile, esclude pause indicate nel testo. In questo caso una nota fissa può ottenere un voto elevato. Il voto non certifica la melodia, il ritmo o le parole cantate.

Il risultato moltiplica la precisione media per la radice della frazione di campioni con voce. Servono almeno 15 campioni sonori. Rientro dalle casse, rumore, latenza e cambi di registro possono alterare la valutazione. Prova con il telefono vicino alla bocca, a distanza dalle casse.

## Dati e servizi

- L’analisi del microfono avviene nel dispositivo. Durante il canto vengono inviati i valori di frequenza. I partecipanti ricevono titolo, righe sincronizzate correnti, nomi e risultati. I file e le registrazioni vocali non vengono inviati al server.
- I preferiti YouTube e la preferenza di movimento rimangono nel browser. La scaletta è temporanea. La ricerca integrata usa un Worker Cloudflare o il server Node. La chiave rimane sul server. La configurazione è descritta in [DEPLOY.md](DEPLOY.md).
- Per i video la ricerca del testo interroga LRCLIB automaticamente. Per file locali la richiesta parte solo su scelta dell’utente. Il confronto usa titolo, artista, qualità delle temporizzazioni e distanza dalla durata del player, quando nota. Alcuni video con intro, live o montaggi richiedono un LRC dedicato.
- Riferimenti tecnici consultati per il confronto dei metadati [Metrolist, provider LRCLIB](https://github.com/MetrolistGroup/Metrolist/blob/main/shared/src/commonMain/kotlin/com/metrolist/shared/api/lyrics/LrcLibLyricsProvider.kt) e [LRCLIB](https://lrclib.net/docs).
