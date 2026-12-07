/*
  Lógica principal del combate (partida_actual.html)
  Lleva todo el tema de realtime con supabase, el VATS, las mutilaciones,
  los efectos de muerte y el modal del final para desbloquear personaje nuevo.
*/

// primero miramos que haya sesion y partida guardada, si no pa fuera al cuartel
const usuario = SesionRobCo.obtenerUsuario();

const datosPartidaActiva = SesionRobCo.obtenerPartidaActiva()

if (!usuario || !datosPartidaActiva) {
  window.location.href = 'index.html';

}

// Arriba en partida.js:
const STORAGE_SPRITES_URL = `${SUPABASE_URL}/storage/v1/object/public/sprites`;

// gifs que se superponen cuando DIE un personaje (por vida o por rads al 100%)
const RUTA_GIF_MUERTE_HP = 'https://ysefdpxxekgitntvzcnw.supabase.co/storage/v1/object/public/sprites/muerte_hp.gif';
const RUTA_GIF_MUERTE_RAD = "https://ysefdpxxekgitntvzcnw.supabase.co/storage/v1/object/public/sprites/muerte_rad.gif";

/*
  Estado general de la partida en memoria.
  Lo tengo todo aqui arriba en variables globales para no pasarlo de funcion en funcion.
*/
let catalogoPersonajes = [];
let miNumeroJugador = datosPartidaActiva.jugadorNum
let partidaActual = null;
let combatientesPartida = []
let zonaVatsSeleccionada = null;
let canalRealtime = null, finDePartidaProcesado = false;


// guardamos los datos del render anterior para detectar diferencias cuando entra un evento
// de realtime (si bajo el hp, si subieron los rads o si cambio el turno) y lanzar sonidos/textos
let ultimoIdAliado = null, ultimoHpAliado = null;
let ultimoRadsAliado = null;
let ultimoIdRival = null;
let ultimoHpRival = null, ultimoRadsRival = null;
let ultimoLogVisto = ''
let ultimoTurnoVisto = null;

// control de la pausa ULTRA dramatica de muerte para que no corte el gif ni salte al despliegue de golpe
let muertesAnimadasIds = new Set() // setter para evitar duplicados
let enPausaMuerte = false;
let historialLogs = []


// textos que salen al pinchar cada extremidad en el muñeco del VATS
const INFO_CRITICO_ZONA = {
  cabeza: 'CRÍTICO: CEGUERA (RIVAL)',

  cuerpo: 'CRÍTICO: -REGEN AP (RIVAL)',
  brazos: 'CRÍTICO: -25% DAÑO (RIVAL)',
  piernas: 'CRÍTICO: +20% ACIERTO VATS'

};

// los sprites de espaldas tienen el mismo nombre pero en la carpeta /back/
const obtenerRutaBack = (rutaFront) => {

 
 return rutaFront ? rutaFront.replace('/front/', '/back/') : '';
};

// los necrófagos resplandecientes van al reves con la radiacion: en vez de hacerles daño les cura
function esResplandeciente(basePersonaje) {

  return Boolean(basePersonaje && basePersonaje.nombre.toLowerCase().includes('resplandeciente'));
}

function calcularCuraResplandeciente(instancia, radsEntrantes) { //SINO se curan SIEMPRE y se hacen combates infinitos
  const factores = [1, 0.5, 0.25];
  const factor = factores[instancia.rads_actuales] || 0;
  return Math.round(radsEntrantes * factor);
}
// ARRANQUE DEL COMBATE Y SUSCRIPCIÓN TIEMPOREAL

/*
  Carga el catálogo entero de personajes para tener los stats base a mano,
  trae la fila de la partida actual, se engancha al canal realtime y pinta la primera foto.
*/
async function iniciarCombate() {
  const { data: cat } = await supabase
    .from('personajes')
    .select('*')
    .order('id', { ascending: true });

  catalogoPersonajes = cat || [];

  const resSala = await supabase
    .from('partidas')
    .select('*')
    .eq('id', datosPartidaActiva.partidaId)
    .single();

  const sala = resSala.data;

  if (!sala) {

    window.location.href = 'index.html';
  } else {

    partidaActual = sala;
    registrarEnHistorial(sala.ronda_actual, sala.ultimo_log);
    suscribirCambiosPartida(sala.id);
    await sincronizarEstadoCombate();
  }
}



// escuchamos tanto cambios en la tabla partidas (turno, ronda, log) como en partida_personajes (hp, rads, mutilaciones)
function suscribirCambiosPartida(partidaId) {
  if (canalRealtime) {
  
    supabase.removeChannel(canalRealtime)

  }

  canalRealtime = supabase.channel('combate_' + partidaId)
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'partidas', filter: 'id=eq.' + partidaId },
      async (payload) => {

        partidaActual = payload.new;
        await sincronizarEstadoCombate()

      }
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'partida_personajes', filter: 'partida_id=eq.' + partidaId },
      async () => {
        await sincronizarEstadoCombate();
      }

    )
    .subscribe()
}

/*
  Cada vez que salta un evento en Supabase volvemos a pedir los combatientes de esta sala
  y decidimos si toca animar una muerte, cerrar la partida o simplemente repintar la arena.
*/
async function sincronizarEstadoCombate() {
  if (partidaActual) {

    const consultaCombatientes = await supabase
      .from('partida_personajes')
      .select('*')
      .eq('partida_id', partidaActual.id)
      .order('posicion_equipo', { ascending: true });

    if (consultaCombatientes.data) {

      combatientesPartida = consultaCombatientes.data;
    } else {

      combatientesPartida = [];
    }

    // metemos el ultimo log en el cajon desplegable solo si de verdad ha cambiado
    let logActual = '';
    if (partidaActual.ultimo_log) {

      logActual = partidaActual.ultimo_log;

    }

    if (logActual !== '' && logActual !== ultimoLogVisto) {
      registrarEnHistorial(partidaActual.ronda_actual, logActual);

    }

    // si acaba de caer alguien frenamos aqui para que se vea el gif y el colapso del sprite
    const bajaReciente = detectarYAnimarBajaReciente();

    if (!bajaReciente && !enPausaMuerte) {
      if (partidaActual.estado === 'finalizada') {
        if (!finDePartidaProcesado) {
          finDePartidaProcesado = true;
          await gestionarFinDePartida();

        }
      } else {

        renderizarCombate();
      }
    }
  }
}


// HISTORIAL DESPLEGABLE (CAJÓN DE LOGS)

