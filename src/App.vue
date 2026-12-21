<script setup>
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import AsistenteIA from './components/AsistenteIA.vue'
import CatalogoVisual from './components/CatalogoVisual.vue'
import OllamaStatusBadge from './components/OllamaStatusBadge.vue'
import ProductForm from './components/ProductForm.vue'
import ProductList from './components/ProductList.vue'
import ResumenInventario from './components/ResumenInventario.vue'
import ThemeToggle from './components/ThemeToggle.vue'
import { notificarCambioInventario } from './composables/useChat'
import {
  addProduct,
  exportarCSV,
  movimientos,
  products,
  registrarEntrada,
  registrarSalida,
  removeProduct,
  reponerProducto,
  reponerTodo,
  restablecerCatalogo,
  updateProduct,
} from './composables/useProducts'
import { MODELO_IA } from './services/asistente'
import { solicitarRecomendaciones } from './services/recomendaciones'
import { formatDateTime, formatPrice } from './utils/format'

const activeTab = ref('panel') // 'panel' | 'gestion' | 'reposicion' | 'kardex' | 'asistente'
const chatDrawerOpen = ref(false)
const search = ref('')
const categoriaFiltro = ref('')
const estadoStockFiltro = ref('todos') // 'todos' | 'critico' | 'optimo'
const filtroMovimiento = ref('todos')
const busquedaKardex = ref('')
const editingProduct = ref(null)
const notification = ref(null)

const sugerencias = ref([])
const sugerenciasAviso = ref('')
const sugerenciasError = ref('')
const sugerenciasCargando = ref(false)
const sugerenciasMotor = ref('local')
const sugerenciasModelo = ref('')
const sugerenciasSolicitadas = ref(false)
const pendienteRefrescoIA = ref(false)

let notificationTimer = null
let refrescoIATimer = null
let sugerenciasRequestId = 0

const productosFirmaIA = computed(() =>
  JSON.stringify(
    products.value.map((p) => [
      p.id,
      p.nombre,
      p.categoria,
      p.marca,
      p.precio,
      p.stock,
      p.stockMinimo,
      p.stockObjetivo,
    ]),
  ),
)

const categorias = computed(() =>
  [...new Set(products.value.map((product) => product.categoria).filter(Boolean))].sort((a, b) =>
    a.localeCompare(b, 'es'),
  ),
)

const filteredProducts = computed(() => {
  const term = search.value.trim().toLowerCase()

  return products.value.filter((product) => {
    if (categoriaFiltro.value && product.categoria !== categoriaFiltro.value) return false
    if (estadoStockFiltro.value === 'critico' && product.stock > product.stockMinimo) return false
    if (estadoStockFiltro.value === 'optimo' && product.stock <= product.stockMinimo) return false
    if (!term) return true

    return [product.nombre, product.marca, product.categoria, product.descripcion].some((value) =>
      String(value ?? '').toLowerCase().includes(term),
    )
  })
})

const totalUnidades = computed(() =>
  products.value.reduce((total, product) => total + product.stock, 0),
)

const valorInventario = computed(() =>
  products.value.reduce((total, product) => total + product.precio * product.stock, 0),
)

const productosCriticos = computed(() =>
  products.value.filter((product) => product.stock <= product.stockMinimo),
)

const unidadesPorReponer = computed(() =>
  productosCriticos.value.reduce(
    (acc, product) => acc + Math.max(0, product.stockObjetivo - product.stock),
    0,
  ),
)

const costoPendienteReposicion = computed(() =>
  productosCriticos.value.reduce(
    (acc, product) => acc + Math.max(0, product.stockObjetivo - product.stock) * product.precio,
    0,
  ),
)

const saludInventarioPct = computed(() => {
  if (products.value.length === 0) return 100
  const sanos = products.value.length - productosCriticos.value.length
  return Math.round((sanos / products.value.length) * 100)
})

const costoTotalReposicion = computed(() =>
  sugerencias.value.reduce((acc, item) => acc + (Number(item.costoEstimado) || 0), 0),
)

const hasFilters = computed(() =>
  Boolean(search.value.trim() || categoriaFiltro.value || estadoStockFiltro.value !== 'todos'),
)

const resumenKardex = computed(() => {
  let entradas = 0
  let salidas = 0
  let reposiciones = 0

  for (const m of movimientos.value) {
    if (m.tipo === 'entrada') entradas += 1
    else if (m.tipo === 'salida') salidas += 1
    else if (m.tipo === 'reposicion') reposiciones += 1
  }

  return {
    total: movimientos.value.length,
    entradas,
    salidas,
    reposiciones,
  }
})

const movimientosFiltrados = computed(() => {
  const term = busquedaKardex.value.trim().toLowerCase()
  const base = movimientos.value.filter((m) => {
    if (filtroMovimiento.value !== 'todos' && m.tipo !== filtroMovimiento.value) return false
    if (!term) return true
    return String(m.productoNombre ?? '').toLowerCase().includes(term)
  })
  return base.slice(0, 50)
})

const emptyMessage = computed(() =>
  products.value.length === 0
    ? 'Aún no hay ítems registrados. Agrega el primero en la pestaña Gestión y Tabla.'
    : 'Ningún ítem coincide con la búsqueda o los filtros activos.',
)

const etiquetasMovimiento = {
  entrada: 'Entrada',
  salida: 'Salida',
  reposicion: 'Reposición',
}

function etiquetaMovimiento(tipo) {
  return etiquetasMovimiento[tipo] || tipo
}

function notify(message, type = 'success') {
  notification.value = { message, type }
  clearTimeout(notificationTimer)
  notificationTimer = setTimeout(() => {
    notification.value = null
  }, 4200)
}

function abrirChatbotCompleto() {
  chatDrawerOpen.value = false
  activeTab.value = 'asistente'
}

function handleSubmit(data) {
  if (editingProduct.value) {
    updateProduct(editingProduct.value.id, data)
    notify(`«${data.nombre}» se actualizó correctamente en el inventario.`)
    editingProduct.value = null
    return
  }

  addProduct(data)
  notify(`«${data.nombre}» se registró en el inventario de Aroma Camba.`)
}

function handleEdit(product) {
  editingProduct.value = { ...product }
  activeTab.value = 'gestion'
}

function handleCancel() {
  editingProduct.value = null
}

function handleRemove(product) {
  const confirmed = window.confirm(
    `¿Eliminar «${product.nombre}» del inventario? Esta acción no se puede deshacer.`,
  )
  if (!confirmed) return

  removeProduct(product.id)
  if (editingProduct.value && editingProduct.value.id === product.id) {
    editingProduct.value = null
  }
  notify(`«${product.nombre}» se eliminó del inventario.`, 'danger')
}

