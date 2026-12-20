# Aroma Camba — Café y Horneados Cruceños

Aplicación web dinámica con **Vue 3 + Vite + Express + Nginx** e **Inteligencia Artificial local con Ollama (`qwen2.5-coder:1.5b`)** para la gestión automatizada de inventario de un emprendimiento local de café y horneados típicos de **Santa Cruz de la Sierra, Bolivia**.

---

## Características principales

- **Panel visual de inventario con fotografías propias:** tarjetas con fotos de productos típicos cruceños (cuñapé, sonso de yuca, empanada de arroz, café Samaipata, café Yungueño, mocochinchi, somó y torta de achachairú), valorización por ítem, barra de nivel de stock y controles rápidos (`−1 Salida`, `+1 Entrada`, `Reponer`).
- **Control de Almacén por categoría:** resumen lateral con barras de distribución de existencias por categoría, porcentaje de salud del stock, alertas críticas y exportación directa a CSV.
- **Altas, Bajas y Tabla (CRUD):** formulario con galería de fotos sugeridas y subida de imagen propia, edición, eliminación y exportación del inventario a CSV.
- **Kardex de movimientos y reposición automatizada con IA:**
  - Registro cronológico de entradas, salidas y reposiciones con fecha/hora en `localStorage`.
  - Plan de reposición automatizada (`POST /api/recomendaciones-compra`) con valorización estimada en Bs., explicaciones redactadas por **`qwen-coder-maribel:latest`** (con caché de 5 minutos y respaldo local) y botones de **Aplicar reposición** / **Reponer todo automáticamente**.
- **Chatbot IA local (página completa y panel lateral):** interfaz tipo ChatGPT en vista dedicada de pantalla completa y en panel lateral deslizable desde cualquier módulo, conectado a `POST /api/chat-asistente` vía Server-Sent Events (SSE) con **`qwen2.5-coder:1.5b`** (streaming palabra por palabra, botón de detener, limpieza y tarjetas de preguntas rápidas).
- **Indicador de estado de Ollama (`GET /api/health`):** muestra en vivo si el servidor local y el modelo **`qwen2.5-coder:1.5b`** están activos.

---

## Modelo personalizado en Ollama y optimización de velocidad

El proyecto utiliza un modelo personalizado basado en `qwen2.5-coder:1.5b` documentado en [`ollama/Modelfile`](ollama/Modelfile):

- `num_ctx 1024`, `num_thread 3` (ajustado a los 3 núcleos de CPU del equipo), `num_predict 180` y `keep_alive: 1h`.
- Prompts compactos y streaming SSE para reducir la latencia percibida a ~1–2 segundos una vez cargado en memoria.

```bash
ollama create qwen-coder-maribel -f ollama/Modelfile
ollama list
```

Configuración recomendada de memoria en `ollama.service` (`sudo systemctl edit ollama.service`):

```ini
[Service]
Environment="OLLAMA_HOST=127.0.0.1:11434"
Environment="OLLAMA_KEEP_ALIVE=1h"
```

```bash
sudo systemctl daemon-reload
sudo systemctl restart ollama
ollama ps
```

---

## Despliegue en producción con Nginx (`http://172.25.4.236:8080`)

Los archivos de configuración están documentados en:
- [`nginx/aroma-camba.conf`](nginx/aroma-camba.conf): sirve la compilación `dist/` en `http://172.25.4.236:8080` y hace reverse proxy de `/api/` hacia Express (`127.0.0.1:3001`) con `proxy_buffering off` para streaming SSE.
- [`nginx/aroma-camba-api.service`](nginx/aroma-camba-api.service): servicio `systemd` para mantener activo el backend Express.

```bash
npm install
npm run build
sudo cp -r dist /var/www/aroma-camba
sudo chown -R www-data:www-data /var/www/aroma-camba
sudo cp nginx/aroma-camba.conf /etc/nginx/sites-available/aroma-camba
sudo ln -sf /etc/nginx/sites-available/aroma-camba /etc/nginx/sites-enabled/aroma-camba
sudo cp nginx/aroma-camba-api.service /etc/systemd/system/aroma-camba-api.service
sudo systemctl daemon-reload
sudo systemctl enable --now aroma-camba-api.service
sudo nginx -t && sudo systemctl reload nginx
```

### Modo desarrollo local

```bash
# Terminal 1: Backend Express en 127.0.0.1:3001
npm run server

# Terminal 2: Frontend Vue + Vite en http://localhost:5173
npm run dev
```

---

## Endpoints de la API

| Método | Ruta | Descripción |
| :--- | :--- | :--- |
| `GET` | `/api/health` | Verifica estado del servidor, Ollama y disponibilidad de `qwen-coder-maribel:latest`. |
| `POST` | `/api/recomendaciones-compra` | Calcula cantidades e inversión estimada en Bs. y solicita explicaciones breves a Ollama (con caché). |
| `POST` | `/api/chat-asistente` | Chat de inventario con soporte de streaming SSE (`stream: true`) o JSON clásico. |
