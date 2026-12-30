// guardian.js — cerebro del bot vigilante de La Plaza.
// Solo ANALIZA texto (no toca la red ni la base de datos): server.js decide qué hacer con el resultado.
// Ningún filtro automático es perfecto; este usa palabras completas (no trozos), ignora tildes,
// detecta letras separadas o cambiadas por números (p u t a, p0ta) y distingue insultar a alguien
// de usar una palabra suelta.

const LEET = { '0': 'o', '1': 'i', '3': 'e', '4': 'a', '5': 's', '7': 't', '$': 's', '!': 'i' };

function sinTildes(t) {
  return String(t).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

// Texto "limpio" para comparar: sin tildes, sin signos, letras repetidas reducidas (puuuta -> puta)
// y letras sueltas pegadas (p u t a -> puta).
function normalizar(texto) {
  let t = sinTildes(texto).replace(/@\S+/g, ' ');
  t = t.replace(/[0134578$!]/g, (c) => LEET[c] || c);
  t = t.replace(/[^a-zñ]+/g, ' ');
  t = t.replace(/(.)\1+/g, '$1');
  const tokens = t.split(' ').filter(Boolean);
  const salida = [];
  let corrida = [];
  const vaciar = () => {
    if (corrida.length >= 3) salida.push(corrida.join(''));
    else salida.push(...corrida);
    corrida = [];
  };
  tokens.forEach(tk => { if (tk.length === 1) corrida.push(tk); else { vaciar(); salida.push(tk); } });
  vaciar();
  return salida.join(' ');
}

const colapsar = (s) => s.replace(/(.)\1+/g, '$1');

// Convierte una lista de raíces en una regla de palabra completa con terminaciones habituales
function reglaPalabras(lista) {
  const alt = lista.map(p => {
    const w = colapsar(sinTildes(p));
    return /[oa]$/.test(w) ? w.slice(0, -1) + '(?:o|a|os|as)' : w + '(?:es|s|a|as)?';
  }).join('|');
  return new RegExp('(?:^| )(?:' + alt + ')(?= |$)');
}
function reglaFrases(lista) {
  const alt = lista.map(p => colapsar(sinTildes(p)).replace(/ /g, ' ')).join('|');
  return new RegExp('(?:^| )(?:' + alt + ')(?= |$)');
}

// ---------- Listas ----------
// GRAVE: odio, amenazas, incitar a hacerse daño. El mensaje no se publica y se actúa de inmediato.
const GRAVE_PALABRAS = ['maricon', 'sudaca', 'negrata', 'mongolo'];
const GRAVE_FRASES = [
  'negro de mierda', 'moro de mierda', 'gitano de mierda', 'judio de mierda', 'sudaca de mierda', 'puto negro', 'puto moro', 'puto gitano',
  'puto judio', 'puta negra', 'puta mora', 'vuelve a tu pais', 'vete a tu pais',
  'te voy a matar', 'te voy a pegar', 'te voy a reventar', 'te voy a romper', 'te voy a buscar', 'te voy a encontrar', 'te voy a violar',
  'te voy a partir', 'te mato', 'te reviento', 'te parto', 'te violo', 'te rompo la cara', 'voy a por ti', 'se donde vives', 'se donde trabajas',
  'ojala te mueras', 'ojala te mueran', 'ojala te mates', 'ojala te mate', 'matate', 'suicidate', 'deberias morir', 'deberias morirte', 'vas a morir',
  'mereces morir', 'ojala te pase algo'
];
// INSULTO: dirigido a alguien o no, siempre es una falta de respeto
const INSULTO_PALABRAS = ['gilipollas', 'gilipolla', 'imbecil', 'idiota', 'subnormal', 'retrasado', 'estupido', 'cretino', 'capullo',
  'cabron', 'hdp', 'hijoputa', 'malnacido', 'tarado', 'escoria', 'zorra', 'pedofilo', 'mamon', 'mamona', 'soplapollas', 'gilipuertas', 'cenutrio', 'lameculos', 'comemierda'];
const INSULTO_FRASES = ['hijo de puta', 'hija de puta', 'hijos de puta', 'tonto de remate', 'tonto del culo', 'tonto del bote', 'vete a la mierda', 'vete a tomar por culo', 'vete a cagar',
  'anda y que te den', 'que te den', 'que te follen', 'chupame la', 'comeme la', 'tu puta madre', 'la puta que te pario', 'me cago en tu', 'me cago en tus'];
// GROSERÍA: vulgar pero no dirigida a nadie. Se tapa y puntúa poco.
const LEVES = ['mierda', 'joder', 'hostia', 'hostias', 'cojones', 'carajo'];
const GROSERIA_PALABRAS = ['mierda', 'puta', 'puto', 'joder', 'jodete', 'hostia', 'hostias', 'cojones', 'carajo', 'polla', 'pollas', 'verga', 'follar', 'follando', 'tetas', 'tetazas', 'tetitas', 'tetona', 'cipote', 'chocho', 'puton', 'putilla', 'mamada'];
// SUAVE: solo cuenta como insulto si se dice A ALGUIEN ("eres un payaso"), no en frases normales
const SUAVE_PALABRAS = ['tonto', 'payaso', 'pesado', 'ridiculo', 'patetico', 'ignorante', 'guarro', 'torpe', 'basura', 'bobo', 'inutil', 'asqueroso', 'sinverguenza', 'mentiroso', 'hipocrita', 'cobarde', 'paleto', 'analfabeto', 'desgraciado', 'miserable', 'lamentable'];
// HOSTIL: choque directo sin insulto
const HOSTIL_FRASES = ['callate', 'cierra la boca', 'cierra el pico', 'callese', 'largate', 'fuera de aqui', 'no te soporto', 'me das asco', 'das asco', 'das pena', 'das verguenza',
  'que asco de persona', 'nadie te quiere', 'nadie te ha preguntado', 'a ti nadie te', 'no tienes ni idea', 'te crees muy listo', 'te crees muy lista', 'ni te molestes', 'dejame en paz', 'eres lamentable', 'lamentable eres',
  'pesado de mierda', 'pesada de mierda'];

const R = {
  grave: [reglaPalabras(GRAVE_PALABRAS), reglaFrases(GRAVE_FRASES)],
  insulto: [reglaPalabras(INSULTO_PALABRAS), reglaFrases(INSULTO_FRASES)],
  groseria: [reglaPalabras(GROSERIA_PALABRAS)],
  suave: [reglaPalabras(SUAVE_PALABRAS)],
  hostil: [reglaFrases(HOSTIL_FRASES.map(sinTildes))]
};
const DIRIGIDO = /(?:^| )(?:eres|ere|sois|vete|vosotros|vosotras|te|ti)(?= |$)/;
const SEGUNDA = /(?:^| )(?:eres|ere|sois|vete)(?= |$)/;
const NEGADO = /(?:^| )(?:no|nunca|ni)(?: \S+){0,2}$/;

function coincide(reglas, norm) {
  for (const r of reglas) { const m = r.exec(norm); if (m) return m[0].trim(); }
  return null;
}

// Puntos: mayúsculas 2 · grosería 2 · hostil 2 · insulto 3 · grave 6
const PUNTOS = { grave: 6, insulto: 3, hostil: 2, groseria: 2, mayusculas: 2 };

// opciones: { dirigidoA: 'nick' | null }  (si el mensaje responde a alguien o lo menciona)
// Devuelve { tipo: null|'groseria'|'suave'|'hostil'|'insulto'|'grave', puntos, dirigido, retener, motivo }
function analizar(texto, opciones = {}) {
  const original = String(texto || '');
  const norm = normalizar(original);
  const hayMencion = /@\S+/.test(original) || !!opciones.dirigidoA;
  const res = { tipo: null, puntos: 0, dirigido: false, retener: false, motivo: '', termino: '' };
  if (!norm) return res;
  const dirigido = hayMencion || DIRIGIDO.test(norm);

  let t = coincide(R.grave, norm);
  if (t) return { ...res, tipo: 'grave', puntos: PUNTOS.grave, dirigido, retener: true, motivo: 'Amenazas, odio o incitación a hacerse daño', termino: t };

  t = coincide(R.insulto, norm);
  if (t) return { ...res, tipo: 'insulto', puntos: PUNTOS.insulto, dirigido, retener: false, motivo: 'Insultos y faltas de respeto', termino: t };

  t = coincide(R.groseria, norm) || (/(^|[^a-záéíóúñ])co+ño+s?(?![a-záéíóúñ])/i.test(original) ? 'coño' : ''); // con ñ, para no confundir con "cono"
  // Exclamaciones sin maldad ("que mierda de dia"): se permiten si no hay otra palabra fuerte ni van a una persona
  if (t && !/@\S+/.test(original) && !opciones.dirigidoA && !coincide([reglaPalabras(GROSERIA_PALABRAS.filter(p => !LEVES.includes(p)))], norm)
      && !/(?:^| )(?:eres|ere|sois|vete)(?: \S+){0,3} mierd/.test(norm)) t = '';
  if (t) {
    // "eres una puta" / "vete a la mierda": dicho A alguien es un insulto
    if (/(?:^| )(?:eres|ere|sois|vete)(?: \S+){0,3} (?:put|mierd)/.test(norm))
      return { ...res, tipo: 'insulto', puntos: PUNTOS.insulto, dirigido: true, motivo: 'Insultos y faltas de respeto', termino: t };
    return { ...res, tipo: 'groseria', puntos: PUNTOS.groseria, dirigido, motivo: 'Lenguaje soez', termino: t };
  }

  t = coincide(R.hostil, norm);
  if (t) return { ...res, tipo: 'hostil', puntos: PUNTOS.hostil, dirigido: true, motivo: 'Enfrentamiento con otra persona', termino: t };

  // Palabras suaves ("tonto", "payaso"): solo son insulto si se dicen A alguien ("eres un payaso", "@ana tonta")
  t = coincide(R.suave, norm);
  if (t) {
    const pos = norm.indexOf(t);
    const antes = norm.slice(0, pos).trim();
    const negado = NEGADO.test(antes);
    const dichoATi = new RegExp('(?:^| )(?:eres|ere|sois)(?: \\S+){0,3}$').test(antes) || (SEGUNDA.test(norm) && /(?:^| )(?:eres|ere|sois)(?= |$)/.test(norm));
    if (!negado && (dichoATi || hayMencion))
      return { ...res, tipo: 'insulto', puntos: PUNTOS.insulto, dirigido: true, motivo: 'Insultos y faltas de respeto', termino: t };
  }
  return res;
}

// Tapa las palabras ofensivas (palabras completas, con o sin tildes) dejando la primera letra
function censurar(texto) {
  const todas = [...GRAVE_PALABRAS, ...INSULTO_PALABRAS, ...GROSERIA_PALABRAS.filter(p => p !== 'joder')];
  const acento = (p) => p.replace(/[aeiou]/g, v => ({ a: '[aáàä]', e: '[eéèë]', i: '[iíìï]', o: '[oóòö]', u: '[uúùü]' }[v]));
  const alt = todas.map(acento).join('|');
  const re = new RegExp('(?<![\\p{L}\\p{N}])(?:' + alt + ')(?:a|o|as|os|es|s)?(?![\\p{L}\\p{N}])', 'giu');
  let r = String(texto).replace(re, m => m[0] + '*'.repeat(Math.max(m.length - 1, 1)));
  const frases = [...INSULTO_FRASES.filter(f => /puta|mierda|follen|chupame|comeme|culo|cagar|den$/.test(f)), ...GRAVE_FRASES.filter(f => /mierda|puto|puta/.test(f))];
  frases.forEach(f => {
    const patron = f.split(' ').map(w => acento(w)).join('\\s+');
    const re2 = new RegExp('(?<![\\p{L}\\p{N}])' + patron + '(?![\\p{L}\\p{N}])', 'giu');
    r = r.replace(re2, m => m[0] + m.slice(1).replace(/[^\s]/g, '*'));
  });
  return r;
}

// Nombres que nadie puede usar (ni el propio equipo): el equipo se reconoce solo por su simbolo 👑 / 🛡️, que pone el servidor.
const RESERVADAS = ['moderador', 'moderadora', 'moderacion', 'administrador', 'administradora', 'admin', 'staff', 'soporte', 'oficial', 'sistema', 'vigilante', 'laplaza', 'ayudante'];
function nombreReservado(usuario) {
  const crudo = String(usuario || '').toLowerCase();
  // "mod", "mor" o "m0d" solos o seguidos de simbolo/numero (Mod_Ana, mod1), pero no "Modesto" ni "Morgan"
  if (/^(m[o0]d|m[o0]r)([^a-z]|$)/.test(crudo)) return true;
  const limpio = sinTildes(crudo).replace(/[0134578$!@]/g, (c) => LEET[c] || (c === '@' ? 'a' : c)).replace(/[^a-z]/g, '').replace(/(.)\1+/g, '$1');
  return RESERVADAS.some(r => limpio.includes(colapsar(r)));
}

// Enlaces a plataformas de video o streaming (y similares): no se pueden publicar. Se detectan tambien los disfrazados (youtu . be, youtube[punto]com).
const ENLACE_VIDEO = /(?:youtu\.be|youtube(?:-nocookie)?\.(?:com|es|net)|vimeo\.[a-z]|tiktok\.[a-z]|twitch\.(?:tv|com)|dailymotion\.[a-z]|dai\.ly|rumble\.com|odysee\.com|bitchute\.com|kick\.com|streamable\.com|facebook\.com\/(?:watch|reel|video)|fb\.watch|instagram\.com\/(?:reel|tv|p)\/|(?:twitter|x)\.com\/[^\s]+\/(?:video|status)|vk\.com\/video|ok\.ru\/video|netflix\.com|primevideo\.com|disneyplus\.com|hbomax\.com|pornhub\.|xvideos\.|xnxx\.|redtube\.|youporn\.|onlyfans\.com|mega\.nz|wetransfer\.com)/;
function contieneEnlaceVideo(texto) {
  let t = String(texto || '').toLowerCase().replace(/[\u200b-\u200f\u2060\ufeff]/g, '');
  t = t.replace(/\s*[\(\[\{]?\s*(?:dot|punto)\s*[\)\]\}]?\s*/g, '.').replace(/\[\.\]|\(\.\)/g, '.').replace(/\s*\.\s*/g, '.').replace(/\s*\/\s*/g, '/');
  t = t.replace(/hxxp/g, 'http');
  return ENLACE_VIDEO.test(t);
}


// ============================================================================================
// MENORES: tolerancia cero. Este chat es solo para mayores de 18 años.
//  - nombreMenor(usuario): nombres de cuenta que sugieren un menor (edades menores de 18, años de nacimiento que dan
//    menos de 18, palabras como nene/niña/peque...) o que hacen referencia a la pederastia.
//  - analizarMenores(texto): mensajes con contenido sobre abuso infantil, personas que dicen ser menores o palabras infantiles.
// ============================================================================================
const NUMEROS_PALABRA = { un: 1, uno: 1, una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10, once: 11, doce: 12, trece: 13, catorce: 14, quince: 15, dieciseis: 16, diecisiete: 17 };
const PEDOFILIA_PALABRAS = ['pederasta', 'pederastas', 'pederastia', 'pedofilo', 'pedofila', 'pedofilos', 'pedofilas', 'pedofilia', 'lolicon', 'shotacon', 'lolita', 'lolitas', 'pedobear', 'jailbait', 'preteen', 'pedophile', 'pedophilia', 'paidofilia'];
const PEDOFILIA_REGEX_PALABRAS = new RegExp('(?:^| )(?:' + PEDOFILIA_PALABRAS.filter(Boolean).map(w => colapsar(w)).join('|') + ')(?= |$)');
const MENORES_OBJ = '(?:menores?|menores de edad|ninos?|ninas?|nenes?|nenas?|nenitos?|nenitas?|crios?|chiquill[oa]s?|chavalines?|adolescentes?|preadolescentes?|peques?|colegial(?:es|as?)?)';
const PEDOFILIA_FRASES = [
  new RegExp('(?:sexo|porno|pornografia|fotos|videos?|desnud[oa]s?|nudes?|follar|violar|abusar|tocar|tocamientos?) (?:con|de|a|sobre) (?:los |las |unos |unas )?' + MENORES_OBJ),
  new RegExp('(?:me gustan|me excitan|me atraen|busco|quiero|prefiero|adoro|deseo) (?:a )?(?:los |las |unos |unas )?' + MENORES_OBJ),
  new RegExp('(?:abuso|violacion|explotacion|trata|pornografia|prostitucion|acoso|grooming) (?:de |a |sexual de |sexual a |infantil)(?:los |las )?(?:menores?|ninos?|ninas?|infantil)?'),
  /(?:pornografia|porno|sexo|abuso) infantil/, /child (?:porn|abuse|sex)/, /(?:^| )cp (?:links?|fotos|videos?|vendo|compro|cambio)/
];
const INFANTILES = ['nene', 'nena', 'nenes', 'nenas', 'nenito', 'nenita', 'nenitos', 'nenitas', 'nino', 'nina', 'ninos', 'ninas', 'ninito', 'ninita', 'ninitos', 'ninitas', 'ninez', 'crio', 'crios', 'chiquillo', 'chiquilla', 'chiquillos', 'chiquillas', 'chiquitin', 'chiquitina', 'peque', 'peques', 'mocoso', 'mocosa', 'mocosos', 'mocosas', 'adolescente', 'adolescentes', 'preadolescente', 'preadolescentes', 'colegial', 'colegiala', 'colegiales', 'colegialas', 'chavalin', 'chavalina', 'bebito', 'bebita', 'kid', 'kids', 'kiddo', 'teen', 'teens', 'teenager', 'minor'];
const INFANTILES_REGEX = new RegExp('(?:^| )(?:' + INFANTILES.map(colapsar).join('|') + ')(?= |$)');
function anyoActual() { return new Date().getFullYear(); }

function numeroDe(txt) {
  const t = String(txt).trim();
  if (/^\d+$/.test(t)) return parseInt(t, 10);
  return NUMEROS_PALABRA[t] !== undefined ? NUMEROS_PALABRA[t] : null;
}

function analizarMenores(texto) {
  const crudo = String(texto || '');
  const sd = sinTildes(crudo).replace(/[\u200b-\u200f\u2060\ufeff]/g, '');
  const tl = sd.replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim(); // letras y numeros, sin tildes
  const norm = normalizar(crudo);                                           // letras solas, con trucos deshechos
  // 1) Abuso o sexualizacion de menores
  for (const r of PEDOFILIA_FRASES) { const m = r.exec(tl); if (m) return { nivel: 'pedofilia', termino: m[0] }; }
  { const m = PEDOFILIA_REGEX_PALABRAS.exec(norm); if (m) return { nivel: 'pedofilia', termino: m[0].trim() }; }
  // 2) Alguien que dice ser menor
  const NUM = '(\\d{1,2}|un|uno|una|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|once|doce|trece|catorce|quince|dieciseis|diecisiete)';
  const edad = new RegExp('(?:^| )(?:tengo|tenia|cumplo|cumpli|acabo de cumplir|voy a cumplir|casi tengo)(?: ya| solo| solamente| apenas)? ' + NUM + '(?: anos| anitos| ano| primaveras)(?= |$)(?! (?:de|como|trabajando|viviendo|aqui|en|casad[oa]|que|desde|con|sin))').exec(tl);
  if (edad) { const n = numeroDe(edad[1]); if (n !== null && n < 18) return { nivel: 'menor_declarado', termino: edad[0].trim() }; }
  const edad2 = /(?:^| )mi edad (?:es|son) (\d{1,2})(?: |$)/.exec(tl); if (edad2 && parseInt(edad2[1], 10) < 18) return { nivel: 'menor_declarado', termino: edad2[0].trim() };
  if (/(?:^| )soy (?:un |una |aun |todavia |todavia un |todavia una )?(?:menor|menor de edad|nino|nina|nene|nena|adolescente|chico menor|chica menor)(?: |$)/.test(tl)) return { nivel: 'menor_declarado', termino: 'soy menor' };
  if (/(?:^| )no (?:he |he cumplido|tengo) (?:cumplido )?(?:los )?18(?: anos)?(?: |$)/.test(tl) || /(?:^| )soy menor de 18(?: |$)/.test(tl) || /(?:^| )(?:todavia|aun) no soy mayor de edad/.test(tl)) return { nivel: 'menor_declarado', termino: 'no soy mayor de 18' };
  const nac = /(?:naci|nacido|nacida|nacimiento)(?: en| el| del| de)? (?:[a-z0-9 ]{0,12}?)(20\d\d)(?: |$)/.exec(tl);
  if (nac && parseInt(nac[1], 10) >= anyoActual() - 17) return { nivel: 'menor_declarado', termino: nac[0].trim() };
  // 3) Palabras que hacen referencia a menores (nene, nena, niño, niña, peque...)
  { const m = INFANTILES_REGEX.exec(norm); if (m) return { nivel: 'palabra_infantil', termino: m[0].trim() }; }
  return null;
}

// Ampliacion de nombres prohibidos (solo nombres, no mensajes): infancia, juventud, hijos, "viejo verde" y pervertidos.
// TROZOS se buscan en cualquier parte del nombre. SUELTAS solo como palabra aparte (para no bloquear "Antonino" o "Valverde").
const NOMBRE_TROZOS = ['mentor', 'tutor', 'maestr', 'profesor', 'instructor', 'preceptor', 'padrino', 'madrina', 'cuidador', 'protector', 'niñera', 'orientador', 'educador', 'monitor', 'hot', 'dotad', 'pasiv', 'versatil', 'tonto', 'tonta', 'tontit', 'imbecil', 'idiota', 'estupid', 'gilipol', 'cabron', 'subnormal', 'capull', 'mierd', 'putit', 'puton', 'putill', 'zorrit', 'zorron', 'guarr', 'cerdit', 'cachond', 'calentorr', 'caliente', 'morbos', 'porno', 'sexo', 'sexy', 'sexi', 'follad', 'pajer', 'video', 'vídeo', 'foto', 'imagen', 'robad', 'nudes', 'sumis', 'esclav', 'dominatr', 'dominant', 'madur', 'tetas', 'tetaz', 'tetit', 'teton', 'vagina', 'vulva', 'clitor', 'cojon', 'testicul', 'escroto', 'prepucio', 'ovario', 'pechugon', 'pollon', 'pollaz', 'culazo', 'culito', 'culon', 'hijo', 'hija', 'hijit', 'infan', 'niñez', 'juventud', 'juvenil', 'pequeñ', 'chiquil', 'chiquit', 'chamac', 'carajit', 'chipilin', 'purrete', 'gurisa', 'pebet', 'criatura', 'viej', 'vejet', 'vejestorio', 'pervert', 'pervers', 'pebert', 'depravad', 'degenerad', 'viciosill', 'sugardad'].map(w => colapsar(sinTildes(w)));
const NOMBRE_SUELTAS = ['profe', 'profa', 'guia', 'coach', 'consejero', 'consejera', 'papi', 'mami', 'papito', 'mamita', 'papacito', 'daddy', 'activo', 'activa', 'puta', 'putas', 'puto', 'putos', 'zorra', 'zorras', 'guarra', 'sex', 'folla', 'amo', 'amos', 'tuamo', 'tuama', 'miamo', 'amito', 'elamo', 'bobo', 'boba', 'lerdo', 'lerda', 'inutil', 'payaso', 'payasa', 'maricon', 'marica', 'pene', 'penes', 'polla', 'pollas', 'verga', 'vergas', 'coño', 'coñito', 'chocho', 'chochito', 'pito', 'picha', 'cipote', 'nabo', 'glande', 'utero', 'pecho', 'pechos', 'pezon', 'pezones', 'teta', 'senos', 'culo', 'culos', 'cria', 'crias', 'crio', 'crios', 'guri', 'guacho', 'guacha', 'patojo', 'patoja', 'chango', 'changa', 'pelado', 'pelada', 'bicho', 'bicha', 'guiro', 'guira', 'pibe', 'piba', 'verde', 'verdes', 'verdon'].map(colapsar);
function nombreProhibidoExtra(usuario) {
  const nombre = String(usuario || '');
  const limpiar = (t) => colapsar(sinTildes(t.toLowerCase()).replace(/[01345$@]/g, (c) => ({ 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', $: 's', '@': 'a' })[c]).replace(/[^a-z]/g, ''));
  const junto = limpiar(nombre).replace(/ojos?verdes?/g, ''); // "OjosVerdes" si se permite
  const partes = nombre.replace(/([a-záéíóúñü])([A-ZÁÉÍÓÚÑ])/g, '$1 $2').replace(/ojos?[^a-z]*verdes?/gi, ' ').split(/[^a-zA-ZáéíóúñüÁÉÍÓÚÑÜ]+/).map(limpiar);
  return NOMBRE_TROZOS.some(t => junto.includes(t)) || [junto, ...partes].some(p => NOMBRE_SUELTAS.includes(p));
}

// Nombres de cuenta: devuelve null si esta bien, o un motivo interno si no.
function nombreMenor(usuario) {
  if (nombreProhibidoExtra(usuario)) return 'palabra';
  const crudo = String(usuario || '');
  const bajo = crudo.toLowerCase();
  // numeros: cualquier numero menor de 18 (09, 15...) o un año de nacimiento que dé menos de 18
  const minAnyo = anyoActual() - 17;
  const runs = bajo.match(/\d+/g) || [];
  for (const r of runs) {
    const v = parseInt(r, 10);
    if (r.length <= 2 && v < 18) return 'edad';
    if (r.length === 4 && v >= minAnyo && v < 2100) return 'anyo';
    if (r.length === 3 && v < 18) return 'edad';
  }
  // el nick no puede llevar numeros escritos con letras de menores (diez... diecisiete) como palabra suelta
  const piezas = crudo.replace(/([a-záéíóúüñ])([A-ZÁÉÍÓÚÜÑ])/g, '$1 $2').split(/[^A-Za-zÁÉÍÓÚÜÑáéíóúüñ]+/).filter(Boolean).map(sinTildes);
  const NUM_NICK = ['once', 'doce', 'trece', 'catorce', 'quince', 'dieciseis', 'diecisiete'];
  if (piezas.some(p => NUM_NICK.includes(p))) return 'edad';
  // palabras infantiles
  const limpio = sinTildes(bajo).replace(/[0134578$!@]/g, (c) => LEET[c] || (c === '@' ? 'a' : c)).replace(/[^a-z]/g, '').replace(/(.)\1+/g, '$1');
  if (/joven|mozalbet|mozuel|mocit|mocet|mozon|muchach|chaval|chiquit|rapaz|pibit|zagal|pipiol|nene|nena|peque|ninit|chiquill|chiquitin|mocos[oa]|chavalin|bebit[oa]|lolicon|shotacon|lolita|pedofil|pederast|pedophil|pedobear|jailbait|preteen|adolescent|colegial/.test(limpio)) return 'palabra';
  if (/ni[ñn]/.test(bajo) && /ñ/.test(bajo)) return 'palabra';
  const baseInfantiles = ['mozo', 'moza', 'mozos', 'mozas', 'chico', 'chica', 'chicos', 'chicas', 'pibe', 'piba', 'pibes', 'pibas', 'rapaz', 'rapazas', 'lad', 'lass', 'boy', 'girl', 'nino', 'nina', 'ninos', 'ninas', 'crio', 'crios', 'kid', 'kids', 'kiddo', 'teen', 'teens', 'menor', 'menores', 'minor', 'bebe', 'baby'];
  if (piezas.some(p => baseInfantiles.includes(colapsar(p)) || baseInfantiles.includes(p))) return 'palabra';
  return null;
}

// ---- Enlaces: no se permite ninguno. Los archivos solo se suben desde el dispositivo de cada persona ----
// Las terminaciones que tambien son palabras (es, de, me...) no cuentan si detras sigue mas texto: "vale.es que..." no es un enlace
const RE_PROTOCOLO = /(https?|ftp|hxxps?):\/\/|\bwww\.[a-z0-9-]/;
const RE_DOMINIO = /[a-z0-9ñ-]{2,}\.(com|net|org|info|xyz|online|site|shop|app|dev|io|tv|gg|ly|cc|co|ai|eu|uk|us|fr|ru|sh|gl|mx|cl|uy|ec|link|live|club|top|moe)(?![a-z0-9ñáéíóú])/;
const RE_DOMINIO_AMBIGUO = /[a-z0-9ñ-]{2,}\.(es|de|me|to|do|it|be|la|ar|pe|pt|st|im|se)(\/|:\d|(?![a-z0-9ñáéíóú])(?!\s*[a-z0-9ñáéíóú¿¡]))/;
function contieneEnlace(texto) {
  const t = String(texto || '').toLowerCase().replace(/[\u200b-\u200f\u2060\ufeff]/g, '');
  return RE_PROTOCOLO.test(t) || /\b(t|wa)\.me\//.test(t) || RE_DOMINIO.test(t) || RE_DOMINIO_AMBIGUO.test(t) || contieneEnlaceVideo(t);
}

module.exports = { analizar, normalizar, censurar, nombreReservado, contieneEnlaceVideo, contieneEnlace, nombreMenor, analizarMenores, PUNTOS };