function clearFilters() {
  search.value = ''
  categoriaFiltro.value = ''
  estadoStockFiltro.value = 'todos'
}

function handleSalida(product) {
  const result = registrarSalida(product.id)
  if (!result) {
    notify(`«${product.nombre}» no tiene existencias disponibles.`, 'danger')
    return
  }
  notify(
    `Salida registrada: «${product.nombre}» −1 u. (stock ${result.stockAnterior} → ${result.stockNuevo}).`,
  )
}

function handleEntrada(product) {
  const result = registrarEntrada(product.id)
  if (!result) return
  notify(
    `Entrada registrada: «${product.nombre}» +1 u. (stock ${result.stockAnterior} → ${result.stockNuevo}).`,
  )
}

function handleAplicarReposicion(item) {
  const result = reponerProducto(item.id)
  if (!result) {
    notify(`«${item.nombre}» ya alcanzó su stock objetivo.`, 'info')
    return
  }
  sugerencias.value = sugerencias.value.filter((sugerencia) => sugerencia.id !== item.id)
  notify(
    `Reposición aplicada: «${item.nombre}» +${result.cantidad} u. (stock ${result.stockAnterior} → ${result.stockNuevo}).`,
  )
}

function handleReponerTodo() {
  const result = reponerTodo()
  if (result.cantidadProductos === 0) {
    notify('No hay ítems pendientes de reposición.', 'info')
    return
  }
  const repuestosIds = new Set(result.repuestos.map((item) => item.id))
  sugerencias.value = sugerencias.value.filter((item) => !repuestosIds.has(item.id))
  notify(
    `Reposición automática aplicada a ${result.cantidadProductos} ítem(s) (+${result.totalUnidades} u.).`,
  )
}

function handleExportarCSV() {
  exportarCSV()
  notify('Inventario exportado en formato CSV.')
}

function handleRestablecer() {
  if (!window.confirm('¿Restaurar los 8 ítems iniciales y limpiar el Kardex de movimientos?')) return
  restablecerCatalogo()
  sugerencias.value = []
  sugerenciasSolicitadas.value = false
  notify('Inventario inicial de Aroma Camba restaurado.')
}

async function ejecutarAnalisisIA({ cambiarPestana = false } = {}) {
  if (cambiarPestana) {
    activeTab.value = 'reposicion'
  }

  clearTimeout(refrescoIATimer)
  pendienteRefrescoIA.value = false
  sugerenciasSolicitadas.value = true

  if (productosCriticos.value.length === 0) {
    sugerenciasRequestId += 1
    sugerencias.value = []
    sugerenciasError.value = ''
    sugerenciasAviso.value = ''
    sugerenciasCargando.value = false
    return
  }

  const requestId = ++sugerenciasRequestId
  sugerenciasCargando.value = true
  sugerenciasError.value = ''
  sugerenciasAviso.value = ''

  try {
    const data = await solicitarRecomendaciones(products.value)
    if (requestId !== sugerenciasRequestId) return

    sugerencias.value = Array.isArray(data?.recomendaciones) ? data.recomendaciones : []
    sugerenciasAviso.value = data?.aviso ?? ''
    sugerenciasMotor.value = data?.motor === 'ollama' ? 'ollama' : 'local'
    sugerenciasModelo.value =
      typeof data?.modelo === 'string' && data.modelo.trim() ? data.modelo.trim() : ''
  } catch (error) {
    if (requestId !== sugerenciasRequestId) return
    sugerencias.value = []
    sugerenciasError.value = error?.message || 'No se pudieron obtener las recomendaciones.'
  } finally {
    if (requestId === sugerenciasRequestId) {
      sugerenciasCargando.value = false
    }
  }
}

async function handleSuggest() {
  await ejecutarAnalisisIA({ cambiarPestana: true })
}

watch(productosFirmaIA, () => {
  // Sincronizar Chatbot IA con los datos actualizados del inventario
  notificarCambioInventario()

  // Invalidar recomendaciones obsoletas y refrescar automáticamente con Ollama
  if (!sugerenciasSolicitadas.value) return

  clearTimeout(refrescoIATimer)
  sugerencias.value = []
  sugerenciasAviso.value = ''
  sugerenciasError.value = ''

  if (productosCriticos.value.length === 0) {
    sugerenciasRequestId += 1
    sugerenciasCargando.value = false
    pendienteRefrescoIA.value = false
    return
  }

  if (activeTab.value === 'reposicion') {
    sugerenciasCargando.value = true
    refrescoIATimer = setTimeout(() => {
      ejecutarAnalisisIA({ cambiarPestana: false })
    }, 450)
  } else {
    pendienteRefrescoIA.value = true
  }
})

watch(activeTab, (tab) => {
  if (tab === 'reposicion' && pendienteRefrescoIA.value) {
    ejecutarAnalisisIA({ cambiarPestana: false })
  }
})

onBeforeUnmount(() => {
  clearTimeout(notificationTimer)
  clearTimeout(refrescoIATimer)
})
</script>

