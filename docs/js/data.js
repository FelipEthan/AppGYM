// Músculos y catálogo de ejercicios.
// rest: días de recuperación. zone: con qué se suele entrenar. minor: zonas pequeñas, con menos prioridad al sugerir.
export const ZONES = { empuje: 'Empuje', jalon: 'Jalón', pierna: 'Pierna', centro: 'Zona media' };

export const MUSCLES = {
  pecho: { name: 'Pecho', zone: 'empuje', rest: 2 },
  hombroAnt: { name: 'Hombro anterior', zone: 'empuje', rest: 2 },
  hombroLat: { name: 'Hombro lateral', zone: 'empuje', rest: 2 },
  triceps: { name: 'Tríceps', zone: 'empuje', rest: 2 },
  espalda: { name: 'Espalda', zone: 'jalon', rest: 2 },
  hombroPost: { name: 'Hombro posterior', zone: 'jalon', rest: 2 },
  biceps: { name: 'Bíceps', zone: 'jalon', rest: 2 },
  trapecio: { name: 'Trapecio', zone: 'jalon', rest: 2, minor: true },
  antebrazo: { name: 'Antebrazo', zone: 'jalon', rest: 1, minor: true },
  cuadriceps: { name: 'Cuádriceps', zone: 'pierna', rest: 3 },
  isquios: { name: 'Isquiotibiales', zone: 'pierna', rest: 3 },
  gluteos: { name: 'Glúteos', zone: 'pierna', rest: 3 },
  gemelos: { name: 'Gemelos', zone: 'pierna', rest: 2 },
  aductores: { name: 'Aductores', zone: 'pierna', rest: 2, minor: true },
  abdomen: { name: 'Abdomen', zone: 'centro', rest: 1 },
  oblicuos: { name: 'Oblicuos', zone: 'centro', rest: 1, minor: true },
  lumbar: { name: 'Zona lumbar', zone: 'centro', rest: 3, minor: true },
};
export const MUSCLE_IDS = Object.keys(MUSCLES);

