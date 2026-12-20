/**
 * Cliente del asistente de inventario con Ollama.
 * Soporta respuestas en tiempo real (streaming SSE) para acelerar la experiencia en CPU local.
 */
import { fetchConTimeout, leerJsonSeguro } from './http'

const MODELO_IA = 'qwen-coder-maribel:latest'

function payloadProductos(productos) {
  if (!Array.isArray(productos)) return []

  return productos.map(
    ({ id, nombre, categoria, precio, stock, stockMinimo, stockObjetivo }) => ({
      id,
      nombre,
      categoria,
      precio,
      stock,
      stockMinimo,
      stockObjetivo,
    }),
  )
}

async function consultarAsistente({ mensaje, historial = [], productos = [], onToken } = {}) {
  const texto = String(mensaje ?? '').trim()
  if (!texto) {
    throw new Error('Escribe una pregunta para el asistente.')
  }

  const usarStream = typeof onToken === 'function'
  let response

  try {
    response = await fetchConTimeout(
      '/api/chat-asistente',
      {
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
      },
      95_000,
    )
  } catch (error) {
    if (error?.code === 'TIMEOUT') {
      throw new Error(
        'El asistente tardó demasiado en responder. Intenta nuevamente con una pregunta más breve.',
      )
    }
    throw new Error('No se pudo contactar con el backend local de Aroma Camba.')
  }

  if (!response.ok) {
    const data = await leerJsonSeguro(response)
    throw new Error(
      data?.error || `El backend respondió con estado ${response.status}.`,
    )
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
        const linea = bloque
          .split('\n')
          .find((item) => item.startsWith('data:'))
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
}

export { MODELO_IA, consultarAsistente }
