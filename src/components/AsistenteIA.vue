<script setup>
import { nextTick, ref, watch } from 'vue'
import {
  cargando,
  detenerRespuesta,
  enviarMensaje,
  error,
  limpiarChat,
  mensajes,
} from '../composables/useChat'
import { MODELO_IA } from '../services/asistente'
import ThemeToggle from './ThemeToggle.vue'

const props = defineProps({
  productos: {
    type: Array,
    default: () => [],
  },
  mode: {
    type: String,
    default: 'full', // 'full' | 'drawer'
  },
})

const emit = defineEmits(['volver', 'cerrar', 'expandir'])

const sugerenciasIniciales = [
  {
    titulo: 'Reposición urgente',
    texto: '¿Qué productos necesitan reposición urgente y cuántas unidades faltan?',
  },
  {
    titulo: 'Valor del inventario',
    texto: '¿Cuál es el valor total del inventario actual en Bs.?',
  },
  {
    titulo: 'Productos agotados',
    texto: '¿Qué ítems están agotados o más críticos en almacén?',
  },
  {
    titulo: 'Resumen por categoría',
    texto: 'Haz un resumen breve del inventario actual de Aroma Camba.',
  },
]

const entrada = ref('')
const chatBody = ref(null)

async function desplazarAlFinal() {
  await nextTick()
  if (chatBody.value) {
    chatBody.value.scrollTop = chatBody.value.scrollHeight
  }
}

async function enviar(texto) {
  const contenido = String(texto ?? entrada.value).trim()
  if (!contenido || cargando.value) return

  entrada.value = ''
  const ok = await enviarMensaje(contenido, props.productos)
  if (!ok) {
    entrada.value = contenido
  }
  desplazarAlFinal()
}

function handleKeydown(event) {
  if (event.key === 'Enter' && !event.shiftKey) {
    event.preventDefault()
    enviar()
  }
}

watch(
  () => mensajes.value.map((m) => m.contenido).join(''),
  () => {
    desplazarAlFinal()
  },
)

watch(cargando, () => {
  desplazarAlFinal()
})
</script>

<template>
  <section
    class="chatbot-shell"
    :class="mode === 'drawer' ? 'chatbot-shell--drawer' : 'chatbot-shell--full'"
    aria-labelledby="chatbot-title"
  >
    <!-- Barra superior del Chatbot -->
    <header class="chatbot-topbar">
      <div class="topbar-left">
        <ThemeToggle v-if="mode === 'full'" />

        <button
          v-if="mode === 'full'"
          type="button"
          class="btn btn--ghost btn--sm"
          @click="emit('volver')"
        >
          ← Inventario
        </button>

        <div class="bot-identity">
          <span class="bot-avatar" aria-hidden="true">IA</span>
          <div>
            <h2 id="chatbot-title">Chatbot Aroma Camba</h2>
            <p class="bot-model">
              <span class="live-dot" aria-hidden="true"></span>
              {{ MODELO_IA }} · {{ productos.length }} ítems sincronizados en vivo
            </p>
          </div>
        </div>
      </div>

      <div class="topbar-actions">
        <button
          v-if="mode === 'drawer'"
          type="button"
          class="btn btn--ghost btn--sm"
          title="Abrir en página completa"
          @click="emit('expandir')"
        >
          Pantalla completa
        </button>
        <button
          type="button"
          class="btn btn--ghost btn--sm"
          :disabled="mensajes.length === 0 && !cargando"
          @click="limpiarChat"
        >
          Nuevo chat
        </button>
        <button
          v-if="mode === 'drawer'"
          type="button"
          class="btn btn--ghost btn--sm"
          aria-label="Cerrar panel del chatbot"
          @click="emit('cerrar')"
        >
          ✕
        </button>
      </div>
    </header>

    <!-- Área de conversación -->
    <div
      ref="chatBody"
      class="chatbot-messages"
      role="log"
      aria-live="polite"
      :aria-busy="cargando"
    >
      <div class="messages-inner">
        <!-- Estado de bienvenida estilo ChatGPT -->
        <div v-if="mensajes.length === 0 && !cargando" class="welcome-screen">
          <div class="welcome-icon" aria-hidden="true">☕</div>
          <h3>Asistente de Inventario Local</h3>
          <p>
            Pregúntame en lenguaje natural sobre existencias, precios en Bs., productos agotados o
            plan de reposición. Funciona 100 % local con <strong>{{ MODELO_IA }}</strong>.
          </p>

          <div class="starter-grid">
            <button
              v-for="item in sugerenciasIniciales"
              :key="item.titulo"
              type="button"
              class="starter-card"
              @click="enviar(item.texto)"
            >
              <strong>{{ item.titulo }}</strong>
              <span>{{ item.texto }}</span>
            </button>
          </div>
        </div>

        <!-- Burbujas de conversación -->
        <template v-else>
          <template v-for="item in mensajes" :key="item.id">
            <div v-if="item.rol === 'sistema'" class="msg-system" role="status">
              <span class="system-dot" aria-hidden="true"></span>
              <span>{{ item.contenido }}</span>
            </div>

            <article
              v-else
              class="msg-row"
              :class="item.rol === 'usuario' ? 'msg-row--user' : 'msg-row--bot'"
            >
              <div v-if="item.rol !== 'usuario'" class="msg-avatar msg-avatar--bot" aria-hidden="true">
                IA
              </div>

              <div class="msg-bubble">
                <div v-if="item.contenido" class="msg-content">
                  {{ item.contenido }}<span v-if="item.transmitiendo" class="cursor" aria-hidden="true">▍</span>
                </div>
                <div v-else-if="item.transmitiendo" class="msg-thinking" role="status">
                  <span class="spinner" aria-hidden="true"></span>
                  <span>Pensando con {{ MODELO_IA }}…</span>
                </div>

                <div v-if="item.rol !== 'usuario' && !item.transmitiendo" class="msg-footer">
                  <span class="msg-tag">{{ item.modelo || MODELO_IA }}</span>
                  <span v-if="item.duracionSeg" class="msg-time">{{ item.duracionSeg }} s</span>
                </div>
              </div>

              <div v-if="item.rol === 'usuario'" class="msg-avatar msg-avatar--user" aria-hidden="true">
                Tú
              </div>
            </article>
          </template>
        </template>
      </div>
    </div>

    <!-- Error si existe -->
    <p v-if="error" class="chatbot-error" role="alert">{{ error }}</p>

    <!-- Barra inferior fija de entrada -->
    <footer class="chatbot-composer">
      <div class="composer-inner">
        <div v-if="mensajes.length > 0" class="quick-bar">
          <button
            v-for="item in sugerenciasIniciales.slice(0, 3)"
            :key="item.titulo"
            type="button"
            class="quick-chip"
            :disabled="cargando"
            @click="enviar(item.texto)"
          >
            {{ item.titulo }}
          </button>
        </div>

        <form class="composer-form" @submit.prevent="enviar()">
          <label class="sr-only" for="chatbot-input">Escribe tu consulta sobre el inventario</label>
          <textarea
            id="chatbot-input"
            v-model="entrada"
            rows="1"
            maxlength="600"
            placeholder="Escribe tu pregunta sobre el inventario de Aroma Camba… (Enter para enviar)"
            :disabled="cargando"
            @keydown="handleKeydown"
          ></textarea>

          <button
            v-if="cargando"
            type="button"
            class="btn btn--stop"
            @click="detenerRespuesta"
          >
            Detener
          </button>
          <button
            v-else
            type="submit"
            class="btn"
            :disabled="!entrada.trim()"
          >
            Enviar
          </button>
        </form>
      </div>
    </footer>
  </section>
