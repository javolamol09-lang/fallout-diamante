/* IA de combate 100% aleatoria: elige equipo, orden de salida, zona y AP al azar */

window.BotAleatorio = (function () {
  let botDesplegando = false;
  let botAtacando = false;
  let ultimoTurnoEjecutado = '';

  // baraja una lista a mano  para sacar equipo aleatorio
  function mezclar(lista) {

    const copia = [...lista];
    for (let i = copia.length - 1; i > 0; i--) {


      const j = Math.floor(Math.random() * (i + 1))
      const temp = copia[i];
      copia[i] = copia[j];
      copia[j] = temp;
    }
    return copia;
  }

  return {
    // 1. pilla 3 personajes al azar del catalogo
    generarEquipoAleatorio: function (catalogoCompleto) {
      const barajados = mezclar(catalogoCompleto);
      return barajados.slice(0, 3);
    },

    // 2. saca a pista a uno de sus personajes vivos al azar cuando le toca
    desplegarSiNecesario: async function (partida, combatientes, catalogo) {


      if (!botDesplegando && partida.estado === 'bot') {

        const equipoBot = combatientes.filter((c) => c.jugador_num === 2);
        const botActivo = equipoBot.find((c) => c.activo && !c.debilitado);

        // solo sacamos suplente si no hay ninguno activo en la arena
        if (!botActivo) {
          const vivos = equipoBot.filter((c) => !c.debilitado);

          if (vivos.length > 0) {
            botDesplegando = true;
            const elegido = vivos[Math.floor(Math.random() * vivos.length)];

            const baseBot = catalogo.find((p) => p.id === elegido.personaje_id);


            setTimeout(async function () {


              try {
                await supabase
                  .from('partida_personajes')
                  .update({ activo: true })
                  .eq('id', elegido.id);



                await supabase
                  .from('partidas')
                  .update({ ultimo_log: '[BOT] DESPLIEGA A ' + baseBot.nombre + ' EN LA ARENA.' })
                  .eq('id', partida.id);
              } finally {
                botDesplegando = false;
              }

            }, 650);

          }
        }
      }
    },

    // 3. elige extremidad y gasto de AP totalmente al azar
    ejecutarTurno: async function (partida, combatientes, catalogo, helpers) {

      if (!botAtacando && partida.estado === 'bot' && partida.turno_actual === 2) {

        const marcaTurno = partida.ronda_actual + '_' + partida.turno_actual;


        // evitamos que el bot dispare dos veces si llega otro evento realtime


        if (ultimoTurnoEjecutado !== marcaTurno) {

          const miActivo = combatientes.find((c) => c.jugador_num === 1 && c.activo && !c.debilitado);


          const botActivo = combatientes.find((c) => c.jugador_num === 2 && c.activo && !c.debilitado);

          if (miActivo && botActivo) {
            botAtacando = true;
            ultimoTurnoEjecutado = marcaTurno;

            setTimeout(async function () {
              try {


                const baseBot = catalogo.find((p) => p.id === botActivo.personaje_id);
                const baseJugador = catalogo.find((p) => p.id === miActivo.personaje_id);

                // si se ha quedado seco de AP pasa turno directamente
                if (botActivo.ap_actual < 1) {
                  await helpers.finalizarTurno('[BOT] PASA TURNO PARA RECUPERAR AP.', 2);
                } else {
                  // extremidad y gasto de AP aleatorios (entre 1 y lo que tenga)
                  const zonas = ['cabeza', 'cuerpo', 'brazos', 'piernas'];


                  const zonaElegida = zonas[Math.floor(Math.random() * zonas.length)];
                  const apGasto = Math.floor(Math.random() * botActivo.ap_actual) + 1;

                  const probAcierto = helpers.calcularPrecisionZona(baseBot, miActivo, zonaElegida);
                  const acierta = Math.random() * 100 <= probAcierto;


                  const nuevoApBot = botActivo.ap_actual - apGasto;
                  let nuevaBarraCritico = botActivo.barra_critico;


                  let mensajeLog = '';

                  if (acierta) {
                    let danoFinal = helpers.calcularDanoEstimado(apGasto, baseBot, botActivo);


                    const esCritico = Math.random() * 100 < botActivo.barra_critico;

                    const updatesJugador = {};
                    if (esCritico) {
                      danoFinal = Math.round(danoFinal * 1.5);
                      nuevaBarraCritico = 0;

                      if (zonaElegida === 'cabeza') {
                        updatesJugador.mutilacion_cabeza = true;
                      }


                      if (zonaElegida === 'brazos') {
                        updatesJugador.mutilacion_brazos = true;
                      }
                      if (zonaElegida === 'cuerpo') {

                        updatesJugador.mutilacion_cuerpo = true;

                      }
                      if (zonaElegida === 'piernas') {
                        updatesJugador.mutilacion_piernas = true;
                      }
                    } else {
                      const carga = Math.round(danoFinal * 0.45 * Number(baseBot.tasa_carga_critico));


                      nuevaBarraCritico = Math.min(100, botActivo.barra_critico + carga);
                    }

                    // comprobacion por si llevamos al Resplandeciente en pista

                    const jugadorEsRespl = helpers.esResplandeciente(baseJugador);


                    let nuevosRadsJugador = 0;
                    let nuevoHpJugador = 0;

                    let curacionRad = 0;

                    if (jugadorEsRespl) {
                      const hpTrasGolpe = Math.max(0, miActivo.hp_actual - danoFinal);


                      if (hpTrasGolpe > 0) {
                        curacionRad = helpers.calcularCuraResplandeciente(miActivo, baseBot.ataque_radiacion);
                      } else {
                        curacionRad = 0;
                      }



                      nuevoHpJugador = Math.min(baseJugador.hp_max, hpTrasGolpe + curacionRad);

                      let radExtra = 0;
                      if (baseBot.ataque_radiacion > 0) {
                        radExtra = 1;
                      }

                      nuevosRadsJugador = miActivo.rads_actuales + radExtra;
                    } else {
                      nuevosRadsJugador = Math.min(100, miActivo.rads_actuales + baseBot.ataque_radiacion);
                      const topeVidaJugador = Math.max(1, Math.round(baseJugador.hp_max * (1 - nuevosRadsJugador / 100)));


                      nuevoHpJugador = Math.max(0, Math.min(miActivo.hp_actual - danoFinal, topeVidaJugador));
                    }

                    const muereJugador = nuevoHpJugador <= 0 || nuevosRadsJugador >= 100;
                    updatesJugador.hp_actual = nuevoHpJugador;


                    updatesJugador.rads_actuales = nuevosRadsJugador;



                    if (muereJugador) {
                      updatesJugador.debilitado = true;
                      updatesJugador.activo = false;
                      updatesJugador.hp_actual = 0;
                    }

                    await supabase.from('partida_personajes').update(updatesJugador).eq('id', miActivo.id);



                    let textoRadLog = '+' + baseBot.ataque_radiacion + ' RADS';
                    if (jugadorEsRespl && curacionRad > 0) {
                      textoRadLog = 'ABSORBE +' + curacionRad + ' HP RAD';


                    }

                    mensajeLog = '[BOT] ' + baseBot.nombre + ' IMPACTA EN ' + zonaElegida.toUpperCase() + ' (' + danoFinal + ' DMG, ' + textoRadLog + ')';
                    if (esCritico) {
                      mensajeLog += ' ¡CRÍTICO!';
                    }
                    if (muereJugador) {
                      mensajeLog += ' ¡' + baseJugador.nombre + ' CAE!';


                    }
                  } else {
                    mensajeLog = "[BOT] " + baseBot.nombre + " FALLA EL DISPARO V.A.T.S. A " + zonaElegida.toUpperCase() + ".";
                  }

                  await supabase
                    .from('partida_personajes')
                    .update({ ap_actual: nuevoApBot, barra_critico: nuevaBarraCritico })
                    .eq('id', botActivo.id);

                  await helpers.finalizarTurno(mensajeLog, 2);
                }

              } finally {
                botAtacando = false;
              }
            }, 1100);
          }
        }
      }
    }
  };
})();