<template>
  <!-- VISTA CHATBOT EN PÁGINA COMPLETA -->
  <div v-if="activeTab === 'asistente'" class="chatbot-page">
    <AsistenteIA
      mode="full"
      :productos="products"
      @volver="activeTab = 'panel'"
    />
  </div>

  <!-- VISTA PRINCIPAL DEL SISTEMA DE INVENTARIO -->
  <div v-else class="app-shell">
    <header class="hero-banner">
      <div class="hero-overlay">
        <div class="hero-utility-bar">
          <ThemeToggle variant="hero" />
          <div class="hero-status">
            <OllamaStatusBadge />
          </div>
        </div>

        <div class="hero-top">
          <div class="hero-brand">
            <span class="hero-eyebrow">Santa Cruz de la Sierra · Sistema de Inventario</span>
            <h1>Aroma Camba — Almacén e Inventario</h1>
            <p class="hero-subtitle">
              Control visual de existencias, gestión de catálogo, reposición inteligente y registro
              automático de movimientos (Kardex) con IA local en Ollama.
            </p>
            <div class="hero-badges">
              <span class="model-chip">
                <span class="chip-dot" aria-hidden="true"></span>
                Modelo IA: <strong>{{ MODELO_IA }}</strong>
              </span>
              <button type="button" class="btn btn--hero" @click="abrirChatbotCompleto">
                Abrir Chatbot IA
              </button>
              <button type="button" class="btn btn--hero-ghost" @click="chatDrawerOpen = true">
                Chat lateral
              </button>
            </div>
          </div>
        </div>

        <dl class="kpi-strip">
          <div class="kpi-card">
            <dt>Ítems en almacén</dt>
            <dd>{{ products.length }}</dd>
          </div>
          <div class="kpi-card">
            <dt>Existencias totales</dt>
            <dd>{{ totalUnidades }} u.</dd>
          </div>
          <div class="kpi-card" :class="{ 'kpi-card--warn': productosCriticos.length > 0 }">
            <dt>Bajo stock mínimo</dt>
            <dd>{{ productosCriticos.length }} alertas</dd>
          </div>
          <div class="kpi-card kpi-card--leaf">
            <dt>Salud de stock</dt>
            <dd>{{ saludInventarioPct }} %</dd>
          </div>
          <div class="kpi-card">
            <dt>Valorización total</dt>
            <dd>{{ formatPrice(valorInventario) }}</dd>
          </div>
        </dl>
      </div>
    </header>

    <div class="app-content">
      <!-- NAVEGACIÓN PRINCIPAL CLARA Y ORGANIZADA -->
      <nav class="tabs-bar" aria-label="Módulos del sistema de inventario">
        <div class="tabs-group">
          <button
            type="button"
            class="tab-btn"
            :class="{ 'tab-btn--active': activeTab === 'panel' }"
            @click="activeTab = 'panel'"
          >
            <svg class="tab-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
              <rect x="3" y="3" width="7" height="7" rx="1.5" />
              <rect x="14" y="3" width="7" height="7" rx="1.5" />
              <rect x="3" y="14" width="7" height="7" rx="1.5" />
              <rect x="14" y="14" width="7" height="7" rx="1.5" />
            </svg>
            <span>Inventario</span>
            <span class="tab-pill">{{ products.length }}</span>
          </button>

          <button
            type="button"
            class="tab-btn"
            :class="{ 'tab-btn--active': activeTab === 'gestion' }"
            @click="activeTab = 'gestion'"
          >
            <svg class="tab-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
              <path d="M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2" />
              <rect x="9" y="3" width="6" height="4" rx="1" />
              <path d="M9 12h6" />
              <path d="M9 16h6" />
            </svg>
            <span>Gestión y Tabla</span>
          </button>

          <button
            type="button"
            class="tab-btn"
            :class="{ 'tab-btn--active': activeTab === 'reposicion' }"
            @click="activeTab = 'reposicion'"
          >
            <svg class="tab-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
              <path d="m12 3 1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3Z" />
              <path d="M19 16v5" />
              <path d="M16.5 18.5h5" />
            </svg>
            <span>Reposición IA</span>
            <span v-if="productosCriticos.length" class="tab-pill tab-pill--warn">
              {{ productosCriticos.length }}
            </span>
          </button>

          <button
            type="button"
            class="tab-btn"
            :class="{ 'tab-btn--active': activeTab === 'kardex' }"
            @click="activeTab = 'kardex'"
          >
            <svg class="tab-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
              <circle cx="12" cy="12" r="9" />
              <path d="M12 7v5l3 2" />
            </svg>
            <span>Kardex</span>
            <span class="tab-pill">{{ resumenKardex.total }}</span>
          </button>
        </div>

        <button type="button" class="tab-btn tab-btn--ai" @click="abrirChatbotCompleto">
          <svg class="tab-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
            <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
          </svg>
          <span>Chatbot IA</span>
        </button>
      </nav>

      <p
        v-if="notification"
        class="notification"
        :class="`notification--${notification.type}`"
        role="status"
        aria-live="polite"
      >
        {{ notification.message }}
      </p>

      <!-- =========================================================
           TAB 1: INVENTARIO VISUAL + CONTROL DE ALMACÉN
           ========================================================= -->
      <section v-if="activeTab === 'panel'" class="panel-layout">
        <div class="panel-main">
          <!-- Barra de filtros compacta y bien organizada -->
          <div class="filter-bar">
            <div class="filter-row-top">
              <div class="search-box">
                <svg class="search-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
                  <circle cx="11" cy="11" r="7" />
                  <path d="m20 20-3.5-3.5" />
                </svg>
                <label class="sr-only" for="buscar-panel">Buscar en inventario</label>
                <input
                  id="buscar-panel"
                  v-model="search"
                  type="search"
                  placeholder="Buscar producto, categoría o proveedor…"
                />
              </div>

              <div class="segmented-control" role="group" aria-label="Filtrar por estado de stock">
                <button
                  type="button"
                  class="seg-btn"
                  :class="{ 'seg-btn--active': estadoStockFiltro === 'todos' }"
                  @click="estadoStockFiltro = 'todos'"
                >
                  Todos
                </button>
                <button
                  type="button"
                  class="seg-btn"
                  :class="{ 'seg-btn--active': estadoStockFiltro === 'critico' }"
                  @click="estadoStockFiltro = 'critico'"
                >
                  Bajo stock ({{ productosCriticos.length }})
                </button>
                <button
                  type="button"
                  class="seg-btn"
                  :class="{ 'seg-btn--active': estadoStockFiltro === 'optimo' }"
                  @click="estadoStockFiltro = 'optimo'"
                >
                  Óptimo
                </button>
              </div>

              <div class="filter-meta">
                <span class="results-count">
                  {{ filteredProducts.length }} de {{ products.length }} ítems
                </span>
                <button
                  v-if="hasFilters"
                  type="button"
                  class="btn btn--ghost btn--sm"
                  @click="clearFilters"
                >
                  Limpiar
                </button>
              </div>
            </div>

            <div class="filter-row-cats" role="group" aria-label="Filtrar por categoría">
              <span class="filter-label">Categoría:</span>
              <div class="category-chips">
                <button
                  type="button"
                  class="chip-filter"
                  :class="{ 'chip-filter--active': !categoriaFiltro }"
                  @click="categoriaFiltro = ''"
                >
                  Todas
                </button>
                <button
                  v-for="cat in categorias"
                  :key="cat"
                  type="button"
                  class="chip-filter"
                  :class="{ 'chip-filter--active': categoriaFiltro === cat }"
                  @click="categoriaFiltro = cat"
                >
                  {{ cat }}
                </button>
              </div>
            </div>
          </div>

          <CatalogoVisual
            :products="filteredProducts"
            :empty-message="emptyMessage"
            @entrada="handleEntrada"
            @salida="handleSalida"
            @editar="handleEdit"
            @reponer="handleAplicarReposicion"
          />
        </div>

        <ResumenInventario
          :products="products"
          @reponer="handleAplicarReposicion"
          @reponer-todo="handleReponerTodo"
          @sugerir-ia="handleSuggest"
          @exportar-csv="handleExportarCSV"
        />
      </section>

      <!-- =========================================================
           TAB 2: GESTIÓN DE PRODUCTOS (ALTAS, EDICIÓN, BAJAS Y TABLA)
           ========================================================= -->
      <section v-else-if="activeTab === 'gestion'" class="module-wrap">
        <div class="module-header">
          <div>
            <h2>Gestión de Productos y Tabla Administrativa</h2>
            <p class="card-hint">
              Registra nuevos ítems, edita precios o umbrales de stock mínimo/objetivo y administra
              el catálogo completo en vista de tabla.
            </p>
          </div>
          <div class="header-tools">
            <button type="button" class="btn btn--ghost btn--sm" @click="handleExportarCSV">
              Exportar CSV
            </button>
            <button type="button" class="btn btn--ghost btn--sm" @click="handleRestablecer">
              Restaurar demo
            </button>
          </div>
        </div>

        <div class="layout">
          <section class="card form-card" aria-labelledby="form-title">
            <div class="form-card-head">
              <div>
                <h3 id="form-title">
                  {{ editingProduct ? 'Editar ficha de producto' : 'Registrar nuevo producto' }}
                </h3>
                <p class="card-hint">
                  {{
                    editingProduct
                      ? 'Actualiza los datos, fotografía o umbrales de stock.'
                      : 'Completa los datos y elige una foto sugerida o propia.'
                  }}
                </p>
              </div>
              <span class="mode-badge" :class="{ 'mode-badge--edit': editingProduct }">
                {{ editingProduct ? 'Editando' : 'Nuevo' }}
              </span>
            </div>
            <ProductForm :product="editingProduct" @save="handleSubmit" @cancel="handleCancel" />
          </section>

          <section class="card list-card" aria-labelledby="list-title">
            <div class="list-header">
              <h3 id="list-title">
                Tabla de existencias
                <span class="count">{{ filteredProducts.length }}</span>
              </h3>
              <button
                v-if="hasFilters"
                type="button"
                class="btn btn--ghost btn--sm"
                @click="clearFilters"
              >
                Limpiar filtros
              </button>
            </div>

            <div class="table-filters">
              <div class="search-box">
                <svg class="search-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
                  <circle cx="11" cy="11" r="7" />
                  <path d="m20 20-3.5-3.5" />
                </svg>
                <label class="sr-only" for="buscar">Buscar en tabla</label>
                <input
                  id="buscar"
                  v-model="search"
                  type="search"
                  placeholder="Buscar producto, proveedor o categoría…"
                />
              </div>

              <div class="select-inline">
                <label class="sr-only" for="filtro-categoria">Categoría</label>
                <select id="filtro-categoria" v-model="categoriaFiltro">
                  <option value="">Todas las categorías</option>
                  <option v-for="categoria in categorias" :key="categoria" :value="categoria">
                    {{ categoria }}
                  </option>
                </select>
              </div>

              <div class="select-inline">
                <label class="sr-only" for="filtro-estado">Estado de stock</label>
                <select id="filtro-estado" v-model="estadoStockFiltro">
                  <option value="todos">Todos los estados</option>
                  <option value="critico">Bajo stock mínimo</option>
                  <option value="optimo">Stock óptimo</option>
                </select>
              </div>
            </div>

            <ProductList
              :products="filteredProducts"
              :empty-message="emptyMessage"
              @edit="handleEdit"
              @remove="handleRemove"
              @entrada="handleEntrada"
              @salida="handleSalida"
            />
          </section>
        </div>
      </section>

      <!-- =========================================================
           TAB 3: REPOSICIÓN INTELIGENTE CON IA
           ========================================================= -->
      <section v-else-if="activeTab === 'reposicion'" class="module-wrap">
        <div class="module-header">
          <div>
            <h2>Plan de Reposición Inteligente con IA</h2>
            <p class="card-hint">
              Calcula automáticamente las unidades faltantes hasta el stock objetivo y utiliza
              Ollama ({{ MODELO_IA }}) para redactar la justificación operativa de compra.
            </p>
          </div>
          <div class="suggestions-actions">
            <button type="button" class="btn btn--sm" :disabled="sugerenciasCargando" @click="handleSuggest">
              {{ sugerenciasCargando ? 'Analizando con Ollama…' : 'Calcular con Ollama' }}
            </button>
            <button
              v-if="!sugerenciasCargando && productosCriticos.length > 0"
              type="button"
              class="btn btn--ghost btn--sm"
              @click="handleReponerTodo"
            >
              Reponer todo automáticamente
            </button>
          </div>
        </div>

        <div class="mini-stats">
          <div class="mini-stat" :class="{ 'mini-stat--warn': productosCriticos.length > 0 }">
            <span class="mini-stat-label">Ítems bajo mínimo</span>
            <strong class="mini-stat-value">{{ productosCriticos.length }}</strong>
          </div>
          <div class="mini-stat">
            <span class="mini-stat-label">Unidades faltantes al objetivo</span>
            <strong class="mini-stat-value">+{{ unidadesPorReponer }} u.</strong>
          </div>
          <div class="mini-stat mini-stat--accent">
            <span class="mini-stat-label">Valorización estimada de reposición</span>
            <strong class="mini-stat-value">
              {{ formatPrice(sugerencias.length ? costoTotalReposicion : costoPendienteReposicion) }}
            </strong>
          </div>
        </div>

        <section class="card suggestions-card" aria-labelledby="suggestions-title" aria-live="polite">
          <h3 id="suggestions-title" class="sr-only">Detalle de reposición</h3>

          <p v-if="sugerenciasError" class="notification notification--danger" role="alert">
            {{ sugerenciasError }}
          </p>

          <template v-else-if="sugerenciasCargando || pendienteRefrescoIA">
            <div class="loading-box" role="status">
              <span class="loader-dot" aria-hidden="true"></span>
              <span>Actualizando análisis con <strong>{{ MODELO_IA }}</strong>…</span>
            </div>
          </template>

          <template v-else-if="sugerenciasSolicitadas">
            <p v-if="sugerenciasAviso" class="notification notification--info" role="status">
              {{ sugerenciasAviso }}
            </p>
            <p v-if="sugerencias.length === 0" class="ok-empty">
              ¡Almacén equilibrado! Ningún ítem está por debajo de su stock mínimo.
            </p>
            <template v-else>
              <ul class="suggestions-list">
                <li v-for="item in sugerencias" :key="item.id" class="suggestion">
                  <div class="suggestion-head">
                    <span class="suggestion-name">{{ item.nombre }}</span>
                    <span class="suggestion-qty">+{{ item.cantidad }} u.</span>
                  </div>
                  <p class="suggestion-detail">
                    Stock {{ item.stock }} · mín. {{ item.stockMinimo }} · obj. {{ item.stockObjetivo }}
                    <span v-if="item.costoEstimado"> · {{ formatPrice(item.costoEstimado) }}</span>
                  </p>
                  <p class="suggestion-text">{{ item.explicacion }}</p>
                  <button
                    type="button"
                    class="btn btn--sm suggestion-apply"
                    @click="handleAplicarReposicion(item)"
                  >
                    Aplicar reposición
                  </button>
                </li>
              </ul>
              <p v-if="sugerenciasMotor === 'ollama'" class="suggestions-source">
                Explicaciones generadas localmente con Ollama ({{ sugerenciasModelo || MODELO_IA }}).
              </p>
            </template>
          </template>

          <!-- Vista previa inmediata antes de ejecutar el análisis IA -->
          <template v-else>
            <p v-if="productosCriticos.length === 0" class="ok-empty">
              ¡Excelente! Todos los productos del almacén están por encima de su stock mínimo.
            </p>
            <template v-else>
              <p class="restock-summary">
                Se detectaron <strong>{{ productosCriticos.length }}</strong> ítems que requieren
                reposición. Puedes reponerlos directamente o pulsar
                <strong>Calcular con Ollama</strong> para generar la justificación operativa con IA.
              </p>
              <ul class="suggestions-list">
                <li v-for="prod in productosCriticos" :key="prod.id" class="suggestion">
                  <div class="suggestion-head">
                    <span class="suggestion-name">{{ prod.nombre }}</span>
                    <span class="suggestion-qty">
                      +{{ Math.max(0, prod.stockObjetivo - prod.stock) }} u.
                    </span>
                  </div>
                  <p class="suggestion-detail">
                    Stock {{ prod.stock }} · mín. {{ prod.stockMinimo }} · obj. {{ prod.stockObjetivo }}
                    · {{ formatPrice(Math.max(0, prod.stockObjetivo - prod.stock) * prod.precio) }}
                  </p>
                  <p class="suggestion-text">
                    {{
                      prod.stock === 0
                        ? 'Producto agotado. Se recomienda reposición inmediata hasta el objetivo.'
                        : 'Existencias por debajo del mínimo configurado en almacén.'
                    }}
                  </p>
                  <button
                    type="button"
                    class="btn btn--sm suggestion-apply"
                    @click="handleAplicarReposicion(prod)"
                  >
                    Aplicar reposición
                  </button>
                </li>
              </ul>
            </template>
          </template>
        </section>
      </section>

      <!-- =========================================================
           TAB 4: KARDEX DE MOVIMIENTOS
           ========================================================= -->
      <section v-else class="module-wrap">
        <div class="module-header">
          <div>
            <h2>Kardex de Movimientos de Almacén</h2>
            <p class="card-hint">
              Historial cronológico automático de todas las entradas, salidas y reposiciones
              registradas en el inventario.
            </p>
          </div>
          <div class="header-tools">
            <button type="button" class="btn btn--ghost btn--sm" @click="handleExportarCSV">
              Exportar CSV
            </button>
          </div>
        </div>

        <div class="mini-stats mini-stats--4">
          <div class="mini-stat">
            <span class="mini-stat-label">Total movimientos</span>
            <strong class="mini-stat-value">{{ resumenKardex.total }}</strong>
          </div>
          <div class="mini-stat mini-stat--ok">
            <span class="mini-stat-label">Entradas</span>
            <strong class="mini-stat-value">{{ resumenKardex.entradas }}</strong>
          </div>
          <div class="mini-stat mini-stat--danger">
            <span class="mini-stat-label">Salidas</span>
            <strong class="mini-stat-value">{{ resumenKardex.salidas }}</strong>
          </div>
          <div class="mini-stat mini-stat--accent">
            <span class="mini-stat-label">Reposiciones</span>
            <strong class="mini-stat-value">{{ resumenKardex.reposiciones }}</strong>
          </div>
        </div>

        <section class="card historial-card" aria-labelledby="historial-title">
          <h3 id="historial-title" class="sr-only">Registro de movimientos</h3>

          <div class="kardex-toolbar">
            <div class="segmented-control" role="group" aria-label="Filtrar movimientos por tipo">
              <button
                v-for="tipo in ['todos', 'entrada', 'salida', 'reposicion']"
                :key="tipo"
                type="button"
                class="seg-btn"
                :class="{ 'seg-btn--active': filtroMovimiento === tipo }"
                @click="filtroMovimiento = tipo"
              >
                {{ tipo === 'todos' ? 'Todos' : etiquetaMovimiento(tipo) }}
              </button>
            </div>

            <div class="search-box search-box--sm">
              <svg class="search-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
                <circle cx="11" cy="11" r="7" />
                <path d="m20 20-3.5-3.5" />
              </svg>
              <label class="sr-only" for="buscar-kardex">Filtrar movimientos por producto</label>
              <input
                id="buscar-kardex"
                v-model="busquedaKardex"
                type="search"
                placeholder="Buscar producto en el Kardex…"
              />
            </div>
          </div>

          <p v-if="movimientosFiltrados.length === 0" class="ok-empty">
            No hay movimientos que coincidan. Usa <strong>+1 Entrada</strong>,
            <strong>−1 Salida</strong> o <strong>Reponer</strong> en cualquier ítem para registrar
            actividad.
          </p>

          <div v-else class="kardex-table-wrap">
            <table class="kardex-table">
              <thead>
                <tr>
                  <th scope="col">Tipo</th>
                  <th scope="col">Producto</th>
                  <th scope="col" class="num">Cantidad</th>
                  <th scope="col" class="num">Variación de stock</th>
                  <th scope="col" class="num">Fecha y hora</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="movimiento in movimientosFiltrados" :key="movimiento.id">
                  <td>
                    <span class="movement-type" :class="`movement-type--${movimiento.tipo}`">
                      {{ etiquetaMovimiento(movimiento.tipo) }}
                    </span>
                  </td>
                  <td class="movement-name">{{ movimiento.productoNombre }}</td>
                  <td class="num movement-qty" :class="`movement-qty--${movimiento.tipo}`">
                    {{ movimiento.tipo === 'salida' ? '−' : '+' }}{{ movimiento.cantidad }} u.
                  </td>
                  <td class="num movement-stock">
                    {{ movimiento.stockAnterior }} → <strong>{{ movimiento.stockNuevo }}</strong> u.
                  </td>
                  <td class="num movement-date">
                    <time :datetime="movimiento.fecha">
                      {{ formatDateTime(movimiento.fecha) }}
                    </time>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>
      </section>
    </div>

    <!-- Botón flotante para abrir el Chatbot en panel lateral -->
    <button
      v-if="!chatDrawerOpen"
      type="button"
      class="chat-fab"
      aria-label="Abrir Chatbot IA lateral"
      @click="chatDrawerOpen = true"
    >
      <span class="fab-dot" aria-hidden="true"></span>
      Chatbot IA
    </button>

    <!-- Panel lateral deslizable del Chatbot -->
    <div v-if="chatDrawerOpen" class="drawer-backdrop" @click.self="chatDrawerOpen = false">
      <div class="drawer-panel">
        <AsistenteIA
          mode="drawer"
          :productos="products"
          @cerrar="chatDrawerOpen = false"
          @expandir="abrirChatbotCompleto"
        />
      </div>
    </div>
  </div>
