/**
 * Envía al backend los datos mínimos necesarios para calcular reposiciones
 * y solicitar explicaciones generadas con Ollama.
 */
function payloadMinimo(productos) {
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
    response = await fetch('/api/recomendaciones-compra', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payloadMinimo(productos)),
    })
  } catch {
    throw new Error(
      'No se pudo contactar con el backend local. Inicia el servidor con «npm run server».',
    )
  }

  let data = null
  try {
    data = await response.json()
  } catch {
    data = null
  }

  if (!response.ok) {
    throw new Error(
      data?.error ||
        `El backend respondió con estado ${response.status}. Verifica que esté iniciado con «npm run server».`,
    )
  }

  return data
}

export { solicitarRecomendaciones }
