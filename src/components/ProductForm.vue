<script setup>
import { computed, reactive, ref, watch } from 'vue'
import { IMAGENES_PRESET, imagenPorDefecto } from '../composables/useProducts'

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
  descripcion: '',
  imagen: IMAGENES_PRESET[0].url,
  precio: '',
  stock: '',
  stockMinimo: '4',
  stockObjetivo: '16',
})

const form = reactive(createEmptyForm())
const errors = reactive({})
const submitted = ref(false)
const fileError = ref('')

const isEditing = computed(() => Boolean(props.product))

const previewImage = computed(
  () => form.imagen.trim() || imagenPorDefecto(form.categoria, form.nombre),
)

function clearErrors() {
  Object.keys(errors).forEach((key) => {
    delete errors[key]
  })
  fileError.value = ''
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

function handleFileUpload(event) {
  fileError.value = ''
  const file = event.target.files?.[0]
  if (!file) return

  if (!file.type.startsWith('image/')) {
    fileError.value = 'Selecciona un archivo de imagen válido (JPG, PNG o WebP).'
    return
  }

  if (file.size > 900 * 1024) {
    fileError.value = 'La imagen no debe superar 900 KB para guardarse en el navegador.'
    return
  }

  const reader = new FileReader()
  reader.onload = () => {
    if (typeof reader.result === 'string') {
      form.imagen = reader.result
    }
  }
  reader.readAsDataURL(file)
}

function handleSubmit() {
  submitted.value = true
  if (!validate()) return

  emit('save', {
    nombre: form.nombre.trim(),
    categoria: form.categoria.trim(),
    marca: form.marca.trim(),
    descripcion: form.descripcion.trim(),
    imagen: form.imagen.trim() || imagenPorDefecto(form.categoria, form.nombre),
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
        descripcion: product.descripcion ?? '',
        imagen: product.imagen || imagenPorDefecto(product.categoria, product.nombre),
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
    <div class="image-preview-box">
      <img :src="previewImage" :alt="form.nombre || 'Vista previa del producto'" />
      <div class="image-controls">
        <span class="image-label">Fotografía del producto</span>
        <div class="preset-thumbs" role="group" aria-label="Imágenes sugeridas">
          <button
            v-for="preset in IMAGENES_PRESET"
            :key="preset.url"
            type="button"
            class="preset-btn"
            :class="{ 'preset-btn--active': form.imagen === preset.url }"
            :title="preset.label"
            @click="form.imagen = preset.url"
          >
            <img :src="preset.url" :alt="preset.label" />
          </button>
        </div>
        <label class="upload-label">
          <span>Subir foto propia</span>
          <input type="file" accept="image/*" class="sr-only" @change="handleFileUpload" />
        </label>
        <p v-if="fileError" class="error">{{ fileError }}</p>
      </div>
    </div>

    <div class="form-grid">
      <div class="field field--full" :class="{ 'field--invalid': errors.nombre }">
        <label for="producto-nombre">Producto <span class="required">*</span></label>
        <input
          id="producto-nombre"
          v-model="form.nombre"
          type="text"
          autocomplete="off"
          placeholder="Ej. Cuñapé artesanal horneado"
        />
        <p v-if="errors.nombre" class="error">{{ errors.nombre }}</p>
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
        />
        <datalist id="categorias-sugeridas">
          <option v-for="categoria in categoriasSugeridas" :key="categoria" :value="categoria" />
        </datalist>
        <p v-if="errors.categoria" class="error">{{ errors.categoria }}</p>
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

      <div class="field field--full">
        <label for="producto-descripcion">Descripción breve</label>
        <input
          id="producto-descripcion"
          v-model="form.descripcion"
          type="text"
          maxlength="140"
          autocomplete="off"
          placeholder="Ej. Queso criollo recién salido del horno"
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
        />
        <p v-if="errors.precio" class="error">{{ errors.precio }}</p>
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
        />
        <p v-if="errors.stock" class="error">{{ errors.stock }}</p>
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
        />
        <p v-if="errors.stockMinimo" class="error">{{ errors.stockMinimo }}</p>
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
        />
        <p v-if="errors.stockObjetivo" class="error">{{ errors.stockObjetivo }}</p>
      </div>
    </div>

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
  gap: 0.95rem;
}

.image-preview-box {
  display: flex;
  gap: 0.85rem;
  align-items: center;
  padding: 0.7rem;
  border: 1px solid var(--border);
  border-radius: 14px;
  background: var(--surface-alt);
}

.image-preview-box > img {
  width: 78px;
  height: 78px;
  border-radius: 11px;
  object-fit: cover;
  border: 1px solid var(--border);
  flex-shrink: 0;
}

.image-controls {
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
  min-width: 0;
}

.image-label {
  font-size: 0.75rem;
  font-weight: 700;
  color: var(--text-h);
}

.preset-thumbs {
  display: flex;
  gap: 0.35rem;
  flex-wrap: wrap;
}

.preset-btn {
  width: 34px;
  height: 34px;
  padding: 0;
  border: 2px solid transparent;
  border-radius: 8px;
  overflow: hidden;
  cursor: pointer;
  background: transparent;
}

.preset-btn--active {
  border-color: var(--accent);
  box-shadow: 0 0 0 2px var(--accent-bg);
}

.preset-btn img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}

.upload-label {
  display: inline-flex;
  align-items: center;
  align-self: flex-start;
  padding: 0.22rem 0.6rem;
  border: 1px dashed var(--accent-border);
  border-radius: 8px;
  font-size: 0.75rem;
  font-weight: 600;
  color: var(--accent);
  cursor: pointer;
  background: var(--surface);
}

.upload-label:hover {
  background: var(--accent-bg);
}

.form-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.8rem;
}

.field--full {
  grid-column: 1 / -1;
}

.form-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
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