// guarda hasta 25 mensajes arriba del todo (los mas nuevos primero) y repinta la lista ul
function registrarEnHistorial(ronda, texto) {
  const esTextoValido = texto && (historialLogs.length === 0 || historialLogs[0].texto !== texto);

  if (esTextoValido) {
    let numeroRonda = 1;
    if (ronda) {
      numeroRonda = ronda;
    }

    historialLogs.unshift({ ronda: numeroRonda, texto: texto });

    if (historialLogs.length > 25) {
      historialLogs.pop();
    }

    const ul = document.getElementById('lista-historial-combate');
    if (ul) {
      let htmlLista = '';
      for (let i = 0; i < historialLogs.length; i++) {
        const item = historialLogs[i];
        htmlLista += '<li><b>[R' + item.ronda + ']</b> ' + item.texto + '</li>';
      }
      ul.innerHTML = htmlLista;
    }
  }
}

// abrir y cerrar el desplegable del historial
document.getElementById('btn-toggle-historial').onclick = function () {
  FeedbackRobCo.sonidoClick();
  const drawer = document.getElementById('historial-combate-drawer');
  const btn = document.getElementById('btn-toggle-historial');

  drawer.classList.toggle('hidden');

  if (drawer.classList.contains('hidden')) {

    btn.textContent = '[▲ HISTORIAL]';

  } else {

    btn.textContent = '[▼ HISTORIAL]';
  }
};

document.getElementById('btn-cerrar-historial').onclick = function () {
  FeedbackRobCo.sonidoClick();

  document.getElementById('historial-combate-drawer').classList.add('hidden');
  document.getElementById('btn-toggle-historial').textContent = '[▲ HISTORIAL]';
};

// SECUENCIA DE MUERTE (PAUSA DRAMÁTICA + GIF + EFECTO CRT)

/*
  Comprueba si el aliado o el rival que estaban en pantalla acaban de pasar a debilitado=true.
  Usamos muertesAnimadasIds para no repetir el efecto si llegan varios eventos de realtime seguidos.
  Los 1450ms estan puestos a ojo pa que cuadre con el gif, mejor no tocarlo mucho.

*/

function detectarYAnimarBajaReciente() {

  let huboMuerte = false;

  if (ultimoIdAliado && !muertesAnimadasIds.has(ultimoIdAliado)) {
    const instAliado = combatientesPartida.find((c) => c.id === ultimoIdAliado);
    if (instAliado && instAliado.debilitado) {
      muertesAnimadasIds.add(ultimoIdAliado);
      ejecutarEfectoMuerte('aliado', instAliado);
      huboMuerte = true;
    }

  }

  if (ultimoIdRival && !muertesAnimadasIds.has(ultimoIdRival)) {
    const instRival = combatientesPartida.find((c) => c.id === ultimoIdRival);
    if (instRival && instRival.debilitado) {

      muertesAnimadasIds.add(ultimoIdRival);
      ejecutarEfectoMuerte('rival', instRival);
      huboMuerte = true;

    }
  }

  if (huboMuerte) {
    enPausaMuerte = true;
    document.getElementById('log-combate').textContent = partidaActual.ultimo_log || '';
    ultimoLogVisto = partidaActual.ultimo_log || '';

    setTimeout(async () => {
      enPausaMuerte = false;
      limpiarClasesMuerte();
      if (partidaActual.estado === 'finalizada') {
        if (!finDePartidaProcesado) {
          finDePartidaProcesado = true;
          await gestionarFinDePartida();
        }
      } else {
        renderizarCombate();
      }
    }, 1450);
  }

  return huboMuerte;
}




function ejecutarEfectoMuerte(lado, instanciaMuerta) {

  const murioPorRad = instanciaMuerta.rads_actuales >= 100;
  const imgSprite = document.getElementById(lado + '-sprite');
  const imgGif = document.getElementById('fx-muerte-' + lado);
  const barraHp = document.getElementById(lado + '-hp-bar');
  const barraRad = document.getElementById(lado + '-rad-bar');

  if (barraHp) {
    barraHp.style.width = '0%';

  }

  if (barraRad) {
    barraRad.style.width = instanciaMuerta.rads_actuales + '%';
  }

  if (lado === 'rival') {
    document.getElementById('rival-hp-preview-bar').style.width = '0%';
  }

  let rutaGif = RUTA_GIF_MUERTE_HP;
  let claseMuerte = 'sprite-crt-dead';
  let mensajeFlotante = '¡COMBATIENTE ELIMINADO!';
  let tipoFlotante = 'crit';

  if (murioPorRad) {
    rutaGif = RUTA_GIF_MUERTE_RAD;
    claseMuerte = 'sprite-rad-dead';
    mensajeFlotante = '☢ ¡COLAPSO POR RADIACIÓN!';
    tipoFlotante = 'rad';
  }

  if (imgGif) {
    imgGif.classList.remove('hidden');
    imgGif.src = rutaGif + '?t=' + Date.now();
  }

  if (imgSprite) {
    imgSprite.classList.remove('sprite-hit', 'sprite-crt-dead', 'sprite-rad-dead');
    // el offsetWidth fuerza reflow del navegador para reiniciar la animacion css
    void imgSprite.offsetWidth;
    imgSprite.classList.add(claseMuerte);

  }

  FeedbackRobCo.sonidoMuerte(murioPorRad);
  FeedbackRobCo.mostrarTextoFlotante('floating-' + lado, mensajeFlotante, tipoFlotante);
}
// quita las clases de muerte y limpia los gifs cuando termina el timeout para que el siguiente personaje salga limpio
function limpiarClasesMuerte() {

  const lados = ['aliado', 'rival'];

  lados.forEach((lado) => {

    const imgSprite = document.getElementById(`${lado}-sprite`);
    const imgGif = document.getElementById(`fx-muerte-${lado}`);
    if (imgSprite) imgSprite.classList.remove('sprite-crt-dead', 'sprite-rad-dead');
    if (imgGif) {
      imgGif.classList.add('hidden')
      imgGif.src = '';

    }
  })


}

// RENDERIZADO DE LA ARENA, HUD Y SELECTOR DE DESPLIEGUE

// cuadritos de equipo vivo/muerto en la esquina: [■ ■ □]
const formatearIconosEquipo = (lista) => {

  return '[' + lista.map((e) => (e.debilitado ? '□' : '■')).join(' ') + ']';
};


// sacudida del sprite cuando recibe golpe y temblor de pantalla si entra critico
function animarImpactoSprite(imgElement, fueCritico) {
  if (imgElement) {

    imgElement.classList.remove('sprite-hit');
    void imgElement.offsetWidth;
    imgElement.classList.add('sprite-hit');

    if (fueCritico) {

      const arena = document.getElementById('escenario-batalla');
      if (arena) {

        arena.classList.remove('arena-crit-impact');
        void arena.offsetWidth;
        arena.classList.add('arena-crit-impact');
      }
    }
  }
}





// pasar turno sin gastar AP para ir recargando

document.getElementById('btn-pasar-turno').onclick = async function () {
  if (!enPausaMuerte && partidaActual && partidaActual.turno_actual === miNumeroJugador) {
    FeedbackRobCo.sonidoClick();
    await finalizarTurno('EL OPERADOR PASA TURNO CONCENTRANDO Ae.');
  }
};




