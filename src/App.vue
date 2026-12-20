<script setup>
import { computed, onBeforeUnmount, ref } from 'vue'
import AsistenteIA from './components/AsistenteIA.vue'
import CatalogoVisual from './components/CatalogoVisual.vue'
import OllamaStatusBadge from './components/OllamaStatusBadge.vue'
import ProductForm from './components/ProductForm.vue'
import ProductList from './components/ProductList.vue'
import ResumenInventario from './components/ResumenInventario.vue'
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

const activeTab = ref('panel')
const chatDrawerOpen = ref(false)
const search = ref('')
const categoriaFiltro = ref('')
const filtroMovimiento = ref('todos')
const editingProduct = ref(null)
const notification = ref(null)

const sugerencias = ref([])
const sugerenciasAviso = ref('')
const sugerenciasError = ref('')
const sugerenciasCargando = ref(false)
const sugerenciasMotor = ref('local')
const sugerenciasModelo = ref('')
const sugerenciasSolicitadas = ref(false)

let notificationTimer = null

const categorias = computed(() =>
  [...new Set(products.value.map((product) => product.categoria).filter(Boolean))].sort((a, b) =>
    a.localeCompare(b, 'es'),
  ),
)

const filteredProducts = computed(() => {
  const term = search.value.trim().toLowerCase()

  return products.value.filter((product) => {
    if (categoriaFiltro.value && product.categoria !== categoriaFiltro.value) return false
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

const saludInventarioPct = computed(() => {
  if (products.value.length === 0) return 100
  const sanos = products.value.length - productosCriticos.value.length
  return Math.round((sanos / products.value.length) * 100)
})

const costoTotalReposicion = computed(() =>
  sugerencias.value.reduce((acc, item) => acc + (Number(item.costoEstimado) || 0), 0),
)

const hasFilters = computed(() => Boolean(search.value.trim() || categoriaFiltro.value))

const movimientosFiltrados = computed(() => {
  const base =
    filtroMovimiento.value === 'todos'
      ? movimientos.value
      : movimientos.value.filter((m) => m.tipo === filtroMovimiento.value)
  return base.slice(0, 25)
})

const emptyMessage = computed(() =>
  products.value.length === 0
    ? 'Aún no hay ítems registrados. Agrega el primero en la pestaña Altas y Tabla.'
    : 'Ningún ítem coincide con la búsqueda o el filtro.',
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

async function handleSuggest() {
  activeTab.value = 'reposicion'
  sugerenciasSolicitadas.value = true
  sugerenciasCargando.value = true
  sugerenciasError.value = ''
  sugerenciasAviso.value = ''

  try {
    const data = await solicitarRecomendaciones(products.value)
    sugerencias.value = Array.isArray(data?.recomendaciones) ? data.recomendaciones : []
    sugerenciasAviso.value = data?.aviso ?? ''
    sugerenciasMotor.value = data?.motor === 'ollama' ? 'ollama' : 'local'
    sugerenciasModelo.value =
      typeof data?.modelo === 'string' && data.modelo.trim() ? data.modelo.trim() : ''
  } catch (error) {
    sugerencias.value = []
    sugerenciasError.value = error?.message || 'No se pudieron obtener las recomendaciones.'
  } finally {
    sugerenciasCargando.value = false
  }
}

onBeforeUnmount(() => {
  clearTimeout(notificationTimer)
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
        <div class="hero-top">
          <div class="hero-brand">
            <span class="hero-eyebrow">Santa Cruz de la Sierra · Sistema de Inventario</span>
            <h1>Aroma Camba — Almacén e Inventario</h1>
            <p class="hero-subtitle">
              Control visual de existencias, registro automático de entradas y salidas (Kardex) y
              asistente de inventario con inteligencia artificial local en Ollama.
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

          <div class="hero-status">
            <OllamaStatusBadge />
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

    <nav class="tabs-bar" aria-label="Módulos del sistema de inventario">
      <button
        type="button"
        class="tab-btn"
        :class="{ 'tab-btn--active': activeTab === 'panel' }"
        @click="activeTab = 'panel'"
      >
        Panel Visual de Stock
        <span class="tab-pill">{{ products.length }}</span>
      </button>
      <button
        type="button"
        class="tab-btn"
        :class="{ 'tab-btn--active': activeTab === 'gestion' }"
        @click="activeTab = 'gestion'"
      >
        Altas, Bajas y Tabla
      </button>
      <button
        type="button"
        class="tab-btn"
        :class="{ 'tab-btn--active': activeTab === 'reposicion' }"
        @click="activeTab = 'reposicion'"
      >
        Reposición IA y Kardex
        <span v-if="productosCriticos.length" class="tab-pill tab-pill--warn">
          {{ productosCriticos.length }}
        </span>
      </button>
      <button type="button" class="tab-btn tab-btn--ai" @click="abrirChatbotCompleto">
        Chatbot IA (Página completa)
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

    <!-- TAB 1: PANEL VISUAL DE INVENTARIO -->
    <section v-if="activeTab === 'panel'" class="panel-layout">
      <div class="panel-main">
        <div class="card toolbar-card">
          <div class="category-chips" role="group" aria-label="Filtrar por categoría">
            <button
              type="button"
              class="chip-filter"
              :class="{ 'chip-filter--active': !categoriaFiltro }"
              @click="categoriaFiltro = ''"
            >
              Todos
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
          <div class="search-inline">
            <label class="sr-only" for="buscar-panel">Buscar en inventario</label>
            <input
              id="buscar-panel"
              v-model="search"
              type="search"
              placeholder="Buscar producto, categoría o proveedor…"
            />
            <button v-if="hasFilters" type="button" class="btn btn--ghost btn--sm" @click="clearFilters">
              Limpiar
            </button>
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

    <!-- TAB 2: ALTAS, BAJAS Y TABLA CRUD -->
    <section v-else-if="activeTab === 'gestion'" class="layout">
      <section class="card form-card" aria-labelledby="form-title">
        <h2 id="form-title">{{ editingProduct ? 'Editar ficha de ítem' : 'Registrar nuevo ítem' }}</h2>
        <p class="card-hint">
          {{
            editingProduct
              ? 'Actualiza los datos, fotografía o umbrales de stock mínimo y objetivo.'
              : 'Agrega un producto al almacén con foto propia o sugerida.'
          }}
        </p>
        <ProductForm :product="editingProduct" @save="handleSubmit" @cancel="handleCancel" />
      </section>

      <section class="card list-card" aria-labelledby="list-title">
        <div class="list-header">
          <h2 id="list-title">
            Tabla de existencias
            <span class="count">{{ filteredProducts.length }}</span>
          </h2>
          <div class="header-tools">
            <button type="button" class="btn btn--ghost btn--sm" @click="handleExportarCSV">
              Exportar CSV
            </button>
            <button type="button" class="btn btn--ghost btn--sm" @click="handleRestablecer">
              Restaurar demo
            </button>
          </div>
        </div>

        <div class="filters">
          <div class="field">
            <label for="buscar">Buscar</label>
            <input
              id="buscar"
              v-model="search"
              type="search"
              placeholder="Producto, proveedor o categoría"
            />
          </div>

          <div class="field">
            <label for="filtro-categoria">Categoría</label>
            <select id="filtro-categoria" v-model="categoriaFiltro">
              <option value="">Todas</option>
              <option v-for="categoria in categorias" :key="categoria" :value="categoria">
                {{ categoria }}
              </option>
            </select>
          </div>

          <button v-if="hasFilters" type="button" class="btn btn--ghost" @click="clearFilters">
            Limpiar
          </button>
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
    </section>

    <!-- TAB 3: REPOSICIÓN IA Y KARDEX -->
    <section v-else class="stack-section">
      <section class="card suggestions-card" aria-labelledby="suggestions-title" aria-live="polite">
        <div class="suggestions-header">
          <div>
            <h2 id="suggestions-title">Plan de reposición automatizada con IA</h2>
            <p class="card-hint">
              Calcula las unidades faltantes respecto al stock objetivo y su valorización en Bs.;
              Ollama ({{ MODELO_IA }}) redacta la justificación operativa.
            </p>
          </div>
          <div class="suggestions-actions">
            <button type="button" class="btn btn--sm" :disabled="sugerenciasCargando" @click="handleSuggest">
              {{ sugerenciasCargando ? 'Analizando…' : 'Calcular con Ollama' }}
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

        <p v-if="sugerenciasError" class="notification notification--danger" role="alert">
          {{ sugerenciasError }}
        </p>

        <template v-else-if="sugerenciasSolicitadas">
          <p v-if="sugerenciasCargando" class="card-hint" role="status">
            Consultando a {{ MODELO_IA }}…
          </p>
          <template v-else>
            <p v-if="sugerenciasAviso" class="notification notification--info" role="status">
              {{ sugerenciasAviso }}
            </p>
            <p v-if="sugerencias.length === 0" class="card-hint">
              ¡Almacén equilibrado! Ningún ítem está por debajo de su stock mínimo.
            </p>
            <template v-else>
              <p class="restock-summary">
                Valorización estimada de la reposición total al stock objetivo:
                <strong>{{ formatPrice(costoTotalReposicion) }}</strong>
              </p>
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
        </template>

        <p v-else class="card-hint">
          Hay <strong>{{ productosCriticos.length }}</strong> ítem(s) en o por debajo de su stock
          mínimo. Pulsa <strong>Calcular con Ollama</strong> para generar el plan automatizado.
        </p>
      </section>

      <section class="card historial-card" aria-labelledby="historial-title">
        <div class="suggestions-header">
          <div>
            <h2 id="historial-title">Kardex de movimientos</h2>
            <p class="card-hint">
              Registro cronológico automático de entradas, salidas y reposiciones de almacén.
            </p>
          </div>
          <div class="movement-filters" role="group" aria-label="Filtrar movimientos">
            <button
              v-for="tipo in ['todos', 'entrada', 'salida', 'reposicion']"
              :key="tipo"
              type="button"
              class="chip-filter chip-filter--sm"
              :class="{ 'chip-filter--active': filtroMovimiento === tipo }"
              @click="filtroMovimiento = tipo"
            >
              {{ tipo === 'todos' ? 'Todos' : etiquetaMovimiento(tipo) }}
            </button>
          </div>
        </div>

        <p v-if="movimientosFiltrados.length === 0" class="card-hint">
          No hay movimientos registrados todavía. Usa <strong>+1 Entrada</strong>,
          <strong>−1 Salida</strong> o <strong>Reponer</strong> en cualquier ítem.
        </p>
        <ul v-else class="movements-list">
          <li v-for="movimiento in movimientosFiltrados" :key="movimiento.id" class="movement">
            <span class="movement-type" :class="`movement-type--${movimiento.tipo}`">
              {{ etiquetaMovimiento(movimiento.tipo) }}
            </span>
            <span class="movement-name">{{ movimiento.productoNombre }}</span>
            <span class="movement-qty">
              {{ movimiento.tipo === 'salida' ? '−' : '+' }}{{ movimiento.cantidad }} u.
            </span>
            <span class="movement-stock">
              {{ movimiento.stockAnterior }} → {{ movimiento.stockNuevo }}
            </span>
            <time class="movement-date" :datetime="movimiento.fecha">
              {{ formatDateTime(movimiento.fecha) }}
            </time>
          </li>
        </ul>
      </section>
    </section>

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
  max-width: 1120px;
  margin: 0 auto;
  padding: 1.25rem;
}

.app-shell {
  width: 100%;
  max-width: 1220px;
  margin: 0 auto;
  padding: 1.25rem 1.25rem 4.5rem;
  display: flex;
  flex-direction: column;
  gap: 1.25rem;
}

.hero-banner {
  border-radius: 22px;
  overflow: hidden;
  background:
    linear-gradient(125deg, rgba(28, 15, 8, 0.9) 0%, rgba(56, 26, 12, 0.78) 55%, rgba(20, 48, 34, 0.74) 100%),
    url('/images/hero-aroma.jpg') center/cover no-repeat;
  color: #fdf6ec;
  box-shadow: 0 22px 48px -28px rgba(32, 16, 6, 0.65);
}

.hero-overlay {
  padding: 1.75rem 1.75rem 1.45rem;
  display: flex;
  flex-direction: column;
  gap: 1.4rem;
}

.hero-top {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: flex-start;
  gap: 1.2rem;
}

.hero-brand {
  max-width: 680px;
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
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
  font-size: clamp(1.8rem, 3vw, 2.4rem);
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
  grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
  gap: 0.75rem;
  margin: 0;
}

.kpi-card {
  padding: 0.75rem 0.95rem;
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

.tabs-bar {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  padding: 0.45rem;
  border: 1px solid var(--border);
  border-radius: 16px;
  background: var(--surface);
  box-shadow: var(--shadow);
}

.tab-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  padding: 0.58rem 1rem;
  border: 1px solid transparent;
  border-radius: 11px;
  background: transparent;
  color: var(--text);
  font-weight: 600;
  font-size: 0.88rem;
  cursor: pointer;
  transition: background-color 0.15s ease, color 0.15s ease;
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
  margin-left: auto;
  border-color: var(--leaf);
  background: var(--leaf-bg);
  color: var(--leaf);
}

.tab-btn--ai:hover {
  background: var(--leaf);
  color: #ffffff;
}

.tab-pill {
  padding: 0.05rem 0.45rem;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.22);
  font-size: 0.74rem;
  font-weight: 700;
}

.tab-btn:not(.tab-btn--active) .tab-pill {
  background: var(--surface-alt);
  color: var(--text-h);
}

.tab-btn:not(.tab-btn--active) .tab-pill--warn {
  background: var(--warning-bg);
  color: var(--warning);
}

.panel-layout {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 330px;
  gap: 1.25rem;
  align-items: start;
}

.panel-main {
  display: flex;
  flex-direction: column;
  gap: 1rem;
}

.toolbar-card {
  flex-direction: row;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  padding: 0.85rem 1rem;
}

.category-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
}

.chip-filter {
  padding: 0.35rem 0.75rem;
  border: 1px solid var(--border);
  border-radius: 999px;
  background: var(--surface-alt);
  color: var(--text);
  font-size: 0.8rem;
  font-weight: 600;
  cursor: pointer;
}

.chip-filter--sm {
  padding: 0.25rem 0.6rem;
  font-size: 0.75rem;
}

.chip-filter--active {
  border-color: var(--accent);
  background: var(--accent);
  color: var(--accent-contrast);
}

.search-inline {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  flex: 1 1 220px;
  max-width: 310px;
}

.search-inline input {
  width: 100%;
  padding: 0.45rem 0.7rem;
  border: 1px solid var(--border);
  border-radius: 10px;
  background: var(--surface);
  color: var(--text-h);
  font-size: 0.86rem;
}

.layout {
  display: grid;
  grid-template-columns: minmax(310px, 390px) minmax(0, 1fr);
  gap: 1.25rem;
  align-items: start;
}

.stack-section {
  display: flex;
  flex-direction: column;
  gap: 1.25rem;
}

.card {
  display: flex;
  flex-direction: column;
  gap: 0.9rem;
  padding: 1.2rem;
  border: 1px solid var(--border);
  border-radius: 16px;
  background: var(--surface);
  box-shadow: var(--shadow);
}

.card-hint {
  font-size: 0.85rem;
}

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

.list-header,
.suggestions-header {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: 0.75rem;
}

.header-tools,
.suggestions-actions,
.movement-filters {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
}

.count {
  display: inline-block;
  margin-left: 0.35rem;
  padding: 0.05rem 0.5rem;
  border-radius: 999px;
  font-size: 0.8rem;
  font-weight: 600;
  color: var(--accent);
  background: var(--accent-bg);
}

.filters {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  gap: 0.75rem;
}

.filters .field {
  flex: 1 1 180px;
}

.restock-summary {
  padding: 0.6rem 0.85rem;
  border-radius: 10px;
  background: var(--accent-bg);
  border: 1px solid var(--accent-border);
  font-size: 0.86rem;
  color: var(--text-h);
}

.suggestions-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
  gap: 0.8rem;
}

.suggestion {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
  padding: 0.85rem 0.95rem;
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
  font-size: 0.92rem;
  color: var(--text-h);
}

.suggestion-qty {
  padding: 0.14rem 0.55rem;
  border-radius: 999px;
  background: var(--accent-bg);
  color: var(--accent);
  font-size: 0.76rem;
  font-weight: 700;
  white-space: nowrap;
}

.suggestion-detail {
  font-size: 0.76rem;
}

.suggestion-text {
  font-size: 0.84rem;
  color: var(--text-h);
}

.suggestion-apply {
  margin-top: auto;
  border: 1px solid var(--accent-border);
  background: transparent;
  color: var(--accent);
}

.suggestion-apply:hover {
  background: var(--accent-bg);
}

.suggestions-source {
  font-size: 0.75rem;
}

.movements-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
  max-height: 360px;
  overflow-y: auto;
}

.movement {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto auto auto;
  align-items: center;
  gap: 0.5rem 0.75rem;
  padding: 0.58rem 0.75rem;
  border: 1px solid var(--border);
  border-radius: 11px;
  background: var(--surface-alt);
  font-size: 0.82rem;
}

.movement-type {
  padding: 0.14rem 0.52rem;
  border-radius: 999px;
  font-size: 0.68rem;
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
  white-space: nowrap;
}

.movement-stock,
.movement-date {
  font-size: 0.76rem;
  white-space: nowrap;
}

/* Botón flotante y panel lateral del Chatbot */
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

@media (max-width: 960px) {
  .panel-layout,
  .layout {
    grid-template-columns: 1fr;
  }

  .tab-btn--ai {
    margin-left: 0;
  }
}

@media (max-width: 640px) {
  .movement {
    grid-template-columns: auto 1fr;
  }
  .hero-overlay {
    padding: 1.25rem;
  }
  .chatbot-page {
    padding: 0.5rem;
  }
}
</style>
