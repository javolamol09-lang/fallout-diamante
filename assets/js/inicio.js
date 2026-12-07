/* Controla el inicio de sesión, el registro pidiendo nombre de usuario y la
 selección obligatoria de los 3 primeros personajes en mis_personajes cuando un 
 usuario entra por primera vez */

// cogemos los elementos del DOM
const estadoAuth = document.getElementById("estado-auth")
const campoUsuario = document.getElementById('login-username')
const campoClave = document.getElementById('login-pass')

// funcion para hacer el login cuando pulsan el boton

async function ejecutarLogin() {
    FeedbackRobCo.sonidoClick()

    const nombreUsuario = campoUsuario.value.trim()
    const contrasena = campoClave.value.trim()

    if (!nombreUsuario || !contrasena) {
        estadoAuth.textContent = "ERROR: INTRODUCE TU USUARIO Y CONTRASEÑA."
        FeedbackRobCo.sonidoFallo()

    } else {
        estadoAuth.innerHTML = 'VERIFICANDO CREDENCIALES EN LA BASE DE DATOS...<span>_</span>'

        // pass en texto plano, pendiente de meterle hash
        const respuesta = await supabase.from("usuarios")
            .select("*")
            .ilike("username", nombreUsuario)
            .eq("password", contrasena)



        const filasUsuario = respuesta.data

        const errorConsulta = respuesta.error

        if (errorConsulta || !filasUsuario || filasUsuario.length === 0) {
            estadoAuth.textContent = 'ACCESO DENEGADO: USUARIO O CONTRASEÑA INCORRECTOS.'
            FeedbackRobCo.sonidoFallo()

        } else {
            const usuarioEncontrado = filasUsuario[0]
            SesionRobCo.guardarUsuario(usuarioEncontrado)

            const consultaPersonajes = await supabase.from('mis_personajes')
                .select('personaje_id')
                .eq('usuario_id', usuarioEncontrado.id)

            if (consultaPersonajes.error) {
                estadoAuth.textContent = 'ERROR DE CONEXIÓN AL VERIFICAR TU EQUIPO. INTÉNTALO DE NUEVO.'
                FeedbackRobCo.sonidoFallo()
                return
            }

            const misFilas = consultaPersonajes.data || []
            if (misFilas.length < 3) {
                window.location.href = "registro.html"
            } else {
                FeedbackRobCo.sonidoVictoria()
                window.location.href = "index.html"
            }
        }
    }
}

// añadimos el evento click al boton de login
document.getElementById('btn-login').addEventListener('click', ejecutarLogin)

// metemos los dos inputs en un array para escuchar la tecla Enter

const listaCampos = [campoUsuario, campoClave]

listaCampos.forEach((campo) => {
    campo.addEventListener("keydown", (evento) => {
        if (evento.key === "Enter") ejecutarLogin()
    })
})