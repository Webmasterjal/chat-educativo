const socket = io();

const chat = document.getElementById('chat');
const formulario = document.getElementById('formulario');
const entrada = document.getElementById('entrada');
const totalConectados = document.getElementById('totalConectados');
const listaSalasEl = document.getElementById('listaSalas');
const cabeceraSalas = document.getElementById('cabeceraSalas');
const flechaSalas = document.getElementById('flechaSalas');
const contadorSalas = document.getElementById('contadorSalas');
const formCrearSala = document.getElementById('formCrearSala');
const nombreSalaInput = document.getElementById('nombreSala');
const avisoLimiteSalas = document.getElementById('avisoLimiteSalas');
const pestañasEl = document.getElementById('pestañas');
const btnAdmin = document.getElementById('btnAdmin');
const etiquetaRol = document.getElementById('etiquetaRol');
const panelAdmin = document.getElementById('panelAdmin');
const btnAsignarMod = document.getElementById('btnAsignarMod');
const usuarioResetInput = document.getElementById('usuarioResetInput');
const nuevaContrasenaInput = document.getElementById('nuevaContrasenaInput');
const btnResetPass = document.getElementById('btnResetPass');
const nickModeradorInput = document.getElementById('nickModerador');
const listaUsuariosAdmin = document.getElementById('listaUsuariosAdmin');
const usuarioInput = document.getElementById('usuarioInput');
const contrasenaInput = document.getElementById('contrasenaInput');
const btnRegistrar = document.getElementById('btnRegistrar');
const btnIniciarSesion = document.getElementById('btnIniciarSesion');
const cuentaAnonima = document.getElementById('cuentaAnonima');
const cuentaConectada = document.getElementById('cuentaConectada');
const textoConectadoComo = document.getElementById('textoConectadoComo');
const avisoEscribiendo = document.getElementById('avisoEscribiendo');
const mayorEdadInput = document.getElementById('mayorEdadInput');
const seccionAsignarMod = document.getElementById('seccionAsignarMod');
const seccionCrearMod = document.getElementById('seccionCrearMod');
const usuarioNuevoModInput = document.getElementById('usuarioNuevoModInput');
const contrasenaNuevoModInput = document.getElementById('contrasenaNuevoModInput');
const btnCrearMod = document.getElementById('btnCrearMod');
const listaConectadosSala = document.getElementById('listaConectadosSala');
const contadorConectadosSala = document.getElementById('contadorConectadosSala');
const btnAdjuntar = document.getElementById('btnAdjuntar');
const inputArchivo = document.getElementById('inputArchivo');
const barraPrivado = document.getElementById('barraPrivado');
const barraPrivadoTitulo = document.getElementById('barraPrivadoTitulo');
const btnSilenciarPrivado = document.getElementById('btnSilenciarPrivado');
const btnCerrarPrivado = document.getElementById('btnCerrarPrivado');
const tituloConectados = document.getElementById('tituloConectados');
const cabeceraBaneados = document.getElementById('cabeceraBaneados');
const flechaBaneados = document.getElementById('flechaBaneados');
const listaBaneadosEl = document.getElementById('listaBaneadosEl');


// ================== VENTANAS PROPIAS (en lugar de las de Windows/el navegador) ==================
const dlgFondo = document.getElementById('modalDialogo');
const dlgTitulo = document.getElementById('dialogoTitulo');
const dlgTexto = document.getElementById('dialogoTexto');
const dlgInput = document.getElementById('dialogoInput');
const dlgOk = document.getElementById('dialogoAceptar');
const dlgCancel = document.getElementById('dialogoCancelar');
const dlgCerrar = document.getElementById('dialogoCerrar');
let dlgCola = Promise.resolve();

function dialogo(op) {
  const turno = dlgCola.then(() => new Promise((resolver) => {
    const conInput = !!op.input;
    dlgTitulo.textContent = op.titulo || 'Aviso';
    dlgTexto.textContent = op.texto || '';
    dlgInput.classList.toggle('oculto', !conInput);
    dlgInput.value = '';
    if (conInput) { dlgInput.type = op.input.tipo || 'text'; dlgInput.placeholder = op.input.placeholder || ''; }
    dlgOk.textContent = op.aceptar || 'Aceptar';
    dlgOk.classList.toggle('btn-peligro', !!op.peligro);
    dlgCancel.textContent = op.cancelar || 'Cancelar';
    dlgCancel.classList.toggle('oculto', !op.cancelar);
    dlgFondo.classList.remove('oculto');
    (conInput ? dlgInput : (op.enfocarCancelar && op.cancelar ? dlgCancel : dlgOk)).focus();

    const cerrar = (valor) => {
      dlgFondo.classList.add('oculto');
      dlgOk.removeEventListener('click', ok);
      dlgCancel.removeEventListener('click', cancelar);
      dlgCerrar.removeEventListener('click', cancelar);
      dlgFondo.removeEventListener('mousedown', fondo);
      document.removeEventListener('keydown', teclas, true);
      resolver(valor);
    };
    const ok = () => cerrar(conInput ? dlgInput.value : true);
    const cancelar = () => cerrar(conInput ? null : (op.cancelar ? false : true));
    const fondo = (e) => { if (e.target === dlgFondo) cancelar(); };
    const teclas = (e) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); cancelar(); }
      else if (e.key === 'Enter' && document.activeElement !== dlgCancel && document.activeElement !== dlgCerrar) { e.preventDefault(); e.stopPropagation(); ok(); }
    };
    dlgOk.addEventListener('click', ok);
    dlgCancel.addEventListener('click', cancelar);
    dlgCerrar.addEventListener('click', cancelar);
    dlgFondo.addEventListener('mousedown', fondo);
    document.addEventListener('keydown', teclas, true);
  }));
  dlgCola = turno.catch(() => {});
  return turno;
}
const avisar = (texto, titulo) => dialogo({ titulo: titulo || 'Aviso', texto });
const confirmar = (texto, op) => dialogo({ titulo: (op && op.titulo) || 'Confirmar', texto, cancelar: 'Cancelar', aceptar: (op && op.aceptar) || 'Aceptar', peligro: !!(op && op.peligro) });
const pedirTexto = (texto, op) => dialogo({ titulo: op.titulo, texto, cancelar: 'Cancelar', aceptar: op.aceptar || 'Aceptar', input: { tipo: op.tipo, placeholder: op.placeholder } });

// ================== ICONO DE LA PLAZA (una plaza con fuente) ==================
const ICONO_PLAZA = '<svg class="icono-plaza" viewBox="0 0 48 48" fill="currentColor" fill-rule="evenodd" aria-hidden="true"><path d="M1.5 41.6h45v3H1.5z"/><path d="M24 2l5 10.2H19z"/><path d="M19.8 13.4h8.4v28.2h-8.4zM24 16.6a2.7 2.7 0 0 0-2.7 2.7v3.4h5.4v-3.4a2.7 2.7 0 0 0-2.7-2.7zM24 25a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z"/><path d="M9 28.6l6.2-6.2 6.2 6.2v13H9zM12 31.6h2.6v3.4H12zM16.6 31.6h2.6v3.4h-2.6z"/><path d="M26.6 28.6l6.2-6.2 6.2 6.2v13H26.6zM29.6 31.6h2.6v3.4h-2.6zM34.2 31.6h2.6v3.4h-2.6z"/><circle cx="4.6" cy="30.5" r="4"/><path d="M3.8 33h1.6v8.6H3.8z"/><circle cx="43.4" cy="30.5" r="4"/><path d="M42.6 33h1.6v8.6h-1.6z"/></svg>';

// ================== FOTOS DE PERFIL ==================
const avataresV = {};   // usuarioClave -> versión (solo las aprobadas)
function urlAvatar(nick) {
  const k = String(nick || '').toLowerCase();
  return avataresV[k] ? `/avatar/${encodeURIComponent(k)}?v=${avataresV[k]}` : null;
}
function miniAvatarHTML(nick, registrado) {
  if (registrado === false) return '';
  const u = urlAvatar(nick);
  return u ? `<img class="mini-avatar" src="${u}" alt="" loading="lazy">` : '';
}
socket.on('avatares', (mapa) => {
  Object.keys(avataresV).forEach(k => delete avataresV[k]);
  Object.assign(avataresV, mapa);
  refrescarAvatares();
});
socket.on('avatar', ({ clave, v }) => {
  if (v) avataresV[clave] = v; else delete avataresV[clave];
  refrescarAvatares();
});
function refrescarAvatares() {
  if (typeof renderMensajes === 'function' && document.body.dataset.vista === 'chat') {
    const alFinal = chat.scrollHeight - chat.scrollTop - chat.clientHeight < 40;
    renderMensajes(alFinal ? undefined : chat.scrollTop);
    renderListaConectadosSala();
  }
  if (typeof sincronizarRolUI === 'function') sincronizarRolUI();
}

const usuariosPorSala = {}; // salaId -> array de nicks presentes ahora mismo
// El equipo se reconoce SOLO por este símbolo (lo pone el servidor según el rol; los nombres reservados no se pueden registrar)
const simboloRol = (rol) => (rol === 'admin' ? '👑' : rol === 'moderador' ? '🛡️' : '');
const conSimbolo = (rol, nick) => (simboloRol(rol) ? simboloRol(rol) + ' ' : '') + nick;
const rolesPorSala = {}; // salaId -> { nick: rol } (solo equipo)
const estadosPorSala = {}; // salaId -> { nick: 'ausente' | 'ocupado' }
const TEXTO_ESTADO = { disponible: 'Disponible', ausente: 'Ausente', ocupado: 'No molestar' };
const privados = {}; // canalId -> { conNick, mensajes: [], conectado: true, sinLeer: 0 }
let privadoActivo = null; // canalId del privado que se ve en el centro (o null si se ve una sala)

// ---- Usuarios silenciados/ignorados (se guarda en este navegador) ----
const usuariosIgnorados = new Set(JSON.parse(localStorage.getItem('ignorados') || '[]'));
function guardarIgnorados() {
  localStorage.setItem('ignorados', JSON.stringify(Array.from(usuariosIgnorados)));
}

// ---- Aviso de mensaje privado nuevo: sonido suave + parpadeo del titulo ----
const tituloOriginal = document.title;
let parpadeoInterval = null;

function reproducirSonidoAviso() {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = 880;
    gain.gain.setValueAtTime(0.12, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.35);
  } catch (e) { /* el navegador puede bloquear audio sin interaccion previa */ }
}

// Te han nombrado: doble pitido y, si no estás mirando la pestaña, "🔔 (n)" en su título
let vecesNombrado = 0;
function avisarNombrado() {
  reproducirSonidoAviso();
  setTimeout(reproducirSonidoAviso, 220);
  if (!document.hidden && document.hasFocus()) return;
  vecesNombrado++;
  detenerParpadeoTitulo(true);
  document.title = `🔔 (${vecesNombrado}) Te han nombrado`;
}
window.addEventListener('focus', () => { vecesNombrado = 0; document.title = tituloOriginal; });

function iniciarParpadeoTitulo() {
  if (parpadeoInterval) return;
  let mostrandoAviso = false;
  parpadeoInterval = setInterval(() => {
    document.title = mostrandoAviso ? tituloOriginal : '🔔 Mensaje nuevo';
    mostrandoAviso = !mostrandoAviso;
  }, 1000);
}

function detenerParpadeoTitulo() {
  if (!parpadeoInterval) return;
  clearInterval(parpadeoInterval);
  parpadeoInterval = null;
  document.title = tituloOriginal;
}

window.addEventListener('focus', detenerParpadeoTitulo);
document.addEventListener('visibilitychange', () => { if (!document.hidden) detenerParpadeoTitulo(); });

function avisarMensajePrivadoNuevo() {
  reproducirSonidoAviso();
  if (document.hidden || !document.hasFocus()) iniciarParpadeoTitulo();
}

let miNick = null;
let miRol = 'usuario';
let salasDisponibles = [];
let salasUnidas = new Set();
let salaActiva = null;

// ¿Se está viendo ahora mismo esta sala en el centro? (no si hay un privado abierto)
function salaVisible(id) { return !privadoActivo && id === salaActiva; }

// ---- "Mensajes sin leer": separador en el chat con lo que llegó mientras no estabas mirando ----
let ausente = document.hidden || !document.hasFocus();   // ¿estoy en otra pestaña o en otra ventana?
let secuenciaMsgs = 0;                                    // orden de llegada de los mensajes de esta sesión
const noLeidos = {};                                      // sala o privado -> { desde: nº del primer mensaje sin leer, n, mostrado }
const claveVista = () => privadoActivo || salaActiva;
const enVista = (clave) => !ausente && !!clave && clave === claveVista();
function marcarNoLeido(clave, seq) { if (!noLeidos[clave]) noLeidos[clave] = { desde: seq, n: null, mostrado: false }; }
function crearSeparadorSinLeer(n) {
  const d = document.createElement('div');
  d.className = 'separador-sin-leer';
  d.innerHTML = `<span>${n === 1 ? '1 mensaje sin leer' : n + ' mensajes sin leer'}</span>`;
  return d;
}
// Cuenta lo que hay sin leer (solo mensajes de otras personas) y lo deja fijo mientras estás mirando
function contarNoLeidos(lim, lista) {
  if (lim.n === null) lim.n = lista.filter(m => m._seq >= lim.desde && m.nick !== miNick && m.tipo !== 'sistema' && !usuariosIgnorados.has(m.nick)).length || 1;
  return lim.n;
}
// Lleva el separador a la parte alta de la pantalla la primera vez que se enseña
function situarSeparador(sep, lim) {
  if (!sep || lim.mostrado) return false;
  lim.mostrado = true;
  chat.scrollTop = chat.scrollTop + (sep.getBoundingClientRect().top - chat.getBoundingClientRect().top) - 12;
  return true;
}
function actualizarPresencia() {
  const ahora = document.hidden || !document.hasFocus();
  if (ahora === ausente) return;
  ausente = ahora;
  const clave = claveVista();
  if (ausente) { if (clave) delete noLeidos[clave]; }          // lo que había lo has visto antes de irte
  else if (clave && noLeidos[clave]) renderMensajes();         // al volver, se enseña el separador
}
document.addEventListener('visibilitychange', actualizarPresencia);
window.addEventListener('blur', actualizarPresencia);
window.addEventListener('focus', actualizarPresencia);
const mensajesPorSala = {};
const escribiendoPorSala = {}; // salaId -> Set de nicks escribiendo
const timersEscribiendo = {};  // "salaId:nick" -> timeout id
let miTimerEscribiendo = null;

function escapar(str) {
  const p = document.createElement('p');
  p.textContent = str;
  return p.innerHTML;
}

function resaltarMenciones(texto) {
  const escapado = escapar(texto);
  return escapado.replace(/@([a-zA-Z0-9_.-]{3,20})/g, (coincidencia, nombre) => {
    const esParaMi = miNick && nombre.toLowerCase() === miNick.toLowerCase();
    return `<span class="mencion${esParaMi ? ' mencion-propia' : ''}">@${nombre}</span>`;
  });
}

function contieneMiMencion(texto) {
  if (!miNick || !texto) return false;
  const regex = new RegExp(`@${miNick.replace(/[.*+?^${}()|[\\]\\\\]/g, '\\\\$&')}\\b`, 'i');
  return regex.test(texto);
}

// Paleta de colores para diferenciar nicks. La misma persona siempre
// obtiene el mismo color (se calcula a partir de las letras de su nick),
// asi que se ve igual en la pantalla de todo el mundo.
const PALETA_NICKS = ['#B24C4C', '#4C6FB2', '#7A4CB2', '#3E8E8E', '#B2854C', '#3E8E5C', '#B24C8F', '#5C6BC0', '#2F7DA6', '#A65E2F'];
const PALETA_SALAS = ['#C9622A', '#2F7D6B', '#7A4CB2', '#B23F63', '#2F6EA6', '#8E7A2F', '#4C8F3E', '#A6472F', '#4C6FB2', '#8F3E6B'];

function colorDeSala(id) {
  let hash = 0;
  for (let i = 0; i < id.length; i++) {
    hash = id.charCodeAt(i) + ((hash << 5) - hash);
  }
  return PALETA_SALAS[Math.abs(hash) % PALETA_SALAS.length];
}

function colorDeNick(nick) {
  let hash = 0;
  for (let i = 0; i < nick.length; i++) {
    hash = nick.charCodeAt(i) + ((hash << 5) - hash);
  }
  return PALETA_NICKS[Math.abs(hash) % PALETA_NICKS.length];
}

function esPrivilegiado() {
  return miRol === 'admin' || miRol === 'moderador';
}

function idsAMostrarComoPestañas() {
  // Pestañas = salas en las que estoy (el staff entra automáticamente en todas)
  return Array.from(salasUnidas);
}

const mencionesSinLeer = {}; // salaId -> true si alguien me ha nombrado en una sala que no estoy viendo

function privadoActual() { return privadoActivo ? privados[privadoActivo] : null; }

function activarSala(id) {
  const previa = claveVista();
  if (previa && previa !== id) delete noLeidos[previa];   // lo que dejas atrás ya lo has visto
  delete mencionesSinLeer[id];
  privadoActivo = null;
  salaActiva = id;
  renderTodoElCentro();
  socket.emit('pedirUsuariosDeSala', { salaId: id });
}

function activarPrivado(canalId) {
  if (!privados[canalId]) return;
  const previa = claveVista();
  if (previa && previa !== canalId) delete noLeidos[previa];
  privadoActivo = canalId;
  privados[canalId].sinLeer = 0;
  privados[canalId].nuevo = false;
  renderTodoElCentro();
  cerrarDrawers();
}

function renderTodoElCentro() {
  renderListaSalas();
  renderPestañas();
  renderMensajes();
}

function nombreDeSala(id) {
  const s = salasDisponibles.find(s => s.id === id);
  return s ? ((s.icono ? s.icono + ' ' : '') + s.nombre) : '';
}

function renderPestañas() {
  const ids = idsAMostrarComoPestañas();
  pestañasEl.innerHTML = '';
  if (privadoActivo && !privados[privadoActivo]) privadoActivo = null;
  if (!ids.includes(salaActiva)) salaActiva = ids[0] || null;

  ids.forEach(id => {
    const b = document.createElement('button');
    const color = colorDeSala(id);
    const activa = !privadoActivo && id === salaActiva;
    b.className = 'pestaña pestaña-sala' + (id === salaActiva ? ' actual' : '') + (activa ? ' activa' : '');
    b.style.setProperty('--c', color);
    b.textContent = nombreDeSala(id) || '…';
    if (mencionesSinLeer[id] && !activa) {
      b.classList.add('con-nuevo');
      const n = document.createElement('span');
      n.className = 'pestaña-aviso pestaña-aviso-mencion';
      n.textContent = '@';
      n.title = 'Alguien te ha nombrado';
      b.appendChild(n);
    }
    b.addEventListener('click', () => activarSala(id));
    pestañasEl.appendChild(b);
  });

  // Chats privados: una pestaña por persona, con su nombre
  Object.keys(privados).forEach(canalId => {
    const p = privados[canalId];
    const b = document.createElement('button');
    b.className = 'pestaña pestaña-privada' + (canalId === privadoActivo ? ' activa' : '') + ((p.sinLeer || p.nuevo) ? ' con-nuevo' : '');
    b.style.setProperty('--c', '#0FA3B1');
    b.title = 'Chat privado con ' + p.conNick;
    b.textContent = '🔒 ' + (llamadaEnCurso(canalId) ? '📹 ' : '') + (simboloRol(p.conRol) ? simboloRol(p.conRol) + ' ' : '') + p.conNick + (p.conectado ? '' : ' (desconectado)');
    if (p.sinLeer || p.nuevo) {
      const n = document.createElement('span');
      n.className = 'pestaña-aviso';
      n.textContent = p.sinLeer ? (p.sinLeer > 9 ? '9+' : String(p.sinLeer)) : '•';
      b.appendChild(n);
    }
    b.addEventListener('click', () => activarPrivado(canalId));
    pestañasEl.appendChild(b);
  });

  // En ordenador la barra es solo para privados; las menciones de cada sala se marcan en la lista
  listaSalasEl.querySelectorAll('.item-sala').forEach(d => {
    d.classList.toggle('activa', !privadoActivo && d.dataset.sala === salaActiva);
    d.classList.toggle('con-mencion', !!mencionesSinLeer[d.dataset.sala] && (!!privadoActivo || d.dataset.sala !== salaActiva));
  });
  document.getElementById('btnMenuSalas').classList.toggle('con-mencion', ids.some(id => mencionesSinLeer[id] && (privadoActivo || id !== salaActiva)));
  pestañasEl.classList.toggle('sin-privados', !Object.keys(privados).length);

  renderBarraPrivado();
  actualizarCompositor();
  renderAvisoEscribiendo();
  renderListaConectadosSala();
}

function renderBarraPrivado() {
  const p = privadoActual();
  barraPrivado.classList.toggle('oculto', !p);
  if (!p) { pintarLlamada(); return; }
  barraPrivadoTitulo.textContent = `Chat privado con ${simboloRol(p.conRol) ? simboloRol(p.conRol) + ' ' : ''}${p.conNick}${p.conectado ? '' : ' (se ha desconectado)'}`;
  btnSilenciarPrivado.textContent = usuariosIgnorados.has(p.conNick) ? '🔇 Silenciado' : '🔊 Silenciar';
  pintarLlamada();
}

const SALAS_FIJAS = 2;          // La Plaza y Staff
const MAX_SALAS_CREABLES = 8;   // 10 salas en total contando La Plaza y Staff
function salaActivaPermiteFotos() {
  const sl = salasDisponibles.find(x => x.id === salaActiva);
  return !!sl && !!sl.fotos;
}
function salaActivaPermiteVideos() {
  const sl = salasDisponibles.find(x => x.id === salaActiva);
  return !!sl && !!sl.videos;
}

