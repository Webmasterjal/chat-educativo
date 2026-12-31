const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');
const { MongoClient } = require('mongodb');
const bcrypt = require('bcryptjs');
const { crearRecuperacion } = require('./recuperacion');
const guardian = require('./guardian');

// ---- Fecha y hora en horario de España (Render trabaja en UTC) ----
const ZONA_HORARIA = 'Europe/Madrid';
function horaMadrid(fecha) {
  return new Date(fecha || Date.now()).toLocaleTimeString('es-ES', { timeZone: ZONA_HORARIA, hour: '2-digit', minute: '2-digit' });
}
function fechaHoraMadrid(fecha) {
  const f = new Date(fecha || Date.now());
  const dia = f.toLocaleDateString('es-ES', { timeZone: ZONA_HORARIA, day: '2-digit', month: '2-digit', year: 'numeric' });
  return `${dia} · ${horaMadrid(f)}`;
}

const app = express();
const SECRETO_PASE = require('crypto').randomBytes(32);
const server = http.createServer(app);
const io = new Server(server, { maxHttpBufferSize: 5 * 1024 * 1024 });

// ---- Fotos, GIF y videos en las salas ----
// Se suben por HTTP (no por el socket) y se guardan SOLO en la memoria del servidor. En el chat sale una tarjeta con el peso y un
// boton "Ver": quien no pulsa no descarga nada. Limites: foto 4 MB, GIF 8 MB, video 25 MB.
// Visibles: fotos y GIF 3 min, videos 5 min. Copia para moderacion: fotos 24 h (max. 40), GIF y videos 30 min.
// Tope de memoria total; si se llena se borra primero lo mas antiguo que ya no se ve, y si aun asi no cabe se pide esperar.
const LIMITES_MEDIA = { foto: 4 * 1024 * 1024, gif: 8 * 1024 * 1024, video: 25 * 1024 * 1024 };
const VISIBLE_MEDIA_MS = { foto: 3 * 60 * 1000, gif: 3 * 60 * 1000, video: 5 * 60 * 1000 };
const COPIA_MEDIA_MS = { foto: 24 * 60 * 60 * 1000, gif: 15 * 60 * 1000, video: 15 * 60 * 1000 };
const COPIA_REPORTE_PRIVADO_MS = 30 * 60 * 1000; // archivos de un privado denunciado
const LIMITE_MEMORIA_PROCESO = 350 * 1024 * 1024;  // si el servidor pasa de esto, se limpia
const MEMORIA_VUELTA_NORMAL = 300 * 1024 * 1024;
let memoriaAlta = false;
const PRIV_MAX_VIDEOS = 3, PRIV_VENTANA_VIDEOS_MS = 10 * 60 * 1000;
const MAX_MEMORIA_MEDIA = 150 * 1024 * 1024;
const MAX_FOTOS_RETENIDAS = 40;
const MAX_SUBIDAS_A_LA_VEZ = 3;
const mediaMem = new Map(); // id -> { buf, mime, kind, animado, nick, salaId, socketId, fecha, usado, retirado }
let memoriaMedia = 0;
let subidasEnCurso = 0;
const permisosMediaPriv = new Map(); // canalId -> { activo, pidio, videos: [momentos], sugerido }

function esGifAnimado(buf) {
  // Recorre los bloques del GIF y cuenta los fotogramas; con 2 o mas es animado
  try {
    let i = 13;
    if (buf[10] & 0x80) i += 3 * (1 << ((buf[10] & 7) + 1));
    let frames = 0;
    while (i < buf.length) {
      const t = buf[i++];
      if (t === 0x3B) break;
      if (t === 0x21) { i++; while (i < buf.length && buf[i] !== 0) i += buf[i] + 1; i++; }
      else if (t === 0x2C) {
        frames++;
        if (frames > 1) return true;
        const flags = buf[i + 8]; i += 9;
        if (flags & 0x80) i += 3 * (1 << ((flags & 7) + 1));
        i++; // tamano minimo del codigo LZW
        while (i < buf.length && buf[i] !== 0) i += buf[i] + 1;
        i++;
      } else break;
    }
  } catch (e) { /* si no se puede leer, se trata como imagen fija */ }
  return false;
}
function detectarMedia(buf) {
  if (!buf || buf.length < 16) return null;
  if (buf[0] === 0xFF && buf[1] === 0xD8 && buf[2] === 0xFF) return { kind: 'foto', mime: 'image/jpeg' };
  if (buf[0] === 0x89 && buf.slice(1, 4).toString('latin1') === 'PNG') return { kind: 'foto', mime: 'image/png' };
  if (buf.slice(0, 4).toString('latin1') === 'RIFF' && buf.slice(8, 12).toString('latin1') === 'WEBP') return { kind: 'foto', mime: 'image/webp' };
  const cab = buf.slice(0, 6).toString('latin1');
  if (cab === 'GIF87a' || cab === 'GIF89a') return esGifAnimado(buf) ? { kind: 'gif', mime: 'image/gif', animado: true } : { kind: 'foto', mime: 'image/gif' };
  if (buf[0] === 0x1A && buf[1] === 0x45 && buf[2] === 0xDF && buf[3] === 0xA3) return { kind: 'video', mime: 'video/webm' };
  if (buf.slice(4, 8).toString('latin1') === 'ftyp') return { kind: 'video', mime: buf.slice(8, 12).toString('latin1') === 'qt  ' ? 'video/quicktime' : 'video/mp4' };
  return null;
}
function borrarMedia(id) {
  const m = mediaMem.get(id);
  if (!m) return;
  memoriaMedia -= m.buf.length;
  mediaMem.delete(id);
}
// Intenta hacer sitio: borra lo mas antiguo que ya no esta a la vista. Devuelve false si no cabe.
function hacerHuecoMedia(bytes) {
  if (memoriaMedia + bytes <= MAX_MEMORIA_MEDIA) return true;
  const ahora = Date.now();
  const caducables = Array.from(mediaMem.entries()).filter(([, m]) => ahora - m.fecha > VISIBLE_MEDIA_MS[m.kind] || (!m.usado && ahora - m.fecha > 2 * 60 * 1000)).sort((x, y) => x[1].fecha - y[1].fecha);
  for (const [id] of caducables) {
    borrarMedia(id);
    if (memoriaMedia + bytes <= MAX_MEMORIA_MEDIA) return true;
  }
  return false;
}
function caducaMedia(m, ahora) {
  if (!m.usado) return ahora - m.fecha > 5 * 60 * 1000;
  if (m.reportadoEn) return ahora - m.reportadoEn > COPIA_REPORTE_PRIVADO_MS;
  if (m.canalId) return ahora - m.fecha > VISIBLE_MEDIA_MS[m.kind] + 60 * 1000; // en un privado, sin denuncia, no se guarda copia
  return ahora - m.fecha > COPIA_MEDIA_MS[m.kind];
}
// Vigilante de memoria: cada 20 s mide lo que usa el servidor y, si va justo, borra todo lo que ya no se ve
function vigilarMemoria() {
  const rss = process.memoryUsage().rss;
  if (rss > LIMITE_MEMORIA_PROCESO) {
    const ahora = Date.now();
    mediaMem.forEach((m, id) => { if (m.usado && ahora - m.fecha > VISIBLE_MEDIA_MS[m.kind] && !m.reportadoEn) borrarMedia(id); });
    if (global.gc) global.gc();
  }
  const rss2 = process.memoryUsage().rss;
  if (rss2 > LIMITE_MEMORIA_PROCESO) memoriaAlta = true; else if (rss2 < MEMORIA_VUELTA_NORMAL) memoriaAlta = false;
  return rss2;
}
setInterval(vigilarMemoria, 20 * 1000).unref();
setInterval(() => {
  const ahora = Date.now();
  mediaMem.forEach((m, id) => { if (caducaMedia(m, ahora)) borrarMedia(id); });
  const fotos = Array.from(mediaMem.entries()).filter(([, m]) => m.kind === 'foto' && m.usado).sort((a, b) => a[1].fecha - b[1].fecha);
  while (fotos.length > MAX_FOTOS_RETENIDAS) borrarMedia(fotos.shift()[0]);
}, 30 * 1000).unref();

app.use((req, res, next) => {
  res.set('Referrer-Policy', 'no-referrer');
  res.set('X-Content-Type-Options', 'nosniff');
  next();
});
app.use(express.static(path.join(__dirname, 'public')));

app.use(express.json());

// Subida de un archivo (foto, GIF o video) a una sala: el cuerpo es el archivo tal cual. Despues el cliente lo publica por el socket.
// Maximo de subidas a la vez en todo el servidor (cada una ocupa memoria mientras llega)
function limitarSubidas(req, res, next) {
  if (subidasEnCurso >= MAX_SUBIDAS_A_LA_VEZ) return res.status(503).json({ error: 'Hay varias subidas en marcha. Inténtalo de nuevo en unos segundos.' });
  subidasEnCurso++;
  let liberado = false;
  const liberar = () => { if (!liberado) { liberado = true; subidasEnCurso--; } };
  res.on('finish', liberar); res.on('close', liberar);
  next();
}
app.post('/subir-archivo', limitarSubidas, express.raw({ type: () => true, limit: LIMITES_MEDIA.video + 1024 }), (req, res) => {
  const fallo = (codigo, error) => res.status(codigo).json({ error });
  const sk = io.sockets.sockets.get(String(req.query.sid || ''));
  const salaId = String(req.query.sala || '');
  if (!sk || !sk.data.dentro) return fallo(403, 'Tu conexión no es válida. Recarga la página.');
  if (obtenerIPDesdeRequest(req) !== obtenerIP(sk)) return fallo(403, 'Tu conexión no es válida. Recarga la página.');
  const canalId = String(req.query.canal || '');
  const sala = canalId ? null : salas.get(salaId);
  const estadoPriv = canalId ? permisosMediaPriv.get(canalId) : null;
  if (canalId) {
    if (!sk.rooms.has(canalId)) return fallo(403, 'Este chat privado ya no existe.');
    if (!estadoPriv || !estadoPriv.activo) return fallo(403, 'En este privado no están permitidas las fotos ni los vídeos. Los dos tenéis que aceptarlo.');
  } else if (!sala || !sk.data.salasUnidas.has(salaId)) return fallo(403, 'Entra en la sala antes de enviar un archivo.');
  if (memoriaAlta || process.memoryUsage().rss > LIMITE_MEMORIA_PROCESO) return fallo(503, 'El servidor está muy ocupado ahora mismo. Inténtalo de nuevo en unos minutos.');
  const buf = req.body;
  if (!Buffer.isBuffer(buf) || !buf.length) return fallo(400, 'El archivo está vacío.');
  const tipo = detectarMedia(buf);
  if (!tipo) return fallo(415, 'Formato no válido. Se admiten fotos (JPG, PNG, WebP, GIF) y vídeos MP4, MOV y WebM.');
  const limite = tipo.kind === 'gif' ? LIMITES_MEDIA.gif : LIMITES_MEDIA[tipo.kind];
  if (buf.length > limite) return fallo(413, `Pesa demasiado: ${tipo.kind === 'video' ? 'los vídeos' : tipo.kind === 'gif' ? 'los GIF' : 'las fotos'} pueden llegar a ${Math.round(limite / 1048576)} MB.`);
  if (canalId && tipo.kind === 'video') {
    const ahoraV = Date.now();
    estadoPriv.videos = estadoPriv.videos.filter(t => ahoraV - t < PRIV_VENTANA_VIDEOS_MS);
    if (estadoPriv.videos.length >= PRIV_MAX_VIDEOS) return fallo(429, 'Por seguridad, en un chat privado solo se pueden enviar 3 vídeos cada 10 minutos. Probad con una videollamada.');
  }
  const permitido = canalId ? true : (tipo.kind === 'video' ? salaPermiteVideos(sala) : salaPermiteFotos(sala));
  if (!permitido) return fallo(403, tipo.kind === 'video' ? 'En esta sala no se pueden enviar vídeos. Los puede activar un moderador.' : 'En esta sala no se pueden enviar fotos ni GIF. Los puede activar un moderador.');
  const cupo = tipo.kind === 'video' ? (canalId ? [PRIV_MAX_VIDEOS, PRIV_VENTANA_VIDEOS_MS] : [1, 60 * 1000]) : [6, 60 * 1000];
  if (!esModOAdmin(sk.id) && !recuperacion.permitir('media:' + tipo.kind + ':' + sk.id, cupo[0], cupo[1])) return fallo(429, tipo.kind === 'video' ? 'Espera un minuto antes de enviar otro vídeo.' : 'Estás enviando muchos archivos seguidos. Espera un momento.');
  if (!hacerHuecoMedia(buf.length)) return fallo(503, 'Ahora mismo hay muchos archivos en el chat. Inténtalo de nuevo en unos minutos.');
  const id = (tipo.kind === 'video' ? 'vid_' : tipo.kind === 'gif' ? 'gif_' : 'img_') + require('crypto').randomBytes(12).toString('hex');
  mediaMem.set(id, { buf, mime: tipo.mime, kind: tipo.kind, animado: !!tipo.animado, nick: usuariosConectados.get(sk.id), salaId: canalId ? null : salaId, canalId: canalId || null, socketId: sk.id, fecha: Date.now(), usado: false, retirado: false });
  memoriaMedia += buf.length;
  if (canalId && tipo.kind === 'video') estadoPriv.videos.push(Date.now());
  res.json({ id, kind: tipo.kind, bytes: buf.length });
});

// Si el archivo supera el limite o la peticion llega rota, se responde en JSON (no con una pagina de error)
app.use('/subir-archivo', (err, req, res, next) => {
  if (err && err.type === 'entity.too.large') return res.status(413).json({ error: 'El archivo pesa demasiado (máximo 25 MB).' });
  return res.status(400).json({ error: 'No se ha podido recibir el archivo.' });
});

// Entrega del archivo (con soporte de "Range", que necesitan Safari/iPhone para reproducir video).
// /m/ID: para el publico, solo mientras esta a la vista. /mm/ID?sid=...: solo staff, mientras se conserve la copia.
function servirMedia(m, req, res) {
  const total = m.buf.length;
  res.set({ 'Content-Type': m.mime, 'Accept-Ranges': 'bytes', 'Cache-Control': 'private, no-store', 'Content-Disposition': 'inline', 'Content-Security-Policy': "default-src 'none'; sandbox" });
  const r = /^bytes=(\d*)-(\d*)$/.exec(String(req.headers.range || ''));
  if (r && (r[1] || r[2])) {
    const ini = r[1] === '' ? Math.max(total - Number(r[2]), 0) : Number(r[1]);
    const fin = r[1] === '' || r[2] === '' ? total - 1 : Math.min(Number(r[2]), total - 1);
    if (ini > fin || ini >= total) { res.set('Content-Range', `bytes */${total}`); return res.status(416).end(); }
    res.status(206).set({ 'Content-Range': `bytes ${ini}-${fin}/${total}`, 'Content-Length': fin - ini + 1 });
    return res.end(m.buf.slice(ini, fin + 1));
  }
  res.set('Content-Length', total);
  res.end(m.buf);
}
app.get('/m/:id', (req, res) => {
  const m = mediaMem.get(String(req.params.id || ''));
  if (!m || !m.usado || m.retirado || Date.now() - m.fecha > VISIBLE_MEDIA_MS[m.kind] + 15000) return res.status(404).end();
  if (m.canalId) {
    const sk = io.sockets.sockets.get(String(req.query.sid || ''));
    if (!sk || !sk.rooms.has(m.canalId) || obtenerIPDesdeRequest(req) !== obtenerIP(sk)) return res.status(404).end();
  }
  servirMedia(m, req, res);
});
app.get('/mm/:id', (req, res) => {
  const m = mediaMem.get(String(req.params.id || ''));
  const sk = io.sockets.sockets.get(String(req.query.sid || ''));
  if (!m || !m.usado || !sk || !esModOAdmin(sk.id) || obtenerIPDesdeRequest(req) !== obtenerIP(sk)) return res.status(404).end();
  servirMedia(m, req, res);
});

// ---- Fotos de perfil aprobadas (solo las autorizadas por el administrador se sirven aqui) ----
const avataresCache = new Map(); // usuarioClave -> { buf, mime, v }
function dataUrlABuffer(dataUrl) {
  const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl || ''));
  if (!m) return null;
  const buf = Buffer.from(m[2], 'base64');
  const esJpg = buf[0] === 0xFF && buf[1] === 0xD8 && buf[2] === 0xFF;
  const esPng = buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4E && buf[3] === 0x47;
  const esWebp = buf.slice(0, 4).toString() === 'RIFF' && buf.slice(8, 12).toString() === 'WEBP';
  if (!(esJpg || esPng || esWebp)) return null;
  return { buf, mime: m[1] };
}
app.get('/avatar/:clave', (req, res) => {
  const a = avataresCache.get(String(req.params.clave || '').toLowerCase());
  if (!a) return res.status(404).end();
  res.set('Content-Type', a.mime);
  res.set('Cache-Control', 'public, max-age=31536000, immutable');
  res.send(a.buf);
});

// La IP real llega en CF-Connecting-IP (Cloudflare la escribe y no se puede falsificar a través de él).
// Si no viniera, se usa X-Forwarded-For como hasta ahora.
function ipDeCabeceras(headers, directa) {
  const cf = String(headers['cf-connecting-ip'] || '').trim();
  if (cf) return cf;
  return String(headers['x-forwarded-for'] || directa || '').split(',')[0].trim();
}
function obtenerIPDesdeRequest(req) {
  return ipDeCabeceras(req.headers, req.socket.remoteAddress);
}

app.post('/api/apelar-baneo', async (req, res) => {
  const ip = obtenerIPDesdeRequest(req);
  const mensaje = String((req.body && req.body.mensaje) || '').trim().slice(0, 500);
  if (!mensaje) return res.status(400).json({ error: 'Escribe un mensaje.' });
  if (!baneadosCol) return res.status(503).json({ error: 'No disponible ahora mismo.' });

  await baneadosCol.updateOne(
    { ip },
    { $push: { mensajesApelacion: { texto: mensaje, fecha: new Date() } } }
  );

  [adminSocketId, ...moderadores].filter(Boolean).forEach(id => {
    io.to(id).emit('sistema', { texto: '📨 Alguien bloqueado ha dejado un mensaje. Revísalo en "IPs bloqueadas".' });
  });

  res.json({ ok: true });
});

// ---- Configuracion de limites ----
// Total permitido: 10 salas contando La Plaza y Staff, es decir, solo se pueden crear 8 mas
const MAX_SALAS = 8;
const MAX_SALAS_POR_USUARIO = 3;
const MAX_MODERADORES = 5;
const MAX_PRIVADOS_POR_USUARIO = 2;
const MAX_TAMANO_IMAGEN = 4 * 1024 * 1024; // 4MB en base64
const MAX_INTENTOS_LOGIN = 3;
const BLOQUEO_LOGIN_MS = 15 * 60 * 1000;
const intentosLogin = new Map(); // usuarioClave -> { intentos, bloqueadoHasta }
const ADMIN_KEY = process.env.ADMIN_KEY || 'CAMBIA-ESTA-CLAVE';

// Copia de las imagenes de las salas publicas para moderacion (24h) - no se usa para privados
const imagenesModeracion = new Map(); // id -> { dataUrl, nick, salaId, fecha }
const MAX_IMAGENES_RETENIDAS = 40;    // tope para no llenar la memoria del servidor gratuito

// ---- Mensajes recientes de cada sala (solo en memoria, hasta 100) ----
// Sirven para comprobar que una respuesta o una reacción apuntan a un mensaje real (nadie puede inventar citas).
const MAX_RECIENTES_POR_SALA = 150;
const MAX_HISTORIAL_SALA = 50; // los ultimos 50 mensajes de texto de cada sala (menos Staff, que tiene su propio historial) se ven al entrar
const REACCIONES_PERMITIDAS = ['👍', '❤️', '😂', '😮', '😢', '🙏'];
function recordarMensaje(sala, msg) {
  sala.ultimaActividad = Date.now();
  if (!sala.recientes) sala.recientes = [];
  const esMedia = msg.tipo === 'imagen' || msg.tipo === 'gif' || msg.tipo === 'video';
  // "datos" guarda el mensaje de texto tal cual para poder ensenarlo a quien entre despues (las fotos y videos no se guardan en el historial)
  sala.recientes.push({ id: msg.id, nick: msg.nick, tipo: msg.tipo, texto: esMedia ? '' : msg.texto, reacciones: new Map(), datos: esMedia ? null : msg });
  if (sala.recientes.length > MAX_RECIENTES_POR_SALA) sala.recientes.shift();
}
const resumenCita = (m) => (m.tipo === 'imagen' ? '📷 Imagen' : (m.tipo === 'gif' ? '🎞️ GIF' : m.tipo === 'video' ? '🎬 Vídeo' : String(m.texto).slice(0, 90)));

