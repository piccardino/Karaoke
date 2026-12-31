# Karaoke Night

Karaoke in italiano per browser. Apri una stanza sullo schermo principale, collega i telefoni tramite QR e usa il microfono di ciascun dispositivo per il punteggio. Il player riproduce l’audio sullo schermo principale. Di default il telefono ospite analizza la voce senza amplificarla. Per inviare la voce alle casse dell’host serve una prova separata con Microfono Live. Il testo e i punteggi in diretta restano sullo schermo dell’host.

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
2. Ogni ospite sceglie un nome e tocca il microfono per accenderlo o spegnerlo. Mantieni aperte le pagine. Dove supportato, l’app chiede di tenere lo schermo acceso durante la riproduzione e quando il microfono è attivo. Per cantare anche dal dispositivo principale disattiva **Solo microfoni esterni** nel pannello del QR e attiva il microfono nel player.
3. Cerca un titolo su YouTube, incolla un link oppure apri **Basi libere** o **Carica brano**. Usa **Sincronizza** per correggere titolo e artista, ripetere la ricerca del testo sincronizzato o importare un LRC. Il tasto + anticipa le righe di 250 ms, il tasto − le ritarda. Se il file Enhanced LRC include i tempi delle parole, la parola corrente viene evidenziata sullo schermo principale. Se manca un testo temporizzato, il testo semplice si legge a scorrimento solo sull’host.
4. Avvia il brano. Il risultato compare alla fine o con **Termina**. Chi ascolta senza attivare il microfono resta fuori dalla classifica. I risultati restano fissi anche se un ospite esce. I microfoni si spengono al termine. Riattivali per un altro giro. La stanza resta aperta finché l’host la chiude o si disconnette.

## Schermo intero dell’host

Nel player tocca le quattro frecce in alto per aprire **Testo a schermo intero**. La riga in corso è al centro, con la precedente e la successiva. Il video resta nella vista normale. Se manca il testo, usa **Sincronizza** per cercarlo o importare un LRC o TXT. Anche durante il canto puoi toccare l’icona dei cursori per regolare i tempi. Con le basi libere senza testo appare la guida delle note.

Se il browser non consente lo schermo intero, la vista occupa lo spazio disponibile nella pagina. Usa lo stesso pulsante o Esc per uscire. Restano disponibili l’invito tramite QR e il microfono dell’host. Se canti anche tu, puoi impostare il tuo nome in **Impostazioni** prima del turno. Il nome rimane fino al ricaricamento della pagina.

I cantanti con una voce rilevata negli ultimi 300 ms appaiono per primi, anche in duetto. Nelle modalità Intonazione e Ritmo il voto su 100 compare dopo i primi 15 campioni validi. L’indicatore si aggiorna circa cinque volte al secondo. A fine brano i telefoni mostrano la classifica e tornano al microfono al turno successivo.

### Controllare il segnale e il suono

Da **Prova microfono** o dai cursori a schermo intero apri i controlli del microfono. La barra e l’anello sul pulsante del microfono mostrano il livello in ingresso. Se la barra si muove ma leggi **Nota incerta**, il microfono riceve suono senza un’altezza abbastanza chiara. Prova a tenere una vocale vicino al telefono. Se il browser mostra più ingressi puoi scegliere il microfono da usare fino al ricaricamento della pagina.

Per usare il dispositivo principale come schermo e altoparlante, lascia attivo **Solo microfoni esterni** nel pannello del QR. Questa opzione è già selezionata se il microfono dell’host è spento quando crei la stanza. Il player nasconde i comandi del microfono locale. Ogni telefono analizza la voce e invia solo la frequenza per il voto. Anche se tutti escono, il microfono locale resta spento.

Se stai già cantando sul dispositivo principale quando crei la stanza, scegli **Solo microfoni esterni** per spegnere il microfono dell’host senza fermare il brano. Per tornare a cantare dall’host disattiva l’opzione e accendi il microfono manualmente.

Su Android l’host richiede il microfono senza riduzione eco per limitare il passaggio all’audio da chiamata. Se usi lo stesso telefono per la musica e il canto tieni il volume moderato per limitare il rientro della base. Puoi riattivare **Riduci eco della base** in **Microfono dell’host**.