function actualizarCompositor() {
  const p = privadoActual();
  if (p) {
    entrada.disabled = !p.conectado;
    btnAdjuntar.disabled = !p.conectado;
    btnAdjuntar.classList.remove('oculto'); // en los privados las fotos siguen disponibles
    btnMencion.classList.add('oculto');      // y las menciones @ no tienen sentido en un privado
    entrada.placeholder = p.conectado ? `Mensaje privado para ${p.conNick}...` : 'Esta persona se ha desconectado';
  } else {
    entrada.disabled = !salaActiva;
    btnAdjuntar.disabled = !salaActiva;
    btnAdjuntar.classList.toggle('oculto', !(salaActivaPermiteFotos() || salaActivaPermiteVideos()));
    btnMencion.classList.toggle('oculto', !salaActiva);
    entrada.placeholder = salaActiva ? 'Escribe algo con respeto y buen humor...' : 'Entra en una sala para escribir';
  }
}

function crearBotonSilenciar(nick) {
  const btn = document.createElement('button');
  btn.className = 'btn-reportar';
  btn.textContent = '🔇';
  btn.title = `Silenciar a ${nick}`;
  btn.addEventListener('click', async () => {
    if (await confirmar(`¿Silenciar a ${nick}? No verás sus mensajes (solo lo notas tú). Puedes reactivarlo en el menú › Personas silenciadas.`, { titulo: '🔇 Silenciar', aceptar: 'Silenciar' })) {
      usuariosIgnorados.add(nick);
      guardarIgnorados();
      renderMensajes();
      mostrarToast(`Has silenciado a ${nick}.`);
    }
  });
  return btn;
}

function crearBotonReportar(nickReportado, texto) {
  const btn = document.createElement('button');
  btn.className = 'btn-reportar';
  btn.textContent = '🚩';
  btn.title = 'Reportar este mensaje';
  btn.addEventListener('click', async () => {
    if (await confirmar(`¿Reportar este mensaje de ${nickReportado} a los moderadores?`, { titulo: '🚩 Reportar mensaje', aceptar: 'Reportar' })) {
      socket.emit('reportarMensaje', { salaId: salaActiva, nickReportado, texto });
    }
  });
  return btn;
}

function crearBotonEliminar(mensajeId) {
  const btn = document.createElement('button');
  btn.className = 'btn-reportar btn-eliminar-msg';
  btn.textContent = '🗑';
  btn.title = 'Eliminar este mensaje';
  btn.addEventListener('click', async () => {
    if (await confirmar('¿Eliminar este mensaje? Quedará una marca visible de que se borró.', { titulo: '🗑 Eliminar mensaje', aceptar: 'Eliminar', peligro: true })) {
      socket.emit('eliminarMensaje', { salaId: salaActiva, mensajeId });
    }
  });
  return btn;
}

function renderMensajesPrivadoCentro(p, conservarScrollEn) {
  chat.innerHTML = '';
  if (usuariosIgnorados.has(p.conNick)) {
    chat.innerHTML = '<p class="aviso-silenciado">🔇 Has silenciado a esta persona. Ya no ves sus mensajes.</p>';
    return;
  }
  if (p.mensajes.length === 0) {
    chat.innerHTML = `<p class="aviso-silenciado">Aquí empieza tu conversación privada con ${escapar(p.conNick)}. Nadie más puede verla.<br><br>📹 En este privado puedes hacer una <b>videollamada</b> (con cámara y audio) con el botón de arriba. No empieza hasta que la otra persona acepte y solo existe aquí, entre vosotros dos.</p>`;
    return;
  }
  const lim = enVista(privadoActivo) ? noLeidos[privadoActivo] : null;
  let separador = null;
  p.mensajes.forEach(m => {
    if (lim && !separador && m._seq >= lim.desde) {
      separador = crearSeparadorSinLeer(contarNoLeidos(lim, p.mensajes));
      chat.appendChild(separador);
    }
    const div = document.createElement('div');
    div.className = 'mensaje' + (m.nick === miNick ? ' propio' : '');
    if (m.tipo === 'aviso') {
      div.className = 'sistema';
      div.textContent = m.texto;
      chat.appendChild(div);
      return;
    }
    const esMediaPriv = m.tipo === 'imagen' || m.tipo === 'gif' || m.tipo === 'video';
    const cuerpo = esMediaPriv ? htmlTarjetaMedia(m) : `<div class="texto">${escapar(m.texto)}</div>`;
    div.innerHTML = `<div class="nick" style="color:${colorDeNick(m.nick)}">${(m.nick === p.conNick && simboloRol(p.conRol)) ? simboloRol(p.conRol) + ' ' : ''}${escapar(m.nick)}</div>${cuerpo}<div class="hora">${m.hora}</div>`;
    if (esMediaPriv) enlazarTarjetaMedia(div, m);
    chat.appendChild(div);
  });
  chat.scrollTop = conservarScrollEn !== undefined ? conservarScrollEn : chat.scrollHeight;
  if (lim) situarSeparador(separador, lim);
}

const MEDIA_INFO = {
  imagen: { ico: '📷', nombre: 'Foto', min: 3 },
  gif: { ico: '🎞️', nombre: 'GIF animado', min: 3 },
  video: { ico: '🎬', nombre: 'Vídeo', min: 5 }
};
// Tarjeta "Ver / Ocultar" reutilizable (privados)
function htmlTarjetaMedia(item) {
  const info = MEDIA_INFO[item.tipo];
  if (item.eliminada) return `<p class="imagen-eliminada">🕒 Retirado tras ${info.min} minutos</p>`;
  const abierto = mediaAbierta.has(item.id);
  return `<div class="media-tarjeta"><span class="media-ico" aria-hidden="true">${info.ico}</span><span class="media-info"><b>${info.nombre}</b><small>${formatoPeso(item.bytes)}</small></span><button type="button" class="media-btn">${abierto ? 'Ocultar' : 'Ver'}</button></div><div class="media-hueco"></div>`;
}
function enlazarTarjetaMedia(div, item) {
  if (item.eliminada) return;
  const info = MEDIA_INFO[item.tipo];
  div.querySelector('.media-btn').addEventListener('click', () => {
    if (mediaAbierta.has(item.id)) { mediaAbierta.delete(item.id); descartarVideoCache(item.id); }
    else mediaAbierta.add(item.id);
    renderMensajes();
  });
  if (!mediaAbierta.has(item.id)) return;
  const hueco = div.querySelector('.media-hueco');
  if (item.tipo === 'video') { hueco.appendChild(elementoVideo(item)); return; }
  const im = document.createElement('img');
  im.className = 'imagen-chat';
  im.alt = `${info.nombre} enviado por ${item.nick}`;
  im.onload = () => { if (chat.scrollHeight - chat.scrollTop - chat.clientHeight < im.clientHeight + 200) chat.scrollTop = chat.scrollHeight; };
  im.onerror = () => { hueco.textContent = '🕒 Ya no está disponible'; hueco.className = 'media-hueco imagen-eliminada'; };
  im.src = item.mediaUrl;
  hueco.appendChild(im);
}
const mediaAbierta = new Set(); // mensajes cuyo contenido la persona ha decidido ver
function formatoPeso(b) {
  const n = Number(b) || 0;
  return n >= 1048576 ? (n / 1048576).toFixed(1).replace('.', ',') + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB';
}
// Los videos se reutilizan entre pintados para que no se corte uno que se esté viendo cuando llega otro mensaje
const videosPintados = new Map(); // id -> elemento <video>
function elementoVideo(item) {
  let v = videosPintados.get(item.id);
  if (!v) {
    v = document.createElement('video');
    v.className = 'video-chat';
    v.controls = true;
    v.preload = 'metadata';
    v.playsInline = true;
    v.setAttribute('playsinline', '');
    // Al conocerse su tamaño, si se estaba mirando el final del chat, se vuelve a bajar para que se vea entero
    v.addEventListener('loadedmetadata', () => {
      if (chat.scrollHeight - chat.scrollTop - chat.clientHeight < v.clientHeight + 160) chat.scrollTop = chat.scrollHeight;
    });
    v.src = item.mediaUrl;
    videosPintados.set(item.id, v);
  }
  return v;
}
function descartarVideoCache(id) {
  const v = videosPintados.get(id);
  if (v) { try { v.pause(); } catch (e) { /* nada */ } v.removeAttribute('src'); v.load(); videosPintados.delete(id); }
}

function renderMensajes(conservarScrollEn) {
  const priv = privadoActual();
  if (priv) { limpiarRespuesta(); renderMensajesPrivadoCentro(priv, conservarScrollEn); return; }
  if (respondiendoA && respondiendoA.salaId !== salaActiva) limpiarRespuesta();
  chat.innerHTML = '';
  const lista = mensajesPorSala[salaActiva] || [];
  const lim = enVista(salaActiva) ? noLeidos[salaActiva] : null;
  let separador = null;
  lista.forEach(item => {
    if (lim && !separador && item._seq >= lim.desde && item.tipo !== 'sistema') {
      separador = crearSeparadorSinLeer(contarNoLeidos(lim, lista));
      chat.appendChild(separador);
    }
    const div = document.createElement('div');

    if (item.tipo === 'sistema') {
      div.className = 'sistema';
      div.textContent = item.texto;
      chat.appendChild(div);
      return;
    }

    if (usuariosIgnorados.has(item.nick) && (salaActiva === 'staff' || (item.rol !== 'admin' && item.rol !== 'moderador'))) {
      div.className = 'mensaje mensaje-silenciado';
      div.innerHTML = `<p class="imagen-eliminada">🔇 Mensaje oculto (has silenciado a ${escapar(item.nick)})</p>`;
      chat.appendChild(div);
      return;
    }

    if (item.eliminadoManual) {
      div.className = 'mensaje' + (item.nick === miNick ? ' propio' : '');
      div.innerHTML = `
        <div class="nick" style="color:${colorDeNick(item.nick)}">${miniAvatarHTML(item.nick, item.registrado)}${simboloRol(item.rol) ? simboloRol(item.rol) + ' ' : ''}${escapar(item.nick)}</div>
        <p class="imagen-eliminada">${item.motivoEliminado === 'autor' ? '[Mensaje eliminado por su autor/a]' : item.motivoEliminado === 'neutro' ? '[Mensaje eliminado]' : '[Mensaje eliminado por infringir la norma de respeto]'}</p>
        <div class="hora">${item.hora}</div>
      `;
      chat.appendChild(div);
      return;
    }

    if (item.tipo === 'imagen' || item.tipo === 'gif' || item.tipo === 'video') {
      div.className = 'mensaje' + (item.nick === miNick ? ' propio' : '');
      const info = MEDIA_INFO[item.tipo];
      const abierto = mediaAbierta.has(item.id);
      const cuerpoMedia = item.eliminada
        ? `<p class="imagen-eliminada">🕒 Retirado tras ${info.min} minutos</p>`
        : `<div class="media-tarjeta"><span class="media-ico" aria-hidden="true">${info.ico}</span><span class="media-info"><b>${info.nombre}</b><small>${formatoPeso(item.bytes)}</small></span><button type="button" class="media-btn">${abierto ? 'Ocultar' : 'Ver'}</button></div><div class="media-hueco"></div>`;
      div.innerHTML = `
        <div class="nick" style="color:${colorDeNick(item.nick)}">${miniAvatarHTML(item.nick, item.registrado)}${simboloRol(item.rol) ? simboloRol(item.rol) + ' ' : ''}${escapar(item.nick)}</div>
        ${citaHTML(item)}
        ${cuerpoMedia}
        <div class="hora">${item.hora}</div>
        ${reaccionesHTML(item)}
      `;
      if (!item.eliminada) {
        div.querySelector('.media-btn').addEventListener('click', () => {
          if (mediaAbierta.has(item.id)) { mediaAbierta.delete(item.id); descartarVideoCache(item.id); }
          else mediaAbierta.add(item.id);
          renderMensajes();
        });
        if (abierto) {
          const hueco = div.querySelector('.media-hueco');
          if (item.tipo === 'video') hueco.appendChild(elementoVideo(item));
          else {
            const im = document.createElement('img');
            im.className = 'imagen-chat';
            im.alt = `${info.nombre} enviado por ${item.nick}`;
            im.onload = () => { if (chat.scrollHeight - chat.scrollTop - chat.clientHeight < im.clientHeight + 200) chat.scrollTop = chat.scrollHeight; };
            im.onerror = () => { hueco.textContent = '🕒 Ya no está disponible'; hueco.className = 'media-hueco imagen-eliminada'; };
            im.src = item.mediaUrl;
            hueco.appendChild(im);
          }
        }
      }
      div.dataset.msgId = item.id || '';
      agregarAcciones(div, item, item.tipo === 'video' ? '[vídeo]' : item.tipo === 'gif' ? '[GIF]' : '[imagen]');
    } else {
      div.className = 'mensaje' + (item.nick === miNick ? ' propio' : '') + ((item.nick !== miNick && contieneMiMencion(item.texto)) ? ' mensaje-mencionado' : '');
      div.innerHTML = `
        ${item.accion ? '' : `<div class="nick" style="color:${colorDeNick(item.nick)}">${miniAvatarHTML(item.nick, item.registrado)}${simboloRol(item.rol) ? simboloRol(item.rol) + ' ' : ''}${escapar(item.nick)}</div>`}
        ${citaHTML(item)}
        <div class="texto">${item.accion ? `<em>* <b style="color:${colorDeNick(item.nick)}">${simboloRol(item.rol) ? simboloRol(item.rol) + ' ' : ''}${escapar(item.nick)}</b> ${resaltarMenciones(item.texto)}</em>` : resaltarMenciones(item.texto)}</div>
        <div class="hora">${item.hora}</div>
        ${reaccionesHTML(item)}
      `;
      div.dataset.msgId = item.id || '';
      agregarAcciones(div, item, item.texto);
    }
    chat.appendChild(div);
  });
  chat.scrollTop = conservarScrollEn !== undefined ? conservarScrollEn : chat.scrollHeight;
  if (lim) situarSeparador(separador, lim);
}

function renderAvisoEscribiendo() {
  if (privadoActivo) { avisoEscribiendo.textContent = ''; return; }
  const set = escribiendoPorSala[salaActiva];
  if (!set || set.size === 0) { avisoEscribiendo.textContent = ''; return; }
  const nombres = Array.from(set);
  if (nombres.length === 1) avisoEscribiendo.textContent = `${nombres[0]} está escribiendo...`;
  else if (nombres.length === 2) avisoEscribiendo.textContent = `${nombres[0]} y ${nombres[1]} están escribiendo...`;
  else avisoEscribiendo.textContent = `Varias personas están escribiendo...`;
}

function renderListaConectadosSala() {
  const priv = privadoActual();
  if (tituloConectados) tituloConectados.textContent = priv ? 'En este privado' : 'En esta sala';
  const nicks = priv ? (priv.conectado ? [miNick, priv.conNick] : [miNick]) : (usuariosPorSala[salaActiva] || []);
  contadorConectadosSala.textContent = nicks.length;
  listaConectadosSala.innerHTML = '';
  nicks.forEach(n => {
    const div = document.createElement('div');
    div.className = 'item-conectado';
    const escribiendoAhora = !priv && escribiendoPorSala[salaActiva] && escribiendoPorSala[salaActiva].has(n);
    const bocadillo = escribiendoAhora
      ? '<span class="bocadillo-escribiendo"><span></span><span></span><span></span></span>'
      : '';
    const est = priv ? 'disponible' : ((estadosPorSala[salaActiva] || {})[n] || 'disponible');
    div.title = TEXTO_ESTADO[est];
    div.innerHTML = `<span class="punto-conexion estado-${est}"></span>${miniAvatarHTML(n)}<span style="color:${colorDeNick(n)}">${simboloRol(priv ? (n === priv.conNick ? priv.conRol : '') : (rolesPorSala[salaActiva] || {})[n])}${simboloRol(priv ? (n === priv.conNick ? priv.conRol : '') : (rolesPorSala[salaActiva] || {})[n]) ? ' ' : ''}${escapar(n)}</span>${bocadillo}`;
    if (n !== miNick) {
      div.addEventListener('click', () => socket.emit('abrirPrivado', { nickObjetivo: n }));
    } else {
      div.style.cursor = 'default';
      div.style.opacity = '0.7';
    }
    listaConectadosSala.appendChild(div);
  });
}

function renderListaSalas() {
  // El contador no incluye La Plaza (fija) ni la sala Staff (oculta)
  const salasVisiblesCount = salasDisponibles.filter(s => s.id !== 'staff' && !s.fija).length;
  // Se cuentan también las dos salas fijas (La Plaza y Staff): 2/10 al empezar, 10/10 cuando ya no se pueden crear más
  contadorSalas.textContent = `(${salasVisiblesCount + SALAS_FIJAS}/${MAX_SALAS_CREABLES + SALAS_FIJAS})`;
  // Con 10 salas no se muestra la opción de crear otra (hasta que se elimine alguna)
  const salasLlenas = salasVisiblesCount >= MAX_SALAS_CREABLES;
  formCrearSala.classList.toggle('oculto', salasLlenas);
  setTimeout(actualizarCompositor, 0);
  avisoLimiteSalas.classList.toggle('oculto', !salasLlenas);
  listaSalasEl.innerHTML = '';
  salasDisponibles.forEach(s => {
    const unido = salasUnidas.has(s.id);
    const div = document.createElement('div');
    div.className = 'item-sala' + (s.id === salaActiva && !privadoActivo && unido ? ' activa' : '');
    div.style.setProperty('--c', colorDeSala(s.id));
    div.dataset.sala = s.id;
    if (mencionesSinLeer[s.id] && s.id !== salaActiva) div.classList.add('con-mencion');
    // Solo La Plaza y Staff llevan icono; el resto de salas, solo su nombre. Las marcas 📌📷🎬 ya no se repiten junto al nombre: el estado se ve en los botones.
    const icono = s.fija ? ICONO_PLAZA + ' ' : (s.id === 'staff' && s.icono ? s.icono + ' ' : '');
    div.innerHTML = `
      <span>${icono}${escapar(s.nombre)} <small>(${s.numUsuarios})</small></span>
    `;
    if (unido) {
      const nombreEl = div.querySelector('span');
      nombreEl.style.cursor = 'pointer';
      nombreEl.title = 'Ver esta sala';
      nombreEl.addEventListener('click', () => { activarSala(s.id); cerrarDrawers(); });
    }
    const herr = document.createElement('span');
    herr.className = 'sala-herr';
    if (s.info) {
      const bi = document.createElement('button');
      bi.type = 'button'; bi.className = 'btn-info-sala'; bi.textContent = 'ℹ️'; bi.title = 'Información de la sala';
      bi.addEventListener('click', (e) => { e.stopPropagation(); mostrarInfoSala(s, false); });
      herr.appendChild(bi);
    }
    const crearHerr = (emoji, activa, claseExtra, tituloOn, tituloOff, alPulsar) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = emoji;
      b.className = claseExtra + (activa ? ' activa' : '');
      b.title = activa ? tituloOn : tituloOff;
      b.setAttribute('aria-pressed', activa ? 'true' : 'false');
      b.addEventListener('click', alPulsar);
      herr.appendChild(b);
    };
    if (s.puedeFijar) crearHerr('📌', !!s.permanente, 'btn-fijar-sala', 'Sala fija: pulsa para dejar de fijarla', 'Pulsa para dejar esta sala fija',
      () => socket.emit('fijarSala', { salaId: s.id, fijar: !s.permanente }));
    if (s.puedeFotos) {
      crearHerr('📷', !!s.fotos, 'btn-fotos-sala', 'Fotos y GIFs permitidos: pulsa para quitarlos', 'Pulsa para permitir fotos y GIFs en esta sala',
        () => socket.emit('permitirFotos', { salaId: s.id, permitir: !s.fotos, tipo: 'fotos' }));
      crearHerr('🎬', !!s.videos, 'btn-fotos-sala', 'Vídeos permitidos: pulsa para quitarlos', 'Pulsa para permitir vídeos en esta sala',
        () => socket.emit('permitirFotos', { salaId: s.id, permitir: !s.videos, tipo: 'videos' }));
    }
    if (s.puedeFotos) crearHerr('🐢', !!s.lento, 'btn-fotos-sala', 'Modo lento activado: pulsa para quitarlo', 'Pulsa para activar el modo lento (un mensaje cada 30 segundos)',
      () => socket.emit('modoLentoSala', { salaId: s.id, activar: !s.lento }));
    if (s.puedeCerrar) {
      const btnBorrar = document.createElement('button');
      btnBorrar.type = 'button';
      btnBorrar.textContent = '🗑';
      btnBorrar.className = 'btn-borrar-sala';
      btnBorrar.title = esPrivilegiado() ? 'Eliminar sala' : 'Cerrar tu sala';
      btnBorrar.addEventListener('click', async () => {
        const fija = !!s.permanente;
        const texto = fija ? `La sala "${s.nombre}" está FIJA. Si la eliminas se perderá y habrá que crearla de nuevo desde cero.\n\n¿Seguro que quieres eliminarla definitivamente?` : `¿Cerrar la sala "${s.nombre}"?`;
        if (await confirmar(texto, { titulo: fija ? '📌 Eliminar una sala fija' : 'Cerrar sala', aceptar: fija ? 'Sí, eliminarla' : 'Cerrar sala', peligro: true })) socket.emit('eliminarSala', { salaId: s.id, confirmarFija: fija });
      });
      herr.appendChild(btnBorrar);
    }
    if (herr.children.length) { div.classList.add('con-herr'); div.appendChild(herr); }

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'btn-entrar-sala';
    if (unido) {
      btn.textContent = 'Salir';
      btn.addEventListener('click', () => { socket.emit('salirSala', { salaId: s.id }); if (s.id !== 'staff') delete mensajesPorSala[s.id]; }); // al volver, vacía
    } else {
      btn.textContent = 'Entrar';
      btn.addEventListener('click', () => socket.emit('unirseSala', { salaId: s.id }));
    }
    div.appendChild(btn);

    listaSalasEl.appendChild(div);
  });
}

