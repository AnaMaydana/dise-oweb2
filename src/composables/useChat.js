import { ref } from 'vue'
import { MODELO_IA, consultarAsistente } from '../services/asistente'

const mensajes = ref([])
const cargando = ref(false)
const error = ref('')

let activeController = null

function createId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return `msg-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`
}

function detenerRespuesta() {
  if (activeController) {
    activeController.abort()
    activeController = null
  }
}

function limpiarChat() {
  detenerRespuesta()
  mensajes.value = []
  error.value = ''
  cargando.value = false
}

/**
 * Marca un punto de sincronización en el chat cuando el inventario cambia,
 * de modo que el historial previo (con precios o stocks antiguos) no confunda al modelo.
 */
function notificarCambioInventario() {
  if (mensajes.value.length === 0) return

  const ultimo = mensajes.value[mensajes.value.length - 1]
  const aviso = {
    id: createId(),
    rol: 'sistema',
    contenido: 'Inventario actualizado · el chatbot ya usa los nuevos datos.',
  }

  if (ultimo?.rol === 'sistema') {
    mensajes.value = [...mensajes.value.slice(0, -1), aviso]
    return
  }

  mensajes.value = [...mensajes.value, aviso]
}

async function enviarMensaje(texto, productos = []) {
  const mensaje = String(texto ?? '').trim()
  if (!mensaje || cargando.value) return false

  let ultimoCorteSistema = -1
  for (let i = mensajes.value.length - 1; i >= 0; i -= 1) {
    if (mensajes.value[i].rol === 'sistema') {
      ultimoCorteSistema = i
      break
    }
  }

  const mensajesRecientes =
    ultimoCorteSistema >= 0 ? mensajes.value.slice(ultimoCorteSistema + 1) : mensajes.value

  const historial = mensajesRecientes
    .filter((item) => item.rol !== 'sistema' && item.contenido && !item.transmitiendo)
    .slice(-4)
    .map((item) => ({
      role: item.rol === 'usuario' ? 'user' : 'assistant',
      content: item.contenido,
    }))

  const mensajeUsuario = {
    id: createId(),
    rol: 'usuario',
    contenido: mensaje,
  }

  const mensajeAsistenteId = createId()
  const inicio = performance.now()
  activeController = new AbortController()

  mensajes.value = [
    ...mensajes.value,
    mensajeUsuario,
    {
      id: mensajeAsistenteId,
      rol: 'asistente',
      contenido: '',
      modelo: MODELO_IA,
      transmitiendo: true,
      duracionSeg: null,
    },
  ]

  error.value = ''
  cargando.value = true

  try {
    const data = await consultarAsistente({
      mensaje,
      historial,
      productos,
      signal: activeController.signal,
      onToken: (_delta, acumulado, modeloActual) => {
        const idx = mensajes.value.findIndex((m) => m.id === mensajeAsistenteId)
        if (idx !== -1) {
          mensajes.value[idx] = {
            ...mensajes.value[idx],
            contenido: acumulado,
            modelo: modeloActual || MODELO_IA,
          }
        }
      },
    })

    const duracion = ((performance.now() - inicio) / 1000).toFixed(1)
    const idx = mensajes.value.findIndex((m) => m.id === mensajeAsistenteId)
    if (idx !== -1) {
      mensajes.value[idx] = {
        ...mensajes.value[idx],
        contenido: data.respuesta,
        modelo: data.modelo || MODELO_IA,
        transmitiendo: false,
        duracionSeg: duracion,
      }
    }
    return true
  } catch (err) {
    const idx = mensajes.value.findIndex((m) => m.id === mensajeAsistenteId)
    if (err?.code === 'ABORTED') {
      if (idx !== -1) {
        if (mensajes.value[idx].contenido.trim()) {
          mensajes.value[idx] = {
            ...mensajes.value[idx],
            transmitiendo: false,
            duracionSeg: ((performance.now() - inicio) / 1000).toFixed(1),
          }
        } else {
          mensajes.value = mensajes.value.filter((item) => item.id !== mensajeAsistenteId)
        }
      }
      return true
    }

    error.value = err?.message || 'No se pudo obtener respuesta del chatbot.'
    mensajes.value = mensajes.value.filter(
      (item) => item.id !== mensajeUsuario.id && item.id !== mensajeAsistenteId,
    )
    return false
  } finally {
    activeController = null
    cargando.value = false
  }
}

export {
  cargando,
  detenerRespuesta,
  enviarMensaje,
  error,
  limpiarChat,
  mensajes,
  notificarCambioInventario,
}