### Microfono Live in prova

1. Apri il sito direttamente nel browser della TV. Usa la stessa rete locale per TV e telefoni. Scegli un brano, tienilo in pausa e abbassa il volume della TV. Evita la duplicazione wireless dello schermo.
2. Entra nella stanza dal telefono e attiva il microfono per il punteggio. Sulla TV apri **Stanza → Microfono Live → Prova** accanto al cantante.
3. Sul telefono scegli **Accetta e prova** per inviare la voce direttamente all’host. Rimani in silenzio nella posizione da cui canterai. La TV riproduce tre brevi segnali. Il microfono del telefono li acquisisce e l’host ne misura il ritorno. In questa fase la voce resta esclusa dalle casse.
4. L’amplificazione si attiva automaticamente se tutti e tre i ritorni sono riconoscibili, il massimo è entro 20 ms e la differenza tra massimo e minimo è entro 5 ms. Il valore mostrato è il massimo arrotondato per eccesso. Si tratta di una soglia sperimentale, il ritardo può essere percepibile. Se la prova fallisce resta attivo il microfono per il punteggio.
5. Il volume di ciascuna voce parte dal 20%. Alzalo gradualmente da **Stanza** e tieni il telefono lontano dalle casse se senti fischi. Prova un telefono per volta. Le altre voci già amplificate vengono silenziate durante la prova. Avvia la base al termine delle prove.
6. La voce passa anche in pausa. **Ferma Live** sul telefono o nella stanza interrompe l’invio senza togliere il punteggio. Spegnere il microfono, cambiare brano, finire il turno, lasciare la stanza o nascondere la pagina interrompe la relativa sessione. Ogni nuova prova richiede un altro consenso.

Il test include il percorso acustico dalle casse al telefono. Durante il canto l’app controlla il ritardo dei pacchetti, la coda, le interruzioni e il livello del segnale. La misura acustica avviene solo all’avvio. Ripeti il test se cambi impianto o posizione. Il controllo del livello non può impedire tutti i fischi.

La modalità richiede un contesto sicuro, WebRTC su rete locale e AudioWorklet a 48 kHz. È disponibile nelle stanze PeerJS e Node. Il relay Cloudflare opzionale gestisce solo il punteggio. Ogni telefono usa un canale WebRTC separato per l’audio mono a 16 bit, circa 768 kbit/s prima dei dati di trasporto. La stanza scambia i parametri di connessione solo con il destinatario. L’audio va direttamente all’host, senza registrazioni persistenti. Se la rete isola i dispositivi o il browser non supporta la prova, puoi continuare con il punteggio.

### Stanza e riconnessione

La schermata della stanza indica quali microfoni sono accesi. Se PeerJS perde il servizio di segnalazione, l’app prova a riconnettersi mantenendo i canali già aperti. Se il collegamento dati si interrompe durante il canto, rientra dalla stessa scheda, senza ricaricarla, e riattiva il microfono. Se la stanza e il brano sono ancora attivi, l’host recupera il punteggio tramite un identificativo casuale temporaneo. Il tempo trascorso fuori dalla stanza conta come assenza.

## Base karaoke automatica

Con l’opzione attiva, la ricerca per titolo dà precedenza alle versioni karaoke. Per un link YouTube, un preferito o un brano in scaletta, l’app cerca una versione alternativa con lo stesso titolo e artista quando il player fornisce i metadati. L’app usa le descrizioni dei video per riconoscere le basi. Alcune contengono cori o una voce guida.

Se trova una corrispondenza prima dell’avvio, apre la base e mostra **Torna all’originale**. Se stai già cantando, propone **Passa alla base** senza interromperti. Il cambio apre l’altro video dall’inizio e azzera il punteggio del turno. Se i dati sono incerti o il servizio non risponde, rimane l’originale. Puoi usare **Cerca versione karaoke** o disattivare l’opzione nella home.

## Basi libere

YouTube resta la ricerca predefinita. In **Basi libere** trovi 31 brani strumentali J-pop di [Keynata Commons](src/tracks/README.md) pubblicati con CC0. Sono esercizi musicali con titoli italiani scelti per questa app. Puoi cercarli per titolo, numero o BPM, salvarli nei preferiti e aggiungerli alla stessa scaletta dei video.

