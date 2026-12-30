import * as L from './logic.js';
import { MUSCLES, MUSCLE_IDS, ZONES, TEMPLATES } from './data.js';
import { auth, normalize, UserData, MAX_USERS, oldProfiles, markMoved, skipProfiles } from './store.js';
import { bodyMap } from './body.js';
import { BADGES, badgeStats, reviewBadges, medal } from './badges.js';

const isCloud = auth.kind === 'cloud';
const $app = document.getElementById('app');
const $sheet = document.getElementById('sheet');
const $party = document.getElementById('party');
const $toast = document.getElementById('toast');

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const cap = (s) => s[0].toUpperCase() + s.slice(1);
const joinNames = (ids) => new Intl.ListFormat('es', { type: 'conjunction' }).format(ids.map((m) => MUSCLES[m].name.toLowerCase()));
const plain = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => b.toString(16).padStart(2, '0')).join('');
const fmt = (d, opts) => new Intl.DateTimeFormat('es', { ...opts, timeZone: 'UTC' }).format(new Date(`${d}T00:00:00Z`));
const longDate = (d) => cap(fmt(d, { weekday: 'long', day: 'numeric', month: 'long' }));
const monthName = (ym) => cap(fmt(`${ym}-01`, { month: 'long', year: 'numeric' }));
const DAYS = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];
const LETTERS = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];
const STATUS = {
  recent: 'Fatigado, en descanso', ready: 'Recuperado y listo', pending: 'Falta esta semana',
};
const TABS = {
  hoy: ['Hoy', 'M4 12h16M8 6v12M16 6v12'],
  cuerpo: ['Cuerpo', 'M12 7a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5ZM5 9h14M12 9v6M12 15l-3 7M12 15l3 7'],
  rutinas: ['Rutinas', 'M9 6h11M9 12h11M9 18h11M3 6l1.5 1.5L7 5M3 12l1.5 1.5L7 11M3 18l1.5 1.5L7 17'],
  progreso: ['Progreso', 'M5 20v-7M12 20V5M19 20v-11'],
};
const icon = (d) => `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
const CHECK = 'M5 12.5l4.5 4.5L19 7.5';

let user = null;
let data = null;
let sheet = null; // { type, ... } de la hoja abierta
let authMode = 'login';
const ui = { tab: 'hoy', month: null, muscle: null, search: '', filter: '', history: 10 };

const S = () => data.state;
const session = (d) => S().sessions[d];

/* ---------- Dibujo ---------- */
// Reemplaza el contenido conservando foco, cursor y desplazamiento.
function paint(root, html) {
  const a = document.activeElement;
  let key = null; let caret = null;
  if (a && root.contains(a)) {
    if (a.id) key = `#${CSS.escape(a.id)}`;
    else if (a.dataset.act) key = `[data-act="${a.dataset.act}"][data-id="${CSS.escape(a.dataset.id ?? '')}"]`;
    if (a.matches('input[type=search], input[type=text]')) caret = a.selectionStart;
  }
  const scroll = root.querySelector('.sheet-body')?.scrollTop;
  root.innerHTML = html;
  if (scroll) root.querySelector('.sheet-body').scrollTop = scroll;
  const el = key && root.querySelector(key);
  if (el) { el.focus({ preventScroll: true }); if (caret !== null) el.setSelectionRange(caret, caret); }
}

function render() {
  if (!user) return paint($app, authView());
  const nav = Object.entries(TABS).map(([id, [label, d]]) =>
    `<button data-act="tab" data-id="${id}" ${ui.tab === id ? 'aria-current="page"' : ''}>${icon(d)}<span>${label}</span></button>`).join('');
  paint($app, `
    <header class="top">
      <span class="brand">Sthenos</span>
      <button class="who" data-act="profile" data-id="" aria-label="Insignias y ajustes de ${esc(user.name)}">${esc(user.name)}<span class="avatar" aria-hidden="true">${esc([...user.name][0].toUpperCase())}</span></button>
    </header>
    <nav class="tabs" aria-label="Secciones">${nav}</nav>
    <main class="view-${ui.tab}">${{ hoy: todayView, cuerpo: bodyView, rutinas: routinesView, progreso: progressView }[ui.tab]()}</main>`);
  if (sheet) renderSheet();
}

function toast(text) {
  // Se vuelve a abrir para quedar siempre por encima de la hoja.
  if ($toast.matches(':popover-open')) $toast.hidePopover();
  $toast.showPopover();
  $toast.textContent = text;
  clearTimeout(toast.t);
  toast.t = setTimeout(() => $toast.hidePopover(), 3500);
}

/* ---------- Entrada ---------- */
function authView() {
  const signup = authMode === 'signup';
  return `<div class="auth">
    <div class="auth-art">${barbell(['L', 'X', 'V'], 4)}</div>
    <h1>Sthenos</h1>
    <p class="lead">Marca que fuiste al gimnasio y mira qué músculos te faltan esta semana.</p>
    <form id="auth-form" class="stack">
      ${signup || !isCloud ? `<label for="name">${isCloud ? 'Nombre' : 'Usuario'}</label>
      <input id="name" name="name" type="text" autocomplete="${isCloud ? 'nickname' : 'username'}" ${isCloud ? '' : 'autocapitalize="none"'} required minlength="2" maxlength="30">` : ''}
      ${isCloud ? `<label for="email">Correo</label>
      <input id="email" name="email" type="email" autocomplete="username" required maxlength="200">` : ''}
      <label for="password">Contraseña</label>
      <input id="password" name="password" type="password" autocomplete="${signup ? 'new-password' : 'current-password'}" required minlength="6" maxlength="200">
      ${signup ? '<p class="hint">Mínimo 6 caracteres.</p>' : ''}
      <p class="error" id="auth-error" role="alert"></p>
      <button class="primary" type="submit">${signup ? 'Crear cuenta' : 'Entrar'}</button>
    </form>
    <button class="link" data-act="auth-mode" data-id="">${signup ? 'Ya tengo cuenta' : 'Crear una cuenta'}</button>
    ${isCloud && !signup ? '<button class="link" data-act="reset-password" data-id="">Olvidé mi contraseña</button>' : ''}
    <p class="hint">${isCloud ? 'Usa la misma cuenta en el celular y en el computador. ' : ''}Caben ${MAX_USERS} cuentas. Cada persona ve solo sus propios datos.</p>
    ${isCloud && oldProfiles('').length ? '<p class="alert">Las cuentas ahora sirven en todos tus dispositivos, por eso hay que crear una nueva con tu correo. Lo que ya registraste en este navegador sigue aquí y lo podrás pasar al entrar.</p>' : ''}
  </div>`;
}