/*
  Función gorda que actualiza toda la pantalla: cabecera de ronda/turno,
  si no tengo personaje activo muestra el panel de despliegue, si tengo ambos
  pinta mi HUD, el del rival (o el aviso de ceguera) y activa o esconde el VATS.
*/
function renderizarCombate() {
  // datos de la barra superior (sala, descripcion, ronda y badge de turno)
  document.getElementById('combate-sala').textContent = partidaActual.codigo_sala;

  let descripcionSala = 'DUELO';
  if (partidaActual.descripcion) {
    descripcionSala = partidaActual.descripcion;
  }
  document.getElementById('combate-desc').textContent = descripcionSala;
  document.getElementById('combate-ronda').textContent = partidaActual.ronda_actual;

  const esMiTurno = partidaActual.turno_actual === miNumeroJugador;
  const turnoEl = document.getElementById('combate-turno');

  if (esMiTurno) {
    turnoEl.textContent = 'TU TURNO';

  } else {
    turnoEl.textContent = 'TURNO DEL RIVAL';
  }
  turnoEl.classList.toggle('turn-badge-active', esMiTurno);

  let logActual = '';
  if (partidaActual.ultimo_log) {

    logActual = partidaActual.ultimo_log;
  }
  document.getElementById('log-combate').textContent = logActual;

  // separamos los 6 combatientes de la sala entre los mios y los del rival
  const misPersonajes = [];
  const rivales = [];

  for (let i = 0; i < combatientesPartida.length; i++) {
    const combatiente = combatientesPartida[i];
    if (combatiente.jugador_num === miNumeroJugador) {
      misPersonajes.push(combatiente);
    } else {

      rivales.push(combatiente);
    }
  }

  document.getElementById('aliado-equipo-icons').textContent = formatearIconosEquipo(misPersonajes);
  document.getElementById('rival-equipo-icons').textContent = formatearIconosEquipo(rivales);

  let miActivo = null;
  for (let i = 0; i < misPersonajes.length; i++) {

    if (misPersonajes[i].activo && !misPersonajes[i].debilitado) {
      miActivo = misPersonajes[i];

      break;
    }
  }

  let rivalActivo = null;
  for (let i = 0; i < rivales.length; i++) {

    if (rivales[i].activo && !rivales[i].debilitado) {
      rivalActivo = rivales[i];
      break;


    }
  }

  // si el log trae un fallo nuevo soltamos sonido y texto flotante encima del que esquivo
  if (logActual !== '' && logActual !== ultimoLogVisto) {
    if (logActual.includes('FALLA EL DISPARO')) {

      FeedbackRobCo.sonidoFallo();

      let capaFallo = 'floating-rival';

      if (esMiTurno) {
        capaFallo = 'floating-aliado';
      }
      FeedbackRobCo.mostrarTextoFlotante(capaFallo, '¡FALLO!', 'miss');
    }
    ultimoLogVisto = logActual;
  }

  const panelDespliegue = document.getElementById('panel-despliegue');
  const escenarioBatalla = document.getElementById('escenario-batalla')

  const panelVats = document.getElementById('panel-vats');
  const panelEsperaTurno = document.getElementById('panel-espera-turno')
    // si no tengo nadie en pista (inicio de partida o acaba de morir el mio) saco el selector de equipo
  if (!miActivo) {
    ultimoIdAliado = null;
    panelDespliegue.classList.remove('hidden')
    escenarioBatalla.classList.add('hidden');
    panelVats.classList.add('hidden')
    panelEsperaTurno.classList.remove('hidden');

    renderizarSelectorDespliegue(misPersonajes)
    return  } else {
    panelDespliegue.classList.add('hidden');
    escenarioBatalla.classList.remove('hidden')
  }


  // --- BLOQUE DEL ALIADO (sprite de espaldas + deteccion de daño/cura + barras HUD) ---
  const baseAliado = catalogoPersonajes.find((e) => e.id === miActivo.personaje_id);
  const hpMaxEfectivoAliado = Math.max(1, Math.round(baseAliado.hp_max * (1 - miActivo.rads_actuales / 100)))
  const imgAliado = document.getElementById('aliado-sprite')

  document.getElementById('aliado-nombre').textContent = baseAliado.nombre;

  imgAliado.src = obtenerRutaBack(baseAliado.sprite_front);


  // comparamos con el ultimo estado guardado solo si sigue siendo el mismo personaje en pista
  if (ultimoIdAliado === miActivo.id) {
    if (ultimoHpAliado !== null && miActivo.hp_actual < ultimoHpAliado)
 {
      const diffHp = ultimoHpAliado - miActivo.hp_actual
      const fueCrit = logActual.includes('¡CRÍTICO!');

      animarImpactoSprite(imgAliado, fueCrit)

      FeedbackRobCo.sonidoImpacto(fueCrit);
      FeedbackRobCo.mostrarTextoFlotante(
        'floating-aliado',
        fueCrit ? `¡CRÍTICO! -${diffHp} HP`: `-${diffHp} HP`,
        fueCrit ? 'crit' : 'dmg'
      )

    } else if (ultimoHpAliado !== null && miActivo.hp_actual > ultimoHpAliado) {

      const curado = miActivo.hp_actual - ultimoHpAliado;
      FeedbackRobCo.sonidoGeiger(4)
      FeedbackRobCo.mostrarTextoFlotante('floating-aliado', '+' + curado + ' HP [RAD]', 'dmg');

    }
    if (ultimoRadsAliado !== null && miActivo.rads_actuales > ultimoRadsAliado) {

      const diffRad = miActivo.rads_actuales - ultimoRadsAliado;
      FeedbackRobCo.sonidoGeiger(4);
      FeedbackRobCo.mostrarTextoFlotante('floating-aliado', '+' + diffRad + ' RADS', 'rad')
    
}
  }
  ultimoIdAliado = miActivo.id;
  ultimoHpAliado = miActivo.hp_actual
  ultimoRadsAliado = miActivo.rads_actuales;

  // pintamos barras de HP, RADS, AP y critico del aliado


  document.getElementById('aliado-hp-txt').textContent = miActivo.hp_actual + '/' + hpMaxEfectivoAliado
  document.getElementById('aliado-rads-txt').textContent = miActivo.rads_actuales;
  document.getElementById('aliado-hp-bar').style.width = ((miActivo.hp_actual / baseAliado.hp_max) * 100) + '%';


  document.getElementById('aliado-rad-bar').style.width = `${miActivo.rads_actuales}%`;
  document.getElementById('aliado-ap-txt').textContent = `${miActivo.ap_actual}/${baseAliado.ap_max}`;

  // si esta por debajo del 25% de vida o a partir de 75 rads le ponemos borde de peligro
  const peligroAliado = miActivo.hp_actual <= baseAliado.hp_max * 0.25 || miActivo.rads_actuales >= 75;
  document.getElementById('aliado-hud-box').classList.toggle('danger-state', peligroAliado);

  // si tiene el cuerpo mutilado la regeneracion de AP cae a la mitad
  let regenEfectiva = baseAliado.ap_regen;
  const regenTxtEl = document.getElementById('aliado-apregen-txt');

  if (miActivo.mutilacion_cuerpo) {

    regenEfectiva = Math.max(1, Math.floor(baseAliado.ap_regen * 0.5));
    regenTxtEl.textContent = '+' + regenEfectiva + '/T [-50%]';

    regenTxtEl.classList.add('debuff-num');

  } else {
    regenTxtEl.textContent = '+' + regenEfectiva + '/T';
    regenTxtEl.classList.remove('debuff-num');
  }

  document.getElementById('aliado-crit-txt').textContent = miActivo.barra_critico;
  document.getElementById('aliado-crit-bar').style.width = miActivo.barra_critico + '%';
  document.getElementById('aliado-crit-wrap').classList.toggle('crit-ready', miActivo.barra_critico >= 75);
  document.getElementById('aliado-mutilaciones').textContent = formatearMutilaciones(miActivo);

  document.getElementById('btn-pasar-turno').textContent = 'PASAR TURNO (+' + regenEfectiva + ' AP)';





  // --- BLOQUE DEL RIVAL (espera si no ha desplegado, o sprite frontal + ceguera + HUD) ---
  const imgRival = document.getElementById('rival-sprite')


  if (!rivalActivo && partidaActual.estado === 'bot' && window.BotAleatorio) {
    BotAleatorio.desplegarSiNecesario(partidaActual, combatientesPartida, catalogoPersonajes);
  }

  if (!rivalActivo) {

    ultimoIdRival = null;
    document.getElementById('rival-nombre').textContent = 'ESPERANDO DESPLIEGUE...'
    imgRival.style.visibility = 'hidden';
    document.getElementById('rival-hp-preview-bar').style.width = '0%'
    panelVats.classList.add('hidden');

    panelEsperaTurno.classList.remove('hidden')
    return;

  }


  const baseRival = catalogoPersonajes.find((e) => e.id === rivalActivo.personaje_id)

  if (ultimoIdRival === rivalActivo.id) {

    if (ultimoHpRival !== null && rivalActivo.hp_actual < ultimoHpRival) {

      const diff = ultimoHpRival - rivalActivo.hp_actual;
      const crit = logActual.includes('¡CRÍTICO!')
      // lo dejo inline aqui tambien, luego si eso llamo a animarImpactoSprite
      if (imgRival) {

        imgRival.classList.remove('sprite-hit')
        void imgRival.offsetWidth;
        imgRival.classList.add('sprite-hit')

        if (crit) {
          const arena = document.getElementById('escenario-batalla');
          arena.classList.remove('arena-crit-impact')

          void arena.offsetWidth;
          arena.classList.add('arena-crit-impact')

        }
      }
      FeedbackRobCo.sonidoImpacto(crit);

      FeedbackRobCo.mostrarTextoFlotante('floating-rival', crit ? '¡CRÍTICO! -' + diff + ' HP' : '-' + diff + ' HP', crit ? 'crit' : 'dmg')
    } else if (ultimoHpRival !== null && rivalActivo.hp_actual > ultimoHpRival) {
      
      const curado = rivalActivo.hp_actual - ultimoHpRival;

      FeedbackRobCo.sonidoGeiger(4)
      FeedbackRobCo.mostrarTextoFlotante('floating-rival', `+${curado} HP [RAD]`, 'dmg');
    }


    if (ultimoRadsRival !== null && rivalActivo.rads_actuales > ultimoRadsRival) {

      FeedbackRobCo.sonidoGeiger(4)
      FeedbackRobCo.mostrarTextoFlotante('floating-rival', `+${rivalActivo.rads_actuales - ultimoRadsRival} RADS`, 'rad');
    

    }
  }
  ultimoIdRival = rivalActivo.id
  ultimoHpRival = rivalActivo.hp_actual;
  ultimoRadsRival = rivalActivo.rads_actuales
  // si me han metido critico en la cabeza no veo ni el sprite ni las barras del rival
  const estoyCiego = miActivo.mutilacion_cabeza;

  const msgCiego = document.getElementById('rival-blind-msg')


  if (estoyCiego) {
    // si nos han cegado la cabeza ocultamos el sprite y los datos del enemigo
    document.getElementById('rival-nombre').textContent = '??? [CEGUERA POR CRÍTICO]';
    imgRival.style.visibility = 'hidden';

    document.getElementById('rival-hud-datos').classList.add('hidden');
    msgCiego.classList.remove('hidden');
  } else {

    // la radiacion baja el tope de vida maxima del rival igual que el nuestro
    const hpMaxEffRival = Math.max(1, Math.round(baseRival.hp_max * (1 - rivalActivo.rads_actuales / 100)));
    document.getElementById('rival-nombre').textContent = baseRival.nombre;
    imgRival.style.visibility = 'visible';
    imgRival.src = baseRival.sprite_front;
    document.getElementById('rival-hud-datos').classList.remove('hidden');

    msgCiego.classList.add('hidden');
    document.getElementById('rival-hp-txt').textContent = rivalActivo.hp_actual + '/' + hpMaxEffRival;
    document.getElementById('rival-rads-txt').textContent = rivalActivo.rads_actuales;

    const porcentajeVidaRival = (rivalActivo.hp_actual / baseRival.hp_max) * 100;
    document.getElementById('rival-hp-bar').style.width = porcentajeVidaRival + '%';
    document.getElementById('rival-rad-bar').style.width = rivalActivo.rads_actuales + '%';

    document.getElementById('rival-mutilaciones').textContent = formatearMutilaciones(rivalActivo);

    // avisamos en rojo si le queda menos de un cuarto de vida o va cargado de rads
    const peligroRival = rivalActivo.hp_actual <= baseRival.hp_max * 0.25 || rivalActivo.rads_actuales >= 75;
    document.getElementById('rival-hud-box').classList.toggle('danger-state', peligroRival);
  }


  // --- BLOQUE DE TURNO para mostrar panel VATS o pantalla de espera ---
  const claveTurno = partidaActual.turno_actual + '_' + partidaActual.ronda_actual
  if (esMiTurno) {

    panelVats.classList.remove('hidden');
    panelEsperaTurno.classList.add('hidden')

    // solo suena el pitido de turno y resetea seleccion cuando acaba de llegar nuestro turno
    if (ultimoTurnoVisto !== claveTurno) {
      ultimoTurnoVisto = claveTurno;

      FeedbackRobCo.sonidoTurno()
      limpiarSeleccionVats();

    }

    actualizarPorcentajesCollage(baseAliado, rivalActivo, miActivo.mutilacion_cabeza)
    configurarSliderAP(miActivo);

  } else {
    ultimoTurnoVisto = claveTurno;
    document.getElementById('rival-hp-preview-bar').style.width = '0%';
    panelVats.classList.add('hidden');
    panelEsperaTurno.classList.remove('hidden');

    if (partidaActual.estado === 'bot' && window.BotAleatorio) {
      BotAleatorio.ejecutarTurno(partidaActual, combatientesPartida, catalogoPersonajes, {
        calcularPrecisionZona: calcularPrecisionZona,
        calcularDanoEstimado: calcularDanoEstimado,
        esResplandeciente: esResplandeciente,
        calcularCuraResplandeciente: calcularCuraResplandeciente,
        finalizarTurno: finalizarTurno
      });
    }
  


  

  }
};


