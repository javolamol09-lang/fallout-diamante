/* conexion a supabase y sesion en sessionStorage (para probar 2 cuentas
en 2 pestañas) + localStorage */

// Dejo de momento la anon key aqui y la url
const SUPABASE_URL = 'https://ysefdpxxekgitntvzcnw.supabase.co/';
const SUPABASE_ANON_KEY = 'sb_publishable_GUufL2YMWmF9NuM8jFcT8A_vNC-7sdl';

// window para no estar usando export e import
window.supabase = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

window.SesionRobCo = {

  guardarUsuario: function (usuario) {
    const datosSerializados = JSON.stringify(usuario);
    sessionStorage.setItem('fallout_user', datosSerializados);
    localStorage.setItem('fallout_user', datosSerializados);
  },

  obtenerUsuario: function () {
    // miramos primero en sessionStorage por si hay dos cuentas abiertas en pestañas distintas
    let raw = sessionStorage.getItem('fallout_user');
    if (!raw) {
      raw = localStorage.getItem('fallout_user');
    }

    let usuarioGuardado = null;
    if (raw) {
      usuarioGuardado = JSON.parse(raw);
    }

    return usuarioGuardado;

  },

  cerrarSesion: function () {

    sessionStorage.removeItem('fallout_user');
    localStorage.removeItem('fallout_user');
    sessionStorage.removeItem('fallout_partida_activa');
    window.location.href = 'inicio.html';

  },

  guardarPartidaActiva: function (partidaId, jugadorNum) {
    const payload = {
      partidaId: partidaId,
      jugadorNum: jugadorNum
    };
    sessionStorage.setItem('fallout_partida_activa', JSON.stringify(payload));

  },

  obtenerPartidaActiva: function () {
    const raw = sessionStorage.getItem('fallout_partida_activa');
    let partidaGuardada = null;

    if (raw) {
      partidaGuardada = JSON.parse(raw);

    }

    return partidaGuardada;
  }
};