/* ---------- Piezas ---------- */
// Barra de la semana: un disco por cada día asistido y un hueco por cada día que falta para la meta.
function barbell(letters, goal) {
  const slots = Math.max(goal, letters.length);
  const plates = Array.from({ length: slots }, (_, i) => {
    const x = 58 + i * 36;
    return i < letters.length
      ? `<g class="plate"><rect x="${x}" y="6" width="30" height="88" rx="5"/><text x="${x + 15}" y="55">${letters[i]}</text></g>`
      : `<rect class="slot" x="${x + 1}" y="7" width="28" height="86" rx="5"/>`;
  }).join('');
  const width = 58 + slots * 36 + 24;
  return `<svg class="barbell" viewBox="0 0 ${width} 100" style="max-width:${width * 1.15}px" aria-hidden="true">
    <rect class="bar" x="0" y="46" width="${width}" height="8" rx="2"/><rect class="collar" x="42" y="34" width="11" height="32" rx="2"/>${plates}</svg>`;
}

const chip = (m, extra = '') => `<button class="chip" data-act="open-muscle" data-id="${m}">${MUSCLES[m].name}${extra}</button>`;

function missingBlock(now) {
  const status = L.muscleStatus(S(), now);
  const missing = L.missingThisWeek(S(), now, status);
  if (!missing.length) return '<p>Ya entrenaste todos los grupos musculares esta semana.</p>';
  const chips = (ids) => `<div class="chips">${ids.map((m) => chip(m, status[m].weekLight ? ' <small>solo ligero</small>' : '')).join('')}</div>`;
  const main = missing.filter((m) => !MUSCLES[m].minor);
  const minor = missing.filter((m) => MUSCLES[m].minor);
  return `${main.length ? chips(main) : '<p>Los grupos principales ya están. Solo faltan zonas pequeñas.</p>'}
    ${minor.length ? `<h3>Zonas pequeñas</h3>${chips(minor)}` : ''}`;
}

function calendar(ym, now) {
  const days = L.monthDays(ym);
  const cells = [];
  for (let start = L.weekStart(days[0]); start <= days.at(-1); start = L.addDays(start, 7)) {
    for (const d of L.weekDays(start)) {
      if (!d.startsWith(ym)) { cells.push('<span></span>'); continue; }
      const s = session(d);
      const level = !s ? '' : s.done.length ? ' full' : ' some';
      const label = `${longDate(d)}${s ? `, asististe, ${plural(s.done.length, 'ejercicio', 'ejercicios')}` : ''}`;
      cells.push(`<button class="day${level}${d === now ? ' now' : ''}" data-act="day" data-id="${d}" aria-label="${label}" ${d > now ? 'disabled' : ''}>${Number(d.slice(8))}</button>`);
    }
    const n = L.weekCount(S(), start);
    const met = n >= S().goal;
    cells.push(`<span class="week${met ? ' met' : ''}" title="${n} de ${S().goal} días esta semana${met ? ', meta cumplida' : ''}">${n}/${S().goal}${met ? icon(CHECK) : ''}</span>`);
  }
  return `<div class="row between"><h2>${monthName(ym)}</h2><span class="row">
      <button class="icon-btn" data-act="month" data-id="-1" aria-label="Mes anterior">${icon('M15 5l-7 7 7 7')}</button>
      <button class="icon-btn" data-act="month" data-id="1" aria-label="Mes siguiente" ${ym >= now.slice(0, 7) ? 'disabled' : ''}>${icon('M9 5l7 7-7 7')}</button></span></div>
    <div class="cal">${LETTERS.map((l, i) => `<abbr title="${DAYS[i]}">${l}</abbr>`).join('')}<abbr title="Días asistidos en la semana">Sem.</abbr>${cells.join('')}</div>
    <p class="key"><i class="full"></i>Con ejercicios <i class="some"></i>Solo asistencia</p>`;
}

/* ---------- Hoy ---------- */
function todayView() {
  const now = L.today();
  const s = session(now);
  const letters = L.weekDays(now).map((d, i) => (session(d) ? LETTERS[i] : null)).filter(Boolean);
  const left = S().goal - letters.length;
  const streak = L.weekStreaks(S(), now).current;
  const week = left > 0 ? `${left === 1 ? 'Te falta 1 día' : `Te faltan ${left} días`} para tu meta de ${S().goal}.` : `Meta de ${plural(S().goal, 'día', 'días')} cumplida.`;
  return `
    <section class="hero${ui.loading ? ' loading' : ''}">
      ${moveCard()}<h1>${longDate(now)}</h1>
      ${barbell(letters, S().goal)}
      <p><strong>${letters.length} de ${S().goal} esta semana.</strong> ${week}${streak ? ` Llevas ${plural(streak, 'semana seguida', 'semanas seguidas')} cumpliendo.` : ''}</p>
      ${s ? `<button class="checked" data-act="day" data-id="${now}"><span class="tick">${icon(CHECK)}</span>
          <span><strong>Hoy asististe</strong><br>${s.routineName ? `${esc(s.routineName)}, ` : ''}${s.done.length ? plural(s.done.length, 'ejercicio marcado', 'ejercicios marcados') : 'marca lo que hiciste'}</span><span class="go">Editar</span></button>`
        : `<button class="primary huge" data-act="checkin" data-id="">Asistí hoy</button>`}
    </section>
    <section class="card">${suggestion(now, s)}</section>
    <section class="card missing"><h2>Te falta entrenar esta semana</h2>${missingBlock(now)}</section>
    ${installCard()}
    <section class="card cal-card">${calendar(ui.month ?? now.slice(0, 7), now)}</section>`;
}

/* ---------- Instalar ---------- */
let installPrompt = null; // Android y escritorio: el navegador avisa cuando se puede instalar
const isIos = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isInstalled = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const HIDE_INSTALL = 'sthenos:sin-aviso-instalar';
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installPrompt = e; if (data) render(); });
window.addEventListener('appinstalled', () => { installPrompt = null; toast('Sthenos quedó instalada'); if (data) render(); });

const installSteps = () => (installPrompt ? '<button data-act="install" data-id="">Instalar Sthenos</button>'
  : isIos ? '<ol class="steps"><li>Abre esta página en Safari y toca <strong>Compartir</strong> (el cuadro con una flecha hacia arriba).</li><li>Elige <strong>Agregar a inicio</strong>.</li><li>Toca <strong>Agregar</strong> y abre Sthenos desde el ícono.</li></ol>'
    : '<p>Abre el menú del navegador y elige <strong>Instalar app</strong> o <strong>Agregar a pantalla de inicio</strong>.</p>');

