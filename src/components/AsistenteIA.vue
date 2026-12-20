<script setup>
import { nextTick, ref, watch } from 'vue'
import { MODELO_IA, consultarAsistente } from '../services/asistente'

const props = defineProps({
  productos: {
    type: Array,
    default: () => [],
  },
})

const preguntasRapidas = [
  '¿Qué productos necesitan reposición inmediata?',
  '¿Cuál es el valor total del inventario a precios de venta?',
  '¿Qué productos recomiendas promocionar por tener exceso de stock?',
]

const mensajes = ref([])
const entrada = ref('')
const cargando = ref(false)
const error = ref('')
const chatBody = ref(null)

function createId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return `msg-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`
}

async function desplazarAlFinal() {
  await nextTick()
  if (chatBody.value) {
    chatBody.value.scrollTop = chatBody.value.scrollHeight
  }
}

async function enviar(texto) {
  const mensaje = String(texto ?? entrada.value).trim()
  if (!mensaje || cargando.value) return

  const historial = mensajes.value
    .filter((item) => item.contenido)
    .map((item) => ({
      role: item.rol === 'usuario' ? 'user' : 'assistant',
      content: item.contenido,
    }))

  const mensajeUsuario = {
    id: createId(),
    rol: 'usuario',
    contenido: mensaje,
  }

  mensajes.value = [...mensajes.value, mensajeUsuario]
  entrada.value = ''
  error.value = ''
  cargando.value = true
  desplazarAlFinal()

  try {
    const data = await consultarAsistente({
      mensaje,
      historial,
      productos: props.productos,
    })

    mensajes.value = [
      ...mensajes.value,
      {
        id: createId(),
        rol: 'asistente',
        contenido: data.respuesta,
        modelo: data.modelo || MODELO_IA,
      },
    ]
    desplazarAlFinal()
  } catch (err) {
    error.value = err?.message || 'No se pudo obtener respuesta del asistente.'
    mensajes.value = mensajes.value.filter((item) => item.id !== mensajeUsuario.id)
    entrada.value = mensaje
  } finally {
    cargando.value = false
    desplazarAlFinal()
  }
}

function limpiarChat() {
  mensajes.value = []
  error.value = ''
  entrada.value = ''
}

watch(cargando, () => {
  desplazarAlFinal()
})
</script>

<template>
  <section class="card asistente-card" aria-labelledby="asistente-title">
    <div class="asistente-header">
      <div class="asistente-heading">
        <h2 id="asistente-title">Asistente IA de inventario</h2>
        <p class="card-hint">
          Consulta el inventario real de Aroma Camba (productos, precios en Bs., stock mínimo y
          objetivo) mediante Ollama local.
        </p>
        <p class="model-pill">
          Modelo IA: <strong>{{ MODELO_IA }}</strong>
        </p>
      </div>
      <button
        type="button"
        class="btn btn--ghost btn--sm"
        :disabled="cargando || mensajes.length === 0"
        @click="limpiarChat"
      >
        Limpiar chat
      </button>
    </div>

    <div
      ref="chatBody"
      class="chat-body"
      role="log"
      aria-live="polite"
      aria-relevant="additions text"
      :aria-busy="cargando"
    >
      <p v-if="mensajes.length === 0 && !cargando" class="chat-empty">
        Haz una pregunta sobre tu inventario o usa una de las preguntas rápidas.
      </p>

      <div
        v-for="item in mensajes"
        :key="item.id"
        class="chat-message"
        :class="item.rol === 'usuario' ? 'chat-message--user' : 'chat-message--assistant'"
      >
        <span class="chat-role">{{ item.rol === 'usuario' ? 'Tú' : 'Asistente' }}</span>
        <p class="chat-text">{{ item.contenido }}</p>
        <span v-if="item.rol === 'asistente'" class="chat-model">
          {{ item.modelo || MODELO_IA }}
        </span>
      </div>

      <div v-if="cargando" class="chat-message chat-message--assistant chat-loading" role="status">
        <span class="spinner" aria-hidden="true"></span>
        <span>Consultando a {{ MODELO_IA }}…</span>
      </div>
    </div>

    <p v-if="error" class="chat-error" role="alert">{{ error }}</p>

    <div class="quick-questions" role="group" aria-label="Preguntas rápidas sobre el inventario">
      <button
        v-for="pregunta in preguntasRapidas"
        :key="pregunta"
        type="button"
        class="btn btn--ghost btn--sm quick-question"
        :disabled="cargando"
        @click="enviar(pregunta)"
      >
        {{ pregunta }}
      </button>
    </div>

    <form class="chat-form" @submit.prevent="enviar()">
      <label class="sr-only" for="asistente-mensaje">Mensaje para el asistente</label>
      <input
        id="asistente-mensaje"
        v-model="entrada"
        type="text"
        autocomplete="off"
        maxlength="1000"
        placeholder="Pregunta sobre tu inventario…"
        :disabled="cargando"
      />
      <button type="submit" class="btn" :disabled="cargando || !entrada.trim()">
        {{ cargando ? 'Enviando…' : 'Enviar' }}
      </button>
    </form>
  </section>
</template>

<style scoped>
.asistente-card {
  gap: 1.05rem;
}

.asistente-header {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: 0.85rem;
}

.asistente-heading {
  display: flex;
  flex: 1 1 320px;
  flex-direction: column;
  gap: 0.4rem;
  min-width: 0;
}

