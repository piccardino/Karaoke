# Pubblicazione

Entrambe le modalità usano lo stesso index.html e gli stessi moduli in src. Evita di aprire il file HTML con un doppio clic.

## GitHub Pages

Pubblica la radice del branch scelto in Settings → Pages. I percorsi relativi supportano anche /Karaoke/. Il QR usa l’indirizzo della pagina corrente. Three.js e Manrope vengono caricati da jsDelivr. QR e PeerJS sono distribuiti insieme all’app in `src/vendor`, con le licenze MIT. Le copie corrispondono a `qrcode-generator@2.0.4/dist/qrcode.mjs` e `peerjs@1.5.5/dist/peerjs.min.js`. PeerJS usa il servizio pubblico di segnalazione e connessioni WebRTC tra dispositivi. Le reti che bloccano WebRTC o i servizi esterni possono impedire l’accesso. In quel caso usa la modalità Node.

I link video funzionano sempre senza chiave. Quando il servizio di ricerca non è disponibile, l’app offre la ricerca su YouTube e accetta il link scelto.

## Stanze con Cloudflare Workers

Il servizio facoltativo in `rooms/` è separato dalla ricerca. Inoltra i dati della partita via WebSocket e funziona anche senza WebRTC. Configura `SITE_ORIGIN` con l’origine del sito, senza percorso. Una stanza corrisponde a un Durable Object con un massimo di 12 ospiti. Il servizio non scrive nella memoria persistente e non richiede chiavi YouTube.

Per verificare in locale, avvia `npx wrangler dev -c rooms/wrangler.jsonc --port 8793` ed esegui `node rooms/check.mjs` da un altro terminale. Il test usa l’origine di GitHub Pages di questo progetto. Per pubblicare nell’account Cloudflare previsto usa `npx wrangler deploy -c rooms/wrangler.jsonc`. Configura `relay` in `src/room.js` con l’indirizzo WebSocket del servizio seguito da `/rooms`. Una stringa vuota seleziona la modalità diretta. Il server Node usa sempre il proprio percorso `/rooms`.

I codici del servizio Cloudflare hanno otto cifre e iniziano con zero. Se il servizio non risponde alla creazione, l’app prova PeerJS. Il telefono usa il codice per scegliere lo stesso servizio dell’host. Al cambio di versione ricarica entrambe le pagine e crea una nuova stanza.

## Ricerca condivisa con Cloudflare Workers

Il browser invia il titolo al Worker. Il Worker usa il segreto `YOUTUBE_API_KEY` per contattare la YouTube Data API v3. La chiave resta sul server. L’unico valore da inserire nel codice pubblico è l’indirizzo HTTPS del Worker.

1. Abilita la YouTube Data API v3 nel progetto Google Cloud e crea una nuova chiave limitata a questa API. Le restrizioni per referrer del browser non sono adatte a richieste inviate dal Worker. Imposta limiti e avvisi per la quota nel progetto Google.
2. Dalla radice della repository, con Node 22 o successivo, esegui i comandi sotto. Scegli l’account corretto. Per un primo deploy verifica che il nome `karaoke-night-search` sia libero. Se il profilo non ha ancora un sottodominio workers.dev, registralo sul pannello Cloudflare.
3. Incolla la chiave soltanto nel prompt riservato di Wrangler oppure in Workers & Pages → karaoke-night-search → Settings → Variables and Secrets come tipo **Secret**. Senza segreto la ricerca risponde con HTTP 503.
4. Per questa istanza di Karaoke l’indirizzo pubblico è già configurato. Per un altro account copia l’origine pubblica restituita dal deploy in `src/search-config.js` come valore di `workerOrigin`. Usa il formato `https://karaoke-night-search.<sottodominio>.workers.dev`, senza percorso né barra finale. Pubblica questa configurazione su GitHub Pages.

```sh
npx wrangler@4.177.0 login
npx wrangler@4.177.0 deploy
npx wrangler@4.177.0 secret put YOUTUBE_API_KEY
```

