<script setup>
import { computed, onBeforeUnmount, ref } from 'vue'
import AsistenteIA from './components/AsistenteIA.vue'
import OllamaStatusBadge from './components/OllamaStatusBadge.vue'
import ProductForm from './components/ProductForm.vue'
import ProductList from './components/ProductList.vue'
import {
  addProduct,
  movimientos,
  products,
  registrarEntrada,
  registrarSalida,
  removeProduct,
  reponerProducto,
  reponerTodo,
  updateProduct,
} from './composables/useProducts'
import { MODELO_IA } from './services/asistente'
import { solicitarRecomendaciones } from './services/recomendaciones'
import { formatDateTime, formatPrice } from './utils/format'

const search = ref('')
const categoriaFiltro = ref('')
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

    return [product.nombre, product.marca, product.categoria].some((value) =>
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

const productosPorReponer = computed(
  () => products.value.filter((product) => product.stock <= product.stockMinimo).length,
)

const hasFilters = computed(() => Boolean(search.value.trim() || categoriaFiltro.value))

const movimientosRecientes = computed(() => movimientos.value.slice(0, 15))

const etiquetasMovimiento = {
  entrada: 'Entrada',
  salida: 'Salida',
  reposicion: 'Reposición',
}

function etiquetaMovimiento(tipo) {
  return etiquetasMovimiento[tipo] || tipo
}

const emptyMessage = computed(() =>
  products.value.length === 0
    ? 'Aún no hay productos registrados. Agrega el primero con el formulario.'
    : 'Ningún producto coincide con la búsqueda o el filtro.',
)

function notify(message, type = 'success') {
  notification.value = { message, type }
  clearTimeout(notificationTimer)
  notificationTimer = setTimeout(() => {
    notification.value = null
  }, 4000)
}

function handleSubmit(data) {
  if (editingProduct.value) {
    updateProduct(editingProduct.value.id, data)
    notify(`«${data.nombre}» se actualizó correctamente.`)
    editingProduct.value = null
    return
  }

  addProduct(data)
  notify(`«${data.nombre}» se agregó al catálogo de Aroma Camba.`)
}

function handleEdit(product) {
  editingProduct.value = { ...product }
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
    notify(`«${product.nombre}» no tiene stock disponible para registrar una salida.`, 'danger')
    return
  }
  notify(
    `Salida por venta: «${product.nombre}» −${result.cantidad} (stock ${result.stockAnterior} → ${result.stockNuevo}).`,
  )
}

function handleEntrada(product) {
  const result = registrarEntrada(product.id)
  if (!result) return
  notify(
    `Entrada por producción/compra: «${product.nombre}» +${result.cantidad} (stock ${result.stockAnterior} → ${result.stockNuevo}).`,
  )
}

function handleAplicarReposicion(item) {
  const result = reponerProducto(item.id)
  if (!result) {
    notify(`«${item.nombre}» ya está en su stock objetivo.`, 'info')
    return
  }
  sugerencias.value = sugerencias.value.filter((sugerencia) => sugerencia.id !== item.id)
  notify(
    `Reposición aplicada: «${item.nombre}» +${result.cantidad} (stock ${result.stockAnterior} → ${result.stockNuevo}).`,
  )
}

function handleReponerTodo() {
  const result = reponerTodo()
  if (result.cantidadProductos === 0) {
    notify('No hay productos pendientes de reposición.', 'info')
    return
  }
  const repuestosIds = new Set(result.repuestos.map((item) => item.id))
  sugerencias.value = sugerencias.value.filter((item) => !repuestosIds.has(item.id))
  notify(
    `Reposición automática aplicada a ${result.cantidadProductos} producto(s) (+${result.totalUnidades} unidades).`,
  )
}

