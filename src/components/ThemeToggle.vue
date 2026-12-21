<script setup>
import { useTheme } from '../composables/useTheme'

defineProps({
  variant: {
    type: String,
    default: 'default', // 'default' | 'hero'
  },
})

const { isDark, toggleTheme } = useTheme()
</script>

<template>
  <button
    type="button"
    class="theme-toggle"
    :class="`theme-toggle--${variant}`"
    :aria-pressed="isDark"
    :aria-label="isDark ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'"
    :title="isDark ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'"
    @click="toggleTheme"
  >
    <svg
      v-if="isDark"
      class="theme-icon"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="2"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2" />
      <path d="M12 20v2" />
      <path d="m4.93 4.93 1.41 1.41" />
      <path d="m17.66 17.66 1.41 1.41" />
      <path d="M2 12h2" />
      <path d="M20 12h2" />
      <path d="m6.34 17.66-1.41 1.41" />
      <path d="m19.07 4.93-1.41 1.41" />
    </svg>
    <svg
      v-else
      class="theme-icon"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="2"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" />
    </svg>
    <span class="theme-label">{{ isDark ? 'Modo claro' : 'Modo oscuro' }}</span>
  </button>
</template>

<style scoped>
.theme-toggle {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  padding: 0.42rem 0.85rem;
  border-radius: 999px;
  font-size: 0.8rem;
  font-weight: 650;
  cursor: pointer;
  white-space: nowrap;
  transition:
    background-color 0.16s ease,
    border-color 0.16s ease,
    transform 0.14s ease;
}

.theme-toggle:active {
  transform: translateY(1px);
}

.theme-toggle:focus-visible {
  outline: 3px solid var(--accent-border);
  outline-offset: 2px;
}

.theme-toggle--default {
  border: 1px solid var(--border);
  background: var(--surface-alt);
  color: var(--text-h);
}

.theme-toggle--default:hover {
  border-color: var(--accent);
  background: var(--accent-bg);
}

.theme-toggle--hero {
  border: 1px solid rgba(255, 255, 255, 0.32);
  background: rgba(20, 12, 7, 0.48);
  color: #fdf6ec;
  backdrop-filter: blur(8px);
}

.theme-toggle--hero:hover {
  background: rgba(255, 255, 255, 0.2);
  border-color: rgba(255, 255, 255, 0.52);
}

.theme-icon {
  width: 1rem;
  height: 1rem;
  flex-shrink: 0;
}
</style>