</template>

<style scoped>
.chatbot-page {
  width: 100%;
  max-width: none;
  height: 100vh;
  margin: 0;
  padding: 0;
}

.app-shell {
  width: 100%;
  max-width: none;
  min-height: 100vh;
  margin: 0;
  padding: 0 0 4.5rem;
  display: flex;
  flex-direction: column;
  gap: 1.2rem;
}

.app-content {
  width: 100%;
  padding: 0 1.4rem;
  display: flex;
  flex-direction: column;
  gap: 1.15rem;
}

/* =========================================================
   HERO BANNER
   ========================================================= */
.hero-banner {
  border-radius: 0;
  overflow: hidden;
  background:
    linear-gradient(125deg, rgba(28, 15, 8, 0.9) 0%, rgba(56, 26, 12, 0.78) 55%, rgba(20, 48, 34, 0.74) 100%),
    url('/images/hero-aroma.jpg') center/cover no-repeat;
  color: #fdf6ec;
  box-shadow: 0 18px 42px -28px rgba(32, 16, 6, 0.65);
}

.hero-overlay {
  padding: 1.15rem 1.5rem 1.45rem;
  display: flex;
  flex-direction: column;
  gap: 1.15rem;
}

.hero-utility-bar {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: 0.75rem;
}

.hero-status :deep(.status-badge) {
  background: rgba(18, 12, 8, 0.64);
  border-color: rgba(255, 255, 255, 0.26);
  color: #fdf6ec;
  backdrop-filter: blur(8px);
}