function installCard() {
  if (isInstalled() || !(installPrompt || isIos) || localStorage.getItem(HIDE_INSTALL)) return '';
  return `<aside class="card"><h2>Lleva Sthenos en tu pantalla de inicio</h2><p>Se abre como una app, a pantalla completa y sin conexión.</p>
    ${installSteps()}<button class="link" data-act="hide-install" data-id="">Ahora no</button></aside>`;
}

function moveCard() {
  const old = oldProfiles(user.id);
  if (!old.length) return '';
  return `<div class="card"><h2>Hay datos guardados en este navegador</h2>
    <p>Son de la versión anterior. Pásalos a tu cuenta para verlos en todos tus dispositivos.</p>
    <ul class="list">${old.map((p) => `<li><span>${esc(p.name)}<small>${plural(Object.keys(p.state.sessions).length, 'asistencia', 'asistencias')}, ${plural(p.state.routines.length, 'rutina', 'rutinas')}</small></span>
      <button data-act="move-data" data-id="${esc(p.id)}" aria-label="Pasar los datos de ${esc(p.name)} a mi cuenta">Pasar a mi cuenta</button></li>`).join('')}</ul>
    <button class="link" data-act="skip-data" data-id="">No son míos</button></div>`;
}

function suggestion(now, s) {
  const trained = Boolean(s?.done.length);
  const g = L.suggest(S(), trained ? L.addDays(now, 1) : now);
  const when = trained ? 'Mañana' : 'Hoy';
  if (g.rest) return `<h2>${when} toca descansar</h2><p>Casi todo tu cuerpo está en recuperación. Un poco de cardio suave o movilidad va bien.</p>`;
  return `<h2>${when} toca ${ZONES[g.zone].toLowerCase()}</h2>
    <p>${cap(joinNames(g.muscles))} ${g.muscles.length === 1 ? 'es lo que más descanso acumula' : 'son los que más descanso acumulan'}.</p>
    ${g.routine
      ? (trained ? `<p>Tu rutina para eso: <strong>${esc(g.routine.name)}</strong></p>` : `<button data-act="use-routine" data-id="${esc(g.routine.id)}">Usar «${esc(g.routine.name)}»</button>`)
      : S().routines.length ? '<p class="hint">Ninguna de tus rutinas cubre estos músculos ahora.</p>'
        : '<button data-act="tab" data-id="rutinas">Armar mi primera rutina</button>'}`;
}

/* ---------- Cuerpo ---------- */
const lastText = (s) => (s.days === null ? 'Sin entrenar aún' : s.days === 0 ? 'Entrenado hoy' : s.days === 1 ? 'Entrenado ayer' : `Hace ${s.days} días`);

function bodyView() {
  const now = L.today();
  const status = L.muscleStatus(S(), now);
  const m = ui.muscle;
  const s = m && status[m];
  const detail = m ? `
    <h2>${MUSCLES[m].name}</h2>
    <p class="status"><i class="dot st-${s.status}"></i>${STATUS[s.status]}</p>
    <p>${lastText(s)}${s.last ? ` (${fmt(s.last, { day: 'numeric', month: 'long' })})` : ''}. ${s.restLeft ? `Dale ${plural(s.restLeft, 'día', 'días')} más de descanso.` : 'Ya puedes entrenarlo.'}</p>
    <h3>Ejercicios</h3>
    <ul class="plain">${L.allExercises(S()).filter((e) => e.primary === m && !e.archived).map((e) => `<li>${esc(e.name)}</li>`).join('')}</ul>`
    : '<h2>Toca un músculo</h2><p>Verás cuándo lo entrenaste por última vez y qué ejercicios lo trabajan.</p>';
  const groups = ['pending', 'ready', 'recent'].map((k) => {
    const ids = MUSCLE_IDS.filter((x) => status[x].status === k);
    return ids.length ? `<div><h3 class="status"><i class="dot st-${k}"></i>${STATUS[k]}</h3><ul class="muscles">${ids.map((x) =>
      `<li><button data-act="muscle" data-id="${x}" aria-pressed="${x === m}"><span>${MUSCLES[x].name}</span><small>${lastText(status[x])}</small></button></li>`).join('')}</ul></div>` : '';
  }).join('');
  return `<h1>Tu cuerpo hoy</h1>
    <section class="card map">${bodyMap(status, m)}
      <p class="key">${Object.entries(STATUS).map(([k, t]) => `<span><i class="dot st-${k}"></i>${t}</span>`).join('')}</p></section>
    <section class="card detail" id="detail" aria-live="polite">${detail}</section>
    <section class="card groups"><h2>Todos los músculos</h2>${groups}
      <p class="hint">El descanso va de 1 a 3 días según el músculo. Un ejercicio cuenta completo para su músculo principal y la mitad para los secundarios.</p></section>`;
}

/* ---------- Rutinas ---------- */
const primaries = (ids) => {
  const index = L.exerciseIndex(S());
  return [...new Set(ids.map((id) => index.get(id)?.primary).filter((m) => MUSCLES[m]))];
};

function findExercises(search, filter) {
  const q = plain(search.trim());
  return L.allExercises(S()).filter((e) => !e.archived && (!filter || e.primary === filter || e.secondary.includes(filter)) && (!q || plain(e.name).includes(q)));
}
const muscleOptions = (value, first) => `${first ? `<option value="">${first}</option>` : ''}${MUSCLE_IDS.map((m) => `<option value="${m}" ${m === value ? 'selected' : ''}>${MUSCLES[m].name}</option>`).join('')}`;
const finder = (id, search, filter) => `<div class="finder">
    <input id="${id}-search" type="search" placeholder="Buscar ejercicio" aria-label="Buscar ejercicio" value="${esc(search)}" autocomplete="off">
    <select id="${id}-filter" aria-label="Filtrar por músculo">${muscleOptions(filter, 'Todos los músculos')}</select></div>`;
const tags = (e) => `<small>${MUSCLES[e.primary]?.name ?? ''}${e.secondary.length ? `<span class="sec"> + ${e.secondary.filter((m) => MUSCLES[m]).map((m) => MUSCLES[m].name.toLowerCase()).join(', ')}</span>` : ''}</small>`;

