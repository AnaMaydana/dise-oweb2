import express from 'express'

const HOST = '127.0.0.1'
const PORT = Number(process.env.PORT) || 3001
const OLLAMA_BASE_URL = process.env.OLLAMA_BASE_URL || 'http://127.0.0.1:11434'
const OLLAMA_CHAT_URL = process.env.OLLAMA_URL || `${OLLAMA_BASE_URL}/api/chat`
const OLLAMA_MODEL = process.env.OLLAMA_MODEL || 'qwen2.5-coder:1.5b'
const OLLAMA_KEEP_ALIVE = process.env.OLLAMA_KEEP_ALIVE || '1h'
const OLLAMA_THREADS = Number(process.env.OLLAMA_THREADS) || 3
const OLLAMA_TIMEOUT_MS = 90_000
const MAX_PRODUCTS = 200
const MAX_PRODUCTOS_CONTEXTO = 40
const MAX_EXPLICACIONES_MODELO = 5
const MAX_EXPLICACION = 220
const MAX_MENSAJE = 600
const MAX_HISTORIAL = 4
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

  const nombre = String(entry.nombre ?? '').trim().slice(0, 90)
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
    categoria: String(entry.categoria ?? '').trim().slice(0, 35),
    marca: String(entry.marca ?? '').trim().slice(0, 45),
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
 * Contexto pre-clasificado (una línea limpia por producto) para máxima precisión en modelos 1.5B.
 */