.hero-status :deep(.status-badge:hover) {
  background: rgba(18, 12, 8, 0.8);
}

.hero-status :deep(.status-model) {
  color: rgba(253, 246, 236, 0.92);
}

.hero-status :deep(.status-badge--conectado) {
  border-color: rgba(74, 222, 128, 0.55);
  background: rgba(16, 48, 30, 0.72);
}

.hero-status :deep(.status-badge--conectado .status-label) {
  color: #86efac;
}

.hero-status :deep(.status-badge--conectado .status-dot) {
  background: #4ade80;
}

.hero-status :deep(.status-badge--sin-modelo) {
  border-color: rgba(251, 191, 36, 0.6);
  background: rgba(66, 38, 8, 0.74);
}

.hero-status :deep(.status-badge--sin-modelo .status-label) {
  color: #fde047;
}

.hero-status :deep(.status-badge--desconectado) {
  border-color: rgba(248, 113, 113, 0.6);
  background: rgba(69, 14, 14, 0.74);
}

.hero-status :deep(.status-badge--desconectado .status-label) {
  color: #fca5a5;
}

.hero-top {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: flex-start;
  gap: 1.2rem;
}

.hero-brand {
  max-width: 920px;
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
}

.hero-eyebrow {
  font-size: 0.74rem;
  font-weight: 700;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  color: #facc15;
}

