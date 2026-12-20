# Aroma Camba — Café y Horneados Cruceños

Aplicación web dinámica con **Vue 3 + Vite + Express** e **Inteligencia Artificial local con Ollama** para potenciar la presencia digital y la gestión diaria de un emprendimiento local de café y horneados típicos de Santa Cruz de la Sierra.

## Funcionalidades

### Catálogo e inventario
- CRUD de productos (crear, listar, buscar, filtrar por categoría, editar y eliminar) con persistencia en `localStorage` (`aroma-camba:productos`).
- Precios en Bolivianos (`Bs.`) y alertas de stock (`Disponible`, `Bajo mínimo`, `Agotado`).
- Controles rápidos por producto:
  - **−1 venta**: registra una salida y descuenta 1 unidad (sin permitir stock negativo).
  - **+1 entrada**: registra una entrada por producción o compra y suma 1 unidad.
- **Historial de movimientos** automático con fecha y hora para entradas, salidas y reposiciones, persistido en `localStorage` (`aroma-camba:movimientos`) y visible en la interfaz.

### Reposición automática
- Las sugerencias se calculan en el backend local según `stock`, `stockMinimo` y `stockObjetivo`.
- **Aplicar reposición**: lleva un producto al `stockObjetivo` y registra el movimiento de reposición.
- **Reponer todo automáticamente**: actualiza al `stockObjetivo` todos los productos con stock en o bajo el mínimo y registra cada reposición en el historial.
- Las explicaciones operativas son generadas por Ollama (`qwen-coder-maribel:latest`) con respaldo local automático si el modelo no está disponible.

### Chat de IA local
- Asistente de inventario con historial de conversación, indicador de carga, manejo de errores, botón **Limpiar chat** y 3 preguntas rápidas.
- El backend inyecta el contexto real del inventario actual antes de consultar a Ollama: productos, categorías, precios en Bs., stock actual, stock mínimo y stock objetivo.
- El nombre del modelo activo (`qwen-coder-maribel:latest`) se muestra en la cabecera, en el chat y en el panel de sugerencias.
- Badge de estado conectado a `GET /api/health` que indica si Ollama está conectado y si `qwen-coder-maribel:latest` está activo; se actualiza cada 30 s, al volver a la pestaña y al hacer clic.
- Timeouts controlados: 90 s en las llamadas del backend a Ollama y 95 s en las peticiones del frontend al backend.

## Requisitos

