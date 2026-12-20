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

const emit = defineEmits(['edit', 'remove', 'entrada', 'salida'])

function stockClass(product) {
  if (product.stock <= 0) return 'badge--out'
  if (product.stock <= product.stockMinimo) return 'badge--low'
  return 'badge--ok'
}

function stockLabel(product) {
  if (product.stock <= 0) return 'Agotado'
  if (product.stock <= product.stockMinimo) return 'Bajo mínimo'
  return 'Disponible'
}
</script>

<template>
  <div v-if="products.length === 0" class="empty">
    <p>{{ emptyMessage }}</p>
  </div>

  <div v-else class="table-wrapper">
    <table>
      <caption class="sr-only">
        Catálogo e inventario de Aroma Camba
      </caption>
      <thead>
        <tr>
          <th scope="col">Producto</th>
          <th scope="col">Categoría</th>
          <th scope="col" class="num">Precio</th>
          <th scope="col" class="num">Stock</th>
          <th scope="col" class="actions-head">Acciones</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="product in products" :key="product.id">
          <td>
            <span class="nombre">{{ product.nombre }}</span>
            <span class="marca">{{ product.marca || 'Producción propia' }}</span>
          </td>
          <td>{{ product.categoria }}</td>
          <td class="num">{{ formatPrice(product.precio) }}</td>
          <td class="num">
            <span class="stock">
              <strong>{{ product.stock }}</strong>
              <span class="badge" :class="stockClass(product)">{{ stockLabel(product) }}</span>
            </span>
            <span class="reorder">
              mín. {{ product.stockMinimo }} · obj. {{ product.stockObjetivo }}
            </span>
            <div
              class="quick-controls"
              role="group"
              :aria-label="`Ajuste rápido de stock de ${product.nombre}`"
            >
              <button
                type="button"
                class="btn btn--ghost btn--sm quick-btn"
                :disabled="product.stock <= 0"
                title="Registrar salida de 1 unidad por venta"
                @click="emit('salida', product)"
              >
                −1 venta
              </button>
              <button
                type="button"
                class="btn btn--ghost btn--sm quick-btn"
                title="Registrar entrada de 1 unidad por producción o compra"
                @click="emit('entrada', product)"
              >
                +1 entrada
              </button>
            </div>
          </td>
          <td>
            <div class="actions">
              <button type="button" class="btn btn--ghost btn--sm" @click="emit('edit', product)">
                Editar
              </button>
              <button
                type="button"
                class="btn btn--danger btn--sm"
                @click="emit('remove', product)"
              >
                Eliminar
              </button>
            </div>
          </td>
        </tr>
      </tbody>
    </table>
  </div>
</template>

<style scoped>
.empty {
  padding: 2.5rem 1rem;
  text-align: center;
  color: var(--text);
  border: 1px dashed var(--border);
  border-radius: 12px;
  background: var(--surface-alt);
}

.table-wrapper {
  overflow-x: auto;
  border: 1px solid var(--border);
  border-radius: 12px;
}

table {
  width: 100%;
  border-collapse: collapse;
  font-size: 0.9rem;
}

th {
  padding: 0.65rem 0.85rem;
  text-align: left;
  font-size: 0.72rem;
  font-weight: 600;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--text);
  background: var(--surface-alt);
  border-bottom: 1px solid var(--border);
  white-space: nowrap;
}

td {
  padding: 0.7rem 0.85rem;
  border-bottom: 1px solid var(--border);
  vertical-align: middle;
}

tbody tr:last-child td {
  border-bottom: none;
}

tbody tr:hover {
  background: var(--accent-bg);
}

.num {
  text-align: right;
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}

.actions-head {
  text-align: right;
}

.nombre {
  display: block;
  font-weight: 600;
  color: var(--text-h);
}

.marca {
  display: block;
  font-size: 0.78rem;
  color: var(--text);
}

.stock {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
}

.reorder {
  display: block;
  margin-top: 0.15rem;
  font-size: 0.72rem;
  color: var(--text);
  white-space: nowrap;
}

.badge {
  display: inline-block;
  padding: 0.1rem 0.45rem;
  border-radius: 999px;
  font-size: 0.7rem;
  font-weight: 600;
  white-space: nowrap;
}

.badge--ok {
  color: var(--success);
  background: var(--success-bg);
}

.badge--low {
  color: var(--warning);
  background: var(--warning-bg);
}

.badge--out {
  color: var(--danger);
  background: var(--danger-bg);
}

.actions {
  display: flex;
  justify-content: flex-end;
  gap: 0.35rem;
}

.quick-controls {
  display: flex;
  flex-wrap: wrap;
  gap: 0.3rem;
  margin-top: 0.4rem;
}

.quick-btn {
  padding: 0.2rem 0.45rem;
  font-size: 0.72rem;
  white-space: nowrap;
}
</style>