function routinesView() {
  const { routines, custom } = S();
  const customIds = new Set(custom.map((c) => c.id));
  const found = findExercises(ui.search, ui.filter);
  return `<div class="row between"><h1>Rutinas</h1><button class="primary" data-act="new-routine" data-id="">Nueva rutina</button></div>
    ${routines.length ? `<section class="routines">${routines.map((r) => `
      <article class="card"><h2>${esc(r.name)}</h2><p>${cap(joinNames(primaries(r.exercises)) || 'sin ejercicios')}</p>
        <div class="row between"><small>${plural(r.exercises.length, 'ejercicio', 'ejercicios')}</small><button data-act="edit-routine" data-id="${esc(r.id)}" aria-label="Editar ${esc(r.name)}">Editar</button></div></article>`).join('')}</section>`
      : `<section class="card"><h2>Empieza con una plantilla</h2><p>Se copia a tus rutinas y la puedes cambiar como quieras.</p>
        <ul class="list">${TEMPLATES.map((t, i) => `<li><span>${t.name}<small>${t.days}</small></span><button data-act="template" data-id="${i}" aria-label="Usar ${t.name}">Usar</button></li>`).join('')}</ul></section>`}
    <section class="card"><div class="row between"><h2>Ejercicios</h2><button data-act="new-exercise" data-id="">Agregar ejercicio</button></div>
      ${finder('cat', ui.search, ui.filter)}
      ${found.length ? `<ul class="list catalog">${found.map((e) => `<li><span>${esc(e.name)}${tags(e)}</span>${customIds.has(e.id) ? `<button data-act="edit-exercise" data-id="${esc(e.id)}" aria-label="Editar ${esc(e.name)}">Editar</button>` : ''}</li>`).join('')}</ul>`
        : '<p>No hay ejercicios con esa búsqueda. Puedes agregar el tuyo.</p>'}</section>`;
}

/* ---------- Progreso ---------- */
const bars = (rows, max, cls = '') => `<ul class="bars ${cls}">${rows.map(({ label, value, flag }) =>
  `<li title="${label}: ${plural(value, 'día', 'días')}"><span>${label}</span><span class="track"><i style="width:${max ? (value / max) * 100 : 0}%"></i></span><b>${value}</b>${flag ? `<em>${flag}</em>` : ''}</li>`).join('')}</ul>`;

function progressView() {
  const now = L.today();
  const dates = L.attended(S()).reverse();
  if (!dates.length) return '<h1>Progreso</h1><section class="card"><h2>Aún no hay nada que medir</h2><p>Cuando marques tu primera asistencia verás aquí tu constancia, el equilibrio entre músculos y tu historial.</p><button class="primary" data-act="tab" data-id="hoy">Ir a Hoy</button></section>';
  const month = L.monthCompliance(S(), now.slice(0, 7), now, L.today(new Date(user.createdAt)));
  const streak = L.weekStreaks(S(), now);
  const week = L.weekdayCounts(S());
  const topDays = Math.max(...week);
  const top = DAYS.filter((_, i) => week[i] === topDays).map((d) => d.toLowerCase());
  const balance = L.muscleBalance(S(), now);
  const rows = MUSCLE_IDS.map((m) => ({ label: MUSCLES[m].name, value: balance.counts[m], flag: balance.neglected.includes(m) ? 'Descuidado' : '' })).sort((a, b) => b.value - a.value);
  const index = L.exerciseIndex(S());
  return `<h1>Progreso</h1>
    <section class="card stats">
      <div><b>${month ? `${month.percent}%` : '—'}</b><span>de cumplimiento este mes${month ? ` (${month.done} de ${month.expected} días)` : ''}</span></div>
      <div><b>${streak.best}</b><span>${streak.best === 1 ? 'semana' : 'semanas'} seguidas cumpliendo, tu mejor racha. Ahora llevas ${streak.current}.</span></div>
      <div><b>${L.bestDayStreak(S())}</b><span>días seguidos asistiendo, tu máximo</span></div>
      <div><b>${dates.length}</b><span>${dates.length === 1 ? 'asistencia' : 'asistencias'} en total</span></div>
    </section>
    <section class="card"><h2>Equilibrio muscular</h2><p>Días en que trabajaste cada músculo en los últimos 30 días.</p>
      ${balance.neglected.length ? `<p class="alert"><strong>Estás dejando de lado:</strong> ${joinNames(balance.neglected)}.</p>` : ''}
      ${balance.sessions ? bars(rows, rows[0].value) : '<p class="hint">Marca ejercicios en tus sesiones para ver este gráfico.</p>'}</section>
    <section class="card"><h2>Días que más vas</h2><p>${top.length > 3 ? 'Vas repartido, sin un día favorito.' : `Sobre todo ${new Intl.ListFormat('es').format(top)}.`}</p>${bars(DAYS.map((label, i) => ({ label, value: week[i] })), topDays)}</section>
    <section class="card"><h2>Historial</h2><ul class="history">${dates.slice(0, ui.history).map((d) => {
      const s = session(d);
      const names = s.done.map((id) => index.get(id)?.name).filter(Boolean);
      return `<li><button data-act="day" data-id="${d}"><strong>${longDate(d)}${d.slice(0, 4) !== now.slice(0, 4) ? ` de ${d.slice(0, 4)}` : ''}</strong>
        <span>${s.routineName ? esc(s.routineName) : names.length ? 'Ejercicios sueltos' : 'Solo asistencia'}</span>${names.length ? `<small>${esc(names.join(', '))}</small>` : ''}</button></li>`;
    }).join('')}</ul>${dates.length > ui.history ? '<button data-act="more-history" data-id="">Ver más</button>' : ''}</section>`;
}

/* ---------- Hojas ---------- */
const sheetFrame = (title, body, foot) => `<div class="sheet-head"><h2 id="sheet-title" tabindex="-1">${title}</h2><button class="icon-btn" data-act="close" data-id="" aria-label="Cerrar">${icon('M6 6l12 12M18 6L6 18')}</button></div>
  <div class="sheet-body">${body}</div>${foot ? `<div class="sheet-foot">${foot}</div>` : ''}`;
const renderSheet = () => paint($sheet, SHEETS[sheet.type]());

function openSheet(next) {
  sheet = next;
  renderSheet();
  if (!$sheet.open) $sheet.showModal();
  $sheet.querySelector('#sheet-title').focus({ preventScroll: true });
}
function closeSheet() {
  $sheet.close();
  sheet = null;
  $sheet.innerHTML = '';
}
// Cierre con Escape o «atrás». El evento llega tarde: si ya se abrió otra hoja, no hay que borrarla.
$sheet.addEventListener('close', () => { if (!$sheet.open) { sheet = null; $sheet.innerHTML = ''; award(); } });
$sheet.addEventListener('click', (e) => { if (e.target === $sheet && !['routine', 'exercise'].includes(sheet.type)) closeSheet(); });