</template>

<style scoped>
.chatbot-shell {
  display: flex;
  flex-direction: column;
  background: var(--surface);
  overflow: hidden;
}

.chatbot-shell--full {
  width: 100%;
  height: 100vh;
  min-height: 100vh;
  border: none;
  border-radius: 0;
  box-shadow: none;
}

.chatbot-shell--drawer {
  width: 100%;
  height: 100%;
  border-left: 1px solid var(--border);
}

.chatbot-topbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  padding: 0.85rem 1.15rem;
  border-bottom: 1px solid var(--border);
  background: var(--surface);
  flex-shrink: 0;
}

.topbar-left {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  min-width: 0;
}

.bot-identity {
  display: flex;
  align-items: center;
  gap: 0.6rem;
  min-width: 0;
}

.bot-avatar {
  width: 36px;
  height: 36px;
  border-radius: 12px;
  background: linear-gradient(135deg, var(--accent), var(--leaf));
  color: #ffffff;
  font-size: 0.78rem;
  font-weight: 800;
  display: grid;
  place-items: center;
  flex-shrink: 0;
}

.bot-identity h2 {
  font-size: 1rem;
  line-height: 1.2;
}

.bot-model {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  font-size: 0.74rem;
  color: var(--text);
}

.live-dot {
  width: 0.48rem;
  height: 0.48rem;
  border-radius: 50%;
  background: var(--success);
}

.topbar-actions {
  display: flex;
  align-items: center;
  gap: 0.4rem;
}

.chatbot-messages {
  flex: 1;
  overflow-y: auto;
  padding: 1.5rem 1.5rem;
  background: var(--bg);
}

.messages-inner {
  width: 100%;
  max-width: none;
  margin: 0;
  display: flex;
  flex-direction: column;
  gap: 1rem;
}

.welcome-screen {
  margin: 2.2rem auto 1rem;
  width: 100%;
  max-width: 980px;
  text-align: center;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.75rem;
}

.welcome-icon {
  width: 56px;
  height: 56px;
  border-radius: 18px;
  background: var(--accent-bg);
  border: 1px solid var(--accent-border);
  display: grid;
  place-items: center;
  font-size: 1.6rem;
}

.welcome-screen h3 {
  font-size: 1.35rem;
}

