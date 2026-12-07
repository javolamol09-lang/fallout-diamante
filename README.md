# ☢️ ROBCO INDUSTRIES (TM) TERMLINK // FALLOUT DIAMANTE

> *"La guerra. La guerra no cambia nunca. Pero los proyectos de segundo de DAW, por suerte, sí se aprueban."*

Bienvenido a **Fallout Diamante**, un simulador de combate táctico por turnos 3v3 ambientado en el Yermo y ejecutado directamente sobre una terminal monocromática de fósforo verde. Selecciona tu escuadrón de tres supervivientes, mutantes o abominaciones prebélicas, gestiona tus Puntos de Acción (AP) y mutila extremidades en tiempo real antes de que la radiación ambiental os convierta a todos en abono fosforescente.

---

## ⚠️ Aviso Legal de Vault-Tec (Exención de Responsabilidad)

Este software es un **proyecto académico sencillo desarrollado para el Ciclo Formativo de Grado Superior en Desarrollo de Aplicaciones Web (DAW)**. 

* **Sin afiliación:** *Fallout*, *Vault-Tec*, *RobCo*, *Pip-Boy*, *V.A.T.S.* y los nombres de criaturas o personajes son marcas registradas de **Bethesda Softworks LLC / ZeniMax Media** (y herederos de Interplay). Este proyecto no tiene ánimo de lucro ni relación oficial alguna con dichas compañías.
* **Seguridad de datos:** Si te registras en la terminal para jugar, **no utilices contraseñas reales** que emplees en tu banco, correo o cuentas personales. Vault-Tec no se hace responsable de mutaciones espontáneas, pérdida de extremidades ni brechas de seguridad en el Yermo.

---

## 🎮 Manual de Supervivencia (Cómo Jugar)

### 1. Reclutamiento en el Cuartel
Antes de saltar a la arena debes elegir **3 combatientes** de tu plantilla. Cada vez que ganas un duelo multijugador, el sistema te permite desbloquear un nuevo espécimen del catálogo de 12 luchadores hasta completar la colección.

### 2. Gestión de Puntos de Acción (AP)
En tu turno decides cuántos **AP** inviertes en tu ataque usando el selector deslizante:
* A más AP invertidos, mayor será el daño físico del impacto.
* Si te quedas seco o quieres preparar un golpe devastador, pulsa **Pasar Turno** para recuperar tu regeneración base de AP.

### 3. Escáner V.A.T.S. y Mutilaciones
Cada ataque te obliga a elegir una de las cuatro zonas anatómicas del objetivo. Si el disparo entra como **¡CRÍTICO!** (probabilidad dictada por tu barra de crítico cargada), aplicarás **x1.5 de daño** y dejarás la extremidad inutilizada para el resto del combate:

| Zona V.A.T.S. | Efecto del Impacto Crítico (Mutilación) |
| :--- | :--- |
| **CABEZA** | **Ceguera total:** El rival pierde la telemetría. No podrá ver tu sprite, tus barras de vida ni los porcentajes de acierto. |
| **CUERPO** | **Fallo sistémico:** Reduce a la mitad (`-50%`) la regeneración de AP por turno del objetivo. |
| **BRAZOS** | **Incapacitación ofensiva:** El rival inflige un `25%` menos de daño en todos sus ataques. |
| **PIERNAS** | **Movilidad reducida:** Todos los ataques V.A.T.S. posteriores contra ese objetivo ganan un `+20%` de puntería. |

### 4. Radiación (RADS) y el Efecto Resplandeciente
* Cada impacto radiactivo y cada cambio de ronda completa (`+2 RADS` ambientales) reducen el **tope máximo de HP** del combatiente. Si llegas al **100% de RADS**, colapsas al instante aunque te quedara vida física.
* **Excepción biológica:** Los **Necrófagos Resplandecientes** absorben la radiación para curarse HP en lugar de sufrir daño, aunque sufren **fatiga de regeneración** (`100%`, `50%`, `25%` y `0%` de absorción sucesiva) para evitar duelos eternos entre mutantes radioactivos.

### 5. Modos de Combate
* **Multijugador en Tiempo Real:** Crea una sala con código único o únete a una abierta para enfrentarte a otro operador en directo mediante Supabase Realtime.
* **Combate contra Bot:** Enfréntate a la IA de RobCo con un escuadrón y decisiones completamente aleatorias para probar sinergias sin riesgo.

---

## 🧠 Doctrina Táctica del Yermo (Estrategias)

No todos los combatientes están equilibrados, porque el Yermo tampoco lo está. Aquí tienes las mejores tácticas para humillar al rival:

* **🦵 La táctica del tobillo roto (Apertura rápida):** Abre el combate con la **Hormiga Mutante** (`96%` en piernas y carga de crítico altísima). Su trabajo no es matar, sino romper las piernas del tanque enemigo en el turno 1 o 2 para regalarle un `+20%` de acierto gratis al resto de tu equipo antes de caer.
* **🕶️ Apagón táctico (Ceguera temprana):** Usa al **Robocerebro** (`88%` en cabeza) para buscar un crítico craneal cuanto antes. Jugar a ciegas sin saber cuánta vida te queda ni qué porcentaje tienes de acertar obliga al rival a malgastar AP a lo loco.
* **🚂 El tren de mercancías (Acumulación):** Personajes como el **Sanguinario** o **Frank Horrigan** tienen una fuerza absurda pero regeneran pocos AP por turno. No dispares con 2 o 3 AP: pasa un turno acumulando energía y suelta un golpe de 14-16 AP capaz de borrar a un enemigo sano de un solo zarpazo.
* **☢️ Guerra sucia nuclear:** Contra tanques con mucha vida como el **Brahmin** o el **Paladín de la Hermandad**, olvídate del daño físico. Saca al **Necrófago Salvaje** o al **Resplandeciente** y dispara al torso (mayor porcentaje de acierto): con 2 o 3 impactos llevarás su radiación al 100% y caerán fulminados.
* **🪚 La picadora constante:** **Mr. Handy** tiene `5 AP` máximos y regenera `5 AP` por turno. Nunca necesita pasar turno: dispara siempre al máximo de su barra en cada ronda para meter presión continua y cargar críticos rápido.

---

## 🛠️ Arquitectura de la Terminal (Stack Técnico)

Construido sin frameworks pesados, manteniendo el código limpio, modular y directo al metal:

* **Frontend:** HTML5, CSS3 (interfaz CRT con líneas de escaneo y animaciones por keyframes) y **JavaScript Vanilla (ES6+)** dividido en módulos independientes (`sesion.js`, `feedback.js`, `botAleatorio.js`, `index.js`, `partida.js`).
* **Backend & Tiempo Real:** **Supabase** (PostgreSQL para catálogo y estado de salas, **Supabase Realtime** para sincronización instantánea de turnos y **Supabase Storage** para sprites GIF/PNG y efectos de sonido `.wav`/`.mp3` procesados a 8-bit).