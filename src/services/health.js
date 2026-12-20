/**
 * Consulta GET /api/health para conocer si Ollama está conectado
 * y si el modelo configurado (por defecto qwen-coder-maribel:latest) está activo.
 */
import { MODELO_IA } from './asistente'
import { fetchConTimeout, leerJsonSeguro } from './http'

const HEALTH_TIMEOUT_MS = 6_000

function estadoBase(overrides = {}) {
  return {
    estado: 'desconectado',
    ollama: 'desconectado',
    modelo: MODELO_IA,
    modeloActivo: false,
    disponibles: [],
    detalle: 'No se pudo contactar con el servidor local de Aroma Camba.',
    actualizadoEn: new Date().toISOString(),
    ...overrides,
  }
}

async function consultarEstadoOllama() {
  let response

  try {
    response = await fetchConTimeout(
      '/api/health',
      { method: 'GET', headers: { Accept: 'application/json' } },
      HEALTH_TIMEOUT_MS,
    )
  } catch (error) {
    return estadoBase({
      estado: 'desconectado',
      ollama: 'desconectado',
      detalle:
        error?.code === 'TIMEOUT'
          ? 'El servidor local tardó demasiado en responder al verificar Ollama.'
          : 'No se pudo contactar con el backend local. Inicia el servidor con «npm run server».',
    })
  }

  const data = await leerJsonSeguro(response)

  if (!response.ok || !data) {
    return estadoBase({
      estado: 'desconectado',
      ollama: 'desconectado',
      detalle: `El backend respondió con estado ${response.status} al verificar Ollama.`,
    })
  }

  const modelo =
    typeof data.modeloConfigurado === 'string' && data.modeloConfigurado.trim()
      ? data.modeloConfigurado.trim()
      : MODELO_IA
  const disponibles = Array.isArray(data.modelosDisponibles)
    ? data.modelosDisponibles.map((nombre) => String(nombre ?? '').trim()).filter(Boolean)
    : []
  const ollamaConectado = data.ollama === 'conectado'
  const modeloActivo = Boolean(data.modeloActivo)

  if (ollamaConectado && modeloActivo) {
    return {
      estado: 'conectado',
      ollama: 'conectado',
      modelo,
      modeloActivo: true,
      disponibles,
      detalle: `Ollama está conectado y el modelo ${modelo} está disponible.`,
      actualizadoEn: new Date().toISOString(),
    }
  }

  if (ollamaConectado) {
    return {
      estado: 'sin-modelo',
      ollama: 'conectado',
      modelo,
      modeloActivo: false,
      disponibles,
      detalle: `Ollama está conectado, pero el modelo ${modelo} no aparece en /api/tags. Créalo con: ollama create ${modelo.replace(/:latest$/, '')} -f ollama/Modelfile`,
      actualizadoEn: new Date().toISOString(),
    }
  }

  return {
    estado: 'desconectado',
    ollama: data.ollama || 'desconectado',
    modelo,
    modeloActivo: false,
    disponibles,
    detalle:
      data.ollama === 'error'
        ? 'Ollama respondió con error al consultar sus modelos. Revisa que el servicio esté operativo.'
        : 'Ollama no está en ejecución en http://127.0.0.1:11434. Inícialo con «ollama serve».',
    actualizadoEn: new Date().toISOString(),
  }
}

export { consultarEstadoOllama }
