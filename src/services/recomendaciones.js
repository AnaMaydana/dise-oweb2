/**
 * Envía al backend los datos mínimos necesarios para calcular reposiciones
 * y solicitar explicaciones generadas con Ollama.
 */
import { fetchConTimeout, leerJsonSeguro } from './http'

function payloadMinimo(productos) {
  if (!Array.isArray(productos)) return { productos: [] }

  return {
    productos: productos.map(({ id, nombre, stock, stockMinimo, stockObjetivo }) => ({
      id,
      nombre,
      stock,
      stockMinimo,
      stockObjetivo,
    })),
  }
}

async function solicitarRecomendaciones(productos) {
  let response

  try {
    response = await fetchConTimeout('/api/recomendaciones-compra', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payloadMinimo(productos)),
    })
  } catch (error) {
    if (error?.code === 'TIMEOUT') {
      throw new Error(
        'El servidor tardó demasiado en responder al calcular las recomendaciones. Intenta nuevamente.',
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

  if (!data || !Array.isArray(data.recomendaciones)) {
    throw new Error(
      'El backend devolvió una respuesta inesperada al calcular las recomendaciones. Intenta nuevamente.',
    )
  }

  return {
    ...data,
    modelo:
      typeof data.modelo === 'string' && data.modelo.trim() ? data.modelo.trim() : null,
  }
}

export { solicitarRecomendaciones }
