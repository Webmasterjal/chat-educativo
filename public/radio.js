// radio.js — la radio de La Plaza.
// - Empieza SIEMPRE en silencio: nadie oye nada hasta que elige una emisora y pulsa play.
// - Está disponible en TODAS las salas (La Plaza, Staff y las demás) y sigue sonando al cambiar de sala; en un chat privado se pausa.
// - Se corta sola en cuanto hay una videollamada (pidiendo, recibiendo o en curso) y no se puede encender mientras dure.
// - El audio llega directo desde la emisora al navegador de cada persona: no pasa por el servidor del chat.
//
// PARA CAMBIAR O AÑADIR EMISORAS: edita solo esta lista. Una emisora con url: null aparece como "Próximamente".
// La url debe ser https y apuntar a un audio en directo MP3 o AAC (no una página web).
const EMISORAS = [
  { id: 'jungla', nombre: 'La Jungla Radio', etiqueta: 'Música, humor y compañía', url: 'https://streaming12.elitecomunicacion.es:8626/stream?type=.mp3' },
  { id: 'rockfm', nombre: 'Rock FM', etiqueta: 'El rock de siempre y de ahora', url: 'https://rockfm-cope-rrcast.flumotion.com/cope/rockfm-low.mp3' },
  // OJO: la dirección de LOS40 Classic es la que usa su proveedor (Triton/StreamTheWorld), pero no he podido comprobar el nombre exacto: si no suena, avisar.
  { id: 'los40classic', nombre: 'LOS40 Classic', etiqueta: 'Los números 1 de tu vida', url: 'https://playerservices.streamtheworld.com/api/livestream-redirect/LOS40_CLASSIC.mp3' },
  // OJO: la de Cadena 100 sigue el mismo patrón que la de Rock FM (mismo grupo, COPE), pero no se ha podido comprobar: si no suena, avisar.
  { id: 'cadena100', nombre: 'Cadena 100', etiqueta: 'La mejor variedad musical', url: 'https://cadena100-cope-rrcast.flumotion.com/cope/cadena100-low.mp3' },
  { id: 'kissfm', nombre: 'Kiss FM', etiqueta: 'Lo mejor de los 80 y los 90 hasta hoy', url: 'https://kissfm.kissfmradio.cires21.com/kissfm.mp3' }
];