Per aggiornare il codice del Worker ripeti il deploy. Per ruotare la chiave aggiorna soltanto il segreto e revoca la vecchia chiave su Google Cloud. Non inserire mai il valore nel file Wrangler, nei comandi o in un commit.

La ricerca YouTube del Worker accetta solo POST su `/api/search` con un parametro `q` nel corpo del modulo (massimo 2048 byte) e l’origine configurata in `SITE_ORIGIN`. Il controllo dell’origine limita l’uso dal browser e non autentica i client. I limiti per località Cloudflare sono 6 ricerche al minuto per IP e 24 richieste al minuto verso Google in totale per località. Sono approssimativi. La cache dura 180 secondi e conserva solo gli identificativi e i titoli dei video e dei canali. Non conserva audio. I log di Cloudflare restano attivi. Il browser invia il titolo nel corpo della richiesta per tenerlo fuori dall’URL in ingresso. Google riceve la ricerca per fornire i risultati. Verifica in rete nel browser che venga inviata solo la query. Una ricerca ripetuta può essere servita dalla cache. HTTP 429 segnala un limite raggiunto.

## Tempi delle parole

Aggiorna anche il Worker di ricerca quando pubblichi questa versione su GitHub Pages. Se usi il relay facoltativo, aggiorna anche il Worker delle stanze per comunicare ai telefoni la modalità senza voto. In modalità Node riavvia il server aggiornato.

Il Worker di ricerca e il server Node supportano POST su `/api/timing`. Accettano solo titolo, artista, album e durata nel modulo e contattano esclusivamente Better Lyrics. Usano limiti separati dalla ricerca YouTube e non salvano il testo nella cache. Il servizio può richiedere una chiave per risultati mancanti in cache. Il segreto facoltativo `BETTERLYRICS_API_KEY` va configurato esclusivamente nel Worker di ricerca o nell’ambiente del server Node. Senza chiave una risposta non disponibile lascia attive le altre fonti.

## Node con HTTPS

Avvia una singola istanza di Node. Il server usa WebSocket su /rooms e mantiene le stanze in memoria. Il riavvio chiude le stanze. Servi la radice del dominio e inoltra al processo Node le richieste HTTP e gli upgrade WebSocket, mantenendo l’header Host originale. Usa un certificato HTTPS valido per i microfoni. Non impostare PUBLIC_URL sull’indirizzo di GitHub Pages se stai usando stanze Node.

| Variabile | Uso |
| --- | --- |
| PORT | Porta HTTP interna, predefinita 3000 |
| PUBLIC_URL | Facoltativa. URL HTTPS pubblico della stessa istanza da usare negli inviti se l’host apre localhost |
| YOUTUBE_API_KEY | Facoltativa. Abilita la ricerca tramite server con YouTube Data API v3 |

Esempio PowerShell per una sessione locale con un proxy HTTPS già attivo

```powershell
$env:PUBLIC_URL = 'https://karaoke.example.org/'
npm ci
npm start
```

Con localhost sul telefono si raggiunge il telefono stesso. Un indirizzo LAN in HTTP può caricare la pagina ma il browser blocca il microfono. Se il QR punta al computer sbagliato, apri prima il sito HTTPS sullo schermo principale.

## Chiavi e quote

Revoca le vecchie chiavi rese pubbliche, comprese quelle nelle revisioni Git precedenti. Genera una nuova chiave dal progetto con YouTube Data API v3 abilitata. Limita la chiave alla sola API e, quando applicabile, all’IP di uscita del server. Evita di aggiungere credenziali alla repository. Il server non espone il valore della chiave nella configurazione inviata al client.

L’endpoint Node di ricerca limita le richieste per IP a 12 al minuto. Con un proxy condiviso il limite può applicarsi a tutti i client del proxy. Per un evento pubblico imposta anche quote e limiti sul servizio di hosting. Consulta le [regole per i client YouTube](https://developers.google.com/youtube/terms/developer-policies).