const checkItem = (e, on) => `<li><label class="check"><input type="checkbox" id="ex-${esc(e.id)}" data-check="${esc(e.id)}" ${on ? 'checked' : ''}><span class="box">${icon(CHECK)}</span><span class="txt"><span class="nm">${esc(e.name)}</span>${tags(e)}</span></label></li>`;

const SHEETS = {
  day() {
    const { date } = sheet;
    const s = session(date);
    if (!s) return sheetFrame(longDate(date), '<p>No marcaste asistencia este día.</p>', `<button class="primary" data-act="mark-day" data-id="${date}">Marcar asistencia</button>`);
    const index = L.exerciseIndex(S());
    const routine = S().routines.find((r) => r.id === s.routineId);
    const planned = (routine?.exercises ?? []).filter((id) => index.has(id));
    const extra = s.done.filter((id) => !planned.includes(id) && index.has(id));
    const { search, filter } = sheet;
    const found = search || filter ? findExercises(search, filter).filter((e) => !planned.includes(e.id) && !extra.includes(e.id)) : [];
    const items = (ids) => `<ul class="checks">${ids.map((id) => checkItem(index.get(id), s.done.includes(id))).join('')}</ul>`;
    const doneHere = planned.filter((id) => s.done.includes(id)).length;
    return sheetFrame(longDate(date), `
      <p class="saved">${icon(CHECK)}Asistencia marcada</p>
      ${date === L.today() ? `<details ${s.done.length ? '' : 'open'}><summary>Te falta entrenar esta semana</summary>${missingText(date)}</details>` : ''}
      <h3>¿Qué rutina hiciste?</h3>
      ${S().routines.length ? `<div class="picks" role="group" aria-label="Rutina">${S().routines.map((r) => `<button data-act="pick-routine" data-id="${esc(r.id)}" aria-pressed="${r.id === s.routineId}">${esc(r.name)}</button>`).join('')}
        <button data-act="pick-routine" data-id="" aria-pressed="${!s.routineId}">Ejercicios sueltos</button></div>` : '<p class="hint">Aún no tienes rutinas. Puedes marcar ejercicios sueltos, o armar una en la pestaña Rutinas.</p>'}
      ${planned.length ? `<div class="row between"><h3>${esc(routine.name)}</h3><small>${doneHere} de ${planned.length}</small></div>${items(planned)}
        ${doneHere < planned.length ? '<button data-act="all-done" data-id="">Marcar todos</button>' : ''}` : ''}
      ${extra.length ? `<h3>${planned.length ? 'Otros ejercicios' : 'Ejercicios'}</h3>${items(extra)}` : ''}
      <h3>Agregar un ejercicio suelto</h3>${finder('day', search, filter)}
      ${search || filter ? (found.length ? `<ul class="checks">${found.map((e) => checkItem(e, false)).join('')}</ul>` : '<p class="hint">No hay más ejercicios con esa búsqueda.</p>') : ''}
      <button class="link danger" data-act="unmark" data-id="${date}" data-confirm="Toca otra vez para quitarla">Quitar esta asistencia</button>`,
    '<button class="primary" data-act="finish" data-id="">Terminar</button>');
  },

  routine() {
    const { draft, search, filter, isNew } = sheet;
    const index = L.exerciseIndex(S());
    const ids = draft.exercises.filter((id) => index.has(id));
    const found = findExercises(search, filter).filter((e) => !ids.includes(e.id));
    return sheetFrame(isNew ? 'Nueva rutina' : 'Editar rutina', `
      <div class="stack"><label for="r-name">Nombre</label><input id="r-name" type="text" maxlength="60" placeholder="Día A: pecho y tríceps" value="${esc(draft.name)}">
      <p class="error" role="alert">${sheet.error ?? ''}</p></div>
      <h3>${ids.length ? plural(ids.length, 'ejercicio', 'ejercicios') : 'Aún sin ejercicios'}</h3>
      ${ids.length ? `<p class="hint">Trabaja ${joinNames(primaries(ids))}.</p><ol class="list">${ids.map((id, i) => {
        const n = esc(index.get(id).name);
        return `<li><span>${n}${tags(index.get(id))}</span><span class="row tight">
          <button class="icon-btn" data-act="r-up" data-id="${esc(id)}" aria-label="Subir ${n}" ${i ? '' : 'disabled'}>${icon('M5 15l7-7 7 7')}</button>
          <button class="icon-btn" data-act="r-remove" data-id="${esc(id)}" aria-label="Quitar ${n}">${icon('M6 6l12 12M18 6L6 18')}</button></span></li>`;
      }).join('')}</ol>` : ''}
      <h3>Agregar ejercicios</h3>${finder('r', search, filter)}
      <ul class="list">${found.map((e) => `<li><span>${esc(e.name)}${tags(e)}</span><button data-act="r-add" data-id="${esc(e.id)}" aria-label="Agregar ${esc(e.name)}">Agregar</button></li>`).join('')}</ul>
      ${isNew ? '' : '<button class="link danger" data-act="r-delete" data-id="" data-confirm="Toca otra vez para borrarla">Borrar rutina</button>'}`,
    '<button class="primary" data-act="r-save" data-id="">Guardar rutina</button>');
  },

  exercise() {
    const { draft, isNew } = sheet;
    return sheetFrame(isNew ? 'Nuevo ejercicio' : 'Editar ejercicio', `<div class="stack">
      <label for="e-name">Nombre</label><input id="e-name" type="text" maxlength="60" value="${esc(draft.name)}">
      <label for="e-primary">Músculo principal</label><select id="e-primary">${muscleOptions(draft.primary, 'Elige uno')}</select>
      <fieldset><legend>Músculos secundarios (opcional)</legend><div class="chips">${MUSCLE_IDS.filter((m) => m !== draft.primary).map((m) =>
        `<label class="chip pick"><input type="checkbox" id="sec-${m}" data-sec="${m}" ${draft.secondary.includes(m) ? 'checked' : ''}>${MUSCLES[m].name}</label>`).join('')}</div></fieldset>
      <p class="error" role="alert">${sheet.error ?? ''}</p></div>
      ${isNew ? '' : '<button class="link danger" data-act="e-delete" data-id="" data-confirm="Toca otra vez para borrarlo">Borrar ejercicio</button><p class="hint">Tu historial lo conserva.</p>'}`,
    '<button class="primary" data-act="e-save" data-id="">Guardar ejercicio</button>');
  },

  profile() {
    const stats = badgeStats(S());
    const got = BADGES.filter((b) => S().badges[b.id]);
    const next = BADGES.filter((b) => !S().badges[b.id]).sort((a, b) => stats[b.stat] / b.target - stats[a.stat] / a.target)[0];
    const have = (b) => Math.min(stats[b.stat], b.target);
    return sheetFrame(esc(user.name), `${profileTabs('profile')}
      <p><strong>${got.length} de ${BADGES.length} insignias.</strong> ${next ? `La más cercana es ${next.name}: ${have(next)} de ${next.target}.` : 'Las tienes todas.'}</p>
      <ul class="badges">${BADGES.map((b) => {
        const date = S().badges[b.id];
        return `<li class="${date ? '' : 'locked'}">${medal(b, Boolean(date))}<strong>${b.name}</strong><small>${b.text}</small>
          ${date ? `<span class="when">${fmt(date, { day: 'numeric', month: 'short', year: 'numeric' })}</span>`
            : `<span class="meter"><i style="width:${(have(b) / b.target) * 100}%"></i></span><small>${have(b)} de ${b.target}</small>`}</li>`;
      }).join('')}</ul>
      <p class="hint">Madrugador y Nocturno cuentan la hora en que marcas la asistencia, desde esta versión.</p>`);
  },

  settings() {
    return sheetFrame(esc(user.name), `${profileTabs('settings')}
      <div class="stack"><label for="goal">Meta semanal</label><select id="goal">${[1, 2, 3, 4, 5, 6, 7].map((n) => `<option value="${n}" ${n === S().goal ? 'selected' : ''}>${plural(n, 'día', 'días')} de 7</option>`).join('')}</select></div>
      ${isInstalled() ? '' : `<h3>Instalar en este dispositivo</h3>${installSteps()}`}
      <h3>Copia de seguridad</h3>
      <p>${isCloud ? 'Tus datos se guardan en la nube. También puedes descargarlos en un archivo o recuperar una copia anterior.' : 'Descarga tus datos en un archivo o recupera una copia anterior.'}</p>
      <div class="row"><button data-act="export" data-id="">Descargar copia</button><label class="btn" for="import">Recuperar copia</label><input id="import" class="sr" type="file" accept="application/json,.json"></div>
      ${sheet.incoming ? `<p class="alert">La copia tiene ${plural(Object.keys(sheet.incoming.sessions).length, 'asistencia', 'asistencias')} y ${plural(sheet.incoming.routines.length, 'rutina', 'rutinas')}. Va a reemplazar todo lo que tienes ahora.</p><button data-act="import-ok" data-id="">Reemplazar mis datos</button>` : ''}
      <h3>Sesión</h3><button data-act="logout" data-id="">Cerrar sesión</button>
      <details><summary>Borrar mi cuenta</summary><form id="delete-form" class="stack"><p>Se borran tu cuenta, tu historial y tus rutinas. No se puede deshacer.</p>
        <label for="del-pass">Tu contraseña</label><input id="del-pass" type="password" autocomplete="current-password" required><p class="error" id="del-error" role="alert"></p>
        <button class="danger" type="submit">Borrar para siempre</button></form></details>`);
  },
};