async function handleSuggest() {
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
  <div class="app-shell">
    <header class="app-header">
      <div class="app-heading">
        <p class="eyebrow">Santa Cruz de la Sierra · Emprendimiento Local</p>
        <h1>Aroma Camba — Café y Horneados</h1>
        <p class="subtitle">
          Gestión de catálogo e inventario diario de horneados típicos, cafés de origen y bebidas
          cruceñas con apoyo de IA local mediante Ollama.
        </p>
        <p class="model-badge">
          <span class="model-badge__dot" aria-hidden="true"></span>
          Modelo IA activo: <strong>{{ MODELO_IA }}</strong>
        </p>
      </div>

      <div class="header-side">
        <OllamaStatusBadge />
        <dl class="stats">
          <div>
            <dt>Productos</dt>
            <dd>{{ products.length }}</dd>
          </div>
          <div>
            <dt>Unidades</dt>
            <dd>{{ totalUnidades }}</dd>
          </div>
          <div>
            <dt>Por reponer</dt>
            <dd class="stat-alert">{{ productosPorReponer }}</dd>
          </div>
          <div>
            <dt>Valor total</dt>
            <dd>{{ formatPrice(valorInventario) }}</dd>
          </div>
        </dl>
      </div>
    </header>

    <p
      v-if="notification"
      class="notification"
      :class="`notification--${notification.type}`"
      role="status"
      aria-live="polite"
    >
      {{ notification.message }}
    </p>

    <main class="layout">
      <section class="card form-card" aria-labelledby="form-title">
        <h2 id="form-title">{{ editingProduct ? 'Editar producto' : 'Nuevo producto' }}</h2>
        <p class="card-hint">
          {{
            editingProduct
              ? 'Modifica los datos del producto y guarda los cambios.'
              : 'Registra un horneado, café o bebida en el catálogo local.'
          }}
        </p>
        <ProductForm :product="editingProduct" @save="handleSubmit" @cancel="handleCancel" />
      </section>

      <section class="card list-card" aria-labelledby="list-title">
        <div class="list-header">
          <h2 id="list-title">
            Catálogo e inventario
            <span class="count">{{ filteredProducts.length }}</span>
          </h2>
          <button type="button" class="btn" :disabled="sugerenciasCargando" @click="handleSuggest">
            {{ sugerenciasCargando ? 'Analizando…' : 'Sugerir reposición (IA)' }}
          </button>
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
    </main>

    <section class="card historial-card" aria-labelledby="historial-title">
      <div class="suggestions-header">
        <div>
          <h2 id="historial-title">Historial de movimientos</h2>
          <p class="card-hint">
            Entradas (+1), salidas (−1 venta) y reposiciones registradas automáticamente con fecha
            y hora en este navegador.
          </p>
        </div>
        <span class="count">{{ movimientos.length }}</span>
      </div>

      <p v-if="movimientos.length === 0" class="card-hint">
        Aún no hay movimientos registrados. Usa los botones rápidos de cada producto o aplica una
        reposición.
      </p>
      <ul v-else class="movements-list">
        <li v-for="movimiento in movimientosRecientes" :key="movimiento.id" class="movement">
          <span class="movement-type" :class="`movement-type--${movimiento.tipo}`">
            {{ etiquetaMovimiento(movimiento.tipo) }}
          </span>
          <span class="movement-name">{{ movimiento.productoNombre }}</span>
          <span class="movement-qty">
            {{ movimiento.tipo === 'salida' ? '−' : '+' }}{{ movimiento.cantidad }}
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

    <AsistenteIA :productos="products" />

    <section
      v-if="sugerenciasSolicitadas"
      class="card suggestions-card"
      aria-labelledby="suggestions-title"
      aria-live="polite"
    >
      <div class="suggestions-header">
        <div>
          <h2 id="suggestions-title">Sugerencias de reposición y horneado</h2>
          <p class="card-hint">
            Las cantidades se calculan en el servidor local según stock mínimo y objetivo. Ollama
            redacta la explicación operativa para el equipo de Aroma Camba.
          </p>
          <p class="model-pill">
            Modelo IA: <strong>{{ MODELO_IA }}</strong>
          </p>
        </div>
        <div class="suggestions-actions">
          <button
            v-if="!sugerenciasCargando && sugerencias.length > 0"
            type="button"
            class="btn btn--sm"
            @click="handleReponerTodo"
          >
            Reponer todo automáticamente
          </button>
          <button
            v-if="!sugerenciasCargando"
            type="button"
            class="btn btn--ghost btn--sm"
            @click="handleSuggest"
          >
            Actualizar
          </button>
        </div>
      </div>

      <p v-if="sugerenciasError" class="notification notification--danger" role="alert">
        {{ sugerenciasError }}
      </p>

      <template v-else>
        <p v-if="sugerenciasCargando" class="card-hint" role="status">
          Consultando al servidor local y a Ollama…
        </p>
        <template v-else>
          <p v-if="sugerenciasAviso" class="notification notification--info" role="status">
            {{ sugerenciasAviso }}
          </p>
          <p v-if="sugerencias.length === 0" class="card-hint">
            Todos los productos están por encima de su stock mínimo.
          </p>
          <ul v-else class="suggestions-list">
            <li v-for="item in sugerencias" :key="item.id" class="suggestion">
              <div class="suggestion-head">
                <span class="suggestion-name">{{ item.nombre }}</span>
                <span class="suggestion-qty">Reponer {{ item.cantidad }}</span>
              </div>
              <p class="suggestion-detail">
                Stock {{ item.stock }} · mínimo {{ item.stockMinimo }} · objetivo
                {{ item.stockObjetivo }}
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
            Las cantidades fueron calculadas por el servidor.
          </p>
        </template>
      </template>
    </section>
  </div>
</template>

<style scoped>
.app-shell {
  width: 100%;
  max-width: 1120px;
  margin: 0 auto;
  padding: 2rem 1.25rem 3rem;
  display: flex;
  flex-direction: column;
  gap: 1.5rem;
}

.app-header {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  justify-content: space-between;
  gap: 1.5rem;
}

.header-side {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 0.75rem;
  max-width: 100%;
}

.app-heading {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
  max-width: 560px;
}

.eyebrow {
  font-size: 0.75rem;
  font-weight: 700;
  letter-spacing: 0.12em;
  text-transform: uppercase;
  color: var(--leaf);
}

.subtitle {
  font-size: 0.95rem;
}

.model-badge {
  display: inline-flex;
  align-items: center;
  align-self: flex-start;
  gap: 0.45rem;
  max-width: 100%;
  margin-top: 0.35rem;
  padding: 0.35rem 0.75rem;
  border: 1px solid var(--accent-border);
  border-radius: 999px;
  background: var(--accent-bg);
  color: var(--accent);
  font-size: 0.82rem;
  line-height: 1.35;
}

.model-badge strong {
  color: var(--text-h);
  font-weight: 700;
  overflow-wrap: anywhere;
}

.model-badge__dot {
  flex: 0 0 auto;
  width: 0.5rem;
  height: 0.5rem;
  border-radius: 50%;
  background: var(--leaf);
}

.model-pill {
  display: inline-flex;
  align-items: center;
  align-self: flex-start;
  gap: 0.4rem;
  max-width: 100%;
  margin-top: 0.35rem;
  padding: 0.25rem 0.65rem;
  border: 1px solid var(--accent-border);
  border-radius: 999px;
  background: var(--accent-bg);
  color: var(--accent);
  font-size: 0.78rem;
  line-height: 1.35;
}

.model-pill::before {
  content: '';
  flex: 0 0 auto;
  width: 0.4rem;
  height: 0.4rem;
  border-radius: 50%;
  background: var(--accent);
}

.model-pill strong {
  color: var(--text-h);
  font-weight: 700;
  overflow-wrap: anywhere;
}

.stats {
  display: flex;
  flex-wrap: wrap;
  gap: 1.35rem;
  margin: 0;
  padding: 0.8rem 1.15rem;
  border: 1px solid var(--border);
  border-radius: 12px;
  background: var(--surface);
  box-shadow: var(--shadow);
}

.stats div {
  display: flex;
  flex-direction: column;
  gap: 0.1rem;
}

.stats dt {
  font-size: 0.72rem;
  text-transform: uppercase;
  letter-spacing: 0.06em;
}

.stats dd {
  margin: 0;
  font-size: 1.1rem;
  font-weight: 700;
  color: var(--text-h);
  font-variant-numeric: tabular-nums;
}

.stat-alert {
  color: var(--warning) !important;
}

.notification {
  padding: 0.7rem 1rem;
  border-radius: 10px;
  border: 1px solid transparent;
  font-size: 0.9rem;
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

.layout {
  display: grid;
  grid-template-columns: minmax(300px, 370px) minmax(0, 1fr);
  gap: 1.25rem;
  align-items: start;
}

.card {
  display: flex;
  flex-direction: column;
  gap: 0.9rem;
  padding: 1.25rem;
  border: 1px solid var(--border);
  border-radius: 16px;
  background: var(--surface);
  box-shadow: var(--shadow);
}

.card-hint {
  font-size: 0.85rem;
}

.list-header {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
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
  flex: 1 1 190px;
}

.filters .btn {
  margin-bottom: 1px;
}

.suggestions-header {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: 0.85rem;
}

.suggestions-header > div:first-child {
  flex: 1 1 320px;
  min-width: 0;
}

.suggestions-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.45rem;
}

.suggestions-actions .btn {
  box-shadow: 0 8px 18px -16px rgba(45, 24, 10, 0.5);
}

.suggestion-apply {
  align-self: stretch;
  margin-top: 0.3rem;
  border: 1px solid var(--accent-border);
  background: transparent;
  color: var(--accent);
  font-size: 0.78rem;
  font-weight: 600;
  transition:
    background-color 0.15s ease,
    border-color 0.15s ease,
    transform 0.15s ease;
}

.suggestion-apply:hover:not(:disabled) {
  background: var(--accent-bg);
  color: var(--accent);
}

.suggestion-apply:active:not(:disabled) {
  transform: translateY(1px);
}

.historial-card {
  gap: 0.85rem;
}

.movements-list {
  list-style: none;
  margin: 0;
  padding: 0.1rem 0.15rem 0.1rem 0;
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
  max-height: 300px;
  overflow-y: auto;
  scrollbar-width: thin;
  scrollbar-color: var(--border) transparent;
}

.movements-list::-webkit-scrollbar {
  width: 8px;
}

.movements-list::-webkit-scrollbar-thumb {
  border: 2px solid transparent;
  border-radius: 999px;
  background: var(--border);
  background-clip: padding-box;
}

.movement {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto auto auto;
  align-items: center;
  gap: 0.45rem 0.75rem;
  padding: 0.55rem 0.75rem;
  border: 1px solid var(--border);
  border-radius: 11px;
  background: var(--surface-alt);
  font-size: 0.82rem;
  transition:
    border-color 0.15s ease,
    background-color 0.15s ease;
}

.movement:hover {
  border-color: var(--accent-border);
  background: var(--accent-bg);
}

.movement-type {
  padding: 0.14rem 0.52rem;
  border-radius: 999px;
  font-size: 0.68rem;
  font-weight: 700;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  white-space: nowrap;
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
  min-width: 0;
  color: var(--text-h);
  font-weight: 600;
  overflow-wrap: anywhere;
}

.movement-qty {
  padding: 0.1rem 0.42rem;
  border: 1px solid var(--border);
  border-radius: 999px;
  background: var(--surface);
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.movement-stock {
  color: var(--text);
  font-size: 0.78rem;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.movement-date {
  justify-self: end;
  color: var(--text);
  font-size: 0.74rem;
  white-space: nowrap;
}

.suggestions-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
  gap: 0.75rem;
}

.suggestion {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
  padding: 0.8rem 0.95rem;
  border: 1px solid var(--border);
  border-radius: 12px;
  background: var(--surface-alt);
  transition:
    border-color 0.15s ease,
    box-shadow 0.15s ease;
}

.suggestion:hover {
  border-color: var(--accent-border);
  box-shadow: 0 12px 24px -22px rgba(45, 24, 10, 0.55);
}

.suggestion-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 0.5rem;
}

.suggestion-name {
  font-size: 0.92rem;
  font-weight: 600;
  color: var(--text-h);
}

.suggestion-qty {
  flex: 0 0 auto;
  padding: 0.15rem 0.55rem;
  border-radius: 999px;
  background: var(--accent-bg);
  color: var(--accent);
  font-size: 0.78rem;
  font-weight: 700;
  white-space: nowrap;
}

.suggestion-detail {
  font-size: 0.78rem;
}

.suggestion-text {
  font-size: 0.85rem;
  color: var(--text-h);
}

.suggestions-source {
  font-size: 0.75rem;
  color: var(--text);
}

@media (max-width: 900px) {
  .layout {
    grid-template-columns: 1fr;
  }
}

@media (max-width: 760px) {
  .header-side {
    align-items: stretch;
    width: 100%;
  }

  .movement {
    grid-template-columns: auto minmax(0, 1fr) auto;
  }

  .movement-stock {
    grid-column: 2;
  }

  .movement-date {
    grid-column: 3;
    grid-row: 2;
    justify-self: end;
  }
}

@media (max-width: 560px) {
  .app-shell {
    padding: 1.25rem 0.85rem 2rem;
  }

  .stats {
    width: 100%;
    justify-content: space-between;
    gap: 0.75rem;
  }

  .suggestions-actions {
    width: 100%;
    flex-direction: column;
    align-items: stretch;
  }

  .suggestions-actions .btn {
    width: 100%;
  }

  .movement {
    grid-template-columns: auto minmax(0, 1fr);
    gap: 0.4rem 0.55rem;
  }

  .movement-qty {
    grid-column: 1;
    grid-row: 2;
    justify-self: start;
  }

  .movement-stock {
    grid-column: 2;
    grid-row: 2;
  }

  .movement-date {
    grid-column: 1 / -1;
    grid-row: 3;
    justify-self: start;
  }
}

@media (prefers-reduced-motion: reduce) {
  .movement,
  .suggestion,
  .suggestion-apply {
    transition: none;
  }

  .suggestion-apply:active:not(:disabled) {
    transform: none;
  }
}
</style>