// pinta las tarjetas de mis personajes vivos para elegir cual saco al campo
function renderizarSelectorDespliegue(misPersonajes) {

  const contenedor = document.getElementById('lista-equipo-disponible');

  contenedor.innerHTML = ''

  misPersonajes.forEach((instancia) => {

if (!instancia.debilitado) {
    let base = null;
    for (let i = 0; i < catalogoPersonajes.length; i++) {
      if (catalogoPersonajes[i].id === instancia.personaje_id) {
        base = catalogoPersonajes[i];
        break;
      }
    }

    const card = document.createElement('div');
    card.className = 'char-card clearfix';
    card.innerHTML =
      '<img class="pip-hero" src="' + base.sprite_front + '" alt="' + base.nombre + '">' +
      '<h4><b>' + base.nombre + '</b></h4>' +
      '<p>HP: ' + instancia.hp_actual + '/' + base.hp_max + ' | RADS: ' + instancia.rads_actuales + '%</p>' +
      '<p>AP: ' + instancia.ap_actual + '/' + base.ap_max + '</p>';

    card.onclick = async function () {
      FeedbackRobCo.sonidoClick();
      await supabase        .from('partida_personajes')
        .update({ activo: true })
        .eq('id', instancia.id);

      await supabase        .from('partidas')
        .update({ ultimo_log: '¡' + base.nombre + ' ENTRA AL COMBATE!' })
        .eq('id', partidaActual.id);
    };

    contenedor.appendChild(card);
  }
  });
}

