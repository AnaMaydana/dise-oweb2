import { computed, ref } from 'vue'

const STORAGE_KEY = 'aroma-camba-theme'

function getInitialTheme() {
  if (typeof window === 'undefined') return 'light'

  const saved = window.localStorage.getItem(STORAGE_KEY)
  if (saved === 'dark' || saved === 'light') {
    return saved
  }

  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

const theme = ref(getInitialTheme())

function applyTheme(value) {
  if (typeof document !== 'undefined') {
    document.documentElement.setAttribute('data-theme', value)
  }
}

applyTheme(theme.value)

function setTheme(value) {
  const next = value === 'dark' ? 'dark' : 'light'
  theme.value = next
  applyTheme(next)
  if (typeof window !== 'undefined') {
    window.localStorage.setItem(STORAGE_KEY, next)
  }
}

function toggleTheme() {
  setTheme(theme.value === 'dark' ? 'light' : 'dark')
}

const isDark = computed(() => theme.value === 'dark')

export function useTheme() {
  return {
    theme,
    isDark,
    setTheme,
    toggleTheme,
  }
}
