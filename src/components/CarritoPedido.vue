<script setup>
import { computed } from 'vue'
import { formatPrice } from '../utils/format'

const props = defineProps({
  items: {
    type: Array,
    default: () => [],
  },
})

const emit = defineEmits(['incrementar', 'decrementar', 'quitar', 'vaciar', 'confirmar'])

const totalUnidades = computed(() =>
  props.items.reduce((acc, item) => acc + item.cantidad, 0),
)

const totalBs = computed(() =>
  props.items.reduce((acc, item) => acc + item.precio * item.cantidad, 0),
)
</script>

<template>
  <aside class="card pos-card" aria-labelledby="pos-title">
    <div class="pos-header">
      <div>
        <h2 id="pos-title">Comanda rápida (POS)</h2>
        <p class="card-hint">
          Arma un pedido de mostrador y descuenta el stock automáticamente al cobrar.
        </p>
      </div>
      <span class="pos-count">{{ totalUnidades }} u.</span>
    </div>

    <div v-if="items.length === 0" class="pos-empty">
      Agrega horneados, cafés o bebidas desde el catálogo con <strong>+ Al pedido</strong>.
    </div>

    <ul v-else class="pos-list">
      <li v-for="item in items" :key="item.id" class="pos-item">
        <img :src="item.imagen" :alt="item.nombre" />
        <div class="pos-info">
          <span class="pos-name">{{ item.nombre }}</span>
          <span class="pos-sub">
            {{ formatPrice(item.precio) }} × {{ item.cantidad }} =
            <strong>{{ formatPrice(item.precio * item.cantidad) }}</strong>
          </span>
        </div>
        <div class="pos-qty">
          <button type="button" class="btn btn--ghost btn--sm" @click="emit('decrementar', item.id)">
            −
          </button>
          <span>{{ item.cantidad }}</span>
          <button
            type="button"
            class="btn btn--ghost btn--sm"
            :disabled="item.cantidad >= item.stockDisponible"
            @click="emit('incrementar', item.id)"
          >
            +
          </button>
          <button
            type="button"
            class="btn btn--danger btn--sm"
            title="Quitar del pedido"
            @click="emit('quitar', item.id)"
          >
            ×
          </button>
        </div>
      </li>
    </ul>

    <div class="pos-footer">
      <div class="pos-total">
        <span>Total del pedido</span>
        <strong>{{ formatPrice(totalBs) }}</strong>
      </div>
      <div class="pos-actions">
        <button
          type="button"
          class="btn"
          :disabled="items.length === 0"
          @click="emit('confirmar')"
        >
          Cobrar y descontar stock
        </button>
        <button
          v-if="items.length > 0"
          type="button"
          class="btn btn--ghost btn--sm"
          @click="emit('vaciar')"
        >
          Vaciar
        </button>
      </div>
    </div>
  </aside>
</template>

<style scoped>
.pos-card {
  position: sticky;
  top: 1rem;
  gap: 0.9rem;
}

.pos-header {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 0.75rem;
}

.pos-count {
  padding: 0.2rem 0.6rem;
  border-radius: 999px;
  background: var(--leaf-bg);
  color: var(--leaf);
  font-size: 0.78rem;
  font-weight: 700;
  white-space: nowrap;
}

.pos-empty {
  padding: 1.25rem 0.9rem;
  border: 1px dashed var(--border);
  border-radius: 12px;
  background: var(--surface-alt);
  font-size: 0.84rem;
  text-align: center;
}

.pos-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 0.55rem;
  max-height: 320px;
  overflow-y: auto;
}

.pos-item {
  display: flex;
  align-items: center;
  gap: 0.6rem;
  padding: 0.5rem;
  border: 1px solid var(--border);
  border-radius: 12px;
  background: var(--surface-alt);
}

.pos-item img {
  width: 44px;
  height: 44px;
  border-radius: 8px;
  object-fit: cover;
  flex-shrink: 0;
}

.pos-info {
  display: flex;
  flex-direction: column;
  min-width: 0;
  flex: 1;
}

.pos-name {
  font-size: 0.84rem;
  font-weight: 600;
  color: var(--text-h);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.pos-sub {
  font-size: 0.74rem;
  color: var(--text);
}

.pos-qty {
  display: flex;
  align-items: center;
  gap: 0.2rem;
}

.pos-qty span {
  min-width: 1.2rem;
  text-align: center;
  font-size: 0.82rem;
  font-weight: 700;
  color: var(--text-h);
}

.pos-footer {
  border-top: 1px solid var(--border);
  padding-top: 0.8rem;
  display: flex;
  flex-direction: column;
  gap: 0.65rem;
}

.pos-total {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  font-size: 0.9rem;
}

.pos-total strong {
  font-size: 1.25rem;
  color: var(--accent);
}

.pos-actions {
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
}
</style>
