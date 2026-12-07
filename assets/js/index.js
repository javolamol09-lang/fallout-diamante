/* cuartel: personajes desbloqueados, seleccion de 3 y tabla de salas en tiempo real */

let usuario = SesionRobCo.obtenerUsuario();
if (!usuario) {

  FeedbackRobCo.cambiarVentana('inicio.html');
}


let misPersonajesCatalogo = [];
let seleccionadosIds = []
let partidaEnEspera = null;
let canalLobby = null

const txtUsername = document.getElementById('txt-username');
const txtTotalDesbloqueados = document.getElementById("txt-total-desbloqueados")

const estadoConexion = document.getElementById('estado-conexion');
const gridMisPersonajes = document.getElementById('grid-mis-personajes')
const contadorSeleccion = document.getElementById("contador-seleccion");
const tbodyPartidas = document.getElementById('tbody-partidas-disponibles')

const vistaIndex = document.getElementById('vista-index');
const vistaEspera = document.getElementById('vista-espera')

async function iniciarCuartel() {
  if (!usuario) return; //ANTES ME DABA UN BUCLE INFINITO EN GITHUB


  txtUsername.textContent = usuario.username;



  const consultaDesbloqueados = await supabase
    .from('mis_personajes')
    .select('personaje_id')
    .eq('usuario_id', usuario.id);

  if (consultaDesbloqueados.error) {
    estadoConexion.textContent = 'ERROR CARGANDO MIS PERSONAJES: ' + consultaDesbloqueados.error.message;
  } else {
    const desbloqueados = consultaDesbloqueados.data;

    if (!desbloqueados || desbloqueados.length < 3) {
      FeedbackRobCo.cambiarVentana('inicio.html');
    } else {
    const desbloqueados = consultaDesbloqueados.data;

    if (!desbloqueados || desbloqueados.length < 3) {
      FeedbackRobCo.cambiarVentana('index.html');
    } else {
      const ids = desbloqueados.map((d) => d.personaje_id);
      txtTotalDesbloqueados.textContent = ids.length + '/12'

      const { data: personajesData } = await supabase
    .from('personajes')
        .select('*')
        .in('id', ids)
        .order('id', { ascending: true });

      misPersonajesCatalogo = personajesData || []

      const soloTieneTres = misPersonajesCatalogo.length === 3;
      if (soloTieneTres) {
        seleccionadosIds = misPersonajesCatalogo.map((p) => p.id)
      }

      estadoConexion.innerHTML = 'CUARTEL OPERATIVO — SELECCIONA 3 COMBATIENTES Y ENLAZA PARTIDA<span>_</span>';
      renderizarMisPersonajes()
      await cargarPartidasDisponibles();
      suscribirTablaPartidas()
    }
  }
}

const renderizarMisPersonajes = () => {
  gridMisPersonajes.innerHTML = '';

  misPersonajesCatalogo.forEach((p) => {
    const estaSeleccionado = seleccionadosIds.includes(p.id)
    const card = document.createElement("div");
    card.className = `char-card clearfix ${estaSeleccionado ? 'selected' : ''}`
    card.innerHTML = `
      <img class="pip-hero" src="${p.sprite_front}" alt="${p.nombre}">
      <h4><b>${p.nombre}</b></h4>
      <div class="char-stats">
        <p>HP: ${p.hp_max} | AP: ${p.ap_max} (+${p.ap_regen}/T)</p>
        <p>FUERZA: ${p.fuerza} | RAD ATK: ${p.ataque_radiacion}</p>
        <p>VATS C/T/B/P: ${p.precision_cabeza}/${p.precision_cuerpo}/${p.precision_brazos}/${p.precision_piernas}%</p>
      </div>
    `;

    card.onclick = function () {
    FeedbackRobCo.sonidoClick();
    const posicion = seleccionadosIds.indexOf(p.id);

    if (posicion !== -1) {
      seleccionadosIds.splice(posicion, 1);
    } else {
      if (seleccionadosIds.length < 3) {
        seleccionadosIds.push(p.id);
      }
    }

    renderizarMisPersonajes();
  };

    gridMisPersonajes.appendChild(card)
  });

  contadorSeleccion.textContent = `${seleccionadosIds.length}/3`;
};
// partidas en espera
async function cargarPartidasDisponibles() {
  const { data: salas } = await supabase.from('partidas')
    .select('*')
    .eq('estado', 'esperando')
    .order('created_at', { ascending: false })

  tbodyPartidas.innerHTML = ""

  if (!salas || salas.length === 0) {
    tbodyPartidas.innerHTML = '<tr><td colspan="4">NO HAY PARTIDAS EN ESPERA. ¡CREA UNA NUEVA!</td></tr>';
    return  }

  salas.forEach((sala) => {
    const tr = document.createElement('tr');
    const desc = sala.descripcion || 'SIN DESCRIPCIÓN'
    tr.innerHTML =
      '<td><b>' + sala.codigo_sala + '</b></td>' +
      '<td>' + sala.jugador_1_nombre + '</td>' +
      '<td>' + desc + '</td>' +
      '<td><a class="button btn-small" data-codigo="' + sala.codigo_sala + '">UNIRSE</a></td>';


    tr.querySelector('a').onclick = function () {
      unirseAPartidaPorCodigo(sala.codigo_sala);
    };
    tbodyPartidas.appendChild(tr);
  })
};

// recargo toda la tabla en cada evento de realtime, evitando filtrar cambios
function suscribirTablaPartidas() {
  if (canalLobby) {
    supabase.removeChannel(canalLobby);
  }

  const configuracionCambios = {
    event: '*',
    schema: 'public',
    table: 'partidas'

  };

  canalLobby = supabase
    .channel('lobby_partidas')
    .on('postgres_changes', configuracionCambios, async function (payload) {
      await cargarPartidasDisponibles();

      const salaActualizada = payload.new;
      const esMiSala = partidaEnEspera && salaActualizada && salaActualizada.id === partidaEnEspera.id;

      if (esMiSala && salaActualizada.estado === 'en_curso') {
        FeedbackRobCo.sonidoVatsTarget();
        SesionRobCo.guardarPartidaActiva(partidaEnEspera.id, 1);
        FeedbackRobCo.cambiarVentana('partida_actual.html');
      }
    })
    .subscribe();


}

document.getElementById('btn-crear-partida').onclick = async function () {

  FeedbackRobCo.sonidoClick();

  if (seleccionadosIds.length !== 3) {
    alert('DEBES SELECCIONAR EXACTAMENTE 3 DE TUS PERSONAJES.');
  } else {

    const descripcion = document.getElementById('input-descripcion').value;

    const codigo = Math.random().toString(36).substring(2, 8).toUpperCase();

    const { data: nuevaPartida, error } = await supabase
      .from('partidas')
      .insert({
        codigo_sala: codigo,
        descripcion: descripcion,
        estado: 'esperando',
        jugador_1_id: usuario.id,
        jugador_1_nombre: usuario.username,
        turno_actual: 1,
        ronda_actual: 1,
        ultimo_log: usuario.username + ' HA ABIERTO LA SALA.'
      })
      .select()
      .single();

    if (error) {

      alert('ERROR AL CREAR PARTIDA: ' + error.message);

    } else {

      await insertarEquipoEnPartida(nuevaPartida.id, 1);
      partidaEnEspera = nuevaPartida;


      document.getElementById('texto-codigo-sala').textContent = codigo;
      document.getElementById('texto-desc-sala').textContent = descripcion;
      vistaIndex.classList.add('hidden');
      vistaEspera.classList.remove('hidden');
    }
  }
};



document.getElementById('btn-contra-bot').onclick = async function () {
  FeedbackRobCo.sonidoClick();
  if (seleccionadosIds.length !== 3) {
    alert('DEBES SELECCIONAR EXACTAMENTE 3 DE TUS PERSONAJES.');
    return;
  }

  const { data: todosPersonajes, error: errCat } = await supabase
    .from('personajes')
    .select('*');

  if (errCat || !todosPersonajes || todosPersonajes.length < 3) {
    alert('ERROR AL CARGAR CATÁLOGO PARA EL BOT.');
    return;
  }

  const equipoBot = BotAleatorio.generarEquipoAleatorio(todosPersonajes);
  const codigo = 'BOT-' + Math.random().toString(36).substring(2, 4).toUpperCase();

  const { data: partidaBot, error } = await supabase
    .from('partidas')
    .insert({
      codigo_sala: codigo,
      descripcion: 'COMBATE CONTRA BOT',
      estado: 'bot',
      jugador_1_id: usuario.id,
      jugador_1_nombre: usuario.username,
      jugador_2_id: null,
      jugador_2_nombre: 'BOT_ROBCO',
      turno_actual: 1,
      ronda_actual: 1,
      ultimo_log: 'COMBATE INICIADO: ' + usuario.username + ' CONTRA BOT.'
    })
    .select()
    .single();

  if (error) {
    alert('ERROR AL CREAR PARTIDA CONTRA BOT: ' + error.message);
    return;
  }

  // Tu equipo (jugador 1)
  await insertarEquipoEnPartida(partidaBot.id, 1);

  // Equipo aleatorio del bot (jugador 2)
  const filasBot = equipoBot.map(function (base, index) {
    return {
      partida_id: partidaBot.id,
      jugador_num: 2,
      personaje_id: base.id,
      posicion_equipo: index + 1,
      activo: false,
      debilitado: false,
      hp_actual: base.hp_max,
      ap_actual: base.ap_max,
      barra_critico: 0,
      rads_actuales: 0
    };
  });

  await supabase.from('partida_personajes').insert(filasBot);

  SesionRobCo.guardarPartidaActiva(partidaBot.id, 1);
  FeedbackRobCo.cambiarVentana('partida_actual.html');
};






document.getElementById('btn-unirse-codigo').onclick = async function () {
  const codigo = document.getElementById('input-codigo').value.trim().toUpperCase();

  if (!codigo) {
    alert('INTRODUCE UN CÓDIGO DE SALA.');
  } else {
    await unirseAPartidaPorCodigo(codigo);
  }
};


async function unirseAPartidaPorCodigo(codigo) {
  FeedbackRobCo.sonidoClick();

  if (seleccionadosIds.length !== 3) {

    alert('DEBES SELECCIONAR 3 PERSONAJES EN TU CUARTEL ANTES DE UNIRTE.');
  } else {


    const resSala = await supabase
      .from('partidas')
      .select('*')
      .eq('codigo_sala', codigo)
      .eq('estado', 'esperando')
      .single();

    if (resSala.error || !resSala.data) {

      alert('LA SALA YA NO ESTÁ DISPONIBLE O NO EXISTE.');
      await cargarPartidasDisponibles();

    } else {

      const sala = resSala.data;
      await insertarEquipoEnPartida(sala.id, 2);


      const { error: errUpdate } = await supabase
        .from('partidas')
        .update({
          jugador_2_id: usuario.id,
          jugador_2_nombre: usuario.username,
          estado: 'en_curso',
          ultimo_log: '¡' + usuario.username + ' SE HA UNIDO! ELEGID VUESTRO PRIMER COMBATIENTE.'
        })
        .eq('id', sala.id);

      if (errUpdate) {

        alert('ERROR AL UNIRSE: ' + errUpdate.message);

      } else {

        SesionRobCo.guardarPartidaActiva(sala.id, 2);
        FeedbackRobCo.cambiarVentana('partida_actual.html');
      }
    }
  }
}

async function insertarEquipoEnPartida(partidaId, jugadorNum) {
  const filas = [];

  for (let i = 0; i < seleccionadosIds.length; i++) {

    const idPersonaje = seleccionadosIds[i];
    const base = misPersonajesCatalogo.find((p) => p.id === idPersonaje);


    filas.push({
      partida_id: partidaId,
      jugador_num: jugadorNum,
      personaje_id: base.id,
      posicion_equipo: i + 1,
      activo: false,
      debilitado: false,
      hp_actual: base.hp_max,
      ap_actual: base.ap_max,
      barra_critico: 0,
      rads_actuales: 0
    });
  }

  await supabase.from('partida_personajes').insert(filas);

}

document.getElementById('btn-cancelar-sala').onclick = async function () {
  if (partidaEnEspera) {

    await supabase.from('partidas').delete().eq('id', partidaEnEspera.id);
    partidaEnEspera = null;

  }

  vistaEspera.classList.add('hidden');

  vistaIndex.classList.remove('hidden');

  await cargarPartidasDisponibles();

};

document.getElementById('btn-refrescar-partidas').onclick = cargarPartidasDisponibles;

document.getElementById('btn-logout').onclick = function () {
  SesionRobCo.cerrarSesion();
};

}


iniciarCuartel();