Tocca un titolo per aprirlo nel player. Segui la linea bianca e canta la nota indicata. Nelle introduzioni e nelle pause lunghe vedi un conto alla rovescia. Il cursore **Guida** regola solo il pianoforte che esegue la melodia. A zero il confronto con le note MIDI resta attivo. I brani non includono parole. Per cantare un testo tuo, carica un LRC o TXT da **Sincronizza**.

Il lettore carica dal sito solo il MIDI selezionato e prepara l’audio sul dispositivo. Tornando alla home, cambiando brano, uscendo dalla pagina o dopo 30 minuti di pausa il lettore libera la base. Se il browser sospende la scheda, il controllo della pausa riprende alla riattivazione. **Scarica base WAV** conserva sul dispositivo una copia strumentale senza guida, in formato PCM mono a 24 kHz e 16 bit. La copia salvata esplicitamente resta tra i download.

## Audio e valutazione

| Sorgente | Controllo voce | Punteggio |
| --- | --- | --- |
| YouTube | Player ufficiale e selezione di un video karaoke alternativo | Intonazione con guida UltraStar, ritmo con testo sincronizzato, altrimenti senza voto |
| Basi libere | Pianoforte guida separato | Intonazione rispetto alle note MIDI e presenza |
| File stereo | Filtro stereo in tempo reale. Può ridurre anche strumenti al centro | Intonazione con guida UltraStar, ritmo con testo sincronizzato, altrimenti senza voto |
| File mono | Volume generale | Intonazione con guida UltraStar, ritmo con testo sincronizzato, altrimenti senza voto |
| Base strumentale e voce isolata | Volume indipendente della voce, anche a zero | Confronto con la voce guida |

In **Carica brano**, l’opzione **Riduci la voce all’apertura** imposta il cursore al 20% su stereo e tracce separate. Con un file stereo, il filtro confronta canali e frequenze su finestre di 1024 campioni per attenuare il centro nella banda vocale. Il valore esprime la regolazione del filtro, senza garantire una precisa percentuale di voce residua. A 100% il mix è integro. Se AudioWorklet non è disponibile, viene usato un filtro centrale più semplice.

Per il confronto carica due file locali già allineati allo stesso istante iniziale. La voce guida deve essere monofonica, preferibilmente pulita e senza cori. L’analisi usa il primo canale. Il limite complessivo è 125 MB e il browser decodifica l’audio in memoria. L’app non crea copie audio su disco. Home, cambio brano e uscita dalla pagina rilasciano i riferimenti ai file e fermano il filtro. I file originali sul dispositivo rimangono intatti. YouTube rimane nel player ufficiale, senza download, estrazione o cache dell’audio.

## Come cantare con le note

Apri una **Base libera** per provare subito il canto guidato. Le barre viola rappresentano le note in arrivo. La barra chiara indica la nota da cantare quando passa sulla linea verticale. Ogni microfono ha un colore diverso. Se la tua voce è bassa rispetto alla nota vedrai **Sali**, se è alta **Scendi**, se sei entro mezzo semitono **Preciso**. Puoi cantare la melodia in un’altra ottava.

