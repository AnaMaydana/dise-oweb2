<script setup>
import { computed, onBeforeUnmount, ref } from 'vue'
import AsistenteIA from './components/AsistenteIA.vue'
import CarritoPedido from './components/CarritoPedido.vue'
import CatalogoVisual from './components/CatalogoVisual.vue'
import OllamaStatusBadge from './components/OllamaStatusBadge.vue'
import ProductForm from './components/ProductForm.vue'
import ProductList from './components/ProductList.vue'
import {
  addProduct,
  exportarCSV,
  movimientos,
  products,
  registrarEntrada,
  registrarSalida,
  registrarVentaPedido,
  removeProduct,
  reponerProducto,
  reponerTodo,
  restablecerCatalogo,
  updateProduct,
} from './composables/useProducts'
import { MODELO_IA } from './services/asistente'
import { solicitarRecomendaciones } from './services/recomendaciones'
import { formatDateTime, formatPrice } from './utils/format'

const activeTab = ref('vitrina')
const search = ref('')
const categoriaFiltro = ref('')
const filtroMovimiento = ref('todos')
const editingProduct = ref(null)
const notification = ref(null)
const pedido = ref([])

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

const ventasRegistradasBs = computed(() =>
  movimientos.value
    .filter((m) => m.tipo === 'salida')
    .reduce((acc, m) => acc + (Number(m.monto) || 0), 0),
)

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

const pedidoConStock = computed(() =>
  pedido.value
    .map((item) => {
      const prod = products.value.find((p) => p.id === item.id)
      if (!prod || prod.stock <= 0) return null
      return {
        id: prod.id,
        nombre: prod.nombre,
        precio: prod.precio,
        imagen: prod.imagen,
        stockDisponible: prod.stock,
        cantidad: Math.min(item.cantidad, prod.stock),
      }
    })
    .filter(Boolean),
)

const emptyMessage = computed(() =>
  products.value.length === 0
    ? 'Aún no hay productos registrados. Agrega el primero en la pestaña Gestión.'
    : 'Ningún producto coincide con la búsqueda o el filtro.',
)

const etiquetasMovimiento = {
  entrada: 'Entrada',
  salida: 'Venta / Salida',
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
  activeTab.value = 'gestion'
}

function handleCancel() {
  editingProduct.value = null
}

function handleRemove(product) {
  const confirmed = window.confirm(
    `¿Eliminar «${product.nombre}» del catálogo? Esta acción no se puede deshacer.`,
  )
  if (!confirmed) return

  removeProduct(product.id)
  pedido.value = pedido.value.filter((item) => item.id !== product.id)
  if (editingProduct.value && editingProduct.value.id === product.id) {
    editingProduct.value = null
  }
  notify(`«${product.nombre}» se eliminó del inventario.`, 'danger')
}

function clearFilters() {
  search.value = ''
  categoriaFiltro.value = ''
}

function handleAgregarPedido(product) {
  if (product.stock <= 0) return
  const existente = pedido.value.find((item) => item.id === product.id)
  if (existente) {
    if (existente.cantidad >= product.stock) {
      notify(`Ya agregaste todo el stock disponible de «${product.nombre}».`, 'info')
      return
    }
    existente.cantidad += 1
  } else {
    pedido.value = [...pedido.value, { id: product.id, cantidad: 1 }]
  }
}

function handleIncrementarPedido(id) {
  const prod = products.value.find((p) => p.id === id)
  const item = pedido.value.find((i) => i.id === id)
  if (prod && item && item.cantidad < prod.stock) {
    item.cantidad += 1
  }
}

function handleDecrementarPedido(id) {
  const item = pedido.value.find((i) => i.id === id)
  if (!item) return
  if (item.cantidad <= 1) {
    pedido.value = pedido.value.filter((i) => i.id !== id)
  } else {
    item.cantidad -= 1
  }
}

function handleQuitarPedido(id) {
  pedido.value = pedido.value.filter((i) => i.id !== id)
}

function handleVaciarPedido() {
  pedido.value = []
}