const list = `
press-banca|Press de banca|pecho|triceps,hombroAnt
press-inclinado|Press inclinado con mancuernas|pecho|hombroAnt,triceps
press-pecho-maquina|Press de pecho en máquina|pecho|triceps,hombroAnt
aperturas|Aperturas con mancuernas|pecho|hombroAnt
cruce-poleas|Cruce de poleas|pecho|hombroAnt
flexiones|Flexiones|pecho|triceps,hombroAnt,abdomen
press-militar|Press militar con barra|hombroAnt|triceps,hombroLat
press-hombro-mancuerna|Press de hombro con mancuernas|hombroAnt|triceps,hombroLat
elevacion-frontal|Elevación frontal|hombroAnt|hombroLat
elevacion-lateral|Elevación lateral con mancuernas|hombroLat|trapecio
elevacion-lateral-polea|Elevación lateral en polea|hombroLat|trapecio
remo-menton|Remo al mentón|hombroLat|trapecio,biceps
extension-polea|Extensión de tríceps en polea|triceps|
press-frances|Press francés|triceps|
extension-cabeza|Extensión sobre la cabeza|triceps|
fondos|Fondos en paralelas|triceps|pecho,hombroAnt
press-cerrado|Press de banca cerrado|triceps|pecho,hombroAnt
dominadas|Dominadas|espalda|biceps,antebrazo
jalon-pecho|Jalón al pecho|espalda|biceps
remo-barra|Remo con barra|espalda|biceps,hombroPost,lumbar
remo-mancuerna|Remo con mancuerna|espalda|biceps,hombroPost
remo-polea|Remo sentado en polea|espalda|biceps,trapecio
pullover-polea|Pullover en polea|espalda|triceps
face-pull|Face pull|hombroPost|trapecio
pajaros|Pájaros con mancuernas|hombroPost|trapecio
pec-deck-inverso|Aperturas inversas en máquina|hombroPost|trapecio
curl-barra|Curl con barra|biceps|antebrazo
curl-mancuerna|Curl alterno con mancuernas|biceps|antebrazo
curl-martillo|Curl martillo|biceps|antebrazo
curl-predicador|Curl predicador|biceps|
encogimientos|Encogimientos de hombros|trapecio|antebrazo
paseo-granjero|Paseo del granjero|antebrazo|trapecio,oblicuos
curl-muneca|Curl de muñeca|antebrazo|
sentadilla|Sentadilla con barra|cuadriceps|gluteos,lumbar,aductores
sentadilla-goblet|Sentadilla goblet|cuadriceps|gluteos,aductores
prensa|Prensa de piernas|cuadriceps|gluteos,aductores
extension-cuadriceps|Extensión de cuádriceps|cuadriceps|
zancadas|Zancadas|cuadriceps|gluteos,isquios
bulgara|Sentadilla búlgara|cuadriceps|gluteos,isquios
peso-muerto-rumano|Peso muerto rumano|isquios|gluteos,lumbar
curl-femoral-acostado|Curl femoral acostado|isquios|gemelos
curl-femoral-sentado|Curl femoral sentado|isquios|gemelos
buenos-dias|Buenos días|isquios|lumbar,gluteos
hip-thrust|Hip thrust|gluteos|isquios
puente-gluteo|Puente de glúteo|gluteos|isquios
patada-gluteo|Patada de glúteo en polea|gluteos|isquios
abduccion|Abducción de cadera en máquina|gluteos|
elevacion-talones|Elevación de talones de pie|gemelos|
elevacion-talones-sentado|Elevación de talones sentado|gemelos|
gemelos-prensa|Gemelos en prensa|gemelos|
aduccion|Aducción de cadera en máquina|aductores|
sentadilla-sumo|Sentadilla sumo|aductores|gluteos,cuadriceps
crunch|Crunch abdominal|abdomen|
plancha|Plancha|abdomen|oblicuos,lumbar
elevacion-piernas|Elevación de piernas colgado|abdomen|oblicuos
rueda|Rueda abdominal|abdomen|oblicuos
plancha-lateral|Plancha lateral|oblicuos|abdomen
giro-ruso|Giro ruso|oblicuos|abdomen
lenador|Leñador en polea|oblicuos|abdomen
hiperextensiones|Hiperextensiones|lumbar|gluteos,isquios
peso-muerto|Peso muerto|lumbar|isquios,gluteos,espalda,trapecio
`;
export const CATALOG = list.trim().split('\n').map((line) => {
  const [id, name, primary, secondary] = line.split('|');
  return { id, name, primary, secondary: secondary ? secondary.split(',') : [] };
});

export const TEMPLATES = [
  { name: 'Empuje, jalón y pierna', days: '3 rutinas', routines: [
    { name: 'Empuje: pecho, hombro y tríceps', exercises: ['press-banca', 'press-inclinado', 'press-hombro-mancuerna', 'elevacion-lateral', 'extension-polea'] },
    { name: 'Jalón: espalda y bíceps', exercises: ['jalon-pecho', 'remo-barra', 'face-pull', 'curl-barra', 'curl-martillo'] },
    { name: 'Pierna y abdomen', exercises: ['sentadilla', 'peso-muerto-rumano', 'hip-thrust', 'elevacion-talones', 'plancha'] },
  ] },
  { name: 'Torso y pierna', days: '2 rutinas', routines: [
    { name: 'Torso', exercises: ['press-banca', 'remo-polea', 'press-hombro-mancuerna', 'elevacion-lateral', 'face-pull', 'curl-mancuerna', 'extension-polea'] },
    { name: 'Pierna', exercises: ['prensa', 'curl-femoral-acostado', 'hip-thrust', 'elevacion-talones', 'elevacion-piernas'] },
  ] },
  { name: 'Cuerpo completo', days: '1 rutina', routines: [
    { name: 'Cuerpo completo', exercises: ['sentadilla-goblet', 'press-pecho-maquina', 'jalon-pecho', 'curl-femoral-sentado', 'elevacion-lateral', 'plancha'] },
  ] },
];
