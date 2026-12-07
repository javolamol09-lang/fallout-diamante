/* sonidos desde supabase storage, musica de fondo y textos flotantes */

window.FeedbackRobCo = (function () {
  let baseSupabase = 'https://ysefdpxxekgitntvzcnw.supabase.co';
  if (typeof SUPABASE_URL !== 'undefined') {
    baseSupabase = SUPABASE_URL;
  }

  const STORAGE_SONIDOS_URL = baseSupabase + '/storage/v1/object/public/sound';

  const CATALOGO_SONIDOS = {
    click: 'click.wav',
    vats: 'vats_target.wav',
    impacto: 'disparo.wav',
    critico: 'critico.wav',
    muerte_hp: 'muerte_hp.wav',
    muerte_rad: 'muerte_rad.wav',
    fallo: 'fallo.wav',
    geiger: 'geiger.wav',
    turno: 'turno.wav',
    victoria: 'victoria.wav',
    cambio_ventana: 'cambio_ventana.wav',
    texto_terminal: 'texto_terminal.wav'
  };

  // precargo todos los efectos cortos al arrancar
  const audiosPrecargados = {};

  Object.keys(CATALOGO_SONIDOS).forEach(function (clave) {
    const rutaAudio = STORAGE_SONIDOS_URL + '/' + CATALOGO_SONIDOS[clave];
    const audio = new Audio(rutaAudio);
    audio.preload = 'auto';
    audiosPrecargados[clave] = audio;
  });

  // detectamos si estamos en la pantalla de combate o en el resto de ventanas para bajar la musica
  const esPantallaPartida = window.location.href.toLowerCase().indexOf('partida') !== -1;
  let archivoMusica = 'main_theme.wav';
  let volumenMusica = 0.35; //estaba muy alta

  if (esPantallaPartida) {
    archivoMusica = 'battle_theme.mp3';
    volumenMusica = 0.25; // volumen de battle_theme 25%, mas bajito para oir disparo
  }

  const musicaFondo = new Audio(STORAGE_SONIDOS_URL + '/' + archivoMusica);
  musicaFondo.loop = true;
  musicaFondo.volume = volumenMusica;


  let musicaIniciada = false;

  function intentarIniciarMusica() {
    if (!musicaIniciada) {
      musicaFondo.play().then(function () {
        musicaIniciada = true;
      }).catch(function () {
        // si el navegador bloquea el autoplay, arrancara en el primer click del usuario
      });
    }
  }

  function reproducir(clave, volumen) {
    const base = audiosPrecargados[clave];

    if (base) {
      let vol = 0.7;
      if (volumen !== undefined) {
        vol = volumen;
      }

      const instancia = base.cloneNode();
      const volAjustado = Math.min(1, Math.max(0, vol));
      instancia.volume = volAjustado;
      instancia.play().catch(function () {
        // chrome bloquea el audio si aun no hubo click en la pagina
      });
    }
  }

  // arranque automatico al cargar cada pagina
  window.addEventListener('DOMContentLoaded', function () {
    // Escritura de la pagina de texto de terminal
    reproducir('texto_terminal', 0.45);

    //si venimos de cambiar de ventana dentro del juego lanzamos el  cambio_ventana
    if (sessionStorage.getItem('robco_cambio_ventana') === '1') {
      sessionStorage.removeItem('robco_cambio_ventana');
      reproducir('cambio_ventana', 0.65);
    }

    /// main_theme.wav o battle_theme.mp3
    intentarIniciarMusica();
  });

  //por si el navegador bloqueo el audio al cargar, lo desbloqueamos en el primer click o tecla
  function desbloquearAudioPrimerToque() {
    intentarIniciarMusica();
    document.removeEventListener('click', desbloquearAudioPrimerToque);
    document.removeEventListener('keydown', desbloquearAudioPrimerToque);
  }
  document.addEventListener('click', desbloquearAudioPrimerToque);
  document.addEventListener('keydown', desbloquearAudioPrimerToque);

  // si el usuario cambia de pestaña en el navegador y vuelve, suena cambio_ventana
  document.addEventListener('visibilitychange', function () {
    if (!document.hidden) {
      reproducir('cambio_ventana', 0.5);
      intentarIniciarMusica();
    }
  });

  return {
    reproducir: reproducir,

    // usalo en lugar de window.location.href para que suene cambio_ventana sin cortarse
    cambiarVentana: function (urlDestino) {
      sessionStorage.setItem('robco_cambio_ventana', '1');
      window.location.href = urlDestino;
    },

    sonidoClick: function () {
      reproducir('click', 0.45);
    },

    sonidoVatsTarget: function () {
      reproducir('vats', 0.6);
    },

    sonidoImpacto: function (esCritico) {
      let sonidoElegido = 'impacto';
      if (esCritico) {
        sonidoElegido = 'critico';
        reproducir(sonidoElegido, 2);
      }
      reproducir(sonidoElegido, 0.8);
    },

    sonidoMuerte: function (porRadiacion) {
      let sonidoElegido = 'muerte_hp';
      if (porRadiacion) {
        sonidoElegido = 'muerte_rad';
      }
      reproducir(sonidoElegido, 0.85);
    },

    sonidoFallo: function () {
      reproducir('fallo', 0.6);
    },

    sonidoGeiger: function () {
      reproducir('geiger', 0.55);
    },

    sonidoTurno: function () {
      reproducir('turno', 0.6);
    },

    sonidoVictoria: function () {
      reproducir('victoria', 0.8);
    },

    sonidoCambioVentana: function () {
      reproducir('cambio_ventana', 0.65);
    },

    sonidoTextoTerminal: function () {
      reproducir('texto_terminal', 0.45);
    },

    mostrarTextoFlotante: function (contenedorId, texto, claseTipo) {
      const capa = document.getElementById(contenedorId);

      if (capa) {
        let tipo = 'dmg';
        if (claseTipo) {
          tipo = claseTipo;
        }

        const el = document.createElement('div');
        el.className = 'floating-txt ' + tipo;
        el.textContent = texto;
        capa.appendChild(el);

        setTimeout(function () {
          el.remove();
        }, 1300);
      }
    }
  };
})();