function agregarSistemaGlobal(texto) {
  // Se añade a la sala activa como aviso, y se guarda tambien en cada sala unida
  const ids = idsAMostrarComoPestañas();
  ids.forEach(id => {
    if (!mensajesPorSala[id]) mensajesPorSala[id] = [];
    mensajesPorSala[id].push({ tipo: 'sistema', texto });
  });
  if (salaActiva) renderMensajes();
}

// ---- Eventos del servidor ----
socket.on('bienvenida', ({ nick, totalConectados: total, salas }) => {
  miNick = nick;
  totalConectados.textContent = total;
  totalConectados.dataset.num = '1';
  salasDisponibles = salas;
  renderListaSalas();
  renderPestañas();
});

socket.on('totalConectados', (n) => {
  totalConectados.textContent = n;
  totalConectados.dataset.num = '1';
});

socket.on('salasActualizadas', (salas) => {
  salasDisponibles = salas;
  renderListaSalas();
  renderPestañas();
});

socket.on('usuariosDeSala', ({ salaId, usuarios, roles, estados }) => {
  usuariosPorSala[salaId] = usuarios;
  rolesPorSala[salaId] = roles || {};
  estadosPorSala[salaId] = estados || {};
  if (salaVisible(salaId)) renderListaConectadosSala();
  else if (privadoActivo) renderListaConectadosSala();
});

// Ultimos 50 mensajes de la sala (todas menos Staff), que llegan al entrar
socket.on('historialSala', ({ salaId, mensajes }) => {
  const previos = mensajes.map(m => ({ ...m, tipo: m.tipo || 'texto', salaId, esHistorial: true }));
  const idsPrevios = new Set(previos.map(m => m.id));
  const actuales = (mensajesPorSala[salaId] || []).filter(m => !(m.id && idsPrevios.has(m.id)) && !(m.tipo === 'sistema' && /^— /.test(m.texto)));
  const aviso = { tipo: 'sistema', texto: '— Mensajes anteriores de esta sala —' };
  const finAviso = { tipo: 'sistema', texto: '— Ahora —' };
  mensajesPorSala[salaId] = [aviso, ...previos, finAviso, ...actuales];
  if (salaVisible(salaId)) renderMensajes();
});

socket.on('historialStaff', (mensajes) => {
  mensajesPorSala['staff'] = mensajes.map(m => ({ ...m, tipo: m.tipo || 'texto', salaId: 'staff' }));
  if (salaVisible('staff')) renderMensajes();
});

socket.on('unido', ({ salaId, auto }) => {
  salasUnidas.add(salaId);
  if (!mensajesPorSala[salaId]) mensajesPorSala[salaId] = [];
  // Entrada automática (La Plaza, Staff, salas nuevas para el staff): no te cambia lo que estás viendo,
  // salvo que no estuvieras viendo ninguna sala
  if (!auto || (!salaActiva && !privadoActivo)) { salaActiva = salaId; if (!auto) privadoActivo = null; }
  renderListaSalas();
  renderPestañas();
  renderMensajes();
  if (!auto) socket.emit('pedirUsuariosDeSala', { salaId });
});

socket.on('salaAbandonada', ({ salaId }) => {
  salasUnidas.delete(salaId);
  if (salaActiva === salaId) salaActiva = null;
  renderTodoElCentro();
});

socket.on('escribiendo', ({ salaId, nick }) => {
  if (!escribiendoPorSala[salaId]) escribiendoPorSala[salaId] = new Set();
  escribiendoPorSala[salaId].add(nick);
  if (salaVisible(salaId)) { renderAvisoEscribiendo(); renderListaConectadosSala(); }

  const clave = `${salaId}:${nick}`;
  clearTimeout(timersEscribiendo[clave]);
  timersEscribiendo[clave] = setTimeout(() => {
    escribiendoPorSala[salaId] && escribiendoPorSala[salaId].delete(nick);
    if (salaVisible(salaId)) { renderAvisoEscribiendo(); renderListaConectadosSala(); }
  }, 3000);
});

socket.on('dejoEscribir', ({ salaId, nick }) => {
  if (escribiendoPorSala[salaId]) escribiendoPorSala[salaId].delete(nick);
  if (salaVisible(salaId)) { renderAvisoEscribiendo(); renderListaConectadosSala(); }
});

socket.on('mensajeSala', (msg) => {
  if (!mensajesPorSala[msg.salaId]) mensajesPorSala[msg.salaId] = [];
  msg._seq = ++secuenciaMsgs;
  if (msg.nick !== miNick && msg.tipo !== 'sistema' && !enVista(msg.salaId)) marcarNoLeido(msg.salaId, msg._seq);
  mensajesPorSala[msg.salaId].push(msg);
  // Mientras se está dentro se pueden repasar los últimos 30 mensajes (Staff conserva su historial)
  if (msg.salaId !== 'staff') {
    const lista = mensajesPorSala[msg.salaId];
    let sobran = lista.filter(m => m.tipo !== 'sistema').length - 30;
    while (sobran > 0 || lista.length > 60) { if (lista.shift().tipo !== 'sistema') sobran--; }
  }
  if (escribiendoPorSala[msg.salaId]) escribiendoPorSala[msg.salaId].delete(msg.nick);
  if (msg.tipo === 'imagen' || msg.tipo === 'gif') {
    setTimeout(() => {
      msg.eliminada = true;
      mediaAbierta.delete(msg.id);
      if (salaVisible(msg.salaId)) renderMensajes();
    }, 3 * 60 * 1000);
  }
  if (msg.tipo === 'video') {
    setTimeout(() => {
      msg.eliminada = true;
      mediaAbierta.delete(msg.id);
      descartarVideoCache(msg.id);
      if (salaVisible(msg.salaId)) renderMensajes();
    }, 5 * 60 * 1000);
  }
  if (msg.nick !== miNick && ((msg.tipo === 'texto' && contieneMiMencion(msg.texto)) || (msg.respuesta && msg.respuesta.nick === miNick))) {
    avisarNombrado();
    if (!salaVisible(msg.salaId)) { mencionesSinLeer[msg.salaId] = true; renderPestañas(); }
  }
  if (salaVisible(msg.salaId)) {
    // Si estás leyendo mensajes antiguos, no te lleva al final de golpe
    const alFinal = chat.scrollHeight - chat.scrollTop - chat.clientHeight < 80;
    renderMensajes((alFinal || msg.nick === miNick) ? undefined : chat.scrollTop);
    renderAvisoEscribiendo();
  }
});

socket.on('mensajeEliminado', ({ salaId, mensajeId, motivo }) => {
  const lista = mensajesPorSala[salaId];
  if (!lista) return;
  const msg = lista.find(m => m.id === mensajeId);
  if (msg) { msg.eliminadoManual = true; msg.motivoEliminado = motivo || 'respeto'; }
  if (salaVisible(salaId)) renderMensajes();
});

socket.on('salaEliminada', ({ salaId }) => {
  delete noLeidos[salaId];
  salasUnidas.delete(salaId);
  delete mensajesPorSala[salaId];
  if (salaActiva === salaId) salaActiva = null;
  renderListaSalas();
  renderPestañas();
});

socket.on('saludoSala', ({ salaId, texto }) => {
  (mensajesPorSala[salaId] = mensajesPorSala[salaId] || []).push({ tipo: 'sistema', texto });
  if (salaId === salaActiva) renderMensajes();
});
socket.on('sistema', ({ texto }) => {
  agregarSistemaGlobal(texto);
  if (esPrivilegiado()) socket.emit('pedirUsuarios');
});

// Si el modo lento frena un mensaje, se devuelve a la caja para no perderlo
socket.on('modoLento', ({ salaId, texto }) => {
  if (salaId === salaActiva && !privadoActual() && !entrada.value) entrada.value = texto;
});
socket.on('error_app', (texto) => avisarError(texto));

socket.on('estasBaneado', ({ adminOnline, modsOnline, motivo, hasta, nivel }) => {
  const fechaFin = hasta ? new Date(hasta).toLocaleString('es-ES', { timeZone: 'Europe/Madrid', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : null;
  const cuando = fechaFin ? `Podrás volver a entrar el ${fechaFin} (hora de España).` : 'Este bloqueo no tiene fecha de fin.';
  const aviso = nivel >= 3 ? '<br>Este es el nivel máximo de bloqueo.' : (nivel > 0 ? '<br>Si vuelve a ocurrir, el siguiente bloqueo será más largo.' : '');
  const textoBoton = adminOnline
    ? 'Contactar con el administrador'
    : modsOnline
      ? 'Contactar con moderación'
      : 'Dejar un mensaje';

  document.body.innerHTML = `
    <div class="pantalla-baneado">
      <div class="pantalla-baneado-caja">
        <h2>🚫 Tu acceso a La Plaza está bloqueado</h2>
        <p>Se ha bloqueado tu acceso por un <strong>mal uso del chat</strong>. Aquí cuidamos la educación, el respeto y el buen humor.</p>
        <p class="motivo-bloqueo"><strong>Motivo:</strong> ${escapar(motivo || 'Uso inadecuado del chat')}<br>${cuando}${aviso}</p>
        <p>Si crees que ha sido un error, puedes dejar un mensaje explicándolo. Quedará guardado y lo revisará el equipo de moderación.</p>
        <textarea id="mensajeApelacion" maxlength="500" placeholder="Escribe aquí tu mensaje..."></textarea>
        <button type="button" id="btnEnviarApelacion">${textoBoton}</button>
        <p id="avisoApelacion" class="aviso-apelacion"></p>
      </div>
    </div>
  `;
  document.getElementById('btnEnviarApelacion').addEventListener('click', async () => {
    const mensaje = document.getElementById('mensajeApelacion').value.trim();
    const aviso = document.getElementById('avisoApelacion');
    if (!mensaje) { aviso.textContent = 'Escribe algo antes de enviar.'; return; }
    try {
      const resp = await fetch('/api/apelar-baneo', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mensaje })
      });
      if (resp.ok) {
        aviso.textContent = '✅ Mensaje enviado. Gracias por tu paciencia.';
        document.getElementById('btnEnviarApelacion').disabled = true;
      } else {
        aviso.textContent = 'No se pudo enviar, inténtalo de nuevo en unos minutos.';
      }
    } catch (e) {
      aviso.textContent = 'No se pudo enviar, inténtalo de nuevo en unos minutos.';
    }
  });
});
socket.on('avisoOk', (texto) => avisar(texto));

socket.on('rolAsignado', ({ rol }) => {
  miRol = rol;
  etiquetaRol.textContent = rol === 'admin' ? '👑 Administrador' : rol === 'moderador' ? '🛡️ Moderador' : '';
  btnAdmin.classList.toggle('oculto', rol !== 'usuario');
  panelAdmin.classList.toggle('oculto', !esPrivilegiado()); document.getElementById('seccionAuto').classList.toggle('oculto', !esPrivilegiado());
  seccionAsignarMod.classList.toggle('oculto', rol !== 'admin');
  seccionCrearMod.classList.toggle('oculto', rol !== 'admin');
  if (esPrivilegiado()) socket.emit('pedirUsuarios');
  renderListaSalas();
  renderPestañas();
});

socket.on('listaBaneados', (baneados) => {
  listaBaneadosEl.innerHTML = '';
  if (baneados.length === 0) {
    listaBaneadosEl.innerHTML = '<p style="font-size:11px;color:var(--tinta-suave)">Nadie bloqueado por ahora.</p>';
    return;
  }
  baneados.forEach(b => {
    const div = document.createElement('div');
    div.className = 'fila-baneado';
    const apelaciones = (b.mensajesApelacion || []).map(m =>
      `<p class="mensaje-apelacion">📨 "${escapar(m.texto)}" <span>(${escapar(m.fecha)})</span></p>`
    ).join('');
    div.innerHTML = `
      <span><strong>${escapar(b.nick)}</strong></span>
      <span class="detalle-baneo">${b.motivo ? escapar(b.motivo) + ' · ' : ''}${b.nivel ? 'nivel ' + b.nivel + ' · ' : ''}${b.hasta ? 'hasta ' + escapar(b.hasta) : 'permanente'}${b.cuenta ? ' · cuenta + IP' : ' · IP'}</span>
      <span class="detalle-baneo">Por ${escapar(b.baneadoPor)} · ${escapar(b.fecha)}</span>
      ${apelaciones}
    `;
    const btn = document.createElement('button');
    btn.textContent = 'Desbanear';
    btn.addEventListener('click', async () => {
      if (await confirmar(`¿Desbloquear a ${b.nick}? Podrá volver a entrar al chat y este bloqueo no contará como reincidencia.`, { titulo: 'Desbloquear', aceptar: 'Desbloquear' })) {
        socket.emit('desbanearIP', { ip: b.ip });
      }
    });
    div.appendChild(btn);
    listaBaneadosEl.appendChild(div);
  });
});

cabeceraBaneados.addEventListener('click', () => {
  listaBaneadosEl.classList.toggle('plegada');
  flechaBaneados.textContent = listaBaneadosEl.classList.contains('plegada') ? '▸' : '▾';
  if (!listaBaneadosEl.classList.contains('plegada')) socket.emit('pedirBaneados');
});

const cabeceraStats = document.getElementById('cabeceraStats');
const flechaStats = document.getElementById('flechaStats');
const panelStats = document.getElementById('panelStats');

cabeceraStats.addEventListener('click', () => {
  panelStats.classList.toggle('plegada');
  flechaStats.textContent = panelStats.classList.contains('plegada') ? '▸' : '▾';
  if (!panelStats.classList.contains('plegada')) socket.emit('pedirEstadisticas');
});

socket.on('estadisticas', (s) => {
  const filasTop = s.topUsuarios.length
    ? s.topUsuarios.map((u, i) => `<p class="stat-linea">${i + 1}. ${escapar(u.nick)} — ${u.total} mensajes</p>`).join('')
    : '<p class="stat-linea">Todavía no hay datos suficientes.</p>';

  panelStats.innerHTML = `
    <p class="stat-linea"><strong>${s.conectadosAhora}</strong> conectados ahora mismo</p>
    <p class="stat-linea"><strong>${s.salasActivas}</strong> salas activas</p>
    <p class="stat-linea"><strong>${s.totalRegistrados}</strong> cuentas registradas</p>
    <p class="stat-linea"><strong>${s.mensajesHoy}</strong> mensajes hoy</p>
    <p class="stat-linea"><strong>${s.totalMensajes}</strong> mensajes en total</p>
    <p class="stat-linea">Hora con más actividad: <strong>${s.horaPico || '—'}</strong></p>
    <p class="panel-admin-subtitulo" style="margin-top:8px;">Usuarios más activos:</p>
    ${filasTop}
  `;
});

socket.on('listaUsuarios', (usuarios) => {
  listaUsuariosAdmin.innerHTML = '';
  usuarios.forEach(u => {
    const div = document.createElement('div');
    div.className = 'fila-usuario-admin';
    div.innerHTML = `<span>${escapar(u.nick)} <small>${u.rol !== 'usuario' ? '· ' + u.rol : ''}</small></span>`;
    if (u.rol === 'moderador' && miRol === 'admin') {
      const btn = document.createElement('button');
      btn.textContent = 'Quitar mod';
      btn.addEventListener('click', () => socket.emit('quitarModerador', { nickObjetivo: u.nick }));
      div.appendChild(btn);
    }
    if (u.nick !== miNick && u.rol !== 'admin') {
      const btnBan = document.createElement('button');
      btnBan.textContent = 'Bloquear';
      btnBan.className = 'btn-banear';
      btnBan.addEventListener('click', () => abrirBloqueo(u.nick));
      div.appendChild(btnBan);
    }
    listaUsuariosAdmin.appendChild(div);
  });
});

socket.on('sesionCerrada', ({ nick }) => {
  miNick = nick;
  miRol = 'usuario';
  salasUnidas.clear();
  salaActiva = null;
  privadoActivo = null;
  estadoFoto = { tiene: false, v: null, pendiente: null, rechazada: null };
  limpiarLlamada();
  Object.keys(privados).forEach(k => delete privados[k]);
  Object.keys(mensajesPorSala).forEach(k => delete mensajesPorSala[k]);
  cuentaAnonima.classList.remove('oculto');
  cuentaConectada.classList.add('oculto');
  usuarioInput.value = '';
  contrasenaInput.value = '';
  if (mayorEdadInput) mayorEdadInput.checked = false;
  etiquetaRol.textContent = '';
  btnAdmin.classList.remove('oculto');
  panelAdmin.classList.add('oculto'); document.getElementById('seccionAuto').classList.add('oculto');
  renderListaSalas();
  renderPestañas();
});

socket.on('sesionIniciada', ({ usuario, rol }) => {
  miNick = usuario;
  cuentaAnonima.classList.add('oculto');
  cuentaConectada.classList.remove('oculto');
  textoConectadoComo.textContent = `Conectado como ${usuario}`;
  if (rol !== 'usuario') {
    miRol = rol;
    etiquetaRol.textContent = rol === 'admin' ? '👑 Administrador' : '🛡️ Moderador';
    panelAdmin.classList.remove('oculto'); document.getElementById('seccionAuto').classList.remove('oculto');
    seccionAsignarMod.classList.toggle('oculto', rol !== 'admin');
  seccionCrearMod.classList.toggle('oculto', rol !== 'admin');
    socket.emit('pedirUsuarios');
  }
  btnAdmin.classList.toggle('oculto', rol !== 'usuario');
  renderListaSalas();
  renderPestañas();
});

// ---- Acciones del usuario ----
entrada.addEventListener('input', () => {
  if (!salaActiva || privadoActivo) return;
  socket.emit('escribiendo', { salaId: salaActiva });
  clearTimeout(miTimerEscribiendo);
  miTimerEscribiendo = setTimeout(() => {
    socket.emit('dejoEscribir', { salaId: salaActiva });
  }, 2000);
});

formulario.addEventListener('submit', (e) => {
  e.preventDefault();
  const texto = entrada.value.trim();
  if (texto) delete noLeidos[claveVista()];   // al escribir tú, ya estás al día
  const priv = privadoActual();
  if (priv) {
    if (!texto || !priv.conectado) return;
    if (/^\/me(\s|$)/i.test(texto)) { avisar('La acción /me solo funciona en las salas, no en los chats privados.'); return; }
    socket.emit('mensajePrivado', { canalId: privadoActivo, texto });
    entrada.value = '';
    return;
  }
  if (!texto || !salaActiva) return;
  socket.emit('mensajeSala', { salaId: salaActiva, texto, respuestaAId: (respondiendoA && respondiendoA.salaId === salaActiva) ? respondiendoA.id : undefined });
  limpiarRespuesta();
  socket.emit('dejoEscribir', { salaId: salaActiva });
  clearTimeout(miTimerEscribiendo);
  entrada.value = '';
});

formCrearSala.addEventListener('submit', (e) => {
  e.preventDefault();
  const nombre = nombreSalaInput.value.trim();
  if (!nombre) return;
  socket.emit('crearSala', { nombre });
  nombreSalaInput.value = '';
});

btnAdmin.addEventListener('click', async () => {
  const clave = await pedirTexto('Introduce la clave de administrador.', { titulo: '👑 Acceder como administrador', tipo: 'password', placeholder: 'Clave de administrador', aceptar: 'Entrar' });
  if (clave) socket.emit('reclamarAdmin', { clave });
});

// ---- Modo oscuro ----
const btnTema = document.getElementById('btnTema');
function actualizarIconoTema() {
  btnTema.textContent = document.documentElement.getAttribute('data-tema') === 'oscuro' ? '☀️' : '🌙';
}
actualizarIconoTema();
btnTema.addEventListener('click', () => {
  const esOscuroAhora = document.documentElement.getAttribute('data-tema') === 'oscuro';
  if (esOscuroAhora) {
    document.documentElement.removeAttribute('data-tema');
    localStorage.setItem('tema', 'claro');
  } else {
    document.documentElement.setAttribute('data-tema', 'oscuro');
    localStorage.setItem('tema', 'oscuro');
  }
  actualizarIconoTema();
});

const btnVerNormas = document.getElementById('btnVerNormas');
const modalNormas = document.getElementById('modalNormas');
const btnCerrarNormas = document.getElementById('btnCerrarNormas');

if (btnVerNormas) {
  btnVerNormas.addEventListener('click', () => modalNormas.classList.remove('oculto'));
  btnCerrarNormas.addEventListener('click', () => modalNormas.classList.add('oculto'));
  modalNormas.addEventListener('click', (e) => { if (e.target === modalNormas) modalNormas.classList.add('oculto'); });
}

cabeceraSalas.addEventListener('click', () => {
  listaSalasEl.classList.toggle('plegada');
  flechaSalas.textContent = listaSalasEl.classList.contains('plegada') ? '▸' : '▾';
});

btnAsignarMod.addEventListener('click', () => {
  const nickObjetivo = nickModeradorInput.value.trim();
  if (!nickObjetivo) return;
  socket.emit('asignarModerador', { nickObjetivo });
  nickModeradorInput.value = '';
});

