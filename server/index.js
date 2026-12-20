import express from 'express'

const HOST = '127.0.0.1'
const PORT = Number(process.env.PORT) || 3001
const OLLAMA_BASE_URL = process.env.OLLAMA_BASE_URL || 'http://127.0.0.1:11434'
const OLLAMA_CHAT_URL = process.env.OLLAMA_URL || `${OLLAMA_BASE_URL}/api/chat`
const OLLAMA_MODEL = process.env.OLLAMA_MODEL || 'qwen-coder-maribel:latest'
const OLLAMA_KEEP_ALIVE = process.env.OLLAMA_KEEP_ALIVE || '1h'
const OLLAMA_THREADS = Number(process.env.OLLAMA_THREADS) || 3
const OLLAMA_TIMEOUT_MS = 90_000
const MAX_PRODUCTS = 200
const MAX_PRODUCTOS_CONTEXTO = 40
const MAX_EXPLICACIONES_MODELO = 5
const MAX_EXPLICACION = 220
const MAX_MENSAJE = 600
const MAX_HISTORIAL = 6
const CACHE_TTL_MS = 5 * 60 * 1000

const cacheRecomendaciones = new Map()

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
app.use(express.json({ limit: '128kb' }))

function aEnteroNoNegativo(value) {
  const numero = Number(value)
  if (!Number.isFinite(numero) || numero < 0) return null
  return Math.trunc(numero)
}

function normalizarProducto(entry) {
  if (!entry || typeof entry !== 'object') return null

  const id = String(entry.id ?? '').trim().slice(0, 100)
  const nombre = String(entry.nombre ?? '').trim().slice(0, 120)
  const precio = Number(entry.precio)
  const stock = aEnteroNoNegativo(entry.stock)
  const stockMinimo = aEnteroNoNegativo(entry.stockMinimo)
  const stockObjetivo = aEnteroNoNegativo(entry.stockObjetivo)

  if (!id || !nombre || stock === null || stockMinimo === null || stockObjetivo === null) {
    return null
  }

  return {
    id,
    nombre,
    precio: Number.isFinite(precio) && precio >= 0 ? precio : 0,
    stock,
    stockMinimo,
    stockObjetivo,
  }
}

function calcularCantidad(producto) {
  if (producto.stock > producto.stockMinimo) return 0
  return Math.max(0, producto.stockObjetivo - producto.stock)
}