.hero-banner h1 {
  color: #ffffff;
  font-size: clamp(1.75rem, 2.8vw, 2.35rem);
  letter-spacing: -0.025em;
}

.hero-subtitle {
  color: rgba(253, 246, 236, 0.9);
  font-size: 0.94rem;
  line-height: 1.5;
}

.hero-badges {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.6rem;
  margin-top: 0.35rem;
}

.model-chip {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  padding: 0.4rem 0.85rem;
  border-radius: 999px;
  border: 1px solid rgba(255, 255, 255, 0.28);
  background: rgba(255, 255, 255, 0.12);
  color: #fdf6ec;
  font-size: 0.8rem;
  backdrop-filter: blur(8px);
}

.chip-dot {
  width: 0.5rem;
  height: 0.5rem;
  border-radius: 50%;
  background: #4ade80;
}

.btn--hero {
  background: #f59e0b;
  color: #1f1208;
  font-size: 0.84rem;
}

.btn--hero:hover {
  background: #fbbf24;
}

.btn--hero-ghost {
  background: rgba(255, 255, 255, 0.12);
  color: #ffffff;
  border: 1px solid rgba(255, 255, 255, 0.32);
  font-size: 0.84rem;
}

.btn--hero-ghost:hover {
  background: rgba(255, 255, 255, 0.22);
}

.kpi-strip {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(160px, 1fr));
  gap: 0.75rem;
  margin: 0;
}

.kpi-card {
  padding: 0.72rem 0.95rem;
  border-radius: 14px;
  border: 1px solid rgba(255, 255, 255, 0.18);
  background: rgba(255, 255, 255, 0.11);
  backdrop-filter: blur(8px);
}

.kpi-card--warn {
  border-color: rgba(251, 191, 36, 0.55);
  background: rgba(217, 119, 6, 0.25);
}

.kpi-card--leaf {
  border-color: rgba(74, 222, 128, 0.42);
  background: rgba(22, 101, 52, 0.3);
}

.kpi-card dt {
  font-size: 0.7rem;
  text-transform: uppercase;
  letter-spacing: 0.06em;
  color: rgba(253, 246, 236, 0.82);
}

.kpi-card dd {
  margin: 0.18rem 0 0;
  font-size: 1.15rem;
  font-weight: 800;
  color: #ffffff;
  font-variant-numeric: tabular-nums;
}

/* =========================================================
   NAVEGACIÓN DE MÓDULOS
   ========================================================= */
.tabs-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.6rem;
  padding: 0.5rem;
  border: 1px solid var(--border);
  border-radius: 16px;
  background: var(--surface);
  box-shadow: var(--shadow);
}

.tabs-group {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.4rem;
}

.tab-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.48rem;
  padding: 0.58rem 0.95rem;
  border: 1px solid transparent;
  border-radius: 11px;
  background: transparent;
  color: var(--text);
  font-weight: 650;
  font-size: 0.88rem;
  cursor: pointer;
  transition: background-color 0.15s ease, color 0.15s ease, border-color 0.15s ease;
}

.tab-icon {
  width: 1rem;
  height: 1rem;
  flex-shrink: 0;
}

.tab-btn:hover {
  background: var(--surface-alt);
  color: var(--text-h);
}

.tab-btn--active {
  background: var(--accent);
  color: var(--accent-contrast);
}

.tab-btn--active:hover {
  background: var(--accent-strong);
  color: var(--accent-contrast);
}

.tab-btn--ai {
  border-color: var(--leaf);
  background: var(--leaf-bg);
  color: var(--leaf);
}

.tab-btn--ai:hover {
  background: var(--leaf);
  color: #ffffff;
}

.tab-pill {
  padding: 0.06rem 0.48rem;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.22);
  font-size: 0.72rem;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}