function historialDeSala(sala) {
  return (sala.recientes || []).filter(m => m.datos).slice(-MAX_HISTORIAL_SALA).map(m => {
    const reacciones = {};
    m.reacciones.forEach((e, n) => { (reacciones[e] = reacciones[e] || []).push(n); });
    return { ...m.datos, reacciones };
  });
}

function esImagenValida(dataUrl) {
  return typeof dataUrl === 'string' && /^data:image\/(png|jpe?g|gif|webp|bmp|svg\+xml);base64,/.test(dataUrl) && dataUrl.length <= MAX_TAMANO_IMAGEN;
}

// ---- Palabras para nicks aleatorios (usuarios no registrados) ----
const ADJETIVOS = ['Curioso', 'Sereno', 'Amable', 'Despierto', 'Ligero', 'Sabio', 'Alegre', 'Tranquilo'];
const ANIMALES = ['Zorro', 'Colibri', 'Delfin', 'Lince', 'Buho', 'Nutria', 'Halcon', 'Panda'];

function generarNick() {
  const a = ADJETIVOS[Math.floor(Math.random() * ADJETIVOS.length)];
  const n = ANIMALES[Math.floor(Math.random() * ANIMALES.length)];
  const num = Math.floor(Math.random() * 82) + 18; // nunca un numero menor de 18
  return `${a}${n}${num}`;
}

// ---- Conexion a la base de datos (guarda cuentas de forma permanente) ----
let usuariosCol = null;
let notasStaffCol = null;
let salasFijasCol = null;
const MAX_AVATAR_BASE64 = 90 * 1024;
let estadisticasCol = null;
let tokensCuentaCol = null;

const recuperacion = crearRecuperacion({
  app,
  bcrypt,
  getUsuarios: () => usuariosCol,
  getTokens: () => tokensCuentaCol,
  // Al cambiar la contraseña: se quitan los bloqueos de la cuenta y se expulsan sus sesiones abiertas
  alCambiarContrasena: (uClave) => {
    intentosLogin.delete(uClave);
    io.sockets.sockets.forEach(s => {
      if (s.data && s.data.usuario && s.data.usuario.toLowerCase() === uClave) s.disconnect(true);
    });
  }
});
async function conectarDB() {
  if (!process.env.MONGODB_URI) {
    console.log('Aviso: no hay MONGODB_URI configurada. El registro de usuarios no estara disponible.');
    return;
  }
  const cliente = new MongoClient(process.env.MONGODB_URI);
  await cliente.connect();
  usuariosCol = cliente.db('chat_educativo').collection('usuarios');

  // Migracion: las cuentas creadas antes de este cambio no tienen "usuarioClave" todavia
  const antiguas = await usuariosCol.find({ usuarioClave: { $exists: false } }).toArray();
  for (const doc of antiguas) {
    await usuariosCol.updateOne({ _id: doc._id }, { $set: { usuarioClave: doc.usuario.toLowerCase() } });
  }

  await usuariosCol.createIndex({ usuarioClave: 1 }, { unique: true });
  baneadosCol = cliente.db('chat_educativo').collection('baneados');
  await baneadosCol.createIndex({ ip: 1 }, { unique: true });
  notasStaffCol = cliente.db('chat_educativo').collection('notasStaff');
  estadisticasCol = cliente.db('chat_educativo').collection('estadisticas');
  tokensCuentaCol = cliente.db('chat_educativo').collection('tokensCuenta');
  historialBloqueosCol = cliente.db('chat_educativo').collection('historialBloqueos');
  salasFijasCol = cliente.db('chat_educativo').collection('salasFijas');
  // Cada paso va por separado: si uno falla, los demas (sobre todo las SALAS FIJAS) se cargan igualmente
  const paso = async (nombre, fn) => { try { await fn(); } catch (e) { console.error(`Inicio de la base de datos: fallo en "${nombre}":`, e.message); } };
  await paso('salas fijas', cargarSalasFijas);
  await paso('indice de enlaces', async () => { await tokensCuentaCol.createIndex({ expira: 1 }, { expireAfterSeconds: 0 }); await tokensCuentaCol.createIndex({ hash: 1 }); }); // Mongo borra los enlaces caducados
  await paso('bloqueos', cargarBaneados);
  await paso('fotos de perfil', cargarAvatares);
  await paso('historial de staff', restaurarRecientesStaff);
  await resincronizarSalasFijas();
  console.log('Conectado a la base de datos correctamente');
}

// ---- Estado en memoria de la sesion en curso ----
const usuariosConectados = new Map(); // socket.id -> nick actual
const salas = new Map();              // salaId -> { id, nombre, creador, usuarios:Set(socketId) }

// Sala fija, oculta y permanente solo para admin/moderadores. Nadie mas sabe que existe.
salas.set('staff', {
  id: 'staff', nombre: '👑 Sala Staff', creador: 'sistema',
  usuarios: new Set(), vacioDesde: null, permanente: true, oculta: true, imagenes: true, videos: true
});

// La Plaza: sala fija y pública, punto de encuentro de todo el mundo. No se puede cerrar nunca.
salas.set('plaza', {
  id: 'plaza', nombre: 'La Plaza', creador: 'sistema',
  usuarios: new Set(), vacioDesde: null, permanente: true, fija: true, imagenes: false, videos: false
});
let adminSocketId = null;
const moderadores = new Set();        // socketId

function esModOAdmin(socketId) {
  return socketId === adminSocketId || moderadores.has(socketId);
}

async function cargarAvatares() {
  if (!usuariosCol) return;
  try {
    const docs = await usuariosCol.find({ avatar: { $exists: true } }).toArray();
    docs.forEach(d => {
      const r = d.avatar && dataUrlABuffer(d.avatar.data);
      if (r) avataresCache.set(d.usuarioClave, { ...r, v: d.avatar.v || 1 });
    });
  } catch (e) { console.log('No se pudieron cargar las fotos de perfil:', e.message); }
}
function mapaAvatares() {
  const o = {};
  avataresCache.forEach((a, k) => { o[k] = a.v; });
  return o;
}

// ---- Icono de cada sala segun su nombre (palabras clave en español; si no reconoce nada, pone 💬) ----
const ICONOS_SALA = {
  '⚽': 'futbol soccer liga champions balon porra penalti',
  '🏀': 'baloncesto basket nba',
  '🏅': 'deporte deportes deportivo',
  '🎾': 'tenis padel',
  '🏊': 'natacion piscina nadar',
  '🚴': 'ciclismo bici bicicleta bicicletas ciclistas',
  '🏃': 'running correr atletismo maraton corredores',
  '🏋️': 'gimnasio gym fitness pesas crossfit entrenamiento',
  '🧘': 'yoga meditacion mindfulness relajacion',
  '🥊': 'boxeo mma karate judo',
  '🏎️': 'formula f1 carreras rallies',
  '🚗': 'coches coche automovil motor',
  '🏍️': 'motos moto motociclismo',
  '🎵': 'musica canciones rock pop rap reggaeton flamenco jazz hiphop dj playlist cantar',
  '🎤': 'karaoke cantantes conciertos',
  '🎸': 'guitarra bandas grupos',
  '🎹': 'piano',
  '🎬': 'cine peliculas pelis films cortos',
  '📺': 'series television tv netflix tele',
  '🎮': 'juegos videojuegos gamers gaming gamer play ps5 ps4 xbox nintendo fortnite minecraft consola consolas',
  '♟️': 'ajedrez',
  '🎲': 'dados rol parchis mesa',
  '🃏': 'cartas poker mus brisca tute',
  '📚': 'libros libro lectura lectores leer literatura novelas novela poesia',
  '✍️': 'escritores escribir relatos',
  '🎨': 'arte dibujo pintura manualidades',
  '📷': 'fotografia fotos foto',
  '💻': 'tecnologia informatica programacion programadores ordenadores ordenador pc linux android iphone apps internet',
  '🤖': 'ia inteligencia robots robotica',
  '🔬': 'ciencia ciencias fisica quimica biologia',
  '🚀': 'espacio astronomia nasa',
  '🌍': 'viajes viajar viajeros turismo mundo mochileros',
  '✈️': 'vuelos aviones aviacion',
  '🍳': 'cocina cocineros recetas cocinar gastronomia reposteria',
  '🍷': 'vino vinos tapas',
  '🍺': 'cerveza cervezas',
  '☕': 'cafe cafeteria tertulia',
  '🐶': 'perros perro',
  '🐱': 'gatos gato',
  '🐾': 'mascotas animales',
  '🌳': 'naturaleza campo bosque',
  '🌱': 'plantas jardin huerto jardineria',
  '⛰️': 'senderismo montana montanismo excursiones',
  '🎣': 'pesca',
  '🏖️': 'playa verano vacaciones',
  '⛷️': 'nieve esqui snowboard',
  '💼': 'trabajo empleo negocios emprendedores empresa autonomos',
  '💰': 'finanzas inversion bolsa dinero economia ahorro',
  '🎓': 'estudios estudiantes universidad oposiciones colegio',
  '🗣️': 'idiomas ingles frances aleman debates debate',
  '🩺': 'salud medicina',
  '❤️': 'amistad amigos amor parejas',
  '💘': 'citas solteros ligar',
  '😂': 'humor chistes risas memes',
  '🎉': 'fiesta fiestas cumpleanos celebracion',
  '👨‍👩‍👧': 'familia padres madres hijos',
  '👵': 'mayores jubilados abuelos',
  '🙏': 'fe religion oracion',
  '📰': 'noticias actualidad',
  '🗳️': 'politica elecciones',
  '🏛️': 'historia',
  '🛠️': 'bricolaje reparaciones mecanica',
  '👗': 'moda belleza',
  '🏡': 'casa hogar decoracion',
  '🌙': 'noche insomnes madrugada',
  '🎭': 'teatro',
  '👋': 'bienvenida bienvenidos presentaciones saludos novatos'
};
const MAPA_ICONOS_SALA = new Map();
Object.entries(ICONOS_SALA).forEach(([icono, palabras]) => palabras.split(' ').forEach(p => { if (!MAPA_ICONOS_SALA.has(p)) MAPA_ICONOS_SALA.set(p, icono); }));
function iconoParaNombre(nombre) {
  const texto = String(nombre || '');
  if (/^\s*\p{Extended_Pictographic}/u.test(texto)) return ''; // ya empieza por un emoji: se respeta
  const palabras = texto.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').split(/[^a-z0-9]+/).filter(Boolean);
  for (const w of palabras) {
    if (MAPA_ICONOS_SALA.has(w)) return MAPA_ICONOS_SALA.get(w);
    if (w.length >= 5) { for (const [k, ic] of MAPA_ICONOS_SALA) { if (k.length >= 5 && w.startsWith(k)) return ic; } }
  }
  return '💬';
}

// ---- Fotos por sala: las salas nuevas NO permiten fotos; las activa el staff. La sala Staff siempre las permite ----
const salaPermiteFotos = (sala) => !!sala && (sala.id === 'staff' || !!sala.imagenes);
// Videos: permiso aparte del de fotos (el staff activa cada cosa por separado). La sala Staff siempre permite las dos.
const salaPermiteVideos = (sala) => !!sala && (sala.id === 'staff' || !!sala.videos);
// Modo lento: en una sala con modo lento, cada persona puede escribir un mensaje cada 30 segundos (el staff no)
const LENTO_MS = 30 * 1000;
const ultimoLento = new Map(); // "sala|persona" -> momento del ultimo mensaje publicado
function guardarAjustesSala(sala) {
  if (!salasFijasCol) return;
  if (sala.id === 'plaza') {
    salasFijasCol.updateOne({ _id: 'plaza' }, { $set: { nombre: sala.nombre, imagenes: !!sala.imagenes, videos: !!sala.videos, lento: !!sala.lento, info: sala.info || '', soloAjustes: true } }, { upsert: true }).catch(() => {});
  } else if (sala.permanente && !sala.oculta) {
    guardarSalaFija(sala);
  }
}

// ---- Salas fijas: sobreviven a reinicios porque se guardan en la base de datos ----
let salasFijasCargadas = false;
async function cargarSalasFijas() {
  if (!salasFijasCol) return;
  try {
    const docs = await salasFijasCol.find({}).toArray();
    docs.forEach(d => {
      if (d._id === 'plaza') { const pl = salas.get('plaza'); if (pl) { pl.imagenes = !!d.imagenes; pl.videos = !!d.videos; pl.lento = !!d.lento; pl.info = d.info || ''; } return; }
      if (!d._id || salas.has(d._id)) return;
      salas.set(d._id, { id: d._id, nombre: d.nombre, icono: d.icono !== undefined ? d.icono : iconoParaNombre(d.nombre), creador: d.creador || 'sistema', imagenes: !!d.imagenes, videos: !!d.videos, lento: !!d.lento, info: d.info || '', usuarios: new Set(), vacioDesde: null, permanente: true });
    });
    salasFijasCargadas = true;
    console.log(`Salas fijas cargadas desde la base de datos: ${docs.filter(d => d._id !== 'plaza').length}`);
  } catch (e) { console.log('No se pudieron cargar las salas fijas:', e.message); }
}
// Si una sala fija no se pudo guardar, se avisa al staff (como mucho cada 10 minutos) en vez de fallar en silencio
let ultimoAvisoSalasFijas = 0;
function avisarFalloSalasFijas(motivo) {
  console.error('Salas fijas:', motivo);
  if (Date.now() - ultimoAvisoSalasFijas < 10 * 60 * 1000) return;
  ultimoAvisoSalasFijas = Date.now();
  avisarAlStaff(`⚠️ Una sala fija no se ha podido guardar en la base de datos (${motivo}). Se reintentará sola cada 5 minutos; mientras tanto, si el servidor se reinicia podría perderse.`);
}
function guardarSalaFija(sala) {
  if (!salasFijasCol) { avisarFalloSalasFijas('la base de datos no está conectada ahora mismo'); return; }
  salasFijasCol.updateOne({ _id: sala.id }, { $set: { nombre: sala.nombre, icono: sala.icono || '', creador: sala.creador, imagenes: !!sala.imagenes, videos: !!sala.videos, lento: !!sala.lento, info: sala.info || '' } }, { upsert: true })
    .catch((e) => avisarFalloSalasFijas(e.message));
}
// Vuelve a guardar TODAS las salas fijas (por si alguna escritura fallo) y, si al arrancar no se pudieron cargar, lo reintenta
async function resincronizarSalasFijas() {
  if (!salasFijasCol) return;
  if (!salasFijasCargadas) await cargarSalasFijas();
  salas.forEach((s) => { if (s.permanente && !s.oculta && !s.fija) guardarSalaFija(s); });
}
setInterval(() => { resincronizarSalasFijas().catch(() => {}); }, 5 * 60 * 1000).unref();
function borrarSalaFija(id) {
  if (!salasFijasCol) return;
  salasFijasCol.deleteOne({ _id: id }).catch(() => {});
}

// Salas en las que esta el usuario, sin contar La Plaza ni la sala Staff ni salas ya borradas
function salasPropiasDe(socket) {
  return Array.from(socket.data.salasUnidas).filter(id => {
    const sl = salas.get(id);
    return sl && !sl.fija && !sl.oculta;
  }).length;
}

function listaSalas() {
  return Array.from(salas.values()).map(s => ({
    id: s.id, nombre: s.nombre, numUsuarios: s.usuarios.size, permanente: !!s.permanente, fija: !!s.fija
  }));
}

// El creador de una sala se reconoce por su cuenta (o, si es invitado, por su conexion), NUNCA por el nombre:
// asi nadie puede "heredar" una sala registrandose despues con el mismo nick.
function claveCreador(socket) {
  return socket.data.registrado && socket.data.usuario ? 'u:' + socket.data.usuario.toLowerCase() : 's:' + socket.id;
}
function esCreadorDeSala(sala, socketId) {
  const sk = io.sockets.sockets.get(socketId);
  return !!sk && !!sala.creadorId && sala.creadorId === claveCreador(sk);
}

// Lo que un usuario normal NO debe saber de una sala que no ha pisado: si permite fotos o si esta fija.
// Eso solo lo ve el staff (y las fotos, ademas, quien esta dentro de la sala, porque lo nota en su barra de escribir).
function listaSalasPara(socketId) {
  const privilegiado = esModOAdmin(socketId);
  const sk = io.sockets.sockets.get(socketId);
  const dentroDe = (id) => !!(sk && sk.data && sk.data.salasUnidas && sk.data.salasUnidas.has(id));
  return Array.from(salas.values())
    .filter(s => !s.oculta || privilegiado)
    .map(s => ({
      id: s.id, nombre: s.nombre, icono: s.icono || '', numUsuarios: s.usuarios.size, permanente: privilegiado ? !!s.permanente : false, fija: !!s.fija,
      puedeCerrar: !s.oculta && !s.fija && (privilegiado || (esCreadorDeSala(s, socketId) && !s.permanente)),
      puedeFijar: privilegiado && !s.oculta && !s.fija,
      fotos: (privilegiado || dentroDe(s.id)) ? salaPermiteFotos(s) : false,
      videos: (privilegiado || dentroDe(s.id)) ? salaPermiteVideos(s) : false,
      info: s.info || '',
      lento: privilegiado ? !!s.lento : false,
      puedeFotos: privilegiado && !s.oculta
    }));
}

function emitirSalasATodos() {
  io.sockets.sockets.forEach((s) => s.emit('salasActualizadas', listaSalasPara(s.id)));
}

function registrarEstadistica(nick) {
  if (!estadisticasCol) return;
  const hoy = new Date().toISOString().slice(0, 10); // AAAA-MM-DD
  const hora = new Date().getHours();
  estadisticasCol.findOneAndUpdate(
    { _id: 'global' },
    { $inc: { totalMensajes: 1, [`porUsuario.${nick}`]: 1, [`porHora.${hora}`]: 1 } },
    { upsert: true }
  ).catch(() => {});
  estadisticasCol.findOneAndUpdate(
    { _id: 'dia_' + hoy },
    { $inc: { mensajes: 1 } },
    { upsert: true }
  ).catch(() => {});
}

function usuariosDeSala(sala) {
  return Array.from(sala.usuarios).map(id => usuariosConectados.get(id)).filter(Boolean);
}
// Quien es del equipo en esa sala (nick -> 'admin' | 'moderador'): se muestra con su simbolo a todo el mundo
function rolesDeSala(sala) {
  const r = {};
  sala.usuarios.forEach(id => { const rol = rolDe(id); if (rol !== 'usuario' && usuariosConectados.get(id)) r[usuariosConectados.get(id)] = rol; });
  return r;
}
// Estado de cada persona (nick -> 'ausente' | 'ocupado'); quien esta "disponible" no aparece. El equipo en modo "ocupado/a" (respuesta automatica) sale como ocupado.
function estadoDe(id) {
  const sk = io.sockets.sockets.get(id);
  if (!sk || !sk.data) return 'disponible';
  if (sk.data.ocupado && sk.data.ocupado.hasta > Date.now()) return 'ocupado';
  return sk.data.estado || 'disponible';
}
function estadosDeSala(sala) {
  const r = {};
  sala.usuarios.forEach(id => { const e = estadoDe(id); if (e !== 'disponible' && usuariosConectados.get(id)) r[usuariosConectados.get(id)] = e; });
  return r;
}
function rolDeNick(nick) {
  for (const [id, n] of usuariosConectados) if (n === nick) return rolDe(id);
  return 'usuario';
}

// Une al socket a una sala (idempotente). "auto" = entrada automatica: el cliente no cambia de pestana.
function unirseASala(socket, sala, auto) {
  const yaEstaba = socket.data.salasUnidas.has(sala.id);
  if (!esModOAdmin(socket.id)) sala.ultimaActividad = Date.now(); // que entre una persona real cuenta como actividad
  socket.join(sala.id);
  sala.usuarios.add(socket.id);
  socket.data.salasUnidas.add(sala.id);
  marcarEstadoVacio(sala);
  socket.emit('unido', { salaId: sala.id, auto: !!auto });
  // Quien entra en una sala (menos Staff) ve los ultimos 50 mensajes de texto
  if (!yaEstaba && sala.id !== 'staff') {
    const h = historialDeSala(sala);
    // Al entrar la sala sale vacia: no se envian mensajes anteriores (solo Staff conserva su historial)
  }
}

function abandonarSala(socket, salaId, avisar) {
  const sala = salas.get(salaId);
  socket.leave(salaId);
  socket.data.salasUnidas.delete(salaId);
  if (sala) {
    sala.usuarios.delete(socket.id);
    marcarEstadoVacio(sala);
    io.emit('usuariosDeSala', { salaId, usuarios: usuariosDeSala(sala), roles: rolesDeSala(sala), estados: estadosDeSala(sala) });
  }
  if (avisar) socket.emit('salaAbandonada', { salaId });
}

function unirseAStaff(socket) {
  const sala = salas.get('staff');
  if (!sala) return;
  unirseASala(socket, sala, true);
  enviarHistorialStaff(socket);
}