btnCrearMod.addEventListener('click', () => {
  const usuario = usuarioNuevoModInput.value.trim();
  const contrasena = contrasenaNuevoModInput.value;
  if (!usuario || !contrasena) { avisar('Rellena el usuario y la contraseña.'); return; }
  socket.emit('crearCuentaModerador', { usuario, contrasena });
  usuarioNuevoModInput.value = '';
  contrasenaNuevoModInput.value = '';
});

btnResetPass.addEventListener('click', () => {
  const usuario = usuarioResetInput.value.trim();
  const nuevaContrasena = nuevaContrasenaInput.value;
  if (!usuario || !nuevaContrasena) { avisar('Rellena el usuario y la nueva contraseña.'); return; }
  socket.emit('restablecerContrasena', { usuario, nuevaContrasena });
  usuarioResetInput.value = '';
  nuevaContrasenaInput.value = '';
});

btnRegistrar.addEventListener('click', () => {
  const usuario = usuarioInput.value.trim();
  const contrasena = contrasenaInput.value;
  if (!usuario || !contrasena) { avisarAcceso('Rellena usuario y contraseña.'); return; }
  if (contrasena !== document.getElementById('contrasena2Input').value) { avisarAcceso('Las contraseñas no coinciden.'); return; }
  if (contrasena.length < 8) { avisarAcceso('La contraseña debe tener al menos 8 caracteres.'); return; }
  if (correoActivo && !emailInput.value.trim()) { avisarAcceso('Escribe tu correo electrónico: lo necesitarás para recuperar tu contraseña.'); return; }
    conSuma(() => socket.emit('registrar', { usuario, contrasena, mayorDeEdad: true, email: emailInput.value.trim() }));
});

btnIniciarSesion.addEventListener('click', () => {
  const usuario = usuarioInput.value.trim();
  const contrasena = contrasenaInput.value;
  if (!usuario || !contrasena) { avisarAcceso('Rellena usuario y contraseña.'); return; }
  conSuma(() => socket.emit('iniciarSesion', { usuario, contrasena }));
});

document.getElementById('btnCerrarSesion').addEventListener('click', async () => {
  if (await confirmar('¿Quieres cerrar tu sesión?', { titulo: '🚪 Salir', aceptar: 'Salir' })) socket.emit('cerrarSesion');
});

// ---- Subida de imagenes (fotos y GIFs desde el propio dispositivo) ----
const MAX_BYTES = { foto: 4 * 1024 * 1024, gif: 8 * 1024 * 1024, video: 25 * 1024 * 1024 };
let subiendoArchivo = false;
const barraSubida = document.createElement('div');
barraSubida.className = 'barra-subida oculto';
barraSubida.innerHTML = '<span class="barra-subida-txt"></span><span class="barra-subida-pista"><span class="barra-subida-relleno"></span></span>';
document.body.appendChild(barraSubida);
function mostrarSubida(texto, porcentaje) {
  barraSubida.querySelector('.barra-subida-txt').textContent = texto;
  barraSubida.querySelector('.barra-subida-relleno').style.width = (porcentaje || 0) + '%';
  barraSubida.classList.remove('oculto');
}
function ocultarSubida() { barraSubida.classList.add('oculto'); }

function tipoDeArchivo(file) {
  const n = file.name || '';
  if (file.type.startsWith('video/') || /\.(mp4|mov|webm)$/i.test(n)) return 'video';
  if (file.type === 'image/gif' || /\.gif$/i.test(n)) return 'gif';
  if (file.type.startsWith('image/')) return 'foto';
  return null;
}

// Foto, GIF o video para una SALA: se sube aparte y en el chat sale una tarjeta con "Ver"
function subirArchivoSala(file, tipo, canalPriv) {
  if (canalPriv) {
    if (!privados[canalPriv] || !privados[canalPriv].mediaActiva) { avisar('Para enviar fotos, GIFs o vídeos en este chat privado, pulsa «Permitir fotos y vídeos» (la otra persona tiene que aceptar).'); return; }
  } else if (!salaActiva) { avisar('Entra en una sala antes de enviar un archivo.'); return; }
  if (!canalPriv && (tipo === 'video' ? !salaActivaPermiteVideos() : !salaActivaPermiteFotos())) {
    avisar(tipo === 'video' ? 'En esta sala no se pueden enviar vídeos. Los puede activar un moderador.' : 'En esta sala no se pueden enviar fotos ni GIF. Los puede activar un moderador.');
    return;
  }
  if (tipo === 'video' && !(['video/mp4', 'video/quicktime', 'video/webm'].includes(file.type) || (!file.type && /\.(mp4|mov|webm)$/i.test(file.name)))) { avisar('Formato no válido. Se admiten vídeos MP4, MOV y WebM.'); return; }
  const tope = MAX_BYTES[tipo] || MAX_BYTES.foto;
  if (file.size > tope) {
    const nombre = tipo === 'video' ? 'El vídeo' : tipo === 'gif' ? 'El GIF' : 'La foto';
    avisar(`${nombre} pesa demasiado (${(file.size / 1048576).toFixed(1).replace('.', ',')} MB). El máximo son ${Math.round(tope / 1048576)} MB.`);
    return;
  }
  if (subiendoArchivo) { avisar('Ya se está subiendo un archivo. Espera a que termine.'); return; }
  const salaDestino = canalPriv ? null : salaActiva;
  const respuestaId = (!canalPriv && respondiendoA && respondiendoA.salaId === salaDestino) ? respondiendoA.id : undefined;
  const etiqueta = tipo === 'video' ? 'vídeo' : tipo === 'gif' ? 'GIF' : 'foto';
  subiendoArchivo = true;
  mostrarSubida(`Subiendo ${etiqueta}… 0 %`, 0);
  const xhr = new XMLHttpRequest();
  xhr.open('POST', canalPriv ? `/subir-archivo?sid=${encodeURIComponent(socket.id)}&canal=${encodeURIComponent(canalPriv)}` : `/subir-archivo?sid=${encodeURIComponent(socket.id)}&sala=${encodeURIComponent(salaDestino)}`);
  xhr.setRequestHeader('Content-Type', 'application/octet-stream');
  xhr.upload.onprogress = (e) => {
    if (!e.lengthComputable) return;
    const pc = Math.round(e.loaded / e.total * 100);
    mostrarSubida(`Subiendo ${etiqueta}… ${pc} %`, pc);
  };
  const terminar = () => { subiendoArchivo = false; ocultarSubida(); };
  xhr.onerror = () => { terminar(); avisar('No se ha podido subir el archivo. Comprueba tu conexión e inténtalo de nuevo.'); };
  xhr.ontimeout = xhr.onerror;
  xhr.onload = () => {
    terminar();
    let datos = {};
    try { datos = JSON.parse(xhr.responseText); } catch (e) { /* respuesta sin formato */ }
    if (xhr.status === 200 && datos.id) {
      if (canalPriv) socket.emit('mediaPrivada', { canalId: canalPriv, mediaId: datos.id, imagenNombre: file.name });
      else { socket.emit('mensajeSala', { salaId: salaDestino, mediaId: datos.id, imagenNombre: file.name, respuestaAId: respuestaId }); limpiarRespuesta(); }
    } else {
      avisar(datos.error || 'No se ha podido subir el archivo.');
    }
  };
  xhr.timeout = 10 * 60 * 1000;
  xhr.send(file);
}

function manejarArchivoSeleccionado(file, destino) {
  const tipo = tipoDeArchivo(file);
  if (!tipo) { avisar('Solo se permiten fotos, GIFs (también animados) o vídeos MP4, MOV y WebM.'); return; }
  if (destino.tipo === 'sala') { subirArchivoSala(file, tipo); return; }
  // Chats privados: solo si las dos personas han aceptado el permiso
  subirArchivoSala(file, tipo, destino.canalId);
}

btnAdjuntar.addEventListener('click', () => inputArchivo.click());
inputArchivo.addEventListener('change', () => {
  if (inputArchivo.files[0]) {
    manejarArchivoSeleccionado(inputArchivo.files[0], privadoActivo ? { tipo: 'privado', canalId: privadoActivo } : { tipo: 'sala' });
  }
  inputArchivo.value = '';
});

// ---- Selector de emojis (por categorías, con recientes) ----
const CATEGORIAS_EMOJI = [
  { icono: '🕘', nombre: 'Recientes', lista: null },
  { icono: '😀', nombre: 'Caras', lista: '😀 😃 😄 😁 😆 😅 😂 🤣 😊 😇 🙂 🙃 😉 😌 😍 🥰 😘 😗 😙 😚 😋 😛 😝 😜 🤪 🤨 🧐 🤓 😎 🤩 🥳 😏 😒 😞 😔 😟 😕 🙁 ☹️ 😣 😖 😫 😩 🥺 😢 😭 😤 😠 😡 🤬 🤯 😳 🥵 🥶 😱 😨 😰 😥 😓 🤗 🤔 🤭 🤫 🤥 😶 😐 😑 😬 🙄 😯 😦 😧 😮 😲 🥱 😴 🤤 😪 😵 🤐 🥴 🤢 🤮 🤧 😷 🤒 🤕 🤑 🤠 😈 👿 🤡 💩 👻 💀 ☠️ 👽 🤖 🎃 😺 😸 😹 😻 😼 😽 🙀 😿 😾' },
  { icono: '👍', nombre: 'Gestos', lista: '👍 👎 👊 ✊ 🤛 🤜 👏 🙌 👐 🤲 🤝 🙏 ✌️ 🤞 🤟 🤘 👌 🤏 👈 👉 👆 👇 ☝️ ✋ 🤚 🖐️ 🖖 👋 🤙 💪 🦾 ✍️ 🤳 💅 👀 👂 👃 👄 🧠 🦷 🙋 🙆 🙅 🤷 🤦 🙇 💁 🕺 💃 👯 🧑‍🤝‍🧑 👶 👦 👧 🧑 👨 👩 🧓 👴 👵' },
  { icono: '❤️', nombre: 'Corazones', lista: '❤️ 🧡 💛 💚 💙 💜 🖤 🤍 🤎 💔 ❣️ 💕 💞 💓 💗 💖 💘 💝 💟 ♥️ 💋 💌 💐 🌹 🥀 😍 🥰 😘 😻 🫶' },
  { icono: '🐶', nombre: 'Animales y naturaleza', lista: '🐶 🐱 🐭 🐹 🐰 🦊 🐻 🐼 🐨 🐯 🦁 🐮 🐷 🐸 🐵 🙈 🙉 🙊 🐔 🐧 🐦 🐤 🦆 🦅 🦉 🦇 🐺 🐗 🐴 🦄 🐝 🐛 🦋 🐌 🐞 🐜 🐢 🐍 🦎 🐙 🦑 🦐 🦀 🐡 🐠 🐟 🐬 🐳 🐋 🦈 🐊 🐅 🐆 🦓 🦍 🐘 🦒 🐪 🐑 🐐 🐕 🐈 🐓 🦜 🕊️ 🐇 🐿️ 🦔 🌸 🌹 🌺 🌻 🌼 🌷 🌱 🌲 🌳 🌴 🌵 🍀 🍁 🍂 🍃 🌾 ☘️ ☀️ 🌤️ ⛅ 🌈 ☁️ 🌧️ ⛈️ ❄️ ⛄ 🔥 💧 🌊 🌙 ⭐ 🌟 ✨ ⚡ 🌍' },
  { icono: '🍕', nombre: 'Comida y bebida', lista: '🍏 🍎 🍐 🍊 🍋 🍌 🍉 🍇 🍓 🍈 🍒 🍑 🥭 🍍 🥥 🥝 🍅 🍆 🥑 🥦 🥕 🌽 🌶️ 🥔 🍠 🥐 🍞 🥖 🧀 🥚 🍳 🥞 🥓 🥩 🍗 🍖 🌭 🍔 🍟 🍕 🥪 🌮 🌯 🥗 🍝 🍜 🍲 🍛 🍣 🍱 🥟 🍤 🍙 🍚 🍘 🍥 🍢 🍡 🍧 🍨 🍦 🥧 🍰 🎂 🍮 🍭 🍬 🍫 🍿 🍩 🍪 🌰 🥜 🍯 🥛 🍼 ☕ 🍵 🥤 🍶 🍺 🍻 🥂 🍷 🥃 🍸 🍹 🍾 🧊 🍴 🥄' },
  { icono: '⚽', nombre: 'Deporte y ocio', lista: '⚽ 🏀 🏈 ⚾ 🥎 🎾 🏐 🏉 🎱 🏓 🏸 🥅 🏒 🏑 🥍 🏏 ⛳ 🏹 🎣 🥊 🥋 🎽 🛹 ⛸️ 🎿 🏂 🏋️ 🤸 🚴 🏊 🎮 🕹️ 🎲 🧩 🎯 🎳 🎭 🎨 🎬 🎤 🎧 🎼 🎹 🥁 🎷 🎺 🎸 🎻 🏆 🥇 🥈 🥉 🏅 🎖️ 🎪 🎉 🎊 🎈 🎁 🎀' },
  { icono: '🚗', nombre: 'Viajes y lugares', lista: '🚗 🚕 🚙 🚌 🚎 🏎️ 🚓 🚑 🚒 🚚 🚜 🛵 🏍️ 🚲 🛴 🚂 🚆 🚇 🚈 ✈️ 🛫 🛬 🚀 🛸 🚁 ⛵ 🚤 🛳️ ⚓ 🏠 🏡 🏢 🏥 🏫 🏰 🗼 🗽 ⛪ 🕌 🌋 🏖️ 🏝️ ⛺ 🌃 🌉 🎡 🎢 🗺️ 🧭' },
  { icono: '💡', nombre: 'Objetos', lista: '💡 📱 💻 🖥️ ⌨️ 🖱️ 📷 📸 📹 🎥 📺 📻 ⏰ ⌚ 🔋 🔌 💰 💵 💳 💎 🔧 🔨 ⚙️ 🔒 🔓 🔑 📚 📖 📝 ✏️ 🖊️ 📌 📎 ✂️ 📦 📬 📧 💼 🎒 👓 🕶️ 👑 👒 🎩 🧢 👕 👖 👗 👟 👠 💄 💍 🌂 ☂️ 🧳 🛒 🧸 🕯️' },
  { icono: '🔣', nombre: 'Símbolos', lista: '✅ ❌ ❎ ⭕ ❗ ❓ ❕ ❔ ‼️ ⁉️ 💯 💥 💫 💦 💨 💤 💢 💬 💭 🗯️ ➕ ➖ ➗ ✖️ ♻️ ⚠️ 🚫 ⛔ 🔞 🆗 🆒 🆕 🆓 🔴 🟠 🟡 🟢 🔵 🟣 ⚫ ⚪ ▶️ ⏸️ ⏹️ ⏩ ⏪ 🔁 🔀 🔔 🔕 📣 🎵 🎶 ➡️ ⬅️ ⬆️ ⬇️ ↗️ ↘️ ✔️ ☑️ 💲' }
].map(cat => ({ ...cat, lista: cat.lista ? cat.lista.split(/\s+/).filter(Boolean) : null }));

const CLAVE_RECIENTES = 'emojisRecientes';
function leerRecientes() {
  try { const l = JSON.parse(localStorage.getItem(CLAVE_RECIENTES)); return Array.isArray(l) ? l : []; } catch (e) { return []; }
}
function guardarReciente(emoji) {
  try { localStorage.setItem(CLAVE_RECIENTES, JSON.stringify([emoji, ...leerRecientes().filter(x => x !== emoji)].slice(0, 24))); } catch (e) { /* sin almacenamiento: no pasa nada */ }
}

const btnEmoji = document.getElementById('btnEmoji');
const panelEmoji = document.getElementById('panelEmoji');
panelEmoji.innerHTML =
  `<div class="emoji-tabs">${CATEGORIAS_EMOJI.map((cat, i) => `<button type="button" class="emoji-tab" data-i="${i}" title="${cat.nombre}">${cat.icono}</button>`).join('')}</div>` +
  '<div class="emoji-rejilla"></div>';
const rejillaEmoji = panelEmoji.querySelector('.emoji-rejilla');
const tabsEmoji = panelEmoji.querySelectorAll('.emoji-tab');

function mostrarCategoriaEmoji(i) {
  const lista = CATEGORIAS_EMOJI[i].lista || leerRecientes();
  rejillaEmoji.innerHTML = lista.length
    ? lista.map(e => `<button type="button" class="emoji-item">${e}</button>`).join('')
    : '<p class="emoji-vacio">Aquí aparecerán los emojis que uses.</p>';
  tabsEmoji.forEach((t, j) => t.classList.toggle('activa', j === i));
  rejillaEmoji.scrollTop = 0;
}

btnEmoji.addEventListener('click', (e) => {
  e.stopPropagation();
  const abrir = panelEmoji.classList.contains('oculto');
  panelEmoji.classList.toggle('oculto');
  if (abrir) mostrarCategoriaEmoji(leerRecientes().length ? 0 : 1);
});

panelEmoji.addEventListener('click', (e) => {
  const tab = e.target.closest('.emoji-tab');
  if (tab) { mostrarCategoriaEmoji(Number(tab.dataset.i)); return; }
  const item = e.target.closest('.emoji-item');
  if (!item) return;
  const emoji = item.textContent;
  if (entrada.value.length + emoji.length > entrada.maxLength) return;
  const ini = entrada.selectionStart;
  const fin = entrada.selectionEnd;
  if (ini == null) {
    entrada.value += emoji;
  } else {
    entrada.value = entrada.value.slice(0, ini) + emoji + entrada.value.slice(fin);
    entrada.setSelectionRange(ini + emoji.length, ini + emoji.length);
  }
  guardarReciente(emoji);
  // El panel se queda abierto para poder elegir varios; en móvil no se enfoca para no abrir el teclado
  if (!window.matchMedia('(pointer: coarse)').matches) entrada.focus();
});

document.addEventListener('click', (e) => {
  const ruta = e.composedPath();
  if (!ruta.includes(panelEmoji) && !ruta.includes(btnEmoji)) panelEmoji.classList.add('oculto');
});

// ---- Chats privados: una pestaña arriba (con el nombre de la persona) y la conversación en el centro ----
function renderPrivados() {
  renderPestañas();
  renderMensajes();
}

btnSilenciarPrivado.addEventListener('click', () => {
  const p = privadoActual();
  if (!p) return;
  if (usuariosIgnorados.has(p.conNick)) usuariosIgnorados.delete(p.conNick);
  else usuariosIgnorados.add(p.conNick);
  guardarIgnorados();
  renderBarraPrivado();
  renderMensajes();
});

btnCerrarPrivado.addEventListener('click', () => {
  if (!privadoActivo) return;
  const canalId = privadoActivo;
  if (llamada.canalId === canalId) limpiarLlamada();
  socket.emit('cerrarPrivado', { canalId });
  delete privados[canalId];
  privadoActivo = null;
  renderTodoElCentro();
});

socket.on('privadoAbierto', ({ canalId, conNick, conRol, iniciaste }) => {
  if (!privados[canalId]) privados[canalId] = { conNick, conRol: conRol || 'usuario', mensajes: [], conectado: true, sinLeer: 0, nuevo: false };
  if (iniciaste) {
    activarPrivado(canalId);
  } else {
    privados[canalId].nuevo = true;
    renderPestañas();
    avisarMensajePrivadoNuevo();
    mostrarToast(`${conNick} ha abierto un chat privado contigo (mira las pestañas de arriba)`);
  }
});

function recibirPrivado(canalId, mensaje) {
  const p = privados[canalId];
  if (!p) return;
  mensaje._seq = ++secuenciaMsgs;
  if (mensaje.tipo !== 'aviso' && mensaje.nick !== miNick && !enVista(canalId)) marcarNoLeido(canalId, mensaje._seq);
  p.mensajes.push(mensaje);
  if (canalId === privadoActivo) {
    const alFinal = chat.scrollHeight - chat.scrollTop - chat.clientHeight < 80;
    renderMensajes((alFinal || mensaje.nick === miNick) ? undefined : chat.scrollTop);
  } else if (mensaje.tipo !== 'aviso' && mensaje.nick !== miNick) {
    p.sinLeer = (p.sinLeer || 0) + 1;
    renderPestañas();
  }
  if (mensaje.tipo !== 'aviso' && mensaje.nick !== miNick) avisarMensajePrivadoNuevo();
}

socket.on('mensajePrivado', ({ canalId, nick, texto, hora }) => {
  recibirPrivado(canalId, { nick, texto, hora, tipo: 'texto' });
});

socket.on('imagenPrivada', ({ canalId, nick, imagenDataUrl, hora }) => {
  recibirPrivado(canalId, { nick, imagenDataUrl, hora, tipo: 'imagen' });
});

socket.on('privadoCerrado', ({ canalId, motivo, porQuien }) => {
  const p = privados[canalId];
  if (!p) return;
  // Si la otra persona se va del chat o cierra el privado, la ventana se cierra enseguida para los dos
  const quien = porQuien || p.conNick;
  if (llamada.canalId === canalId) limpiarLlamada();
  delete privados[canalId];
  if (privadoActivo === canalId) privadoActivo = null;
  renderTodoElCentro();
  mostrarToast(motivo === 'desconexion'
    ? `${quien} ha salido del chat: el privado se ha cerrado.`
    : `${quien} ha cerrado el chat privado.`);
});



// ---- Mi foto de perfil (se guarda en la cuenta; la revisa el administrador antes de que se vea) ----
const modalFoto = document.getElementById('modalFoto');
const fotoPreview = document.getElementById('fotoPreview');
const fotoEstadoEl = document.getElementById('fotoEstado');
const inputFoto = document.getElementById('inputFoto');
const btnElegirFoto = document.getElementById('btnElegirFoto');
const btnEnviarFoto = document.getElementById('btnEnviarFoto');
const btnQuitarFoto = document.getElementById('btnQuitarFoto');
let estadoFoto = { tiene: false, v: null, pendiente: null, rechazada: null };
let fotoElegida = null;