const profileTabs = (current) => `<div class="picks two" role="group" aria-label="Sección">${[['profile', 'Insignias'], ['settings', 'Ajustes']].map(([id, label]) =>
  `<button data-act="${id}" data-id="tab" aria-pressed="${id === current}">${label}</button>`).join('')}</div>`;

function missingText(date) {
  const missing = L.missingThisWeek(S(), date).filter((m) => !MUSCLES[m].minor);
  return `<p>${missing.length ? `${cap(joinNames(missing))}.` : 'Nada, ya cubriste los grupos principales.'}</p>`;
}

/* ---------- Acciones ---------- */
const openDay = (date) => openSheet({ type: 'day', date, search: '', filter: '' });
const blank = () => ({ routineId: null, routineName: null, done: [] });

function mark(date, routineId) {
  const r = S().routines.find((x) => x.id === routineId);
  const isNew = !session(date);
  const now = new Date();
  const at = date === L.today(now) ? now.toTimeString().slice(0, 5) : null;
  data.update((s) => {
    s.sessions[date] ??= { ...blank(), ...(at && { at }) };
    if (r) Object.assign(s.sessions[date], { routineId: r.id, routineName: r.name });
  });
  openDay(date);
  if (isNew) cheer(date);
}

/* ---------- Celebraciones ---------- */
let partyTimer;
function party(html, kind) {
  $party.className = kind;
  $party.innerHTML = html;
  if (!$party.open) $party.showModal();
}
$party.addEventListener('click', (e) => { if ($party.className === 'cheer' || e.target === $party) $party.close(); });
$party.addEventListener('close', () => { clearTimeout(partyTimer); $party.innerHTML = ''; });

const sparks = (n) => `<span class="sparks" aria-hidden="true">${Array.from({ length: n }, (_, i) => `<i style="--a:${(360 / n) * i}deg;--d:${(i % 3) * 60}ms"></i>`).join('')}</span>`;

// Al marcar asistencia: una barra con los discos de la semana sube como en una repetición.
function cheer(date) {
  const n = L.weekCount(S(), date);
  const goal = S().goal;
  const side = (dir) => Array.from({ length: Math.min(n, 5) }, (_, i) => {
    const h = 88 - i * 9;
    return `<rect class="disc${i === Math.min(n, 5) - 1 ? ' last' : ''}" x="${dir < 0 ? 84 - i * 17 - 15 : 216 + i * 17}" y="${50 - h / 2}" width="15" height="${h}" rx="4" style="--from:${dir * 60}px"/>`;
  }).join('');
  party(`<div class="stage">${sparks(14)}<svg class="lift" viewBox="0 0 300 100" aria-hidden="true"><rect class="bar" x="0" y="47" width="300" height="6" rx="3"/>${side(-1)}${side(1)}</svg></div>
    <h2 id="party-title">¡Bien hecho, sigue así!</h2>
    <p>${n >= goal ? 'Cumpliste tu meta de la semana.' : `Llevas ${n} de ${goal} esta semana.`}</p>`, 'cheer');
  navigator.vibrate?.(60);
  partyTimer = setTimeout(() => $party.close(), 2400);
}