// Admin y moderadores entran siempre a La Plaza, a la sala Staff y a todas las salas existentes
// (pueden salir despues de cualquiera de ellas si quieren).
function unirStaffATodas(socket) {
  const plaza = salas.get('plaza');
  if (plaza && !socket.data.salasUnidas.has('plaza')) unirseASala(socket, plaza, true);
  if (!socket.data.salasUnidas.has('staff')) unirseAStaff(socket);
  salas.forEach(sala => {
    if (sala.oculta || sala.fija) return;
    if (!socket.data.salasUnidas.has(sala.id)) unirseASala(socket, sala, true);
  });
  salas.forEach(sala => io.emit('usuariosDeSala', { salaId: sala.id, usuarios: usuariosDeSala(sala), roles: rolesDeSala(sala), estados: estadosDeSala(sala) }));
}

// Historial de la sala staff: siempre se conservan como máximo 100 entradas.
// Al entrar la 101, se borra la más antigua (y cualquier sobrante que hubiera de antes).
const LIMITE_HISTORIAL_STAFF = 100;
async function guardarEnHistorialStaff(entrada) {
  if (!notasStaffCol) return;
  try {
    await notasStaffCol.insertOne({ ...entrada, fecha: new Date() });
    const sobrantes = await notasStaffCol
      .find({}, { projection: { _id: 1 } })
      .sort({ fecha: -1, _id: -1 })
      .skip(LIMITE_HISTORIAL_STAFF)
      .toArray();
    if (sobrantes.length) {
      await notasStaffCol.deleteMany({ _id: { $in: sobrantes.map(d => d._id) } });
    }
  } catch (e) { /* silencioso: el chat sigue funcionando aunque falle el guardado */ }
}

async function enviarHistorialStaff(socket) {
  if (!notasStaffCol) return;
  try {
    const historial = await notasStaffCol.find({}).sort({ fecha: -1, _id: -1 }).limit(LIMITE_HISTORIAL_STAFF).toArray();
    socket.emit('historialStaff', historial.reverse().map(n => n.tipo === 'sistema'
      ? { tipo: 'sistema', texto: `${fechaHoraMadrid(n.fecha)} — ${n.texto}` }
      : { id: n.msgId, nick: n.nick, texto: n.texto, hora: fechaHoraMadrid(n.fecha) }
    ));
  } catch (e) { /* silencioso: si falla, simplemente no hay historial */ }
}

// Tras un reinicio, el historial de Staff vuelve de la base de datos; hay que "recordar" esos mensajes para que
// se pueda reaccionar, responder o borrarlos igual que los recientes (si no, el servidor no los reconoce y no pasa nada).
async function restaurarRecientesStaff() {
  if (!notasStaffCol) return;
  try {
    const sala = salas.get('staff');
    if (!sala) return;
    const historial = await notasStaffCol.find({}).sort({ fecha: -1, _id: -1 }).limit(LIMITE_HISTORIAL_STAFF).toArray();
    sala.recientes = historial.reverse()
      .filter(n => n.tipo !== 'sistema' && n.msgId)
      .map(n => ({ id: n.msgId, nick: n.nick, tipo: 'texto', texto: n.texto, reacciones: new Map() }))
      .slice(-MAX_RECIENTES_POR_SALA);
  } catch (e) { /* silencioso: si falla, solo las reacciones a mensajes antiguos no funcionaran */ }
}

function salirDeStaff(socket) {
  const sala = salas.get('staff');
  if (sala) sala.usuarios.delete(socket.id);
  socket.leave('staff');
  socket.data.salasUnidas.delete('staff');
}

// ---- Salas sin uso ----
// Si el creador esta solo (el staff no cuenta) y nadie escribe en 15 min, se le pregunta si quiere cerrar la sala.
// Si dice "seguir", no se le vuelve a preguntar hasta pasados 30 min. Si no hay NINGUNA persona real en 24 h, se borra sola.
// (Los valores se pueden cambiar con las variables de Render SALA_AVISO_MS, SALA_REPREGUNTA_MS y SALA_VACIA_MS, en milisegundos; solo para pruebas.)
const SALA_AVISO_INACTIVA_MS = Number(process.env.SALA_AVISO_MS) || 15 * 60 * 1000;
const SALA_REPREGUNTA_MS = Number(process.env.SALA_REPREGUNTA_MS) || 30 * 60 * 1000;
const SALA_VACIA_BORRADO_MS = Number(process.env.SALA_VACIA_MS) || 24 * 60 * 60 * 1000;
const SALA_REVISION_MS = Math.min(60 * 1000, Math.max(200, Math.floor(SALA_AVISO_INACTIVA_MS / 3)));

// Personas "reales" de una sala: sin contar al administrador ni a los moderadores (que entran en todas las salas)
function personasRealesEn(sala) {
  let n = 0;
  sala.usuarios.forEach(id => { if (!esModOAdmin(id)) n++; });
  return n;
}

function marcarEstadoVacio(sala) {
  if (sala.permanente) { sala.vacioDesde = null; return; }
  if (personasRealesEn(sala) === 0) {
    if (!sala.vacioDesde) sala.vacioDesde = Date.now();
  } else {
    sala.vacioDesde = null;
  }
}

// Solo cuenta a quien YA ha entrado de verdad en el chat (no a quien sigue en la pantalla de acceso)
function totalDentro() {
  const r = io.sockets.adapter.rooms.get('dentro');
  return r ? r.size : 0;
}
function estaDentro(id) {
  const sk = io.sockets.sockets.get(id);
  return !!(sk && sk.data && sk.data.dentro);
}

function listaUsuarios() {
  return Array.from(usuariosConectados.entries()).filter(([id]) => estaDentro(id)).map(([id, nick]) => ({
    id, nick,
    rol: id === adminSocketId ? 'admin' : (moderadores.has(id) ? 'moderador' : 'usuario')
  }));
}

// Moderadores que existen de verdad (cuentas guardadas), no solo los conectados ahora
async function totalModeradores() {
  if (!usuariosCol) return moderadores.size;
  return usuariosCol.countDocuments({ rol: 'moderador' });
}

// Equipo de moderación: quién es admin/moderador, si está conectado y en qué salas está ahora.
// Los roles valen para todo el chat; lo que cambia por sala es quién está presente en ella.
async function datosEquipo() {
  const vivos = [];
  io.sockets.sockets.forEach((s) => { if (esModOAdmin(s.id) && s.data.usuario) vivos.push(s); });
  const salasVisibles = Array.from(salas.values()).filter(sl => !sl.oculta);

  const mapa = new Map();
  if (usuariosCol) {
    const cuentas = await usuariosCol.find({ rol: { $in: ['admin', 'moderador'] } }).toArray();
    cuentas.forEach(c => mapa.set(c.usuarioClave, { usuario: c.usuario, rol: c.rol, conectado: false, salas: [] }));
  }
  vivos.forEach((s) => {
    const clave = s.data.usuario.toLowerCase();
    const e = mapa.get(clave) || { usuario: s.data.usuario, conectado: false, salas: [] };
    e.rol = rolDe(s.id);
    e.conectado = true;
    e.salas = salasVisibles.filter(sl => sl.usuarios.has(s.id)).map(sl => sl.nombre);
    mapa.set(clave, e);
  });
  const orden = { admin: 0, moderador: 1 };
  const equipo = Array.from(mapa.values()).sort((a, b) =>
    (orden[a.rol] - orden[b.rol]) || (Number(b.conectado) - Number(a.conectado)) || a.usuario.localeCompare(b.usuario));

  const porSala = salasVisibles.map(sl => ({
    nombre: sl.nombre,
    personas: sl.usuarios.size,
    staff: vivos.filter(s => sl.usuarios.has(s.id)).map(s => s.data.usuario),
    // Todas las personas que hay dentro (incluidos admin y moderadores), con su rol: solo lo ve el staff
    personasLista: Array.from(sl.usuarios).map(id => ({ nick: usuariosConectados.get(id), rol: rolDe(id) }))
      .filter(x => x.nick).sort((a, b) => (a.rol === 'usuario') - (b.rol === 'usuario') || a.nick.localeCompare(b.nick))
  }));
  return { equipo, porSala, moderadores: equipo.filter(e => e.rol === 'moderador').length, maxModeradores: MAX_MODERADORES };
}

function rolDe(socketId) {
  return socketId === adminSocketId ? 'admin' : (moderadores.has(socketId) ? 'moderador' : 'usuario');
}

// (El filtro de palabras y el analisis de faltas de respeto estan en guardian.js; el bot vigilante, mas abajo.)
const censurar = guardian.censurar;

// ---- Antispam: maximo de mensajes por usuario en una ventana de tiempo ----
const LIMITE_MENSAJES = 5;
const VENTANA_MS = 5000;
const historialMensajes = new Map(); // socket.id -> array de timestamps

function estaEnFlood(socketId) {
  const ahora = Date.now();
  const historial = (historialMensajes.get(socketId) || []).filter(t => ahora - t < VENTANA_MS);
  historial.push(ahora);
  historialMensajes.set(socketId, historial);
  return historial.length > LIMITE_MENSAJES;
}

// ---- IPs baneadas (persistentes si hay base de datos) ----
let baneadosCol = null;
const ipsBaneadasCache = new Map();     // ip -> { expira (ms) | null, motivo, nivel }
const cuentasBaneadasCache = new Map(); // usuarioClave -> { expira, motivo, nivel }
let historialBloqueosCol = null;        // cuántas veces se ha bloqueado a una IP / cuenta (para escalar)

const DURACIONES_BLOQUEO_HORAS = [24, 72, 168]; // 1.º bloqueo: 24 h · 2.º: 72 h · 3.º y siguientes: 7 días
const MOTIVOS_BLOQUEO = ['Falta de respeto', 'Falta de educación', 'Insultos', 'Imágenes no permitidas', 'Spam o publicidad', 'Acoso a otras personas', 'Otro motivo'];

async function cargarBaneados() {
  if (!baneadosCol) return;
  const baneados = await baneadosCol.find({}).toArray();
  const ahora = Date.now();
  baneados.forEach(b => {
    const expira = b.expira ? new Date(b.expira).getTime() : null;
    if (expira && expira <= ahora) return;
    const d = { expira, motivo: b.motivo || null, nivel: b.nivel || 0 };
    ipsBaneadasCache.set(b.ip, d);
    if (b.usuarioClave) cuentasBaneadasCache.set(b.usuarioClave, d);
  });
}

function bloqueoActivo(cache, clave) {
  const d = cache.get(clave);
  if (!d) return null;
  if (d.expira && Date.now() > d.expira) { cache.delete(clave); return null; }
  return d;
}
function estaBaneada(ip) { return !!bloqueoActivo(ipsBaneadasCache, ip); }

// Lo que ve la persona bloqueada (solo ella): motivo, hasta cuándo y qué nivel de bloqueo es
function avisoBloqueo(d) {
  return { adminOnline: !!adminSocketId, modsOnline: moderadores.size > 0, motivo: d.motivo || 'Uso inadecuado del chat', hasta: d.expira || null, nivel: d.nivel || 0 };
}

// Nivel del próximo bloqueo: 24 h la primera vez, 72 h la segunda y 7 días de la tercera en adelante.
// Con cuenta registrada cuenta el historial de la cuenta; como invitado, el de la IP.
async function nivelSiguiente(ip, uClave) {
  let previos = 0;
  if (historialBloqueosCol) {
    const h = await historialBloqueosCol.findOne({ _id: uClave ? 'cta:' + uClave : 'ip:' + ip });
    previos = (h && h.total) || 0;
  }
  const nivel = Math.min(previos + 1, DURACIONES_BLOQUEO_HORAS.length);
  return { nivel, horas: DURACIONES_BLOQUEO_HORAS[nivel - 1], previos };
}
async function sumarBloqueo(ip, uClave, delta) {
  if (!historialBloqueosCol) return;
  for (const id of [ 'ip:' + ip, uClave ? 'cta:' + uClave : null ].filter(Boolean)) {
    const h = await historialBloqueosCol.findOne({ _id: id });
    const total = Math.max(0, ((h && h.total) || 0) + delta);
    await historialBloqueosCol.updateOne({ _id: id }, { $set: { total, ultimo: new Date() } }, { upsert: true });
  }
}
const textoDuracion = (h) => (h % 24 === 0 ? (h / 24 === 1 ? '24 horas' : `${h / 24} días`) : `${h} horas`);

function obtenerIP(socket) {
  return ipDeCabeceras(socket.handshake.headers, socket.handshake.address);
}

// Aplica un bloqueo escalado (24 h -> 72 h -> 7 dias) por IP y por cuenta, y avisa solo a la persona y al staff
async function aplicarBloqueo(socketDestino, nickObjetivo, motivoFinal, baneadoPor, horasElegidas) {
  const ip = obtenerIP(socketDestino);
  const uClave = socketDestino.data.registrado && socketDestino.data.usuario ? socketDestino.data.usuario.toLowerCase() : null;
  let { nivel, horas } = await nivelSiguiente(ip, uClave);
  const idx = DURACIONES_BLOQUEO_HORAS.indexOf(horasElegidas);
  if (idx >= 0) { horas = horasElegidas; nivel = idx + 1; } // duracion elegida a mano por el staff
  const expira = Date.now() + horas * 60 * 60 * 1000;
  const datos = { expira, motivo: motivoFinal, nivel };

  ipsBaneadasCache.set(ip, datos);
  if (uClave) cuentasBaneadasCache.set(uClave, datos);
  if (baneadosCol) {
    await baneadosCol.updateOne({ ip }, { $set: {
      nick: nickObjetivo, usuarioClave: uClave, motivo: motivoFinal, nivel, horas, baneadoPor,
      fecha: new Date(), expira: new Date(expira), mensajesApelacion: []
    } }, { upsert: true });
  }
  await sumarBloqueo(ip, uClave, +1);

  // El aviso con el motivo lo ve SOLO la persona bloqueada; al resto del chat no se le anuncia nada.
  socketDestino.emit('estasBaneado', avisoBloqueo(datos));
  socketDestino.disconnect(true);
  [adminSocketId, ...moderadores].filter(Boolean).forEach(id =>
    io.to(id).emit('sistema', { texto: `🚫 ${nickObjetivo} bloqueado ${textoDuracion(horas)} (nivel ${nivel}) · ${motivoFinal} · por ${baneadoPor}` }));
  return { nivel, horas };
}