socket.on('avatarEstado', (e) => { estadoFoto = e || estadoFoto; pintarModalFoto(); });

function pintarModalFoto() {
  const mostrar = fotoElegida || estadoFoto.pendiente || (estadoFoto.tiene ? urlAvatar(miNick) : null);
  if (mostrar) {
    fotoPreview.textContent = '';
    fotoPreview.style.background = `center / cover no-repeat url("${mostrar}")`;
  } else {
    fotoPreview.textContent = (miNick || '?').charAt(0).toUpperCase();
    fotoPreview.style.background = colorDeNick(miNick || '?');
  }
  let msg;
  if (fotoElegida) msg = 'Así se verá tu foto. Pulsa «Enviar para revisión» para confirmarla.';
  else if (estadoFoto.pendiente) msg = '⏳ Tu foto está pendiente de revisión por el administrador. Hasta que la apruebe no se ve en el chat.';
  else if (estadoFoto.rechazada) msg = '❌ ' + estadoFoto.rechazada;
  else if (estadoFoto.tiene) msg = '✅ Tu foto está aprobada y aparece junto a tu nombre. Se guarda en tu cuenta: no tienes que subirla cada vez que entras.';
  else msg = 'Aún no tienes foto. Elige una imagen y la revisará el administrador antes de que se vea.';
  fotoEstadoEl.textContent = msg;
  btnEnviarFoto.classList.toggle('oculto', !fotoElegida);
  btnQuitarFoto.classList.toggle('oculto', !(estadoFoto.tiene || estadoFoto.pendiente) || !!fotoElegida);
}

// Reduce la imagen elegida a un cuadrado pequeño (160 px) para que pese poco
function reducirFoto(file) {
  return new Promise((resolver, rechazar) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const lado = Math.min(img.width, img.height);
      const c = document.createElement('canvas');
      c.width = c.height = 160;
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, 160, 160);
      ctx.drawImage(img, (img.width - lado) / 2, (img.height - lado) / 2, lado, lado, 0, 0, 160, 160);
      URL.revokeObjectURL(url);
      resolver(c.toDataURL('image/jpeg', 0.82));
    };
    img.onerror = () => { URL.revokeObjectURL(url); rechazar(new Error('imagen')); };
    img.src = url;
  });
}

document.getElementById('btnFoto').addEventListener('click', () => {
  menuUsuario.classList.add('oculto');
  fotoElegida = null;
  pintarModalFoto();
  modalFoto.classList.remove('oculto');
});
document.getElementById('btnCerrarFoto').addEventListener('click', () => { modalFoto.classList.add('oculto'); fotoElegida = null; });
modalFoto.addEventListener('mousedown', (e) => { if (e.target === modalFoto) { modalFoto.classList.add('oculto'); fotoElegida = null; } });
btnElegirFoto.addEventListener('click', () => inputFoto.click());
inputFoto.addEventListener('change', async () => {
  const f = inputFoto.files[0];
  inputFoto.value = '';
  if (!f) return;
  if (!f.type.startsWith('image/')) { avisar('Elige un archivo de imagen (JPG, PNG, WebP…).'); return; }
  try { fotoElegida = await reducirFoto(f); } catch (e) { avisar('No se ha podido leer esa imagen. Prueba con otra.'); return; }
  pintarModalFoto();
});
btnEnviarFoto.addEventListener('click', () => {
  if (!fotoElegida) return;
  socket.emit('subirAvatar', { dataUrl: fotoElegida });
  fotoElegida = null;
  modalFoto.classList.add('oculto');
  mostrarToast(miRol === 'admin' ? 'Tu foto ya está activa.' : 'Foto enviada. El administrador la revisará antes de que se vea.');
});
btnQuitarFoto.addEventListener('click', async () => {
  if (await confirmar('¿Quitar tu foto de perfil?', { titulo: 'Quitar foto', aceptar: 'Quitar', peligro: true })) socket.emit('quitarAvatar');
});


// ---- Autocompletar @nick: al escribir @ salen las personas de la sala (con muchas personas, es lo cómodo) ----
const panelMenciones = document.getElementById('panelMenciones');
let mencionesLista = [];
let mencionesIndice = 0;
let mencionesInicio = -1; // posición del @ que se está escribiendo

function cerrarMenciones() {
  panelMenciones.classList.add('oculto');
  mencionesLista = [];
  mencionesInicio = -1;
}
function actualizarMenciones() {
  if (privadoActivo || !salaActiva) { cerrarMenciones(); return; }
  const pos = entrada.selectionStart;
  const antes = entrada.value.slice(0, pos);
  const m = /(^|\s)@([a-zA-Z0-9_.-]{0,20})$/.exec(antes);
  if (!m) { cerrarMenciones(); return; }
  const filtro = m[2].toLowerCase();
  mencionesInicio = pos - m[2].length - 1;
  mencionesLista = (usuariosPorSala[salaActiva] || [])
    .filter(n => n !== miNick && n.toLowerCase().includes(filtro))
    .sort((a, b) => (b.toLowerCase().startsWith(filtro) - a.toLowerCase().startsWith(filtro)) || a.localeCompare(b))
    .slice(0, 80);
  if (!mencionesLista.length) { cerrarMenciones(); return; }
  mencionesIndice = Math.min(mencionesIndice, mencionesLista.length - 1);
  panelMenciones.innerHTML = '';
  mencionesLista.forEach((n, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.setAttribute('role', 'option');
    b.className = 'opcion-mencion' + (i === mencionesIndice ? ' activa' : '');
    b.innerHTML = `${miniAvatarHTML(n)}<span style="color:${colorDeNick(n)}">${escapar(n)}</span>`;
    // mousedown (no click) para que el campo de texto no pierda el foco en el móvil
    b.addEventListener('mousedown', (e) => { e.preventDefault(); elegirMencion(n); });
    panelMenciones.appendChild(b);
  });
  panelMenciones.classList.remove('oculto');
  const activa = panelMenciones.querySelector('.activa');
  if (activa) activa.scrollIntoView({ block: 'nearest' });
}
function elegirMencion(nick) {
  const fin = entrada.selectionStart;
  entrada.value = entrada.value.slice(0, mencionesInicio) + '@' + nick + ' ' + entrada.value.slice(fin);
  const nueva = mencionesInicio + nick.length + 2;
  entrada.setSelectionRange(nueva, nueva);
  cerrarMenciones();
  entrada.focus();
}
entrada.addEventListener('input', () => { mencionesIndice = 0; actualizarMenciones(); });
entrada.addEventListener('click', actualizarMenciones);
entrada.addEventListener('blur', () => setTimeout(() => { if (document.activeElement !== entrada) cerrarMenciones(); }, 150));

// Botón @: inserta la arroba y enseña a todas las personas de la sala para elegir a quién nombrar
const btnMencion = document.getElementById('btnMencion');
btnMencion.addEventListener('mousedown', (e) => e.preventDefault());   // que el cuadro de texto no pierda el foco
btnMencion.addEventListener('click', () => {
  if (privadoActivo || !salaActiva) return;
  const original = entrada.value;
  const pos = entrada.selectionStart != null ? entrada.selectionStart : original.length;
  const antes = original.slice(0, pos);
  const sep = (antes && !/\s$/.test(antes)) ? ' ' : '';
  entrada.value = antes + sep + '@' + original.slice(pos);
  const nueva = pos + sep.length + 1;
  entrada.focus();
  entrada.setSelectionRange(nueva, nueva);
  mencionesIndice = 0;
  actualizarMenciones();
  if (!mencionesLista.length) {
    entrada.value = original;
    entrada.setSelectionRange(pos, pos);
    mostrarToast('No hay nadie más en la sala a quien mencionar.');
  }
});
entrada.addEventListener('keydown', (e) => {
  if (panelMenciones.classList.contains('oculto') || !mencionesLista.length) return;
  if (e.key === 'ArrowDown') { e.preventDefault(); mencionesIndice = (mencionesIndice + 1) % mencionesLista.length; actualizarMenciones(); }
  else if (e.key === 'ArrowUp') { e.preventDefault(); mencionesIndice = (mencionesIndice - 1 + mencionesLista.length) % mencionesLista.length; actualizarMenciones(); }
  else if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); e.stopPropagation(); elegirMencion(mencionesLista[mencionesIndice]); }
  else if (e.key === 'Escape') { e.preventDefault(); cerrarMenciones(); }
}, true);


// ---- Reportar un chat privado ----
const modalReporte = document.getElementById('modalReporte');
document.getElementById('btnReportarPrivado').addEventListener('click', () => { if (privadoActivo) modalReporte.classList.remove('oculto'); });
document.getElementById('btnCerrarReporte').addEventListener('click', () => modalReporte.classList.add('oculto'));
document.getElementById('btnCancelarReporte').addEventListener('click', () => modalReporte.classList.add('oculto'));
modalReporte.addEventListener('mousedown', (e) => { if (e.target === modalReporte) modalReporte.classList.add('oculto'); });
document.getElementById('btnEnviarReporte').addEventListener('click', () => {
  if (!privadoActivo) return;
  socket.emit('reportarPrivado', { canalId: privadoActivo, motivo: document.getElementById('reporteMotivo').value });
  modalReporte.classList.add('oculto');
});

// ---- Personas silenciadas (menú) ----
const modalSilenciados = document.getElementById('modalSilenciados');
function pintarSilenciados() {
  const lista = Array.from(usuariosIgnorados);
  const cont = document.getElementById('listaSilenciados');
  cont.innerHTML = lista.length ? '' : '<p class="ayuda">No tienes a nadie silenciado.</p>';
  lista.forEach(n => {
    const fila = document.createElement('div');
    fila.className = 'fila-foto';
    fila.innerHTML = `<div class="fila-foto-info"><strong style="color:${colorDeNick(n)}">${escapar(n)}</strong></div>`;
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'btn-barra-privado';
    b.textContent = 'Reactivar';
    b.addEventListener('click', () => { usuariosIgnorados.delete(n); guardarIgnorados(); pintarSilenciados(); renderMensajes(); renderBarraPrivado(); });
    fila.appendChild(b);
    cont.appendChild(fila);
  });
}
document.getElementById('btnSilenciados').addEventListener('click', () => { pintarSilenciados(); modalSilenciados.classList.remove('oculto'); });
document.getElementById('btnCerrarSilenciados').addEventListener('click', () => modalSilenciados.classList.add('oculto'));
modalSilenciados.addEventListener('mousedown', (e) => { if (e.target === modalSilenciados) modalSilenciados.classList.add('oculto'); });

// ---- Aviso de conexión perdida y servidor dormido ----
const bannerConexion = document.getElementById('bannerConexion');
socket.on('disconnect', () => { if (document.body.dataset.vista === 'chat') bannerConexion.classList.remove('oculto'); });
socket.on('connect', () => bannerConexion.classList.add('oculto'));
setTimeout(() => {
  if (!socket.connected) estadoConexion.textContent = 'El servidor estaba dormido y se está despertando. Puede tardar hasta un minuto…';
}, 7000);

// ---- Sala sin uso: el servidor pregunta al creador si quiere cerrarla ----
const avisoInactivaAbierto = {};
socket.on('salaInactiva', async ({ salaId, nombre }) => {
  if (avisoInactivaAbierto[salaId]) return;
  avisoInactivaAbierto[salaId] = true;
  const cerrar = await dialogo({
    titulo: '💤 Sala sin actividad',
    texto: `Llevas un rato solo en «${nombre}» y nadie ha escrito. ¿Quieres salir y cerrar esta sala?`,
    aceptar: 'Cerrar sala', cancelar: 'Seguir aquí', peligro: true, enfocarCancelar: true
  });
  delete avisoInactivaAbierto[salaId];
  if (cerrar === true) socket.emit('eliminarSala', { salaId });
});

// ---- Prueba de envío de correos (solo administrador) ----
document.getElementById('btnProbarCorreo').addEventListener('click', async () => {
  const para = await pedirTexto('¿A qué correo quieres enviar la prueba? (por ejemplo, el tuyo)', { titulo: '📧 Probar el envío de correos', tipo: 'email', placeholder: 'tucorreo@gmail.com', aceptar: 'Enviar prueba' });
  if (para && para.trim()) {
    mostrarToast('Enviando prueba…');
    socket.emit('probarCorreo', { para: para.trim() });
  }
});
socket.on('resultadoCorreo', ({ ok, texto }) => avisar(texto, ok ? '✅ Correo enviado' : '⚠️ No se ha podido enviar'));

// ---- Fotos pendientes (solo el administrador) ----
const listaFotos = document.getElementById('listaFotos');
const contadorFotos = document.getElementById('contadorFotos');
socket.on('avataresPendientesN', (n) => { contadorFotos.textContent = n ? `(${n})` : ''; });
socket.on('avataresPendientes', (lista) => {
  contadorFotos.textContent = lista.length ? `(${lista.length})` : '';
  listaFotos.innerHTML = lista.length
    ? lista.map(f => `<div class="fila-foto"><img class="foto-pendiente" src="${f.data}" alt="Foto de ${escapar(f.usuario)}">` +
        `<div class="fila-foto-info"><strong>${escapar(f.usuario)}</strong><small>${tiempoRelativo(new Date(f.fecha).getTime())}</small>` +
        `<div class="fila-foto-botones"><button type="button" class="btn-aprobar-foto" data-u="${escapar(f.usuario)}">✅ Aprobar</button>` +
        `<button type="button" class="btn-rechazar-foto" data-u="${escapar(f.usuario)}">❌ Rechazar</button></div></div></div>`).join('')
    : '<p class="ayuda">No hay fotos pendientes de revisar.</p>';
});
listaFotos.addEventListener('click', (e) => {
  const a = e.target.closest('.btn-aprobar-foto');
  const r = e.target.closest('.btn-rechazar-foto');
  if (a) socket.emit('resolverAvatar', { usuario: a.dataset.u, aprobar: true });
  if (r) socket.emit('resolverAvatar', { usuario: r.dataset.u, aprobar: false });
});


// ---- Videollamada (solo existe dentro de un chat privado y solo si los dos aceptan) ----
let iceServers = [{ urls: 'stun:stun.l.google.com:19302' }];
socket.on('iceServers', (l) => { if (Array.isArray(l) && l.length) iceServers = l; });

const btnLlamada = document.getElementById('btnLlamada');
const invitacionLlamada = document.getElementById('invitacionLlamada');
const invitacionTexto = document.getElementById('invitacionTexto');
const btnAceptarLlamada = document.getElementById('btnAceptarLlamada');
const btnRechazarLlamada = document.getElementById('btnRechazarLlamada');
const btnCancelarLlamada = document.getElementById('btnCancelarLlamada');
const panelLlamada = document.getElementById('panelLlamada');
const videoRemoto = document.getElementById('videoRemoto');
const videoLocal = document.getElementById('videoLocal');
const llamadaEstadoEl = document.getElementById('llamadaEstado');
const btnMic = document.getElementById('btnMic');
const btnCam = document.getElementById('btnCam');
const btnColgar = document.getElementById('btnColgar');

// estado: idle | solicitando | entrante | conectando | activa
const llamada = { canalId: null, estado: 'idle', pc: null, stream: null, pendientes: [], temporizador: null };
const llamadaEnCurso = (canalId) => llamada.canalId === canalId && (llamada.estado === 'conectando' || llamada.estado === 'activa');

function pintarLlamada() {
  const p = privadoActual();
  const enEste = !!p && llamada.canalId === privadoActivo;
  btnLlamada.disabled = !p || !p.conectado || llamada.estado !== 'idle';
  btnLlamada.title = llamada.estado !== 'idle' && !enEste ? 'Ya estás en una videollamada con otra persona' : '';
  btnLlamada.textContent = enEste && llamada.estado === 'solicitando' ? '📹 Llamando…' : '📹 Videollamada';

  const invitando = enEste && (llamada.estado === 'entrante' || llamada.estado === 'solicitando');
  invitacionLlamada.classList.toggle('oculto', !invitando);
  if (invitando) {
    const entrante = llamada.estado === 'entrante';
    invitacionTexto.textContent = entrante
      ? `📹 ${p.conNick} quiere hacer una videollamada contigo. Es directa entre vosotros dos y la otra persona podría llegar a ver tu dirección IP.`
      : `📹 Esperando a que ${p.conNick} acepte la videollamada…`;
    btnAceptarLlamada.classList.toggle('oculto', !entrante);
    btnRechazarLlamada.classList.toggle('oculto', !entrante);
    btnCancelarLlamada.classList.toggle('oculto', entrante);
  }
  const verPanel = enEste && (llamada.estado === 'conectando' || llamada.estado === 'activa');
  panelLlamada.classList.toggle('oculto', !verPanel);
  llamadaEstadoEl.classList.toggle('oculto', llamada.estado === 'activa');
}

function limpiarLlamada() {
  clearTimeout(llamada.temporizador);
  if (llamada.pc) { try { llamada.pc.close(); } catch (e) { /* nada */ } }
  if (llamada.stream) llamada.stream.getTracks().forEach(t => t.stop());
  videoRemoto.srcObject = null;
  videoLocal.srcObject = null;
  llamada.canalId = null; llamada.estado = 'idle'; llamada.pc = null; llamada.stream = null; llamada.pendientes = [];
  btnMic.textContent = '🎤'; btnCam.textContent = '📷';
  renderPestañas();
}

async function obtenerMedia() {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw new Error('sin-soporte');
  const audio = { echoCancellation: true, noiseSuppression: true };
  try {
    return await navigator.mediaDevices.getUserMedia({ audio, video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: 'user' } });
  } catch (e) {
    if (e && (e.name === 'NotFoundError' || e.name === 'OverconstrainedError')) {
      mostrarToast('No se ha detectado cámara: la llamada será solo de audio.');
      return await navigator.mediaDevices.getUserMedia({ audio });
    }
    throw e;
  }
}
function textoErrorMedia(e) {
  if (e && e.message === 'sin-soporte') return 'Este navegador no permite usar cámara y micrófono aquí.';
  if (e && e.name === 'NotAllowedError') return 'No has dado permiso a la cámara y el micrófono. Actívalo en los permisos del navegador y vuelve a intentarlo.';
  return 'No se ha podido usar la cámara o el micrófono. Comprueba que no los esté usando otra aplicación.';
}

function crearConexion(canalId, stream) {
  const pc = new RTCPeerConnection({ iceServers });
  llamada.pc = pc;
  llamada.stream = stream;
  videoLocal.srcObject = stream;
  stream.getTracks().forEach(t => pc.addTrack(t, stream));
  pc.onicecandidate = (e) => { if (e.candidate) socket.emit('llamadaSenal', { canalId, data: { candidate: e.candidate } }); };
  pc.ontrack = (e) => { videoRemoto.srcObject = e.streams[0]; };
  pc.onconnectionstatechange = () => {
    if (llamada.pc !== pc) return;
    if (pc.connectionState === 'connected') {
      clearTimeout(llamada.temporizador);
      llamada.estado = 'activa';
      pintarLlamada();
    } else if (pc.connectionState === 'failed') {
      socket.emit('llamadaColgar', { canalId });
      limpiarLlamada();
      avisar('No se ha podido establecer la conexión de vídeo. Algunas redes (por ejemplo ciertas conexiones móviles o de empresa) no lo permiten.', 'Videollamada');
    }
  };
  llamada.temporizador = setTimeout(() => {
    if (llamada.pc === pc && llamada.estado === 'conectando') {
      socket.emit('llamadaColgar', { canalId });
      limpiarLlamada();
      avisar('La conexión de vídeo ha tardado demasiado. Puede que vuestras redes no permitan la videollamada directa.', 'Videollamada');
    }
  }, 30000);
  return pc;
}

const CONDICIONES_MEDIA_PRIV =
  'Fotos, GIFs y vídeos en este chat privado:\n\n' +
  '• Es totalmente VOLUNTARIO y solo para personas mayores de 18 años. Nadie está obligado a enviar ni a recibir nada.\n' +
  '• Nada se abre solo: cada archivo llega con el botón «Ver» sin pulsar. Quien lo pulsa lo hace bajo su propia responsabilidad.\n' +
  '• Por seguridad, solo se pueden enviar 3 vídeos cada 10 minutos en este chat.\n' +
  '• Cualquiera de los dos puede quitar el permiso cuando quiera.\n' +
  '• Si alguien denuncia el chat, moderación conserva temporalmente una copia de los archivos para revisarlos.';
