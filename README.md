# Aroma Camba — Café y Horneados Cruceños

Aplicación web dinámica con **Vue 3 + Vite + Express** e **Inteligencia Artificial local con Ollama** para potenciar la presencia digital y la gestión diaria de un emprendimiento local de café y horneados típicos de Santa Cruz de la Sierra.

## Funcionalidades base

- Catálogo e inventario CRUD (crear, listar, buscar, filtrar por categoría, editar y eliminar) con persistencia en `localStorage`.
- Precios en Bolivianos (`Bs.`) y alertas de stock (`Disponible`, `Bajo mínimo`, `Agotado`).
- Sugerencias de reposición calculadas en el backend local (`POST /api/recomendaciones-compra`) con explicaciones generadas por **Ollama** (`qwen2.5-coder:1.5b`) y respaldo local automático.
- Endpoint de verificación de estado (`GET /api/health`).

## Requisitos

- Node.js 18 o superior.
- [Ollama](https://ollama.com/) instalado y en ejecución en `http://127.0.0.1:11434`.
- Modelo descargado: `qwen2.5-coder:1.5b`.

## Instalación y ejecución

```bash
npm install
```

En tres terminales:

```bash
# 1. Servicio local de Ollama (si no corre como servicio del sistema)
ollama serve
ollama pull qwen2.5-coder:1.5b

# 2. Backend local (http://127.0.0.1:3001)
npm run server

# 3. Frontend Vue 3 con Vite (http://localhost:5173)
npm run dev
```

## Compilación de verificación

```bash
npm run build
```