.tab-btn:not(.tab-btn--active) .tab-pill {
  background: var(--surface-alt);
  color: var(--text-h);
}

.tab-btn:not(.tab-btn--active) .tab-pill--warn {
  background: var(--warning-bg);
  color: var(--warning);
}

/* =========================================================
   TARJETAS Y CABECERAS DE MÓDULO
   ========================================================= */
.card {
  display: flex;
  flex-direction: column;
  gap: 0.95rem;
  padding: 1.2rem;
  border: 1px solid var(--border);
  border-radius: 16px;
  background: var(--surface);
  box-shadow: var(--shadow);
}

.card-hint {
  font-size: 0.85rem;
  color: var(--text);
}

.module-wrap {
  display: flex;
  flex-direction: column;
  gap: 1.1rem;
}

.module-header {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.85rem;
  padding: 1rem 1.25rem;
  border: 1px solid var(--border);
  border-radius: 16px;
  background: var(--surface);
  box-shadow: var(--shadow);
}

.module-header h2 {
  font-size: 1.15rem;
  margin-bottom: 0.15rem;
}

/* =========================================================
   BARRA DE FILTROS COMPACTA (INVENTARIO)
   ========================================================= */
.panel-layout {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 350px;
  gap: 1.2rem;
  align-items: start;
}

.panel-main {
  display: flex;
  flex-direction: column;
  gap: 1rem;
  min-width: 0;
}

.filter-bar {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  padding: 0.9rem 1.1rem;
  border: 1px solid var(--border);
  border-radius: 16px;
  background: var(--surface);
  box-shadow: var(--shadow);
}

.filter-row-top {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.75rem;
}

.search-box {
  position: relative;
  display: flex;
  align-items: center;
  flex: 1 1 250px;
  min-width: 200px;
}

.search-box--sm {
  flex: 0 1 320px;
}

.search-icon {
  position: absolute;
  left: 0.75rem;
  width: 0.95rem;
  height: 0.95rem;
  color: var(--text);
  opacity: 0.65;
  pointer-events: none;
}

.search-box input {
  width: 100%;
  padding: 0.48rem 0.75rem 0.48rem 2.25rem;
  border: 1px solid var(--border);
  border-radius: 10px;
  background: var(--bg);
  color: var(--text-h);
  font-size: 0.86rem;
  transition: border-color 0.15s ease, box-shadow 0.15s ease;
}

.search-box input:focus {
  outline: none;
  border-color: var(--accent);
  box-shadow: 0 0 0 3px var(--accent-bg);
}

.segmented-control {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.2rem;
  padding: 0.22rem;
  border: 1px solid var(--border);
  border-radius: 11px;
  background: var(--surface-alt);
}

.seg-btn {
  padding: 0.34rem 0.72rem;
  border: none;
  border-radius: 8px;
  background: transparent;
  color: var(--text);
  font-size: 0.8rem;
  font-weight: 600;
  cursor: pointer;
  transition: background-color 0.15s ease, color 0.15s ease;
}

.seg-btn:hover {
  color: var(--text-h);
}

.seg-btn--active {
  background: var(--surface);
  color: var(--accent);
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.1);
}

.filter-meta {
  display: flex;
  align-items: center;
  gap: 0.55rem;
  margin-left: auto;
}

.results-count {
  font-size: 0.78rem;
  font-weight: 600;
  color: var(--text);
  white-space: nowrap;
}

.filter-row-cats {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.55rem;
  padding-top: 0.65rem;
  border-top: 1px solid var(--border);
}

.filter-label {
  font-size: 0.76rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: var(--text);
}

.category-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
}

.chip-filter {
  padding: 0.3rem 0.75rem;
  border: 1px solid var(--border);
  border-radius: 999px;
  background: var(--surface-alt);
  color: var(--text);
  font-size: 0.8rem;
  font-weight: 600;
  cursor: pointer;
  transition: border-color 0.15s ease, background-color 0.15s ease, color 0.15s ease;
}

.chip-filter:hover {
  border-color: var(--accent-border);
  color: var(--text-h);
}

.chip-filter--active {
  border-color: var(--accent);
  background: var(--accent);
  color: var(--accent-contrast);
}

/* =========================================================
   GESTIÓN Y TABLA (CRUD)
   ========================================================= */
.layout {
  display: grid;
  grid-template-columns: minmax(340px, 410px) minmax(0, 1fr);
  gap: 1.2rem;
  align-items: start;
}

.form-card {
  position: sticky;
  top: 1rem;
}

.form-card-head {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 0.6rem;
}

.form-card-head h3 {
  font-size: 1.02rem;
  margin-bottom: 0.15rem;
}

.mode-badge {
  padding: 0.16rem 0.58rem;
  border-radius: 999px;
  background: var(--leaf-bg);
  color: var(--leaf);
  font-size: 0.72rem;
  font-weight: 700;
  white-space: nowrap;
}

.mode-badge--edit {
  background: var(--warning-bg);
  color: var(--warning);
}

.list-header {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
}

.list-header h3 {
  font-size: 1.02rem;
}

.header-tools,
.suggestions-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.45rem;
}

.count {
  display: inline-block;
  margin-left: 0.35rem;
  padding: 0.05rem 0.52rem;
  border-radius: 999px;
  font-size: 0.78rem;
  font-weight: 700;
  color: var(--accent);
  background: var(--accent-bg);
}

.table-filters {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.65rem;
}

.select-inline {
  flex: 0 1 200px;
  min-width: 165px;
}

.select-inline select {
  width: 100%;
  padding: 0.48rem 0.65rem;
  border: 1px solid var(--border);
  border-radius: 10px;
  background: var(--bg);
  color: var(--text-h);
  font-size: 0.85rem;
}

/* =========================================================
   MINI ESTADÍSTICAS (REPOSICIÓN IA Y KARDEX)
   ========================================================= */
.mini-stats {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 0.85rem;
}

.mini-stats--4 {
  grid-template-columns: repeat(4, minmax(0, 1fr));
}

.mini-stat {
  display: flex;
  flex-direction: column;
  gap: 0.2rem;
  padding: 0.9rem 1.1rem;
  border: 1px solid var(--border);
  border-radius: 14px;
  background: var(--surface);
  box-shadow: var(--shadow);
}

.mini-stat--warn {
  border-color: var(--warning);
  background: var(--warning-bg);
}

.mini-stat--ok {
  border-color: var(--success);
  background: var(--success-bg);
}

.mini-stat--danger {
  border-color: var(--danger);
  background: var(--danger-bg);
}

.mini-stat--accent {
  border-color: var(--accent-border);
  background: var(--accent-bg);
}

.mini-stat-label {
  font-size: 0.74rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: var(--text);
}