const btnMediaPriv = document.getElementById('btnMediaPriv');
function pintarMediaPriv() {
  const p = privadoActual();
  if (!p || document.body.dataset.vista !== 'chat') return;
  btnMediaPriv.disabled = !p.conectado;
  btnMediaPriv.textContent = p.mediaActiva ? '📷 Fotos y vídeos: activados · quitar' : (p.mediaPidiendo ? '📷 Esperando respuesta…' : '📷 Permitir fotos y vídeos');
}
setInterval(pintarMediaPriv, 500);
btnMediaPriv.addEventListener('click', async () => {
  const p = privadoActual();
  if (!p || !privadoActivo) return;
  const canalId = privadoActivo;
  if (p.mediaActiva) {
    if (await confirmar('¿Quitar el permiso de fotos, GIFs y vídeos en este chat? Dejaréis de poder enviaros archivos.', { titulo: '📷 Fotos y vídeos', aceptar: 'Quitar permiso' })) socket.emit('privadoMediaQuitar', { canalId });
    return;
  }
  if (p.mediaPidiendo) return;
  const ok = await confirmar(`Vas a pedirle a ${p.conNick} permiso para enviaros fotos, GIFs y vídeos. Solo se activará si acepta.\n\n${CONDICIONES_MEDIA_PRIV}`, { titulo: '📷 Fotos y vídeos en privado', aceptar: 'Pedir permiso' });
  if (!ok || !privados[canalId]) return;
  privados[canalId].mediaPidiendo = true;
  socket.emit('privadoMediaPedir', { canalId });
  setTimeout(() => { if (privados[canalId]) privados[canalId].mediaPidiendo = false; }, 60 * 1000);
});
function avisoEnPrivado(canalId, texto) {
  if (privados[canalId]) recibirPrivado(canalId, { tipo: 'aviso', nick: '', texto, hora: '' });
}
socket.on('privadoMediaSolicitud', async ({ canalId, de }) => {
  if (!privados[canalId]) return;
  const ok = await confirmar(`${de} quiere activar el envío de fotos, GIFs y vídeos en vuestro chat privado. Puedes decir que no sin dar explicaciones.\n\n${CONDICIONES_MEDIA_PRIV}`, { titulo: '📷 Fotos y vídeos en privado', aceptar: 'Aceptar' });
  socket.emit('privadoMediaResponder', { canalId, aceptar: !!ok });
});
socket.on('privadoMediaEstado', ({ canalId, activo, rechazado, por }) => {
  const p = privados[canalId];
  if (!p) return;
  p.mediaPidiendo = false;
  p.mediaActiva = !!activo;
  if (activo) avisoEnPrivado(canalId, '📷 Fotos, GIFs y vídeos activados (voluntario, solo mayores de 18). Cada archivo llega con el botón «Ver» sin pulsar y verlo es responsabilidad de quien lo pulsa. Por seguridad, solo se pueden enviar 3 vídeos cada 10 minutos.');
  else if (rechazado) avisoEnPrivado(canalId, `📷 ${por} ha preferido no activar las fotos y los vídeos.`);
  else avisoEnPrivado(canalId, `📷 ${por} ha quitado el permiso de fotos y vídeos.`);
  pintarMediaPriv();
});
socket.on('mediaPrivada', ({ canalId, nick, id, tipo, mediaUrl, bytes, imagenNombre, hora }) => {
  const item = { tipo, nick, id, mediaUrl, bytes, imagenNombre, hora };
  recibirPrivado(canalId, item);
  setTimeout(() => {
    item.eliminada = true;
    mediaAbierta.delete(id);
    descartarVideoCache(id);
    if (privadoActivo === canalId) renderMensajes();
  }, (tipo === 'video' ? 5 : 3) * 60 * 1000);
});
socket.on('sugerirVideollamada', async ({ canalId }) => {
  if (!privados[canalId] || llamada.estado !== 'idle') return;
  const ok = await confirmar('Os estáis enviando varios vídeos. Una videollamada es más cómoda y ahorra datos (y al servidor, que es gratuito y limitado). ¿Queréis probar con una videollamada?', { titulo: '📹 ¿Mejor una videollamada?', aceptar: 'Pedir videollamada', cancelar: 'Ahora no' });
  if (ok && privados[canalId] && llamada.estado === 'idle') {
    llamada.canalId = canalId;
    llamada.estado = 'solicitando';
    socket.emit('llamadaSolicitar', { canalId });
    pintarLlamada();
  }
});

btnLlamada.addEventListener('click', async () => {
  const p = privadoActual();
  if (!p || llamada.estado !== 'idle') return;
  const ok = await confirmar(`Vas a pedirle a ${p.conNick} una videollamada con cámara y audio. Solo empezará si acepta.\\n\\nLa conexión es directa entre vosotros dos: la otra persona podría llegar a ver tu dirección IP.`, { titulo: '📹 Videollamada', aceptar: 'Pedir videollamada' });
  if (!ok || llamada.estado !== 'idle' || !privados[privadoActivo]) return;
  llamada.canalId = privadoActivo;
  llamada.estado = 'solicitando';
  socket.emit('llamadaSolicitar', { canalId: privadoActivo });
  pintarLlamada();
});
btnCancelarLlamada.addEventListener('click', () => { if (llamada.canalId) socket.emit('llamadaColgar', { canalId: llamada.canalId }); limpiarLlamada(); });
btnRechazarLlamada.addEventListener('click', () => {
  if (llamada.canalId) socket.emit('llamadaResponder', { canalId: llamada.canalId, aceptar: false });
  limpiarLlamada();
});
btnAceptarLlamada.addEventListener('click', async () => {
  const canalId = llamada.canalId;
  if (!canalId || llamada.estado !== 'entrante') return;
  try {
    const stream = await obtenerMedia();
    if (llamada.canalId !== canalId || llamada.estado !== 'entrante') { stream.getTracks().forEach(t => t.stop()); return; }
    llamada.estado = 'conectando';
    crearConexion(canalId, stream);
    socket.emit('llamadaResponder', { canalId, aceptar: true });
    pintarLlamada();
    renderPestañas();
  } catch (e) {
    socket.emit('llamadaResponder', { canalId, aceptar: false });
    limpiarLlamada();
    avisar(textoErrorMedia(e), 'Videollamada');
  }
});
btnColgar.addEventListener('click', () => { if (llamada.canalId) socket.emit('llamadaColgar', { canalId: llamada.canalId }); limpiarLlamada(); });
btnMic.addEventListener('click', () => {
  if (!llamada.stream) return;
  const t = llamada.stream.getAudioTracks()[0];
  if (!t) return;
  t.enabled = !t.enabled;
  btnMic.textContent = t.enabled ? '🎤' : '🔇';
  btnMic.classList.toggle('apagado', !t.enabled);
});
btnCam.addEventListener('click', () => {
  if (!llamada.stream) return;
  const t = llamada.stream.getVideoTracks()[0];
  if (!t) return;
  t.enabled = !t.enabled;
  btnCam.textContent = t.enabled ? '📷' : '🚫';
  btnCam.classList.toggle('apagado', !t.enabled);
});

// Me piden una videollamada
socket.on('llamadaSolicitud', ({ canalId, de }) => {
  if (!privados[canalId] || llamada.estado !== 'idle') { socket.emit('llamadaResponder', { canalId, aceptar: false }); return; }
  llamada.canalId = canalId;
  llamada.estado = 'entrante';
  privados[canalId].nuevo = true;
  avisarMensajePrivadoNuevo();
  mostrarToast(`${de} quiere hacer una videollamada (mira su pestaña privada).`);
  renderPestañas();
});
// Han aceptado mi petición: preparo cámara y envío la oferta
socket.on('llamadaAceptada', async ({ canalId }) => {
  if (llamada.canalId !== canalId || llamada.estado !== 'solicitando') return;
  try {
    const stream = await obtenerMedia();
    if (llamada.canalId !== canalId) { stream.getTracks().forEach(t => t.stop()); return; }
    llamada.estado = 'conectando';
    const pc = crearConexion(canalId, stream);
    pintarLlamada();
    renderPestañas();
    const oferta = await pc.createOffer();
    await pc.setLocalDescription(oferta);
    socket.emit('llamadaSenal', { canalId, data: { sdp: pc.localDescription } });
  } catch (e) {
    socket.emit('llamadaColgar', { canalId });
    limpiarLlamada();
    avisar(textoErrorMedia(e), 'Videollamada');
  }
});
socket.on('llamadaSenal', async ({ canalId, data }) => {
  if (llamada.canalId !== canalId || !llamada.pc || !data) return;
  const pc = llamada.pc;
  try {
    if (data.sdp) {
      await pc.setRemoteDescription(data.sdp);
      if (data.sdp.type === 'offer') {
        const resp = await pc.createAnswer();
        await pc.setLocalDescription(resp);
        socket.emit('llamadaSenal', { canalId, data: { sdp: pc.localDescription } });
      }
      for (const c of llamada.pendientes.splice(0)) await pc.addIceCandidate(c);
    } else if (data.candidate) {
      if (pc.remoteDescription) await pc.addIceCandidate(data.candidate);
      else llamada.pendientes.push(data.candidate);
    }
  } catch (e) { /* una señal suelta que falla no tumba la llamada */ }
});
socket.on('llamadaFin', ({ canalId, motivo }) => {
  if (llamada.canalId !== canalId) return;
  const nombre = privados[canalId] ? privados[canalId].conNick : 'La otra persona';
  const textos = {
    rechazada: `${nombre} ha rechazado la videollamada.`,
    sin_respuesta: `${nombre} no ha respondido a la videollamada.`,
    colgada: 'La videollamada ha terminado.',
    desconexion: 'La videollamada ha terminado porque la otra persona se ha desconectado.',
    privado_cerrado: 'La videollamada ha terminado.'
  };
  limpiarLlamada();
  mostrarToast(textos[motivo] || 'La videollamada ha terminado.');
});

// ================== PANTALLAS: ACCESO / CHAT ==================
const tabLogin = document.getElementById('tabLogin');
const tabRegistro = document.getElementById('tabRegistro');
const filaRepetir = document.getElementById('filaRepetir');
const ayudaRegistro = document.getElementById('ayudaRegistro');
const avisoAcceso = document.getElementById('avisoAcceso');
const estadoConexion = document.getElementById('estadoConexion');
const menuUsuario = document.getElementById('menuUsuario');
const modalMod = document.getElementById('modalMod');
const velo = document.getElementById('velo');
let modoAcceso = 'login';
let yaSaludo = false;
let correoActivo = false;
let estadoCorreoActual = null;
const emailInput = document.getElementById('emailInput');
const filaEmail = document.getElementById('filaEmail');
const filaClave = document.getElementById('filaClave');
const segmentado = document.getElementById('segmentado');
const btnRecuperar = document.getElementById('btnRecuperar');
const btnOlvide = document.getElementById('btnOlvide');
const btnVolverLogin = document.getElementById('btnVolverLogin');
const textoSinCorreo = document.getElementById('textoSinCorreo');
const ayudaRecuperar = document.getElementById('ayudaRecuperar');
const modalCorreo = document.getElementById('modalCorreo');
const avisoCorreo = document.getElementById('avisoCorreo');

function avisarAcceso(texto, correcto) {
  avisoAcceso.textContent = texto || '';
  avisoAcceso.classList.toggle('ok', !!correcto);
}

function avisarError(texto) {
  if (document.body.dataset.vista === 'acceso') avisarAcceso(texto);
  else if (!modalCorreo.classList.contains('oculto')) { avisoCorreo.textContent = texto; avisoCorreo.classList.remove('ok'); }
  else if (!modalEliminar.classList.contains('oculto')) { avisoEliminar.textContent = texto; }
  else avisar(texto, 'Algo no ha ido bien');
}

function fijarModo(modo, conservarAviso) {
  modoAcceso = modo;
  const login = modo === 'login';
  const registro = modo === 'registro';
  const recuperar = modo === 'recuperar';
  tabLogin.classList.toggle('activo', !registro);
  tabRegistro.classList.toggle('activo', registro);
  segmentado.classList.toggle('oculto', recuperar);
  filaEmail.classList.toggle('oculto', !(recuperar || (registro && correoActivo)));
  filaClave.classList.toggle('oculto', recuperar);
  filaRepetir.classList.toggle('oculto', !registro);
  ayudaRegistro.classList.toggle('oculto', !registro);
  ayudaRecuperar.classList.toggle('oculto', !recuperar);
  btnIniciarSesion.classList.toggle('oculto', !login);
  btnRegistrar.classList.toggle('oculto', !registro);
  btnRecuperar.classList.toggle('oculto', !recuperar);
  btnOlvide.classList.toggle('oculto', !(login && correoActivo));
  btnVolverLogin.classList.toggle('oculto', !recuperar);
  textoSinCorreo.classList.toggle('oculto', correoActivo || recuperar);
  contrasenaInput.autocomplete = login ? 'current-password' : 'new-password';
  if (!conservarAviso) avisarAcceso('');
}

function sincronizarRolUI() {
  document.body.classList.toggle('es-staff', esPrivilegiado());
  document.body.classList.toggle('es-admin', miRol === 'admin');
  document.body.classList.toggle('es-registrado', !cuentaConectada.classList.contains('oculto'));
  const nombre = miNick || '…';
  const inicial = nombre.charAt(0).toUpperCase();
  const color = miNick ? colorDeNick(miNick) : '#6D4AFF';
  const miFoto = miNick && document.body.classList.contains('es-registrado') ? urlAvatar(miNick) : null;
  ['avatarInicial', 'menuAvatar'].forEach(id => {
    const el = document.getElementById(id);
    if (miFoto) {
      el.textContent = '';
      el.style.background = `center / cover no-repeat url("${miFoto}")`;
    } else {
      el.textContent = inicial;
      el.style.background = color;
    }
  });
  document.getElementById('chipNick').textContent = nombre;
  document.getElementById('menuNick').textContent = nombre;
}

function cerrarDrawers() { document.body.classList.remove('drawer-salas', 'drawer-gente'); }

function mostrarChat() {
  document.body.dataset.vista = 'chat';
  document.body.classList.remove('acceso-desde-chat');
  // Hasta este momento el servidor no cuenta a la persona como presente ni avisa a nadie de que ha entrado
  if (paseHumano) socket.emit('resolverSuma', { pase: paseHumano }, () => {});
  socket.emit('entrarChat');
  // Quien entra al chat aparece directamente en La Plaza (el staff además entra en Staff y en todas las salas: lo hace el servidor)
  if (!esPrivilegiado() && !salasUnidas.has('plaza')) socket.emit('unirseSala', { salaId: 'plaza' });
  avisarAcceso('');
  sincronizarRolUI();
  chat.scrollTop = chat.scrollHeight;
}

function mostrarAcceso(texto) {
  document.body.dataset.vista = 'acceso';
  document.body.classList.remove('acceso-desde-chat');
  cerrarDrawers();
  menuUsuario.classList.add('oculto');
  modalMod.classList.add('oculto');
  modalCorreo.classList.add('oculto');
  fijarModo('login');
  if (texto) avisarAcceso(texto);
}

tabLogin.addEventListener('click', () => fijarModo('login'));
tabRegistro.addEventListener('click', () => fijarModo('registro'));
[usuarioInput, emailInput, contrasenaInput, document.getElementById('contrasena2Input')].forEach(inp => {
  inp.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    ({ login: btnIniciarSesion, registro: btnRegistrar, recuperar: btnRecuperar })[modoAcceso].click();
  });
});
document.getElementById('verClave').addEventListener('click', (e) => {
  const mostrar = contrasenaInput.type === 'password';
  contrasenaInput.type = mostrar ? 'text' : 'password';
  document.getElementById('contrasena2Input').type = mostrar ? 'text' : 'password';
  e.currentTarget.textContent = mostrar ? '🙈' : '👁';
});
document.getElementById('btnInvitado').addEventListener('click', () => conSuma(mostrarChat));
// Un invitado que ya está dentro puede iniciar sesión o crear cuenta sin salir del chat
document.getElementById('btnCabLogin').addEventListener('click', () => {
  mostrarAcceso();
  document.body.classList.add('acceso-desde-chat');
});
document.getElementById('btnVolverChat').addEventListener('click', mostrarChat);
document.getElementById('verNormasAcceso').addEventListener('click', () => modalNormas.classList.remove('oculto'));

// Estado de conexión (el servidor gratuito de Render puede tardar en despertar)
socket.on('connect', () => { estadoConexion.textContent = 'Conectado'; estadoConexion.classList.add('ok'); });
socket.on('disconnect', () => { estadoConexion.textContent = 'Reconectando…'; estadoConexion.classList.remove('ok'); });

socket.on('sesionIniciada', () => { mostrarChat(); });
socket.on('sesionCerrada', () => { mostrarAcceso(); sincronizarRolUI(); });
socket.on('rolAsignado', sincronizarRolUI);
socket.on('unido', ({ auto }) => { if (!auto) cerrarDrawers(); });

// Si el servidor se reinicia, la sesión en memoria se pierde: volvemos al acceso en limpio
socket.on('bienvenida', () => {
  if (yaSaludo && (document.body.dataset.vista === 'chat' || document.body.classList.contains('acceso-desde-chat'))) {
    const eraInvitado = !document.body.classList.contains('es-registrado');
    salasUnidas.clear();
    salaActiva = null;
    privadoActivo = null;
    miRol = 'usuario';
    Object.keys(mensajesPorSala).forEach(k => delete mensajesPorSala[k]);
    Object.keys(privados).forEach(k => delete privados[k]);
    renderPrivados();
    cuentaAnonima.classList.remove('oculto');
    cuentaConectada.classList.add('oculto');
    etiquetaRol.textContent = '';
    btnAdmin.classList.remove('oculto');
    panelAdmin.classList.add('oculto'); document.getElementById('seccionAuto').classList.add('oculto');
    renderListaSalas();
    limpiarLlamada();
    renderPestañas();
    renderMensajes();
    if (eraInvitado) {
      // Los invitados no tienen cuenta que recuperar: vuelven solos a La Plaza con un nombre nuevo
      mostrarChat();
      mostrarToast('Se ha restablecido la conexión. Has vuelto a La Plaza con un nombre nuevo.');
    } else {
      mostrarAcceso('La conexión se reinició. Vuelve a entrar con tu cuenta para continuar.');
    }
  }
  yaSaludo = true;
  sincronizarRolUI();
});

// Menú de usuario
document.getElementById('btnUsuario').addEventListener('click', (e) => {
  e.stopPropagation();
  menuUsuario.classList.toggle('oculto');
});
menuUsuario.addEventListener('click', (e) => { if (e.target.closest('button')) menuUsuario.classList.add('oculto'); });
document.addEventListener('click', (e) => { if (!menuUsuario.contains(e.target)) menuUsuario.classList.add('oculto'); });

// Panel de moderación (modal, solo staff)
let intervaloEquipo = null;
// ================== RESPUESTA AUTOMÁTICA DEL STAFF (solo privados) ==================
const seccionAuto = document.getElementById('seccionAuto');
let autoTemporizador = null;
function pintarEstadoAuto(est) {
  const txt = document.getElementById('autoEstado');
  const btn = document.getElementById('btnAutoOcupado');
  if (autoTemporizador) { clearInterval(autoTemporizador); autoTemporizador = null; }
  if (est && est.ocupado) {
    const poner = () => {
      const min = Math.max(0, Math.ceil((est.hasta - Date.now()) / 60000));
      txt.textContent = `🟠 Ocupado/a: quien te escriba por privado recibirá tu respuesta automática (quedan ${min} min).`;
    };
    poner();
    autoTemporizador = setInterval(poner, 15000);
    btn.textContent = 'Volver a estar disponible';
    btn.dataset.modo = 'libre';
  } else {
    txt.textContent = '🟢 Disponible: no se envía ninguna respuesta automática.';
    btn.textContent = 'Ponerme como ocupado/a';
    btn.dataset.modo = 'ocupar';
  }
}
socket.on('autorespuestaConfig', ({ frases, ocupado, hasta, guardado }) => {
  document.getElementById('autoFrase1').value = frases[0];
  document.getElementById('autoFrase2').value = frases[1];
  pintarEstadoAuto({ ocupado, hasta });
  if (guardado) mostrarToast('Frases guardadas.');
});
socket.on('autorespuestaEstado', pintarEstadoAuto);
document.getElementById('btnAutoOcupado').addEventListener('click', (e) => {
  if (e.currentTarget.dataset.modo === 'libre') socket.emit('liberarme');
  else socket.emit('ocuparme', { minutos: document.getElementById('autoMinutos').value, frase: Number(document.getElementById('autoQueFrase').value) });
});
document.getElementById('btnAutoGuardar').addEventListener('click', () => {
  socket.emit('guardarAutorespuesta', { frases: [document.getElementById('autoFrase1').value, document.getElementById('autoFrase2').value] });
});
socket.on('autorespuestaPrivado', ({ canalId, de, rol, texto }) => {
  avisoEnPrivado(canalId, `${simboloRol(rol)} ${de} · 🤖 Respuesta automática: ${texto}`);
});

// ================== CUENTAS REGISTRADAS (STAFF) ==================
const listaCuentasEl = document.getElementById('listaCuentas');
const fechaCuenta = (iso) => iso ? new Date(iso).toLocaleDateString('es-ES', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'Europe/Madrid' }) + ' · ' + new Date(iso).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Madrid' }) : 'fecha desconocida';
socket.on('listaCuentas', ({ total, mostradas, cuentas }) => {
  document.getElementById('cuentasTotal').textContent = `(${total})`;
  listaCuentasEl.innerHTML = cuentas.length
    ? cuentas.map(c => `<div class="cuenta-fila"><span class="cuenta-nombre">${c.rol === 'admin' ? '👑 ' : c.rol === 'moderador' ? '🛡️ ' : ''}${c.revisar ? '<span title="El nombre podría sugerir un menor: revisar">⚠️</span> ' : ''}${escapar(c.usuario)}</span><span class="cuenta-fecha">${fechaCuenta(c.creado)}</span>${c.rol === 'admin' ? '' : `<span class="cuenta-acciones" data-usuario="${escapar(c.usuario)}">${c.foto ? `<img src="${urlAvatar(c.usuario) || ''}" alt="Foto" width="28" height="28"><button type="button" data-accion="avisar">Avisar</button><button type="button" data-accion="quitarFoto">Quitar foto</button>` : ''}${miRol === 'admin' ? '<button type="button" data-accion="eliminar">Eliminar</button>' : ''}</span>`}</div>`).join('') + (total > mostradas && !document.getElementById('cuentasBuscar').value ? `<p class="ayuda">Se muestran las ${mostradas} más recientes. Usa el buscador para encontrar otras.</p>` : '')
    : '<p class="ayuda">No hay cuentas que coincidan.</p>';
});
let cuentasTemporizador = null;
document.getElementById('cuentasBuscar').addEventListener('input', (e) => {
  clearTimeout(cuentasTemporizador);
  cuentasTemporizador = setTimeout(() => socket.emit('pedirCuentas', { busqueda: e.target.value }), 300);
});