function normalizarProductoContexto(entry) {
  if (!entry || typeof entry !== 'object') return null

  const nombre = String(entry.nombre ?? '').trim().slice(0, 100)
  if (!nombre) return null

  const precio = Number(entry.precio)
  const stock = aEnteroNoNegativo(entry.stock) ?? 0
  const stockMinimo = aEnteroNoNegativo(entry.stockMinimo) ?? 0
  const stockObjetivo = Math.max(
    aEnteroNoNegativo(entry.stockObjetivo) ?? stockMinimo,
    stockMinimo,
  )

  return {
    id: String(entry.id ?? '').trim().slice(0, 80),
    nombre,
    categoria: String(entry.categoria ?? '').trim().slice(0, 40),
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

/**
 * Contexto compacto para minimizar tokens de entrada y acelerar inferencia en CPU.
 */
function construirContextoCompacto(productos) {
  if (productos.length === 0) {
    return 'Inventario vacío (0 productos).'
  }

  const totalUnidades = productos.reduce((acc, p) => acc + p.stock, 0)
  const valorTotal = productos.reduce((acc, p) => acc + p.precio * p.stock, 0)
  const lineas = productos.map(
    (p) =>
      `- ${p.nombre} [${p.categoria}]: Bs.${p.precio}, stock=${p.stock}, min=${p.stockMinimo}, obj=${p.stockObjetivo}`,
  )
  const criticos = productos
    .filter((p) => p.stock <= p.stockMinimo)
    .map((p) => `${p.nombre} (faltan ${Math.max(0, p.stockObjetivo - p.stock)})`)

  return [
    `Resumen: ${productos.length} productos, ${totalUnidades} u., valor Bs.${valorTotal.toFixed(2)}.`,
    ...lineas,
    criticos.length ? `Reponer: ${criticos.join('; ')}.` : 'Sin alertas de reposición.',
  ].join('\n')
}

function explicacionLocal(recomendacion) {
  return `Con ${recomendacion.stock} u. en stock (mín. ${recomendacion.stockMinimo}), reponer ${recomendacion.cantidad} u. alcanza el objetivo de ${recomendacion.stockObjetivo}.`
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
    keep_alive: OLLAMA_KEEP_ALIVE,
    options: {
      temperature: 0,
      num_ctx: 1024,
      num_thread: OLLAMA_THREADS,
      num_predict: 180,
    },
    messages: [
      {
        role: 'system',
        content:
          'Asistente de Aroma Camba. Redacta en español 1 frase muy breve (máx 15 palabras) por item usando sus números exactos sin cambiar cantidades. Solo JSON: {"explicaciones":[{"id":"...","explicacion":"..."}]}.',
      },
      {
        role: 'user',
        content: JSON.stringify(
          paraModelo.map((item) => ({
            id: item.id,
            nombre: item.nombre,
            stock: item.stock,
            min: item.stockMinimo,
            obj: item.stockObjetivo,
            reponer: item.cantidad,
          })),
        ),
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
    throw crearErrorOllama(`Ollama respondió con estado ${response.status}.`, 'HTTP')
  }

  const data = await response.json()
  const contenido = data?.message?.content

  if (typeof contenido !== 'string' || !contenido.trim()) {
    throw crearErrorOllama('Ollama devolvió una respuesta vacía.', 'VACIA')
  }

  const parsed = extraerJSON(contenido)
  if (!parsed || !Array.isArray(parsed.explicaciones)) {
    throw crearErrorOllama('La respuesta de Ollama no tiene el formato esperado.', 'FORMATO')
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
  'Eres el asistente de inventario de Aroma Camba (café y horneados típicos de Santa Cruz, Bolivia). ' +
  'Responde en español, en máximo 3 frases breves y claras en texto plano, usando SOLO el inventario dado. ' +
  'Si te preguntan algo ajeno al inventario o productos de Aroma Camba, responde únicamente: ' +
  '«Solo puedo ayudar con el inventario de Aroma Camba (café y horneados cruceños)».'

function enviarEventoSSE(res, evento) {
  res.write(`data: ${JSON.stringify(evento)}\n\n`)
}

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

  const quiereStream =
    req.body?.stream === true ||
    String(req.headers.accept ?? '').includes('text/event-stream')

  const mensaje = mensajeRaw.trim().slice(0, MAX_MENSAJE)
  const productos = productosRaw
    .slice(0, MAX_PRODUCTOS_CONTEXTO)
    .map(normalizarProductoContexto)
    .filter(Boolean)
  const historial = sanitizarHistorial(req.body?.historial)
  const contextoInventario = construirContextoCompacto(productos)

  const payload = {
    model: OLLAMA_MODEL,
    stream: quiereStream,
    keep_alive: OLLAMA_KEEP_ALIVE,
    options: {
      temperature: 0.2,
      top_p: 0.9,
      repeat_penalty: 1.05,
      num_ctx: 1024,
      num_thread: OLLAMA_THREADS,
      num_predict: 160,
    },
    messages: [
      {
        role: 'system',
        content: `${SYSTEM_ASISTENTE}\n\n${contextoInventario}`,
      },
      ...historial,
      { role: 'user', content: mensaje },
    ],
  }

  if (quiereStream) {
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8')
    res.setHeader('Cache-Control', 'no-cache, no-transform')
    res.setHeader('Connection', 'keep-alive')
    res.setHeader('X-Accel-Buffering', 'no')
    res.flushHeaders?.()

    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), OLLAMA_TIMEOUT_MS)
    res.on('close', () => {
      clearTimeout(timer)
      controller.abort()
    })

    try {
      const response = await fetch(OLLAMA_CHAT_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: controller.signal,
      })

      if (!response.ok || !response.body) {
        enviarEventoSSE(res, {
          error: `Ollama respondió con estado ${response.status}. Verifica que ${OLLAMA_MODEL} esté activo.`,
        })
        res.end()
        return
      }

      const reader = response.body.getReader()
      const decoder = new TextDecoder()
      let buffer = ''
      let modeloFinal = OLLAMA_MODEL
      let acumulado = ''

      while (true) {
        const { done, value } = await reader.read()
        if (done) break

        buffer += decoder.decode(value, { stream: true })
        const lines = buffer.split('\n')
        buffer = lines.pop() ?? ''

        for (const line of lines) {
          const trimmed = line.trim()
          if (!trimmed) continue

          let chunk
          try {
            chunk = JSON.parse(trimmed)
          } catch {
            continue
          }

          if (typeof chunk?.model === 'string' && chunk.model.trim()) {
            modeloFinal = chunk.model.trim()
          }

          const delta = chunk?.message?.content
          if (typeof delta === 'string' && delta.length > 0) {
            acumulado += delta
            enviarEventoSSE(res, { delta, modelo: modeloFinal })
          }

          if (chunk?.done) {
            enviarEventoSSE(res, {
              done: true,
              modelo: modeloFinal,
              motor: 'ollama',
              vacio: !acumulado.trim(),
            })
          }
        }
      }

      if (!acumulado.trim()) {
        enviarEventoSSE(res, {
          error: 'Ollama devolvió una respuesta vacía. Intenta reformular tu pregunta.',
        })
      }
      res.end()
    } catch (error) {
      if (!res.writableEnded) {
        const esTimeout = esErrorTimeout(error)
        enviarEventoSSE(res, {
          error: esTimeout
            ? 'Ollama tardó demasiado en responder. Intenta con una pregunta más corta.'
            : 'No se pudo contactar con Ollama en http://127.0.0.1:11434.',
        })
        res.end()
      }
    } finally {
      clearTimeout(timer)
    }
    return
  }

  try {
    const response = await fetch(OLLAMA_CHAT_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(OLLAMA_TIMEOUT_MS),
    })

    if (!response.ok) {
      throw crearErrorOllama(`Ollama respondió con estado ${response.status}.`, 'HTTP')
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
      mensajeError = 'Ollama devolvió una respuesta vacía. Intenta reformular tu pregunta.'
    } else if (error?.codigoOllama === 'HTTP') {
      mensajeError = `Ollama respondió con un error al procesar la consulta. Verifica que el modelo ${OLLAMA_MODEL} esté disponible.`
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
      signal: AbortSignal.timeout(4_000),
    })

    if (!response.ok) {
      res.json({ ...base, ollama: 'error', modeloActivo: false, modelosDisponibles: [] })
      return
    }

    const data = await response.json()
    const modelos = Array.isArray(data?.models)
      ? data.models.map((modelo) => String(modelo?.name ?? '').trim()).filter(Boolean)
      : []
    const modeloActivo = modeloEstaDisponible(modelos, OLLAMA_MODEL)

    res.json({
      ...base,
      ollama: 'conectado',
      modeloActivo,
      modelosDisponibles: modelos,
    })
  } catch {
    res.json({ ...base, ollama: 'desconectado', modeloActivo: false, modelosDisponibles: [] })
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
    .map((producto) => {
      const cantidad = calcularCantidad(producto)
      return {
        ...producto,
        cantidad,
        costoEstimado: Number((cantidad * producto.precio).toFixed(2)),
      }
    })
    .filter((producto) => producto.cantidad > 0)
    .map((producto) => ({ ...producto, explicacion: explicacionLocal(producto) }))

  if (recomendaciones.length === 0) {
    res.json({ recomendaciones: [], motor: 'local', modelo: null, aviso: null })
    return
  }

  const cacheKey = JSON.stringify(
    recomendaciones.map((r) => [r.id, r.nombre, r.stock, r.stockMinimo, r.stockObjetivo, r.cantidad]),
  )
  const cached = cacheRecomendaciones.get(cacheKey)
  if (cached && Date.now() - cached.timestamp < CACHE_TTL_MS) {
    res.json(cached.payload)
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

    const payloadRespuesta = {
      recomendaciones: conExplicaciones,
      motor: usadasPorModelo ? 'ollama' : 'local',
      modelo: usadasPorModelo ? modelo : null,
      aviso: usadasPorModelo
        ? faltantes > 0
          ? 'Algunas explicaciones se completaron localmente para mantener respuesta rápida.'
          : null
        : 'Ollama no devolvió explicaciones utilizables; se muestran explicaciones locales.',
    }

    if (usadasPorModelo) {
      if (cacheRecomendaciones.size > 30) cacheRecomendaciones.clear()
      cacheRecomendaciones.set(cacheKey, { timestamp: Date.now(), payload: payloadRespuesta })
    }

    res.json(payloadRespuesta)
  } catch (error) {
    console.warn('No se pudo obtener explicaciones de Ollama:', error.message)
    const esTimeout = esErrorTimeout(error)
    const aviso = esTimeout
      ? 'Ollama tardó demasiado en responder; se muestran las cantidades calculadas y explicaciones locales.'
      : 'No se pudo obtener explicación de Ollama; se muestran las cantidades calculadas y explicaciones locales.'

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
  console.log(
    `Ollama configurado en ${OLLAMA_CHAT_URL} | modelo: ${OLLAMA_MODEL} | hilos: ${OLLAMA_THREADS} | keep_alive: ${OLLAMA_KEEP_ALIVE}`,
  )
})
