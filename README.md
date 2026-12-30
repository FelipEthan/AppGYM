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

| | Servidor (`npm start`) | GitHub Pages |
|---|---|---|
| Dónde viven los datos | En la carpeta `data/` de este equipo | En el navegador de cada celular |
| Misma cuenta en varios dispositivos | Sí | No, cada dispositivo tiene sus cuentas |
| Funciona fuera de casa | Solo si lo alojas en internet | Sí, incluso sin conexión |
| Qué protege la contraseña | El acceso a los datos en el servidor | Solo separa los perfiles: quien maneje el dispositivo podría leer los datos |

GitHub Pages solo entrega archivos, no guarda datos. Por eso ahí cada celular guarda lo suyo.

### Publicar en GitHub Pages

1. Sube este proyecto a un repositorio de GitHub. La carpeta `data/` queda fuera por el `.gitignore`.
2. En el repositorio: **Settings → Pages → Deploy from a branch**, rama `main`, carpeta `/docs`.
3. Abre la dirección que te da GitHub y usa «Agregar a pantalla de inicio» en el celular.

La página es pública, aunque los datos de cada quien no salen de su navegador. Descarga una copia de seguridad de vez en cuando desde tu nombre, arriba a la derecha.

### Alojar el servidor en internet

Sirve cualquier servicio que ejecute Node.js y tenga **disco persistente**. Variables: `HOSTED=1` (acepta conexiones externas), `PORT` y `DATA_DIR` (carpeta en el disco persistente). Usa siempre https.
Las primeras 5 personas que entren pueden crear cuenta, así que creen las suyas apenas esté en línea.

## Cómo se calcula

- Un ejercicio vale 1 para su músculo principal y 0,5 para los secundarios. Un músculo cuenta como trabajado ese día al llegar a 1.
- Descanso: 3 días para cuádriceps, isquiotibiales, glúteos y lumbar; 1 para abdomen, oblicuos y antebrazo; 2 para el resto. Se cambia en `docs/js/data.js`.
- Olvidado: 7 días o más sin trabajarlo.
- La semana va de lunes a domingo. La racha cuenta semanas seguidas cumpliendo la meta.
- «Descuidado»: menos de la mitad del promedio de los músculos principales en 30 días, a partir de 4 sesiones con ejercicios.

Son reglas generales, no una recomendación médica.

## Administrar cuentas (modo servidor)

Detén el servidor antes de cambiar algo.

```powershell
npm run usuarios
npm run usuarios clave Ana
npm run usuarios borrar Ana
```

## Estructura

- `docs/`: la app (HTML, CSS y JavaScript, sin compilación). `logic.js` tiene los cálculos, `store.js` el guardado y `app.js` las pantallas.
- `server/`: servidor y cuentas.
- `test/`: pruebas, con `npm test`.
