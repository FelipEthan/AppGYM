// Lo que comparten los motores de guardado: errores y claves en localStorage.
export const MAX_USERS = 5;
export class StoreError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

// Prefijo del nombre anterior de la app. No cambiarlo: los datos ya guardados dejarían de verse.
const K = 'carga:';
export const readKey = (key, fallback) => {
  try { return JSON.parse(localStorage.getItem(K + key)) ?? fallback; } catch { return fallback; }
};
export const writeKey = (key, value) => {
  try { localStorage.setItem(K + key, JSON.stringify(value)); } catch { throw new StoreError(507, 'No queda espacio en este navegador.'); }
};
export const dropKey = (key) => localStorage.removeItem(K + key);
