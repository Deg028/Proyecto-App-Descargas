# Tonea

Pega un enlace, elige **video o MP3**, formato y calidad, y descarga. Diseño inspirado en Snaptube con la paleta rojo Ancona (`#550108`), amarillo Van Gogh (`#F5B70A`) y negro carbón (`#312520`), en dos temas: «Brasa» (oscuro) y «Lino» (claro). El Inicio muestra tus artistas con la foto original de su canal, las tendencias en tarjetas de video con descarga rápida del audio y un estante con las canciones del momento. Los iconos del menú se menean («wag») al pasar el cursor.

## Cómo abrirla

```bash
npm install     # instala todo y descarga yt-dlp + ffmpeg en ./bin
npm run app     # app de escritorio (recomendado): incluye el navegador integrado
npm start       # solo servidor: abre http://localhost:3000 en tu navegador
```

| | App de escritorio (`npm run app`) | Navegador (`npm start`) |
|---|---|---|
| Pegar enlaces, descargar, biblioteca, temas | Sí | Sí |
| Ver y buscar videos de YouTube con la interfaz de Tonea | Sí | Sí |
| Abrir otros sitios (Vimeo, TikTok…) dentro de Tonea | **Sí** | No (los sitios bloquean mostrarse dentro de otra página) |
| Perfiles con PIN y Google | Sí | Sí |

## Descargas con yt-dlp (YouTube, listas y otros sitios)

