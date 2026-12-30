# Sthenos

App web para el gimnasio: asistencia, músculos pendientes, rutinas y progreso. Hasta 5 cuentas, cada una con sus propios datos. Funciona en celular, tableta y computador.

No hay nada que instalar aparte de [Node.js](https://nodejs.org) 20 o superior.

## Abrirla en este equipo

```powershell
npm start
```

Queda en <http://localhost:3000>. Para entrar también desde celulares conectados a la misma wifi:

```powershell
npm run lan
```

La terminal muestra la dirección que hay que abrir en el celular. Windows puede pedir permiso de red la primera vez. Esa conexión es http, sin cifrar: úsala solo en una wifi de confianza.

## Las dos formas de usarla

| | GitHub Pages con Firebase | Servidor propio (`npm start`) |
|---|---|---|
| Dónde viven los datos | En tu proyecto de Firebase, con copia en cada dispositivo | En la carpeta `data/` de este equipo |
| Se entra con | Correo y contraseña | Usuario y contraseña |
| Misma cuenta en varios dispositivos | Sí | Sí, en la misma red |
| Funciona fuera de casa | Sí, y sin conexión tras abrirla una vez | Solo si lo alojas en internet |

Las cuentas de un modo no existen en el otro. Los datos se pueden pasar con la copia de seguridad.

### GitHub Pages con Firebase

La página se publica desde la carpeta `/docs` de la rama `main`. En la consola de Firebase hace falta:

1. **Authentication**: activar «Correo electrónico/contraseña».
2. **Firestore Database**: crear la base en modo de producción.
3. **Firestore Database → Reglas**: pegar el contenido de `firestore.rules` y publicar.

Para usar otro proyecto, cambia `PROJECT` y `API_KEY` en `docs/js/cloud.js`. La clave de API es pública por diseño; lo que protege los datos son las reglas: cada persona solo lee y cambia lo suyo, y hay 5 cupos.

Cuando estén creadas todas las cuentas, conviene desactivar el registro en **Authentication → Configuración → Acciones del usuario**, para que nadie más ocupe un cupo.

### Alojar el servidor en internet

Sirve cualquier servicio que ejecute Node.js y tenga **disco persistente**. Variables: `HOSTED=1` (acepta conexiones externas), `PORT` y `DATA_DIR` (carpeta en el disco persistente). Usa siempre https.
Las primeras 5 personas que entren pueden crear cuenta, así que creen las suyas apenas esté en línea.

## Cómo se calcula

- Un ejercicio vale 1 para su músculo principal y 0,5 para los secundarios. Un músculo cuenta como trabajado ese día al llegar a 1.
- Descanso: 3 días para cuádriceps, isquiotibiales, glúteos y lumbar; 1 para abdomen, oblicuos y antebrazo; 2 para el resto. Se cambia en `docs/js/data.js`.
- Colores del mapa: carmesí si aún necesita descanso, verde si ya lo trabajaste esta semana y se recuperó, oro si falta esta semana.
- La semana va de lunes a domingo. La racha cuenta semanas seguidas cumpliendo la meta.
- «Descuidado»: menos de la mitad del promedio de los músculos principales en 30 días, a partir de 4 sesiones con ejercicios.

- Insignias: se definen en `docs/js/badges.js`. Un «mes» son 4 semanas con la meta cumplida, seguidas o no. La racha de 30 días admite hasta 3 días seguidos de descanso. Lo desbloqueado no se pierde.

Son reglas generales, no una recomendación médica.

## Instalarla como app

- **Android y computador (Chrome o Edge):** toca tu nombre → Ajustes → «Instalar Sthenos».
- **iPhone (Safari):** Compartir → Agregar a inicio.

Lo hacen posible `docs/manifest.webmanifest` y el service worker `docs/sw.js`. Al publicar cambios en los archivos de la app, sube el número de `CACHE` en `sw.js`.

## Administrar cuentas (modo servidor)

Detén el servidor antes de cambiar algo.

```powershell
npm run usuarios
npm run usuarios clave Ana
npm run usuarios borrar Ana
```

## Estructura

- `docs/`: la app (HTML, CSS y JavaScript, sin compilación). `logic.js` tiene los cálculos, `store.js` la sincronización, `cloud.js` la conexión con Firebase y `app.js` las pantallas.
- `firestore.rules`: reglas de seguridad de la base de datos.
- `server/`: servidor y cuentas.
- `test/`: pruebas, con `npm test`.