.mini-stat-value {
  font-size: 1.25rem;
  font-weight: 800;
  color: var(--text-h);
  font-variant-numeric: tabular-nums;
}

/* =========================================================
   REPOSICIÓN IA
   ========================================================= */
.restock-summary {
  padding: 0.7rem 0.95rem;
  border-radius: 11px;
  background: var(--accent-bg);
  border: 1px solid var(--accent-border);
  font-size: 0.86rem;
  color: var(--text-h);
}

.loading-box {
  display: inline-flex;
  align-items: center;
  gap: 0.65rem;
  padding: 0.9rem 1rem;
  border-radius: 12px;
  background: var(--surface-alt);
  border: 1px solid var(--border);
  font-size: 0.88rem;
  color: var(--text-h);
}

.loader-dot {
  width: 0.75rem;
  height: 0.75rem;
  border-radius: 50%;
  background: var(--accent);
  animation: pulseDot 1s ease-in-out infinite;
}

@keyframes pulseDot {
  0%,
  100% {
    opacity: 0.35;
    transform: scale(0.85);
  }
  50% {
    opacity: 1;
    transform: scale(1.1);
  }
}

.ok-empty {
  padding: 1.5rem 1rem;
  text-align: center;
  border: 1px dashed var(--border);
  border-radius: 12px;
  background: var(--surface-alt);
  font-size: 0.88rem;
  color: var(--text);
}

.suggestions-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
  gap: 0.9rem;
}

.suggestion {
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
  padding: 0.95rem 1.05rem;
  border: 1px solid var(--border);
  border-radius: 14px;
  background: var(--surface-alt);
}

.suggestion-head {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 0.5rem;
}

.suggestion-name {
  font-weight: 700;
  font-size: 0.94rem;
  color: var(--text-h);
}

.suggestion-qty {
  padding: 0.16rem 0.58rem;
  border-radius: 999px;
  background: var(--accent-bg);
  color: var(--accent);
  font-size: 0.76rem;
  font-weight: 700;
  white-space: nowrap;
}

.suggestion-detail {
  font-size: 0.78rem;
  color: var(--text);
}

.suggestion-text {
  font-size: 0.84rem;
  color: var(--text-h);
  line-height: 1.45;
}

.suggestion-apply {
  margin-top: auto;
  border: 1px solid var(--accent-border);
  background: var(--surface);
  color: var(--accent);
}

.suggestion-apply:hover {
  background: var(--accent);
  color: var(--accent-contrast);
}

.suggestions-source {
  font-size: 0.76rem;
  color: var(--text);
}

/* =========================================================
   KARDEX TABULAR
   ========================================================= */
.kardex-toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
}

.kardex-table-wrap {
  overflow-x: auto;
  border: 1px solid var(--border);
  border-radius: 12px;
}

.kardex-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 0.86rem;
}

.kardex-table th {
  padding: 0.65rem 0.85rem;
  text-align: left;
  font-size: 0.7rem;
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--text);
  background: var(--surface-alt);
  border-bottom: 1px solid var(--border);
  white-space: nowrap;
}

.kardex-table td {
  padding: 0.68rem 0.85rem;
  border-bottom: 1px solid var(--border);
  vertical-align: middle;
}

.kardex-table tbody tr:last-child td {
  border-bottom: none;
}

.kardex-table tbody tr:hover {
  background: var(--accent-bg);
}

.kardex-table .num {
  text-align: right;
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}

.movement-type {
  display: inline-block;
  padding: 0.16rem 0.56rem;
  border-radius: 999px;
  font-size: 0.7rem;
  font-weight: 700;
  text-transform: uppercase;
}

.movement-type--entrada {
  color: var(--success);
  background: var(--success-bg);
}

.movement-type--salida {
  color: var(--danger);
  background: var(--danger-bg);
}

.movement-type--reposicion {
  color: var(--accent);
  background: var(--accent-bg);
}

.movement-name {
  font-weight: 600;
  color: var(--text-h);
}

.movement-qty {
  font-weight: 700;
}

.movement-qty--entrada {
  color: var(--success);
}

.movement-qty--salida {
  color: var(--danger);
}

.movement-qty--reposicion {
  color: var(--accent);
}

.movement-stock,
.movement-date {
  font-size: 0.8rem;
  color: var(--text);
}

/* =========================================================
   NOTIFICACIONES Y CHATBOT FLOTANTE
   ========================================================= */
.notification {
  padding: 0.7rem 1rem;
  border-radius: 11px;
  border: 1px solid transparent;
  font-size: 0.88rem;
  font-weight: 600;
}

.notification--success {
  color: var(--success);
  background: var(--success-bg);
  border-color: var(--success);
}

.notification--danger {
  color: var(--danger);
  background: var(--danger-bg);
  border-color: var(--danger);
}

.notification--info {
  color: var(--warning);
  background: var(--warning-bg);
  border-color: var(--warning);
}

.chat-fab {
  position: fixed;
  right: 1.4rem;
  bottom: 1.4rem;
  z-index: 40;
  display: inline-flex;
  align-items: center;
  gap: 0.55rem;
  padding: 0.8rem 1.2rem;
  border: none;
  border-radius: 999px;
  background: linear-gradient(135deg, var(--accent), var(--leaf));
  color: #ffffff;
  font-weight: 700;
  font-size: 0.92rem;
  cursor: pointer;
  box-shadow: 0 14px 32px -10px rgba(32, 16, 6, 0.55);
  transition: transform 0.16s ease, box-shadow 0.16s ease;
}

.chat-fab:hover {
  transform: translateY(-2px);
  box-shadow: 0 18px 36px -10px rgba(32, 16, 6, 0.65);
}

.fab-dot {
  width: 0.55rem;
  height: 0.55rem;
  border-radius: 50%;
  background: #4ade80;
}

.drawer-backdrop {
  position: fixed;
  inset: 0;
  z-index: 50;
  background: rgba(18, 10, 5, 0.45);
  backdrop-filter: blur(2px);
  display: flex;
  justify-content: flex-end;
}

.drawer-panel {
  width: min(460px, 100vw);
  height: 100vh;
  background: var(--surface);
  box-shadow: -18px 0 42px -18px rgba(0, 0, 0, 0.5);
}

@media (max-width: 1040px) {
  .panel-layout,
  .layout {
    grid-template-columns: 1fr;
  }

  .form-card {
    position: static;
  }
}

@media (max-width: 760px) {
  .mini-stats,
  .mini-stats--4 {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .filter-meta {
    margin-left: 0;
  }
}

@media (max-width: 640px) {
  .hero-overlay {
    padding: 1rem;
  }

  .app-content {
    padding: 0 0.75rem;
  }

  .mini-stats,
  .mini-stats--4 {
    grid-template-columns: 1fr;
  }
}
</style>
