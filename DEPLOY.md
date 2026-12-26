# Pubblicazione

Entrambe le modalità usano lo stesso index.html e gli stessi moduli in src. Evita di aprire il file HTML con un doppio clic.

## GitHub Pages

Pubblica la radice del branch scelto in Settings → Pages. I percorsi relativi supportano anche /Karaoke/. Il QR usa l’indirizzo della pagina corrente. Three.js, Manrope, il generatore QR e PeerJS sono caricati da jsDelivr. PeerJS usa il servizio pubblico di segnalazione e connessioni WebRTC tra dispositivi. Le reti che bloccano WebRTC o i servizi esterni possono impedire l’accesso. In quel caso usa la modalità Node.

I link video funzionano senza chiave. Senza una chiave, la ricerca per titolo apre una finestra con il collegamento ai risultati di YouTube e un campo per il link scelto. Per avere i risultati dentro l’app puoi inserire una tua chiave in Impostazioni. Per una chiave condivisa preferisci Node.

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

Revoca le vecchie chiavi rese pubbliche, comprese quelle nelle revisioni Git precedenti. Genera una nuova chiave dal progetto con YouTube Data API v3 abilitata. Limita la chiave alla sola API e, quando applicabile, all’IP di uscita del server. Per la chiave usata direttamente nel browser imposta restrizioni sui referrer del sito. Evita di aggiungere credenziali alla repository. Il server non espone il valore della chiave nella configurazione inviata al client.

L’endpoint di ricerca limita le richieste per IP a 12 al minuto. Con un proxy condiviso il limite può applicarsi a tutti i client del proxy. Per un evento pubblico imposta anche quote e limiti sul servizio di hosting. Consulta le [regole per i client YouTube](https://developers.google.com/youtube/terms/developer-policies).