// Revisa las insignias cuando no hay nada abierto encima: al cerrar una hoja y al entrar.
function award() {
  if (!data || sheet || $party.open) return;
  const now = L.today();
  const { won, undone } = reviewBadges(S(), now);
  if (!won.length && !undone.length) return;
  const ids = won.map((b) => b.id);
  data.update((s) => {
    for (const id of ids) s.badges[id] ??= now;
    for (const id of undone) delete s.badges[id];
  });
  if (!won.length) return;
  const one = won.length === 1;
  party(`<div class="stage">${sparks(20)}<div class="medals n${Math.min(won.length, 4)}">${won.map((b, i) => `<div class="spin" style="--i:${i}">${medal(b)}</div>`).join('')}</div></div>
    <p class="over">${one ? 'Insignia desbloqueada' : `${won.length} insignias desbloqueadas`}</p>
    <h2 id="party-title" tabindex="-1">${one ? won[0].name : new Intl.ListFormat('es').format(won.map((b) => b.name))}</h2>
    ${one ? `<p>${won[0].text}. ¡Hecho!</p>` : ''}
    <button class="primary" data-act="party-close" data-id="">Seguir</button>
    <button class="link" data-act="party-badges" data-id="">Ver mis insignias</button>`, 'award');
  navigator.vibrate?.([60, 80, 120]);
}
const setDone = (date, ids, on) => data.update((s) => {
  const x = (s.sessions[date] ??= blank());
  x.done = on ? [...new Set([...x.done, ...ids])] : x.done.filter((id) => !ids.includes(id));
});
const upsert = (key, item) => data.update((s) => {
  const i = s[key].findIndex((x) => x.id === item.id);
  if (i < 0) s[key].push(item); else s[key][i] = item;
});
function sheetError(text, focusId) {
  sheet.error = text;
  renderSheet();
  document.getElementById(focusId).focus();
}