document.getElementById('btnPanelMod').addEventListener('click', () => {
  modalMod.classList.remove('oculto');
  socket.emit('pedirCuentas', { busqueda: document.getElementById('cuentasBuscar').value });
  socket.emit('pedirAutorespuesta');
  socket.emit('pedirUsuarios');
  socket.emit('pedirEquipo');
  socket.emit('pedirImagenes');
  if (esPrivilegiado()) socket.emit('pedirAvataresPendientes');
  clearInterval(intervaloEquipo);
  // Mientras el panel está abierto, la lista se refresca sola cada pocos segundos
  intervaloEquipo = setInterval(() => {
    if (modalMod.classList.contains('oculto')) { clearInterval(intervaloEquipo); return; }
    socket.emit('pedirEquipo');
    socket.emit('pedirImagenes');
    if (esPrivilegiado()) socket.emit('pedirAvataresPendientes');
  }, 8000);
});

socket.on('listaEquipo', ({ equipo, porSala, moderadores, maxModeradores }) => {
  document.getElementById('tituloEquipo').textContent = `🛡️ Equipo de moderación · ${moderadores}/${maxModeradores} moderadores`;
  document.getElementById('listaEquipo').innerHTML = equipo.length
    ? equipo.map(e => {
        const donde = !e.conectado ? 'desconectado' : (e.salas.length ? 'en ' + e.salas.map(escapar).join(', ') : 'conectado, sin entrar en ninguna sala');
        return `<div class="fila-equipo"><span class="punto-conexion ${e.conectado ? 'online' : 'ausente'}"></span>` +
               `<span class="equipo-nombre">${escapar(e.usuario)} <small>· ${e.rol === 'admin' ? 'admin' : 'moderador'}</small></span>` +
               `<span class="equipo-detalle">${donde}</span></div>`;
      }).join('')
    : '<p class="ayuda">Todavía no hay moderadores.</p>';
  document.getElementById('listaCoberturaSalas').innerHTML = porSala.length
    ? porSala.map(sl => {
        const hayStaff = sl.personasLista.some(x => x.rol !== 'usuario');
        const alerta = hayStaff ? '' : '<span class="equipo-alerta">⚠️ sin moderación presente</span>';
        const gente = sl.personasLista.length
          ? sl.personasLista.map(x => `<span class="chip-persona${x.rol === 'usuario' ? '' : ' chip-staff'}">${x.rol === 'admin' ? '👑 ' : (x.rol === 'moderador' ? '🛡️ ' : '')}${escapar(x.nick)}</span>`).join('')
          : '<span class="ayuda">Nadie ahora mismo</span>';
        return `<div class="fila-sala-panel"><div class="fila-equipo"><span class="equipo-nombre">${escapar(sl.nombre)} <small>· ${sl.personas} ${sl.personas === 1 ? 'persona' : 'personas'}</small></span>` +
               `<span class="equipo-detalle">${alerta}</span></div><div class="chips-personas">${gente}</div></div>`;
      }).join('')
    : '<p class="ayuda">No hay salas abiertas ahora mismo.</p>';
});
document.getElementById('btnCerrarMod').addEventListener('click', () => modalMod.classList.add('oculto'));
modalMod.addEventListener('click', (e) => { if (e.target === modalMod) modalMod.classList.add('oculto'); });

// Cajones laterales en móvil
document.getElementById('btnMenuSalas').addEventListener('click', () => {
  document.body.classList.remove('drawer-gente');
  document.body.classList.toggle('drawer-salas');
});
document.getElementById('btnMenuGente').addEventListener('click', () => {
  document.body.classList.remove('drawer-salas');
  document.body.classList.toggle('drawer-gente');
});
velo.addEventListener('click', cerrarDrawers);
document.querySelectorAll('.cerrar-drawer').forEach(b => b.addEventListener('click', cerrarDrawers));
listaSalasEl.addEventListener('click', (e) => {
  if (e.target.closest('button') && !e.target.closest('.btn-borrar-sala')) cerrarDrawers();
});


// ================== CORREO DE RECUPERACIÓN ==================
function aplicarConfigCorreo() {
  document.body.classList.toggle('correo-activo', correoActivo);
  fijarModo(modoAcceso, true);
}
socket.on('configCuenta', (d) => { correoActivo = !!(d && d.recuperacion); aplicarConfigCorreo(); });

btnOlvide.addEventListener('click', () => fijarModo('recuperar'));
btnVolverLogin.addEventListener('click', () => fijarModo('login'));

btnRecuperar.addEventListener('click', async () => {
  const usuario = usuarioInput.value.trim();
  const email = emailInput.value.trim();
  if (!usuario || !email) { avisarAcceso('Escribe tu usuario y tu correo.'); return; }
  btnRecuperar.disabled = true;
  try {
    const r = await fetch('/api/cuenta/recuperar', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ usuario, email })
    });
    const d = await r.json().catch(() => ({}));
    avisarAcceso(r.ok ? d.mensaje : (d.error || 'No se pudo enviar. Inténtalo de nuevo.'), r.ok);
  } catch (e) {
    avisarAcceso('No se pudo conectar con el servidor.');
  }
  setTimeout(() => { btnRecuperar.disabled = false; }, 20000);
});

let temporizadorToast = null;
function mostrarToast(texto) {
  const t = document.getElementById('toast');
  t.textContent = texto;
  t.classList.remove('oculto');
  clearTimeout(temporizadorToast);
  temporizadorToast = setTimeout(() => t.classList.add('oculto'), 7000);
}

function pintarEstadoCorreo() {
  const el = document.getElementById('estadoCorreo');
  const d = estadoCorreoActual;
  if (!d || !d.email) el.textContent = 'Todavía no tienes un correo de recuperación. Sin él, si olvidas la contraseña tendrías que pedírsela al administrador.';
  else if (d.verificado) el.textContent = `✅ Correo confirmado: ${d.email}. Puedes cambiarlo escribiendo otro abajo.`;
  else el.textContent = `⏳ Pendiente de confirmar: ${d.email}. Abre el enlace que te enviamos (mira también el spam).`;
}

socket.on('estadoCorreo', (d) => {
  estadoCorreoActual = d;
  if (!modalCorreo.classList.contains('oculto')) pintarEstadoCorreo();
});

socket.on('correoGuardado', (d) => {
  document.getElementById('correoClaveInput').value = '';
  const texto = d.enviado
    ? '📧 Te hemos enviado un correo para confirmar tu dirección. Revisa también el spam.'
    : '⚠️ No hemos podido enviar el correo ahora mismo. Inténtalo más tarde desde "Correo de recuperación".';
  if (!modalCorreo.classList.contains('oculto')) {
    avisoCorreo.textContent = texto;
    avisoCorreo.classList.toggle('ok', !!d.enviado);
    pintarEstadoCorreo();
  } else {
    mostrarToast(texto);
  }
});

document.getElementById('btnCorreo').addEventListener('click', () => {
  pintarEstadoCorreo();
  avisoCorreo.textContent = '';
  document.getElementById('correoNuevoInput').value = '';
  document.getElementById('correoClaveInput').value = '';
  modalCorreo.classList.remove('oculto');
});
document.getElementById('btnCerrarCorreo').addEventListener('click', () => modalCorreo.classList.add('oculto'));
modalCorreo.addEventListener('click', (e) => { if (e.target === modalCorreo) modalCorreo.classList.add('oculto'); });

document.getElementById('btnGuardarCorreo').addEventListener('click', (e) => {
  const email = document.getElementById('correoNuevoInput').value.trim();
  const contrasena = document.getElementById('correoClaveInput').value;
  if (!email || !contrasena) { avisoCorreo.textContent = 'Escribe el correo y tu contraseña.'; avisoCorreo.classList.remove('ok'); return; }
  avisoCorreo.textContent = '';
  const boton = e.currentTarget;
  boton.disabled = true;
  setTimeout(() => { boton.disabled = false; }, 4000);
  socket.emit('guardarCorreo', { email, contrasena });
});


// ================== ELIMINAR CUENTA ==================
const modalEliminar = document.getElementById('modalEliminar');
const avisoEliminar = document.getElementById('avisoEliminar');
// ================== CAMBIAR CONTRASEÑA ==================
const modalClave = document.getElementById('modalClave');
const avisoClave = document.getElementById('avisoClave');
const camposClave = ['claveActual', 'claveNueva', 'claveNueva2'].map(id => document.getElementById(id));
function abrirCambioClave() {
  camposClave.forEach(c => { c.value = ''; c.type = 'password'; });
  document.getElementById('claveVer').checked = false;
  avisoClave.textContent = '';
  avisoClave.classList.remove('ok');
  document.getElementById('menuUsuario').classList.add('oculto');
  modalClave.classList.remove('oculto');
  camposClave[0].focus();
}
document.getElementById('btnCambiarClave').addEventListener('click', abrirCambioClave);
document.getElementById('btnCerrarClave').addEventListener('click', () => modalClave.classList.add('oculto'));
modalClave.addEventListener('click', (e) => { if (e.target === modalClave) modalClave.classList.add('oculto'); });
document.getElementById('claveVer').addEventListener('change', (e) => camposClave.forEach(c => { c.type = e.target.checked ? 'text' : 'password'; }));
document.getElementById('btnConfirmarClave').addEventListener('click', (e) => {
  const [actual, nueva, nueva2] = camposClave.map(c => c.value);
  if (!actual) { avisoClave.textContent = 'Escribe tu contraseña actual.'; return; }
  if (nueva.length < 8) { avisoClave.textContent = 'La contraseña nueva debe tener al menos 8 caracteres.'; return; }
  if (nueva !== nueva2) { avisoClave.textContent = 'Las dos contraseñas nuevas no coinciden.'; return; }
  if (nueva === actual) { avisoClave.textContent = 'La contraseña nueva tiene que ser distinta de la actual.'; return; }
  avisoClave.textContent = '';
  const boton = e.currentTarget;
  boton.disabled = true;
  setTimeout(() => { boton.disabled = false; }, 2500);
  socket.emit('cambiarContrasena', { actual, nueva });
});
socket.on('errorCambioContrasena', (t) => { avisoClave.classList.remove('ok'); avisoClave.textContent = t; });
socket.on('contrasenaCambiada', ({ otrasSesionesCerradas }) => {
  camposClave.forEach(c => { c.value = ''; });
  modalClave.classList.add('oculto');
  avisar('Tu contraseña se ha cambiado correctamente. Úsala la próxima vez que inicies sesión.' + (otrasSesionesCerradas ? '\n\nSe han cerrado las sesiones que tenías abiertas en otros dispositivos.' : ''), '🔑 Contraseña cambiada');
});
// Recomendación mensual (nunca obligatoria): solo si hace 30 días o más que no se cambia y no se ha pospuesto
socket.on('estadoContrasena', async ({ dias, recordar }) => {
  if (!recordar) return;
  await new Promise(r => setTimeout(r, 2500));
  const cuando = dias >= 999 ? 'Hace tiempo' : `Hace ${dias} días`;
  const ok = await dialogo({ titulo: '🔑 Te recomendamos cambiar tu contraseña', texto: `${cuando} que no cambias tu contraseña. Por seguridad te recomendamos cambiarla una vez al mes. No es obligatorio y puedes hacerlo cuando quieras desde el menú de tu nombre.`, aceptar: 'Cambiarla ahora', cancelar: 'Más tarde' });
  if (ok) abrirCambioClave(); else socket.emit('posponerRecordatorioContrasena');
});

document.getElementById('btnEliminarCuenta').addEventListener('click', () => {
  document.getElementById('eliminarClaveInput').value = '';
  document.getElementById('eliminarConfirma').checked = false;
  avisoEliminar.textContent = '';
  modalEliminar.classList.remove('oculto');
});
document.getElementById('btnCerrarEliminar').addEventListener('click', () => modalEliminar.classList.add('oculto'));
modalEliminar.addEventListener('click', (e) => { if (e.target === modalEliminar) modalEliminar.classList.add('oculto'); });
document.getElementById('btnConfirmarEliminar').addEventListener('click', (e) => {
  const clave = document.getElementById('eliminarClaveInput').value;
  if (!clave) { avisoEliminar.textContent = 'Escribe tu contraseña.'; return; }
  if (!document.getElementById('eliminarConfirma').checked) { avisoEliminar.textContent = 'Marca la casilla para confirmar.'; return; }
  avisoEliminar.textContent = '';
  const boton = e.currentTarget;
  boton.disabled = true;
  setTimeout(() => { boton.disabled = false; }, 3000);
  socket.emit('eliminarCuenta', { contrasena: clave });
});
socket.on('cuentaEliminada', () => {
  modalEliminar.classList.add('oculto');
  document.getElementById('eliminarClaveInput').value = '';
  // el servidor ya cerró la sesión: la pantalla de acceso está visible
  avisarAcceso('Tu cuenta y tus datos se han eliminado.', true);
});

// ================== REVISIÓN DE IMÁGENES (STAFF) ==================
const listaImagenes = document.getElementById('listaImagenes');
const modalImagen = document.getElementById('modalImagen');
let imagenActual = null;
function tiempoRelativo(ms) {
  const m = Math.round((Date.now() - ms) / 60000);
  if (m < 1) return 'ahora mismo';
  if (m < 60) return `hace ${m} min`;
  return `hace ${Math.floor(m / 60)} h`;
}
socket.on('listaImagenes', (lista) => {
  listaImagenes.innerHTML = lista.length
    ? lista.map(i => `<div class="fila-equipo"><span class="equipo-nombre">${i.video ? '🎬 ' : (i.gif ? '🎞️ ' : '')}${escapar(i.nick)} <small>· ${escapar(i.sala)}</small></span>` +
        `<span class="equipo-detalle">${tiempoRelativo(i.fecha)} <button type="button" class="btn-ver-imagen" data-id="${escapar(i.id)}">Ver</button></span></div>`).join('')
    : '<p class="ayuda">No hay imágenes guardadas ahora mismo.</p>';
});
listaImagenes.addEventListener('click', (e) => {
  const b = e.target.closest('.btn-ver-imagen');
  if (b) socket.emit('verImagen', { id: b.dataset.id });
});
socket.on('imagenModeracion', (d) => {
  imagenActual = d;
  const visorImgEl = document.getElementById('visorImg');
  const visorVidEl = document.getElementById('visorVid');
  const esV = d.kind === 'video';
  visorImgEl.classList.toggle('oculto', esV);
  visorVidEl.classList.toggle('oculto', !esV);
  if (esV) { visorVidEl.src = d.url; } else { visorVidEl.pause(); visorVidEl.removeAttribute('src'); visorImgEl.src = d.url; }
  document.getElementById('visorInfo').textContent = `Enviada por ${d.nick} en "${d.sala}" ${tiempoRelativo(d.fecha)}.`;
  modalImagen.classList.remove('oculto');
});
function cerrarVisorImagen() { document.getElementById('visorVid').pause(); modalImagen.classList.add('oculto'); }
document.getElementById('btnCerrarImagen').addEventListener('click', cerrarVisorImagen);
modalImagen.addEventListener('click', (e) => { if (e.target === modalImagen) cerrarVisorImagen(); });
document.getElementById('btnGuardarImagen').addEventListener('click', () => {
  if (!imagenActual) return;
  if (imagenActual.url) {
    const ext = imagenActual.kind === 'video' ? 'mp4' : (imagenActual.kind === 'gif' ? 'gif' : 'jpg');
    const av = document.createElement('a');
    av.href = imagenActual.url;
    av.download = `${imagenActual.kind}-${String(imagenActual.nick).replace(/[^\w-]/g, '')}-${Date.now()}.${ext}`;
    document.body.appendChild(av);
    av.click();
    av.remove();
    mostrarToast('Archivo guardado en tu dispositivo.');
    return;
  }
  const m = /^data:image\/([a-z0-9+.-]+);/i.exec(imagenActual.dataUrl) || [];
  const ext = ({ jpeg: 'jpg', 'svg+xml': 'svg' })[m[1]] || m[1] || 'png';
  const f = new Date(imagenActual.fecha || Date.now());
  const marca = `${f.getFullYear()}${String(f.getMonth() + 1).padStart(2, '0')}${String(f.getDate()).padStart(2, '0')}-${String(f.getHours()).padStart(2, '0')}${String(f.getMinutes()).padStart(2, '0')}`;
  const a = document.createElement('a');
  a.href = imagenActual.dataUrl;
  a.download = `imagen-${String(imagenActual.nick).replace(/[^\w-]/g, '')}-${marca}.${ext}`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  mostrarToast('Imagen guardada en tu dispositivo.');
});
document.getElementById('btnRetirarImagen').addEventListener('click', () => {
  if (!imagenActual) return;
  socket.emit('eliminarMensaje', { salaId: imagenActual.salaId, mensajeId: imagenActual.id });
  mostrarToast('Retirado del chat. La copia sigue guardada hasta que caduque.');
  cerrarVisorImagen();
});
document.getElementById('btnBloquearAutor').addEventListener('click', () => {
  if (!imagenActual) return;
  abrirBloqueo(imagenActual.nick, 'Imágenes no permitidas');
});

// ================== DIAGNÓSTICO DE IP (ADMIN) ==================
document.getElementById('btnDiagIP').addEventListener('click', () => socket.emit('diagnosticoIP'));
socket.on('diagnosticoIP', (d) => {
  const salida = document.getElementById('salidaDiagIP');
  salida.textContent =
    `Memoria del servidor: ${d.memoriaMB} MB${d.memoriaAlta ? ' (ALTA: no se aceptan subidas)' : ''}\n` +
    `Archivos en memoria:   ${d.archivos} (${d.archivosMB} MB)\n` +
    `IP que usa el chat:    ${d.detectada || '—'}\n` +
    `CF-Connecting-IP:      ${d.cf || '—'}\n` +
    `X-Forwarded-For:       ${d.xff || '—'}\n` +
    `Conexión directa:      ${d.directa || '—'}`;
  salida.classList.remove('oculto');
});


// ================== BLOQUEAR CON MOTIVO Y DURACIÓN (STAFF) ==================
const modalBloqueo = document.getElementById('modalBloqueo');
const pastillasBloqueo = Array.from(document.querySelectorAll('#bloqueoPastillas .pastilla'));
const btnConfirmarBloqueo = document.getElementById('btnConfirmarBloqueo');
let bloqueoNick = null;
let bloqueoHoras = 24;
let bloqueoSugeridas = null;
const NOMBRE_HORAS = { 24: '24 horas', 72: '72 horas', 168: '1 semana' };

function elegirHorasBloqueo(horas) {
  bloqueoHoras = horas;
  pastillasBloqueo.forEach(b => {
    const activa = Number(b.dataset.horas) === horas;
    b.classList.toggle('activa', activa);
    b.setAttribute('aria-checked', activa ? 'true' : 'false');
  });
  btnConfirmarBloqueo.textContent = `Bloquear ${NOMBRE_HORAS[horas]}`;
}
function marcarSugerida(horas) {
  bloqueoSugeridas = horas;
  pastillasBloqueo.forEach(b => {
    const base = NOMBRE_HORAS[Number(b.dataset.horas)];
    b.textContent = Number(b.dataset.horas) === horas ? `★ ${base}` : base;
  });
}
pastillasBloqueo.forEach(b => b.addEventListener('click', () => elegirHorasBloqueo(Number(b.dataset.horas))));

function abrirBloqueo(nick, motivoPorDefecto) {
  bloqueoNick = nick;
  document.getElementById('bloqueoResumen').textContent = `Vas a bloquear a ${nick}. Solo funciona si sigue conectado.`;
  document.getElementById('bloqueoPrevia').textContent = 'Calculando lo que le corresponde por su historial…';
  document.getElementById('bloqueoMotivo').value = motivoPorDefecto || 'Falta de respeto';
  marcarSugerida(null);
  elegirHorasBloqueo(24);
  modalBloqueo.classList.remove('oculto');
  socket.emit('previsualizarBloqueo', { nickObjetivo: nick });
}
socket.on('previaBloqueo', (d) => {
  if (d.nick !== bloqueoNick) return;
  document.getElementById('bloqueoPrevia').textContent =
    `Por su historial (${d.previos} bloqueo${d.previos === 1 ? '' : 's'} anterior${d.previos === 1 ? '' : 'es'} de ${d.registrado ? 'esta cuenta y su IP' : 'esta IP'}) le corresponde: ${d.duracion}.`;
  marcarSugerida(d.horas);
  elegirHorasBloqueo(d.horas);
});
document.getElementById('btnCerrarBloqueo').addEventListener('click', () => modalBloqueo.classList.add('oculto'));
modalBloqueo.addEventListener('click', (e) => { if (e.target === modalBloqueo) modalBloqueo.classList.add('oculto'); });
btnConfirmarBloqueo.addEventListener('click', () => {
  if (!bloqueoNick) return;
  socket.emit('banearIP', { nickObjetivo: bloqueoNick, motivo: document.getElementById('bloqueoMotivo').value, horas: bloqueoHoras });
  modalBloqueo.classList.add('oculto');
  modalImagen.classList.add('oculto');
  mostrarToast(`${bloqueoNick} bloqueado ${NOMBRE_HORAS[bloqueoHoras]}.`);
  setTimeout(() => socket.emit('pedirBaneados'), 500);
});

// ================== RESPONDER Y REACCIONAR ==================
const REACCIONES = ['👍', '❤️', '😂', '😮', '😢', '🙏'];
let respondiendoA = null;
const barraRespuesta = document.getElementById('barraRespuesta');
const selectorReaccion = document.getElementById('selectorReaccion');
selectorReaccion.innerHTML = REACCIONES.map(e => `<button type="button" class="emoji-reaccion" data-emoji="${e}">${e}</button>`).join('');