// junta en un string todas las extremidades rotas que tenga un combatiente
function formatearMutilaciones(inst) {
  const estados = [];

  if (inst.mutilacion_cabeza) {
    estados.push('[CABEZA: CEGUERA]');
  }
  if (inst.mutilacion_brazos) {
    estados.push('[BRAZOS: -25% DAÑO]');

  }
  if (inst.mutilacion_cuerpo) {
    estados.push('[CUERPO: -REGEN AP]');

  }
  if (inst.mutilacion_piernas) {
    estados.push('[PIERNAS: +20% VATS RIVAL]');

  }

  let textoFinal = 'ESTADO ANATÓMICO: INTACTO';
  if (estados.length > 0) {
    textoFinal = 'DEBUFFS: ' + estados.join(' ');
  }

  return textoFinal;
}


// SISTEMA V.A.T.S., SLIDER DE AP Y PREVIEW DE DAÑO

// calcula el % de acierto segun zona; si el rival tiene piernas rotas regalamos +20% (tope 100)
const calcularPrecisionZona = (baseAtacante, instanciaDefensor, zona) => {
  const mapaPrecision = {
    cabeza: baseAtacante.precision_cabeza,

    cuerpo: baseAtacante.precision_cuerpo,
    brazos: baseAtacante.precision_brazos,

    piernas: baseAtacante.precision_piernas
  }
  let pct = 50;
  if (mapaPrecision[zona]) {
    pct = mapaPrecision[zona];
}
  if (instanciaDefensor.mutilacion_piernas) {
    pct = Math.min(100, pct + 20)

  }

  return pct;
}

// formula de daño segun AP gastados y fuerza del personaje (con penalizacion del 25% por brazos rotos)
function calcularDanoEstimado(apInvertidos, baseAtacante, instAtk) {
  let dano = Math.round(apInvertidos * (2.5 + baseAtacante.fuerza * 0.45));

  if (instAtk.mutilacion_brazos) {
    dano = Math.round(dano * 0.75)

  }

  return dano;

}





// actualiza los porcentajes y etiquetas [MUTILADO] sobre los 4 botones del muñeco VATS
const actualizarPorcentajesCollage = (baseAliado, rivalActivo, ciego) => {
  const mapaMutilado = {

    cabeza: rivalActivo.mutilacion_cabeza,
    cuerpo: rivalActivo.mutilacion_cuerpo,

    brazos: rivalActivo.mutilacion_brazos,

    piernas: rivalActivo.mutilacion_piernas
  }

  ;['cabeza', 'cuerpo', 'brazos', 'piernas'].forEach((zona) => {
    const pct = calcularPrecisionZona(baseAliado, rivalActivo, zona);
    const pctEl = document.getElementById('vats-pct-' + zona)

    if (ciego) {
      pctEl.textContent = '??%';
      pctEl.classList.remove('buff-num')

    } else if (rivalActivo.mutilacion_piernas) {

      pctEl.textContent = `${pct}% (+20)`;
      pctEl.classList.add('buff-num');
    } else {

      pctEl.textContent = pct + '%';

      pctEl.classList.remove('buff-num')
    }

    const tagEl = document.getElementById(`tag-mutil-${zona}`);
    const botonZona = document.querySelector('.vats-zone[data-zona="' + zona + '"]')
    const estaMutilada = !ciego && mapaMutilado[zona]

    if (estaMutilada) {

      tagEl.textContent = '[MUTILADO]';
      botonZona.classList.add('crippled-zone')

    } else {
      tagEl.textContent = ''
      botonZona.classList.remove('crippled-zone');

    }

}); 
};



// ajusta el maximo del slider al AP que te queda ahora mismo y repinta la barra verde
function configurarSliderAP(miActivo) {
  const slider = document.getElementById('slider-ap');

  

  slider.max = Math.max(1, miActivo.ap_actual)
  if (Number(slider.value) > miActivo.ap_actual) {

    slider.value = Math.max(1, miActivo.ap_actual);

  }
  actualizarColorSlider(slider)
  actualizarResumenVats();
}

