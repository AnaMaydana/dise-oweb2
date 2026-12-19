import express from 'express'

const HOST = '127.0.0.1'
const PORT = Number(process.env.PORT) || 3001
const OLLAMA_BASE_URL = process.env.OLLAMA_BASE_URL || 'http://127.0.0.1:11434'
const OLLAMA_CHAT_URL = process.env.OLLAMA_URL || `${OLLAMA_BASE_URL}/api/chat`
const OLLAMA_MODEL = process.env.OLLAMA_MODEL || 'qwen2.5-coder:1.5b'
const OLLAMA_TIMEOUT_MS = 90_000
const MAX_PRODUCTS = 200
const MAX_EXPLICACIONES_MODELO = 6
const MAX_EXPLICACION = 280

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
    throw new Error(`Ollama respondió con estado ${response.status}.`)
  }

  const data = await response.json()
  const contenido = data?.message?.content

  if (typeof contenido !== 'string' || !contenido.trim()) {
    throw new Error('Ollama devolvió una respuesta vacía.')
  }

  const parsed = extraerJSON(contenido)
  if (!parsed || !Array.isArray(parsed.explicaciones)) {
    throw new Error('La respuesta de Ollama no tiene el formato esperado.')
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

  return { porId, modelo: typeof data.model === 'string' ? data.model : OLLAMA_MODEL }
}

app.get('/api/health', async (_req, res) => {
  try {
    const response = await fetch(`${OLLAMA_BASE_URL}/api/tags`, {
      signal: AbortSignal.timeout(5_000),
    })
    const ok = response.ok
    const data = ok ? await response.json() : null
    const modelos = Array.isArray(data?.models) ? data.models.map((m) => m.name) : []

    res.json({
      servidor: 'ok',
      ollama: ok ? 'conectado' : 'error',
      modeloConfigurado: OLLAMA_MODEL,
      modelosDisponibles: modelos,
    })
  } catch {
    res.json({
      servidor: 'ok',
      ollama: 'desconectado',
      modeloConfigurado: OLLAMA_MODEL,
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
    res.json({
      recomendaciones,
      motor: 'local',
      modelo: null,
      aviso:
        'No se pudo contactar con Ollama; se muestran las cantidades calculadas y explicaciones locales.',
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
