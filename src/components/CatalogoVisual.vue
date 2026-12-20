<script setup>
import { formatPrice } from '../utils/format'

defineProps({
  products: {
    type: Array,
    required: true,
  },
  emptyMessage: {
    type: String,
    default: 'No hay productos que mostrar.',
  },
})

const emit = defineEmits(['agregar-pedido', 'entrada', 'salida', 'editar', 'reponer'])

function stockClass(product) {
  if (product.stock <= 0) return 'pill--out'
  if (product.stock <= product.stockMinimo) return 'pill--low'
  return 'pill--ok'
}

function stockLabel(product) {
  if (product.stock <= 0) return 'Agotado'
  if (product.stock <= product.stockMinimo) return 'Bajo mínimo'
  return 'Disponible'
}

function stockPercent(product) {
  const objetivo = Math.max(product.stockObjetivo || 1, 1)
  return Math.min(100, Math.round((product.stock / objetivo) * 100))
}
</script>

<template>
  <div v-if="products.length === 0" class="empty-grid">
    <p>{{ emptyMessage }}</p>
  </div>

  <div v-else class="catalog-grid">
    <article v-for="product in products" :key="product.id" class="product-card">
      <div class="card-media">
        <img :src="product.imagen" :alt="product.nombre" loading="lazy" />
        <span class="cat-tag">{{ product.categoria }}</span>
        <span class="status-pill" :class="stockClass(product)">
          {{ stockLabel(product) }}
        </span>
      </div>

      <div class="card-body">
        <div class="card-top">
          <div>
            <h3>{{ product.nombre }}</h3>
            <p class="producer">{{ product.marca || 'Producción propia' }}</p>
          </div>
          <span class="price">{{ formatPrice(product.precio) }}</span>
        </div>

        <p v-if="product.descripcion" class="desc">{{ product.descripcion }}</p>

        <div class="stock-meter">
          <div class="stock-meta">
            <span>Stock: <strong>{{ product.stock }}</strong> u.</span>
            <span>Mín. {{ product.stockMinimo }} · Obj. {{ product.stockObjetivo }}</span>
          </div>
          <div class="progress-track" role="progressbar" :aria-valuenow="stockPercent(product)" aria-valuemin="0" aria-valuemax="100">
            <div
              class="progress-fill"
              :class="stockClass(product)"
              :style="{ width: `${stockPercent(product)}%` }"
            ></div>
          </div>
        </div>

        <div class="card-actions">
          <button
            type="button"
            class="btn btn--sm btn--order"
            :disabled="product.stock <= 0"
            @click="emit('agregar-pedido', product)"
          >
            {{ product.stock > 0 ? '+ Al pedido' : 'Sin stock' }}
          </button>

          <div class="quick-step">
            <button
              type="button"
              class="btn btn--ghost btn--sm"
              :disabled="product.stock <= 0"
              title="Registrar 1 venta rápida"
              @click="emit('salida', product)"
            >
              −1
            </button>
            <button
              type="button"
              class="btn btn--ghost btn--sm"
              title="Sumar 1 unidad producida"
              @click="emit('entrada', product)"
            >
              +1
            </button>
            <button
              v-if="product.stock <= product.stockMinimo"
              type="button"
              class="btn btn--leaf btn--sm"
              title="Reponer automáticamente al stock objetivo"
              @click="emit('reponer', product)"
            >
              Reponer
            </button>
            <button
              type="button"
              class="btn btn--ghost btn--sm"
              title="Editar producto"
              @click="emit('editar', product)"
            >
              Editar
            </button>
          </div>
        </div>
      </div>
    </article>
  </div>
</template>

<style scoped>
.empty-grid {
  padding: 2.5rem 1.25rem;
  text-align: center;
  border: 1px dashed var(--border);
  border-radius: 16px;
  background: var(--surface-alt);
}

.catalog-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
  gap: 1.1rem;
}

.product-card {
  display: flex;
  flex-direction: column;
  overflow: hidden;
  border: 1px solid var(--border);
  border-radius: 18px;
  background: var(--surface);
  box-shadow: var(--shadow);
  transition: transform 0.18s ease, border-color 0.18s ease;
}

.product-card:hover {
  transform: translateY(-2px);
  border-color: var(--accent-border);
}

.card-media {
  position: relative;
  aspect-ratio: 16 / 10;
  overflow: hidden;
  background: var(--surface-alt);
}

.card-media img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
  transition: transform 0.35s ease;
}

.product-card:hover .card-media img {
  transform: scale(1.04);
}

.cat-tag {
  position: absolute;
  left: 0.65rem;
  bottom: 0.65rem;
  padding: 0.2rem 0.6rem;
  border-radius: 999px;
  background: rgba(28, 17, 10, 0.78);
  color: #fdf7ef;
  font-size: 0.7rem;
  font-weight: 600;
  backdrop-filter: blur(4px);
}

.status-pill {
  position: absolute;
  right: 0.65rem;
  top: 0.65rem;
  padding: 0.2rem 0.6rem;
  border-radius: 999px;
  font-size: 0.7rem;
  font-weight: 700;
  backdrop-filter: blur(6px);
}

.pill--ok {
  background: rgba(22, 101, 52, 0.9);
  color: #f0fdf4;
}

.pill--low {
  background: rgba(180, 83, 9, 0.92);
  color: #fffbeb;
}

.pill--out {
  background: rgba(185, 28, 28, 0.92);
  color: #fef2f2;
}

.card-body {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 0.65rem;
  padding: 0.95rem 1rem 1rem;
}

.card-top {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 0.5rem;
}

.card-top h3 {
  font-size: 0.98rem;
  line-height: 1.25;
}

.producer {
  font-size: 0.76rem;
  color: var(--text);
  margin-top: 0.15rem;
}

.price {
  flex-shrink: 0;
  font-size: 0.98rem;
  font-weight: 800;
  color: var(--accent);
  font-variant-numeric: tabular-nums;
}

.desc {
  font-size: 0.81rem;
  line-height: 1.42;
  color: var(--text);
}

.stock-meter {
  margin-top: auto;
  display: flex;
  flex-direction: column;
  gap: 0.3rem;
}

.stock-meta {
  display: flex;
  justify-content: space-between;
  font-size: 0.75rem;
  color: var(--text);
}

.stock-meta strong {
  color: var(--text-h);
}

.progress-track {
  height: 7px;
  border-radius: 999px;
  background: var(--surface-alt);
  overflow: hidden;
  border: 1px solid var(--border);
}

.progress-fill {
  height: 100%;
  border-radius: 999px;
  transition: width 0.25s ease;
}

.progress-fill.pill--ok {
  background: var(--success);
}

.progress-fill.pill--low {
  background: var(--warning);
}

.progress-fill.pill--out {
  background: var(--danger);
}

.card-actions {
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
  padding-top: 0.3rem;
}

.btn--order {
  width: 100%;
}

.quick-step {
  display: flex;
  flex-wrap: wrap;
  gap: 0.3rem;
}

.quick-step .btn {
  flex: 1 1 auto;
}

.btn--leaf {
  background: var(--leaf);
  color: #ffffff;
}

.btn--leaf:hover:not(:disabled) {
  filter: brightness(0.92);
}
</style>