// truco con linear-gradient para que el input range se rellene de verde Pip-Boy a la izqui
// erda
// truco con linear-gradient para que el input range se rellene de verde Pip-Boy a la izquierda
const actualizarColorSlider = (slider) => {
  const val = Number(slider.value);

  let min = 1;
  if (slider.min) {
    min = Number(slider.min);
  }

  let max = 10;
  if (slider.max) {
    max = Number(slider.max);
  }

  let porcentaje = 0;
  if (max > min) {
    porcentaje = ((val - min) / (max - min)) * 100;
  }

  // rellenamos el fondo del slider en verde hasta el punto actual
  slider.style.background = 'linear-gradient(to right, #00dd00 ' + porcentaje + '%, #1a1a1a ' + porcentaje + '%)';
};

// marca la zona pinchada, cambia la imagen del Vault Boy y refresca los numeros del resumen
function seleccionarZonaVats(zona) {
  FeedbackRobCo.sonidoVatsTarget()

  zonaVatsSeleccionada = zona;

  // 1. Dentro de seleccionarZonaVats(zona):
  document.querySelectorAll('.vats-zone').forEach((z) => {
    z.classList.toggle('active-zone', z.dataset.zona === zona);
  });

  // 2. El evento de clic de los 4 botones:
  document.querySelectorAll('.vats-zone').forEach(function (elem) {
    elem.onclick = function () {
      seleccionarZonaVats(elem.dataset.zona);
    };
  });

  const imgVats = document.getElementById('vats-figure-img');
  if (imgVats) {
    imgVats.style.display = 'block';
    imgVats.src = `${STORAGE_SPRITES_URL}/vats/${zona}.png`;
  }
  document.getElementById('efecto-critico-txt').textContent = INFO_CRITICO_ZONA[zona] || '';
  
  actualizarResumenVats()
}


// deja el VATS en blanco al empezar un turno nuevo
const limpiarSeleccionVats = () => {
  zonaVatsSeleccionada = null;

  document.querySelectorAll('.vats-zone').forEach(function (z) {
    z.classList.remove('active-zone');
  });


  const imgVats = document.getElementById('vats-figure-img');
  if (imgVats) {
    imgVats.style.display = 'block';
    imgVats.src = `${STORAGE_SPRITES_URL}/vats/default.png`;
  }

  document.getElementById('efecto-critico-txt').textContent = 'SELECCIONA EXTREMIDAD'
  actualizarResumenVats();
}


// enganchamos clicks de las 4 zonas y el movimiento del slider de AP
document.querySelectorAll('.vats-zone').forEach(function (elem) {
  elem.onclick = function () {

    seleccionarZonaVats(elem.CDATA_SECTION_NODE.zona);
  };

});

document.getElementById('slider-ap').oninput = function (e) {
  FeedbackRobCo.sonidoClick();
  actualizarColorSlider(e.target);
  actualizarResumenVats();

};

document.getElementById('btn-ejecutar-vats').onclick = async function () {
  if (enPausaMuerte) return;

  if (!zonaVatsSeleccionada) {
    FeedbackRobCo.sonidoFallo();
    document.querySelectorAll('.vats-zone').forEach((z) => {
      z.classList.remove('zone-alert');
      void z.offsetWidth;
      z.classList.add('zone-alert');
    });
    return;
  }

  const miActivo = combatientesPartida.find((e) => e.jugador_num === miNumeroJugador && e.activo && !e.debilitado);
  const rivalActivo = combatientesPartida.find((e) => e.jugador_num !== miNumeroJugador && e.activo && !e.debilitado);
  if (!miActivo || !rivalActivo) return;

  const apGasto = Number(document.getElementById('slider-ap').value);
  if (miActivo.ap_actual < apGasto) {
    alert('NO TIENES SUFICIENTES AP.');
    return;
  }

  const baseAliado = catalogoPersonajes.find((e) => e.id === miActivo.personaje_id);
  const baseRival = catalogoPersonajes.find((e) => e.id === rivalActivo.personaje_id);

  const probAcierto = calcularPrecisionZona(baseAliado, rivalActivo, zonaVatsSeleccionada);
  const acierta = Math.random() * 100 <= probAcierto;

  const nuevoApAliado = miActivo.ap_actual - apGasto;
  let nuevaBarraCritico = miActivo.barra_critico;
  let mensajeLog = '';

  if (acierta) {
    let danoFinal = calcularDanoEstimado(apGasto, baseAliado, miActivo);
    const esCritico = Math.random() * 100 < miActivo.barra_critico;

    const updatesRival = {};
    if (esCritico) {
      danoFinal = Math.round(danoFinal * 1.5);
      nuevaBarraCritico = 0;
      if (zonaVatsSeleccionada === 'cabeza') updatesRival.mutilacion_cabeza = true;
      if (zonaVatsSeleccionada === 'brazos') updatesRival.mutilacion_brazos = true;
      if (zonaVatsSeleccionada === 'cuerpo') updatesRival.mutilacion_cuerpo = true;
      if (zonaVatsSeleccionada === 'piernas') updatesRival.mutilacion_piernas = true;
    } else {
      const carga = Math.round(danoFinal * 0.45 * Number(baseAliado.tasa_carga_critico));
      nuevaBarraCritico = Math.min(100, miActivo.barra_critico + carga);
    }

    const rivalEsRespl = esResplandeciente(baseRival);
    let nuevosRadsRival = 0;
    let nuevoHpRival = 0;
    let curacionRad = 0;

    if (rivalEsRespl) {
      const hpTrasGolpe = Math.max(0, rivalActivo.hp_actual - danoFinal);
      curacionRad = hpTrasGolpe > 0 ? calcularCuraResplandeciente(rivalActivo, baseAliado.ataque_radiacion) : 0;

      nuevoHpRival = Math.min(baseRival.hp_max, hpTrasGolpe + curacionRad);

      nuevosRadsRival = rivalActivo.rads_actuales + (baseAliado.ataque_radiacion > 0 ? 1 : 0);
    
    } else {
      nuevosRadsRival = Math.min(100, rivalActivo.rads_actuales + baseAliado.ataque_radiacion);
      const topeVidaRival = Math.max(1, Math.round(baseRival.hp_max * (1 - nuevosRadsRival / 100)));
      nuevoHpRival = Math.max(0, Math.min(rivalActivo.hp_actual - danoFinal, topeVidaRival));
    }

    const muereRival = nuevoHpRival <= 0 || nuevosRadsRival >= 100;
    updatesRival.hp_actual = nuevoHpRival;
    updatesRival.rads_actuales = nuevosRadsRival;
    if (muereRival) {
      updatesRival.debilitado = true;
      updatesRival.activo = false;
      updatesRival.hp_actual = 0;
    }

    await supabase.from('partida_personajes').update(updatesRival).eq('id', rivalActivo.id);

    const textoRadLog = rivalEsRespl && curacionRad > 0
      ? 'ABSORBE +' + curacionRad + ' HP RAD'
      : '+' + baseAliado.ataque_radiacion + ' RADS';

    mensajeLog = baseAliado.nombre + ' IMPACTA EN ' + zonaVatsSeleccionada.toUpperCase() +
      ' (' + danoFinal + ' DMG, ' + textoRadLog + ')' +
      (esCritico ? ' ¡CRÍTICO!' : '') +
      (muereRival ? ' ¡' + baseRival.nombre + ' CAE!' : '');
  } else {
    mensajeLog = baseAliado.nombre + ' FALLA EL DISPARO V.A.T.S. A ' + zonaVatsSeleccionada.toUpperCase() + '.';
  }

  await supabase
    .from('partida_personajes')
    .update({ ap_actual: nuevoApAliado, barra_critico: nuevaBarraCritico })
    .eq('id', miActivo.id);

  await finalizarTurno(mensajeLog);
};

