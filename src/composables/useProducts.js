import { ref, watch } from 'vue'

const STORAGE_KEY = 'aroma-camba:productos'
const MOVEMENTS_STORAGE_KEY = 'aroma-camba:movimientos'
const MAX_MOVEMENTS = 300
const TIPOS_MOVIMIENTO = ['entrada', 'salida', 'reposicion']

const seedProducts = [
  {
    id: 'prod-cunape',
    nombre: 'Cuñapé artesanal horneado',
    categoria: 'Horneados típicos',
    marca: 'Horno Don Jacinto',
    precio: 5,
    stock: 6,
    stockMinimo: 12,
    stockObjetivo: 36,
  },
  {
    id: 'prod-sonso',
    nombre: 'Sonso de yuca con queso criollo',
    categoria: 'Horneados típicos',
    marca: 'Horno Don Jacinto',
    precio: 12,
    stock: 18,
    stockMinimo: 8,
    stockObjetivo: 24,
  },
  {
    id: 'prod-empanada-arroz',
    nombre: 'Empanada de arroz cruceña',
    categoria: 'Horneados típicos',
    marca: 'Tradición Oriental',
    precio: 8,
    stock: 3,
    stockMinimo: 10,
    stockObjetivo: 25,
  },
  {
    id: 'prod-cafe-samaipata',
    nombre: 'Café Samaipata en grano 500 g',
    categoria: 'Cafés de origen',
    marca: 'Finca Altura Cruceña',
    precio: 85,
    stock: 2,
    stockMinimo: 4,
    stockObjetivo: 10,
  },
  {
    id: 'prod-cafe-yungueno',
    nombre: 'Café Yungueño molido 250 g',
    categoria: 'Cafés de origen',
    marca: 'Tostadores del Oriente',
    precio: 45,
    stock: 11,
    stockMinimo: 5,
    stockObjetivo: 15,
  },
  {
    id: 'prod-mocochinchi',
    nombre: 'Mocochinchi artesanal 500 ml',
    categoria: 'Bebidas locales',
    marca: 'Sabores del Piray',
    precio: 10,
    stock: 0,
    stockMinimo: 6,
    stockObjetivo: 20,
  },
  {
    id: 'prod-somo',
    nombre: 'Somó cruceño tradicional 500 ml',
    categoria: 'Bebidas locales',
    marca: 'Sabores del Piray',
    precio: 10,
    stock: 14,
    stockMinimo: 6,
    stockObjetivo: 18,
  },
  {
    id: 'prod-torta-achachairu',
    nombre: 'Torta de achachairú (porción)',
    categoria: 'Repostería regional',
    marca: 'Pastelería Tajibo',
    precio: 22,
    stock: 4,
    stockMinimo: 5,
    stockObjetivo: 12,
  },
]

function createId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return `producto-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`
}

function normalizarEnteroNoNegativo(value, fallback) {
  const numero = Number(value)
  if (!Number.isFinite(numero) || numero < 0) return fallback
  return Math.trunc(numero)
}

function normalizeProduct(entry = {}) {
  const precio = Number(entry.precio)
  const stock = Number(entry.stock)
  const stockNormalizado = Number.isFinite(stock) && stock > 0 ? Math.trunc(stock) : 0
  const stockMinimo = normalizarEnteroNoNegativo(entry.stockMinimo, 4)
  const stockObjetivo = Math.max(
    normalizarEnteroNoNegativo(entry.stockObjetivo, Math.max(stockMinimo, stockNormalizado)),
    stockMinimo,
  )

  return {
    id: typeof entry.id === 'string' && entry.id ? entry.id : createId(),
    nombre: String(entry.nombre ?? '').trim(),
    categoria: String(entry.categoria ?? '').trim(),
    marca: String(entry.marca ?? '').trim(),
    precio: Number.isFinite(precio) && precio >= 0 ? precio : 0,
    stock: stockNormalizado,
    stockMinimo,
    stockObjetivo,
  }
}

function cloneSeedProducts() {
  return seedProducts.map((product) => ({ ...product }))
}

function loadProducts() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return cloneSeedProducts()

    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return cloneSeedProducts()

    return parsed
      .filter((entry) => entry && typeof entry === 'object')
      .map(normalizeProduct)
      .filter((product) => product.nombre && product.categoria)
  } catch (error) {
    console.warn('No se pudo leer el inventario guardado; se usan datos de ejemplo.', error)
    return cloneSeedProducts()
  }
}

function saveProducts(items) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(items))
  } catch (error) {
    console.warn('No se pudo guardar el inventario en localStorage.', error)
  }
}

function normalizeMovement(entry) {
  if (!entry || typeof entry !== 'object') return null

  const tipo = String(entry.tipo ?? '').trim()
  if (!TIPOS_MOVIMIENTO.includes(tipo)) return null

  const cantidad = normalizarEnteroNoNegativo(entry.cantidad, 0)
  if (cantidad <= 0) return null

  const fecha = typeof entry.fecha === 'string' ? entry.fecha : new Date().toISOString()

  return {
    id: typeof entry.id === 'string' && entry.id ? entry.id : createId(),
    productoId: String(entry.productoId ?? ''),
    productoNombre: String(entry.productoNombre ?? 'Producto').trim() || 'Producto',
    tipo,
    cantidad,
    stockAnterior: normalizarEnteroNoNegativo(entry.stockAnterior, 0),
    stockNuevo: normalizarEnteroNoNegativo(entry.stockNuevo, 0),
    fecha,
  }
}

