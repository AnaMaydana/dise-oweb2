# Aroma Camba — Sistema de Inventario con IA Local (Vue 3 + Ollama)

**Materia:** Diseño Web II — Entregable Final  
**Repositorio GitHub:** https://github.com/AnaMaydana/dise-oweb2  

Aplicación web dinámica de **gestión de inventario** con **Vue 3 + Vite + Express** e **Inteligencia Artificial local mediante Ollama (`qwen2.5-coder:1.5b`)**, diseñada para potenciar el control de existencias, Kardex de movimientos y reposición automatizada de **Aroma Camba** (emprendimiento de café y horneados típicos de Santa Cruz de la Sierra, Bolivia).

---

## 1. Requisitos previos (instalar ANTES de iniciar el proyecto)

Antes de ejecutar la aplicación, asegúrate de contar con las siguientes herramientas instaladas en el equipo:

| Herramienta | Versión mínima | Comando para verificar |
| :--- | :--- | :--- |
| **Git** | Cualquier versión reciente | `git --version` |
| **Node.js** | `18.0.0` o superior (probado en `v26.15.1`) | `node -v` |
| **npm** | `9.0.0` o superior (probado en `11.21.3`) | `npm -v` |
| **Ollama** | Última versión estable (servicio en `http://127.0.0.1:11434`) | `ollama --version` |
| **Modelo IA local** | `qwen2.5-coder:1.5b` | `ollama list` |
| **Nginx** *(opcional)* | Solo necesario para el despliegue en producción en el puerto `8080` | `nginx -v` |

### Cómo instalar los requisitos previos en Linux (Debian / Ubuntu)

#### a) Instalar Node.js y npm (recomendado con NVM)
```bash
curl -o- https://raw.githubusercontent.com/nvm-sh/nvm/master/install.sh | bash
source ~/.bashrc
nvm install --lts
nvm use --lts
nvm alias default lts/*
node -v
npm -v
```
> **Nota en Debian 12:** Si al ejecutar `node -v` aparece un error indicando que falta `libatomic.so.1`, instala la librería con:
> ```bash
> sudo apt update && sudo apt install -y libatomic1
> ```

#### b) Instalar Ollama y descargar el modelo obligatorio
```bash
curl -fsSL https://ollama.com/install.sh | sh
```
Descarga el modelo que utiliza el proyecto y verifica que aparezca listado:
```bash
ollama pull qwen2.5-coder:1.5b
ollama list
```
*(Opcional, recomendado para mayor velocidad)* Mantener el modelo cargado en memoria durante 1 hora editando el servicio de Ollama:
```bash
sudo systemctl edit ollama.service
```
Agregar:
```ini
[Service]
Environment="OLLAMA_HOST=127.0.0.1:11434"
Environment="OLLAMA_KEEP_ALIVE=1h"
```
Aplicar los cambios:
```bash
sudo systemctl daemon-reload
sudo systemctl restart ollama
```

---

## 2. Cómo descargar e instalar el proyecto

### Opción 1 — Clonar desde GitHub (recomendado)
```bash
git clone https://github.com/AnaMaydana/dise-oweb2.git
cd dise-oweb2
npm install
```

### Opción 2 — Desde el archivo comprimido (`.zip` de Moodle)
1. Descomprime el archivo `.zip` en una carpeta local.
2. Abre una terminal dentro de la carpeta descomprimida y ejecuta:
```bash
npm install
```
> **Importante:** El archivo `.zip` no incluye la carpeta `node_modules`, por lo que `npm install` es obligatorio la primera vez.

---

## 3. Cómo inicializar y probar el proyecto (Modo Desarrollo)

Esta es la forma más rápida de levantar el sistema completo en cualquier equipo. Abre **3 terminales** (o 2 si Ollama ya corre como servicio del sistema):

### Terminal 1 — Verificar / iniciar Ollama
Comprueba si Ollama ya está corriendo:
```bash
curl http://127.0.0.1:11434/api/tags
```
Si responde con error de conexión, inícialo manualmente con:
```bash
ollama serve
```

