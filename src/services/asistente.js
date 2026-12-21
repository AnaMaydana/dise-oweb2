/**
 * Cliente del Chatbot de inventario con Ollama (qwen2.5-coder:1.5b).
 * Soporta respuestas en tiempo real (streaming SSE) y cancelación con AbortSignal.
 */
import { leerJsonSeguro } from './http'

const MODELO_IA = 'qwen2.5-coder:1.5b'

function payloadProductos(productos) {
  if (!Array.isArray(productos)) return []

  return productos.map(
    ({ id, nombre, categoria, marca, precio, stock, stockMinimo, stockObjetivo }) => ({
      id,
      nombre,
      categoria,
      marca,
      precio,
      stock,
      stockMinimo,
      stockObjetivo,
    }),
  )
}

async function consultarAsistente({ mensaje, historial = [], productos = [], onToken, signal } = {}) {
  const texto = String(mensaje ?? '').trim()
  if (!texto) {
    throw new Error('Escribe una pregunta para el chatbot.')
  }

  const usarStream = typeof onToken === 'function'
  const controller = new AbortController()
  const timeoutId = setTimeout(() => controller.abort('TIMEOUT'), 95_000)

  const onExternalAbort = () => controller.abort('USER_ABORT')
  if (signal) {
    if (signal.aborted) {
      clearTimeout(timeoutId)
      throw Object.assign(new Error('Consulta cancelada.'), { code: 'ABORTED' })
    }
    signal.addEventListener('abort', onExternalAbort, { once: true })
  }

  let response
  try {
    response = await fetch('/api/chat-asistente', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(usarStream ? { Accept: 'text/event-stream' } : {}),
      },
      body: JSON.stringify({
        mensaje: texto,
        historial: Array.isArray(historial) ? historial : [],
        productos: payloadProductos(productos),
        stream: usarStream,
      }),
      signal: controller.signal,
    })

    if (!response.ok) {
      const data = await leerJsonSeguro(response)
      throw new Error(data?.error || `El backend respondió con estado ${response.status}.`)
    }

    if (usarStream && response.body) {
      const reader = response.body.getReader()
      const decoder = new TextDecoder()
      let buffer = ''
      let acumulado = ''
      let modeloFinal = MODELO_IA

      while (true) {
        const { done, value } = await reader.read()
        if (done) break

        buffer += decoder.decode(value, { stream: true })
        const eventos = buffer.split('\n\n')
        buffer = eventos.pop() ?? ''

        for (const bloque of eventos) {
          const linea = bloque.split('\n').find((item) => item.startsWith('data:'))
          if (!linea) continue

          let data
          try {
            data = JSON.parse(linea.slice(5).trim())
          } catch {
            continue
          }

          if (data?.error) {
            throw new Error(data.error)
          }

          if (typeof data?.modelo === 'string' && data.modelo.trim()) {
            modeloFinal = data.modelo.trim()
          }

          if (typeof data?.delta === 'string' && data.delta.length > 0) {
            acumulado += data.delta
            onToken(data.delta, acumulado, modeloFinal)
          }
        }
      }

      if (!acumulado.trim()) {
        throw new Error('El asistente devolvió una respuesta vacía. Intenta nuevamente.')
      }

      return {
        respuesta: acumulado.trim(),
        modelo: modeloFinal,
        motor: 'ollama',
      }
    }

    const data = await leerJsonSeguro(response)
    if (typeof data?.respuesta !== 'string' || !data.respuesta.trim()) {
      throw new Error('El asistente devolvió una respuesta vacía. Intenta nuevamente.')
    }

    const modelo =
      typeof data.modelo === 'string' && data.modelo.trim() ? data.modelo.trim() : MODELO_IA

    return {
      respuesta: data.respuesta.trim(),
      modelo,
      motor: data.motor === 'ollama' ? 'ollama' : data.motor || 'ollama',
    }
  } catch (error) {
    if (controller.signal.aborted) {
      if (controller.signal.reason === 'USER_ABORT') {
        throw Object.assign(new Error('Respuesta detenida por el usuario.'), { code: 'ABORTED' })
      }
      throw new Error(
        'El chatbot tardó demasiado en responder. Intenta con una pregunta más breve.',
      )
    }
    if (error instanceof TypeError) {
      throw new Error('No se pudo contactar con el backend local de Aroma Camba.')
    }
    throw error
  } finally {
    clearTimeout(timeoutId)
    if (signal) signal.removeEventListener('abort', onExternalAbort)
  }
}

export { MODELO_IA, consultarAsistente }
