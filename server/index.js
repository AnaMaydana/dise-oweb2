import express from 'express'

const HOST = '127.0.0.1'
const PORT = Number(process.env.PORT) || 3001
const OLLAMA_BASE_URL = process.env.OLLAMA_BASE_URL || 'http://127.0.0.1:11434'
const OLLAMA_CHAT_URL = process.env.OLLAMA_URL || `${OLLAMA_BASE_URL}/api/chat`
const OLLAMA_MODEL = process.env.OLLAMA_MODEL || 'qwen-coder-maribel:latest'
const OLLAMA_TIMEOUT_MS = 90_000
const MAX_PRODUCTS = 200
const MAX_PRODUCTOS_CONTEXTO = 120
const MAX_EXPLICACIONES_MODELO = 6
const MAX_EXPLICACION = 280
const MAX_MENSAJE = 1000
const MAX_HISTORIAL = 12

function esErrorTimeout(error) {
  return error?.name === 'TimeoutError' || error?.name === 'AbortError'
}

function crearErrorOllama(mensaje, codigo) {
  const error = new Error(mensaje)
  error.codigoOllama = codigo
  return error
}

function modeloEstaDisponible(disponibles, solicitado) {
  const normalizar = (valor) => String(valor ?? '').trim().toLowerCase()
  const sinEtiqueta = (valor) => normalizar(valor).replace(/:latest$/, '')
  const objetivo = normalizar(solicitado)

  return disponibles.some(
    (nombre) =>
      normalizar(nombre) === objetivo || sinEtiqueta(nombre) === sinEtiqueta(objetivo),
  )
}

const app = express()
app.disable('x-powered-by')
app.use(express.json({ limit: '64kb' }))

function aEnteroNoNegativo(value) {
  const numero = Number(value)
  if (!Number.isFinite(numero) || numero < 0) return null
  return Math.trunc(numero)
}

function normalizarProducto(entry) {
  if (!entry || typeof entry !== 'object') return null

  const id = String(entry.id ?? '').trim().slice(0, 100)
  const nombre = String(entry.nombre ?? '').trim().slice(0, 120)
  const stock = aEnteroNoNegativo(entry.stock)
  const stockMinimo = aEnteroNoNegativo(entry.stockMinimo)
  const stockObjetivo = aEnteroNoNegativo(entry.stockObjetivo)

  if (!id || !nombre || stock === null || stockMinimo === null || stockObjetivo === null) {
    return null
  }

  return { id, nombre, stock, stockMinimo, stockObjetivo }
}

function calcularCantidad(producto) {
  if (producto.stock > producto.stockMinimo) return 0
  return Math.max(0, producto.stockObjetivo - producto.stock)
}

function normalizarProductoContexto(entry) {
  if (!entry || typeof entry !== 'object') return null

  const nombre = String(entry.nombre ?? '').trim().slice(0, 120)
  if (!nombre) return null

  const precio = Number(entry.precio)
  const stock = aEnteroNoNegativo(entry.stock) ?? 0
  const stockMinimo = aEnteroNoNegativo(entry.stockMinimo) ?? 0
  const stockObjetivo = Math.max(
    aEnteroNoNegativo(entry.stockObjetivo) ?? stockMinimo,
    stockMinimo,
  )

  return {
    id: String(entry.id ?? '').trim().slice(0, 100),
    nombre,
    categoria: String(entry.categoria ?? '').trim().slice(0, 60),
    marca: String(entry.marca ?? '').trim().slice(0, 80),
    precio: Number.isFinite(precio) && precio >= 0 ? precio : 0,
    stock,
    stockMinimo,
    stockObjetivo,
  }
}

function sanitizarHistorial(historial) {
  if (!Array.isArray(historial)) return []

  return historial
    .filter(
      (item) =>
        item &&
        typeof item === 'object' &&
        (item.role === 'user' || item.role === 'assistant') &&
        typeof item.content === 'string',
    )
    .map((item) => ({
      role: item.role,
      content: item.content.trim().slice(0, MAX_MENSAJE),
    }))
    .filter((item) => item.content)
    .slice(-MAX_HISTORIAL)
}

