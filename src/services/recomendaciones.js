import { fetchConTimeout, leerJsonSeguro } from './http'

function payloadMinimo(productos) {
  return {
    productos: productos.map(({ id, nombre, precio, stock, stockMinimo, stockObjetivo }) => ({
      id,
      nombre,
      precio,
      stock,
      stockMinimo,
      stockObjetivo,
    })),
  }
}

async function solicitarRecomendaciones(productos) {
  let response

  try {
    response = await fetchConTimeout(
      '/api/recomendaciones-compra',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payloadMinimo(productos)),
      },
      95_000,
    )
  } catch (error) {
    if (error?.code === 'TIMEOUT') {
      throw new Error('El servidor tardó demasiado en responder al calcular las recomendaciones.')
    }
    throw new Error('No se pudo contactar con el backend local de Aroma Camba.')
  }

  const data = await leerJsonSeguro(response)

  if (!response.ok) {
    throw new Error(data?.error || `El backend respondió con estado ${response.status}.`)
  }

  return data
}

export { solicitarRecomendaciones }
