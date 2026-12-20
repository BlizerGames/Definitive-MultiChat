# Historial de cambios

## v3.6 — Starvios
- **Chat de Starvios:** escribe tu canal (starvios.com/live/nombre) y conecta; mensajes, insignias y canjes, sin iniciar sesión.
- **Actividad de Starvios (opcional):** al iniciar sesión con la cuenta de tu canal, la app avisa de seguidores, subs, starvies y raids (hasta 1 minuto de retraso).
- **Corregido:** pulsar «Conectar» nada más abrir Ajustes podía borrar los canales guardados.

## v3.5 — Alertas renovadas
- **Alertas más claras:** el nombre arriba, el aviso corto (icono + acción · detalles) y el mensaje de la persona debajo, con un color por tipo: subs, regalos, dinero (bits, Super Chat, Kicks), raids, seguidores, rachas y anuncios.
- **Rachas y aniversarios:** meses de suscripción y racha en Twitch, rachas de visionado, primera vez en el chat, insignias de bits, «pasa el regalo» y donaciones benéficas; aniversarios de miembro en YouTube.
- **Regalos masivos en una sola alerta** con los nombres de quienes reciben las subs (Twitch y Kick).
- **Corregido:** con chats muy rápidos el chat dejaba de bajar solo al último mensaje.

## v3.4 — Instagram, X, ventana y actualizaciones
- **Instagram LIVE:** lee los comentarios del directo. La primera vez se abre la web oficial de Instagram para iniciar sesión (con una cuenta distinta a la que emite; la app avisa si es la misma) y después se lee en segundo plano sin vídeo ni imágenes.
- **X (Twitter):** lee el chat de los directos, con `@usuario` o la URL del directo. Inicio de sesión opcional.
- **Botones de minimizar y agrandar** a toda la pantalla en la barra del chat (y restaurar).
- **Aviso de actualización:** al abrir la app, si hay versión nueva, pregunta «Actualizar ahora» o «Más tarde». Ya no se descarga ni se instala nada sin permiso.

## v3.3 — Seguidores y mensaje destacado fijado
- **Aviso de nuevo seguidor** en Kick y TikTok, con el nombre de la persona, como los de subs y donaciones. (Twitch solo lo permite conectando la cuenta.)
- **Mensaje destacado con puntos del canal (Twitch):** se fija arriba del chat (y en OBS) durante 1 minuto y luego desaparece.

## v3.2 — Chat para OBS y siempre encima
- **Chat para OBS:** fuente de navegador en `http://127.0.0.1:4848/chat` (Ajustes → OBS) con ajustes propios, separados del chat principal: transparencia y color del fondo, ancho y alto, tamaño de letra, separación, tipo de letra, posición abajo/arriba, sombra, animación, líneas, insignias, ocultar mensajes tras X segundos, ocultar comandos (!) y mostrar u ocultar eventos. Los cambios se ven en OBS al momento.
- **Siempre encima opcional:** nueva casilla en Ajustes → General → Modo juego y atajo global **Ctrl+Alt+Shift+T**.
- La franja inferior del chat muestra todos los atajos.
- Corregido: al abrir la app se ignoraba el ajuste de modo juego.

## v3.1 — Idiomas y ONLINE/OFFLINE
- **5 idiomas:** español, inglés, francés, italiano y alemán. La app usa el idioma de Windows y se puede cambiar en Ajustes → General → Idioma. El instalador también sale en el idioma de Windows.
- **ONLINE / OFFLINE:** el indicador del chat (antes «EN DIRECTO»/«DEMO») pone ONLINE cuando alguna plataforma conectada tiene un directo abierto y OFFLINE si no. Twitch se comprueba cada 90 s con la API pública de IVR, Kick desde su propia página y YouTube/TikTok al conectarse al chat del directo.
- README principal en inglés, con versión en español.

## v3.0 — Definitive MultiChat
- **Nuevo nombre e icono:** MultiChat Blizer pasa a llamarse Definitive MultiChat. Tus ajustes, canales y posición se conservan solos.
- **Actualizaciones automáticas:** la app busca la última versión al abrirse y cada 6 horas, la descarga en segundo plano y la instala al cerrarla. En Ajustes aparece un aviso con el botón «Reiniciar y actualizar».
- **Descarga directa:** ya no hace falta crear el instalador; se descarga desde GitHub Releases.
- Proyecto reordenado en carpetas (`src/platforms`, `src/ui`, `scripts`, `build`).

## v2.5 — Insignias y tarjeta de usuario
**Insignias:** en Ajustes → General → Insignias eliges si se muestran y cuáles: plataforma, suscriptor/miembro, exclusivas del canal (bits y otras propias del canal) y globales (moderador, VIP, Prime, verificado…). Funciona en Twitch, YouTube y Kick (TikTok no da insignias). Los cambios se aplican al momento, también a los mensajes ya mostrados. Las imágenes de Twitch vienen de la API pública de IVR, sin clave.

**Tarjeta de usuario de Twitch:** pulsa el nombre de alguien de Twitch y se abre su tarjeta dentro del chat: foto, fecha de creación de la cuenta, desde cuándo sigue tu canal, si está suscrito (nivel y meses), seguidores, bio y los mensajes que ha escrito en esta sesión. Se cierra con × o Esc. La tarjeta oficial de Twitch no funciona sin iniciar sesión, así que el botón «Abrir tarjeta oficial en Twitch» la abre en tu navegador, donde ya tienes la sesión; si eres el streamer o moderador, allí ves su historial completo.