function citaHTML(item) {
  if (!item.respuesta) return '';
  const r = item.respuesta;
  return `<div class="cita" data-ir="${escapar(r.id)}"><b style="color:${colorDeNick(r.nick)}">${escapar(r.nick)}</b><span>${escapar(r.texto)}</span></div>`;
}
function reaccionesHTML(item) {
  const r = item.reacciones || {};
  const emojis = Object.keys(r).filter(e => r[e].length);
  if (!emojis.length) return '';
  return `<div class="reacciones">${emojis.map(e =>
    `<button type="button" class="chip-reaccion${r[e].includes(miNick) ? ' mia' : ''}" data-emoji="${e}" data-id="${escapar(item.id)}" title="${escapar(r[e].join(', '))}">${e} ${r[e].length}</button>`
  ).join('')}</div>`;
}
function agregarAcciones(div, item, textoReporte) {
  const barra = document.createElement('div');
  barra.className = 'acciones-msg';
  if (item.id && !String(item.id).startsWith('bot_')) {
    [['responder', '↩', 'Responder'], ['reaccionar', '😊', 'Reaccionar']].forEach(([accion, icono, titulo]) => {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'btn-accion'; b.dataset.accion = accion; b.dataset.id = item.id; b.title = titulo; b.textContent = icono;
      barra.appendChild(b);
    });
  }
  if (item.nick !== miNick) barra.appendChild(crearBotonReportar(item.nick, textoReporte));
  // En las salas normales no se ofrece silenciar al staff (para no perderse avisos de moderación); en la sala Staff sí, como en el resto de salas
  if (item.nick !== miNick && (salaActiva === 'staff' || (item.rol !== 'admin' && item.rol !== 'moderador')) && !String(item.id).startsWith('bot_')) barra.appendChild(crearBotonSilenciar(item.nick));
  if (esPrivilegiado() && item.id) barra.appendChild(crearBotonEliminar(item.id));
  if (barra.children.length) div.appendChild(barra);
}

function limpiarRespuesta() {
  respondiendoA = null;
  barraRespuesta.classList.add('oculto');
}
function empezarRespuesta(item) {
  respondiendoA = { salaId: salaActiva, id: item.id, nick: item.nick };
  document.getElementById('textoRespuesta').textContent = `↩ Respondiendo a ${item.nick}: ${item.tipo === 'imagen' ? '📷 Imagen' : (item.tipo === 'gif' ? '🎞️ GIF' : item.tipo === 'video' ? '🎬 Vídeo' : String(item.texto).slice(0, 60))}`;
  barraRespuesta.classList.remove('oculto');
  entrada.focus();
}
document.getElementById('btnCancelarRespuesta').addEventListener('click', limpiarRespuesta);
entrada.addEventListener('keydown', (e) => { if (e.key === 'Escape') limpiarRespuesta(); });

function cerrarSelectorReaccion() { selectorReaccion.classList.add('oculto'); }
function abrirSelectorReaccion(boton, mensajeId) {
  selectorReaccion.dataset.id = mensajeId;
  selectorReaccion.classList.remove('oculto');
  const r = boton.getBoundingClientRect();
  const ancho = selectorReaccion.offsetWidth;
  selectorReaccion.style.top = Math.max(8, r.top - 52) + 'px';
  selectorReaccion.style.left = Math.min(window.innerWidth - ancho - 8, Math.max(8, r.left - ancho / 2)) + 'px';
}
selectorReaccion.addEventListener('click', (e) => {
  const b = e.target.closest('.emoji-reaccion');
  if (!b) return;
  socket.emit('reaccionar', { salaId: salaActiva, mensajeId: selectorReaccion.dataset.id, emoji: b.dataset.emoji });
  cerrarSelectorReaccion();
});
document.addEventListener('click', (e) => {
  const ruta = e.composedPath();
  if (!ruta.includes(selectorReaccion) && !ruta.some(n => n.classList && n.classList.contains('btn-accion'))) cerrarSelectorReaccion();
});

chat.addEventListener('click', (e) => {
  const accion = e.target.closest('.btn-accion');
  if (accion) {
    if (accion.dataset.accion === 'reaccionar') { abrirSelectorReaccion(accion, accion.dataset.id); return; }
    const item = (mensajesPorSala[salaActiva] || []).find(m => m.id === accion.dataset.id);
    if (item) empezarRespuesta(item);
    return;
  }
  const chip = e.target.closest('.chip-reaccion');
  if (chip) { socket.emit('reaccionar', { salaId: salaActiva, mensajeId: chip.dataset.id, emoji: chip.dataset.emoji }); return; }
  const cita = e.target.closest('.cita');
  if (cita) {
    const destino = Array.from(chat.querySelectorAll('[data-msg-id]')).find(n => n.dataset.msgId === cita.dataset.ir);
    if (destino) {
      destino.scrollIntoView({ block: 'center', behavior: 'smooth' });
      destino.classList.add('resaltado');
      setTimeout(() => destino.classList.remove('resaltado'), 1600);
    }
    return;
  }
  // En pantallas táctiles, tocar un mensaje muestra sus acciones
  const m = e.target.closest('.mensaje');
  if (m && !e.target.closest('button, a, img')) {
    chat.querySelectorAll('.mensaje.activo').forEach(x => { if (x !== m) x.classList.remove('activo'); });
    m.classList.toggle('activo');
  }
});

socket.on('reacciones', ({ salaId, mensajeId, reacciones }) => {
  const item = (mensajesPorSala[salaId] || []).find(m => m.id === mensajeId);
  if (!item) return;
  item.reacciones = reacciones;
  if (salaVisible(salaId)) {
    const alFinal = chat.scrollHeight - chat.scrollTop - chat.clientHeight < 40;
    renderMensajes(alFinal ? undefined : chat.scrollTop);
  }
});


// ================== MI ESTADO (disponible / ausente / no molestar) ==================
// "Ausente" se pone solo tras 5 minutos sin actividad (o con la pestaña oculta más de 2 minutos) y se quita en cuanto vuelves.
(function () {
  const sel = document.getElementById('selEstado');
  if (!sel) return;
  let estadoActual = 'disponible';
  let automatico = false;
  let ultimaActividad = Date.now();
  let ocultaDesde = 0;
  const poner = (estado, auto) => {
    if (estado === estadoActual && auto === automatico) return;
    estadoActual = estado; automatico = !!auto; sel.value = estado;
    if (document.body.dataset.vista === 'chat') socket.emit('cambiarEstado', { estado });
  };
  sel.addEventListener('change', () => poner(sel.value, false));
  const actividad = () => {
    ultimaActividad = Date.now();
    if (automatico && estadoActual === 'ausente') poner('disponible', false);
  };
  ['mousemove', 'keydown', 'touchstart', 'click', 'scroll'].forEach(ev => window.addEventListener(ev, actividad, { passive: true }));
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) ocultaDesde = Date.now();
    else { ocultaDesde = 0; actividad(); }
  });
  setInterval(() => {
    if (document.body.dataset.vista !== 'chat' || estadoActual !== 'disponible') return;
    const inactivo = Date.now() - ultimaActividad > 5 * 60 * 1000;
    const oculto = ocultaDesde && Date.now() - ocultaDesde > 2 * 60 * 1000;
    if (inactivo || oculto) poner('ausente', true);
  }, 20 * 1000);
  // Tras reconectar o cerrar sesion el servidor empieza en "disponible"
  socket.on('bienvenida', () => { estadoActual = 'disponible'; automatico = false; sel.value = 'disponible'; });
  socket.on('sesionCerrada', () => { estadoActual = 'disponible'; automatico = false; sel.value = 'disponible'; });
  socket.on('sesionIniciada', () => { if (estadoActual !== 'disponible') socket.emit('cambiarEstado', { estado: estadoActual }); });
})();


// ================== APP INSTALABLE ==================
(function () {
  if ('serviceWorker' in navigator) window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));
  const btn = document.getElementById('btnInstalar');
  if (!btn) return;
  const instalada = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  const esIOS = /iphone|ipad|ipod/i.test(navigator.userAgent);
  let evento = null;
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); evento = e; if (!instalada()) btn.classList.remove('oculto'); });
  window.addEventListener('appinstalled', () => { evento = null; btn.classList.add('oculto'); mostrarToast('¡App instalada! La encontrarás en la pantalla de inicio.'); });
  // En iPhone y iPad no existe el botón automático: se explica cómo hacerlo a mano
  if (esIOS && !instalada()) btn.classList.remove('oculto');
  btn.addEventListener('click', async () => {
    document.getElementById('menuUsuario').classList.add('oculto');
    if (evento) { evento.prompt(); await evento.userChoice.catch(() => {}); evento = null; btn.classList.add('oculto'); return; }
    avisar('En iPhone o iPad: abre este chat con Safari, pulsa el botón Compartir (el cuadrado con la flecha hacia arriba) y elige «Añadir a pantalla de inicio».', '📲 Instalar la app');
  });
})();

// ================== AYUDA DE /me ==================
document.getElementById('btnAyudaMe').addEventListener('click', () => {
  document.getElementById('menuUsuario').classList.add('oculto');
  avisar('Sirve para contar lo que estás haciendo. Escribe /me, deja un espacio y añade la acción. Ejemplo: si escribes «/me se va a por un café», en la sala saldrá «* TuNombre se va a por un café». Solo funciona en las salas y tiene las mismas normas que cualquier mensaje.', '💬 Cómo usar /me');
});


// ================== SUMA PARA ENTRAR ==================
var paseHumano = '';
const cajaSuma = document.getElementById('cajaSuma');
const sumaInput = document.getElementById('sumaInput');
function nuevaSuma() {
  socket.emit('pedirSuma', ({ a, b }) => {
    document.getElementById('sumaTexto').textContent = `Para entrar: ¿cuánto es ${a} + ${b}?`;
    sumaInput.value = '';
  });
}
function conSuma(seguir) {
  if (paseHumano) {
    socket.emit('resolverSuma', { pase: paseHumano }, (r) => {
      if (r.ok) return seguir();
      paseHumano = ''; cajaSuma.classList.remove('oculto'); nuevaSuma();
    });
    return;
  }
  if (!sumaInput.value.trim()) { avisarAcceso('Resuelve la suma para entrar.'); sumaInput.focus(); return; }
  socket.emit('resolverSuma', { respuesta: sumaInput.value.trim() }, (r) => {
    if (!r.ok) { avisarAcceso('La suma no es correcta. Prueba con esta otra.'); nuevaSuma(); return; }
    paseHumano = r.pase; cajaSuma.classList.add('oculto'); seguir();
  });
}
socket.on('connect', () => { if (!paseHumano) nuevaSuma(); });
if (socket.connected) nuevaSuma();
socket.on('sumaPendiente', () => { paseHumano = ''; cajaSuma.classList.remove('oculto'); nuevaSuma(); mostrarAcceso('Resuelve la suma para entrar.'); });

// ================== FLECHAS: ÚLTIMAS 10 FRASES ==================
// Arriba: frase anterior. Abajo: la siguiente (o lo que se estaba escribiendo). Nunca se envía sola.
// Cada privado tiene su propia lista, para que una frase privada no aparezca en una sala.
const frasesEnviadas = new Map(); // destino -> frases, de la más antigua a la más reciente
let posFrase = null;              // null = no se está recorriendo la lista
let destinoFrase = '';
let borradorFrase = '';
const destinoActual = () => (privadoActivo ? 'p:' + privadoActivo : 'salas');

formulario.addEventListener('submit', () => {
  const texto = entrada.value.trim();
  posFrase = null;
  if (!texto) return;
  const lista = (frasesEnviadas.get(destinoActual()) || []).filter(t => t !== texto);
  lista.push(texto);
  frasesEnviadas.set(destinoActual(), lista.slice(-10));
}, true); // antes de que se vacíe la caja

entrada.addEventListener('input', () => { posFrase = null; });
entrada.addEventListener('keydown', (e) => {
  if (e.defaultPrevented) return; // la lista de nombres (@) está usando las flechas
  if ((e.key !== 'ArrowUp' && e.key !== 'ArrowDown') || e.shiftKey || e.ctrlKey || e.altKey || e.metaKey || e.isComposing) return;
  const lista = frasesEnviadas.get(destinoActual()) || [];
  if (destinoFrase !== destinoActual()) { posFrase = null; destinoFrase = destinoActual(); }
  if (posFrase === null) {
    if (e.key === 'ArrowDown' || !lista.length) return;
    borradorFrase = entrada.value;
    posFrase = lista.length;
  }
  e.preventDefault();
  posFrase = Math.max(0, posFrase + (e.key === 'ArrowUp' ? -1 : 1));
  if (posFrase >= lista.length) { posFrase = null; entrada.value = borradorFrase; }
  else entrada.value = lista[posFrase];
  entrada.setSelectionRange(entrada.value.length, entrada.value.length);
});

// Botón ↑ para móviles (sin flechas en el teclado): retrocede y, tras la más antigua, vuelve a lo que se escribía
const btnFrase = document.getElementById('btnFraseAnterior');
btnFrase.addEventListener('mousedown', (e) => e.preventDefault()); // que no se cierre el teclado
btnFrase.addEventListener('click', () => {
  const lista = frasesEnviadas.get(destinoActual()) || [];
  if (!lista.length) { mostrarToast('Todavía no has enviado ninguna frase aquí.'); return; }
  if (destinoFrase !== destinoActual()) { posFrase = null; destinoFrase = destinoActual(); }
  if (posFrase === null) { borradorFrase = entrada.value; posFrase = lista.length; }
  posFrase -= 1;
  if (posFrase < 0) { posFrase = null; entrada.value = borradorFrase; }
  else entrada.value = lista[posFrase];
  entrada.focus();
  entrada.setSelectionRange(entrada.value.length, entrada.value.length);
});

listaCuentasEl.addEventListener('click', (e) => {
  const b = e.target.closest('button[data-accion]');
  if (!b) return;
  const usuario = b.parentElement.dataset.usuario;
  if (b.dataset.accion === 'eliminar' && !confirm(`¿Eliminar la cuenta «${usuario}»? No se puede deshacer.`)) return;
  socket.emit('gestionarCuenta', { usuario, accion: b.dataset.accion });
  setTimeout(() => socket.emit('pedirCuentas', { busqueda: document.getElementById('cuentasBuscar').value }), 700);
});

// ================== AMPLIAR FOTOS, GIF Y VÍDEOS ==================
const visor = document.createElement('div');
visor.className = 'visor oculto';
visor.setAttribute('role', 'dialog');
visor.setAttribute('aria-label', 'Vista ampliada');
visor.innerHTML = '<button type="button" class="visor-cerrar">✕ Cerrar</button><div class="visor-caja"></div>';
document.body.appendChild(visor);
let visorSrc = '';
function cerrarVisor() {
  const v = visor.querySelector('video');
  if (v) { v.pause(); v.removeAttribute('src'); v.load(); }
  visor.querySelector('.visor-caja').innerHTML = '';
  visor.classList.add('oculto');
  visorSrc = '';
}
function abrirVisor(original) {
  visorSrc = original.getAttribute('src');
  const copia = document.createElement(original.tagName);
  copia.src = visorSrc;
  if (original.tagName === 'VIDEO') {
    copia.controls = true; copia.playsInline = true; copia.setAttribute('playsinline', '');
    const desde = original.currentTime;
    original.pause();
    copia.addEventListener('loadedmetadata', () => { copia.currentTime = desde; copia.play().catch(() => {}); });
  } else copia.alt = original.alt;
  visor.querySelector('.visor-caja').appendChild(copia);
  visor.classList.remove('oculto');
}
visor.addEventListener('click', (e) => { if (e.target.tagName !== 'IMG' && e.target.tagName !== 'VIDEO') cerrarVisor(); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && visorSrc) cerrarVisor(); });
// Si el archivo caduca, se oculta o se cambia de sala, la vista ampliada se cierra también
setInterval(() => {
  if (visorSrc && !Array.from(chat.querySelectorAll('.media-hueco img, .media-hueco video')).some(el => el.getAttribute('src') === visorSrc)) cerrarVisor();
}, 500);
// Se añade el botón a cada archivo que se esté viendo (salas y privados)
new MutationObserver(() => {
  chat.querySelectorAll('.media-hueco').forEach(hueco => {
    const el = hueco.querySelector('img, video');
    if (!el || hueco.querySelector('.btn-ampliar')) return;
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'btn-ampliar'; b.textContent = '⛶ Ampliar';
    b.addEventListener('click', () => abrirVisor(el));
    if (el.tagName === 'IMG') el.addEventListener('click', () => abrirVisor(el));
    hueco.appendChild(b);
  });
}).observe(chat, { childList: true, subtree: true });

// ================== INFORMACIÓN DE SALA Y CAMBIO DE NICK ==================
function ventana(titulo, contenido, botones) {
  const v = document.createElement('div');
  v.className = 'ventana-capa';
  v.innerHTML = `<div class="ventana-caja" role="dialog" aria-modal="true"><h3>${escapar(titulo)}</h3>${contenido}<div class="ventana-botones"></div></div>`;
  botones.forEach(([texto, accion]) => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'btn btn-primario'; b.textContent = texto;
    b.addEventListener('click', () => { if (accion(v) !== false) v.remove(); });
    v.querySelector('.ventana-botones').appendChild(b);
  });
  document.body.appendChild(v);
  return v;
}
let ventanaInfo = null;
const infoVista = new Set(); // salas cuyo texto ya se ha leído mientras se sigue dentro
function mostrarInfoSala(sala, alEntrar) {
  if (ventanaInfo) ventanaInfo.remove();
  ventanaInfo = ventana('ℹ️ ' + sala.nombre, `<div class="ventana-texto">${escapar(sala.info)}</div>`,
    [[alEntrar ? 'He leído, entrar' : 'Cerrar', () => { infoVista.add(sala.id); ventanaInfo = null; }]]);
  ventanaInfo.dataset.sala = sala.id;
  // El botón se activa al llegar al final del texto (si cabe entero, ya lo está)
  const caja = ventanaInfo.querySelector('.ventana-texto');
  const boton = ventanaInfo.querySelector('button');
  const mirar = () => { if (caja.scrollHeight - caja.scrollTop - caja.clientHeight < 6) boton.disabled = false; };
  boton.disabled = !!alEntrar;
  caja.addEventListener('scroll', mirar);
  mirar();
}
setInterval(() => {
  const dentro = document.body.dataset.vista === 'chat';
  const unidas = dentro ? idsAMostrarComoPestañas() : [];
  infoVista.forEach(id => { if (!unidas.includes(id)) infoVista.delete(id); });
  if (ventanaInfo && (!dentro || !unidas.includes(ventanaInfo.dataset.sala))) { ventanaInfo.remove(); ventanaInfo = null; }
  if (!dentro || ventanaInfo || !salaActiva || privadoActivo || infoVista.has(salaActiva)) return;
  const sala = salasDisponibles.find(s => s.id === salaActiva);
  if (sala && sala.info && unidas.includes(sala.id)) mostrarInfoSala(sala, true);
}, 300);

// Editor del equipo
const infoSelect = document.getElementById('infoSala');
const infoTexto = document.getElementById('infoTexto');
function rellenarSelectInfo() {
  const elegida = infoSelect.value || salaActiva;
  infoSelect.innerHTML = salasDisponibles.filter(s => s.id !== 'staff').map(s => `<option value="${s.id}">${escapar(s.nombre)}</option>`).join('');
  if (salasDisponibles.some(s => s.id === elegida)) infoSelect.value = elegida;
}
const cargarTextoInfo = () => { const s = salasDisponibles.find(x => x.id === infoSelect.value); infoTexto.value = s ? s.info || '' : ''; };
infoSelect.addEventListener('focus', rellenarSelectInfo);
infoSelect.addEventListener('change', cargarTextoInfo);
document.getElementById('seccionInfoSala').addEventListener('mouseenter', () => { if (!infoSelect.options.length) { rellenarSelectInfo(); cargarTextoInfo(); } });
infoTexto.addEventListener('focus', () => { if (!infoSelect.options.length) { rellenarSelectInfo(); cargarTextoInfo(); } });
document.getElementById('btnGuardarInfo').addEventListener('click', () => {
  if (!infoSelect.value) { rellenarSelectInfo(); cargarTextoInfo(); return; }
  socket.emit('guardarInfoSala', { salaId: infoSelect.value, texto: infoTexto.value });
});

// Cambio de nick
document.getElementById('btnCambiarNick').addEventListener('click', () => {
  document.getElementById('menuUsuario').classList.add('oculto');
  const conCuenta = !cuentaConectada.classList.contains('oculto');
  ventana('✏️ Cambiar mi nick', `<input type="text" class="v-nick" maxlength="20" placeholder="Nuevo nick">${conCuenta ? '<input type="password" class="v-clave" placeholder="Tu contraseña"><p class="ayuda">Cambia el nombre de tu cuenta: desde ahora inicia sesión con el nuevo. Solo una vez cada 30 días.</p>' : ''}`, [
    ['Cambiar', (v) => { const c = v.querySelector('.v-clave'); socket.emit('cambiarNick', { nuevo: v.querySelector('.v-nick').value, contrasena: c ? c.value : '' }); }],
    ['Cancelar', () => {}]
  ]);
});
socket.on('nickCambiado', ({ nick }) => {
  miNick = nick;
  if (!cuentaConectada.classList.contains('oculto')) textoConectadoComo.textContent = `Conectado como ${nick}`;
  avisar(`Ahora eres ${nick}.`);
  renderMensajes();
});