Puoi usare anche una traccia vocale isolata insieme a una base locale. In questo caso il browser stima l’altezza delle note e i loro confini dal segnale. Su YouTube o su un file audio puoi usare **Sincronizza** per importare un [file UltraStar](https://usdx.eu/format/) TXT che hai il diritto di usare, allineato alla versione che ascolti. L’app legge le sillabe e le note di una singola parte a tempo costante con tempi assoluti. I passaggi parlati e liberi mantengono le parole e restano fuori dal confronto melodico. L’app ignora i percorsi multimediali contenuti nel TXT. I tasti di regolazione spostano insieme le note importate e il testo. Caricare o disattivare la guida azzera il turno.

Su YouTube il browser dell’host conserva il TXT UltraStar importato e la regolazione dei tempi per l’identificativo esatto del video. Riaprendo quel video la guida ha precedenza sulla ricerca di basi alternative e di testi. Per cancellarla apri **Sincronizza → Disattiva e rimuovi guida**. Se lo spazio locale è esaurito, la guida resta utilizzabile per il turno. Usa solo file che puoi utilizzare e conservare.

## Punteggio e combo

Ogni 100 ms il dispositivo stima la frequenza della voce con YIN su una finestra di 50 ms. Se la nota è incerta, controlla anche una finestra precedente nello stesso intervallo. La breve persistenza della nota a schermo non aggiunge punti. Servono almeno 15 campioni sonori validi. La presenza è la frazione di campioni con voce nei momenti valutati. Il voto è arrotondato su 100 e le combo sono mostrate a parte.

- **Canto guidato**. Il 60% del voto misura la precisione media moltiplicata per la radice della presenza. La precisione di un campione scende da 100% a zero in due semitoni. Il 20% valuta gli attacchi, cioè il primo campione entro un semitono per ogni nota. Il credito è pieno entro 150 ms e scende a zero dopo 500 ms. L’ultimo 20% è la tenuta, la frazione di campioni entro un semitono. Le pause della guida sono escluse. Una nota con almeno il 70% di tenuta e almeno metà del credito per l’attacco prolunga la combo.
- **Ritmo**. Il voto valuta le entrate nelle frasi e la presenza vocale. Il 70% deriva dalle entrate moltiplicate per la radice della presenza, il restante 30% dalla presenza. Si cercano due letture vicine dopo una pausa o un cambio di almeno 0,8 semitoni. Sono tollerati fino a 200 ms di anticipo o ritardo. Il credito scende a zero a 700 ms di ritardo. Le pause lunghe tra le parole separano le frasi. Con i soli tempi di riga la durata è stimata fino alla riga successiva, per un massimo di 4,5 secondi. Se la durata del risultato LRCLIB differisce di oltre due secondi, verifica l’allineamento e confermalo in **Sincronizza** per attivare il voto.
- **Senza voto**. Se mancano sia la guida sia tempi utili puoi comunque cantare. Il microfono mostra le note rilevate, senza una classifica. Il grafico facoltativo resta disponibile da **Sincronizza**.

Solo la modalità Intonazione verifica le note di riferimento. Nessuna modalità verifica le parole pronunciate. Rientro dalle casse, rumore, latenza e versioni con intro diverse possono alterare il voto. Tieni il telefono vicino alla bocca, a distanza dalle casse.

## Dati e servizi

- L’analisi del microfono avviene nel dispositivo. Durante il canto vengono inviati i valori di frequenza. In modalità diretta e con Node i partecipanti ricevono titolo, righe sincronizzate correnti, nomi e risultati. Se è configurato il servizio stanze Cloudflare, questo inoltra nomi, identificativi temporanei, frequenze, stato del brano e risultati, senza titolo né testo. I file e le registrazioni vocali non vengono inviati al server.
- I preferiti YouTube, quelli delle basi libere e la preferenza di movimento rimangono nel browser. La scaletta è temporanea. La ricerca integrata usa un Worker Cloudflare o il server Node. La chiave rimane sul server. La configurazione è descritta in [DEPLOY.md](DEPLOY.md).
- Per i video senza guida salvata, l’host interroga [LRCLIB](https://lrclib.net/docs) e, con titolo, artista e durata disponibili, [Karalyr](https://www.karalyr.com/docs). Quando mancano i tempi dettagliati può chiedere al server o al Worker di cercare su [Better Lyrics](https://docs.betterlyrics.org/) usando anche l’album se disponibile. Un risultato con tempi delle parole ha precedenza sulle semplici righe. Se la ricerca aggiuntiva fallisce rimane disponibile il risultato LRCLIB. Per file locali e basi libere la ricerca parte solo su richiesta. Nessun servizio di ricerca riceve il segnale dei microfoni o il TXT importato.
- Riferimenti tecnici consultati per il confronto dei metadati [Metrolist, provider LRCLIB](https://github.com/MetrolistGroup/Metrolist/blob/main/shared/src/commonMain/kotlin/com/metrolist/shared/api/lyrics/LrcLibLyricsProvider.kt) e [LRCLIB](https://lrclib.net/docs).
