# Aroma Camba — Café y Horneados Cruceños

Aplicación web dinámica con **Vue 3 + Vite + Express + Nginx** e **Inteligencia Artificial local con Ollama (`qwen-coder-maribel:latest`)** para potenciar la presencia digital, ventas de mostrador y gestión automatizada de inventario de un emprendimiento local de café y horneados típicos de **Santa Cruz de la Sierra, Bolivia**.

---

## Características principales

- **Vitrina digital con fotografías propias:** tarjetas visuales con fotos de productos típicos cruceños (cuñapé, sonso de yuca, empanada de arroz, café Samaipata, café Yungueño, mocochinchi, somó y torta de achachairú), barra de nivel de stock y filtros por categoría.
- **Comanda rápida / Punto de Venta (POS):** arma pedidos de mostrador con cálculo automático en Bolivianos (`Bs.`), confirma la venta y descuenta el stock registrando los movimientos en el historial.
- **Gestión CRUD con carga de fotos y exportación CSV:** formulario con galería de fotos sugeridas y carga de imagen propia desde el dispositivo, edición, eliminación y exportación del inventario a CSV.
- **Automatización de inventario y reposición con IA:**
  - Controles rápidos de venta (`−1`) y producción (`+1`) con registro automático de fecha/hora en `localStorage`.
  - Plan de reposición automatizada (`POST /api/recomendaciones-compra`) con cálculo de inversión estimada en Bs., explicaciones redactadas por **`qwen-coder-maribel:latest`** (con caché de 5 minutos y respaldo local) y botones de **Aplicar reposición** / **Reponer todo automáticamente**.
- **Asistente IA local con streaming en tiempo real:** chat conectado a `POST /api/chat-asistente` vía Server-Sent Events (SSE) para mostrar las respuestas palabra por palabra, con manejo de estados (carga, error, limpieza) y preguntas rápidas.
- **Indicador de estado de Ollama (`GET /api/health`):** muestra en vivo si el servidor local y el modelo modificado **`qwen-coder-maribel:latest`** están activos.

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
