<script setup>
import { computed, reactive, ref, watch } from 'vue'

const props = defineProps({
  product: {
    type: Object,
    default: null,
  },
})

const emit = defineEmits(['save', 'cancel'])

const categoriasSugeridas = [
  'Horneados típicos',
  'Cafés de origen',
  'Bebidas locales',
  'Repostería regional',
  'Combos y desayunos',
  'Insumos',
]

const createEmptyForm = () => ({
  nombre: '',
  categoria: '',
  marca: '',
  precio: '',
  stock: '',
  stockMinimo: '4',
  stockObjetivo: '16',
})

const form = reactive(createEmptyForm())
const errors = reactive({})
const submitted = ref(false)

const isEditing = computed(() => Boolean(props.product))

function clearErrors() {
  Object.keys(errors).forEach((key) => {
    delete errors[key]
  })
}

function validarEnteroNoNegativo(valor, campo, nombre) {
  if (valor === '' || valor === null) {
    errors[campo] = `El ${nombre} es obligatorio.`
    return null
  }

  const numero = Number(valor)
  if (!Number.isFinite(numero) || !Number.isInteger(numero)) {
    errors[campo] = `El ${nombre} debe ser un número entero.`
    return null
  }

  if (numero < 0) {
    errors[campo] = `El ${nombre} no puede ser negativo.`
    return null
  }

  return numero
}

function validate() {
  clearErrors()

  const nombre = form.nombre.trim()
  const categoria = form.categoria.trim()

  if (!nombre) {
    errors.nombre = 'El nombre es obligatorio.'
  } else if (nombre.length > 80) {
    errors.nombre = 'El nombre no puede superar los 80 caracteres.'
  }

  if (!categoria) {
    errors.categoria = 'La categoría es obligatoria.'
  } else if (categoria.length > 40) {
    errors.categoria = 'La categoría no puede superar los 40 caracteres.'
  }

  if (form.precio === '' || form.precio === null) {
    errors.precio = 'Indica el precio en Bs.'
  } else {
    const precio = Number(form.precio)
    if (!Number.isFinite(precio)) {
      errors.precio = 'El precio debe ser un número.'
    } else if (precio < 0) {
      errors.precio = 'El precio no puede ser negativo.'
    }
  }

  const stock = validarEnteroNoNegativo(form.stock, 'stock', 'stock')
  const stockMinimo = validarEnteroNoNegativo(form.stockMinimo, 'stockMinimo', 'stock mínimo')
  const stockObjetivo = validarEnteroNoNegativo(
    form.stockObjetivo,
    'stockObjetivo',
    'stock objetivo',
  )

  if (stockObjetivo !== null && stockMinimo !== null && stockObjetivo < stockMinimo) {
    errors.stockObjetivo = 'El stock objetivo debe ser mayor o igual que el stock mínimo.'
  }

  return Object.keys(errors).length === 0
}

function handleSubmit() {
  submitted.value = true
  if (!validate()) return

  emit('save', {
    nombre: form.nombre.trim(),
    categoria: form.categoria.trim(),
    marca: form.marca.trim(),
    precio: Number(form.precio),
    stock: Number(form.stock),
    stockMinimo: Number(form.stockMinimo),
    stockObjetivo: Number(form.stockObjetivo),
  })

  submitted.value = false
  Object.assign(form, createEmptyForm())
  clearErrors()
}

function handleInput() {
  if (submitted.value) validate()
}

function handleCancel() {
  submitted.value = false
  clearErrors()
  emit('cancel')
}

watch(
  () => props.product,
  (product) => {
    submitted.value = false
    clearErrors()

    if (product) {
      Object.assign(form, {
        nombre: product.nombre ?? '',
        categoria: product.categoria ?? '',
        marca: product.marca ?? '',
        precio: String(product.precio ?? ''),
        stock: String(product.stock ?? ''),
        stockMinimo: String(product.stockMinimo ?? ''),
        stockObjetivo: String(product.stockObjetivo ?? ''),
      })
    } else {
      Object.assign(form, createEmptyForm())
    }
  },
  { immediate: true },
)
</script>