function construirContextoInventario(productos) {
  if (productos.length === 0) {
    return 'El inventario de Aroma Camba está vacío en este momento (0 productos registrados).'
  }

  const totalUnidades = productos.reduce((total, producto) => total + producto.stock, 0)
  const valorInventario = productos.reduce(
    (total, producto) => total + producto.precio * producto.stock,
    0,
  )

  const lineas = productos.map((producto, index) => {
    const extras = []
    if (producto.categoria) extras.push(`categoría: ${producto.categoria}`)
    if (producto.marca) extras.push(`productor/proveedor: ${producto.marca}`)
    const detalleExtra = extras.length ? ` (${extras.join('; ')})` : ''

    return (
      `${index + 1}. ${producto.nombre}${detalleExtra} — precio: Bs. ${producto.precio.toFixed(2)}; ` +
      `stock actual: ${producto.stock} unidades; stock mínimo: ${producto.stockMinimo}; ` +
      `stock objetivo: ${producto.stockObjetivo}.`
    )
  })

  const porReponer = productos
    .filter((producto) => producto.stock <= producto.stockMinimo)
    .map((producto) => producto.nombre)

  return [
    `Inventario actual de Aroma Camba (${productos.length} productos, ${totalUnidades} unidades en total, valorizado en Bs. ${valorInventario.toFixed(2)}).`,
    ...lineas,
    porReponer.length > 0
      ? `Productos en o bajo stock mínimo: ${porReponer.join(', ')}.`
      : 'No hay productos en o bajo el stock mínimo.',
  ].join('\n')
}

function explicacionLocal(recomendacion) {
  return `Con ${recomendacion.stock} unidades en stock y un mínimo de ${recomendacion.stockMinimo}, reponer ${recomendacion.cantidad} unidades llevará el inventario al objetivo de ${recomendacion.stockObjetivo}.`
}

function limpiarExplicacion(value) {
  return String(value ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_EXPLICACION)
}

function extraerJSON(texto) {
  const inicio = texto.indexOf('{')
  const fin = texto.lastIndexOf('}')
  if (inicio === -1 || fin <= inicio) return null

  try {
    return JSON.parse(texto.slice(inicio, fin + 1))
  } catch {
    return null
  }
}

function explicacionCoherente(explicacion, recomendacion) {
  const permitidos = new Set(
    [
      ...(String(recomendacion.nombre).match(/\d+/g) ?? []),
      recomendacion.stock,
      recomendacion.stockMinimo,
      recomendacion.stockObjetivo,
      recomendacion.cantidad,
    ].map((numero) => String(Number(numero))),
  )

  return (explicacion.match(/\d+/g) ?? []).every((numero) =>
    permitidos.has(String(Number(numero))),
  )
}

async function explicarConOllama(recomendaciones) {
  const paraModelo = recomendaciones.slice(0, MAX_EXPLICACIONES_MODELO)
  const porIdProducto = new Map(paraModelo.map((item) => [item.id, item]))

  const payload = {
    model: OLLAMA_MODEL,
    stream: false,
    options: { temperature: 0, num_predict: 300 },
    messages: [
      {
        role: 'system',
        content:
          'Eres un asistente de inventario para Aroma Camba, cafetería y horneados típicos de Santa Cruz. ' +
          'Recibirás recomendaciones de reposición ya calculadas. ' +
          'Escribe una explicación breve en español (máximo 20 palabras) para cada una, mencionando ' +
          'el stock actual, el mínimo y el objetivo. No cambies ni recalcules las cantidades. ' +
          'Responde únicamente con JSON válido: ' +
          '{"explicaciones":[{"id":"<id>","explicacion":"<texto>"}]}.',
      },
      {
        role: 'user',
        content: JSON.stringify({
          recomendaciones: paraModelo.map((item) => ({
            id: item.id,
            nombre: item.nombre,
            stock: item.stock,
            stockMinimo: item.stockMinimo,
            stockObjetivo: item.stockObjetivo,
            cantidad: item.cantidad,
          })),
        }),
      },
    ],
  }

  const response = await fetch(OLLAMA_CHAT_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(OLLAMA_TIMEOUT_MS),
  })

  if (!response.ok) {
    throw crearErrorOllama(
      `Ollama respondió con estado ${response.status}.`,
      'HTTP',
    )
  }

  const data = await response.json()
  const contenido = data?.message?.content

  if (typeof contenido !== 'string' || !contenido.trim()) {
    throw crearErrorOllama('Ollama devolvió una respuesta vacía.', 'VACIA')
  }

  const parsed = extraerJSON(contenido)
  if (!parsed || !Array.isArray(parsed.explicaciones)) {
    throw crearErrorOllama(
      'La respuesta de Ollama no tiene el formato esperado.',
      'FORMATO',
    )
  }

  const porId = new Map()
  for (const item of parsed.explicaciones) {
    if (!item || typeof item.id !== 'string') continue
    const recomendacion = porIdProducto.get(item.id)
    if (!recomendacion) continue

    const explicacion = limpiarExplicacion(item.explicacion)
    if (!explicacion || !explicacionCoherente(explicacion, recomendacion)) continue

    porId.set(item.id, explicacion)
  }

  return {
    porId,
    modelo:
      typeof data?.model === 'string' && data.model.trim() ? data.model.trim() : OLLAMA_MODEL,
  }
}