/*
  Calcula en vivo lo que vas a gastar y el daño aproximado antes de pulsar disparar.
  También pinta la barrita parpadeante de preview sobre la vida del rival (salvo si estas ciego).

*/
const actualizarResumenVats = () => {
  if (partidaActual) {
    const miActivo = combatientesPartida.find((e) => e.jugador_num === miNumeroJugador && e.activo && !e.debilitado);
    const rivalActivo = combatientesPartida.find((e) => e.jugador_num !== miNumeroJugador && e.activo && !e.debilitado);
    const previewBar = document.getElementById('rival-hp-preview-bar');

    if (miActivo) {

      document.getElementById('critico-vats-txt').textContent = miActivo.barra_critico + '%';
    }

    // si todavia no ha elegido extremidad ponemos todo a ceros/guiones
    if (!zonaVatsSeleccionada || !miActivo || !rivalActivo) {

      document.getElementById('zona-seleccionada-txt').textContent = 'NINGUNO';
      document.getElementById('acierto-calculado-txt').textContent = '--%';

      document.getElementById('ap-bloques-txt').textContent = '[■]';
      document.getElementById('ap-gasto-txt').textContent = '0';

      const danoEl = document.getElementById('dano-estimado-txt');
      danoEl.textContent = '0';
      danoEl.classList.remove('debuff-num');


      document.getElementById('rad-estimado-txt').textContent = '0';

      if (previewBar) {

        previewBar.style.width = '0%';
      }
    } else {

      const baseAliado = catalogoPersonajes.find((e) => e.id === miActivo.personaje_id);
      const baseRival = catalogoPersonajes.find((e) => e.id === rivalActivo.personaje_id);
      const apGasto = Number(document.getElementById('slider-ap').value);
      const pct = calcularPrecisionZona(baseAliado, rivalActivo, zonaVatsSeleccionada);
      const dano = calcularDanoEstimado(apGasto, baseAliado, miActivo);


      const llenos = '■'.repeat(apGasto);
      const vacios = '□'.repeat(Math.max(0, miActivo.ap_actual - apGasto));

      document.getElementById('zona-seleccionada-txt').textContent = zonaVatsSeleccionada.toUpperCase();


      if (miActivo.mutilacion_cabeza) {

        document.getElementById('acierto-calculado-txt').textContent = '??%';
      } else {

        document.getElementById('acierto-calculado-txt').textContent = pct + '%';
      }

      document.getElementById('ap-bloques-txt').textContent = '[' + llenos + vacios + ']';
      document.getElementById('ap-gasto-txt').textContent = apGasto;

      // aviso en ambar si llevamos debuff de brazos
      const danoTxtEl = document.getElementById('dano-estimado-txt');
      if (miActivo.mutilacion_brazos) {

        danoTxtEl.textContent = dano + ' (-25%)';
        danoTxtEl.classList.add('debuff-num');
      } else {

        danoTxtEl.textContent = '' + dano;
        danoTxtEl.classList.remove('debuff-num');
      }

      document.getElementById('rad-estimado-txt').textContent = baseAliado.ataque_radiacion;

      // si el rival es resplandeciente y nuestro ataque mete rads avisamos de que le vamos a curar
      const rivalEsRespl = esResplandeciente(baseRival);
      const radTxtEl = document.getElementById('rad-estimado-txt');

      if (rivalEsRespl && baseAliado.ataque_radiacion > 0) {

        radTxtEl.textContent = baseAliado.ataque_radiacion + ' (CURA RIVAL)';
        radTxtEl.classList.add('debuff-num');
      } else {

        radTxtEl.textContent = '' + baseAliado.ataque_radiacion;
        radTxtEl.classList.remove('debuff-num');
      }

      // simulamos la vida final del rival para calcular cuanto porcentaje de la barra actual se va a comer el tiro
      if (previewBar && !miActivo.mutilacion_cabeza && rivalActivo.hp_actual > 0) {
        let hpFinalEst = 0;

        if (rivalEsRespl) {

          const hpTrasGolpe = Math.max(0, rivalActivo.hp_actual - dano);
          if (hpTrasGolpe > 0) {
            hpFinalEst = Math.min(baseRival.hp_max, hpTrasGolpe + calcularCuraResplandeciente(rivalActivo, baseAliado.ataque_radiacion));


          } else {

            hpFinalEst = 0;
          }
        } else {
          const nuevosRadsEst = Math.min(100, rivalActivo.rads_actuales + baseAliado.ataque_radiacion);
          let topeVidaEst = 0;

          if (nuevosRadsEst < 100) {

            topeVidaEst = Math.max(1, Math.round(baseRival.hp_max * (1 - nuevosRadsEst / 100)));
          }
          hpFinalEst = Math.max(0, Math.min(rivalActivo.hp_actual - dano, topeVidaEst));
        }

        const vidaPerdida = Math.max(0, rivalActivo.hp_actual - hpFinalEst);
        const pctPerdido = Math.min(100, (vidaPerdida / rivalActivo.hp_actual) * 100);
        previewBar.style.width = pctPerdido + '%';

      }
    }
  }
}



// CAMBIO DE TURNO, RADIACIÓN AMBIENTAL Y MODAL DE VICTORIA

/*
  Revisa si algun jugador se quedo sin equipo vivo para cerrar la partida.
  Si seguimos vivos: cuando cierra el jugador 2 sube la ronda y mete +2 RADS de ambiente
  a los activos (o +2 HP si es resplandeciente) ademas de regenerar Ae.
  Nota: si palman los dos a la vez por rads al cambiar de ronda no lo he probado, ya veremos.
*/