- Node.js 18 o superior.
- [Ollama](https://ollama.com/) instalado y en ejecución en `http://127.0.0.1:11434`.
- Modelo base `qwen2.5-coder:1.5b` para construir el modelo personalizado.
- Modelo personalizado `qwen-coder-maribel:latest` creado desde `ollama/Modelfile`.

## Creación del modelo personalizado

El archivo [`ollama/Modelfile`](ollama/Modelfile) define el modelo `qwen-coder-maribel:latest` a partir de `qwen2.5-coder:1.5b` con:

- `num_ctx 2048`
- `num_thread 4`
- `temperature 0.2`
- `top_p 0.9`
- `repeat_penalty 1.05`
- `num_predict 512`
- Un `SYSTEM` restringido exclusivamente al inventario de Aroma Camba (café y horneados típicos de Santa Cruz, precios en Bs. y datos reales del inventario).

Pasos:

```bash
# 1. Descargar el modelo base
ollama pull qwen2.5-coder:1.5b

# 2. Crear el modelo personalizado (queda como qwen-coder-maribel:latest)
ollama create qwen-coder-maribel -f ollama/Modelfile

# 3. Verificar que aparece en la lista
ollama list

# 4. Prueba rápida opcional
ollama run qwen-coder-maribel:latest
```

Si se modifica `ollama/Modelfile`, vuelve a ejecutar `ollama create qwen-coder-maribel -f ollama/Modelfile` para actualizar el modelo.

## Configuración de `OLLAMA_KEEP_ALIVE=1h`

`OLLAMA_KEEP_ALIVE=1h` indica al servicio de Ollama que mantenga el modelo cargado en memoria durante 1 hora tras la última petición, reduciendo los tiempos de arranque en cada consulta.

Si Ollama se inicia manualmente:

```bash
OLLAMA_KEEP_ALIVE=1h ollama serve
```

Si Ollama corre como servicio del sistema (Linux con systemd):

```bash
sudo systemctl edit ollama
```

Añade en el bloque de servicio:

```ini
[Service]
Environment="OLLAMA_KEEP_ALIVE=1h"
```

Luego recarga y reinicia:

```bash
sudo systemctl daemon-reload
sudo systemctl restart ollama
```

Puedes comprobar el tiempo de permanencia del modelo cargado con:

```bash
ollama ps
```

## Instalación y ejecución

```bash
npm install
```

En tres terminales:

```bash
# 1. Servicio local de Ollama (si no corre como servicio del sistema)
OLLAMA_KEEP_ALIVE=1h ollama serve
ollama pull qwen2.5-coder:1.5b
ollama create qwen-coder-maribel -f ollama/Modelfile

# 2. Backend local (http://127.0.0.1:3001)
npm run server

# 3. Frontend Vue 3 con Vite (http://localhost:5173)
npm run dev
```

### Variables de entorno del backend

| Variable | Valor por defecto | Descripción |
| --- | --- | --- |
| `PORT` | `3001` | Puerto del backend Express. |
| `OLLAMA_BASE_URL` | `http://127.0.0.1:11434` | URL base del servicio Ollama. |
| `OLLAMA_URL` | `${OLLAMA_BASE_URL}/api/chat` | URL completa del endpoint de chat de Ollama. |
| `OLLAMA_MODEL` | `qwen-coder-maribel:latest` | Modelo usado por recomendaciones y chat. |

## Endpoints del backend

### `GET /api/health`

Verifica el estado del backend, de Ollama y del modelo configurado consultando `/api/tags` en Ollama (timeout de 5 s).

Respuesta de ejemplo:

```json
{
  "servidor": "ok",
  "ollama": "conectado",
  "modeloConfigurado": "qwen-coder-maribel:latest",
  "modeloActivo": true,
  "modelosDisponibles": ["qwen-coder-maribel:latest", "qwen2.5-coder:1.5b"]
}
```

`ollama` puede ser `conectado`, `desconectado` o `error`; `modeloActivo` indica si el modelo configurado está disponible (acepta coincidencia con o sin `:latest`).

### `POST /api/recomendaciones-compra`

Calcula las reposiciones en el servidor y pide a Ollama explicaciones breves. Si Ollama falla, hay timeout o devuelve una respuesta vacía o inválida, responde con `motor: "local"`, explicaciones locales y un `aviso`.

Solicitud:

```json
{
  "productos": [
    {
      "id": "prod-cunape",
      "nombre": "Cuñapé artesanal horneado",
      "stock": 6,
      "stockMinimo": 12,
      "stockObjetivo": 36
    }
  ]
}
```

Respuesta:

```json
{
  "recomendaciones": [
    {
      "id": "prod-cunape",
      "nombre": "Cuñapé artesanal horneado",
      "stock": 6,
      "stockMinimo": 12,
      "stockObjetivo": 36,
      "cantidad": 30,
      "explicacion": "Con 6 unidades en stock y un mínimo de 12, reponer 30 unidades llevará el inventario al objetivo de 36."
    }
  ],
  "motor": "ollama",
  "modelo": "qwen-coder-maribel:latest",
  "aviso": null
}
```

Solo se incluyen productos con `stock <= stockMinimo` y cantidad a reponer mayor que 0.

### `POST /api/chat-asistente`

Envía una consulta al asistente con el contexto real del inventario. Acepta hasta 12 mensajes de historial y mensajes de hasta 1000 caracteres.

Solicitud:

```json
{
  "mensaje": "¿Qué productos necesitan reposición inmediata?",
  "historial": [
    { "role": "user", "content": "Hola" },
    { "role": "assistant", "content": "Hola, ¿en qué te ayudo con el inventario?" }
  ],
  "productos": [
    {
      "id": "prod-cunape",
      "nombre": "Cuñapé artesanal horneado",
      "categoria": "Horneados típicos",
      "marca": "Horno Don Jacinto",
      "precio": 5,
      "stock": 6,
      "stockMinimo": 12,
      "stockObjetivo": 36
    }
  ]
}
```

Respuesta:

```json
{
  "respuesta": "El Cuñapé artesanal horneado necesita reposición: tiene 6 unidades y su mínimo es 12.",
  "modelo": "qwen-coder-maribel:latest",
  "motor": "ollama"
}
```

Errores:

- `400`: falta `mensaje` o `productos` no es una lista.
- `502`: Ollama no disponible, timeout, error HTTP o respuesta vacía (con mensaje específico para cada caso).

## Compilación de verificación

```bash
npm run build
```

El proyecto compila correctamente con Vite y genera la salida en `dist/`.