// ============================================================================================
// BOT VIGILANTE (incognito): aparece como un nick cualquiera y NO revela que es automatico.
// - Vigila TODAS las salas menos Staff (esa la llevan administradores y moderadores) y nunca duerme.
// - Cada persona suma "puntos de conducta" durante 10 minutos (cuenta o conexion, nunca solo por IP):
//     mayusculas 2 · lenguaje soez 2 · enfrentamiento 2 · insulto 3 · amenaza/odio 6 (el mensaje ni se publica)
//   · 3 puntos  -> aviso del bot en la sala
//   · 6 puntos  -> bloqueo: 1.ª vez 1 hora · 2.ª 24 horas · 3.ª y siguientes 72 horas
//   · El bot actua SIEMPRE, haya staff conectado o no (el staff podria estar distraido); si hay staff, ademas se le avisa.
// - Su nick cambia cada dia y cada vez que se crea una sala.
// - Detecta discusiones: si varias personas se cruzan faltas de respeto en la misma sala, el bot interviene.
// ============================================================================================
// El nick del bot cambia cada dia y cada vez que se crea una sala, para que no se le pueda localizar
let nickBotActual = generarNick();
let diaNickBot = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Madrid' });
function rotarNickBot() {
  const usados = new Set(Array.from(usuariosConectados.values()).map(n => String(n).toLowerCase()));
  let n = generarNick();
  for (let i = 0; i < 20 && (usados.has(n.toLowerCase()) || n === nickBotActual); i++) n = generarNick();
  nickBotActual = n;
  diaNickBot = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Madrid' });
}
function nickBot() {
  if (new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Madrid' }) !== diaNickBot) rotarNickBot();
  return nickBotActual;
}
const BOT_FIRMA = 'Bot vigilante (automatico)'; // lo que se anota en los bloqueos: nunca el nick con el que habla
const nombreDeSala = (id) => (salas.get(id) ? salas.get(id).nombre : 'sala cerrada');
const VENTANA_PUNTOS_MS = 10 * 60 * 1000;
const PUNTOS_AVISO = 3;
const PUNTOS_BLOQUEO = 6;
const HORAS_BLOQUEO_BOT = [1, 24, 72];
const puntosPorPersona = new Map();     // clave de persona -> [{ t, p }]
const bloqueosDelBot = new Map();       // ip -> [momentos de bloqueos del bot] (para ir subiendo la duracion)
const ultimoAvisoPublico = new Map();   // clave -> momento del ultimo aviso del bot en la sala
const ultimaAlertaStaff = new Map();    // clave -> momento de la ultima alerta enviada al staff
const calorPorSala = new Map();         // salaId -> [{ clave, nick, t }] faltas de respeto recientes
const ultimaIntervencionSala = new Map(); // salaId -> momento de la ultima intervencion por discusion
const apercibidosPorDiscusion = new Map(); // clave -> momento en que el bot pidio calma (si repite, suma mas puntos)
const VENTANA_CALOR_MS = 3 * 60 * 1000;
const ENFRIAMIENTO_SALA_MS = 3 * 60 * 1000;
const MOTIVO_BOT = 'Faltas de respeto o enfrentamientos reiterados (detección automática)';

function hayStaffConectado() {
  return !!adminSocketId || moderadores.size > 0;
}

const AVISOS_BOT = [
  (n) => `@${n} vamos a mantener el respeto por aquí 🙏 aquí venimos a pasarlo bien`,
  (n) => `@${n} ese tono no es el de La Plaza. Educación, respeto y buen humor, por favor 😊`,
  (n) => `@${n} recuerda las normas: sin insultos ni malas formas. Si sigues, tendré que apartarte del chat`
];
const CALMA_BOT = [
  (a, b) => `${a} y ${b}, parad un momento 🙏 cada uno puede pensar distinto sin faltarse al respeto. Si seguís así, os apartaré del chat`,
  (a, b) => `Eh, ${a} y ${b}: respiremos hondo 😌 la discusión no merece insultos. Un poco de buen humor y todos tan amigos`
];
const elegir = (l) => l[Math.floor(Math.random() * l.length)];

function decirComoBot(salaId, texto) {
  io.to(salaId).emit('mensajeSala', {
    salaId, id: 'bot_' + Date.now() + '_' + Math.floor(Math.random() * 1000), nick: nickBot(), rol: 'usuario',
    registrado: false, tipo: 'texto', texto, hora: horaMadrid()
  });
}

// Bloqueo del bot por IP y por cuenta, escalado 1 h -> 24 h -> 72 h. Solo lo ve la persona bloqueada; al staff le queda anotado.
async function bloquearPorBot(socket, ip, nick, motivo, salaId, opc = {}) {
  const ahora = Date.now();
  const previos = (bloqueosDelBot.get(ip) || []).filter(t => ahora - t < 7 * 24 * 60 * 60 * 1000);
  const escala = opc.escala || HORAS_BLOQUEO_BOT;
  const horas = opc.horas || escala[Math.min(previos.length, escala.length - 1)];
  previos.push(ahora);
  bloqueosDelBot.set(ip, previos);
  const expira = ahora + horas * 60 * 60 * 1000;
  const datos = { expira, motivo, nivel: 0 };
  const uClave = socket.data.registrado && socket.data.usuario ? socket.data.usuario.toLowerCase() : null;
  ipsBaneadasCache.set(ip, datos);
  if (uClave) cuentasBaneadasCache.set(uClave, datos);
  if (baneadosCol) {
    try {
      await baneadosCol.updateOne({ ip }, { $set: { nick, usuarioClave: uClave, baneadoPor: BOT_FIRMA, fecha: new Date(), expira: new Date(expira), motivo, nivel: 0, horas, mensajesApelacion: [] } }, { upsert: true });
    } catch (e) { /* silencioso */ }
  }
  socket.emit('estasBaneado', avisoBloqueo(datos));
  socket.disconnect(true);
  const dur = horas === 1 ? '1 hora' : textoDuracion(horas);
  avisarAlStaff(`${opc.urgente ? '🚨 MENORES' : '🤖 Vigilante'}: ${nick} bloqueado ${dur} · ${motivo}${salaId ? ' · en "' + nombreDeSala(salaId) + '"' : ' · en un chat privado'}${opc.extra || ''}`);
}

// Menores y pederastia: tolerancia cero. Sin avisos previos: el mensaje no se publica y la persona se bloquea al momento.
const MOTIVOS_MENORES = {
  pedofilia: 'Contenido relacionado con menores o abuso infantil (tolerancia cero)',
  menor_declarado: 'Indicas ser menor de edad: este chat es solo para mayores de 18 años',
  palabra_infantil: 'Uso de palabras que hacen referencia a menores: este chat es solo para mayores de 18 años'
};
async function accionMenores(socket, ip, nick, salaId, mn, texto) {
  const grave = mn.nivel !== 'palabra_infantil';
  await bloquearPorBot(socket, ip, nick, MOTIVOS_MENORES[mn.nivel], salaId, {
    horas: grave ? 168 : null, escala: [24, 72, 168], urgente: true,
    extra: grave ? ` · Texto: «${String(texto).replace(/\s+/g, ' ').slice(0, 120)}» · Si hay indicios de delito, valorad comunicarlo a las autoridades.` : ''
  });
}

// Anota conducta inadecuada de una persona y decide: nada, aviso o bloqueo. Devuelve { bloqueado }.
async function registrarConducta(socket, ip, nick, salaId, { puntos, motivo, tipo, dirigidoA, publico = true }) {
  if (esModOAdmin(socket.id) || salaId === 'staff') return { bloqueado: false }; // el staff no se vigila; Staff la llevan ellos
  const ahora = Date.now();
  const clave = claveDePersona(socket);
  const staff = hayStaffConectado();

  // Si ya se le pidio calma por una discusion y repite, cuenta mas
  const apercibido = apercibidosPorDiscusion.get(clave);
  if (apercibido && ahora - apercibido < 5 * 60 * 1000 && (tipo === 'insulto' || tipo === 'hostil')) puntos += 2;

  const lista = (puntosPorPersona.get(clave) || []).filter(x => ahora - x.t < VENTANA_PUNTOS_MS);
  lista.push({ t: ahora, p: puntos });
  puntosPorPersona.set(clave, lista);
  const total = lista.reduce((a, x) => a + x.p, 0);

  // ---- calor de la sala: discusiones entre varias personas ----
  if (tipo === 'insulto' || tipo === 'hostil') {
    const ev = (calorPorSala.get(salaId) || []).filter(x => ahora - x.t < VENTANA_CALOR_MS);
    ev.push({ clave, nick, t: ahora });
    calorPorSala.set(salaId, ev);
    const personas = new Map(); ev.forEach(x => personas.set(x.clave, x.nick));
    if (personas.size >= 2 && ev.length >= 3 && ahora - (ultimaIntervencionSala.get(salaId) || 0) > ENFRIAMIENTO_SALA_MS) {
      ultimaIntervencionSala.set(salaId, ahora);
      const nombres = Array.from(personas.values()).slice(0, 3);
      Array.from(personas.keys()).forEach(k => apercibidosPorDiscusion.set(k, ahora));
      if (staff) avisarAlStaff(`⚠️ Posible discusión en "${nombreDeSala(salaId)}" entre ${nombres.join(', ')}. El bot ha pedido calma.`);
      decirComoBot(salaId, elegir(CALMA_BOT)(`@${nombres[0]}`, `@${nombres[1]}`));
    }
  }

  // ---- amenaza / odio o suma de puntos: bloqueo (el bot actua aunque haya staff conectado, por si esta distraido) ----
  // Norma estricta: falta de respeto, palabra malsonante o enlace bloquean a la primera (las mayusculas siguen con aviso)
  if (total >= PUNTOS_BLOQUEO || ['grave', 'insulto', 'groseria', 'hostil', 'enlace'].includes(tipo)) {
    puntosPorPersona.delete(clave);
    calorPorSala.forEach((l, k) => calorPorSala.set(k, l.filter(x => x.clave !== clave))); // quien se bloquea ya no cuenta en la discusion
    await bloquearPorBot(socket, ip, nick, motivo || MOTIVO_BOT, salaId); // avisa al staff y lo deja anotado
    return { bloqueado: true };
  }

  // ---- aviso ----
  if (total >= PUNTOS_AVISO) {
    if (staff && ahora - (ultimaAlertaStaff.get(clave) || 0) > 5 * 60 * 1000) {
      ultimaAlertaStaff.set(clave, ahora);
      avisarAlStaff(`🤖 Vigilante: ${nick} está faltando al respeto en "${nombreDeSala(salaId)}" (${motivo}). El bot le ha avisado.`);
    }
    if (publico && ahora - (ultimoAvisoPublico.get(clave) || 0) > 60 * 1000) {
      ultimoAvisoPublico.set(clave, ahora);
      decirComoBot(salaId, elegir(AVISOS_BOT)(nick));
    }
  }
  return { bloqueado: false };
}
setInterval(() => {
  const ahora = Date.now();
  puntosPorPersona.forEach((l, k) => { if (!l.some(x => ahora - x.t < VENTANA_PUNTOS_MS)) puntosPorPersona.delete(k); });
  ultimoAvisoPublico.forEach((t, k) => { if (ahora - t > 10 * 60 * 1000) ultimoAvisoPublico.delete(k); });
  ultimaAlertaStaff.forEach((t, k) => { if (ahora - t > 30 * 60 * 1000) ultimaAlertaStaff.delete(k); });
  apercibidosPorDiscusion.forEach((t, k) => { if (ahora - t > 10 * 60 * 1000) apercibidosPorDiscusion.delete(k); });
  calorPorSala.forEach((l, k) => { if (!l.some(x => ahora - x.t < VENTANA_CALOR_MS)) calorPorSala.delete(k); });
  bloqueosDelBot.forEach((l, k) => { if (!l.some(t => ahora - t < 7 * 24 * 60 * 60 * 1000)) bloqueosDelBot.delete(k); });
}, 60 * 1000).unref();

// ---- Mensajes repetidos: no se permite repetir el mismo texto (seguido ni pasado un rato) ----
const REPETICION_VENTANA_MS = 5 * 60 * 1000;   // se cuentan las veces que UNA MISMA PERSONA dice la misma frase en estos minutos
const REPETICION_MAX_IGUALES = 2;                // la misma frase se permite hasta 2 veces; la 3.ª ya es repetir
const REPETICION_AVISO_VALIDO_MS = 60 * 60 * 1000; // el aviso previo vale 1 hora; si repite despues de avisar, se bloquea
const historialTextos = new Map();   // persona -> [{ n, t }]  (solo sus propios mensajes)
const avisosRepeticion = new Map();  // persona -> momento del aviso

// Saludos y palabras de uso diario: nunca cuentan como repeticion ("hola", "ok", "buenos dias", "gracias"...)
const PALABRAS_COMUNES = new Set(('hola holaa buenas buenos dias dia tardes tarde noches noche a todos todas todo que tal como estas estais ' +
  'estas va vais gracias muchas vale ok okey oki si no sip nop claro bien genial guay jaja jeje jiji jajaja ' +
  'adios chao ciao bye hasta luego pronto manana saludos buen bienvenido bienvenida bienvenidos hey ey buenisimo igualmente ' +
  'de nada por favor perdon lo siento yo tu el ella nosotros y e o pero mas me te se').split(' '));
function normalizarTexto(t) {
  return String(t).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ').replace(/(.)\1{2,}/g, '$1$1').trim();
}
// Cada persona cuenta por separado: la cuenta si la tiene, y si no, su conexion. NUNCA por IP
// (varias personas comparten IP en una casa, una oficina o los datos moviles).
function claveDePersona(socket) {
  return socket.data.registrado && socket.data.usuario ? 'u:' + socket.data.usuario.toLowerCase() : 's:' + socket.id;
}
function esFraseDeUsoComun(n) {
  const palabras = n.split(' ');
  return palabras.length < 2 || palabras.every(p => PALABRAS_COMUNES.has(p));
}
// Devuelve true si esta persona ya ha dicho esta misma frase demasiadas veces seguidas (sin guardarla).
function esRepeticion(socket, texto) {
  const n = normalizarTexto(texto);
  if (n.length < 4 || esFraseDeUsoComun(n)) return false; // palabras sueltas, saludos y emojis no cuentan
  const clave = claveDePersona(socket);
  const ahora = Date.now();
  const lista = (historialTextos.get(clave) || []).filter(x => ahora - x.t < REPETICION_VENTANA_MS);
  const veces = lista.filter(x => x.n === n).length;
  if (veces >= REPETICION_MAX_IGUALES) { historialTextos.set(clave, lista); return true; }
  lista.push({ n, t: ahora });
  if (lista.length > 30) lista.shift();
  historialTextos.set(clave, lista);
  return false;
}
// Quien "habla" en el aviso automatico: el administrador si esta, si no un moderador, si no el bot
function emisorAutomatico() {
  if (adminSocketId && usuariosConectados.get(adminSocketId)) return { nick: usuariosConectados.get(adminSocketId), rol: 'admin', registrado: true };
  const idMod = Array.from(moderadores).find(id => usuariosConectados.get(id));
  if (idMod) return { nick: usuariosConectados.get(idMod), rol: 'moderador', registrado: true };
  return { nick: nickBot(), rol: 'usuario', registrado: false };
}
setInterval(() => {
  const ahora = Date.now();
  historialTextos.forEach((l, k) => { if (!l.some(x => ahora - x.t < REPETICION_VENTANA_MS)) historialTextos.delete(k); });
  avisosRepeticion.forEach((t, k) => { if (ahora - t > REPETICION_AVISO_VALIDO_MS) avisosRepeticion.delete(k); });
}, 60 * 1000).unref();

// ---- Deteccion de "gritar" en mayusculas ----
const BLOQUEO_MAYUS_MS = 60 * 1000;
const bloqueadosPorMayus = new Map(); // socket.id -> timestamp hasta el que esta bloqueado

function esGritando(texto) {
  const soloLetras = texto.replace(/[^a-zA-ZÀ-ÿ]/g, '');
  if (soloLetras.length < 8) return false;
  const mayusculas = soloLetras.replace(/[^A-ZÀ-Ý]/g, '');
  return mayusculas.length / soloLetras.length > 0.8;
}

// ---- Reportes: aviso al staff cuando varias personas distintas reportan a la misma ----
const MOTIVOS_REPORTE = ['Acoso o insultos', 'Contenido sexual o inapropiado', 'Spam o publicidad', 'Otro motivo'];
const REPORTES_AVISO = 3;
const REPORTES_VENTANA_MS = 30 * 60 * 1000;
const reportesPorNick = new Map();  // nick en minusculas -> [{ por, t }]
const reportesAvisados = new Map(); // nick en minusculas -> momento del aviso
const textosPrivados = new Map();   // canalId -> ultimos textos (solo memoria, se borran al cerrar; sirven para adjuntarlos a una denuncia)
function avisarAlStaff(texto) {
  [adminSocketId, ...moderadores].filter(Boolean).forEach(id => io.to(id).emit('sistema', { texto }));
  guardarEnHistorialStaff({ tipo: 'sistema', texto });
}
function registrarReporte(reportado, porQuien) {
  const k = String(reportado).toLowerCase();
  const ahora = Date.now();
  const lista = (reportesPorNick.get(k) || []).filter(x => ahora - x.t < REPORTES_VENTANA_MS);
  lista.push({ por: String(porQuien).toLowerCase(), t: ahora });
  reportesPorNick.set(k, lista);
  const distintos = new Set(lista.map(x => x.por)).size;
  const avisadoEn = reportesAvisados.get(k);
  if (distintos >= REPORTES_AVISO && !(avisadoEn && ahora - avisadoEn < REPORTES_VENTANA_MS)) {
    reportesAvisados.set(k, ahora);
    avisarAlStaff(`⚠️ ${reportado} ya tiene reportes de ${distintos} personas distintas en los últimos 30 minutos. Conviene revisarlo.`);
  }
}
setInterval(() => {
  const ahora = Date.now();
  reportesPorNick.forEach((l, k) => { if (!l.some(x => ahora - x.t < REPORTES_VENTANA_MS)) reportesPorNick.delete(k); });
  reportesAvisados.forEach((t, k) => { if (ahora - t > REPORTES_VENTANA_MS) reportesAvisados.delete(k); });
}, 5 * 60 * 1000).unref();

// ---- Videollamada en chats privados: el servidor solo reenvia la señalizacion entre las dos personas ----
const llamadas = new Map(); // canalId -> { a, b, estado: 'solicitada'|'activa', timer }
function terminarLlamada(canalId, motivo) {
  const l = llamadas.get(canalId);
  if (!l) return;
  clearTimeout(l.timer);
  llamadas.delete(canalId);
  [l.a, l.b].forEach(id => {
    const sk = io.sockets.sockets.get(id);
    if (!sk) return;
    if (sk.data.llamadaCanal === canalId) sk.data.llamadaCanal = null;
    sk.emit('llamadaFin', { canalId, motivo });
  });
}
// STUN publico por defecto. Si algun dia hace falta TURN (redes que bloquean la conexion directa),
// se activa con las variables de Render TURN_URLS, TURN_USERNAME y TURN_CREDENTIAL.
function construirIce() {
  const lista = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }];
  if (process.env.TURN_URLS) {
    lista.push({ urls: process.env.TURN_URLS.split(',').map(x => x.trim()).filter(Boolean), username: process.env.TURN_USERNAME || '', credential: process.env.TURN_CREDENTIAL || '' });
  }
  return lista;
}
const ICE_SERVERS = construirIce();