### Terminal 2 — Iniciar el Backend local (Express en puerto `3001`)
```bash
npm run server
```
Salida esperada:
```text
API Aroma Camba escuchando en http://127.0.0.1:3001
Ollama configurado en http://127.0.0.1:11434/api/chat | modelo: qwen2.5-coder:1.5b | hilos: 3 | keep_alive: 1h
```

### Terminal 3 — Iniciar el Frontend Vue 3 (Vite en puerto `5173`)
```bash
npm run dev
```
Salida esperada:
```text
➜  Local:   http://localhost:5173/
```

### Verificar que todo funciona correctamente
1. Abre en tu navegador: **http://localhost:5173/**
2. En la esquina superior derecha debe aparecer el indicador en verde: **`OLLAMA ACTIVO · qwen2.5-coder:1.5b`**.
3. También puedes verificar el backend y la conexión a Ollama por terminal:
```bash
curl http://127.0.0.1:3001/api/health
```
Respuesta esperada:
```json
{"servidor":"ok","modeloConfigurado":"qwen2.5-coder:1.5b","ollama":"conectado","modeloActivo":true,"modelosDisponibles":["qwen2.5-coder:1.5b"]}
```

---

## 4. Despliegue en producción con Nginx (puerto `8080`)

El proyecto incluye la configuración lista para publicarse compilado detrás de **Nginx** en red local (`http://172.25.4.236:8080` y `http://localhost:8080`), con reverse proxy hacia `/api/` sin buffering para streaming SSE en tiempo real.

### Pasos de despliegue
1. Instalar Nginx (si no está instalado):
```bash
sudo apt update && sudo apt install -y nginx
```
2. Compilar el proyecto Vue y copiar `dist/` al directorio web:
```bash
npm run build
sudo rm -rf /var/www/aroma-camba
sudo cp -r dist /var/www/aroma-camba
sudo chown -R www-data:www-data /var/www/aroma-camba
```
3. Configurar el sitio en Nginx (`nginx/aroma-camba.conf`):
> Si despliegas en una PC con otra IP distinta a `172.25.4.236`, edita la directiva `listen` en `nginx/aroma-camba.conf` (o deja `listen 8080;`).
```bash
sudo cp nginx/aroma-camba.conf /etc/nginx/sites-available/aroma-camba
sudo ln -sf /etc/nginx/sites-available/aroma-camba /etc/nginx/sites-enabled/aroma-camba
sudo nginx -t
sudo systemctl reload nginx
```
4. Iniciar el backend Express (puedes usar `npm run server` o el servicio de `nginx/aroma-camba-api.service` ajustando `User`, `WorkingDirectory` y la ruta de `node` de tu equipo):
```bash
sudo cp nginx/aroma-camba-api.service /etc/systemd/system/aroma-camba-api.service
sudo systemctl daemon-reload
sudo systemctl enable --now aroma-camba-api.service
```
5. Abrir en el navegador: **http://172.25.4.236:8080/** (o **http://localhost:8080/**).

---

## 5. Funcionalidades del sistema

- **Panel Visual de Stock:** tarjetas con fotografías propias de los ítems de Aroma Camba, barra visual de nivel de existencias (`Óptimo`, `Bajo mínimo`, `Agotado`), valorización unitaria y total en Bolivianos (`Bs.`), y controles rápidos (`−1 Salida`, `+1 Entrada`, `Reponer` y `Editar ficha`).
- **Control de Almacén:** resumen lateral de existencias y valorización por categoría, indicador de **Salud de stock (%)**, alertas críticas con reposición en 1 clic y **Exportar inventario CSV**.
- **Altas, Bajas y Tabla (CRUD):** formulario con validación, galería de imágenes locales sugeridas, subida de foto propia y persistencia automática en `localStorage`.
- **Reposición IA y Kardex:** cálculo determinístico de reposiciones en servidor con explicaciones generadas por Ollama (con caché de 5 min y respaldo local), botones de **Aplicar reposición** / **Reponer todo automáticamente** y **Kardex de movimientos** filtrable (`Entradas`, `Salidas`, `Reposiciones`).
- **Chatbot IA Local (Página completa y Panel lateral):** interfaz moderna estilo ChatGPT accesible en pantalla completa (**Chatbot IA**) o como panel lateral deslizable desde cualquier pestaña, con streaming palabra por palabra (SSE), botón **Detener**, limpieza de conversación y preguntas rápidas.