.card-hint {
  max-width: 680px;
  font-size: 0.85rem;
  line-height: 1.5;
}

.model-pill {
  display: inline-flex;
  align-items: center;
  align-self: flex-start;
  gap: 0.4rem;
  padding: 0.3rem 0.7rem;
  border: 1px solid var(--accent-border);
  border-radius: 999px;
  background: var(--accent-bg);
  color: var(--accent);
  font-size: 0.78rem;
}

.model-pill::before {
  content: '';
  width: 0.42rem;
  height: 0.42rem;
  border-radius: 50%;
  background: var(--accent);
}

.model-pill strong {
  color: var(--text-h);
  font-weight: 700;
  overflow-wrap: anywhere;
}

.chat-body {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  max-height: 400px;
  min-height: 160px;
  overflow-y: auto;
  padding: 0.9rem;
  border: 1px solid var(--border);
  border-radius: 14px;
  background: var(--surface-alt);
  scrollbar-width: thin;
  scrollbar-color: var(--border) transparent;
}

.chat-body::-webkit-scrollbar {
  width: 8px;
}

.chat-body::-webkit-scrollbar-thumb {
  border: 2px solid transparent;
  border-radius: 999px;
  background: var(--border);
  background-clip: padding-box;
}

.chat-empty {
  width: 100%;
  max-width: 520px;
  margin: auto;
  padding: 1.1rem 1rem;
  border: 1px dashed var(--border);
  border-radius: 12px;
  background: var(--surface);
  color: var(--text);
  font-size: 0.86rem;
  line-height: 1.5;
  text-align: center;
}

.chat-message {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
  max-width: 86%;
  padding: 0.65rem 0.85rem;
  border: 1px solid var(--border);
  border-radius: 14px;
  background: var(--surface);
  box-shadow: 0 8px 18px -16px rgba(45, 24, 10, 0.45);
}

.chat-message--user {
  align-self: flex-end;
  border-color: var(--accent-border);
  border-bottom-right-radius: 4px;
  background: var(--accent-bg);
}

.chat-message--assistant {
  align-self: flex-start;
  border-bottom-left-radius: 4px;
}

.chat-role {
  font-size: 0.66rem;
  font-weight: 700;
  letter-spacing: 0.07em;
  text-transform: uppercase;
  color: var(--text);
}

.chat-message--user .chat-role {
  color: var(--accent);
}

.chat-message--assistant .chat-role {
  color: var(--leaf);
}

.chat-text {
  color: var(--text-h);
  font-size: 0.9rem;
  line-height: 1.55;
  overflow-wrap: anywhere;
  white-space: pre-wrap;
}

.chat-model {
  align-self: flex-start;
  padding: 0.05rem 0.42rem;
  border: 1px solid var(--border);
  border-radius: 999px;
  background: var(--surface-alt);
  color: var(--text);
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 0.66rem;
  overflow-wrap: anywhere;
}

.chat-loading {
  flex-direction: row;
  align-items: center;
  gap: 0.55rem;
  color: var(--text);
  font-size: 0.85rem;
}

.spinner {
  flex: 0 0 auto;
  width: 0.95rem;
  height: 0.95rem;
  border: 2px solid var(--border);
  border-top-color: var(--accent);
  border-radius: 50%;
  animation: spin 0.8s linear infinite;
}

@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}

.chat-error {
  padding: 0.65rem 0.85rem;
  border: 1px solid var(--danger);
  border-radius: 11px;
  background: var(--danger-bg);
  color: var(--danger);
  font-size: 0.84rem;
  font-weight: 600;
  line-height: 1.45;
}

.quick-questions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.45rem;
}

.quick-question {
  justify-content: flex-start;
  border-style: dashed;
  background: var(--surface-alt);
  line-height: 1.35;
  text-align: left;
  white-space: normal;
}

.quick-question:hover:not(:disabled) {
  border-color: var(--accent-border);
  background: var(--accent-bg);
}

.chat-form {
  display: flex;
  gap: 0.55rem;
}

.chat-form input {
  flex: 1;
  min-width: 0;
  padding: 0.58rem 0.75rem;
  border: 1px solid var(--border);
  border-radius: 10px;
  background: var(--surface);
  color: var(--text-h);
  transition:
    border-color 0.15s ease,
    box-shadow 0.15s ease;
}

.chat-form input:focus {
  outline: none;
  border-color: var(--accent);
  box-shadow: 0 0 0 3px var(--accent-bg);
}

.chat-form input::placeholder {
  color: var(--text);
  opacity: 0.65;
}

.chat-form input:disabled {
  opacity: 0.7;
  cursor: not-allowed;
}

.chat-form .btn {
  flex: 0 0 auto;
  min-width: 86px;
}

@media (max-width: 640px) {
  .asistente-header > .btn {
    align-self: flex-start;
  }

  .chat-message {
    max-width: 94%;
  }

  .quick-questions {
    flex-direction: column;
  }

  .quick-question {
    width: 100%;
  }
}

@media (max-width: 520px) {
  .chat-body {
    max-height: 320px;
    min-height: 140px;
    padding: 0.7rem;
  }

  .chat-message {
    max-width: 100%;
  }

  .chat-form {
    flex-direction: column;
  }

  .chat-form .btn {
    width: 100%;
  }
}

@media (prefers-reduced-motion: reduce) {
  .spinner {
    animation: none;
  }

  .chat-form input {
    transition: none;
  }
}
</style>
