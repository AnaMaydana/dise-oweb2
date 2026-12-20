<script setup>
import { computed } from 'vue'
import { formatPrice } from '../utils/format'

const props = defineProps({
  products: {
    type: Array,
    required: true,
  },
})

const emit = defineEmits(['reponer', 'reponer-todo', 'sugerir-ia', 'exportar-csv'])

const totalUnidades = computed(() =>
  props.products.reduce((acc, p) => acc + p.stock, 0),
)

const criticos = computed(() =>
  props.products.filter((p) => p.stock <= p.stockMinimo),
)

const resumenCategorias = computed(() => {
  const mapa = new Map()
  for (const p of props.products) {
    const cat = p.categoria || 'Sin categoría'
    const actual = mapa.get(cat) || { categoria: cat, productos: 0, unidades: 0, valor: 0 }
    actual.productos += 1
    actual.unidades += p.stock
    actual.valor += p.precio * p.stock
    mapa.set(cat, actual)
  }
  const lista = [...mapa.values()].sort((a, b) => b.unidades - a.unidades)
  const maxUnidades = Math.max(...lista.map((c) => c.unidades), 1)
  return lista.map((item) => ({
    ...item,
    porcentaje: Math.round((item.unidades / maxUnidades) * 100),
  }))
})
</script>

<template>
  <aside class="card inv-panel" aria-labelledby="inv-panel-title">
    <div class="panel-header">
      <div>
        <h2 id="inv-panel-title">Control de Almacén</h2>
        <p class="card-hint">Distribución de existencias por categoría y alertas de stock.</p>
      </div>
      <span class="total-badge">{{ totalUnidades }} u.</span>
    </div>

    <div class="section-block">
      <h3 class="block-title">Existencias por categoría</h3>
      <ul class="cat-list">
        <li v-for="cat in resumenCategorias" :key="cat.categoria" class="cat-item">
          <div class="cat-row">
            <span class="cat-name">{{ cat.categoria }}</span>
            <span class="cat-nums">{{ cat.unidades }} u. · {{ formatPrice(cat.valor) }}</span>
          </div>
          <div class="bar-track">
            <div class="bar-fill" :style="{ width: `${cat.porcentaje}%` }"></div>
          </div>
        </li>
      </ul>
    </div>

    <div class="section-block">
      <div class="block-head">
        <h3 class="block-title">Alertas de reposición</h3>
        <span class="alert-pill" :class="{ 'alert-pill--ok': criticos.length === 0 }">
          {{ criticos.length }}
        </span>
      </div>

      <p v-if="criticos.length === 0" class="ok-box">
        Todos los ítems están por encima de su stock mínimo.
      </p>
      <ul v-else class="alert-list">
        <li v-for="prod in criticos" :key="prod.id" class="alert-item">
          <img :src="prod.imagen" :alt="prod.nombre" />
          <div class="alert-info">
            <span class="alert-name">{{ prod.nombre }}</span>
            <span class="alert-meta">
              Stock {{ prod.stock }} / mín. {{ prod.stockMinimo }} · faltan
              {{ Math.max(0, prod.stockObjetivo - prod.stock) }} u.
            </span>
          </div>
          <button
            type="button"
            class="btn btn--ghost btn--sm"
            @click="emit('reponer', prod)"
          >
            Reponer
          </button>
        </li>
      </ul>
    </div>

    <div class="panel-actions">
      <button type="button" class="btn btn--sm" @click="emit('sugerir-ia')">
        Analizar reposición con IA
      </button>
      <button
        v-if="criticos.length > 0"
        type="button"
        class="btn btn--ghost btn--sm"
        @click="emit('reponer-todo')"
      >
        Reponer todo al objetivo
      </button>
      <button type="button" class="btn btn--ghost btn--sm" @click="emit('exportar-csv')">
        Exportar inventario CSV
      </button>
    </div>
  </aside>
</template>

<style scoped>
.inv-panel {
  position: sticky;
  top: 1rem;
  gap: 1rem;
}

.panel-header {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 0.75rem;
}

.total-badge {
  padding: 0.2rem 0.65rem;
  border-radius: 999px;
  background: var(--leaf-bg);
  color: var(--leaf);
  font-size: 0.78rem;
  font-weight: 700;
  white-space: nowrap;
}

.section-block {
  display: flex;
  flex-direction: column;
  gap: 0.55rem;
}

.block-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.block-title {
  font-size: 0.76rem;
  text-transform: uppercase;
  letter-spacing: 0.06em;
  color: var(--text);
}

.cat-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 0.55rem;
}

.cat-item {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
}

.cat-row {
  display: flex;
  justify-content: space-between;
  gap: 0.5rem;
  font-size: 0.8rem;
}

.cat-name {
  font-weight: 600;
  color: var(--text-h);
}

.cat-nums {
  font-size: 0.75rem;
  color: var(--text);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.bar-track {
  height: 7px;
  border-radius: 999px;
  background: var(--surface-alt);
  border: 1px solid var(--border);
  overflow: hidden;
}

.bar-fill {
  height: 100%;
  border-radius: 999px;
  background: var(--accent);
  transition: width 0.25s ease;
}

.alert-pill {
  padding: 0.08rem 0.5rem;
  border-radius: 999px;
  background: var(--warning-bg);
  color: var(--warning);
  font-size: 0.74rem;
  font-weight: 700;
}

.alert-pill--ok {
  background: var(--success-bg);
  color: var(--success);
}

.ok-box {
  padding: 0.8rem;
  border: 1px dashed var(--success);
  border-radius: 10px;
  background: var(--success-bg);
  color: var(--success);
  font-size: 0.82rem;
  text-align: center;
}

.alert-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  max-height: 270px;
  overflow-y: auto;
}

.alert-item {
  display: flex;
  align-items: center;
  gap: 0.55rem;
  padding: 0.5rem;
  border: 1px solid var(--border);
  border-radius: 12px;
  background: var(--surface-alt);
}

.alert-item img {
  width: 40px;
  height: 40px;
  border-radius: 8px;
  object-fit: cover;
  flex-shrink: 0;
}

.alert-info {
  display: flex;
  flex-direction: column;
  min-width: 0;
  flex: 1;
}

.alert-name {
  font-size: 0.82rem;
  font-weight: 600;
  color: var(--text-h);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.alert-meta {
  font-size: 0.72rem;
  color: var(--warning);
}

.panel-actions {
  border-top: 1px solid var(--border);
  padding-top: 0.8rem;
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
}
</style>