const SYSTEM_ASISTENTE =
  'Eres el asistente de inventario de Aroma Camba, un emprendimiento de café y horneados típicos ' +
  'de Santa Cruz de la Sierra, Bolivia. Respondes únicamente consultas relacionadas con el ' +
  'inventario de Aroma Camba usando los datos reales que se incluyen a continuación. ' +
  'Los precios están en Bolivianos (Bs.). No inventes productos, precios, cantidades ni datos ' +
  'que no aparezcan en el inventario. Si la información no está disponible, dilo con claridad. ' +
  'Responde en español, de forma breve, clara y en texto plano.'

app.post('/api/chat-asistente', async (req, res) => {
  const mensajeRaw = req.body?.mensaje
  if (typeof mensajeRaw !== 'string' || !mensajeRaw.trim()) {
    res.status(400).json({ error: 'La solicitud debe incluir un "mensaje" no vacío.' })
    return
  }

  const productosRaw = req.body?.productos
  if (!Array.isArray(productosRaw)) {
    res.status(400).json({ error: 'La solicitud debe incluir una lista "productos".' })
    return
  }

  const mensaje = mensajeRaw.trim().slice(0, MAX_MENSAJE)
  const productos = productosRaw
    .slice(0, MAX_PRODUCTOS_CONTEXTO)
    .map(normalizarProductoContexto)
    .filter(Boolean)
  const historial = sanitizarHistorial(req.body?.historial)
  const contextoInventario = construirContextoInventario(productos)

  const payload = {
    model: OLLAMA_MODEL,
    stream: false,
    options: { temperature: 0.2, top_p: 0.9, num_predict: 512 },
    messages: [
      {
        role: 'system',
        content: `${SYSTEM_ASISTENTE}\n\n${contextoInventario}`,
      },
      ...historial,
      { role: 'user', content: mensaje },
    ],
  }

  try {
    const response = await fetch(OLLAMA_CHAT_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(OLLAMA_TIMEOUT_MS),
    })

    if (!response.ok) {
      throw crearErrorOllama(
        `Ollama respondió con estado ${response.status}.`,
        'HTTP',
      )
    }

    const data = await response.json()
    const contenido = data?.message?.content

    if (typeof contenido !== 'string' || !contenido.trim()) {
      throw crearErrorOllama('Ollama devolvió una respuesta vacía.', 'VACIA')
    }

    res.json({
      respuesta: contenido.trim(),
      modelo:
        typeof data?.model === 'string' && data.model.trim() ? data.model.trim() : OLLAMA_MODEL,
      motor: 'ollama',
    })
  } catch (error) {
    console.warn('No se pudo obtener respuesta del asistente con Ollama:', error.message)
    const esTimeout = esErrorTimeout(error)
    let mensajeError

    if (esTimeout) {
      mensajeError =
        'Ollama tardó demasiado en responder. Intenta nuevamente con una pregunta más breve.'
    } else if (error?.codigoOllama === 'VACIA') {
      mensajeError =
        'Ollama devolvió una respuesta vacía. Intenta reformular tu pregunta.'
    } else if (error?.codigoOllama === 'HTTP') {
      mensajeError =
        `Ollama respondió con un error al procesar la consulta. Verifica que el modelo ${OLLAMA_MODEL} esté disponible.`
    } else {
      mensajeError =
        'No se pudo contactar con Ollama en http://127.0.0.1:11434. Verifica que esté en ejecución y que el modelo esté descargado.'
    }

    res.status(502).json({ error: mensajeError })
  }
})

