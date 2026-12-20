<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { consultarEstadoOllama } from '../services/health'
import { MODELO_IA } from '../services/asistente'

const INTERVALO_MS = 30_000

const estado = ref('verificando')
const modelo = ref(MODELO_IA)
const modeloActivo = ref(false)
const detalle = ref('Comprobando el estado de Ollama y del modelo…')
const actualizando = ref(false)
const actualizadoEn = ref('')

let intervalId = null
let solicitudEnCurso = false

const etiqueta = computed(() => {
  if (estado.value === 'conectado') return 'Ollama activo'
  if (estado.value === 'sin-modelo') return 'Modelo no disponible'
  if (estado.value === 'verificando') return 'Verificando Ollama'
  return 'Ollama desconectado'
})

const ariaLabel = computed(
  () => `${etiqueta.value}: ${modelo.value}. ${detalle.value} Haz clic para actualizar el estado.`,
)

async function verificar() {
  if (solicitudEnCurso) return
  solicitudEnCurso = true
  actualizando.value = true

  try {
    const resultado = await consultarEstadoOllama()
    estado.value = resultado.estado
    modelo.value = resultado.modelo || MODELO_IA
    modeloActivo.value = resultado.modeloActivo
    detalle.value = resultado.detalle
    actualizadoEn.value = resultado.actualizadoEn
  } catch {
    estado.value = 'desconectado'
    modelo.value = MODELO_IA
    modeloActivo.value = false
    detalle.value = 'No se pudo verificar el estado de Ollama. Intenta nuevamente.'
  } finally {
    solicitudEnCurso = false
    actualizando.value = false
  }
}

function handleVisibilityChange() {
  if (document.visibilityState === 'visible') {
    verificar()
  }
}

onMounted(() => {
  verificar()
  intervalId = setInterval(verificar, INTERVALO_MS)
  document.addEventListener('visibilitychange', handleVisibilityChange)
})

onBeforeUnmount(() => {
  clearInterval(intervalId)
  document.removeEventListener('visibilitychange', handleVisibilityChange)
})
</script>

<template>
  <button
    type="button"
    class="status-badge"
    :class="`status-badge--${estado}`"
    :title="detalle"
    :aria-label="ariaLabel"
    :aria-busy="actualizando"
    :data-actualizado="actualizadoEn"
    @click="verificar"
  >
    <span class="status-dot" aria-hidden="true"></span>
    <span class="status-info">
      <span class="status-label">{{ etiqueta }}</span>
      <span class="status-model" :class="{ 'status-model--inactivo': !modeloActivo && estado !== 'verificando' }">
        {{ modelo }}
      </span>
    </span>
  </button>
</template>

<style scoped>
.status-badge {
  display: inline-flex;
  align-items: center;
  gap: 0.55rem;
  max-width: 100%;
  padding: 0.4rem 0.75rem;
  border: 1px solid var(--border);
  border-radius: 12px;
  background: var(--surface);
  color: var(--text);
  box-shadow: var(--shadow);
  cursor: pointer;
  text-align: left;
  transition:
    border-color 0.15s ease,
    background-color 0.15s ease,
    transform 0.15s ease;
}

.status-badge:hover {
  background: var(--surface-alt);
}

.status-badge:active {
  transform: translateY(1px);
}

.status-badge:focus-visible {
  outline: 3px solid var(--accent-border);
  outline-offset: 2px;
}

.status-dot {
  flex: 0 0 auto;
  width: 0.55rem;
  height: 0.55rem;
  border-radius: 50%;
  background: var(--text);
  box-shadow: 0 0 0 3px var(--border);
}

.status-info {
  display: flex;
  flex-direction: column;
  gap: 0.05rem;
  min-width: 0;
}

.status-label {
  font-size: 0.72rem;
  font-weight: 700;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  white-space: nowrap;
}

.status-model {
  font-size: 0.75rem;
  color: var(--text-h);
  overflow-wrap: anywhere;
}

.status-model--inactivo {
  color: var(--warning);
}

.status-badge--conectado {
  border-color: var(--success);
  background: var(--success-bg);
}

.status-badge--conectado .status-dot {
  background: var(--success);
  box-shadow: 0 0 0 3px var(--success-bg);
}

.status-badge--conectado .status-label {
  color: var(--success);
}

.status-badge--sin-modelo {
  border-color: var(--warning);
  background: var(--warning-bg);
}

.status-badge--sin-modelo .status-dot {
  background: var(--warning);
  box-shadow: 0 0 0 3px var(--warning-bg);
}

.status-badge--sin-modelo .status-label {
  color: var(--warning);
}

.status-badge--desconectado {
  border-color: var(--danger);
  background: var(--danger-bg);
}

.status-badge--desconectado .status-dot {
  background: var(--danger);
  box-shadow: 0 0 0 3px var(--danger-bg);
}

.status-badge--desconectado .status-label {
  color: var(--danger);
}

.status-badge--verificando .status-dot {
  background: var(--accent);
  animation: pulso 1.1s ease-in-out infinite;
}

.status-badge--verificando .status-label {
  color: var(--accent);
}

@keyframes pulso {
  0%,
  100% {
    opacity: 0.35;
  }

  50% {
    opacity: 1;
  }
}

@media (max-width: 560px) {
  .status-badge {
    width: 100%;
  }

  .status-badge:hover {
    transform: none;
  }
}

@media (prefers-reduced-motion: reduce) {
  .status-badge,
  .status-badge--verificando .status-dot {
    transition: none;
    animation: none;
  }
}
</style>