const ACTIONS = {
  tab(id) { ui.tab = id; render(); window.scrollTo(0, 0); },
  month(n) { ui.month = L.addMonths(ui.month ?? L.today().slice(0, 7), Number(n)); render(); },
  checkin() { mark(L.today()); },
  'use-routine'(id) { mark(L.today(), id); },
  'mark-day'(date) { mark(date); },
  day: openDay,
  muscle(id) {
    ui.muscle = id;
    render();
    if (matchMedia('(max-width: 859px)').matches) document.getElementById('detail').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'nearest' });
  },
  'open-muscle'(id) { ui.tab = 'cuerpo'; ACTIONS.muscle(id); },
  'more-history'() { ui.history += 20; render(); },
  close: closeSheet,

  'pick-routine'(id) {
    const r = S().routines.find((x) => x.id === id);
    const { date } = sheet;
    data.update((s) => Object.assign((s.sessions[date] ??= blank()), { routineId: r?.id ?? null, routineName: r?.name ?? null }));
  },
  'all-done'() {
    const r = S().routines.find((x) => x.id === session(sheet.date).routineId);
    const index = L.exerciseIndex(S());
    setDone(sheet.date, r.exercises.filter((id) => index.has(id)), true);
  },
  unmark(date) { closeSheet(); data.update((s) => { delete s.sessions[date]; }); toast('Asistencia quitada'); },
  finish() {
    const n = session(sheet.date).done.length;
    closeSheet();
    ui.loading = true; render(); ui.loading = false;
    toast(n ? `Listo, ${plural(n, 'ejercicio marcado', 'ejercicios marcados')}` : 'Asistencia marcada');
  },

  template(i) {
    const add = TEMPLATES[i].routines.map((r) => ({ id: newId(), name: r.name, exercises: [...r.exercises] }));
    data.update((s) => { s.routines.push(...structuredClone(add)); });
    toast('Rutinas agregadas');
  },
  'new-routine'() { openSheet({ type: 'routine', isNew: true, search: '', filter: '', draft: { id: newId(), name: '', exercises: [] } }); },
  'edit-routine'(id) { openSheet({ type: 'routine', search: '', filter: '', draft: structuredClone(S().routines.find((r) => r.id === id)) }); },
  'r-add'(id) { sheet.draft.exercises.push(id); renderSheet(); },
  'r-remove'(id) { sheet.draft.exercises = sheet.draft.exercises.filter((x) => x !== id); renderSheet(); },
  'r-up'(id) {
    const e = sheet.draft.exercises; const i = e.indexOf(id);
    if (i > 0) [e[i - 1], e[i]] = [e[i], e[i - 1]];
    renderSheet();
  },
  'r-save'() {
    const d = sheet.draft;
    d.name = d.name.trim();
    if (!d.name) return sheetError('Ponle un nombre a la rutina.', 'r-name');
    if (!d.exercises.length) return sheetError('Agrega al menos un ejercicio.', 'r-search');
    closeSheet(); upsert('routines', d); toast('Rutina guardada');
  },
  'r-delete'() {
    const { id } = sheet.draft;
    closeSheet(); data.update((s) => { s.routines = s.routines.filter((r) => r.id !== id); }); toast('Rutina borrada');
  },

  'new-exercise'() { openSheet({ type: 'exercise', isNew: true, draft: { id: newId(), name: '', primary: ui.filter, secondary: [], archived: false } }); },
  'edit-exercise'(id) { openSheet({ type: 'exercise', draft: structuredClone(S().custom.find((c) => c.id === id)) }); },
  'e-save'() {
    const d = sheet.draft;
    d.name = d.name.trim();
    if (!d.name) return sheetError('Ponle un nombre al ejercicio.', 'e-name');
    if (!d.primary) return sheetError('Elige el músculo principal.', 'e-primary');
    d.secondary = d.secondary.filter((m) => m !== d.primary);
    closeSheet(); upsert('custom', d); toast('Ejercicio guardado');
  },
  'e-delete'() {
    const { id } = sheet.draft;
    closeSheet();
    data.update((s) => {
      const c = s.custom.find((x) => x.id === id);
      if (c) c.archived = true;
      for (const r of s.routines) r.exercises = r.exercises.filter((x) => x !== id);
    });
    toast('Ejercicio borrado');
  },

  profile() { openSheet({ type: 'profile' }); },
  settings() { openSheet({ type: 'settings' }); },
  'party-close'() { $party.close(); },
  'party-badges'() { $party.close(); openSheet({ type: 'profile' }); },
  async install() {
    const p = installPrompt;
    installPrompt = null;
    await p.prompt();
    render();
  },
  'hide-install'() { localStorage.setItem(HIDE_INSTALL, '1'); render(); toast('La opción sigue en tu perfil, en Ajustes'); },
  export() {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(S(), null, 1)], { type: 'application/json' }));
    a.download = `sthenos-${L.today()}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  },
  'import-ok'() {
    const { incoming } = sheet;
    closeSheet(); data.update((s) => Object.assign(s, structuredClone(incoming))); toast('Copia recuperada');
  },
  async logout() {
    await data.flush();
    if (data.dirty) return toast('Hay cambios sin guardar. Espera a tener conexión para salir.');
    await auth.logout();
    leave('', true);
  },
  'auth-mode'() { authMode = authMode === 'login' ? 'signup' : 'login'; render(); document.querySelector('#auth-form input').focus(); },
  async 'reset-password'() {
    const email = document.getElementById('email');
    if (!email.value.trim() || !email.checkValidity()) {
      document.getElementById('auth-error').textContent = 'Escribe tu correo y vuelve a tocar «Olvidé mi contraseña».';
      return email.focus();
    }
    await auth.resetPassword(email.value);
    toast('Si ese correo tiene cuenta, te llegará un enlace. Revisa también el spam.');
  },
  'move-data'(id) {
    const old = oldProfiles(user.id).find((p) => p.id === id).state;
    data.update((s) => {
      if (!Object.keys(s.sessions).length) s.goal = old.goal;
      for (const [d, x] of Object.entries(old.sessions)) {
        const mine = s.sessions[d];
        s.sessions[d] = mine ? { ...(mine.routineId ? mine : x), done: [...new Set([...mine.done, ...x.done])] } : x;
      }
      for (const k of ['routines', 'custom']) s[k].push(...old[k].filter((x) => !s[k].some((y) => y.id === x.id)));
    });
    markMoved(id);
    render();
    toast('Datos pasados a tu cuenta');
    award();
  },
  'skip-data'() { skipProfiles(user.id, oldProfiles(user.id).map((p) => p.id)); render(); },
};

document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-act]');
  if (!b || b.disabled) return;
  if (b.dataset.confirm && !b.dataset.armed) {
    const label = b.textContent;
    b.dataset.armed = '1';
    b.textContent = b.dataset.confirm;
    setTimeout(() => { delete b.dataset.armed; b.textContent = label; }, 4000);
    return;
  }
  Promise.resolve(ACTIONS[b.dataset.act](b.dataset.id)).catch((err) => toast(err.message));
});

document.addEventListener('input', ({ target: t }) => {
  if (t.id === 'cat-search') { ui.search = t.value; render(); }
  else if (t.id === 'day-search' || t.id === 'r-search') { sheet.search = t.value; renderSheet(); }
  else if (t.id === 'r-name' || t.id === 'e-name') sheet.draft.name = t.value;
});

document.addEventListener('change', async ({ target: t }) => {
  if (t.dataset.check) setDone(sheet.date, [t.dataset.check], t.checked);
  else if (t.dataset.sec) sheet.draft.secondary = t.checked ? [...sheet.draft.secondary, t.dataset.sec] : sheet.draft.secondary.filter((m) => m !== t.dataset.sec);
  else if (t.id === 'cat-filter') { ui.filter = t.value; render(); }
  else if (t.id === 'day-filter' || t.id === 'r-filter') { sheet.filter = t.value; renderSheet(); }
  else if (t.id === 'e-primary') { sheet.draft.primary = t.value; renderSheet(); }
  else if (t.id === 'goal') { const n = Number(t.value); data.update((s) => { s.goal = n; }); }
  else if (t.id === 'import' && t.files[0]) {
    try {
      const raw = JSON.parse(await t.files[0].text());
      if (!raw?.sessions || !raw?.routines) throw new Error();
      sheet.incoming = normalize(raw);
      renderSheet();
    } catch { toast('Ese archivo no es una copia de Sthenos.'); }
  }
});

document.addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = e.target;
  const button = f.querySelector('[type=submit]');
  button.disabled = true;
  try {
    if (f.id === 'auth-form') enter(await auth[authMode === 'signup' ? 'register' : 'login'](Object.fromEntries(new FormData(f))));
    else if (f.id === 'delete-form') { await auth.remove(user.id, f.elements['del-pass'].value); leave('Cuenta borrada', true); }
  } catch (err) {
    f.querySelector('.error').textContent = err.message;
  } finally { button.disabled = false; }
});

/* ---------- Arranque ---------- */
function leave(message, forget = false) {
  data?.stop({ forget });
  user = data = null;
  if ($sheet.open) closeSheet();
  if ($party.open) $party.close();
  Object.assign(ui, { tab: 'hoy', month: null, muscle: null, search: '', filter: '', history: 10 });
  authMode = 'login';
  render();
  if (message) toast(message);
}

const failed = (e) => paint($app, `<div class="auth"><h1>Sthenos</h1><p class="lead">${esc(e.message)}</p><button class="primary" id="retry">Reintentar</button></div>`);

async function enter(u) {
  const d = new UserData(u.id, {
    onChange: () => { if (data === d) render(); },
    onError: (e) => { if (data === d) leave(e.message); },
    onPending: (on, e) => {
      if (on && !d.warned) toast(e.status ? e.message : isCloud ? 'Sin conexión. Quedó en este dispositivo y se sincronizará sola.' : 'Sin conexión. Se guardará cuando vuelva; no cierres la app.');
      else if (!on && d.warned) toast('Cambios guardados');
      d.warned = on;
    },
  });
  try { await d.load(); } catch (e) {
    d.stop();
    if (e.status === 401) return leave(e.message);
    return failed(e);
  }
  data = d; user = u;
  render();
  // Espera a ponerse al día, para no celebrar de nuevo lo que ya se ganó en otro dispositivo.
  await d.busy;
  award();
}

async function start() {
  try {
    const u = await auth.me();
    if (u) await enter(u); else render();
  } catch (e) { failed(e); }
}
$app.addEventListener('click', (e) => { if (e.target.id === 'retry') start(); });

// Al volver a la app: refresca el día y trae cambios hechos en otro dispositivo.
document.addEventListener('visibilitychange', () => {
  if (document.hidden || !data) return;
  render();
  data.refresh();
});
window.addEventListener('online', () => data?.refresh());
// En la nube los cambios pendientes quedan en el dispositivo; con el servidor propio se perderían al cerrar.
window.addEventListener('beforeunload', (e) => { if (data?.dirty && !auth.cached) e.preventDefault(); });
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
if (isCloud) navigator.storage?.persist?.();

start();