function loadMovements() {
  try {
    const raw = localStorage.getItem(MOVEMENTS_STORAGE_KEY)
    if (!raw) return []

    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []

    return parsed.map(normalizeMovement).filter(Boolean).slice(0, MAX_MOVEMENTS)
  } catch (error) {
    console.warn('No se pudo leer el historial de movimientos; se inicia vacío.', error)
    return []
  }
}

function saveMovements(items) {
  try {
    localStorage.setItem(MOVEMENTS_STORAGE_KEY, JSON.stringify(items))
  } catch (error) {
    console.warn('No se pudo guardar el historial de movimientos en localStorage.', error)
  }
}

const products = ref(loadProducts())
saveProducts(products.value)

const movimientos = ref(loadMovements())
saveMovements(movimientos.value)

watch(
  products,
  (value) => {
    saveProducts(value)
  },
  { deep: true },
)

watch(
  movimientos,
  (value) => {
    saveMovements(value)
  },
  { deep: true },
)

function registrarMovimiento({ producto, tipo, cantidad, stockAnterior, stockNuevo }) {
  const movimiento = {
    id: createId(),
    productoId: producto.id,
    productoNombre: producto.nombre,
    tipo,
    cantidad,
    stockAnterior,
    stockNuevo,
    fecha: new Date().toISOString(),
  }

  movimientos.value = [movimiento, ...movimientos.value].slice(0, MAX_MOVEMENTS)
  return movimiento
}

function addProduct(data) {
  const product = normalizeProduct({ ...data, id: createId() })
  products.value = [...products.value, product]
  return product
}

function updateProduct(id, changes) {
  const current = products.value.find((product) => product.id === id)
  if (!current) return null

  const updated = normalizeProduct({ ...current, ...changes, id })
  products.value = products.value.map((product) => (product.id === id ? updated : product))
  return updated
}

function removeProduct(id) {
  const exists = products.value.some((product) => product.id === id)
  if (!exists) return false

  products.value = products.value.filter((product) => product.id !== id)
  return true
}

function ajustarStock(id, delta, tipo) {
  const current = products.value.find((product) => product.id === id)
  if (!current) return null

  const stockNuevo = Math.max(0, current.stock + delta)
  if (stockNuevo === current.stock) return null

  const actualizado = { ...current, stock: stockNuevo }
  products.value = products.value.map((product) => (product.id === id ? actualizado : product))

  registrarMovimiento({
    producto: actualizado,
    tipo,
    cantidad: Math.abs(stockNuevo - current.stock),
    stockAnterior: current.stock,
    stockNuevo,
  })

  return {
    producto: actualizado,
    cantidad: Math.abs(stockNuevo - current.stock),
    stockAnterior: current.stock,
    stockNuevo,
  }
}

function registrarEntrada(id, cantidad = 1) {
  const unidades = Math.max(1, Math.trunc(Number(cantidad) || 1))
  return ajustarStock(id, unidades, 'entrada')
}

function registrarSalida(id, cantidad = 1) {
  const unidades = Math.max(1, Math.trunc(Number(cantidad) || 1))
  return ajustarStock(id, -unidades, 'salida')
}

function reponerProducto(id) {
  const current = products.value.find((product) => product.id === id)
  if (!current) return null

  const stockObjetivo = Math.max(current.stockObjetivo, current.stockMinimo)
  const cantidad = stockObjetivo - current.stock
  if (cantidad <= 0) return null

  const actualizado = { ...current, stock: stockObjetivo }
  products.value = products.value.map((product) => (product.id === id ? actualizado : product))

  registrarMovimiento({
    producto: actualizado,
    tipo: 'reposicion',
    cantidad,
    stockAnterior: current.stock,
    stockNuevo: stockObjetivo,
  })

  return {
    producto: actualizado,
    cantidad,
    stockAnterior: current.stock,
    stockNuevo: stockObjetivo,
  }
}

function reponerTodo() {
  const ahora = new Date().toISOString()
  const nuevosMovimientos = []
  const repuestos = []
  let totalUnidades = 0

  const actualizados = products.value.map((current) => {
    if (current.stock > current.stockMinimo) return current

    const stockObjetivo = Math.max(current.stockObjetivo, current.stockMinimo)
    const cantidad = stockObjetivo - current.stock
    if (cantidad <= 0) return current

    const actualizado = { ...current, stock: stockObjetivo }
    totalUnidades += cantidad
    repuestos.push({
      id: current.id,
      nombre: current.nombre,
      cantidad,
      stockNuevo: stockObjetivo,
    })
    nuevosMovimientos.push({
      id: createId(),
      productoId: current.id,
      productoNombre: current.nombre,
      tipo: 'reposicion',
      cantidad,
      stockAnterior: current.stock,
      stockNuevo: stockObjetivo,
      fecha: ahora,
    })

    return actualizado
  })

  if (nuevosMovimientos.length === 0) {
    return { repuestos: [], totalUnidades: 0, cantidadProductos: 0 }
  }

  products.value = actualizados
  movimientos.value = [...nuevosMovimientos, ...movimientos.value].slice(0, MAX_MOVEMENTS)

  return {
    repuestos,
    totalUnidades,
    cantidadProductos: repuestos.length,
  }
}

export {
  addProduct,
  movimientos,
  products,
  registrarEntrada,
  registrarSalida,
  removeProduct,
  reponerProducto,
  reponerTodo,
  updateProduct,
}