io.on('connection', (socket) => {
  const ip = obtenerIP(socket);
  const bloqueoIP = bloqueoActivo(ipsBaneadasCache, ip);
  if (bloqueoIP) {
    socket.emit('estasBaneado', avisoBloqueo(bloqueoIP));
    socket.disconnect(true);
    return;
  }

  const nick = generarNick();
  usuariosConectados.set(socket.id, nick);
  socket.data.salasUnidas = new Set();
  socket.data.privados = new Map(); // otroNick -> canalId
  socket.data.registrado = false;

  socket.data.dentro = false; // hasta que no entre de verdad (invitado, registro o inicio de sesion) no cuenta como presente
  socket.emit('bienvenida', { nick, totalConectados: totalDentro(), salas: listaSalasPara(socket.id) });
  socket.emit('configCuenta', { recuperacion: recuperacion.activo() });
  socket.emit('avatares', mapaAvatares());
  socket.emit('iceServers', ICE_SERVERS);

  // ---- Entrar de verdad en el chat (invitado) ----
  function marcarDentro() {
    if (socket.data.dentro) return false;
    socket.data.dentro = true;
    socket.join('dentro');
    io.emit('totalConectados', totalDentro());
    return true;
  }
  // ---- Suma para entrar: frena programas automaticos. El pase sirve para reconectar sin repetirla (12 h, misma IP) ----
  const firmar = (dato) => require('crypto').createHmac('sha256', SECRETO_PASE).update(dato + '|' + obtenerIP(socket)).digest('hex');
  socket.on('pedirSuma', (responder) => {
    if (typeof responder !== 'function') return;
    const a = 1 + Math.floor(Math.random() * 9), b = 1 + Math.floor(Math.random() * 9);
    socket.data.suma = a + b;
    responder({ a, b });
  });
  socket.on('resolverSuma', (datos, responder) => {
    const { respuesta, pase } = datos || {};
    const [caduca, firma] = String(pase || '').split('.');
    const paseValido = Number(caduca) > Date.now() && firma === firmar(caduca);
    if (paseValido || (socket.data.suma && Number(respuesta) === socket.data.suma)) socket.data.humano = true;
    socket.data.suma = null; // cada suma sirve un solo intento
    const hasta = Date.now() + 12 * 3600 * 1000;
    if (typeof responder === 'function') responder(socket.data.humano ? { ok: true, pase: hasta + '.' + firmar(String(hasta)) } : { ok: false });
  });
  const exigirSuma = () => {
    if (socket.data.humano) return false;
    socket.emit('sumaPendiente');
    return true;
  };

  socket.on('entrarChat', () => {
    if (exigirSuma()) return;
    if (marcarDentro()) socket.to('dentro').emit('sistema', { texto: `${usuariosConectados.get(socket.id)} se ha conectado` });
  });

  // ---- Registro de cuenta nueva ----
  // ---- Cerrar sesion (vuelve a ser usuario anonimo con nick aleatorio) ----
  const hacerCerrarSesion = () => {
    const nickAnterior = usuariosConectados.get(socket.id);
    if (adminSocketId === socket.id) adminSocketId = null;
    moderadores.delete(socket.id);
    Array.from(socket.data.privados.values()).forEach(canalId => cerrarPrivadoInterno(socket, canalId, 'desconexion'));
    Array.from(socket.data.salasUnidas).forEach(id => abandonarSala(socket, id, false));
    socket.data.registrado = false;
    socket.data.usuario = null;
    const estabaDentro = !!socket.data.dentro;
    socket.data.dentro = false;
    socket.data.estado = 'disponible';
    socket.leave('dentro');

    const nuevoNick = generarNick();
    usuariosConectados.set(socket.id, nuevoNick);

    socket.emit('sesionCerrada', { nick: nuevoNick });
    if (estabaDentro) io.to('dentro').emit('sistema', { texto: `${nickAnterior} ha cerrado sesion` });
    io.emit('totalConectados', totalDentro());
    emitirSalasATodos();
  };
  socket.on('cerrarSesion', hacerCerrarSesion);

  socket.on('registrar', async ({ usuario, contrasena, mayorDeEdad, email }) => {
    if (exigirSuma()) return;
    if (!usuariosCol) { socket.emit('error_app', 'El registro no esta disponible ahora mismo.'); return; }
    if (!mayorDeEdad) { socket.emit('error_app', 'Debes confirmar que eres mayor de 18 años para registrarte.'); return; }
    const u = String(usuario || '').trim();
    const uClave = u.toLowerCase();
    const p = String(contrasena || '');
    if (!/^[a-zA-Z0-9_.-]{3,20}$/.test(u)) {
      socket.emit('error_app', 'El usuario debe tener 3-20 caracteres: letras, numeros, guion (-), guion bajo (_) o punto (.), sin espacios.');
      return;
    }
    if (guardian.nombreReservado(u)) { socket.emit('error_app', 'Ese nombre no está disponible: los nombres que se parecen a moderador, administrador, staff o similares están reservados. Elige otro.'); return; }
    if (guardian.nombreMenor(u)) { socket.emit('error_app', 'Ese nombre no está permitido: no se aceptan nombres que sugieran un menor, ni insultos, palabras malsonantes o de contenido sexual, ni referencias a fotos o vídeos. Elige otro.'); return; }
    const errorContrasena = recuperacion.validarContrasena(p, uClave);
    if (errorContrasena) { socket.emit('error_app', errorContrasena); return; }
    let correo = null;
    if (recuperacion.activo()) {
      correo = recuperacion.normalizarEmail(email);
      if (!recuperacion.emailValido(correo)) {
        socket.emit('error_app', 'Escribe un correo electrónico válido. Lo necesitarás para recuperar tu contraseña.');
        return;
      }
    }
    try {
      const hash = await bcrypt.hash(p, 10);
      await usuariosCol.insertOne({ usuario: u, usuarioClave: uClave, hash, rol: 'usuario', mayorDeEdad: true, email: correo, emailVerificado: false, creado: new Date() });
      aplicarSesion(socket, u, 'usuario');
      socket.emit('sesionIniciada', { usuario: u, rol: 'usuario' });
      io.to('dentro').emit('sistema', { texto: `${u} se ha registrado` });
      if (correo) {
        const enviado = await recuperacion.enviarVerificacion({ usuario: u, usuarioClave: uClave }, correo);
        socket.emit('estadoCorreo', { email: recuperacion.enmascarar(correo), verificado: false });
        socket.emit('correoGuardado', { enviado });
      }
    } catch (err) {
      if (err.code === 11000) socket.emit('error_app', 'Ese nombre de usuario ya existe (no distingue mayusculas de minusculas).');
      else socket.emit('error_app', 'No se pudo completar el registro.');
    }
  });

  // ---- Inicio de sesion ----
  socket.on('iniciarSesion', async ({ usuario, contrasena }) => {
    if (exigirSuma()) return;
    if (!usuariosCol) { socket.emit('error_app', 'El inicio de sesion no esta disponible ahora mismo.'); return; }
    const uClave = String(usuario || '').trim().toLowerCase();

    const bloqueo = intentosLogin.get(uClave);
    if (bloqueo && bloqueo.bloqueadoHasta && Date.now() < bloqueo.bloqueadoHasta) {
      const minutosRestantes = Math.ceil((bloqueo.bloqueadoHasta - Date.now()) / 60000);
      socket.emit('error_app', `Demasiados intentos fallidos. Espera ${minutosRestantes} minuto(s) antes de volver a intentarlo.`);
      return;
    }

    const doc = await usuariosCol.findOne({ usuarioClave: uClave });
    const ok = doc && await bcrypt.compare(String(contrasena || ''), doc.hash);

    if (!ok) {
      const actual = intentosLogin.get(uClave) || { intentos: 0, bloqueadoHasta: null };
      actual.intentos += 1;
      if (actual.intentos >= MAX_INTENTOS_LOGIN) {
        actual.bloqueadoHasta = Date.now() + BLOQUEO_LOGIN_MS;
        actual.intentos = 0;
        intentosLogin.set(uClave, actual);
        socket.emit('error_app', 'Demasiados intentos fallidos. Esta cuenta se bloquea 15 minutos por seguridad.');
      } else {
        intentosLogin.set(uClave, actual);
        const restantes = MAX_INTENTOS_LOGIN - actual.intentos;
        socket.emit('error_app', `Usuario o contrasena incorrectos. Te queda${restantes === 1 ? '' : 'n'} ${restantes} intento${restantes === 1 ? '' : 's'} antes de un bloqueo temporal.`);
      }
      return;
    }

    intentosLogin.delete(uClave);
    const bloqueoCuenta = bloqueoActivo(cuentasBaneadasCache, uClave);
    if (bloqueoCuenta) {
      socket.emit('estasBaneado', avisoBloqueo(bloqueoCuenta));
      socket.disconnect(true);
      return;
    }
    aplicarSesion(socket, doc.usuario, doc.rol);
    socket.emit('sesionIniciada', { usuario: doc.usuario, rol: doc.rol });
    socket.emit('estadoCorreo', { email: doc.email ? recuperacion.enmascarar(doc.email) : null, verificado: !!doc.emailVerificado });
    socket.emit('estadoContrasena', estadoContrasenaDe(doc)); // para recomendar cambiarla cada mes (no es obligatorio)
    io.to('dentro').emit('sistema', { texto: `${doc.usuario} ha iniciado sesion` });
  });

  // ---- Cambiar la propia contraseña (hay que escribir la actual; se cierran las demás sesiones de la cuenta) ----
  const DIAS_RECORDATORIO_CONTRASENA = 30;
  const DIAS_POSPONER_RECORDATORIO = 7;
  function estadoContrasenaDe(doc) {
    const ref = doc.contrasenaCambiada || doc.creado || null;
    const dias = ref ? Math.floor((Date.now() - new Date(ref).getTime()) / 86400000) : 999;
    const pospuesto = doc.recordatorioContrasenaHasta && new Date(doc.recordatorioContrasenaHasta).getTime() > Date.now();
    return { dias, recordar: dias >= DIAS_RECORDATORIO_CONTRASENA && !pospuesto };
  }
  socket.on('cambiarContrasena', async ({ actual, nueva }) => {
    const fallo = (t) => socket.emit('errorCambioContrasena', t);
    if (!usuariosCol || !socket.data.registrado || !socket.data.usuario) { fallo('Inicia sesión con tu cuenta para cambiar la contraseña.'); return; }
    const uClave = socket.data.usuario.toLowerCase();
    if (!recuperacion.permitir('cambio-pass:' + uClave, 5, 60 * 60 * 1000)) { fallo('Demasiados intentos. Inténtalo de nuevo más tarde.'); return; }
    const a = String(actual || ''), n = String(nueva || '');
    if (!a) { fallo('Escribe tu contraseña actual.'); return; }
    const err = recuperacion.validarContrasena(n, uClave);
    if (err) { fallo(err); return; }
    try {
      const doc = await usuariosCol.findOne({ usuarioClave: uClave });
      if (!doc || !(await bcrypt.compare(a, doc.hash))) { fallo('La contraseña actual no es correcta.'); return; }
      if (await bcrypt.compare(n, doc.hash)) { fallo('La nueva contraseña tiene que ser distinta de la actual.'); return; }
      const hash = await bcrypt.hash(n, 10);
      await usuariosCol.updateOne({ usuarioClave: uClave }, { $set: { hash, contrasenaCambiada: new Date() }, $unset: { recordatorioContrasenaHasta: '' } });
      if (tokensCuentaCol) await tokensCuentaCol.deleteMany({ tipo: 'reset', usuarioClave: uClave }); // los enlaces de recuperación antiguos dejan de valer
      intentosLogin.delete(uClave);
      let cerradas = 0;
      io.sockets.sockets.forEach(s => { // cualquier otro dispositivo con esta cuenta abierta se cierra
        if (s.id !== socket.id && s.data && s.data.usuario && s.data.usuario.toLowerCase() === uClave) { s.disconnect(true); cerradas++; }
      });
      if (doc.email && doc.emailVerificado) recuperacion.avisarCambioContrasena(doc.email, doc.usuario);
      socket.emit('contrasenaCambiada', { otrasSesionesCerradas: cerradas });
    } catch (e) {
      console.error('Cambiar contraseña:', e.message);
      fallo('No se pudo cambiar la contraseña. Inténtalo de nuevo.');
    }
  });
  socket.on('posponerRecordatorioContrasena', async () => {
    if (!usuariosCol || !socket.data.registrado || !socket.data.usuario) return;
    try { await usuariosCol.updateOne({ usuarioClave: socket.data.usuario.toLowerCase() }, { $set: { recordatorioContrasenaHasta: new Date(Date.now() + DIAS_POSPONER_RECORDATORIO * 86400000) } }); } catch (e) { /* silencioso */ }
  });

  // ---- Eliminar la propia cuenta (hay que repetir la contraseña) ----
  socket.on('eliminarCuenta', async ({ contrasena }) => {
    if (!usuariosCol || !socket.data.registrado || !socket.data.usuario) { socket.emit('error_app', 'Inicia sesión con tu cuenta para poder eliminarla.'); return; }
    const uClave = socket.data.usuario.toLowerCase();
    if (!recuperacion.permitir('del-cta:' + uClave, 5, 60 * 60 * 1000)) { socket.emit('error_app', 'Demasiados intentos. Inténtalo de nuevo más tarde.'); return; }
    const doc = await usuariosCol.findOne({ usuarioClave: uClave });
    if (!doc || !(await bcrypt.compare(String(contrasena || ''), doc.hash))) { socket.emit('error_app', 'La contraseña no es correcta.'); return; }
    if (doc.rol === 'admin') { socket.emit('error_app', 'La cuenta de administrador no se puede eliminar desde aquí.'); return; }

    await usuariosCol.deleteOne({ usuarioClave: uClave });
    if (avataresCache.delete(uClave)) io.emit('avatar', { clave: uClave, v: null });
    if (tokensCuentaCol) await tokensCuentaCol.deleteMany({ usuarioClave: uClave });
    if (notasStaffCol) await notasStaffCol.deleteMany({ nick: doc.usuario });
    if (estadisticasCol) estadisticasCol.updateOne({ _id: 'global' }, { $unset: { [`porUsuario.${doc.usuario}`]: '' } }).catch(() => {});
    if (doc.email && doc.emailVerificado) recuperacion.avisarEliminacion(doc.email, doc.usuario);

    hacerCerrarSesion();
    socket.emit('cuentaEliminada');
  });

  // ---- Equipo: avisar o retirar una foto de perfil, y (solo admin) eliminar una cuenta ----
  const conectadoPorCuenta = (clave) => Array.from(io.sockets.sockets.values()).filter(s => s.data.registrado && String(s.data.usuario || '').toLowerCase() === clave);
  socket.on('gestionarCuenta', async ({ usuario, accion } = {}) => {
    if (!esModOAdmin(socket.id) || !usuariosCol) return;
    const clave = String(usuario || '').toLowerCase();
    const doc = await usuariosCol.findOne({ usuarioClave: clave });
    if (!doc || doc.rol === 'admin') { socket.emit('error_app', 'No se puede actuar sobre esa cuenta.'); return; }
    if (accion === 'avisar') {
      const destinos = conectadoPorCuenta(clave);
      destinos.forEach(s => s.emit('error_app', '⚠️ Tu foto de perfil no cumple las normas. Cámbiala desde el menú de tu nombre o se retirará.'));
      socket.emit('avisoOk', destinos.length ? 'Aviso enviado.' : 'Esa persona no está conectada: el aviso no le ha llegado.');
    } else if (accion === 'quitarFoto') {
      await usuariosCol.updateOne({ usuarioClave: clave }, { $unset: { avatar: '', avatarPendiente: '' }, $set: { avatarRechazada: 'Se ha retirado tu foto porque no cumple las normas del chat.' } });
      if (avataresCache.delete(clave)) io.emit('avatar', { clave, v: null });
      socket.emit('avisoOk', 'Foto retirada.');
    } else if (accion === 'eliminar') {
      if (socket.id !== adminSocketId) { socket.emit('error_app', 'Solo el administrador puede eliminar cuentas.'); return; }
      await usuariosCol.deleteOne({ usuarioClave: clave });
      if (avataresCache.delete(clave)) io.emit('avatar', { clave, v: null });
      if (tokensCuentaCol) await tokensCuentaCol.deleteMany({ usuarioClave: clave });
      conectadoPorCuenta(clave).forEach(s => { s.emit('cuentaEliminada'); setTimeout(() => s.disconnect(true), 500); });
      socket.emit('avisoOk', `Cuenta "${doc.usuario}" eliminada.`);
    }
  });

  // ---- Foto de perfil: la sube la persona y NO se ve hasta que la aprueba el administrador ----
  socket.on('subirAvatar', async ({ dataUrl }) => {
    if (!usuariosCol || !socket.data.registrado || !socket.data.usuario) { socket.emit('error_app', 'Para poner una foto necesitas una cuenta (los invitados no pueden).'); return; }
    const uClave = socket.data.usuario.toLowerCase();
    if (!recuperacion.permitir('avatar:' + uClave, 6, 60 * 60 * 1000)) { socket.emit('error_app', 'Demasiados cambios de foto. Inténtalo más tarde.'); return; }
    if (typeof dataUrl !== 'string' || dataUrl.length > MAX_AVATAR_BASE64 || !dataUrlABuffer(dataUrl)) { socket.emit('error_app', 'La foto no es válida. Usa una imagen JPG, PNG o WebP pequeña.'); return; }
    const esAdmin = socket.id === adminSocketId;
    if (esAdmin) {
      // El administrador es quien revisa: su propia foto queda aprobada directamente
      await aprobarAvatar(uClave, socket.data.usuario, dataUrl);
    } else {
      await usuariosCol.updateOne({ usuarioClave: uClave }, { $set: { avatarPendiente: { data: dataUrl, fecha: new Date() } }, $unset: { avatarRechazada: '' } });
      if (adminSocketId) io.to(adminSocketId).emit('sistema', { texto: `🖼️ ${socket.data.usuario} ha enviado una foto de perfil. Revísala en el Panel de moderación.` });
      avisarPendientesAdmin().catch(() => {});
    }
    await enviarEstadoAvatarATodosSusSockets(uClave);
  });

  socket.on('quitarAvatar', async () => {
    if (!usuariosCol || !socket.data.registrado || !socket.data.usuario) return;
    const uClave = socket.data.usuario.toLowerCase();
    await usuariosCol.updateOne({ usuarioClave: uClave }, { $unset: { avatar: '', avatarPendiente: '', avatarRechazada: '' } });
    if (avataresCache.delete(uClave)) io.emit('avatar', { clave: uClave, v: null });
    await enviarEstadoAvatarATodosSusSockets(uClave);
    avisarPendientesAdmin().catch(() => {});
  });

  socket.on('pedirAvataresPendientes', async () => {
    if (!esModOAdmin(socket.id) || !usuariosCol) return;
    const docs = await usuariosCol.find({ avatarPendiente: { $exists: true } }).sort({ _id: 1 }).limit(30).toArray();
    socket.emit('avataresPendientes', docs.map(d => ({ usuario: d.usuario, data: d.avatarPendiente.data, fecha: d.avatarPendiente.fecha })));
  });

  socket.on('resolverAvatar', async ({ usuario, aprobar }) => {
    if (!esModOAdmin(socket.id) || !usuariosCol) return;
    const uClave = String(usuario || '').toLowerCase();
    const doc = await usuariosCol.findOne({ usuarioClave: uClave });
    if (!doc || !doc.avatarPendiente) { socket.emit('error_app', 'Esa foto ya no está pendiente.'); return; }
    if (aprobar) await aprobarAvatar(uClave, doc.usuario, doc.avatarPendiente.data);
    else await usuariosCol.updateOne({ usuarioClave: uClave }, { $unset: { avatarPendiente: '' }, $set: { avatarRechazada: 'La foto no cumple las normas del chat. Puedes probar con otra.' } });
    await enviarEstadoAvatarATodosSusSockets(uClave);
    const pend = await usuariosCol.find({ avatarPendiente: { $exists: true } }).sort({ _id: 1 }).limit(30).toArray();
    socket.emit('avataresPendientes', pend.map(d => ({ usuario: d.usuario, data: d.avatarPendiente.data, fecha: d.avatarPendiente.fecha })));
    avisarPendientesAdmin().catch(() => {});
  });

  async function aprobarAvatar(uClave, nombre, dataUrl) {
    const r = dataUrlABuffer(dataUrl);
    if (!r) return;
    const v = Date.now();
    await usuariosCol.updateOne({ usuarioClave: uClave }, { $set: { avatar: { data: dataUrl, v } }, $unset: { avatarPendiente: '', avatarRechazada: '' } });
    avataresCache.set(uClave, { ...r, v });
    io.emit('avatar', { clave: uClave, v });
  }
  async function enviarEstadoAvatarATodosSusSockets(uClave) {
    for (const [id, nombre] of usuariosConectados.entries()) {
      if (String(nombre).toLowerCase() !== uClave) continue;
      const sk = io.sockets.sockets.get(id);
      if (sk && sk.data.registrado) await enviarEstadoAvatar(sk);
    }
  }

  // ---- Añadir o cambiar el correo de recuperación (hay que repetir la contraseña) ----
  socket.on('guardarCorreo', async ({ email, contrasena }) => {
    if (!usuariosCol || !socket.data.registrado || !socket.data.usuario) { socket.emit('error_app', 'Inicia sesión con tu cuenta para añadir un correo.'); return; }
    if (!recuperacion.activo()) { socket.emit('error_app', 'El envío de correos no está activo ahora mismo.'); return; }
    const uClave = socket.data.usuario.toLowerCase();
    if (!recuperacion.permitir('mail-cta:' + uClave, 5, 60 * 60 * 1000)) { socket.emit('error_app', 'Demasiados intentos. Inténtalo de nuevo más tarde.'); return; }
    const nuevo = recuperacion.normalizarEmail(email);
    if (!recuperacion.emailValido(nuevo)) { socket.emit('error_app', 'Escribe un correo electrónico válido.'); return; }
    const doc = await usuariosCol.findOne({ usuarioClave: uClave });
    if (!doc || !(await bcrypt.compare(String(contrasena || ''), doc.hash))) { socket.emit('error_app', 'La contraseña no es correcta.'); return; }
    const anterior = doc.email && doc.emailVerificado ? doc.email : null;
    await usuariosCol.updateOne({ usuarioClave: uClave }, { $set: { email: nuevo, emailVerificado: false } });
    const enviado = await recuperacion.enviarVerificacion(doc, nuevo);
    if (anterior && anterior !== nuevo) recuperacion.avisarCambioCorreo(anterior, doc.usuario);
    socket.emit('estadoCorreo', { email: recuperacion.enmascarar(nuevo), verificado: false });
    socket.emit('correoGuardado', { enviado });
  });

  async function enviarEstadoAvatar(sk) {
    if (!usuariosCol || !sk.data.usuario) return;
    const doc = await usuariosCol.findOne({ usuarioClave: sk.data.usuario.toLowerCase() });
    if (!doc) return;
    sk.emit('avatarEstado', {
      tiene: !!doc.avatar, v: doc.avatar ? doc.avatar.v : null,
      pendiente: doc.avatarPendiente ? doc.avatarPendiente.data : null,
      rechazada: doc.avatarRechazada || null
    });
  }
  async function avisarPendientesAdmin() {
    if (!adminSocketId || !usuariosCol) return;
    const n = await usuariosCol.countDocuments({ avatarPendiente: { $exists: true } });
    io.to(adminSocketId).emit('avataresPendientesN', n);
  }

  function aplicarSesion(socket, usuario, rol) {
    // Si venia de invitado con chats privados abiertos, se cierran (el nombre cambia y dejarian de coincidir)
    Array.from(socket.data.privados.values()).forEach(canalId => cerrarPrivadoInterno(socket, canalId, 'cerrado'));
    marcarDentro();
    usuariosConectados.set(socket.id, usuario);
    socket.data.registrado = true;
    socket.data.usuario = usuario;
    if (rol === 'admin') adminSocketId = socket.id;
    if (rol === 'moderador') moderadores.add(socket.id);
    if (rol === 'admin' || rol === 'moderador') unirStaffATodas(socket);
    salas.forEach(sl => { if (sl.creadorId === 's:' + socket.id) { sl.creadorId = claveCreador(socket); sl.creador = usuario; } });
    enviarEstadoAvatar(socket).catch(() => {});
    if (rol === 'admin') avisarPendientesAdmin().catch(() => {});
    io.emit('totalConectados', totalDentro());
    emitirSalasATodos();
    // El nombre ha cambiado (de invitado a cuenta): se refresca la lista de personas de sus salas
    socket.data.salasUnidas.forEach(id => {
      const sl = salas.get(id);
      if (sl) io.emit('usuariosDeSala', { salaId: id, usuarios: usuariosDeSala(sl), roles: rolesDeSala(sl), estados: estadosDeSala(sl) });
    });
  }

  // ---- Crear sala ----
  socket.on('crearSala', ({ nombre }) => {
    if (!socket.data.dentro) return;
    const nombreLimpio = String(nombre || '').trim().slice(0, 30);
    if (!nombreLimpio) return;
    if (guardian.contieneEnlace(nombreLimpio)) { socket.emit('error_app', '🚫 El nombre de una sala no puede llevar enlaces.'); return; }
    const privilegiado = esModOAdmin(socket.id);
    const salasVisibles = Array.from(salas.values()).filter(s => !s.oculta && !s.fija).length;
    if (salasVisibles >= MAX_SALAS) { socket.emit('error_app', `Ya existen ${MAX_SALAS} salas creadas, el máximo permitido. No se pueden crear más hasta que se elimine alguna.`); return; }
    if (!privilegiado && salasPropiasDe(socket) >= MAX_SALAS_POR_USUARIO) {
      socket.emit('error_app', `Ya estas en ${MAX_SALAS_POR_USUARIO} salas. Sal de alguna para poder crear otra.`);
      return;
    }
    const id = 'sala_' + Date.now() + '_' + Math.floor(Math.random() * 1000);
    const sala = { id, nombre: nombreLimpio, imagenes: false, videos: false, icono: iconoParaNombre(nombreLimpio), creador: usuariosConectados.get(socket.id), creadorId: claveCreador(socket), usuarios: new Set(), vacioDesde: null, permanente: privilegiado, ultimaActividad: Date.now() };
    salas.set(id, sala);
    if (sala.permanente) guardarSalaFija(sala);
    // Quien la crea entra directamente; el staff conectado (admin y moderadores) tambien, para tenerla controlada
    unirseASala(socket, sala, false);
    io.sockets.sockets.forEach(s => {
      if (s.id !== socket.id && esModOAdmin(s.id) && s.data.salasUnidas) unirseASala(s, sala, true);
    });
    emitirSalasATodos();
    io.emit('usuariosDeSala', { salaId: id, usuarios: usuariosDeSala(sala), roles: rolesDeSala(sala), estados: estadosDeSala(sala) });
    const totalAhora = Array.from(salas.values()).filter(x => !x.oculta && !x.fija).length;
    const esLaUltima = totalAhora >= MAX_SALAS;
    rotarNickBot(); // cada sala nueva, el bot cambia de nick
    io.emit('sistema', { texto: `${usuariosConectados.get(socket.id)} ha creado la sala "${nombreLimpio}"` + (esLaUltima ? ` · Ya hay ${MAX_SALAS} salas: no se podrán crear más hasta que se elimine alguna.` : '') });
    if (esLaUltima) socket.emit('avisoOk', `Has creado la última sala que se puede crear (${MAX_SALAS} de ${MAX_SALAS}). No se podrán crear más hasta que se elimine alguna.`);
  });

  // ---- Permitir o quitar las fotos en una sala (solo staff) ----
  socket.on('permitirFotos', ({ salaId, permitir, tipo }) => {
    if (!esModOAdmin(socket.id)) return;
    const sala = salas.get(salaId);
    if (!sala || sala.oculta) return;
    const esVideo = tipo === 'videos';
    if (esVideo) sala.videos = !!permitir; else sala.imagenes = !!permitir;
    guardarAjustesSala(sala);
    emitirSalasATodos();
    // En silencio: solo el staff recibe la confirmacion; en la sala nadie recibe ningun aviso
    const activo = esVideo ? sala.videos : sala.imagenes;
    const ico = esVideo ? '🎬 Vídeos' : '📷 Fotos';
    [adminSocketId, ...moderadores].filter(Boolean).forEach(id => io.to(id).emit('sistema', { texto: activo ? `${ico} permitidos en "${sala.nombre}"` : `${ico} desactivados en "${sala.nombre}"` }));
  });

  // ---- Texto de informacion de cada sala (lo escribe el equipo) ----
  socket.on('guardarInfoSala', ({ salaId, texto } = {}) => {
    if (!esModOAdmin(socket.id)) return;
    const sala = salas.get(salaId);
    if (!sala || sala.oculta) return;
    const limpio = String(texto || '').trim().slice(0, 500);
    if (guardian.contieneEnlace(limpio)) { socket.emit('error_app', 'El texto de la sala no puede llevar enlaces.'); return; }
    sala.info = limpio;
    guardarAjustesSala(sala);
    emitirSalasATodos();
    socket.emit('avisoOk', 'Texto de la sala guardado.');
  });

  // ---- Cambiar de nick sin salir. Invitado: cada 10 min. Cuenta: con contraseña y cada 30 dias ----
  let cambiandoNick = false;
  socket.on('cambiarNick', async ({ nuevo, contrasena } = {}) => {
    const fallo = (t) => socket.emit('error_app', t);
    if (cambiandoNick || !socket.data.dentro) return;
    cambiandoNick = true;
    try {
      const u = String(nuevo || '').trim();
      const clave = u.toLowerCase();
      const anterior = usuariosConectados.get(socket.id);
      if (!/^[a-zA-Z0-9_.-]{3,20}$/.test(u)) return fallo('El nick debe tener 3-20 caracteres: letras, números, guion, guion bajo o punto, sin espacios.');
      if (guardian.nombreReservado(u) || guardian.nombreMenor(u)) return fallo('Ese nombre no está permitido por las normas de nombres del chat. Elige otro.');
      if (socket.data.privados.size) return fallo('Cierra tus chats privados antes de cambiar de nick.');
      if (Array.from(usuariosConectados.entries()).some(([id, n]) => id !== socket.id && n.toLowerCase() === clave)) return fallo('Ese nick ya lo está usando otra persona.');
      const claveAnterior = anterior.toLowerCase();
      if (usuariosCol && clave !== claveAnterior && await usuariosCol.findOne({ usuarioClave: clave })) return fallo('Ese nombre pertenece a una cuenta registrada.');
      if (socket.data.registrado) {
        if (!usuariosCol) return fallo('No se puede cambiar el nick ahora mismo.');
        if (!recuperacion.permitir('nick:' + claveAnterior, 5, 60 * 60 * 1000)) return fallo('Demasiados intentos. Inténtalo más tarde.');
        const doc = await usuariosCol.findOne({ usuarioClave: claveAnterior });
        if (!doc || !(await bcrypt.compare(String(contrasena || ''), doc.hash))) return fallo('La contraseña no es correcta.');
        if (doc.nickCambiado && Date.now() - new Date(doc.nickCambiado).getTime() < 30 * 86400000) return fallo('Solo se puede cambiar el nick una vez cada 30 días.');
        await usuariosCol.updateOne({ usuarioClave: claveAnterior }, { $set: { usuario: u, usuarioClave: clave, nickCambiado: new Date() } });
        if (tokensCuentaCol) await tokensCuentaCol.deleteMany({ usuarioClave: claveAnterior });
        const foto = avataresCache.get(claveAnterior);
        if (foto) { avataresCache.delete(claveAnterior); avataresCache.set(clave, foto); io.emit('avatar', { clave: claveAnterior, v: null }); io.emit('avatar', { clave, v: foto.v }); }
        salas.forEach(sl => { if (sl.creadorId === 'u:' + claveAnterior) { sl.creadorId = 'u:' + clave; sl.creador = u; if (sl.permanente) guardarAjustesSala(sl); } });
        socket.data.usuario = u;
      } else {
        if (Date.now() - (socket.data.nickCambiado || 0) < 10 * 60 * 1000) return fallo('Espera 10 minutos entre un cambio de nick y otro.');
        socket.data.nickCambiado = Date.now();
      }
      usuariosConectados.set(socket.id, u);
      socket.emit('nickCambiado', { nick: u });
      io.to('dentro').emit('sistema', { texto: `${anterior} ahora es ${u}` });
      difundirEstado(socket);
      emitirSalasATodos();
    } catch (e) {
      console.log('Error al cambiar de nick:', e.message);
      fallo('No se ha podido cambiar el nick.');
    } finally { cambiandoNick = false; }
  });

  // ---- Activar o quitar el modo lento de una sala (solo staff) ----
  socket.on('modoLentoSala', ({ salaId, activar } = {}) => {
    if (!esModOAdmin(socket.id)) return;
    const sala = salas.get(salaId);
    if (!sala || sala.oculta) return;
    sala.lento = !!activar;
    guardarAjustesSala(sala);
    emitirSalasATodos();
    const texto = sala.lento ? `🐢 Modo lento en "${sala.nombre}": un mensaje cada ${LENTO_MS / 1000} segundos.` : `🐢 Modo lento desactivado en "${sala.nombre}".`;
    const avisar = new Set([...sala.usuarios, adminSocketId, ...moderadores].filter(Boolean));
    avisar.forEach(id => io.to(id).emit('sistema', { texto }));
  });

  // ---- Fijar / desfijar una sala (solo staff). Una sala fija no se borra aunque quede vacia ----
  socket.on('fijarSala', ({ salaId, fijar }) => {
    if (!esModOAdmin(socket.id)) return;
    const sala = salas.get(salaId);
    if (!sala || sala.oculta || sala.fija) return;
    sala.permanente = !!fijar;
    if (sala.permanente) { sala.vacioDesde = null; guardarSalaFija(sala); }
    else { marcarEstadoVacio(sala); borrarSalaFija(sala.id); }
    emitirSalasATodos();
    // Solo el staff se entera: los usuarios no tienen por que saber si una sala esta fija
    [adminSocketId, ...moderadores].filter(Boolean).forEach(id => io.to(id).emit('sistema', { texto: sala.permanente ? `📌 La sala "${sala.nombre}" ha quedado fija` : `📌 La sala "${sala.nombre}" ya no esta fija` }));
  });

  // ---- Unirse a sala ----
  socket.on('unirseSala', ({ salaId }) => {
    if (!socket.data.dentro) return;
    const sala = salas.get(salaId);
    if (!sala) return;
    const privilegiado = esModOAdmin(socket.id);
    if (sala.oculta && !privilegiado) return;
    const yaUnido = socket.data.salasUnidas.has(salaId);
    if (!yaUnido && !privilegiado && !sala.fija && salasPropiasDe(socket) >= MAX_SALAS_POR_USUARIO) {
      socket.emit('error_app', `Solo puedes estar en ${MAX_SALAS_POR_USUARIO} salas a la vez. Sal de alguna para entrar en esta.`);
      return;
    }
    unirseASala(socket, sala, false);
    if (salaId === 'staff') enviarHistorialStaff(socket);
    emitirSalasATodos();
    io.emit('usuariosDeSala', { salaId, usuarios: usuariosDeSala(sala), roles: rolesDeSala(sala), estados: estadosDeSala(sala) });
  });

  // ---- Saludo al entrar en una sala (se registra despues de 'unirseSala', asi que ya se sabe si entro) ----
  socket.on('unirseSala', ({ salaId } = {}) => {
    const sala = salas.get(salaId);
    if (!sala || salaId === 'staff' || !sala.usuarios.has(socket.id)) return;
    socket.data.saludadas = socket.data.saludadas || new Set();
    if (socket.data.saludadas.has(salaId)) return;
    socket.data.saludadas.add(salaId);
    socket.emit('saludoSala', { salaId, texto: `👋 ¡Te damos la bienvenida a «${sala.nombre}»! Disfruta de la charla y trata a los demás con respeto. ✨` });
  });


  // ---- Salir de sala ----
  socket.on('salirSala', ({ salaId }) => {
    abandonarSala(socket, salaId, true);
    emitirSalasATodos();
  });

  // ---- Mensaje en una sala ----
  socket.on('mensajeSala', async ({ salaId, texto, imagenDataUrl, imagenNombre, respuestaAId, videoId, mediaId }) => {
    const sala = salas.get(salaId);
    if (!sala) return;
    const privilegiado = esModOAdmin(socket.id);
    if (!socket.data.salasUnidas.has(salaId)) return;

    if (estaEnFlood(socket.id)) {
      socket.emit('error_app', 'Estas enviando mensajes demasiado rapido. Espera unos segundos.');
      return;
    }

    const bloqueadoHasta = bloqueadosPorMayus.get(socket.id);
    if (bloqueadoHasta && Date.now() < bloqueadoHasta) {
      const segundosRestantes = Math.ceil((bloqueadoHasta - Date.now()) / 1000);
      socket.emit('error_app', `Espera ${segundosRestantes} segundos antes de volver a escribir.`);
      return;
    }

    const nick = usuariosConectados.get(socket.id);
    const ip = obtenerIP(socket);
    const hora = salaId === 'staff' ? fechaHoraMadrid() : horaMadrid();
    // Si responde a un mensaje, la cita se toma del servidor (no de lo que diga el cliente)
    const citada = respuestaAId ? (sala.recientes || []).find(m => m.id === String(respuestaAId)) : null;
    const respuesta = citada ? { id: citada.id, nick: citada.nick, texto: resumenCita(citada) } : null;

    // ---- Foto, GIF o video (ya subido por HTTP; aqui solo se publica una tarjeta con "Ver") ----
    const idMedia = mediaId || videoId;
    if (idMedia) {
      const m = mediaMem.get(String(idMedia));
      if (!m || m.usado || m.socketId !== socket.id || m.salaId !== salaId) {
        socket.emit('error_app', 'No se ha podido publicar el archivo. Vuelve a intentarlo.');
        return;
      }
      if (!(m.kind === 'video' ? salaPermiteVideos(sala) : salaPermiteFotos(sala))) {
        socket.emit('error_app', m.kind === 'video' ? 'En esta sala no se pueden enviar vídeos. Los puede activar un moderador.' : 'En esta sala no se pueden enviar fotos ni GIF. Los puede activar un moderador.');
        return;
      }
      m.usado = true;
      m.fecha = Date.now();
      const tipoMsg = m.kind === 'foto' ? 'imagen' : m.kind;
      const msg = { salaId, id: String(idMedia), nick, rol: rolDe(socket.id), registrado: !!socket.data.registrado, tipo: tipoMsg, mediaUrl: '/m/' + String(idMedia), bytes: m.buf.length, imagenNombre: String(imagenNombre || m.kind).slice(0, 80), hora };
      if (respuesta) msg.respuesta = respuesta;
      recordarMensaje(sala, msg);
      io.to(salaId).emit('mensajeSala', msg);
      const espectadores = [adminSocketId, ...moderadores].filter(sid => sid && !sala.usuarios.has(sid));
      espectadores.forEach(sid => io.to(sid).emit('mensajeSala', msg));
      const mins = m.kind === 'video' ? 5 : 3;
      socket.emit('sistema', { texto: `Tu ${m.kind === 'video' ? 'vídeo' : m.kind === 'gif' ? 'GIF' : 'foto'} se retira de la vista en ${mins} minutos.` });
      return;
    }

    if (!imagenDataUrl && esGritando(String(texto || ''))) {
      bloqueadosPorMayus.set(socket.id, Date.now() + BLOQUEO_MAYUS_MS);
      socket.emit('error_app', '🤫 Tómate un respiro antes de responder. Aquí no se grita, evita las mayúsculas.');
      const rg = await registrarConducta(socket, ip, nick, salaId, { puntos: guardian.PUNTOS.mayusculas, motivo: 'Gritar con mayúsculas', tipo: 'mayusculas', publico: false });
      if (rg.bloqueado) return;
      if (salaId !== 'staff') decirComoBot(salaId, `@${nick} tómate un respiro antes de responder 🙏 aquí no se grita`);
      return;
    }

    if (imagenDataUrl) {
      // Las imagenes de las salas ya no viajan dentro del mensaje: se suben aparte (/subir-archivo) para no gastar datos de nadie
      socket.emit('error_app', 'Recarga la página para poder enviar fotos: la versión que tienes abierta está anticuada.');
      return;
    }

    let textoLimpio = String(texto || '').trim().slice(0, 400);
    // Accion "/me": se quita la orden y el resto pasa por los mismos filtros que cualquier mensaje
    const esAccion = /^\/me(\s|$)/i.test(textoLimpio);
    if (esAccion) {
      textoLimpio = textoLimpio.slice(3).trim();
      if (!textoLimpio) { socket.emit('error_app', 'Escribe algo después de /me. Por ejemplo: /me saluda a todos'); return; }
    }
    if (!textoLimpio) return;

    const claveLento = salaId + '|' + claveDePersona(socket);
    if (sala.lento && !privilegiado) {
      const falta = LENTO_MS - (Date.now() - (ultimoLento.get(claveLento) || 0));
      if (falta > 0 && !guardian.analizarMenores(textoLimpio)) {
        socket.emit('error_app', `🐢 Modo lento: espera ${Math.ceil(falta / 1000)} segundos para volver a escribir.`);
        socket.emit('modoLento', { salaId, texto: (esAccion ? '/me ' : '') + textoLimpio });
        return;
      }
    }

    // Repeticiones (el staff queda fuera de esta norma)
    if (!privilegiado && esRepeticion(socket, textoLimpio)) {
      const clave = claveDePersona(socket);
      const avisadoEn = avisosRepeticion.get(clave);
      const emisor = emisorAutomatico();
      if (avisadoEn && Date.now() - avisadoEn < REPETICION_AVISO_VALIDO_MS) {
        avisosRepeticion.delete(clave);
        await aplicarBloqueo(socket, nick, 'Spam o publicidad', emisor.rol === 'usuario' ? BOT_FIRMA : emisor.nick + ' (automatico)');
        return;
      }
      avisosRepeticion.set(clave, Date.now());
      socket.emit('error_app', 'No se permite repetir varias veces la misma frase.');
      io.to(salaId).emit('mensajeSala', {
        salaId, id: 'auto_' + Date.now() + '_' + Math.floor(Math.random() * 1000), nick: emisor.nick, rol: emisor.rol,
        registrado: emisor.registrado, tipo: 'texto', hora,
        texto: `@${nick} no está permitido repetir varias veces la misma frase. Si lo vuelves a hacer serás bloqueado durante 24 horas.`
      });
      return;
    }

    // MENORES: tolerancia cero (nombres, edades y palabras). El staff queda fuera de esta vigilancia.
    if (salaId !== 'staff' && !esModOAdmin(socket.id)) {
      const mn = guardian.analizarMenores(textoLimpio) || (esAccion ? guardian.analizarMenores(textoLimpio.replace(/^tiene\b/i, 'tengo').replace(/^es\b/i, 'soy')) : null);
      if (mn) { await accionMenores(socket, ip, nick, salaId, mn, textoLimpio); return; }
    }

    // No se permiten enlaces a YouTube ni a ninguna plataforma de video (los videos se suben desde el propio dispositivo)
    if (salaId !== 'staff' && guardian.contieneEnlace(textoLimpio)) {
      socket.emit('error_app', '🚫 No se permiten enlaces. Las fotos y vídeos solo se pueden subir desde tu propio dispositivo (cuando estén permitidos).');
      await registrarConducta(socket, ip, nick, salaId, { puntos: 2, motivo: 'Enlaces no permitidos', tipo: 'enlace', publico: false });
      return;
    }

    // El bot vigilante analiza todas las salas menos Staff
    if (salaId !== 'staff') {
      const an = guardian.analizar(textoLimpio, { dirigidoA: respuesta ? respuesta.nick : null });
      if (an.tipo) {
        if (an.retener) {
          // Amenazas u odio: el mensaje NO se publica
          socket.emit('error_app', '🚫 Ese mensaje no se ha publicado: no se permiten amenazas, odio ni incitar a hacerse daño.');
        } else if (an.tipo === 'groseria') {
          textoLimpio = censurar(textoLimpio);
          socket.emit('error_app', '🙏 Cuida el lenguaje: aquí no se permiten palabras soeces.');
        } else if (an.tipo === 'insulto') {
          textoLimpio = censurar(textoLimpio);
          socket.emit('error_app', '🙏 No se permiten insultos ni faltas de respeto.');
        } else if (an.tipo === 'hostil') {
          socket.emit('error_app', '🙏 Mantén las formas: evita los enfrentamientos con otras personas.');
        }
        const rg = await registrarConducta(socket, ip, nick, salaId, { puntos: an.puntos, motivo: an.motivo, tipo: an.tipo, dirigidoA: respuesta ? respuesta.nick : null });
        if (rg.bloqueado || an.retener) return;
      }
    }

    const msgId = 'msg_' + Date.now() + '_' + Math.floor(Math.random() * 1000);
    const msg = { salaId, id: msgId, nick, rol: rolDe(socket.id), registrado: !!socket.data.registrado, tipo: 'texto', texto: textoLimpio, hora };
    if (esAccion) msg.accion = true;
    if (respuesta) msg.respuesta = respuesta;
    recordarMensaje(sala, msg);
    if (sala.lento) ultimoLento.set(claveLento, Date.now());
    if (salaId === 'staff' && notasStaffCol) {
      guardarEnHistorialStaff({ tipo: 'texto', msgId, nick, texto: (esAccion ? '* ' : '') + textoLimpio });
    } else {
      registrarEstadistica(nick);
    }
    io.to(salaId).emit('mensajeSala', msg);
    const espectadores = [adminSocketId, ...moderadores].filter(id => id && !sala.usuarios.has(id));
    espectadores.forEach(id => io.to(id).emit('mensajeSala', msg));
  });

  socket.on('reaccionar', ({ salaId, mensajeId, emoji }) => {
    const sala = salas.get(salaId);
    if (!sala || !REACCIONES_PERMITIDAS.includes(emoji)) return;
    if (!esModOAdmin(socket.id) && !socket.data.salasUnidas.has(salaId)) return;
    if (!recuperacion.permitir('reac:' + socket.id, 20, 10 * 1000)) return;
    const m = (sala.recientes || []).find(x => x.id === String(mensajeId));
    if (!m) return;
    const nick = usuariosConectados.get(socket.id);
    if (m.reacciones.get(nick) === emoji) m.reacciones.delete(nick); else m.reacciones.set(nick, emoji);
    const reacciones = {};
    m.reacciones.forEach((e, n) => { (reacciones[e] = reacciones[e] || []).push(n); });
    const payload = { salaId, mensajeId: m.id, reacciones };
    io.to(salaId).emit('reacciones', payload);
    [adminSocketId, ...moderadores].filter(id => id && !sala.usuarios.has(id)).forEach(id => io.to(id).emit('reacciones', payload));
  });

  // ---- Reclamar rol de administrador (requiere estar registrado) ----
  socket.on('reclamarAdmin', async ({ clave }) => {
    if (!socket.data.registrado) { socket.emit('error_app', 'Debes registrarte e iniciar sesion primero.'); return; }
    if (adminSocketId && adminSocketId !== socket.id) { socket.emit('error_app', 'Ya hay un administrador asignado en este chat.'); return; }
    if (clave !== ADMIN_KEY) { socket.emit('error_app', 'Clave incorrecta.'); return; }
    adminSocketId = socket.id;
    unirStaffATodas(socket);
    avisarPendientesAdmin().catch(() => {});
    if (usuariosCol) await usuariosCol.updateOne({ usuario: socket.data.usuario }, { $set: { rol: 'admin' } });
    socket.emit('rolAsignado', { rol: 'admin' });
    emitirSalasATodos();
    io.emit('sistema', { texto: `${socket.data.usuario} es ahora el administrador del chat` });
  });

  // ---- Asignar moderador (solo admin, el objetivo debe estar registrado) ----
  // ---- Crear directamente una cuenta nueva de moderador (solo admin) ----
  socket.on('crearCuentaModerador', async ({ usuario, contrasena }) => {
    if (socket.id !== adminSocketId) return;
    if (!usuariosCol) { socket.emit('error_app', 'La base de datos no esta disponible ahora mismo.'); return; }
    if ((await totalModeradores()) >= MAX_MODERADORES) { socket.emit('error_app', 'Ya hay 5 moderadores, el maximo permitido.'); return; }
    const u = String(usuario || '').trim();
    const uClave = u.toLowerCase();
    const p = String(contrasena || '');
    if (!/^[a-zA-Z0-9_.-]{3,20}$/.test(u)) {
      socket.emit('error_app', 'El usuario debe tener 3-20 caracteres: letras, numeros, guion (-), guion bajo (_) o punto (.).');
      return;
    }
    if (guardian.nombreReservado(u)) { socket.emit('error_app', 'Ese nombre está reservado: nadie puede usar nombres que se parezcan a moderador, administrador o staff (el equipo se reconoce por su símbolo).'); return; }
    if (guardian.nombreMenor(u)) { socket.emit('error_app', 'Ese nombre no está permitido por las normas de nombres del chat. Elige otro.'); return; }
    { const e = recuperacion.validarContrasena(p, null); if (e) { socket.emit('error_app', e); return; } }
    try {
      const hash = await bcrypt.hash(p, 10);
      await usuariosCol.insertOne({ usuario: u, usuarioClave: uClave, hash, rol: 'moderador', mayorDeEdad: true, creado: new Date() });
      socket.emit('avisoOk', `Cuenta "${u}" creada como moderador. Dale la contrasena a esa persona para que inicie sesion con ella.`);
    } catch (err) {
      if (err.code === 11000) socket.emit('error_app', 'Ya existe una cuenta con ese nombre de usuario.');
      else socket.emit('error_app', 'No se pudo crear la cuenta.');
    }
  });

  socket.on('asignarModerador', async ({ nickObjetivo }) => {
    if (socket.id !== adminSocketId) return;
    if ((await totalModeradores()) >= MAX_MODERADORES) { socket.emit('error_app', 'Ya hay 5 moderadores, el maximo permitido.'); return; }
    const uClave = String(nickObjetivo || '').trim().toLowerCase();
    let nombreReal = nickObjetivo;
    if (usuariosCol) {
      const doc = await usuariosCol.findOne({ usuarioClave: uClave });
      if (!doc) { socket.emit('error_app', 'Ese usuario no esta registrado.'); return; }
      nombreReal = doc.usuario;
      await usuariosCol.updateOne({ usuarioClave: uClave }, { $set: { rol: 'moderador' } });
    }
    const destino = Array.from(usuariosConectados.entries()).find(([, n]) => n.toLowerCase() === uClave);
    if (destino) {
      moderadores.add(destino[0]);
      const socketDestino = io.sockets.sockets.get(destino[0]);
      if (socketDestino) unirStaffATodas(socketDestino);
      io.to(destino[0]).emit('rolAsignado', { rol: 'moderador' });
    }
    io.emit('sistema', { texto: `${nombreReal} es ahora moderador` });
    emitirSalasATodos();
  });

  // ---- Quitar moderador (solo admin) ----
  socket.on('quitarModerador', async ({ nickObjetivo }) => {
    if (socket.id !== adminSocketId) return;
    const uClave = String(nickObjetivo || '').trim().toLowerCase();
    let nombreReal = nickObjetivo;
    if (usuariosCol) {
      const doc = await usuariosCol.findOne({ usuarioClave: uClave });
      if (doc) nombreReal = doc.usuario;
      await usuariosCol.updateOne({ usuarioClave: uClave }, { $set: { rol: 'usuario' } });
    }
    const destino = Array.from(usuariosConectados.entries()).find(([, n]) => n.toLowerCase() === uClave);
    if (destino) {
      moderadores.delete(destino[0]);
      const socketDestino = io.sockets.sockets.get(destino[0]);
      if (socketDestino) {
        // Vuelve a ser usuario normal: se queda solo en La Plaza
        Array.from(socketDestino.data.salasUnidas).filter(id => id !== 'plaza').forEach(id => abandonarSala(socketDestino, id, true));
      }
      io.to(destino[0]).emit('rolAsignado', { rol: 'usuario' });
    }
    io.emit('sistema', { texto: `${nombreReal} ya no es moderador` });
    emitirSalasATodos();
  });

  // ---- Indicador de "esta escribiendo" ----
  socket.on('escribiendo', ({ salaId }) => {
    if (!salaId) return;
    socket.to(salaId).emit('escribiendo', { salaId, nick: usuariosConectados.get(socket.id) });
  });

  socket.on('dejoEscribir', ({ salaId }) => {
    if (!salaId) return;
    socket.to(salaId).emit('dejoEscribir', { salaId, nick: usuariosConectados.get(socket.id) });
  });

  // ---- Eliminar sala (admin o quien la creo) ----
  // ---- Banear IP (admin o moderador) ----
  // ---- Restablecer contraseña de un usuario (admin o moderador) ----
  socket.on('restablecerContrasena', async ({ usuario, nuevaContrasena }) => {
    if (!esModOAdmin(socket.id)) return;
    if (!usuariosCol) { socket.emit('error_app', 'La base de datos no esta disponible ahora mismo.'); return; }
    const uClave = String(usuario || '').trim().toLowerCase();
    const p = String(nuevaContrasena || '');
    { const e = recuperacion.validarContrasena(p, null); if (e) { socket.emit('error_app', e); return; } }
    const doc = await usuariosCol.findOne({ usuarioClave: uClave });
    if (!doc) { socket.emit('error_app', 'Ese usuario no existe.'); return; }
    const hash = await bcrypt.hash(p, 10);
    await usuariosCol.updateOne({ usuarioClave: uClave }, { $set: { hash } });
    socket.emit('avisoOk', `Contrasena de ${doc.usuario} restablecida correctamente.`);
  });

  // Localiza a la persona a bloquear y comprueba quién puede bloquear a quién
  function destinoDeBloqueo(solicitante, nickObjetivo) {
    const destino = Array.from(usuariosConectados.entries()).find(([, n]) => n === nickObjetivo);
    if (!destino) return { error: 'Ese usuario no esta conectado ahora mismo.' };
    const socketDestino = io.sockets.sockets.get(destino[0]);
    if (!socketDestino) return { error: 'Ese usuario no esta conectado ahora mismo.' };
    if (socketDestino.id === solicitante.id) return { error: 'No puedes bloquearte a ti mismo.' };
    const rolDestino = rolDe(socketDestino.id);
    if (rolDestino === 'admin') return { error: 'No se puede bloquear al administrador.' };
    if (rolDestino === 'moderador' && solicitante.id !== adminSocketId) return { error: 'Solo el administrador puede bloquear a un moderador.' };
    return { socketDestino };
  }

  // Vista previa: qué nivel de bloqueo le tocaría a esa persona
  socket.on('previsualizarBloqueo', async ({ nickObjetivo }) => {
    if (!esModOAdmin(socket.id)) return;
    const { socketDestino, error } = destinoDeBloqueo(socket, nickObjetivo);
    if (error) { socket.emit('error_app', error); return; }
    const uClave = socketDestino.data.registrado && socketDestino.data.usuario ? socketDestino.data.usuario.toLowerCase() : null;
    const n = await nivelSiguiente(obtenerIP(socketDestino), uClave);
    socket.emit('previaBloqueo', { nick: nickObjetivo, nivel: n.nivel, horas: n.horas, duracion: textoDuracion(n.horas), previos: n.previos, registrado: !!uClave });
  });

  // ---- Prueba del envio de correos (solo administrador): dice el motivo real si falla ----
  socket.on('probarCorreo', async ({ para }) => {
    if (socket.id !== adminSocketId) return;
    const dest = recuperacion.normalizarEmail(para || '');
    if (!recuperacion.emailValido(dest)) { socket.emit('error_app', 'Escribe un correo válido para la prueba.'); return; }
    if (!recuperacion.permitir('probar-correo', 6, 10 * 60 * 1000)) { socket.emit('error_app', 'Demasiadas pruebas seguidas. Espera unos minutos.'); return; }
    const r = await recuperacion.probarEnvio(dest);
    socket.emit('resultadoCorreo', r);
  });

  socket.on('banearIP', async ({ nickObjetivo, motivo, horas }) => {
    if (!esModOAdmin(socket.id)) return;
    const { socketDestino, error } = destinoDeBloqueo(socket, nickObjetivo);
    if (error) { socket.emit('error_app', error); return; }
    const motivoFinal = MOTIVOS_BLOQUEO.includes(motivo) ? motivo : 'Otro motivo';
    await aplicarBloqueo(socketDestino, nickObjetivo, motivoFinal, usuariosConectados.get(socket.id), Number(horas));
  });

  // ---- Listado y desbaneo de IPs (admin o moderador) ----
  socket.on('pedirEstadisticas', async () => {
    if (!esModOAdmin(socket.id)) return;
    if (!estadisticasCol || !usuariosCol) { socket.emit('error_app', 'Estadisticas no disponibles ahora mismo.'); return; }

    const global = await estadisticasCol.findOne({ _id: 'global' });
    const hoy = new Date().toISOString().slice(0, 10);
    const deHoy = await estadisticasCol.findOne({ _id: 'dia_' + hoy });
    const totalRegistrados = await usuariosCol.countDocuments({});

    let topUsuarios = [];
    let horaPico = null;
    if (global && global.porUsuario) {
      topUsuarios = Object.entries(global.porUsuario)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 5)
        .map(([nick, total]) => ({ nick, total }));
    }
    if (global && global.porHora) {
      const entradas = Object.entries(global.porHora).sort((a, b) => b[1] - a[1]);
      if (entradas.length) horaPico = `${entradas[0][0]}:00 - ${Number(entradas[0][0]) + 1}:00`;
    }

    socket.emit('estadisticas', {
      totalMensajes: (global && global.totalMensajes) || 0,
      mensajesHoy: (deHoy && deHoy.mensajes) || 0,
      conectadosAhora: totalDentro(),
      salasActivas: Array.from(salas.values()).filter(s => !s.oculta).length,
      totalRegistrados,
      horaPico,
      topUsuarios
    });
  });

  async function listaBaneadosPanel() {
    if (!baneadosCol) return [];
    const ahora = Date.now();
    const lista = await baneadosCol.find({}).sort({ fecha: -1 }).toArray();
    return lista
      .filter(b => !b.expira || new Date(b.expira).getTime() > ahora)
      .map(b => ({
        ip: b.ip, nick: b.nick, baneadoPor: b.baneadoPor || '—',
        fecha: new Date(b.fecha).toLocaleString('es-ES', { timeZone: ZONA_HORARIA }),
        motivo: b.motivo || null, nivel: b.nivel || 0, cuenta: !!b.usuarioClave,
        hasta: b.expira ? new Date(b.expira).toLocaleString('es-ES', { timeZone: ZONA_HORARIA }) : null,
        mensajesApelacion: (b.mensajesApelacion || []).map(m => ({ texto: m.texto, fecha: new Date(m.fecha).toLocaleString('es-ES', { timeZone: ZONA_HORARIA }) }))
      }));
  }
  socket.on('pedirBaneados', async () => {
    if (!esModOAdmin(socket.id) || !baneadosCol) return;
    socket.emit('listaBaneados', await listaBaneadosPanel());
  });

  socket.on('desbanearIP', async ({ ip }) => {
    if (!esModOAdmin(socket.id)) return;
    const doc = baneadosCol ? await baneadosCol.findOne({ ip }) : null;
    ipsBaneadasCache.delete(ip);
    if (doc && doc.usuarioClave) cuentasBaneadasCache.delete(doc.usuarioClave);
    // Si se retira un bloqueo que seguía activo (por error), no cuenta como reincidencia
    if (doc && doc.nivel > 0 && doc.expira && new Date(doc.expira).getTime() > Date.now()) await sumarBloqueo(ip, doc.usuarioClave, -1);
    if (baneadosCol) await baneadosCol.deleteOne({ ip });
    socket.emit('avisoOk', 'IP desbloqueada correctamente.');
    socket.emit('listaBaneados', await listaBaneadosPanel());
  });

  // ---- Chats privados (100% anonimos, ni siquiera admin/mod los ven) ----
  function socketPorNick(nickBuscado) {
    const entrada = Array.from(usuariosConectados.entries()).find(([, n]) => n === nickBuscado);
    return entrada ? io.sockets.sockets.get(entrada[0]) : null;
  }

  function difundirEstado(sk) {
    sk.data.salasUnidas.forEach(id => { const sl = salas.get(id); if (sl && !sl.oculta) io.emit('usuariosDeSala', { salaId: id, usuarios: usuariosDeSala(sl), roles: rolesDeSala(sl), estados: estadosDeSala(sl) }); });
    const st = salas.get('staff'); if (st && st.usuarios.has(sk.id)) io.to('staff').emit('usuariosDeSala', { salaId: 'staff', usuarios: usuariosDeSala(st), roles: rolesDeSala(st), estados: estadosDeSala(st) });
  }
  // ---- Mi estado: disponible / ausente / ocupado ("no molestar": no recibe chats privados nuevos) ----
  socket.on('cambiarEstado', ({ estado }) => {
    if (!socket.data.dentro || !['disponible', 'ausente', 'ocupado'].includes(estado) || socket.data.estado === estado) return;
    if (!recuperacion.permitir('estado:' + socket.id, 30, 60 * 1000)) return;
    socket.data.estado = estado;
    difundirEstado(socket);
    socket.emit('estadoPropio', { estado });
  });

  socket.on('abrirPrivado', ({ nickObjetivo }) => {
    const miNick = usuariosConectados.get(socket.id);
    if (!nickObjetivo || nickObjetivo === miNick || !socket.data.dentro) return;
    // Consejo a los invitados (una vez por conexion); no limita nada
    if (!socket.data.registrado && !socket.data.consejoRegistro) {
      socket.data.consejoRegistro = true;
      socket.emit('avisoOk', '💡 Te aconsejamos registrar tu nick (crear una cuenta): así lo conservas. Puedes seguir usando el privado como invitado.');
    }
    if (socket.data.privados.has(nickObjetivo)) {
      const canalExistente = socket.data.privados.get(nickObjetivo);
      socket.emit('privadoAbierto', { canalId: canalExistente, conNick: nickObjetivo, conRol: rolDeNick(nickObjetivo), iniciaste: true });
      return;
    }
    const otro = socketPorNick(nickObjetivo);
    if (!otro) { socket.emit('error_app', 'Ese usuario ya no esta conectado.'); return; }
    if (otro.data.estado === 'ocupado' && !esModOAdmin(otro.id) && !esModOAdmin(socket.id)) { socket.emit('error_app', `${nickObjetivo} tiene puesto el estado "No molestar" y ahora no acepta chats privados nuevos.`); return; }
    if (socket.data.privados.size >= MAX_PRIVADOS_POR_USUARIO) {
      socket.emit('error_app', `Solo puedes tener ${MAX_PRIVADOS_POR_USUARIO} chats privados a la vez.`);
      return;
    }
    if (otro.data.privados.size >= MAX_PRIVADOS_POR_USUARIO) {
      socket.emit('error_app', `${nickObjetivo} ya tiene ${MAX_PRIVADOS_POR_USUARIO} chats privados abiertos ahora mismo.`);
      return;
    }
    const canalId = 'priv_' + [miNick, nickObjetivo].sort().join('_').replace(/[^a-zA-Z0-9_]/g, '');
    socket.join(canalId);
    otro.join(canalId);
    socket.data.privados.set(nickObjetivo, canalId);
    otro.data.privados.set(miNick, canalId);
    socket.emit('privadoAbierto', { canalId, conNick: nickObjetivo, conRol: rolDe(otro.id), iniciaste: true });
    otro.emit('privadoAbierto', { canalId, conNick: miNick, conRol: rolDe(socket.id), iniciaste: false });
  });

  // ---- Respuesta automatica del staff en PRIVADOS (solo cuando la persona del equipo se pone como "ocupada") ----
  const FRASES_AUTO_DEFECTO = [
    'Ahora mismo no puedo atenderte. Vuelvo en unos {min} minutos. Si es urgente, usa el botón 🚩 Reportar.',
    'Estoy atendiendo otra cosa. En cuanto pueda te leo. Gracias por tu paciencia.'
  ];
  async function cargarFrasesAuto(socket) {
    let frases = FRASES_AUTO_DEFECTO.slice();
    try {
      if (usuariosCol && socket.data.usuario) {
        const d = await usuariosCol.findOne({ usuarioClave: socket.data.usuario.toLowerCase() });
        if (d && d.autorespuesta && Array.isArray(d.autorespuesta.frases)) frases = [0, 1].map(i => String(d.autorespuesta.frases[i] || FRASES_AUTO_DEFECTO[i]).slice(0, 160));
      }
    } catch (e) { /* se usan las de por defecto */ }
    return frases;
  }
  function estadoAuto(socket) {
    const o = socket.data.ocupado;
    return o && o.hasta > Date.now() ? { ocupado: true, hasta: o.hasta, frase: o.frase } : { ocupado: false };
  }
  socket.on('pedirAutorespuesta', async () => {
    if (!esModOAdmin(socket.id)) return;
    socket.emit('autorespuestaConfig', { frases: await cargarFrasesAuto(socket), ...estadoAuto(socket) });
  });
  socket.on('guardarAutorespuesta', async ({ frases }) => {
    if (!esModOAdmin(socket.id) || !Array.isArray(frases) || !usuariosCol || !socket.data.usuario) return;
    const limpias = [0, 1].map(i => censurar(String(frases[i] || '').replace(/\s+/g, ' ').trim().slice(0, 160)) || FRASES_AUTO_DEFECTO[i]);
    try {
      await usuariosCol.updateOne({ usuarioClave: socket.data.usuario.toLowerCase() }, { $set: { autorespuesta: { frases: limpias } } });
      socket.emit('autorespuestaConfig', { frases: limpias, ...estadoAuto(socket), guardado: true });
    } catch (e) { socket.emit('error_app', 'No se pudieron guardar las frases.'); }
  });
  socket.on('ocuparme', async ({ minutos, frase }) => {
    if (!esModOAdmin(socket.id)) return;
    const min = Math.min(Math.max(parseInt(minutos, 10) || 20, 5), 120);
    const idx = frase === 1 ? 1 : 0;
    const frases = await cargarFrasesAuto(socket);
    clearTimeout(socket.data.ocupadoTimer);
    socket.data.ocupado = { hasta: Date.now() + min * 60 * 1000, frase: frases[idx] };
    socket.data.autoResp = new Set();
    socket.data.ocupadoTimer = setTimeout(() => { socket.data.ocupado = null; socket.emit('autorespuestaEstado', { ocupado: false }); difundirEstado(socket); }, min * 60 * 1000);
    socket.emit('autorespuestaEstado', { ocupado: true, hasta: socket.data.ocupado.hasta });
    difundirEstado(socket);
  });
  socket.on('liberarme', () => {
    if (!esModOAdmin(socket.id)) return;
    clearTimeout(socket.data.ocupadoTimer);
    socket.data.ocupado = null;
    socket.emit('autorespuestaEstado', { ocupado: false });
    difundirEstado(socket);
  });

  socket.on('mensajePrivado', ({ canalId, texto }) => {
    if (!socket.rooms.has(canalId)) return;
    const textoLimpio = String(texto || '').trim().slice(0, 400);
    if (!textoLimpio) return;
    if (!esModOAdmin(socket.id)) {
      const mnp = guardian.analizarMenores(textoLimpio);
      if (mnp) { accionMenores(socket, obtenerIP(socket), usuariosConectados.get(socket.id), null, mnp, textoLimpio); return; }
    }
    if (guardian.contieneEnlace(textoLimpio)) { socket.emit('error_app', '🚫 No se permiten enlaces. Las fotos y vídeos solo se pueden subir desde tu propio dispositivo (cuando estén permitidos).'); return; }
    const lista = textosPrivados.get(canalId) || [];
    lista.push({ nick: usuariosConectados.get(socket.id), texto: textoLimpio });
    if (lista.length > 10) lista.shift();
    textosPrivados.set(canalId, lista);
    io.to(canalId).emit('mensajePrivado', {
      canalId, nick: usuariosConectados.get(socket.id), texto: textoLimpio,
      hora: horaMadrid()
    });
    // Si la otra persona es del equipo y se ha puesto como "ocupada", se le avisa una sola vez por chat (y nunca a otro miembro del equipo)
    const otroSk = otroDelCanal(canalId);
    if (otroSk && otroSk.data.ocupado && otroSk.data.ocupado.hasta > Date.now() && esModOAdmin(otroSk.id) && !esModOAdmin(socket.id)) {
      if (!otroSk.data.autoResp) otroSk.data.autoResp = new Set();
      if (!otroSk.data.autoResp.has(canalId)) {
        otroSk.data.autoResp.add(canalId);
        const mins = Math.max(1, Math.ceil((otroSk.data.ocupado.hasta - Date.now()) / 60000));
        socket.emit('autorespuestaPrivado', { canalId, de: usuariosConectados.get(otroSk.id), rol: rolDe(otroSk.id), texto: String(otroSk.data.ocupado.frase).replace(/\{min\}/g, String(mins)) });
      }
    }
  });

  // Las imagenes ya no viajan dentro del mensaje privado: se suben aparte y salen como tarjeta con "Ver"
  socket.on('imagenPrivada', () => {
    socket.emit('error_app', 'Recarga la página para poder enviar fotos: la versión que tienes abierta está anticuada.');
  });

  // ---- Fotos, GIF y videos en un privado: apagado por defecto; hace falta que las DOS personas lo acepten ----
  function estadoMediaPriv(canalId) {
    if (!permisosMediaPriv.has(canalId)) permisosMediaPriv.set(canalId, { activo: false, pidio: null, videos: [], sugerido: 0 });
    return permisosMediaPriv.get(canalId);
  }
  socket.on('privadoMediaPedir', ({ canalId }) => {
    if (typeof canalId !== 'string' || !socket.rooms.has(canalId)) return;
    const otro = otroDelCanal(canalId);
    if (!otro) { socket.emit('error_app', 'La otra persona ya no está en el chat.'); return; }
    const st = estadoMediaPriv(canalId);
    if (st.activo) return;
    if (!recuperacion.permitir('mpp:' + socket.id, 5, 10 * 60 * 1000)) { socket.emit('error_app', 'Has pedido el permiso muchas veces seguidas. Espera un poco.'); return; }
    st.pidio = socket.id;
    otro.emit('privadoMediaSolicitud', { canalId, de: usuariosConectados.get(socket.id) });
  });
  socket.on('privadoMediaResponder', ({ canalId, aceptar }) => {
    if (typeof canalId !== 'string' || !socket.rooms.has(canalId)) return;
    const st = permisosMediaPriv.get(canalId);
    if (!st || !st.pidio || st.pidio === socket.id) return;
    const pidio = io.sockets.sockets.get(st.pidio);
    st.pidio = null;
    if (aceptar) { st.activo = true; st.videos = []; io.to(canalId).emit('privadoMediaEstado', { canalId, activo: true, por: usuariosConectados.get(socket.id) }); }
    else if (pidio) pidio.emit('privadoMediaEstado', { canalId, activo: false, rechazado: true, por: usuariosConectados.get(socket.id) });
  });
  socket.on('privadoMediaQuitar', ({ canalId }) => {
    if (typeof canalId !== 'string' || !socket.rooms.has(canalId)) return;
    const st = permisosMediaPriv.get(canalId);
    if (!st || !st.activo) return;
    st.activo = false;
    io.to(canalId).emit('privadoMediaEstado', { canalId, activo: false, por: usuariosConectados.get(socket.id) });
  });
  // Publicar un archivo ya subido: cada persona recibe su propia direccion (solo las dos pueden abrirlo)
  socket.on('mediaPrivada', ({ canalId, mediaId, imagenNombre }) => {
    if (typeof canalId !== 'string' || !socket.rooms.has(canalId)) return;
    const st = permisosMediaPriv.get(canalId);
    const m = mediaMem.get(String(mediaId || ''));
    if (!st || !st.activo || !m || m.usado || m.socketId !== socket.id || m.canalId !== canalId) { socket.emit('error_app', 'No se ha podido enviar el archivo. Vuelve a intentarlo.'); return; }
    m.usado = true;
    m.fecha = Date.now();
    const tipoMsg = m.kind === 'foto' ? 'imagen' : m.kind;
    const nick = usuariosConectados.get(socket.id);
    const ids = Array.from(io.sockets.adapter.rooms.get(canalId) || []);
    ids.forEach(sid => {
      const sk = io.sockets.sockets.get(sid);
      if (sk) sk.emit('mediaPrivada', { canalId, nick, id: String(mediaId), tipo: tipoMsg, mediaUrl: '/m/' + String(mediaId) + '?sid=' + sid, bytes: m.buf.length, imagenNombre: String(imagenNombre || m.kind).slice(0, 80), hora: horaMadrid() });
    });
    const lista = textosPrivados.get(canalId) || [];
    lista.push({ nick, texto: m.kind === 'video' ? '[vídeo]' : m.kind === 'gif' ? '[GIF]' : '[foto]' });
    if (lista.length > 10) lista.shift();
    textosPrivados.set(canalId, lista);
    // Si se mandan vídeos seguidos, se invita a las dos personas a hacer una videollamada (ahorra datos)
    if (m.kind === 'video') {
      const ahora = Date.now();
      const recientes = st.videos.filter(t => ahora - t < PRIV_VENTANA_VIDEOS_MS);
      if (recientes.length >= 2 && ahora - st.sugerido > 15 * 60 * 1000) { st.sugerido = ahora; io.to(canalId).emit('sugerirVideollamada', { canalId }); }
    }
  });

  function cerrarPrivadoInterno(socketOrigen, canalId, motivo) {
    terminarLlamada(canalId, 'privado_cerrado');
    textosPrivados.delete(canalId);
    permisosMediaPriv.delete(canalId);
    mediaMem.forEach((m, id) => { if (m.canalId === canalId && !m.reportadoEn) borrarMedia(id); }); // sin denuncia, no queda nada
    const miNickOrigen = usuariosConectados.get(socketOrigen.id);
    let otroNick = null;
    socketOrigen.data.privados.forEach((c, nick) => { if (c === canalId) otroNick = nick; });
    socketOrigen.leave(canalId);
    if (otroNick) socketOrigen.data.privados.delete(otroNick);
    io.to(canalId).emit('privadoCerrado', { canalId, motivo: motivo || 'cerrado', porQuien: miNickOrigen });
    const otro = otroNick ? socketPorNick(otroNick) : null;
    if (otro) { otro.leave(canalId); otro.data.privados.delete(miNickOrigen); }
  }

  socket.on('cerrarPrivado', ({ canalId }) => cerrarPrivadoInterno(socket, canalId, 'cerrado'));

  // ---- Videollamada: solo entre las dos personas de un privado y solo si la otra acepta ----
  function otroDelCanal(canalId) {
    let nick = null;
    socket.data.privados.forEach((c, n) => { if (c === canalId) nick = n; });
    return nick ? socketPorNick(nick) : null;
  }
  // ---- Denunciar un chat privado: la persona decide enviar a moderacion los ultimos mensajes ----
  socket.on('reportarPrivado', ({ canalId, motivo }) => {
    const otro = otroDelCanal(canalId);
    const yo = usuariosConectados.get(socket.id);
    if (!otro) { socket.emit('error_app', 'No se puede enviar el reporte: la otra persona ya no está en el chat.'); return; }
    if (!recuperacion.permitir('repp:' + socket.id, 5, 60 * 60 * 1000)) { socket.emit('error_app', 'Has enviado muchos reportes seguidos. Espera un poco.'); return; }
    const m = MOTIVOS_REPORTE.includes(motivo) ? motivo : 'Otro motivo';
    const nickOtro = usuariosConectados.get(otro.id);
    const ultimos = (textosPrivados.get(canalId) || []).slice(-8).map(x => `${x.nick}: ${String(x.texto).slice(0, 100)}`).join(' | ');
    let adjuntos = 0;
    mediaMem.forEach((md) => { if (md.canalId === canalId && md.usado) { md.reportadoEn = Date.now(); adjuntos++; } });
    avisarAlStaff((`🚩 PRIVADO · ${yo} denuncia a ${nickOtro} · ${m}` + (ultimos ? ` · Últimos mensajes → ${ultimos}` : '') + (adjuntos ? ` · ${adjuntos} archivo(s) adjunto(s) conservados 30 min en Moderación › Imágenes` : '')).slice(0, 900));
    registrarReporte(nickOtro, yo);
    socket.emit('avisoOk', 'Gracias. Hemos enviado tu denuncia y los últimos mensajes de esta conversación a los moderadores. Nadie más los ha visto.');
  });

  socket.on('llamadaSolicitar', ({ canalId }) => {
    if (typeof canalId !== 'string') return;
    const otro = otroDelCanal(canalId);
    if (!otro) { socket.emit('error_app', 'La otra persona ya no está conectada.'); return; }
    if (socket.data.llamadaCanal) { socket.emit('error_app', 'Ya estás en una videollamada.'); return; }
    if (otro.data.llamadaCanal) { socket.emit('error_app', 'Esa persona está ahora en otra videollamada.'); return; }
    if (!recuperacion.permitir('llam:' + socket.id, 6, 10 * 60 * 1000)) { socket.emit('error_app', 'Demasiados intentos de videollamada. Espera un poco.'); return; }
    const l = { a: socket.id, b: otro.id, estado: 'solicitada', timer: setTimeout(() => terminarLlamada(canalId, 'sin_respuesta'), 45 * 1000) };
    llamadas.set(canalId, l);
    socket.data.llamadaCanal = canalId;
    otro.data.llamadaCanal = canalId;
    otro.emit('llamadaSolicitud', { canalId, de: usuariosConectados.get(socket.id) });
  });
  socket.on('llamadaResponder', ({ canalId, aceptar }) => {
    const l = llamadas.get(canalId);
    if (!l || l.estado !== 'solicitada' || l.b !== socket.id) return;
    if (!aceptar) { terminarLlamada(canalId, 'rechazada'); return; }
    clearTimeout(l.timer);
    l.estado = 'activa';
    const quien = io.sockets.sockets.get(l.a);
    if (quien) quien.emit('llamadaAceptada', { canalId });
  });
  socket.on('llamadaSenal', ({ canalId, data }) => {
    const l = llamadas.get(canalId);
    if (!l || l.estado !== 'activa' || (socket.id !== l.a && socket.id !== l.b)) return;
    if (!recuperacion.permitir('senal:' + socket.id, 400, 60 * 1000)) return;
    let largo = 0;
    try { largo = JSON.stringify(data || {}).length; } catch (e) { return; }
    if (largo > 20000) return;
    const destino = io.sockets.sockets.get(socket.id === l.a ? l.b : l.a);
    if (destino) destino.emit('llamadaSenal', { canalId, data });
  });
  socket.on('llamadaColgar', ({ canalId }) => {
    const l = llamadas.get(canalId);
    if (l && (l.a === socket.id || l.b === socket.id)) terminarLlamada(canalId, 'colgada');
  });

  // ---- Reportar mensaje (cualquier usuario) ----
  // ---- Eliminar un mensaje concreto (admin o moderador), dejando constancia ----
  socket.on('eliminarMensaje', ({ salaId, mensajeId }) => {
    if (!esModOAdmin(socket.id)) return;
    if (!salaId || !mensajeId) return;
    // Por que se borra (para no acusar de falta de respeto cuando no lo es):
    //  'autor' = lo borra quien lo escribio · 'neutro' = en la sala Staff · 'respeto' = el equipo borra el de otra persona en una sala publica
    let motivo = 'respeto';
    { const sl0 = salas.get(salaId); const orig = sl0 && sl0.recientes ? sl0.recientes.find(m => m.id === String(mensajeId)) : null;
      if (orig && orig.nick === usuariosConectados.get(socket.id)) motivo = 'autor'; else if (salaId === 'staff') motivo = 'neutro'; }
    { const sl = salas.get(salaId); if (sl && sl.recientes) sl.recientes = sl.recientes.filter(m => m.id !== String(mensajeId)); }
    { const md = mediaMem.get(String(mensajeId)); if (md) md.retirado = true; } // deja de verse para todos; la copia sigue para moderacion
    if (salaId === 'staff' && notasStaffCol) notasStaffCol.deleteOne({ msgId: String(mensajeId) }).catch(() => {});
    io.to(salaId).emit('mensajeEliminado', { salaId, mensajeId, motivo });
    const sala = salas.get(salaId);
    if (sala) {
      const espectadores = [adminSocketId, ...moderadores].filter(id => id && !sala.usuarios.has(id));
      espectadores.forEach(id => io.to(id).emit('mensajeEliminado', { salaId, mensajeId, motivo }));
    }
  });

  socket.on('reportarMensaje', ({ salaId, nickReportado, texto }) => {
    const sala = salas.get(salaId);
    const nombreSala = sala ? sala.nombre : salaId;
    const quienReporta = usuariosConectados.get(socket.id);
    const resumen = String(texto || '').slice(0, 120);
    const aviso = `🚩 ${quienReporta} reportó a ${nickReportado} en "${nombreSala}": "${resumen}"`;
    if (!recuperacion.permitir('rep:' + socket.id, 10, 60 * 60 * 1000)) { socket.emit('error_app', 'Has enviado muchos reportes seguidos. Espera un poco.'); return; }
    avisarAlStaff(aviso);
    registrarReporte(nickReportado, quienReporta);
    socket.emit('avisoOk', 'Gracias, tu reporte se ha enviado a los moderadores.');
  });

  socket.on('eliminarSala', ({ salaId, confirmarFija }) => {
    const sala = salas.get(salaId);
    if (!sala) return;
    if (sala.oculta) return;
    if (sala.fija) { socket.emit('error_app', 'La Plaza es la sala principal y no se puede cerrar.'); return; }
    const esCreador = esCreadorDeSala(sala, socket.id);
    const esPriv = esModOAdmin(socket.id);

    if (!esPriv && (!esCreador || sala.permanente)) { socket.emit('error_app', 'No puedes cerrar esta sala.'); return; }
    if (sala.permanente && !confirmarFija) { socket.emit('error_app', 'Esta sala está FIJA. Para eliminarla hay que confirmarlo expresamente.'); return; }

    if (!esPriv && esCreador) {
      const hayOtrosDentro = Array.from(sala.usuarios).some(id => id !== socket.id && !esModOAdmin(id));
      if (hayOtrosDentro) {
        socket.emit('error_app', 'No puedes cerrar la sala mientras haya otras personas dentro.');
        return;
      }
    }

    salas.delete(salaId);
    borrarSalaFija(salaId);
    io.socketsLeave(salaId);
    emitirSalasATodos();
    io.emit('salaEliminada', { salaId });
    io.emit('sistema', { texto: `La sala "${sala.nombre}" ha sido cerrada` });
  });

  socket.on('pedirUsuariosDeSala', ({ salaId }) => {
    const sala = salas.get(salaId);
    if (sala) socket.emit('usuariosDeSala', { salaId, usuarios: usuariosDeSala(sala), roles: rolesDeSala(sala), estados: estadosDeSala(sala) });
  });

  // ---- Revisión de imágenes retenidas (solo staff) ----
  const nombreDeSala = (id) => (salas.get(id) ? salas.get(id).nombre : 'sala cerrada');
  socket.on('pedirImagenes', () => {
    if (!esModOAdmin(socket.id)) return;
    const lista = Array.from(mediaMem.entries()).filter(([, m]) => m.usado)
      .filter(([, m]) => !m.canalId || m.reportadoEn)
      .map(([id, m]) => ({ id, nick: m.nick, sala: m.canalId ? 'Privado denunciado' : nombreDeSala(m.salaId), salaId: m.salaId, fecha: m.fecha, video: m.kind === 'video', gif: m.kind === 'gif' }))
      .sort((a, b) => b.fecha - a.fecha);
    socket.emit('listaImagenes', lista);
  });
  socket.on('verImagen', ({ id }) => {
    if (!esModOAdmin(socket.id)) return;
    const m = mediaMem.get(String(id));
    if (!m || !m.usado) { socket.emit('error_app', 'Ese archivo ya no está guardado.'); return; }
    socket.emit('imagenModeracion', { id: String(id), nick: m.nick, sala: m.canalId ? 'Privado denunciado' : nombreDeSala(m.salaId), salaId: m.salaId, fecha: m.fecha, kind: m.kind, url: `/mm/${String(id)}?sid=${socket.id}` });
  });

  // ---- Diagnóstico de cómo ve el servidor la conexión del admin (para revisar el bloqueo por IP) ----
  socket.on('diagnosticoIP', () => {
    if (socket.id !== adminSocketId) return;
    const h = socket.handshake.headers;
    socket.emit('diagnosticoIP', { memoriaMB: Math.round(process.memoryUsage().rss / 1048576), archivosMB: Math.round(memoriaMedia / 1048576), archivos: mediaMem.size, memoriaAlta, detectada: obtenerIP(socket), cf: h['cf-connecting-ip'] || null, xff: h['x-forwarded-for'] || null, directa: socket.handshake.address || null });
  });

  socket.on('pedirEquipo', async () => {
    if (!esModOAdmin(socket.id)) return;
    try { socket.emit('listaEquipo', await datosEquipo()); } catch (e) { console.error('Equipo:', e.message); }
  });

  // ---- Cuentas registradas y fecha de creacion (solo administracion y moderacion; sin correos ni contraseñas) ----
  socket.on('pedirCuentas', async ({ busqueda } = {}) => {
    if (!esModOAdmin(socket.id) || !usuariosCol) return;
    try {
      const docs = await usuariosCol.find({}, { projection: { usuario: 1, creado: 1, rol: 1 } }).toArray();
      const q = String(busqueda || '').trim().toLowerCase().slice(0, 30);
      const todas = docs.map(d => ({ usuario: d.usuario, creado: d.creado ? new Date(d.creado).toISOString() : null, rol: d.rol || 'usuario', foto: avataresCache.has(String(d.usuario).toLowerCase()), revisar: !!guardian.nombreMenor(d.usuario) }))
        .sort((a, b) => (b.creado || '').localeCompare(a.creado || ''));
      const filtradas = q ? todas.filter(c => String(c.usuario).toLowerCase().includes(q)) : todas;
      socket.emit('listaCuentas', { total: todas.length, mostradas: Math.min(filtradas.length, 300), cuentas: filtradas.slice(0, 300) });
    } catch (e) { console.error('Cuentas:', e.message); }
  });

  socket.on('pedirUsuarios', () => {
    if (esModOAdmin(socket.id)) socket.emit('listaUsuarios', listaUsuarios());
  });

  // ---- Desconexion ----
  socket.on('disconnect', () => {
    const nickSaliente = usuariosConectados.get(socket.id);
    socket.data.privados.forEach((canalId, otroNick) => {
      terminarLlamada(canalId, 'desconexion');
      textosPrivados.delete(canalId);
      io.to(canalId).emit('privadoCerrado', { canalId, motivo: 'desconexion', porQuien: nickSaliente });
      const otro = socketPorNick(otroNick);
      if (otro) { otro.leave(canalId); otro.data.privados.delete(nickSaliente); }
    });
    usuariosConectados.delete(socket.id);
    salas.forEach(sala => {
      if (sala.usuarios.has(socket.id)) {
        sala.usuarios.delete(socket.id);
        marcarEstadoVacio(sala);
        io.emit('usuariosDeSala', { salaId: sala.id, usuarios: usuariosDeSala(sala), roles: rolesDeSala(sala), estados: estadosDeSala(sala) });
      }
    });
    if (adminSocketId === socket.id) adminSocketId = null;
    moderadores.delete(socket.id);
    // Solo se avisa de la salida si esa persona habia entrado de verdad en el chat
    if (socket.data.dentro) io.to('dentro').emit('sistema', { texto: `${nickSaliente} se ha desconectado` });
    io.emit('totalConectados', totalDentro());
    emitirSalasATodos();
  });
});

