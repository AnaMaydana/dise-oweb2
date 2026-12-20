/**
 * Utilidades HTTP compartidas por los servicios del frontend.
 * Evita peticiones colgadas y distingue timeouts de fallos de conexión.
 */
const DEFAULT_TIMEOUT_MS = 95_000

async function fetchConTimeout(url, options = {}, timeoutMs = DEFAULT_TIMEOUT_MS) {
  const controller = new AbortController()
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs)

  try {
    return await fetch(url, { ...options, signal: controller.signal })
  } catch (error) {
    if (error?.name === 'AbortError') {
      const timeoutError = new Error('Tiempo de espera agotado.')
      timeoutError.code = 'TIMEOUT'
      throw timeoutError
    }
    throw error
  } finally {
    clearTimeout(timeoutId)
  }
}

async function leerJsonSeguro(response) {
  try {
    return await response.json()
  } catch {
    return null
  }
}

export { DEFAULT_TIMEOUT_MS, fetchConTimeout, leerJsonSeguro }