- **YouTube necesita un intérprete de JavaScript.** Tonea usa Node.js (el que ya tienes instalado; en la app de escritorio lo busca en el sistema). Si quieres otro, define `JS_RUNTIME` en `.env` con la ruta del ejecutable.
- **yt-dlp se actualiza solo:** al arrancar (como mucho una vez al día) y cuando una descarga falla con un error típico de versión vieja; en ese caso actualiza y reintenta una vez. También puedes forzarlo en *Descargas → Buscar actualización de yt-dlp* o con `npm run update-ytdlp`. Para desactivarlo: `TONEA_NO_AUTOUPDATE=1`.
- **Listas de reproducción:** pega el enlace de una lista (o de un video dentro de una lista) y aparece *Descargar los N de la lista* (máximo 200), con el formato y la calidad elegidos.
- **Cookies (opcional), para sitios que exigen sesión como Instagram:** guarda un archivo `cookies.txt` (formato Netscape) en `data/`, o define `COOKIES_FROM_BROWSER=firefox` en `.env`. En Windows, las versiones recientes de Chrome cifran sus cookies de forma que yt-dlp no suele poder leerlas (Edge puede tener el mismo problema); con Firefox suele funcionar. Usa una cuenta secundaria: los sitios pueden bloquear cuentas por actividad automática.
- **Mantener una lista descargada:** al descargar una lista, activa *Mantener la lista descargada*. Tonea la revisa al abrirse y cada 6 horas y baja solo lo nuevo, con las mismas opciones. Se gestionan en *Descargas → Listas que se mantienen descargadas* (se guardan en `data/synced.json`).
- **Portada, datos y letra:** con *Portada y datos de la canción* el archivo lleva dentro título, artista, álbum y portada (cuadrada en la música); la portada también se guarda al lado como `.jpg`. Con *Guardar la letra*, se guarda un `.lrc` junto a la canción (sincronizada si la hay en [LRCLib](https://lrclib.net), en NetEase o en los subtítulos que el autor subió al video; si no, la de YouTube Music sin tiempos). Del título del video se prueban varias formas («Canción ／ Voz», «Artista - Canción», lo que va entre paréntesis…). La letra con tiempos se comprueba contra los subtítulos automáticos del propio video y, si está desplazada, se mueve entera; también se adelanta lo que SponsorBlock quitó del principio. Muchos reproductores leen el `.lrc` solos. Al abrirse y cada 6 horas, Tonea vuelve a buscar la letra de las canciones que se quedaron sin ella o sin tiempos.
- **Nombre de los archivos:** «Canción - Autor» (por ejemplo `テトリス - Hiiragi Magnetite.mp3`), sin el id del video ni la calidad, sea video o audio y en cualquier formato. El autor es el primer artista o, si no hay, el canal (sin el «- Topic» de YouTube Music). *Guardar* usa ese mismo nombre, también con los archivos descargados antes que aún llevan el id.
- **Original (sin recomprimir):** el audio del sitio tal cual (en YouTube, Opus o AAC). Es la mejor calidad posible; el MP3 siempre pierde algo al convertir.
- **SponsorBlock:** quita de los videos de YouTube los patrocinios, la autopromoción y, en los videoclips, las partes sin música, según lo marcado por la comunidad de [SponsorBlock](https://sponsor.ajay.app).
- **Versión de álbum:** al pedir el audio de un videoclip, Tonea busca en YouTube Music la grabación del álbum (sin intros ni escenas, con artista y álbum correctos) y la descarga en su lugar. Se puede desactivar en cada descarga.
- Nada de esto está garantizado: los sitios cambian y a veces yt-dlp tarda unos días en adaptarse.

## YouTube Music

- **Tendencias para ti:** en Inicio, delante de las tendencias generales, va lo nuevo de los canales que te importan: tus suscripciones de YouTube si el perfil tiene Google vinculado con permiso de YouTube (en el orden de relevancia que da tu cuenta), los canales que sigues en Tonea (*Suscribirse* en un video) y los artistas con más canciones en tu biblioteca. La primera vez tarda unos segundos; después se guarda 30 minutos.
- **Carátulas:** si la de YouTube no carga, se usa la miniatura del video, luego la carátula de iTunes con ese título y artista y, si no hay ninguna, un dibujo con los colores de la app (nunca un icono roto).
- **Inicio → Música:** álbumes y sencillos nuevos, canciones en tendencia y videos musicales nuevos (país: `TONEA_COUNTRY` en `.env`, por defecto `CO`).
- **Sugerencias al escribir:** como en el buscador de YouTube o Snaptube, mientras escribes salen sugerencias (lo que falta, en negrita); con la barra vacía, tus búsquedas recientes, que puedes quitar con la ×. Flechas ↑/↓ para elegir, Intro para buscar, Escape para cerrar y la flecha ↖ para copiar la sugerencia en la barra y seguir escribiendo.
- **Búsqueda:** las pestañas *Canciones*, *Álbumes* y *Artistas* buscan en YouTube Music. Cada canción tiene un botón para bajar su audio al momento; los álbumes se bajan completos desde su página, eligiendo el formato.
- Usa la librería [youtubei.js](https://github.com/LuanRT/YouTube.js) (MIT), que habla con la misma API que music.youtube.com, sin cuenta.

## Reproductor de la biblioteca

Al reproducir algo de la **Biblioteca**, la lista visible queda como cola y aparece una barra abajo. Tócala para abrir *Reproduciendo*:
- **Letra** sincronizada (se resalta la línea que suena; toca una línea para saltar a ella). Si la letra guardada no tiene tiempos, Tonea vuelve a buscar la sincronizada al abrirla. Si aun así va un poco adelantada o atrasada, los botones **−** y **+** la mueven medio segundo (el ajuste se guarda para esa canción), y **Buscar otra vez** la busca de nuevo en todas las fuentes. Las letras en japonés, coreano o chino llevan la **pronunciación** debajo (botón *Romaji* para mostrarla u ocultarla): romaji con [kuroshiro](https://github.com/hexenq/kuroshiro), coreano en Romanización Revisada y pinyin con [pinyin-pro](https://github.com/zh-lx/pinyin-pro). Se genera en el PC y alguna lectura poco común puede salir aproximada.
- **Cola:** arrastra para reordenar (o Alt + ↑/↓), toca para saltar, quita canciones. Aleatorio y repetir (no / toda / una).
- **Sonido:** velocidad con o sin cambio de tono, ecualizador de 10 bandas con preajustes, igualar el volumen entre canciones y temporizador para dormir (15 a 60 min o al terminar la canción).
- Teclas multimedia y el panel multimedia de Windows funcionan aunque Tonea esté detrás. Espacio pausa; Mayús + ←/→ cambia de canción.
- **App de escritorio:** icono en la bandeja con los controles; si cierras la ventana mientras suena música, Tonea sigue sonando en la bandeja (*Salir* en su menú la cierra del todo). **Ctrl+M** o el botón del mini reproductor deja una tira pequeña siempre encima.

## Ver videos dentro de Tonea (sin la interfaz de YouTube)

**Compartir:** el botón *Compartir* de un video abre el menú de compartir del teléfono, con todas sus apps, cuando el navegador lo permite (Chrome o Safari con HTTPS, o Tonea instalada como app) y también dentro de la app *Tonea del PC* (Expo). Si no se puede (en el PC, o el móvil abriendo Tonea por http en la Wi-Fi), sale el panel de Tonea: *Copiar enlace*, WhatsApp, Telegram, X, Facebook, Correo y, en el teléfono, Mensaje.

**Avisos:** las preguntas como «Eliminar del disco» o «Borrar el perfil» ya no usan el cuadro gris del sistema: llevan el logo de Tonea y la letra y los colores del tema (abajo, como hoja, en el teléfono). En lo que no se puede deshacer, el foco empieza en *Cancelar*. Escape o tocar fuera cancela.

**Ventanilla:** si cambias de pantalla mientras suena un video (de YouTube o de tu biblioteca), sigue en una ventanilla abajo a la derecha, sin cortarse. Al pasar el cursor aparecen *Volver al video*, pausar y cerrar; tocar el video también lo abre en grande. Poner música de la biblioteca cierra la ventanilla del video de YouTube, para que no suenen dos cosas a la vez.

**Explorar** muestra videos por categorías o por búsqueda, con la interfaz de Tonea. Al tocar uno se reproduce en el reproductor propio (YouTube IFrame Player API) con controles de Tonea: pausa, barra de progreso, volumen y pantalla completa, y la lista **Más como este**. Funciona tanto en la app de escritorio como en el navegador.

Los datos salen de yt-dlp o, si pones `YOUTUBE_API_KEY` en `.env` (YouTube Data API v3, gratis en Google Cloud), de la API oficial. Algunos videos (por ejemplo, muchos de discográficas) no permiten reproducirse fuera de YouTube: ahí Tonea lo avisa y puedes descargarlo y verlo desde la Biblioteca.

## Navegar otros sitios dentro de la app

En **Explorar** (o con *Abrir YouTube* en Inicio) los sitios se abren en el navegador integrado, sin ventanas aparte. Entra al video que quieras y pulsa **Descargar este video**: se analiza esa página y eliges formato y calidad. También puedes escribir una dirección o una búsqueda en la barra.

## Perfiles y Google (opcional)

Al abrir Tonea aparece **¿Quién escucha?**: cada perfil tiene su nombre, su color, un PIN opcional (de 4 a 8 cifras) y su propia biblioteca.
- **Entrada rápida:** se abre directamente en el último perfil usado, con *Continuar como…* y la tarjeta **Seguir escuchando** (la última canción, por donde iba). Abajo están los demás perfiles con cuántas canciones tienen, *Todos los perfiles* e *Invitado*.
- **Carpetas:** el primer perfil que creas se queda con la biblioteca que ya había (`downloads/`); los siguientes usan `downloads/u_<id>`. Con perfiles creados, el invitado usa `downloads/u_guest`. Al borrar un perfil, sus canciones se quedan en el disco.
- **Foto:** al crear o editar un perfil, toca el avatar (o *Subir foto*) y elige una imagen. Se recorta en cuadrado al centro y se reduce a 256 px; se guarda en `data/avatars/`. Si no hay foto, se ve la de Google (si está vinculado) o la inicial con el color.
- **PIN:** de 4 a 8 cifras (6 o más si usas Tonea por Internet). Editar o borrar un perfil con PIN pide el PIN. Cómo se protege: ver **Seguridad de las cuentas**.
- **Cambiar de perfil:** icono de cuenta (arriba a la derecha) → *Cambiar de perfil*.

### Vincular Google a un perfil

Pone tu nombre y tu foto en el perfil y, si aceptas el permiso de YouTube (solo lectura), Tonea lee tus suscripciones para tus **Tendencias para ti**. Se hace con un código que escribes en google.com/device, así que funciona igual desde el PC y desde el teléfono. Necesitas crear credenciales (gratis):

1. Entra a <https://console.cloud.google.com/> y crea un proyecto.
2. *APIs y servicios → Biblioteca*: busca **YouTube Data API v3** y pulsa *Habilitar* (para leer tus suscripciones).
3. *APIs y servicios → Pantalla de consentimiento de OAuth*: tipo **Externo**, añade tu correo como usuario de prueba y, en *Permisos*, el de YouTube de solo lectura (`.../auth/youtube.readonly`).
4. *Credenciales → Crear credenciales → ID de cliente de OAuth* → tipo **TV y dispositivos de entrada limitada**.
5. Copia `.env.example` a `.env` y pega el **ID de cliente** y el **secreto**:
   ```
   GOOGLE_CLIENT_ID=...apps.googleusercontent.com
   GOOGLE_CLIENT_SECRET=...
   ```
6. Reinicia Tonea, abre tu perfil y pulsa el icono de cuenta → *Vincular con Google*. Escribe el código que aparece en google.com/device.

Tonea recibe tu nombre, correo y foto y, si lo aceptas, permiso de **solo lectura** de YouTube, que usa únicamente para leer tus suscripciones. No puede publicar, comentar ni cambiar nada en tu cuenta. El permiso se guarda en `data/profiles.json` (en este PC) y se borra al pulsar *Desvincular*. Si vinculaste Google antes de este cambio, pulsa *Dar permiso de YouTube* en el panel de la cuenta.

## Dónde está la app de escritorio y cómo depurarla

La app vive en esta misma carpeta (`Tonea`). No hay instalador: es la app de Electron del proyecto.

| Qué | Cómo |
|---|---|
| Abrirla | doble clic en **Iniciar Tonea.cmd**, o `npm run app` |
| Con herramientas de desarrollo (consola, red, elementos) | `Iniciar Tonea.cmd debug` o `npm run app:debug` |
| Con tamaño de teléfono (390×844) y herramientas | `Iniciar Tonea.cmd movil` o `npm run app:movil` |
| Para usarla desde el teléfono (misma Wi-Fi) | doble clic en **Iniciar Tonea telefono.cmd**, o `npm run app:lan` |
| Para usarla desde el teléfono también fuera de casa (HTTPS) | doble clic en **Iniciar Tonea internet.cmd**, o `npm run app:internet` |
| Archivos de la interfaz (se ven al recargar con Ctrl+R) | `public/` (index.html, style.css, app.js) |
| Servidor y descargas | `server.js`, carpeta `downloads/` |
| Ventana principal de Electron | `main.js` |

## Temas y contraste

`npm run contrast` mide el contraste WCAG 2.2 de cada tema de `public/style.css` (texto 4.5:1, elementos de interfaz 3:1) y falla si algún par no llega. Ejecútalo al añadir o cambiar un tema.

Los dos temas comparten los mismos tokens: `--accent` (botones y elementos activos: amarillo en «Brasa», rojo Ancona en «Lino»), `--brand` (insignias rojas, como las vistas de cada video) y `--hl` (realces amarillos, como la barrita del menú).

**Fotos de los canales:** cada canal o artista muestra su foto original. Si se conoce el enlace del canal, se toma de su página; si solo hay nombre (los artistas de la biblioteca), del canal de YouTube que se llama igual (sin los canales automáticos «- Topic»), del artista de YouTube Music o, si YouTube rechaza esas búsquedas, del canal que encuentre yt-dlp. Los videos musicales de YouTube Music traen su artista y su canal. Solo vale un nombre que coincida: si no hay ninguno, se ven las iniciales. Las fotos se guardan 7 días en el navegador.

## Tonea en el móvil (PWA)

Tonea ya se puede instalar en el teléfono como app (icono, pantalla completa, abre sin barra del navegador):

1. En el PC: `$env:HOST="0.0.0.0"; npm start`. La consola muestra la **clave de acceso**; averigua también la IP del PC (`ipconfig`).
2. En el móvil (misma Wi-Fi) abre `http://IP-DEL-PC:3000/?t=CLAVE` → menú del navegador → **Añadir a pantalla de inicio**. Para que Chrome ofrezca *Instalar app* de verdad hace falta HTTPS; en una red local solo se añade como acceso directo.

**Tonea en el menú Compartir del teléfono:** cuando Tonea está instalada como app de verdad, aparece entre las opciones al pulsar *Compartir* en YouTube (o en cualquier app). Con un enlace, Tonea abre el video para verlo o descargarlo; con solo texto, lo busca. Android solo lo permite a las apps instaladas desde una dirección HTTPS (con **Iniciar Tonea internet.cmd**, ver *Tonea por Internet*). Abriendo Tonea por http en la Wi-Fi no puede aparecer ahí. La app Expo Go tampoco, porque eso necesita una versión compilada de la app (APK).

Cuidado de interfaz y accesibilidad incluidos: objetos táctiles de 48 px en pantallas táctiles, barra inferior con zona segura, foco visible de alto contraste, enlace «Saltar al contenido», foco al encabezado al cambiar de pantalla (lectores de pantalla), `aria-current` en la pestaña activa, reproductor operable con teclado (espacio, ←/→ ±5 s, M silenciar, F pantalla completa), barra de progreso con tiempo hablado, respeto a «reducir movimiento» y al modo de contraste forzado, y todo el texto escalable. En el móvil el reproductor oculta el volumen (se usan los botones del teléfono).

## Abrir en el teléfono con un QR

`npm run qr` arranca Tonea en la red local, muestra un QR en el terminal y abre una página con los códigos. El QR ya incluye la clave de acceso. Escanéalo con la cámara del teléfono (misma Wi-Fi) y se abre Tonea en el navegador del móvil.

## App del teléfono (Expo Go y APK)

### Tonea completo en el teléfono, sin PC (APK de Android)

La APK lleva dentro **el mismo Tonea del PC**: al abrirla arranca su propio servidor en el teléfono (Node.js móvil 18, `android.js`) con **yt-dlp, Python, QuickJS y ffmpeg** de [youtubedl-android](https://github.com/yausername/youtubedl-android) 0.18.1, y muestra la interfaz de siempre. No hace falta PC, código QR ni enlace: buscar, ver, YouTube Music, letras, perfiles y descargas funcionan en el teléfono (con sus propios perfiles e historial, separados de los del PC).

- **Dónde se guardan las canciones:** en `snaptube/download/SnapTube Audio`. La primera vez la app pide el permiso de Android *Acceso para administrar todos los archivos*; sin él, se guardan en la carpeta de la app (`Android/data/app.tonea.movil/files/Music/Tonea`). Las canciones nuevas se avisan a Android para que salgan en cualquier reproductor, y la biblioteca de Tonea muestra también lo que ya había en esa carpeta.
- **Fichas, carátulas y letras** van a una carpeta interna de la app (`TONEA_META_DIR`) para no llenar la carpeta de música de `.json` y `.jpg`; la carátula va además dentro del MP3.
- **Modo Android del servidor:** `server.js` lee `TONEA_YTDLP` (orden, argumentos y entorno de yt-dlp), `TONEA_JS_RUNTIMES`, `TONEA_FFMPEG_DIR`, `TONEA_META_DIR` y `TONEA_TEMP` (los archivos a medio descargar). En el PC no cambia nada.
- **Código:** el módulo nativo está en `movil/modules/tonea-engine` (Kotlin y C++) y `scripts/empaquetar-android.js` empaqueta el servidor para la APK. Los registros del motor: `adb logcat -s ToneaNode ToneaEngine`.
- Si el motor no arranca, la app ofrece *Usar Tonea del PC* (por la Wi-Fi, como antes).

### Tonea del PC desde el teléfono

Si el motor del teléfono no arranca (o en iPhone), la app usa **Tonea de tu PC** (la interfaz completa y con el diseño actual: YouTube, YouTube Music, letras, perfiles, descargas…) dentro de la app; la primera vez pide escanear el QR de *Cuenta → Usar desde el teléfono*. *Compartir* abre el menú de compartir del teléfono y *Guardar* copia el archivo del PC al teléfono (con un enlace firmado por el PC que dice de qué perfil es y caduca en 24 horas). En Android, las canciones van a la carpeta que elijas en *Ajustes → Carpeta de las canciones* (la primera vez lo pregunta; el selector se abre en `snaptube/download/SnapTube Audio`), así se ven en cualquier reproductor; los videos se quedan en la Biblioteca de Tonea. Abajo hay cuatro pestañas: **Tonea**, **Música libre**, **Teléfono** (lo guardado en el móvil) y **Ajustes**, con la paleta Brasa.

Sin PC, sirve para **buscar y descargar música y video con licencia libre**:

- **Buscar:** Internet Archive (audio y video) y Jamendo (música). Solo salen resultados con licencia Creative Commons o dominio público reconocida; en Jamendo, solo pistas que el artista permite descargar. Cada resultado muestra licencia y condiciones (crédito, uso comercial, derivadas).
- **Biblioteca:** los archivos se guardan en el teléfono junto a un `.txt` con el crédito y la licencia. Reproductor de audio y video integrado.
- **Ajustes:** aquí pegas tu clave de Jamendo (se guarda solo en el teléfono) y puedes abrir *Tonea del PC* (el modo anterior: la interfaz completa del servidor del PC en un WebView).

Cómo probarla:

1. Instala **Expo Go** en el teléfono (Play Store / App Store).
2. `cd movil; npm install; npx expo start` y escanea el QR con Expo Go (Android) o con la cámara (iPhone). Si Expo Go muestra una versión vieja, ciérralo del todo y vuelve a abrir el proyecto.
3. En *Ajustes* añade la clave de Jamendo (crea una cuenta gratuita en <https://devportal.jamendo.com/> y una aplicación de uso no comercial; copia su `client_id`). Internet Archive no necesita clave.

### APK instalable (Android)

`powershell -ExecutionPolicy Bypass -File scripts\apk-android.ps1` compila `movil/` como APK (versión de lanzamiento, solo arm64) en `D:\ToneaDev` (o la carpeta que indiques con `-Dev`), fuera de OneDrive. Con `-Install` la instala en el teléfono conectado por `adb`. Necesita Java 17, el SDK de Android y, en Windows, las rutas largas activadas y `ninja` 1.12 o más nuevo (detalles al principio del script). La primera compilación tarda 20–40 minutos; las siguientes, unos minutos. La APK permite `http` hacia la IP del PC (`expo-build-properties`), porque *Tonea del PC* va por la Wi-Fi sin cifrar.

Para probarla en el teléfono sin cable: *Opciones para desarrolladores → Depuración inalámbrica → Vincular dispositivo con código de vinculación* y en el PC `adb pair IP:PUERTO CÓDIGO` y `adb connect IP:PUERTO` (el puerto de conexión es el de la pantalla de Depuración inalámbrica, y cambia cada vez que se activa). `adb logcat ReactNativeJS:V AndroidRuntime:E *:S` muestra los errores de la app.

### Descargar de YouTube desde el teléfono (Tonea del PC)

Expo Go no puede ejecutar yt-dlp, así que el teléfono usa tu PC como motor de descarga (misma Wi-Fi, uso personal):

1. En el PC abre Tonea con doble clic en **Iniciar Tonea telefono.cmd** (o `npm run app:lan` en una terminal). La primera vez Windows puede preguntar por el firewall: permite **redes privadas**.
2. En el PC, pulsa el icono de cuenta (arriba a la derecha) → **Usar desde el teléfono**: verás un código QR con la clave de acceso incluida.
3. En el teléfono: *Ajustes → Conectar con Tonea del PC → Escanear código QR*.
4. Descarga como en el PC. Al pulsar **Guardar** en una descarga terminada, el archivo se copia a la Biblioteca del teléfono.

También funciona con `npm run qr` o `$env:HOST="0.0.0.0"; npm start` (la clave sale en la consola).

El código de las fuentes está en `shared/providers/` y lo comparten la app móvil y el PC. `npm test` ejecuta sus pruebas (`TONEA_LIVE=1 npm test` añade una consulta real a Internet Archive).

## Uso desde el móvil

Doble clic en **Iniciar Tonea telefono.cmd** (o `$env:HOST="0.0.0.0"; npm start`) y abre `http://IP-DEL-PC:3000/?t=CLAVE` en la misma red Wi-Fi. La app de escritorio muestra ese enlace con su QR en *Cuenta → Usar desde el teléfono*.

**Clave de acceso:** cuando `HOST` no es localhost, todo lo que llegue desde otro dispositivo exige una clave (`TONEA_TOKEN` en `.env`, o una generada y guardada en `data/token.txt`). La primera visita con `?t=CLAVE` guarda una cookie y ya no hace falta repetirla. Desde el propio PC no se pide. Lo que llega por un túnel o un proxy (aunque entre por 127.0.0.1) se reconoce por sus cabeceras y también pide la clave. En la Wi-Fi sigue siendo HTTP sin cifrar: úsalo solo en redes de confianza, o entra por el túnel HTTPS. El navegador integrado no está disponible en el móvil.

## Tonea por Internet (HTTPS con Cloudflare)

Doble clic en **Iniciar Tonea internet.cmd** (o `npm run app:internet`). Además de la Wi-Fi, Tonea abre un túnel de Cloudflare y te da una dirección `https://….trycloudflare.com`. En *Cuenta → Usar desde el teléfono* sale con su código QR (que ya lleva la clave de acceso).

- Funciona fuera de casa y con datos móviles, todo cifrado (HTTPS). Tu PC no abre ningún puerto: `cloudflared` sale hacia Cloudflare y las visitas llegan por esa conexión.
- Con HTTPS el teléfono puede **instalar Tonea como app** (menú del navegador → *Instalar app*) y entonces Tonea aparece al pulsar **Compartir** en YouTube.
- La primera vez se descarga `cloudflared` en `bin/` (unos 55 MB). Si Tonea se cierra, el túnel se cierra con ella.
- **Túnel rápido** (sin cuenta, el predeterminado): la dirección cambia cada vez que abres Tonea, así que la app instalada en el teléfono deja de valer y hay que abrir la nueva dirección.
- **Dirección fija** (necesitas una cuenta gratuita de Cloudflare y un dominio propio): en Cloudflare *Zero Trust → Networks → Tunnels* crea un túnel, añade un *Public hostname* (p. ej. `tonea.tudominio.com`) que apunte a `http://localhost:3000` y copia su token. En `.env` pon `CLOUDFLARE_TUNNEL_TOKEN=…` y `TONEA_PUBLIC_URL=https://tonea.tudominio.com`.
- Para que el túnel se abra siempre, también vale `TONEA_TUNNEL=1` en `.env`.

## Seguridad de las cuentas

Pensado para que, si alguien copia la carpeta `data/` (que está dentro de OneDrive) o intenta entrar por Internet, tus cuentas y tus datos no queden expuestos:

- **Clave secreta del PC, fuera de la carpeta del proyecto:** `%LOCALAPPDATA%\Tonea\secret.key` (en Linux/macOS, `~/.config/tonea`). No se sincroniza con OneDrive ni se sube a GitHub. La clave de acceso para el teléfono también vive ahí (`token.txt`, antes en `data/`; se mueve sola).
- **PIN:** se guarda con scrypt (lento a propósito) sobre el PIN mezclado con la clave secreta. Con solo `profiles.json` no se pueden adivinar los PIN probando: falta la clave secreta. Los PIN de antes siguen valiendo y se pasan al formato nuevo la próxima vez que se escriben.
- **Intentos:** cada 5 PIN incorrectos el perfil se bloquea, y cada bloqueo dura el doble (30 s, 1 min, 2 min… hasta 1 hora). Además, 10 fallos en 15 minutos desde un mismo dispositivo lo bloquean 15 minutos, y 20 claves de acceso incorrectas también. Probar todos los PIN llevaría meses.
- **Google:** los tokens de YouTube se guardan cifrados (AES-256-GCM). Las sesiones se guardan como huella, no como la cookie, así que copiar `sessions.json` no sirve para entrar.
- **Navegador:** cookies `HttpOnly` (y `Secure` por HTTPS), cabeceras contra marcos y rastreo (`X-Frame-Options`, `Referrer-Policy`, `nosniff`, HSTS por HTTPS) y bloqueo de peticiones que no vengan de la propia Tonea (otra web no puede borrar archivos ni perfiles en tu nombre).
- **Panel de seguridad** (*Cuenta → Usar desde el teléfono*, solo en el PC): intentos fallidos, bloqueos, dispositivos nuevos y entradas desde fuera, con su dirección IP; aviso de perfiles sin PIN; y dos botones de emergencia: **Cerrar las sesiones de otros dispositivos** y **Cambiar la clave de acceso** (los teléfonos tendrán que volver a escanear el código). El registro completo está en `data/security.log`.
- **Si cambias de PC** copia también `%LOCALAPPDATA%\Tonea`: sin esa carpeta los PIN no se pueden comprobar desde fuera (desde el propio PC sí se puede entrar y volver a ponerlos) y hay que volver a dar el permiso de YouTube.

## Problemas frecuentes

- **Falla una descarga que antes funcionaba:** Tonea intenta actualizar yt-dlp solo; si no basta, `npm run update-ytdlp` (los sitios cambian a menudo).
- **`npm run app` da `Cannot read properties of undefined (reading 'requestSingleInstanceLock')`:** tu terminal tiene `ELECTRON_RUN_AS_NODE` definida. Quítala (`Remove-Item Env:ELECTRON_RUN_AS_NODE`) y vuelve a lanzar.
- **Puerto ocupado:** cambia `PORT` en `.env`.

## Aviso legal

Descarga solo contenido propio, con licencia que lo permita o que el sitio autorice. Descargar de YouTube y de muchos otros sitios incumple sus términos de uso, y las tiendas de apps (Google Play, App Store) no admiten apps que lo hagan. Cada usuario es responsable del uso que haga.