function handleConfirmarVenta() {
  if (pedidoConStock.value.length === 0) return
  const resultado = registrarVentaPedido(pedidoConStock.value)
  pedido.value = []
  if (resultado.totalUnidades > 0) {
    notify(
      `Venta confirmada: ${resultado.totalUnidades} u. por ${formatPrice(resultado.totalBs)}. Stock actualizado automáticamente.`,
    )
  }
}

function handleSalida(product) {
  const result = registrarSalida(product.id)
  if (!result) {
    notify(`«${product.nombre}» no tiene stock disponible.`, 'danger')
    return
  }
  notify(
    `Venta rápida: «${product.nombre}» −1 (stock ${result.stockAnterior} → ${result.stockNuevo}).`,
  )
}

function handleEntrada(product) {
  const result = registrarEntrada(product.id)
  if (!result) return
  notify(
    `Producción/entrada: «${product.nombre}» +1 (stock ${result.stockAnterior} → ${result.stockNuevo}).`,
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
    `Reposición aplicada: «${item.nombre}» +${result.cantidad} u. (stock ${result.stockAnterior} → ${result.stockNuevo}).`,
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
    `Reposición automática aplicada a ${result.cantidadProductos} producto(s) (+${result.totalUnidades} u.).`,
  )
}

function handleExportarCSV() {
  exportarCSV()
  notify('Catálogo exportado en formato CSV.')
}