async function finalizarTurno(mensajeLog, jugadorActuante) {
  let quienActua = miNumeroJugador;
  if (jugadorActuante) {
    quienActua = jugadorActuante;
  }

  const { data: estadoActualizado } = await supabase
    .from('partida_personajes')

    .select('*')
    .eq('partida_id', partidaActual.id);

  const vivosJ1 = estadoActualizado.filter((e) => e.jugador_num === 1 && !e.debilitado).length;

  const vivosJ2 = estadoActualizado.filter((e) => e.jugador_num === 2 && !e.debilitado).length;

  const alguienSinEquipo = vivosJ1 === 0 || vivosJ2 === 0;

  if (alguienSinEquipo) {
    let ganador = 1;
    if (vivosJ1 === 0) {
      ganador = 2;
    }

    await supabase
      .from('partidas')
      .update({ estado: 'finalizada', ganador: ganador, ultimo_log: mensajeLog })
      .eq('id', partidaActual.id);

    partidaActual.estado = 'finalizada';
    partidaActual.ganador = ganador;
    partidaActual.ultimo_log = mensajeLog;


    await sincronizarEstadoCombate();

  } else {
    let siguienteTurno = 1;
    if (quienActua === 1) {
      siguienteTurno = 2;


    }


    const pasaNuevaRonda = quienActua === 2;
    let nuevaRonda = partidaActual.ronda_actual;
    if (pasaNuevaRonda) {
      nuevaRonda = partidaActual.ronda_actual + 1;

    }



    if (pasaNuevaRonda) {
      const activos = estadoActualizado.filter((e) => e.activo && !e.debilitado);

      for (const c of activos) {
        const base = catalogoPersonajes.find((e) => e.id === c.personaje_id);

        let regen = base.ap_regen;
        if (c.mutilacion_cuerpo) {
          regen = Math.max(1, Math.floor(base.ap_regen * 0.5));


        }

        if (esResplandeciente(base)) {

          const curaAmb = calcularCuraResplandeciente(c, 2);


          await supabase.from('partida_personajes').update({
            ap_actual: Math.min(base.ap_max, c.ap_actual + regen),
            rads_actuales: c.rads_actuales + 1,
            hp_actual: Math.min(base.hp_max, c.hp_actual + curaAmb)
          }).eq('id', c.id);
        
        } else {

          const nuevosRads = Math.min(100, c.rads_actuales + 2);

          const hpMaxRad = Math.max(1, Math.round(base.hp_max * (1 - nuevosRads / 100)));



          const nuevoHp = Math.min(c.hp_actual, hpMaxRad);


          const muerePorRad = nuevosRads >= 100 || nuevoHp <= 0;

          let hpFinalRonda = nuevoHp;
          if (muerePorRad) {
            hpFinalRonda = 0;
          }

          await supabase
            .from('partida_personajes')
            .update({
              ap_actual: Math.min(base.ap_max, c.ap_actual + regen),
              rads_actuales: nuevosRads,
              hp_actual: hpFinalRonda,
              debilitado: muerePorRad,
              activo: !muerePorRad
            })
            .eq('id', c.id);
        }
      }

    } else {
      const activoRival = estadoActualizado.find((e) => e.jugador_num === siguienteTurno && e.activo && !e.debilitado);

      if (activoRival) {


        const base = catalogoPersonajes.find((e) => e.id === activoRival.personaje_id);

        let regen = base.ap_regen;


        if (activoRival.mutilacion_cuerpo) {
          regen = Math.max(1, Math.floor(base.ap_regen * 0.5));
        }



        await supabase
          .from('partida_personajes')
          .update({ ap_actual: Math.min(base.ap_max, activoRival.ap_actual + regen) })
          .eq('id', activoRival.id);
      }
    }



    await supabase
      .from('partidas')
      .update({
        turno_actual: siguienteTurno,
        ronda_actual: nuevaRonda,
        ultimo_log: mensajeLog
      })
      .eq('id', partidaActual.id);
  }
}


/*
  Cierra la suscripcion realtime. Si perdi me manda al cuartel con alert;
  si gane busca que personajes de los 12 todavia no tengo y abre el modal para elegir 1.
*/
async function gestionarFinDePartida() {
  if (canalRealtime) {
    supabase.removeChannel(canalRealtime);

  }


  const ganeYo = partidaActual.ganador === miNumeroJugador;
  const esContraBot = partidaActual.jugador_2_nombre === 'BOT_ROBCO' ||
    (partidaActual.codigo_sala && partidaActual.codigo_sala.startsWith('BOT-'));

  if (!ganeYo) {
    FeedbackRobCo.sonidoFallo();
    alert(esContraBot ? 'DERROTA. EL BOT HA ELIMINADO A TU EQUIPO.' : 'DERROTA. TUS 3 COMBATIENTES HAN CAÍDO EN EL YERMO.');
    window.location.href = 'index.html';
  } else if (esContraBot) {
    FeedbackRobCo.sonidoVictoria();
    alert('¡VICTORIA CONTRA EL BOT! (MODO PRÁCTICA: SIN DESBLOQUEO DE PERSONAJES).');
    window.location.href = 'index.html';
  } else {

    FeedbackRobCo.sonidoVictoria();

    const resMis = await supabase      .from('mis_personajes')
      .select('personaje_id')
      .eq('usuario_id', usuario.id);

    let datosMisPersonajes = [];

    if (resMis.data) {

      datosMisPersonajes = resMis.data;
    }

    const idsPoseidos = datosMisPersonajes.map((f) => f.personaje_id);
    const personajesNoPoseidos = catalogoPersonajes.filter((e) => !idsPoseidos.includes(e.id));

    if (personajesNoPoseidos.length === 0) {

      alert('¡VICTORIA TOTAL! YA TIENES LOS 12 COMBATIENTES DEL YERMO DESBLOQUEADOS.');
      window.location.href = 'index.html';

    } else {

      // pintamos las tarjetas desbloqueables dentro del modal y al click se guarda en BD
      const modal = document.getElementById('modal-desbloqueo');
      const grid = document.getElementById('grid-desbloqueables');
      grid.innerHTML = '';

      personajesNoPoseidos.forEach((e) => {

        const card = document.createElement('div');
        card.className = 'char-card clearfix';
        card.innerHTML =
          '<img class="pip-hero" src="' + e.sprite_front + '" alt="' + e.nombre + '">' +
          '<h4><b>' + e.nombre + '</b></h4>' +
          '<div class="char-stats">' +
            '<p>HP: ' + e.hp_max + ' | AP: ' + e.ap_max + ' (+' + e.ap_regen + '/T)</p>' +
            '<p>FUERZA: ' + e.fuerza + ' | RAD ATK: ' + e.ataque_radiacion + '</p>' +
            '<p>VATS C/T/B/P: ' + e.precision_cabeza + '/' + e.precision_cuerpo + '/' + e.precision_brazos + '/' + e.precision_piernas + '%</p>' +
          '</div>';


        card.onclick = async function () {

          FeedbackRobCo.sonidoVictoria();
          await supabase.from('mis_personajes').insert({
            usuario_id: usuario.id,
            personaje_id: e.id          });
          window.location.href = 'index.html';
        };

        grid.appendChild(card);

      });

      modal.classList.remove('hidden');

    }
  }
}

// lanzamos todo al cargar la pagina
iniciarCombate()