## v2.4 — Kick, TikTok y adiós al chat congelado
**Kick:** escribe tu canal (`tucanal` o `kick.com/tucanal`). Mensajes, emotes, subs, regalos de subs, raids y Kicks.
Kick dejó de usar Pusher y ahora usa un servidor propio con un token de invitado que caduca cada 45 minutos. La app abre el chat emergente público de Kick en una ventana oculta (sin vídeo ni sonido) y lee los mensajes que recibe esa página, que renueva el token por sí sola.

**TikTok LIVE:** escribe tu `@usuario`. La app espera sola a que empieces un LIVE. TikTok no ofrece una forma pública de leer el chat, así que se lee su web en una ventana oculta (sin vídeo, imágenes ni sonido). Es la función más frágil: si TikTok cambia su web, puede dejar de funcionar hasta que se actualice la app.

**Chat congelado tras horas de directo (corregido).** Había varias causas:
- **Conexiones "medio abiertas" (Twitch):** tras un corte de red, una suspensión del PC, un cambio de wifi o un router que cierra conexiones inactivas, el socket no daba error ni se cerraba, pero ya no llegaba nada. Ahora la app manda un PING cada minuto y, si Twitch no contesta, abre otra conexión. Antes solo se reconectaba si la conexión se cerraba "bien".
- **Sesión de YouTube colgada o directo reiniciado:** YouTube podía seguir respondiendo sin entregar mensajes, y con `@canal` un directo reiniciado tiene otro ID mientras el chat viejo se queda mudo. Ahora la sesión se renueva sola tras 8 min sin mensajes y cada hora, sin repetir mensajes.
- **Kick y TikTok:** un guardián recarga la página oculta si deja de dar señales, si su conexión se queda sin tráfico o si pasan 20 min sin mensajes.
- **Al reanudar el PC** (suspensión/hibernación) se reconectan todas las plataformas al momento.
- **Reloj del PC atrasado:** un mensaje con hora "del futuro" se quedaba abajo del todo y los nuevos se insertaban por encima, así que parecía que no llegaba nada. Corregido.
- **Scroll:** si subías en el chat, dejaba de seguir los mensajes nuevos sin avisar. Ahora aparece un botón «↓ N mensajes nuevos». Con "ignorar clics" activo, el chat siempre sigue al último mensaje.
- La ventana del chat ya no se ralentiza en segundo plano y se recarga sola si su proceso se cae.

**Otros arreglos:** emotes de Twitch mal colocados cuando había emojis antes en el mensaje · el indicador decía "EN DIRECTO" mientras se reconectaba · Ajustes mostraba "Preparado para conectar" aunque la plataforma ya estuviera conectada · la cabecera decía siempre "DEMO" · el patrón de emotes 7TV se recompilaba en cada mensaje (gasto de CPU con canales con muchos emotes) · un fallo al crear la conexión de Twitch dejaba de reintentar.
El registro de diagnóstico (`diagnostico.log`) cubre ahora todas las plataformas.

## v2.3 — YouTube arreglado
YouTube cambió dónde publica el chat y el método anterior (leer la página del video) dejó de funcionar. Ahora la app lee la página del chat en ventana emergente (`live_chat?v=ID&is_popout=1`), que es la que sigue incluyendo el chat. Funciona igual con `@tucanal` o con el enlace/ID del directo.
Si falla, el estado de Conexiones dice el motivo concreto (cookies, directo terminado, chat desactivado, rechazo HTTP…). El botón **Abrir registro de diagnóstico** abre un archivo con datos técnicos (códigos de respuesta y pasos), nunca mensajes del chat.

## v2.2 — Suscripciones y regalos de Twitch
Cada evento sale en el chat con su nombre y un texto claro:
- `⭐ se ha suscrito al Nivel 1` · `⭐ se ha suscrito con Prime`
- `⭐ ha renovado su suscripción con Prime · 6 meses · racha de 2 meses`
- `🎁 ha regalado una suscripción de Nivel 1 a Fulano` (quién regala y a quién; los anónimos salen como "Alguien anónimo")
- `🎁 va a regalar 5 suscripciones de Nivel 1 a la comunidad`
- `⭐ continúa la suscripción que le regaló Fulano` · `⭐ ha pasado de Prime a una suscripción de pago`
Funciona también con los eventos que ocurren en el canal de tu colaborador en stream compartido. Corrige que antes Prime no se detectaba si Twitch lo enviaba en minúscula.

## v2.1 — Chat compartido de Twitch
Cuando haces stream compartido, junto a cada nombre aparece la **foto de perfil del canal donde se escribió el mensaje**, igual que en el chat original de Twitch. Se activa sola durante una sesión de chat compartido y se puede desactivar en Ajustes → General. Además, las suscripciones y eventos que ocurren en el canal de tu colaborador ahora también se muestran (antes se ignoraban).

Cómo funciona: Twitch marca cada mensaje con el canal de origen (`source-room-id`). Como Twitch exige un token incluso para ver una foto pública, la imagen se obtiene de servicios públicos sin clave (IVR, 7TV y DecAPI), probados en cadena. Si ninguno responde, el chat sigue igual, simplemente sin foto.

## v2.0 — Sin APIs (cambios respecto a v1.2.4)
- **Eliminado:** Client ID / Client Secret de Twitch, credenciales OAuth de Google, pestaña "Claves API" y su atajo.
- **Twitch:** lectura anónima del chat IRC público (solo lectura, sin iniciar sesión).
- **YouTube:** lectura directa del chat público del directo, sin la API oficial (no consume cuota diaria).
- **Se conserva todo lo demás:** apariencia, tamaño, modo juego, bloqueo, ignorar clics (Ctrl+Shift+I), enlaces clicables, emotes de Twitch y 7TV, eventos, posición guardada y reconexión automática.
