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
        Listado administrativo de productos de Aroma Camba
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
            <div class="prod-cell">
              <img :src="product.imagen" :alt="product.nombre" class="thumb" />
              <div>
                <span class="nombre">{{ product.nombre }}</span>
                <span class="marca">{{ product.marca || 'Producción propia' }}</span>
              </div>
            </div>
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
          </td>
          <td>
            <div class="actions">
              <button
                type="button"
                class="btn btn--ghost btn--sm"
                :disabled="product.stock <= 0"
                title="Registrar salida (-1 venta)"
                @click="emit('salida', product)"
              >
                −1
              </button>
              <button
                type="button"
                class="btn btn--ghost btn--sm"
                title="Registrar entrada (+1 producción)"
                @click="emit('entrada', product)"
              >
                +1
              </button>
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
  font-size: 0.88rem;
}

th {
  padding: 0.65rem 0.75rem;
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

td {
  padding: 0.65rem 0.75rem;
  border-bottom: 1px solid var(--border);
  vertical-align: middle;
}

tbody tr:last-child td {
  border-bottom: none;
}

tbody tr:hover {
  background: var(--accent-bg);
}

.prod-cell {
  display: flex;
  align-items: center;
  gap: 0.65rem;
}

.thumb {
  width: 42px;
  height: 42px;
  border-radius: 9px;
  object-fit: cover;
  border: 1px solid var(--border);
  flex-shrink: 0;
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
  font-size: 0.75rem;
  color: var(--text);
}

.stock {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
}

.reorder {
  display: block;
  margin-top: 0.12rem;
  font-size: 0.7rem;
  color: var(--text);
}

.badge {
  display: inline-block;
  padding: 0.08rem 0.42rem;
  border-radius: 999px;
  font-size: 0.68rem;
  font-weight: 600;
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
  gap: 0.25rem;
  flex-wrap: wrap;
}
</style>
