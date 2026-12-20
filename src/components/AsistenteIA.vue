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
  '¿Qué productos necesitan reposición urgente?',
  '¿Cuál es el valor total del inventario en Bs.?',
  '¿Qué ítems tienen mayor excedente de stock en almacén?',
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
    .filter((item) => item.contenido && !item.transmitiendo)
    .slice(-6)
    .map((item) => ({
      role: item.rol === 'usuario' ? 'user' : 'assistant',
      content: item.contenido,
    }))

  const mensajeUsuario = {
    id: createId(),
    rol: 'usuario',
    contenido: mensaje,
  }

  const mensajeAsistenteId = createId()
  const inicio = performance.now()

  mensajes.value = [
    ...mensajes.value,
    mensajeUsuario,
    {
      id: mensajeAsistenteId,
      rol: 'asistente',
      contenido: '',
      modelo: MODELO_IA,
      transmitiendo: true,
      duracionSeg: null,
    },
  ]

  entrada.value = ''
  error.value = ''
  cargando.value = true
  desplazarAlFinal()

  try {
    const data = await consultarAsistente({
      mensaje,
      historial,
      productos: props.productos,
      onToken: (_delta, acumulado, modeloActual) => {
        const idx = mensajes.value.findIndex((m) => m.id === mensajeAsistenteId)
        if (idx !== -1) {
          mensajes.value[idx] = {
            ...mensajes.value[idx],
            contenido: acumulado,
            modelo: modeloActual || MODELO_IA,
          }
          desplazarAlFinal()
        }
      },
    })

    const duracion = ((performance.now() - inicio) / 1000).toFixed(1)
    const idx = mensajes.value.findIndex((m) => m.id === mensajeAsistenteId)
    if (idx !== -1) {
      mensajes.value[idx] = {
        ...mensajes.value[idx],
        contenido: data.respuesta,
        modelo: data.modelo || MODELO_IA,
        transmitiendo: false,
        duracionSeg: duracion,
      }
    }
    desplazarAlFinal()
  } catch (err) {
    error.value = err?.message || 'No se pudo obtener respuesta del asistente.'
    mensajes.value = mensajes.value.filter(
      (item) => item.id !== mensajeUsuario.id && item.id !== mensajeAsistenteId,
    )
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
        <h2 id="asistente-title">Asistente IA de Aroma Camba (Streaming)</h2>
        <p class="card-hint">
          Respuestas en tiempo real palabra por palabra sobre existencias, valorización en Bs.,
          stock mínimo y reposición usando Ollama local optimizado.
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
        Haz una consulta sobre tu inventario de café y horneados o elige una pregunta rápida.
      </p>

      <div
        v-for="item in mensajes"
        :key="item.id"
        class="chat-message"
        :class="item.rol === 'usuario' ? 'chat-message--user' : 'chat-message--assistant'"
      >
        <span class="chat-role">{{ item.rol === 'usuario' ? 'Tú' : 'Asistente Aroma Camba' }}</span>

        <p v-if="item.contenido" class="chat-text">
          {{ item.contenido }}<span v-if="item.transmitiendo" class="cursor" aria-hidden="true">▍</span>
        </p>
        <div v-else-if="item.transmitiendo" class="chat-loading" role="status">
          <span class="spinner" aria-hidden="true"></span>
          <span>Generando respuesta con {{ MODELO_IA }}…</span>
        </div>

        <div v-if="item.rol === 'asistente' && !item.transmitiendo" class="chat-meta">
          <span class="chat-model">{{ item.modelo || MODELO_IA }}</span>
          <span v-if="item.duracionSeg" class="chat-time">{{ item.duracionSeg }} s</span>
        </div>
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
        maxlength="600"
        placeholder="Ej. ¿Cuántos cuñapés quedan y cuántos debo hornear?"
        :disabled="cargando"
      />
      <button type="submit" class="btn" :disabled="cargando || !entrada.trim()">
        {{ cargando ? 'Respondiendo…' : 'Enviar' }}
      </button>
    </form>
  </section>
</template>

<style scoped>
.asistente-card {
  gap: 1rem;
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
  flex: 1 1 300px;
  flex-direction: column;
  gap: 0.35rem;
  min-width: 0;
}

.card-hint {
  font-size: 0.84rem;
  line-height: 1.5;
}

.model-pill {
  display: inline-flex;
  align-items: center;
  align-self: flex-start;
  gap: 0.4rem;
  padding: 0.25rem 0.65rem;
  border: 1px solid var(--accent-border);
  border-radius: 999px;
  background: var(--accent-bg);
  color: var(--accent);
  font-size: 0.76rem;
}

.model-pill::before {
  content: '';
  width: 0.42rem;
  height: 0.42rem;
  border-radius: 50%;
  background: var(--leaf);
}

.model-pill strong {
  color: var(--text-h);
  font-weight: 700;
}

.chat-body {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  max-height: 430px;
  min-height: 220px;
  overflow-y: auto;
  padding: 0.9rem;
  border: 1px solid var(--border);
  border-radius: 14px;
  background: var(--surface-alt);
}

.chat-empty {
  width: 100%;
  max-width: 480px;
  margin: auto;
  padding: 1.1rem;
  border: 1px dashed var(--border);
  border-radius: 12px;
  background: var(--surface);
  font-size: 0.85rem;
  text-align: center;
}

.chat-message {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
  max-width: 88%;
  padding: 0.65rem 0.85rem;
  border: 1px solid var(--border);
  border-radius: 14px;
  background: var(--surface);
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
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--leaf);
}

.chat-message--user .chat-role {
  color: var(--accent);
}

.chat-text {
  color: var(--text-h);
  font-size: 0.9rem;
  line-height: 1.55;
  overflow-wrap: anywhere;
  white-space: pre-wrap;
}

.cursor {
  display: inline-block;
  margin-left: 2px;
  color: var(--accent);
  animation: blink 0.9s steps(1) infinite;
}

@keyframes blink {
  50% {
    opacity: 0;
  }
}

.chat-meta {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  margin-top: 0.15rem;
}

.chat-model {
  padding: 0.05rem 0.42rem;
  border: 1px solid var(--border);
  border-radius: 999px;
  background: var(--surface-alt);
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 0.66rem;
}

.chat-time {
  font-size: 0.68rem;
  color: var(--text);
}

.chat-loading {
  display: inline-flex;
  align-items: center;
  gap: 0.5rem;
  font-size: 0.84rem;
  color: var(--text);
}

.spinner {
  width: 0.9rem;
  height: 0.9rem;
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
  border-radius: 10px;
  background: var(--danger-bg);
  color: var(--danger);
  font-size: 0.84rem;
  font-weight: 600;
}

.quick-questions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.45rem;
}

.quick-question {
  border-style: dashed;
  background: var(--surface-alt);
  text-align: left;
  white-space: normal;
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
}

.chat-form input:focus {
  outline: none;
  border-color: var(--accent);
  box-shadow: 0 0 0 3px var(--accent-bg);
}

@media (max-width: 560px) {
  .chat-form {
    flex-direction: column;
  }
  .chat-form .btn {
    width: 100%;
  }
}
</style>
