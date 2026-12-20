<p align="center"><img src="build/icon.png" width="128" alt="Definitive MultiChat"></p>
<h1 align="center">Definitive MultiChat</h1>
<p align="center"><a href="README.md">English</a> · <b>Español</b></p>
<p align="center">Chat de <b>Twitch, YouTube, Kick, TikTok, Instagram, X y Starvios</b> en una sola ventana flotante para Windows.<br>Sin claves API, sin cuentas de desarrollador y sin cuotas: escribe tu canal y pulsa Conectar.</p>

https://github.com/user-attachments/assets/d003fe96-78e4-4964-92e5-900bf855257a

<p align="center"><a href="https://github.com/BlizerGames/Definitive-MultiChat/releases/latest"><b>⬇ Descargar la última versión para Windows</b></a></p>

## Instalación
1. Abre la [página de la última versión](https://github.com/BlizerGames/Definitive-MultiChat/releases/latest) y descarga **Definitive-MultiChat-Setup-X.Y.Z.exe**.
2. Ejecútalo. Si Windows muestra «Windows protegió su PC», pulsa **Más información → Ejecutar de todas formas** (la app no tiene firma digital de pago).
3. Se crea un acceso directo en el escritorio y en el menú Inicio.

**Se actualiza sola.** Al abrirse busca la última versión, la descarga en segundo plano y la instala al cerrar la app. No hay que volver a descargar nada.

Si tenías *MultiChat Blizer*, el instalador lo sustituye y conserva tus ajustes.

## Uso
1. Abre la app → ⚙ Ajustes → **Conexiones**.
2. **Twitch:** tu canal (`tucanal`, o varios separados por comas).
3. **YouTube:** `@tucanal` (espera sola a que empieces directo) o la URL / ID del directo.
4. **Kick:** `tucanal` o `kick.com/tucanal`.
5. **TikTok:** tu `@usuario` (espera sola a que empieces un LIVE).
6. **Instagram:** el `@usuario` de la cuenta que hace el directo. La primera vez se abre la web oficial de Instagram para iniciar sesión con **otra cuenta** (Instagram no deja ver tu propio directo con la misma cuenta).
7. **X (Twitter):** tu `@usuario` o la URL del directo (`x.com/i/broadcasts/…`). Iniciar sesión es opcional.
8. La conexión se recuerda y se reconecta sola al abrir la app.

Idiomas: español, inglés, francés, italiano y alemán. Se usa el idioma de Windows; se puede cambiar en Ajustes → General → Idioma.

El indicador de la cabecera pone **ONLINE** cuando alguna plataforma conectada tiene un directo abierto y **OFFLINE** si no.

**OBS:** Ajustes → **OBS** te da una dirección para fuente de navegador (`http://127.0.0.1:4848/chat`) con su propia apariencia (transparencia, tamaño, letra, separación, insignias, ocultar mensajes tras X segundos, ocultar comandos de bots…), independiente de la ventana del chat.

**Eventos:** alertas con un color por tipo (subs, regalos, bits/Super Chat/Kicks, raids, seguidores, rachas); aniversarios de sub y rachas de visionado; regalos masivos en una sola alerta con los nombres; avisos de nuevo seguidor en Kick y TikTok; el mensaje destacado de Twitch (puntos del canal) se queda fijado arriba 1 minuto.

**Atajos:** **Ctrl+Shift+I** ignorar clics · **Ctrl+Alt+Shift+T** siempre encima (activar/desactivar).

Otras funciones: botones de minimizar y agrandar a toda la pantalla, aviso de actualización al abrir la app (actualizar ahora o más tarde), modo juego, bloqueo de posición, emotes de Twitch y 7TV, insignias configurables (Ajustes → General → Insignias) y tarjeta de usuario de Twitch al pulsar un nombre.

## Qué se recibe
| | Twitch | YouTube | Kick | TikTok |
|---|---|---|---|---|
| Mensajes y emotes | ✔ (emotes Twitch + 7TV) | ✔ (incluye emotes personalizados del canal) | ✔ (emotes del canal) | ✔ (texto y emojis) |
| Suscripciones / membresías | ✔ subs, resubs, regalos | ✔ nuevos miembros, regalos de membresía | ✔ subs y regalos de subs | — |
| Raids | ✔ | — | ✔ (hosts) | — |
| Bits / Super Chat / regalos | ✔ bits | ✔ Super Chat y Super Stickers | ✔ Kicks | Regalos, si la web los muestra en el chat |
| Canjes de puntos | Solo los que incluyen mensaje | — | — | — |

Instagram y X: se leen los mensajes del chat del directo.

Starvios: mensajes, insignias y canjes; si inicias sesión (opcional), también seguidores, subs, starvies y raids.

**Limitación sin API (Twitch):** los canjes de puntos sin texto no aparecen, porque Twitch solo los envía a aplicaciones autorizadas.

## Avisos
- **YouTube, Kick, TikTok, Instagram, X y Starvios son funciones no oficiales:** se lee el mismo chat público que ve el navegador. Si cambian su web, pueden dejar de funcionar hasta la siguiente actualización (que llega sola).
- **7TV** e **IVR** son APIs públicas sin clave. Si no responden, el chat sigue funcionando sin esos extras.

Historial completo de cambios: [CHANGELOG.md](CHANGELOG.md).

---

## Para desarrolladores
Requiere Windows 10/11 y [Node.js LTS](https://nodejs.org/).

| Carpeta / archivo | Contenido |
|---|---|
| `src/main.cjs` | Proceso principal: ventanas, ajustes, conexiones y actualizaciones |
| `src/preload.cjs`, `src/webchat-preload.cjs`, `src/hidden-page.cjs` | Puente seguro con la interfaz y lectura de páginas ocultas (Kick, TikTok) |
| `src/platforms/` | Lectores de Twitch, YouTube, Kick y TikTok |
| `src/ui/` | Interfaz del chat y de Ajustes |
| `src/i18n.cjs`, `src/locales.cjs` | Idiomas: el texto en español es la clave y `locales.cjs` guarda la traducción en inglés, francés, italiano y alemán |
| `build/` | Icono de la app (SVG, PNG e ICO) |
| `scripts/` | Atajos para Windows |
| `tests/` | Pruebas (`npm test`) |

- `npm install` y después `npm start` (o `scripts/abrir-en-desarrollo.bat`): abre la app sin instalar.
- `npm test`: pruebas de los lectores y de los guardianes anti-congelación.
- `scripts/crear-instalador.bat`: crea un instalador local en `release/` sin publicarlo.

### Publicar una versión nueva
1. Sube `version` en `package.json` (por ejemplo 3.0.0 → 3.0.1) y añade la entrada en `CHANGELOG.md`.
2. Ejecuta `scripts/publicar-version.bat` (necesita [GitHub CLI](https://cli.github.com/) con la sesión iniciada: `gh auth login`).
3. Se pasan las pruebas, se crea el instalador y se publica en GitHub Releases. Las apps instaladas lo descargan solas.