function construirContextoCompacto(productos, productosDestacados = []) {
  if (productos.length === 0) return 'Inventario vacío (0 productos).'

  const totalU = productos.reduce((acc, p) => acc + p.stock, 0)
  const valorBs = productos.reduce((acc, p) => acc + p.precio * p.stock, 0)

  const agotados = productos.filter((p) => p.stock === 0)
  const bajoMinimo = productos.filter((p) => p.stock > 0 && p.stock <= p.stockMinimo)
  const optimos = productos.filter((p) => p.stock > p.stockMinimo)

  const fmt = (p) => {
    const falta = Math.max(0, p.stockObjetivo - p.stock)
    const meta = [p.categoria, p.marca].filter(Boolean).join(' · ')
    const extra = p.stock <= p.stockMinimo ? `, reponer ${falta} u.` : ''
    return `- ${p.nombre}${meta ? ` [${meta}]` : ''} | precio: Bs.${p.precio} | stock actual: ${p.stock} u. | mín: ${p.stockMinimo} | obj: ${p.stockObjetivo}${extra}`
  }

  const bloques = [
    `RESUMEN: ${productos.length} productos, ${totalU} unidades en total, valor total Bs.${valorBs.toFixed(2)}.`,
    agotados.length
      ? `AGOTADOS (stock 0):\n${agotados.map(fmt).join('\n')}`
      : 'AGOTADOS (stock 0): ninguno.',
    bajoMinimo.length
      ? `BAJO STOCK MÍNIMO (requieren reposición):\n${bajoMinimo.map(fmt).join('\n')}`
      : 'BAJO STOCK MÍNIMO: ninguno.',
    optimos.length
      ? `STOCK ÓPTIMO:\n${optimos.map(fmt).join('\n')}`
      : 'STOCK ÓPTIMO: ninguno.',
  ]

  if (productosDestacados.length > 0) {
    const detalle = productosDestacados.map((p) => {
      const falta = p.stock <= p.stockMinimo ? Math.max(0, p.stockObjetivo - p.stock) : 0
      const estado =
        p.stock === 0 ? 'Agotado' : p.stock <= p.stockMinimo ? 'Bajo stock mínimo' : 'Stock óptimo'
      return `- ${p.nombre}: stock actual = ${p.stock} u., precio = Bs.${p.precio}, stock mínimo = ${p.stockMinimo} u., stock objetivo = ${p.stockObjetivo} u., estado = ${estado}, unidades por reponer = ${falta} u.`
    })

    bloques.push(
      `DATO EXACTO DEL PRODUCTO CONSULTADO (usa exclusivamente estas cifras exactas, sin sumar ni modificar números):\n${detalle.join('\n')}`,
    )
  }

  return bloques.join('\n\n')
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
      recomendacion.precio,
      Math.round(recomendacion.costoEstimado ?? 0),
    ]
      .filter((numero) => Number.isFinite(Number(numero)))
      .map((numero) => String(Number(numero))),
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
    format: {
      type: 'object',
      properties: {
        explicaciones: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              id: { type: 'string' },
              explicacion: { type: 'string' },
            },
            required: ['id', 'explicacion'],
          },
        },
      },
      required: ['explicaciones'],
    },
    options: {
      temperature: 0.1,
      num_ctx: 2048,
      num_thread: OLLAMA_THREADS,
      num_predict: 500,
    },
    messages: [
      {
        role: 'system',
        content:
          'Eres el asistente de inventario de Aroma Camba. Para cada producto recibido devuelve exactamente su mismo "id" y una "explicacion" breve en español (máximo 16 palabras) justificando la reposición usando solo los números entregados (stock, min, obj, reponer), sin inventar otras cifras. Responde únicamente con JSON válido.',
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

const MENSAJE_FUERA_DE_DOMINIO =
  'Solo puedo ayudarte con consultas sobre el inventario de Aroma Camba (productos, stock, precios en Bs., categorías y reposición).'

const STOPWORDS_ES = new Set([
  'con', 'del', 'las', 'los', 'por', 'para', 'una', 'uno', 'unos', 'unas',
  'que', 'mas', 'sin', 'sobre', 'entre', 'desde', 'hasta', 'como', 'donde',
  'cuando', 'cual', 'cuales', 'quien', 'quienes', 'esto', 'esta', 'estos',
  'estas', 'ese', 'esa', 'esos', 'esas', 'porcion', 'tipo', 'sabor',
])

const PALABRAS_DOMINIO_INVENTARIO = new Set([
  'aroma', 'camba', 'inventario', 'stock', 'almacen', 'deposito', 'bodega',
  'existencia', 'existencias', 'disponible', 'disponibles', 'disponibilidad',
  'catalogo', 'producto', 'productos', 'item', 'items', 'articulo', 'articulos',
  'mercaderia', 'mercancia', 'reponer', 'reponerlo', 'reponerlos', 'reponerlas',
  'reposicion', 'abastecer', 'abastecimiento', 'resurtir', 'faltan', 'falta',
  'faltante', 'faltantes', 'agotado', 'agotados', 'agotada', 'agotadas',
  'agotar', 'agotarse', 'critico', 'criticos', 'critica', 'criticas',
  'urgente', 'urgentes', 'minimo', 'minimos', 'objetivo', 'optimo', 'optimos',
  'precio', 'precios', 'cuesta', 'cuestan', 'costar', 'costo', 'costos',
  'valorizacion', 'valoracion', 'boliviano', 'bolivianos',
  'caro', 'caros', 'cara', 'caras', 'barato', 'baratos', 'barata', 'baratas',
  'economico', 'economicos', 'unidad', 'unidades', 'inversion', 'invertir',
  'presupuesto', 'compra', 'compras', 'comprar', 'pedido', 'pedidos',
  'kardex', 'movimiento', 'movimientos', 'venta', 'ventas', 'vender',
  'categoria', 'categorias', 'productor', 'productores', 'proveedor',
  'proveedores', 'csv', 'exportar', 'horneado', 'horneados', 'reposteria',
  'bebida', 'bebidas', 'cafe', 'cafes', 'cafeteria',
])

const FRASES_DOMINIO_INVENTARIO = [
  /\bbs\.?\b/,
  /\b(bajo\s+(stock|minimo)|stock\s+bajo)\b/,
  /\b(cuanto|cuantos|cuantas|que)\s+(me\s+|nos\s+)?quedan?\b/,
  /\bvalor(\s+total)?\s+(del?\s+)?(inventario|stock|almacen)\b/,
  /\b(entradas?|salidas?)\s+(de\s+)?(stock|inventario|producto|productos|almacen)\b/,
  /\bregistrar\s+(una\s+)?(entrada|salida)\b/,
  /\bmarcas?\s+(hay|tienen|manejan|venden|disponibles|del?\s+inventario|del?\s+catalogo)\b/,
]

const PATRONES_FUERA_DE_DOMINIO = [
  /\b(python|javascript|typescript|java|c\+\+|csharp|php|ruby|golang|rust|html|css|sql|mysql|postgres|mongodb|react|angular|vue|node|express|docker|kubernetes|linux|ubuntu|windows|bash|terminal|git|github|algoritmo|compilador|programacion|programar|codigo|script|bucle|regex|base de datos)\b/,
  /\b(capital de|presidente|elecciones|politica|partido politico|futbol|mundial|champions|deporte|pelicula|peliculas|netflix|cancion|canciones|musica|poema|poesia|cuento|novela|chiste|chistes|broma|adivinanza|horoscopo|zodiaco|clima|pronostico del tiempo|lluvia|temperatura|planeta|planetas|universo|galaxia|dinosaurio|guerra mundial|historia\s+del?|biografia|quien fue|quien invento|quien descubrio|quien escribio|traduce|traduceme|traduccion|en ingles|en frances|en aleman|en portugues)\b/,
  /\b(ecuacion|ecuaciones|derivada|integral|raiz cuadrada|teorema|pitagoras|algebra|geometria|trigonometria|fisica cuantica|quimica|fotosintesis|biologia|anatomia|medicina|enfermedad|sintomas|dolor de cabeza)\b/,
  /\b(receta|recetas|ingredientes para hacer|como preparar|como cocinar|como se hace|como se prepara|paso a paso para hacer)\b/,
  /\b(bitcoin|criptomoneda|dolar|dolares|euro|euros|iphone|samsung|automovil|auto|autos|carro|carros|moto|motos|vuelo|vuelos|hotel|hoteles)\b/,
]

const PATRON_SEGUIMIENTO_CORTO =
  /^(y\s+)?(del?|los|las|el|la|ese|esa|esos|esas|este|esta|estos|estas|primero|segundo|tercero|ultimo|anterior|siguiente|otro|otros|todos|todas|cual|cuales|cuanto|cuantos|cuantas|mas detalle|mas detalles|detalla|amplia)\b/

function normalizarTexto(texto) {
  return String(texto ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

function extraerTokens(texto) {
  return normalizarTexto(texto)
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
}

function raizSimple(token) {
  if (token.length > 4 && token.endsWith('es')) return token.slice(0, -2)
  if (token.length > 3 && token.endsWith('s')) return token.slice(0, -1)
  return token
}

function construirVocabularioProductos(productos) {
  const tokens = new Set()
  const raices = new Set()

  for (const p of productos) {
    const campos = [p.nombre, p.categoria, p.marca]
    for (const campo of campos) {
      for (const token of extraerTokens(campo)) {
        if (token.length < 3 || /^\d+$/.test(token) || STOPWORDS_ES.has(token)) continue
        tokens.add(token)
        raices.add(raizSimple(token))
      }
    }
  }

  return { tokens, raices }
}

function esRespuestaFueraDeDominio(texto) {
  return normalizarTexto(texto).includes('solo puedo ayudarte con consultas sobre el inventario')
}

function esConsultaSobreInventario(mensaje, productos, historial = []) {
  const texto = normalizarTexto(mensaje)
  if (!texto) return false

  if (PATRONES_FUERA_DE_DOMINIO.some((patron) => patron.test(texto))) {
    return false
  }

  if (FRASES_DOMINIO_INVENTARIO.some((patron) => patron.test(texto))) {
    return true
  }

  const tokensMensaje = extraerTokens(texto)
  const vocabularioProductos = construirVocabularioProductos(productos)

  for (const token of tokensMensaje) {
    if (PALABRAS_DOMINIO_INVENTARIO.has(token)) return true
    if (vocabularioProductos.tokens.has(token)) return true
    if (token.length >= 4 && vocabularioProductos.raices.has(raizSimple(token))) return true
  }

  const ultimoAsistente = [...historial].reverse().find((item) => item.role === 'assistant')
  const tieneContextoValido =
    Boolean(ultimoAsistente) && !esRespuestaFueraDeDominio(ultimoAsistente.content)

  if (tieneContextoValido && tokensMensaje.length <= 6 && PATRON_SEGUIMIENTO_CORTO.test(texto)) {
    return true
  }

  return false
}

function filtrarHistorialValido(historial) {
  const resultado = []
  for (let i = 0; i < historial.length; i += 1) {
    const actual = historial[i]
    const siguiente = historial[i + 1]
    if (actual.role === 'user' && siguiente?.role === 'assistant' && esRespuestaFueraDeDominio(siguiente.content)) {
      i += 1
      continue
    }
    if (actual.role === 'assistant' && esRespuestaFueraDeDominio(actual.content)) {
      continue
    }
    resultado.push(actual)
  }
  return resultado
}

function buscarProductosMencionados(mensaje, productos) {
  const texto = normalizarTexto(mensaje)
  if (!texto || productos.length === 0) return []

  const tokensMensaje = new Set(
    extraerTokens(texto).filter(
      (token) =>
        token.length >= 3 &&
        !/^\d+$/.test(token) &&
        !STOPWORDS_ES.has(token) &&
        !PALABRAS_DOMINIO_INVENTARIO.has(token),
    ),
  )
  const raicesMensaje = new Set([...tokensMensaje].map(raizSimple))

  const puntuados = []
  for (const p of productos) {
    const nombreNorm = normalizarTexto(p.nombre)
    if (!nombreNorm) continue

    if (texto.includes(nombreNorm)) {
      puntuados.push({ producto: p, score: 100 })
      continue
    }

    const tokensNombre = extraerTokens(nombreNorm).filter(
      (token) => token.length >= 3 && !/^\d+$/.test(token) && !STOPWORDS_ES.has(token),
    )

    let coincidencias = 0
    for (const token of tokensNombre) {
      if (tokensMensaje.has(token) || (token.length >= 4 && raicesMensaje.has(raizSimple(token)))) {
        coincidencias += 1
      }
    }

    if (coincidencias > 0) {
      puntuados.push({ producto: p, score: coincidencias })
    }
  }

  if (puntuados.length === 0) return []

  puntuados.sort((a, b) => b.score - a.score)
  const mejorScore = puntuados[0].score
  const umbral = mejorScore >= 100 ? 100 : Math.max(1, mejorScore - 1)

  return puntuados
    .filter((item) => item.score >= umbral)
    .slice(0, 4)
    .map((item) => item.producto)
}

const SYSTEM_ASISTENTE =
  'Eres exclusivamente el asistente de inventario de Aroma Camba (café y horneados de Santa Cruz, Bolivia). ' +
  'Regla estricta: SOLO puedes responder preguntas sobre el inventario de Aroma Camba usando únicamente los datos actuales del inventario adjunto (productos, categorías, marcas, precios en Bs., stock, stock mínimo, stock objetivo, agotados y reposición). ' +
  `Si la pregunta no trata sobre el inventario de Aroma Camba o pide código, recetas, matemáticas externas, cultura general, chistes u otros temas ajenos al proyecto, responde ÚNICAMENTE con esta frase exacta y nada más: "${MENSAJE_FUERA_DE_DOMINIO}" ` +
  'Para consultas válidas del inventario, copia las cifras exactas (stock actual, precios en Bs., mínimos y objetivos) tal como figuran en el inventario adjunto, sin sumar ni inventar números. Responde en español claro, directo y breve (2 a 4 líneas o viñetas cortas).'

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

  if (!esConsultaSobreInventario(mensaje, productos, historial)) {
    if (quiereStream) {
      res.setHeader('Content-Type', 'text/event-stream; charset=utf-8')
      res.setHeader('Cache-Control', 'no-cache, no-transform')
      res.setHeader('Connection', 'keep-alive')
      res.setHeader('X-Accel-Buffering', 'no')
      res.flushHeaders?.()
      enviarEventoSSE(res, { delta: MENSAJE_FUERA_DE_DOMINIO, modelo: OLLAMA_MODEL })
      enviarEventoSSE(res, {
        done: true,
        modelo: OLLAMA_MODEL,
        motor: 'filtro-dominio',
        vacio: false,
      })
      res.end()
      return
    }

    res.json({
      respuesta: MENSAJE_FUERA_DE_DOMINIO,
      modelo: OLLAMA_MODEL,
      motor: 'filtro-dominio',
    })
    return
  }

  const historialValido = filtrarHistorialValido(historial)
  const productosDestacados = buscarProductosMencionados(mensaje, productos)
  const contextoInventario = construirContextoCompacto(productos, productosDestacados)

  const payload = {
    model: OLLAMA_MODEL,
    stream: quiereStream,
    keep_alive: OLLAMA_KEEP_ALIVE,
    options: {
      temperature: 0,
      top_p: 0.9,
      repeat_penalty: 1.05,
      num_ctx: 2048,
      num_thread: OLLAMA_THREADS,
      num_predict: 160,
    },
    messages: [
      {
        role: 'system',
        content: `${SYSTEM_ASISTENTE}\n\n${contextoInventario}`,
      },
      ...historialValido,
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
          error: `Ollama respondió con estado ${response.status}. Verifica que ${OLLAMA_MODEL} esté disponible.`,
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
    const mensajeError = esTimeout
      ? 'Ollama tardó demasiado en responder. Intenta nuevamente.'
      : `No se pudo obtener respuesta de Ollama (${OLLAMA_MODEL}).`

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
    recomendaciones.map((r) => [
      r.id,
      r.nombre,
      r.precio,
      r.costoEstimado,
      r.stock,
      r.stockMinimo,
      r.stockObjetivo,
      r.cantidad,
    ]),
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