const PUERTO = process.env.PORT || 3000;

// Revisa las salas: pregunta al creador si la sala lleva un rato sin uso y borra las que llevan 24 h sin personas reales
setInterval(() => {
  const ahora = Date.now();
  salas.forEach((sala, id) => {
    if (sala.oculta || sala.fija) return;
    marcarEstadoVacio(sala); // se recalcula por si el staff ha entrado, salido o cambiado de rol
    if (sala.vacioDesde && ahora - sala.vacioDesde >= SALA_VACIA_BORRADO_MS) {
      salas.delete(id);
      io.socketsLeave(id);
      emitirSalasATodos();
      io.emit('salaEliminada', { salaId: id });
      io.emit('sistema', { texto: `La sala "${sala.nombre}" se elimino por llevar mucho tiempo sin uso` });
      return;
    }
    // Que entre o salga una persona real reinicia la cuenta de inactividad
    const reales = personasRealesEn(sala);
    if (sala.ultimoRecuento !== reales) {
      if (sala.ultimoRecuento !== undefined) sala.ultimaActividad = ahora;
      sala.ultimoRecuento = reales;
    }
    if (sala.permanente || reales !== 1) return;
    if (ahora - (sala.ultimaActividad || 0) < SALA_AVISO_INACTIVA_MS || ahora < (sala.noPreguntarHasta || 0)) return;
    let unico = null;
    sala.usuarios.forEach(sid => { if (!esModOAdmin(sid)) unico = sid; });
    if (unico && esCreadorDeSala(sala, unico)) {
      sala.noPreguntarHasta = ahora + SALA_REPREGUNTA_MS;
      const sk = io.sockets.sockets.get(unico);
      if (sk) sk.emit('salaInactiva', { salaId: id, nombre: sala.nombre });
    }
  });
}, SALA_REVISION_MS);

