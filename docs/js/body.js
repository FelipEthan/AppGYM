// Silueta frontal y trasera. Se dibuja la mitad derecha y se refleja en el eje x = 100.
import { MUSCLES } from './data.js';

const OUTLINE = 'M100 48 L109 48 L110 62 C118 69 131 72 141 77 C152 83 156 97 156 112 C157 130 161 142 164 158 C167 176 169 192 171 206 C175 214 176 226 172 234 C169 240 163 239 161 233 L158 210 C152 192 147 176 143 160 C140 148 138 138 136 127 C135 143 131 156 129 170 C129 182 133 194 136 208 C140 232 139 256 134 282 C132 294 133 302 134 316 C135 342 129 364 125 388 L125 399 C130 405 133 412 129 416 L111 416 C108 408 110 398 109 388 C106 364 104 342 106 318 C107 300 105 280 103 258 L101 220 L100 220 Z';

const FRONT = [
  ['trapecio', 'M110 63 C116 69 124 72 132 75 L112 79 L106 70 Z'],
  ['pecho', 'M102 84 C108 78 121 77 129 82 C134 90 134 102 129 109 C119 117 108 116 102 110 Z'],
  ['hombroAnt', 'M130 79 C136 77 141 79 143 82 C144 92 141 102 137 109 C136 98 135 89 130 79 Z'],
  ['hombroLat', 'M145 82 C152 88 154 99 154 112 C150 116 144 115 139 110 C144 102 146 93 145 82 Z'],
  ['biceps', 'M138 114 C143 119 149 120 154 117 C156 130 158 142 157 151 C152 156 147 155 144 151 C140 140 138 128 138 114 Z'],
  ['antebrazo', 'M145 156 C150 159 156 158 160 155 C164 172 167 190 169 205 L160 208 C154 192 148 176 145 156 Z'],
  ['abdomen', 'M102 117 C108 121 114 120 119 118 C120 140 119 162 114 184 C110 197 105 206 102 208 Z'],
  ['oblicuos', 'M122 117 C127 115 131 111 134 113 C135 135 129 153 127 170 C127 179 129 186 131 192 L117 198 C121 172 123 144 122 117 Z'],
  ['aductores', 'M103 218 L112 209 C115 230 114 252 109 274 C106 262 104 240 103 218 Z'],
  ['cuadriceps', 'M115 206 C121 200 128 197 132 199 C137 232 136 256 131 281 C126 290 116 290 111 282 C112 264 118 238 115 206 Z'],
  ['gemelos', 'M125 302 C132 308 132 328 129 346 C127 360 124 370 122 378 C120 352 120 326 125 302 Z M110 304 C115 322 117 346 114 374 C109 350 107 326 110 304 Z'],
];
const BACK = [
  ['trapecio', 'M102 52 L107 54 C109 66 122 71 134 75 C124 84 113 102 102 130 Z'],
  ['hombroPost', 'M137 77 C147 79 153 88 154 104 L154 112 C146 112 137 103 128 88 C131 84 134 80 137 77 Z'],
  ['espalda', 'M125 91 C129 100 133 106 136 111 C137 136 131 151 127 166 C117 160 108 150 103 135 C112 121 119 105 125 91 Z'],
  ['triceps', 'M139 110 C144 115 150 117 154 116 C156 130 158 142 157 151 C152 156 147 156 144 152 C140 140 138 126 139 110 Z'],
  ['antebrazo', 'M145 156 C150 159 156 158 160 155 C164 172 167 190 169 205 L160 208 C154 192 148 176 145 156 Z'],
  ['lumbar', 'M102 141 C107 153 116 163 126 170 C126 177 127 182 128 187 C118 187 109 190 102 197 Z'],
  ['gluteos', 'M102 201 C109 193 122 190 131 192 C137 204 138 218 135 230 C126 240 110 240 102 232 Z'],
  ['isquios', 'M104 239 C112 244 126 244 135 237 C137 256 135 270 131 286 C126 293 114 293 109 287 C107 272 105 256 104 239 Z'],
  ['gemelos', 'M109 300 C116 294 126 294 131 300 C134 320 131 340 126 357 C122 363 114 363 112 355 C108 336 106 318 109 300 Z'],
];
const ABS = 'M103 137 H118 M103 156 H117 M103 175 H115';

function figure(muscles, label, status, selected, x, detail = '') {
  const half = `<path class="skin" d="${OUTLINE}"/>${muscles.map(([m, d]) =>
    `<path class="muscle st-${status[m].status}${m === selected ? ' on' : ''}" data-act="muscle" data-id="${m}" d="${d}"><title>${MUSCLES[m].name}</title></path>`).join('')}
    <path class="lines" d="${detail}"/>`;
  return `<g transform="translate(${x} 0)">
    <ellipse class="skin" cx="100" cy="30" rx="16" ry="21"/>
    <g>${half}</g><g transform="translate(200 0) scale(-1 1)">${half}</g>
    <text x="100" y="436">${label}</text></g>`;
}

// El mapa es para tocar o pulsar; la lista de músculos de la misma pantalla cubre teclado y lectores de pantalla.
export const bodyMap = (status, selected) => `
  <svg class="body" viewBox="22 4 326 436" aria-hidden="true">
    ${figure(FRONT, 'Frente', status, selected, 0, ABS)}
    ${figure(BACK, 'Espalda', status, selected, 170)}
  </svg>`;
