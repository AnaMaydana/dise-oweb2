/**
 * Cliente del asistente de inventario con Ollama.
 * El backend inyecta el contexto real del inventario antes de consultar al modelo.
 */
import { fetchConTimeout, leerJsonSeguro } from './http'

const MODELO_IA = 'qwen-coder-maribel:latest'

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

async function consultarAsistente({ mensaje, historial = [], productos = [] } = {}) {
  const texto = String(mensaje ?? '').trim()
  if (!texto) {
    throw new Error('Escribe una pregunta para el asistente.')
  }

  let response

  try {
    response = await fetchConTimeout('/api/chat-asistente', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        mensaje: texto,
        historial: Array.isArray(historial) ? historial : [],
        productos: payloadProductos(productos),
      }),
    })
  } catch (error) {
    if (error?.code === 'TIMEOUT') {
      throw new Error(
        'El asistente tardó demasiado en responder. Intenta nuevamente con una pregunta más breve.',
      )
    }
    throw new Error(
      'No se pudo contactar con el backend local. Inicia el servidor con «npm run server».',
    )
  }

  const data = await leerJsonSeguro(response)

  if (!response.ok) {
    throw new Error(
      data?.error ||
        `El backend respondió con estado ${response.status}. Verifica que esté iniciado con «npm run server».`,
    )
  }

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