(function () {
  const wrap = document.getElementById('radioWrap');
  const btn = document.getElementById('btnRadio');
  if (!wrap || !btn) return;

  let audio = null;
  let actual = null;          // emisora elegida (objeto)
  let estado = 'parada';      // parada | conectando | sonando | fallo
  let panel = null;

  const guardarVol = (v) => { try { localStorage.setItem('laplaza_radio_vol', String(v)); } catch (e) { /* nada */ } };
  const leerVol = () => { try { const v = parseFloat(localStorage.getItem('laplaza_radio_vol')); return isNaN(v) ? 0.6 : Math.min(Math.max(v, 0), 1); } catch (e) { return 0.6; } };
  let volumen = leerVol();

  // ---------- Panel ----------
  function crearPanel() {
    panel = document.createElement('div');
    panel.className = 'radio-panel oculto';
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-label', 'Radio de La Plaza');
    panel.innerHTML = `
      <div class="radio-panel-cab">
        <span class="radio-panel-titulo">📻 Radio de La Plaza</span>
        <button type="button" class="radio-cerrar" aria-label="Cerrar">✕</button>
      </div>
      <p class="radio-panel-sub">Empieza en silencio. Elige una emisora y dale al play.</p>
      <div class="radio-lista" role="listbox" aria-label="Emisoras"></div>
      <div class="radio-control">
        <button type="button" class="radio-play" aria-label="Reproducir">▶</button>
        <div class="radio-control-centro">
          <div class="radio-estado" aria-live="polite">Elige una emisora</div>
          <label class="radio-vol"><span aria-hidden="true">🔈</span><input type="range" min="0" max="100" step="1" aria-label="Volumen"><span aria-hidden="true">🔊</span></label>
        </div>
      </div>
      <p class="radio-nota">Usa datos si estás con el móvil (unos 30 a 45 MB por hora). Suena en todas las salas. Se corta sola en las videollamadas y en los chats privados.</p>`;
    document.body.appendChild(panel);

    const lista = panel.querySelector('.radio-lista');
    EMISORAS.forEach(e => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'radio-emisora' + (e.url ? '' : ' pronto');
      b.dataset.id = e.id;
      b.setAttribute('role', 'option');
      b.innerHTML = `<span class="radio-emisora-ico">${e.url ? '🎵' : '⏳'}</span><span class="radio-emisora-txt"><b>${e.nombre}</b><small>${e.url ? e.etiqueta : 'Próximamente'}</small></span><span class="radio-emisora-eq" aria-hidden="true"><i></i><i></i><i></i></span>`;
      if (!e.url) b.disabled = true;
      b.addEventListener('click', () => elegir(e));
      lista.appendChild(b);
    });

    panel.querySelector('.radio-cerrar').addEventListener('click', cerrarPanel);
    panel.querySelector('.radio-play').addEventListener('click', alternar);
    const vol = panel.querySelector('input[type=range]');
    vol.value = String(Math.round(volumen * 100));
    vol.addEventListener('input', () => {
      volumen = vol.value / 100;
      if (audio) audio.volume = volumen;
      guardarVol(volumen);
    });
    document.addEventListener('click', (ev) => {
      if (!panel.classList.contains('oculto') && !panel.contains(ev.target) && !wrap.contains(ev.target)) cerrarPanel();
    });
    document.addEventListener('keydown', (ev) => { if (ev.key === 'Escape' && !panel.classList.contains('oculto')) cerrarPanel(); });
  }

  function abrirPanel() {
    if (!panel) crearPanel();
    panel.classList.remove('oculto');
    btn.setAttribute('aria-expanded', 'true');
    pintar();
  }
  function cerrarPanel() {
    if (!panel) return;
    panel.classList.add('oculto');
    btn.setAttribute('aria-expanded', 'false');
  }

  // ---------- Reproducción ----------
  function llamadaOcupada() {
    try { return typeof llamada !== 'undefined' && llamada.estado !== 'idle'; } catch (e) { return false; }
  }

  function detener(motivo) {
    const estabaActiva = estado === 'conectando' || estado === 'sonando';
    if (audio) {
      try { audio.pause(); } catch (e) { /* nada */ }
      audio.removeAttribute('src');   // deja de descargar el directo
      try { audio.load(); } catch (e) { /* nada */ }
    }
    estado = 'parada';
    pintar();
    if (estabaActiva && motivo && typeof mostrarToast === 'function') mostrarToast(motivo);
  }

  function reproducir() {
    if (!actual || !actual.url) return;
    if (llamadaOcupada()) {
      if (typeof mostrarToast === 'function') mostrarToast('📹 Hay una videollamada en marcha: la radio está apagada.');
      return;
    }
    if (!audio) {
      audio = new Audio();
      audio.preload = 'none';
      audio.addEventListener('playing', () => { estado = 'sonando'; pintar(); });
      audio.addEventListener('waiting', () => { if (estado === 'sonando') { estado = 'conectando'; pintar(); } });
      audio.addEventListener('error', () => {
        if (!audio.getAttribute('src')) return; // lo hemos parado nosotros
        estado = 'fallo';
        pintar();
      });
    }
    audio.volume = volumen;
    audio.src = actual.url;
    estado = 'conectando';
    pintar();
    const p = audio.play();
    if (p && p.catch) p.catch(() => { if (estado === 'conectando') { estado = 'fallo'; pintar(); } });
  }

  function elegir(e) {
    if (!e.url) return;
    const cambia = !actual || actual.id !== e.id;
    actual = e;
    if (cambia || estado === 'parada' || estado === 'fallo') reproducir();
    else pintar();
  }

  function alternar() {
    if (!actual) { pintar(); return; }
    if (estado === 'sonando' || estado === 'conectando') detener();
    else reproducir();
  }

  // ---------- Pintar ----------
  function pintar() {
    const activa = estado === 'sonando' || estado === 'conectando';
    btn.classList.toggle('sonando', estado === 'sonando');
    btn.title = activa && actual ? `Radio: ${actual.nombre}` : 'Radio';
    btn.querySelector('.radio-txt').textContent = estado === 'sonando' && actual ? actual.nombre : 'Radio';
    if (!panel) return;
    panel.querySelectorAll('.radio-emisora').forEach(b => {
      const es = actual && b.dataset.id === actual.id;
      b.classList.toggle('elegida', !!es);
      b.classList.toggle('sonando', !!es && estado === 'sonando');
      b.setAttribute('aria-selected', es ? 'true' : 'false');
    });
    const play = panel.querySelector('.radio-play');
    play.textContent = activa ? '⏸' : '▶';
    play.setAttribute('aria-label', activa ? 'Pausar' : 'Reproducir');
    play.disabled = !actual;
    const txt = panel.querySelector('.radio-estado');
    txt.classList.toggle('fallo', estado === 'fallo');
    if (!actual) txt.textContent = 'Elige una emisora';
    else if (estado === 'conectando') txt.textContent = `Conectando con ${actual.nombre}…`;
    else if (estado === 'sonando') txt.textContent = `Sonando: ${actual.nombre}`;
    else if (estado === 'fallo') txt.textContent = `${actual.nombre} no está disponible ahora. Prueba otra emisora.`;
    else txt.textContent = `${actual.nombre} en pausa`;
  }

  // ---------- Vigilancia: solo en La Plaza y nunca con videollamada ----------
  function enUnaSala() {
    try {
      return document.body.dataset.vista === 'chat' && !!salaActiva && !privadoActivo;
    } catch (e) { return false; }
  }
  setInterval(() => {
    const visible = enUnaSala();
    wrap.classList.toggle('oculto', !visible);
    if (!visible) {
      cerrarPanel();
      if (estado === 'conectando' || estado === 'sonando') detener('📻 Radio en pausa: no suena dentro de un chat privado.');
    }
    if (llamadaOcupada() && (estado === 'conectando' || estado === 'sonando')) detener('📹 Videollamada en marcha: la radio se ha apagado.');
  }, 400);

  btn.addEventListener('click', (ev) => {
    ev.stopPropagation();
    if (panel && !panel.classList.contains('oculto')) cerrarPanel(); else abrirPanel();
  });
})();
