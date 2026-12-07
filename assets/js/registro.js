// creación de la cuenta del usuario, aquí además seleccionara  asus 3 personajes iniciales

let catalogoCompleto = [];
let seleccionInicialIds = []

let usuarioActual = null;

const estadoRegistro = document.getElementById('estado-registro')


const vistaFormulario = document.getElementById("vista-formulario-registro");

const vistaReclutamiento = document.getElementById('vista-reclutamiento-inicial');
const gridInicial = document.getElementById('grid-inicial')

const contadorInicial = document.getElementById("contador-inicial");

// si alguien cerro la pestaña antes de elegir sus 3 personajes lo metemos directo al paso 2
async function comprobarRegistroPendiente() {

  const sesionPrevia = SesionRobCo.obtenerUsuario();

  if (sesionPrevia) {

    const resPendiente = await supabase
      .from('mis_personajes')
      .select('personaje_id')
      .eq('usuario_id', sesionPrevia.id);

    const filas = resPendiente.data;

    if (filas && filas.length < 3) {

      usuarioActual = sesionPrevia;
      await mostrarSelectorInicial(sesionPrevia);

    }
  }
}
document.getElementById('btn-registro').onclick = async function () {

  //FeedbackRobCo.sonidoClick();
  const username = document.getElementById('reg-username').value.trim();
  const correo = document.getElementById('reg-email').value.trim().toLowerCase();
  const pass = document.getElementById('reg-pass').value.trim();

  if (!username || !correo || !pass) {
    estadoRegistro.textContent = 'ERROR: COMPLETA USUARIO, CORREO Y CONTRASEÑA.';
    //FeedbackRobCo.sonidoFallo();


  } else {

    estadoRegistro.innerHTML = 'REGISTRANDO OPERADOR EN TERMINAL ROBCO...<span>_</span>';

    const { data: nuevoUsr, error } = await supabase
      .from('usuarios')
      .insert({ username, email: correo, password: pass })
      .select()
      .single();

    if (error) {
      estadoRegistro.textContent = 'ERROR: EL NOMBRE DE USUARIO O CORREO YA ESTÁ EN USO.';
      //FeedbackRobCo.sonidoFallo();

    } else {

      SesionRobCo.guardarUsuario(nuevoUsr);
      usuarioActual = nuevoUsr;
      await mostrarSelectorInicial(nuevoUsr);

    }
  }
};

async function mostrarSelectorInicial(usr) {
  const consultaCatalogo = await supabase    .from("personajes")
    .select("*")
    .order("id", { ascending: true });

  if (consultaCatalogo.error) {
    estadoRegistro.textContent = 'ERROR CARGANDO CATÁLOGO: ' + consultaCatalogo.error.message;
  
  } else {

    catalogoCompleto = consultaCatalogo.data || [];
    estadoRegistro.innerHTML = 'OPERADOR <b>' + usr.username + '</b> REGISTRADO — SELECCIONA TUS 3 COMBATIENTES INICIALES<span>_</span>';
    vistaFormulario.classList.add('hidden');
    vistaReclutamiento.classList.remove('hidden');
    renderizarGridInicial();

  }
}

const renderizarGridInicial = () => {
  gridInicial.innerHTML = ''

  catalogoCompleto.forEach((p) => {

    const marcado = seleccionInicialIds.includes(p.id);
    const tarjeta = document.createElement('div')
    tarjeta.className = "char-card clearfix " + (marcado ? 'selected' : '')
    tarjeta.innerHTML = `
      <img class="pip-hero" src="${p.sprite_front}" alt="${p.nombre}">
      <h4><b>${p.nombre}</b></h4>
      <div class="char-stats">
        <p>HP: ${p.hp_max} | AP: ${p.ap_max} (+${p.ap_regen}/T)</p>
        <p>FUERZA: ${p.fuerza} | RAD ATK: ${p.ataque_radiacion}</p>
        <p>VATS C/T/B/P: ${p.precision_cabeza}/${p.precision_cuerpo}/${p.precision_brazos}/${p.precision_piernas}%</p>
      </div>
    `;

    tarjeta.onclick = function () {
      //FeedbackRobCo.sonidoClick();
      const posicion = seleccionInicialIds.indexOf(p.id);

      if (posicion !== -1) {
        seleccionInicialIds.splice(posicion, 1);

      } else {

        if (seleccionInicialIds.length < 3) {
          seleccionInicialIds.push(p.id);
        }
      }

      renderizarGridInicial();
    };

    gridInicial.appendChild(tarjeta);
  });

  contadorInicial.textContent = seleccionInicialIds.length + '/3';
}

document.getElementById('btn-confirmar-iniciales').onclick = async function () {
  if (seleccionInicialIds.length !== 3) {
    //FeedbackRobCo.sonidoFallo();
    alert('DEBES ELEGIR EXACTAMENTE 3 PERSONAJES INICIALES.');

  } else {

    // borro todo lo suyo primero por si quedo algo a medias, un poco bestia pero evita duplicados
    await supabase.from('mis_personajes').delete().eq('usuario_id', usuarioActual.id);


    const filasAInsertar = [];
    for (let i = 0; i < seleccionInicialIds.length; i++) {
      filasAInsertar.push({
        usuario_id: usuarioActual.id,
        personaje_id: seleccionInicialIds[i]
      });
    }


    const { error } = await supabase.from('mis_personajes').insert(filasAInsertar);

    if (error) {
      alert('ERROR GUARDANDO PERSONAJES INICIALES: ' + error.message);
    
    } else {
      //FeedbackRobCo.sonidoVictoria();
      window.location.href = 'index.html';

    }
  }
};

comprobarRegistroPendiente();