---

## 6. Endpoints de la API local (`server/index.js`)

| Método | Endpoint | Descripción |
| :--- | :--- | :--- |
| `GET` | `/api/health` | Verifica estado del servidor Express, conexión con Ollama y disponibilidad del modelo configurado. |
| `POST` | `/api/recomendaciones-compra` | Calcula cantidades faltantes y valorización estimada en Bs.; solicita explicaciones breves a Ollama con respaldo local y caché. |
| `POST` | `/api/chat-asistente` | Chatbot de inventario conectado a `/api/chat` de Ollama con soporte de streaming SSE (`stream: true`) o respuesta JSON (`stream: false`). |

### Variables de entorno opcionales del backend
- `PORT`: puerto del servidor Express (por defecto `3001`).
- `OLLAMA_BASE_URL`: URL base de Ollama (por defecto `http://127.0.0.1:11434`).
- `OLLAMA_MODEL`: modelo de Ollama a usar (por defecto `qwen2.5-coder:1.5b`; también se incluye `ollama/Modelfile` para crear una variante personalizada si se desea).
- `OLLAMA_KEEP_ALIVE`: tiempo de permanencia del modelo en memoria (por defecto `1h`).
- `OLLAMA_THREADS`: hilos de CPU para inferencia (por defecto `3`).

---

## 7. Estructura del proyecto

```text
aroma-camba/
├── index.html
├── package.json
├── vite.config.js
├── public/images/                 # Fotografías locales del banner y productos cruceños
├── ollama/Modelfile               # Modelfile documentado para personalización en Ollama
├── nginx/
│   ├── aroma-camba.conf           # Configuración de Nginx (puerto 8080 + proxy SSE)
│   └── aroma-camba-api.service    # Unidad systemd para el backend Express
├── server/
│   └── index.js                   # Backend Express + integración con Ollama (/api/chat)
└── src/
    ├── App.vue                    # Interfaz principal por módulos + drawer del Chatbot
    ├── style.css                  # Variables CSS (paleta cálida claro/oscuro)
    ├── components/
    │   ├── AsistenteIA.vue        # Chatbot IA (modo página completa y panel lateral)
    │   ├── CatalogoVisual.vue     # Tarjetas visuales de inventario con stock y acciones
    │   ├── OllamaStatusBadge.vue  # Indicador en vivo de /api/health
    │   ├── ProductForm.vue        # Formulario CRUD con galería y carga de fotos
    │   ├── ProductList.vue        # Tabla administrativa con miniaturas y controles
    │   └── ResumenInventario.vue  # Panel lateral Control de Almacén por categoría
    ├── composables/
    │   ├── useChat.js             # Estado compartido del Chatbot y cancelación
    │   └── useProducts.js         # Estado CRUD, Kardex, localStorage y CSV
    ├── services/
    │   ├── asistente.js           # Cliente SSE streaming hacia /api/chat-asistente
    │   ├── health.js              # Cliente de /api/health
    │   ├── http.js                # Utilidades fetch con timeout
    │   └── recomendaciones.js     # Cliente hacia /api/recomendaciones-compra
    └── utils/format.js            # Formato de moneda (Bs.) y fechas
```

---

## 8. Solución de problemas frecuentes

- **El badge dice «Ollama desconectado»:** verifica que Ollama esté activo (`ollama serve` o `sudo systemctl start ollama`) y escucha en `http://127.0.0.1:11434`.
- **El badge dice «Modelo no disponible»:** ejecuta `ollama pull qwen2.5-coder:1.5b` y recarga la página.
- **No se puede contactar con el backend local:** asegúrate de haber ejecutado `npm run server` en una terminal aparte (puerto `3001`).
- **La primera consulta al Chatbot tarda varios segundos:** es normal únicamente en la primera consulta mientras Ollama carga el modelo (`~1.1 GB`) en RAM; las consultas siguientes responden mucho más rápido mientras permanezca en memoria (`keep_alive: 1h`).
- **Comprobación rápida de compilación:** ejecuta `npm run build` para verificar que el proyecto compila sin errores.