app.get('/api/health', async (_req, res) => {
  const base = {
    servidor: 'ok',
    modeloConfigurado: OLLAMA_MODEL,
  }

  try {
    const response = await fetch(`${OLLAMA_BASE_URL}/api/tags`, {
      signal: AbortSignal.timeout(5_000),
    })

    if (!response.ok) {
      res.json({
        ...base,
        ollama: 'error',
        modeloActivo: false,
        modelosDisponibles: [],
      })
      return
    }

    const data = await response.json()
    const modelos = Array.isArray(data?.models)
      ? data.models
          .map((modelo) => String(modelo?.name ?? '').trim())
          .filter(Boolean)
      : []
    const modeloActivo = modeloEstaDisponible(modelos, OLLAMA_MODEL)

    res.json({
      ...base,
      ollama: 'conectado',
      modeloActivo,
      modelosDisponibles: modelos,
    })
  } catch {
    res.json({
      ...base,
      ollama: 'desconectado',
      modeloActivo: false,
      modelosDisponibles: [],
    })
  }
})

app.post('/api/recomendaciones-compra', async (req, res) => {
  const productos = req.body?.productos

  if (!Array.isArray(productos)) {
    res.status(400).json({ error: 'La solicitud debe incluir una lista "productos".' })
    return
  }

  const validos = productos.slice(0, MAX_PRODUCTS).map(normalizarProducto).filter(Boolean)
  const recomendaciones = validos
    .map((producto) => ({ ...producto, cantidad: calcularCantidad(producto) }))
    .filter((producto) => producto.cantidad > 0)
    .map((producto) => ({ ...producto, explicacion: explicacionLocal(producto) }))

  if (recomendaciones.length === 0) {
    res.json({ recomendaciones: [], motor: 'local', modelo: null, aviso: null })
    return
  }

  try {
    const { porId, modelo } = await explicarConOllama(recomendaciones)
    const conExplicaciones = recomendaciones.map((item) => ({
      ...item,
      explicacion: porId.get(item.id) ?? item.explicacion,
    }))
    const usadasPorModelo = recomendaciones.some((item) => porId.has(item.id))
    const faltantes = recomendaciones.length - porId.size

    res.json({
      recomendaciones: conExplicaciones,
      motor: usadasPorModelo ? 'ollama' : 'local',
      modelo: usadasPorModelo ? modelo : null,
      aviso: usadasPorModelo
        ? faltantes > 0
          ? 'Algunas explicaciones se generaron localmente para no sobrecargar al modelo.'
          : null
        : 'Ollama no devolvió explicaciones utilizables; se muestran explicaciones locales.',
    })
  } catch (error) {
    console.warn('No se pudo obtener explicaciones de Ollama:', error.message)
    const esTimeout = esErrorTimeout(error)
    let aviso

    if (esTimeout) {
      aviso =
        'Ollama tardó demasiado en responder; se muestran las cantidades calculadas y explicaciones locales.'
    } else if (error?.codigoOllama === 'VACIA' || error?.codigoOllama === 'FORMATO') {
      aviso =
        'Ollama devolvió una respuesta vacía o inválida; se muestran las cantidades calculadas y explicaciones locales.'
    } else if (error?.codigoOllama === 'HTTP') {
      aviso =
        'Ollama respondió con un error; se muestran las cantidades calculadas y explicaciones locales.'
    } else {
      aviso =
        'No se pudo contactar con Ollama; se muestran las cantidades calculadas y explicaciones locales.'
    }

    res.json({
      recomendaciones,
      motor: 'local',
      modelo: null,
      aviso,
    })
  }
})

app.use((error, _req, res, _next) => {
  if (error?.type === 'entity.parse.failed') {
    res.status(400).json({ error: 'El cuerpo de la solicitud no es JSON válido.' })
    return
  }

  console.error('Error no controlado:', error)
  res.status(500).json({ error: 'Error interno del servidor.' })
})

app.listen(PORT, HOST, () => {
  console.log(`API Aroma Camba escuchando en http://${HOST}:${PORT}`)
  console.log(`Ollama configurado en ${OLLAMA_CHAT_URL} con el modelo ${OLLAMA_MODEL}`)
})