<template>
  <form class="product-form" novalidate @submit.prevent="handleSubmit" @input="handleInput">
    <div class="form-grid">
      <div class="field field--full" :class="{ 'field--invalid': errors.nombre }">
        <label for="producto-nombre">Producto <span class="required">*</span></label>
        <input
          id="producto-nombre"
          v-model="form.nombre"
          type="text"
          autocomplete="off"
          placeholder="Ej. Cuñapé artesanal horneado"
          :aria-invalid="Boolean(errors.nombre)"
          :aria-describedby="errors.nombre ? 'error-nombre' : undefined"
        />
        <p v-if="errors.nombre" id="error-nombre" class="error">{{ errors.nombre }}</p>
      </div>

      <div class="field" :class="{ 'field--invalid': errors.categoria }">
        <label for="producto-categoria">Categoría <span class="required">*</span></label>
        <input
          id="producto-categoria"
          v-model="form.categoria"
          type="text"
          list="categorias-sugeridas"
          autocomplete="off"
          placeholder="Ej. Horneados típicos"
          :aria-invalid="Boolean(errors.categoria)"
          :aria-describedby="errors.categoria ? 'error-categoria' : undefined"
        />
        <datalist id="categorias-sugeridas">
          <option v-for="categoria in categoriasSugeridas" :key="categoria" :value="categoria" />
        </datalist>
        <p v-if="errors.categoria" id="error-categoria" class="error">{{ errors.categoria }}</p>
      </div>

      <div class="field">
        <label for="producto-marca">Productor / Proveedor</label>
        <input
          id="producto-marca"
          v-model="form.marca"
          type="text"
          autocomplete="off"
          placeholder="Ej. Horno Don Jacinto"
        />
      </div>

      <div class="field" :class="{ 'field--invalid': errors.precio }">
        <label for="producto-precio">Precio (Bs.) <span class="required">*</span></label>
        <input
          id="producto-precio"
          v-model="form.precio"
          type="number"
          inputmode="decimal"
          min="0"
          step="0.50"
          placeholder="0.00"
          :aria-invalid="Boolean(errors.precio)"
          :aria-describedby="errors.precio ? 'error-precio' : undefined"
        />
        <p v-if="errors.precio" id="error-precio" class="error">{{ errors.precio }}</p>
      </div>

      <div class="field" :class="{ 'field--invalid': errors.stock }">
        <label for="producto-stock">Stock actual <span class="required">*</span></label>
        <input
          id="producto-stock"
          v-model="form.stock"
          type="number"
          inputmode="numeric"
          min="0"
          step="1"
          placeholder="0"
          :aria-invalid="Boolean(errors.stock)"
          :aria-describedby="errors.stock ? 'error-stock' : undefined"
        />
        <p v-if="errors.stock" id="error-stock" class="error">{{ errors.stock }}</p>
      </div>

      <div class="field" :class="{ 'field--invalid': errors.stockMinimo }">
        <label for="producto-stock-minimo">Stock mínimo <span class="required">*</span></label>
        <input
          id="producto-stock-minimo"
          v-model="form.stockMinimo"
          type="number"
          inputmode="numeric"
          min="0"
          step="1"
          placeholder="4"
          :aria-invalid="Boolean(errors.stockMinimo)"
          :aria-describedby="errors.stockMinimo ? 'error-stock-minimo' : undefined"
        />
        <p v-if="errors.stockMinimo" id="error-stock-minimo" class="error">
          {{ errors.stockMinimo }}
        </p>
      </div>

      <div class="field" :class="{ 'field--invalid': errors.stockObjetivo }">
        <label for="producto-stock-objetivo">Stock objetivo <span class="required">*</span></label>
        <input
          id="producto-stock-objetivo"
          v-model="form.stockObjetivo"
          type="number"
          inputmode="numeric"
          min="0"
          step="1"
          placeholder="16"
          :aria-invalid="Boolean(errors.stockObjetivo)"
          :aria-describedby="errors.stockObjetivo ? 'error-stock-objetivo' : undefined"
        />
        <p v-if="errors.stockObjetivo" id="error-stock-objetivo" class="error">
          {{ errors.stockObjetivo }}
        </p>
      </div>
    </div>

    <p class="form-hint">
      Cuando el stock llegue al mínimo, el sistema recomendará producir o reponer hasta el stock
      objetivo.
    </p>

    <div class="form-actions">
      <button type="submit" class="btn">
        {{ isEditing ? 'Guardar cambios' : 'Agregar producto' }}
      </button>
      <button v-if="isEditing" type="button" class="btn btn--ghost" @click="handleCancel">
        Cancelar
      </button>
    </div>
  </form>
</template>

<style scoped>
.product-form {
  display: flex;
  flex-direction: column;
  gap: 1rem;
}

.form-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.85rem;
}

.field--full {
  grid-column: 1 / -1;
}

.form-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
}

.form-hint {
  font-size: 0.78rem;
  color: var(--text);
}

.required {
  color: var(--danger);
}

@media (max-width: 520px) {
  .form-grid {
    grid-template-columns: 1fr;
  }
}
</style>