function handleRestablecer() {
  if (!window.confirm('¿Restaurar los 8 productos cruceños iniciales y limpiar el historial?')) return
  restablecerCatalogo()
  pedido.value = []
  sugerencias.value = []
  sugerenciasSolicitadas.value = false
  notify('Catálogo inicial de Aroma Camba restaurado.')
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
  <div class="app-shell">
    <!-- Hero editorial de marca -->
    <header class="hero-banner">
      <div class="hero-overlay">
        <div class="hero-top">
          <div class="hero-brand">
            <span class="hero-eyebrow">Santa Cruz de la Sierra · Café &amp; Horneados Típicos</span>
            <h1>Aroma Camba</h1>
            <p class="hero-subtitle">
              Vitrina digital, punto de venta rápido y gestión automatizada de inventario potenciada
              con inteligencia artificial local en Ollama.
            </p>
            <div class="hero-badges">
              <span class="model-chip">
                <span class="chip-dot" aria-hidden="true"></span>
                Modelo IA: <strong>{{ MODELO_IA }}</strong>
              </span>
              <button type="button" class="btn btn--hero" @click="handleSuggest">
                Sugerir reposición IA ({{ productosCriticos.length }})
              </button>
            </div>
          </div>

          <div class="hero-status">
            <OllamaStatusBadge />
          </div>
        </div>

        <dl class="kpi-strip">
          <div class="kpi-card">
            <dt>Catálogo</dt>
            <dd>{{ products.length }} productos</dd>
          </div>
          <div class="kpi-card">
            <dt>Unidades en vitrina</dt>
            <dd>{{ totalUnidades }} u.</dd>
          </div>
          <div class="kpi-card" :class="{ 'kpi-card--warn': productosCriticos.length > 0 }">
            <dt>Por hornear / reponer</dt>
            <dd>{{ productosCriticos.length }} alertas</dd>
          </div>
          <div class="kpi-card">
            <dt>Valor inventario</dt>
            <dd>{{ formatPrice(valorInventario) }}</dd>
          </div>
          <div class="kpi-card kpi-card--leaf">
            <dt>Ventas registradas</dt>
            <dd>{{ formatPrice(ventasRegistradasBs) }}</dd>
          </div>
        </dl>
      </div>
    </header>

    <!-- Navegación principal por pestañas -->
    <nav class="tabs-bar" aria-label="Secciones de Aroma Camba">
      <button
        type="button"
        class="tab-btn"
        :class="{ 'tab-btn--active': activeTab === 'vitrina' }"
        @click="activeTab = 'vitrina'"
      >
        Vitrina y Ventas
        <span class="tab-pill">{{ products.length }}</span>
      </button>
      <button
        type="button"
        class="tab-btn"
        :class="{ 'tab-btn--active': activeTab === 'gestion' }"
        @click="activeTab = 'gestion'"
      >
        Gestión de Productos
      </button>
      <button
        type="button"
        class="tab-btn"
        :class="{ 'tab-btn--active': activeTab === 'reposicion' }"
        @click="activeTab = 'reposicion'"
      >
        Reposición IA y Movimientos
        <span v-if="productosCriticos.length" class="tab-pill tab-pill--warn">
          {{ productosCriticos.length }}
        </span>
      </button>
      <button
        type="button"
        class="tab-btn"
        :class="{ 'tab-btn--active': activeTab === 'asistente' }"
        @click="activeTab = 'asistente'"
      >
        Asistente IA Local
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

    <!-- TAB 1: VITRINA VISUAL + POS -->
    <section v-if="activeTab === 'vitrina'" class="vitrina-layout">
      <div class="vitrina-main">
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
            <label class="sr-only" for="buscar-vitrina">Buscar en vitrina</label>
            <input
              id="buscar-vitrina"
              v-model="search"
              type="search"
              placeholder="Buscar cuñapé, café, mocochinchi…"
            />
            <button v-if="hasFilters" type="button" class="btn btn--ghost btn--sm" @click="clearFilters">
              Limpiar
            </button>
          </div>
        </div>

        <CatalogoVisual
          :products="filteredProducts"
          :empty-message="emptyMessage"
          @agregar-pedido="handleAgregarPedido"
          @entrada="handleEntrada"
          @salida="handleSalida"
          @editar="handleEdit"
          @reponer="handleAplicarReposicion"
        />
      </div>

      <CarritoPedido
        :items="pedidoConStock"
        @incrementar="handleIncrementarPedido"
        @decrementar="handleDecrementarPedido"
        @quitar="handleQuitarPedido"
        @vaciar="handleVaciarPedido"
        @confirmar="handleConfirmarVenta"
      />
    </section>

    <!-- TAB 2: GESTIÓN CRUD + IMÁGENES + CSV -->
    <section v-else-if="activeTab === 'gestion'" class="layout">
      <section class="card form-card" aria-labelledby="form-title">
        <h2 id="form-title">{{ editingProduct ? 'Editar producto' : 'Nuevo producto' }}</h2>
        <p class="card-hint">
          {{
            editingProduct
              ? 'Actualiza los datos, foto o niveles de reposición.'
              : 'Agrega un nuevo horneado, café o bebida con foto propia o sugerida.'
          }}
        </p>
        <ProductForm :product="editingProduct" @save="handleSubmit" @cancel="handleCancel" />
      </section>

      <section class="card list-card" aria-labelledby="list-title">
        <div class="list-header">
          <h2 id="list-title">
            Tabla de inventario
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
              placeholder="Producto, productor o categoría"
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

    <!-- TAB 3: REPOSICIÓN IA Y MOVIMIENTOS -->
    <section v-else-if="activeTab === 'reposicion'" class="stack-section">
      <section class="card suggestions-card" aria-labelledby="suggestions-title" aria-live="polite">
        <div class="suggestions-header">
          <div>
            <h2 id="suggestions-title">Plan de reposición automatizada con IA</h2>
            <p class="card-hint">
              Calcula las cantidades exactas y el monto estimado en Bs. para productos bajo stock
              mínimo; Ollama ({{ MODELO_IA }}) redacta la justificación operativa.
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
              ¡Todo al día! Ningún producto está por debajo de su stock mínimo.
            </p>
            <template v-else>
              <p class="restock-summary">
                Inversión estimada a precio de vitrina para reposición completa:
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
          Tienes <strong>{{ productosCriticos.length }}</strong> producto(s) en o por debajo de su
          stock mínimo. Presiona <strong>Calcular con Ollama</strong> para generar el plan detallado.
        </p>
      </section>

      <section class="card historial-card" aria-labelledby="historial-title">
        <div class="suggestions-header">
          <div>
            <h2 id="historial-title">Historial automático de movimientos</h2>
            <p class="card-hint">
              Registro cronológico de ventas, entradas de horno y reposiciones automáticas.
            </p>
          </div>
          <div class="movement-filters" role="group" aria-label="Filtrar movimientos">
            <button
              v-for="tipo in ['todos', 'salida', 'entrada', 'reposicion']"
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
          No hay movimientos registrados en esta categoría todavía.
        </p>
        <ul v-else class="movements-list">
          <li v-for="movimiento in movimientosFiltrados" :key="movimiento.id" class="movement">
            <span class="movement-type" :class="`movement-type--${movimiento.tipo}`">
              {{ etiquetaMovimiento(movimiento.tipo) }}
            </span>
            <span class="movement-name">{{ movimiento.productoNombre }}</span>
            <span class="movement-qty">
              {{ movimiento.tipo === 'salida' ? '−' : '+' }}{{ movimiento.cantidad }} u.
              <template v-if="movimiento.monto > 0"> ({{ formatPrice(movimiento.monto) }})</template>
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

    <!-- TAB 4: ASISTENTE IA CON CONTEXTO LATERAL -->
    <section v-else class="ai-layout">
      <AsistenteIA :productos="products" />

      <aside class="card ai-side">
        <h2>Alertas activas en contexto</h2>
        <p class="card-hint">
          El asistente <strong>{{ MODELO_IA }}</strong> lee estos datos en vivo antes de cada
          respuesta.
        </p>

        <p v-if="productosCriticos.length === 0" class="card-hint">
          Todos los productos tienen stock saludable.
        </p>
        <ul v-else class="mini-alerts">
          <li v-for="prod in productosCriticos" :key="prod.id" class="mini-alert-item">
            <img :src="prod.imagen" :alt="prod.nombre" />
            <div class="mini-alert-info">
              <strong>{{ prod.nombre }}</strong>
              <span>Stock {{ prod.stock }} / mín. {{ prod.stockMinimo }}</span>
            </div>
            <button
              type="button"
              class="btn btn--ghost btn--sm"
              @click="handleAplicarReposicion(prod)"
            >
              Reponer
            </button>
          </li>
        </ul>
      </aside>
    </section>
  </div>
</template>

<style scoped>
.app-shell {
  width: 100%;
  max-width: 1220px;
  margin: 0 auto;
  padding: 1.25rem 1.25rem 3rem;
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
  max-width: 660px;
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
  font-size: clamp(1.9rem, 3.2vw, 2.55rem);
  letter-spacing: -0.025em;
}

.hero-subtitle {
  color: rgba(253, 246, 236, 0.9);
  font-size: 0.95rem;
  line-height: 1.5;
}

.hero-badges {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.65rem;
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

.vitrina-layout {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 330px;
  gap: 1.25rem;
  align-items: start;
}

.vitrina-main {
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

.ai-layout {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 330px;
  gap: 1.25rem;
  align-items: start;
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

.mini-alerts {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 0.55rem;
}

.mini-alert-item {
  display: flex;
  align-items: center;
  gap: 0.6rem;
  padding: 0.5rem;
  border: 1px solid var(--border);
  border-radius: 12px;
  background: var(--surface-alt);
}

.mini-alert-item img {
  width: 42px;
  height: 42px;
  border-radius: 8px;
  object-fit: cover;
  flex-shrink: 0;
}

.mini-alert-info {
  display: flex;
  flex-direction: column;
  min-width: 0;
  flex: 1;
}

.mini-alert-info strong {
  font-size: 0.82rem;
  color: var(--text-h);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.mini-alert-info span {
  font-size: 0.72rem;
  color: var(--warning);
}

@media (max-width: 960px) {
  .vitrina-layout,
  .layout,
  .ai-layout {
    grid-template-columns: 1fr;
  }
}

@media (max-width: 640px) {
  .movement {
    grid-template-columns: auto 1fr;
  }
  .hero-overlay {
    padding: 1.25rem;
  }
}
</style>