async function limpiarBloqueosCaducados() {
  if (!baneadosCol) return;
  try {
    const ahora = Date.now();
    const lista = await baneadosCol.find({}).toArray();
    for (const b of lista) if (b.expira && new Date(b.expira).getTime() <= ahora) await baneadosCol.deleteOne({ ip: b.ip });
  } catch (e) { /* silencioso */ }
}
setInterval(limpiarBloqueosCaducados, 60 * 60 * 1000).unref();

app.get('/salud', (req, res) => res.json({ ok: true }));
// Si en Render se define URL_PUBLICA (la direccion del chat), el servidor se visita a si mismo cada 10 minutos
if (process.env.URL_PUBLICA) {
  const urlSalud = process.env.URL_PUBLICA.replace(/\/$/, '') + '/salud';
  setInterval(() => { fetch(urlSalud).catch(() => {}); }, 10 * 60 * 1000).unref();
}

// Si la base de datos no responde al arrancar, el chat arranca igual y sigue reintentando la conexion (antes no reintentaba nunca)
async function reintentarDB() {
  for (let intento = 1; ; intento++) {
    await new Promise(r => setTimeout(r, Math.min(15000 * intento, 120000)));
    try { await conectarDB(); limpiarBloqueosCaducados(); console.log('Base de datos conectada tras reintentar'); return; }
    catch (e) { console.error(`Base de datos aun no disponible (reintento ${intento}):`, e.message); }
  }
}
conectarDB().then(() => true).catch((e) => { console.error('No se pudo conectar con la base de datos al arrancar:', e.message); return false; }).then((ok) => {
  if (ok) limpiarBloqueosCaducados();
  server.listen(PUERTO, () => console.log(`Chat educativo escuchando en el puerto ${PUERTO}`));
  if (!ok && process.env.MONGODB_URI) reintentarDB();
});