.welcome-screen p {
  font-size: 0.9rem;
  color: var(--text);
  max-width: 520px;
}

.starter-grid {
  width: 100%;
  margin-top: 0.5rem;
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
  gap: 0.65rem;
}

.starter-card {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
  padding: 0.85rem 0.95rem;
  border: 1px solid var(--border);
  border-radius: 14px;
  background: var(--surface);
  text-align: left;
  cursor: pointer;
  transition: border-color 0.15s ease, transform 0.15s ease, background-color 0.15s ease;
}

.starter-card:hover {
  border-color: var(--accent);
  background: var(--accent-bg);
  transform: translateY(-1px);
}

.starter-card strong {
  font-size: 0.84rem;
  color: var(--text-h);
}

.starter-card span {
  font-size: 0.78rem;
  color: var(--text);
  line-height: 1.38;
}

.msg-row {
  display: flex;
  align-items: flex-start;
  gap: 0.6rem;
}

.msg-system {
  align-self: center;
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  padding: 0.3rem 0.85rem;
  border-radius: 999px;
  border: 1px solid var(--border);
  background: var(--surface);
  color: var(--text);
  font-size: 0.76rem;
  font-weight: 600;
}

.system-dot {
  width: 0.45rem;
  height: 0.45rem;
  border-radius: 50%;
  background: var(--success);
}

.msg-row--user {
  justify-content: flex-end;
}

.msg-row--bot {
  justify-content: flex-start;
}

.msg-avatar {
  width: 30px;
  height: 30px;
  border-radius: 10px;
  font-size: 0.7rem;
  font-weight: 800;
  display: grid;
  place-items: center;
  flex-shrink: 0;
  margin-top: 0.15rem;
}

.msg-avatar--bot {
  background: var(--leaf-bg);
  color: var(--leaf);
  border: 1px solid var(--border);
}

.msg-avatar--user {
  background: var(--accent);
  color: var(--accent-contrast);
}

.msg-bubble {
  max-width: min(80%, 980px);
  padding: 0.75rem 0.95rem;
  border-radius: 16px;
  border: 1px solid var(--border);
  background: var(--surface);
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
}

.chatbot-shell--drawer .msg-bubble {
  max-width: 84%;
}

.msg-row--user .msg-bubble {
  background: var(--accent);
  color: var(--accent-contrast);
  border-color: transparent;
  border-bottom-right-radius: 4px;
}

.msg-row--bot .msg-bubble {
  border-bottom-left-radius: 4px;
}

.msg-content {
  font-size: 0.92rem;
  line-height: 1.55;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.msg-row--bot .msg-content {
  color: var(--text-h);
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

.msg-thinking {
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

.msg-footer {
  display: flex;
  align-items: center;
  gap: 0.45rem;
}

.msg-tag {
  padding: 0.05rem 0.45rem;
  border-radius: 999px;
  background: var(--surface-alt);
  border: 1px solid var(--border);
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 0.66rem;
  color: var(--text);
}

.msg-time {
  font-size: 0.68rem;
  color: var(--text);
}

.chatbot-error {
  margin: 0 1rem 0.5rem;
  padding: 0.6rem 0.85rem;
  border-radius: 10px;
  border: 1px solid var(--danger);
  background: var(--danger-bg);
  color: var(--danger);
  font-size: 0.82rem;
  font-weight: 600;
}

.chatbot-composer {
  padding: 0.85rem 1.5rem 1rem;
  border-top: 1px solid var(--border);
  background: var(--surface);
  flex-shrink: 0;
}

.composer-inner {
  width: 100%;
  max-width: none;
  margin: 0;
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}

.quick-bar {
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem;
}

.quick-chip {
  padding: 0.22rem 0.6rem;
  border: 1px solid var(--border);
  border-radius: 999px;
  background: var(--surface-alt);
  color: var(--text);
  font-size: 0.74rem;
  font-weight: 600;
  cursor: pointer;
}

.quick-chip:hover:not(:disabled) {
  border-color: var(--accent);
  color: var(--accent);
}

.composer-form {
  display: flex;
  align-items: flex-end;
  gap: 0.55rem;
}

.composer-form textarea {
  flex: 1;
  min-height: 44px;
  max-height: 120px;
  padding: 0.65rem 0.85rem;
  border: 1px solid var(--border);
  border-radius: 13px;
  background: var(--bg);
  color: var(--text-h);
  resize: none;
  line-height: 1.4;
}

.composer-form textarea:focus {
  outline: none;
  border-color: var(--accent);
  box-shadow: 0 0 0 3px var(--accent-bg);
}

.btn--stop {
  background: var(--danger);
  color: #ffffff;
}

.btn--stop:hover {
  filter: brightness(0.92);
}

@media (max-width: 600px) {
  .chatbot-shell--full {
    height: 100vh;
    border-radius: 0;
  }

  .chatbot-messages,
  .chatbot-composer {
    padding-inline: 0.85rem;
  }
}
</style>
