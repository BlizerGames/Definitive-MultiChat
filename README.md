# MultiChat Blizer v2.5 — sin APIs

Overlay de chat de **Twitch, YouTube, Kick y TikTok** **sin claves API, sin OAuth, sin Google Cloud y sin cuotas**.
Solo escribes tu canal y pulsas Conectar.

## Novedad v2.5 — Insignias y tarjeta de usuario
**Insignias:** en Ajustes → General → Insignias eliges si se muestran y cuáles: plataforma, suscriptor/miembro, exclusivas del canal (bits y otras propias del canal) y globales (moderador, VIP, Prime, verificado…). Funciona en Twitch, YouTube y Kick (TikTok no da insignias). Los cambios se aplican al momento, también a los mensajes ya mostrados. Las imágenes de Twitch vienen de la API pública de IVR, sin clave.

**Tarjeta de usuario de Twitch:** pulsa el nombre de alguien de Twitch y se abre su tarjeta dentro del chat: foto, fecha de creación de la cuenta, desde cuándo sigue tu canal, si está suscrito (nivel y meses), seguidores, bio y los mensajes que ha escrito en esta sesión. Se cierra con × o Esc. La tarjeta oficial de Twitch no funciona sin iniciar sesión, así que el botón «Abrir tarjeta oficial en Twitch» la abre en tu navegador, donde ya tienes la sesión; si eres el streamer o moderador, allí ves su historial completo.

## Novedad v2.4 — Kick, TikTok y adiós al chat congelado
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

## Novedad v2.3 — YouTube arreglado
YouTube cambió dónde publica el chat y el método anterior (leer la página del video) dejó de funcionar. Ahora la app lee la página del chat en ventana emergente (`live_chat?v=ID&is_popout=1`), que es la que sigue incluyendo el chat. Funciona igual con `@tucanal` o con el enlace/ID del directo.
Si falla, el estado de Conexiones dice el motivo concreto (cookies, directo terminado, chat desactivado, rechazo HTTP…). El botón **Abrir registro de diagnóstico** abre un archivo con datos técnicos (códigos de respuesta y pasos), nunca mensajes del chat.

## Novedad v2.2 — Suscripciones y regalos de Twitch
Cada evento sale en el chat con su nombre y un texto claro:
- `⭐ se ha suscrito al Nivel 1` · `⭐ se ha suscrito con Prime`
- `⭐ ha renovado su suscripción con Prime · 6 meses · racha de 2 meses`
- `🎁 ha regalado una suscripción de Nivel 1 a Fulano` (quién regala y a quién; los anónimos salen como "Alguien anónimo")
- `🎁 va a regalar 5 suscripciones de Nivel 1 a la comunidad`
- `⭐ continúa la suscripción que le regaló Fulano` · `⭐ ha pasado de Prime a una suscripción de pago`
Funciona también con los eventos que ocurren en el canal de tu colaborador en stream compartido. Corrige que antes Prime no se detectaba si Twitch lo enviaba en minúscula.

## Novedad v2.1 — Chat compartido de Twitch
Cuando haces stream compartido, junto a cada nombre aparece la **foto de perfil del canal donde se escribió el mensaje**, igual que en el chat original de Twitch. Se activa sola durante una sesión de chat compartido y se puede desactivar en Ajustes → General. Además, las suscripciones y eventos que ocurren en el canal de tu colaborador ahora también se muestran (antes se ignoraban).

Cómo funciona: Twitch marca cada mensaje con el canal de origen (`source-room-id`). Como Twitch exige un token incluso para ver una foto pública, la imagen se obtiene de servicios públicos sin clave (IVR, 7TV y DecAPI), probados en cadena. Si ninguno responde, el chat sigue igual, simplemente sin foto.

## Qué ha cambiado respecto a v1.2.4
- **Eliminado:** Client ID / Client Secret de Twitch, credenciales OAuth de Google, pestaña "Claves API" y su atajo.
- **Twitch:** lectura anónima del chat IRC público (solo lectura, sin iniciar sesión).
- **YouTube:** lectura directa del chat público del directo, sin la API oficial (no consume cuota diaria).
- **Se conserva todo lo demás:** apariencia, tamaño, modo juego, bloqueo, ignorar clics (Ctrl+Shift+I), enlaces clicables, emotes de Twitch y 7TV, eventos, posición guardada y reconexión automática.

## Uso
1. Abre la app → ⚙ Ajustes → **Conexiones**.
2. **Twitch:** escribe tu canal (`tucanal`, o varios separados por comas) → Conectar.
3. **YouTube:** escribe `@tucanal` (la app espera sola a que empieces directo), o pega la URL del directo / el ID del video → Conectar.
4. **Kick:** escribe tu canal (`tucanal` o `kick.com/tucanal`) → Conectar.
5. **TikTok:** escribe tu `@usuario` (la app espera sola a que empieces un LIVE) → Conectar.
6. La conexión se recuerda: al reiniciar, vuelve a conectarse sola.

## Qué se recibe
| | Twitch | YouTube | Kick | TikTok |
|---|---|---|---|---|
| Mensajes y emotes | ✔ (emotes Twitch + 7TV) | ✔ (incluye emotes personalizados del canal) | ✔ (emotes del canal) | ✔ (texto y emojis) |
| Suscripciones / membresías | ✔ subs, resubs, regalos | ✔ nuevos miembros, regalos de membresía | ✔ subs y regalos de subs | — |
| Raids | ✔ | — | ✔ (hosts) | — |
| Bits / Super Chat / regalos | ✔ bits | ✔ Super Chat y Super Stickers | ✔ Kicks | Regalos, si la web los muestra en el chat |
| Canjes de puntos | Solo los que incluyen mensaje | — | — | — |

**Limitación inevitable sin API (Twitch):** los canjes de puntos sin texto no aparecen, porque Twitch solo los envía a aplicaciones autorizadas. Los que sí aparecen se muestran como "Canjeado: Puntos del canal" (sin API no se conoce el nombre de la recompensa).

## Avisos importantes
- **YouTube es una función no oficial.** Lee el mismo chat público que ve el navegador. Si YouTube cambia su formato interno, puede dejar de funcionar hasta que se actualice la app. Es el precio de no usar la API.
- **7TV** usa su API pública, que tampoco requiere clave. Si 7TV no responde, el chat sigue funcionando sin esos emotes.
- Al actualizar desde v1.2.x, los tokens y secretos antiguos se borran del `settings.json` la primera vez que la app guarda.

## Instalar / ejecutar (Windows 10/11 con Node.js LTS)
- `Abrir_en_modo_desarrollo.bat` — abre la app sin instalar.
- `Crear_Instalador_Windows.bat` — genera `release\MultiChat-Blizer-Setup-2.5.0.exe`.

## Pruebas
`node tests/readers.test.cjs` — valida el parseo de Twitch y YouTube y el comportamiento de ambos lectores con datos simulados.
`node tests/new-features.test.cjs` — valida Kick, TikTok y los guardianes anti-congelación (conexión medio abierta de Twitch, renovación de sesión de YouTube, recarga de páginas colgadas).
