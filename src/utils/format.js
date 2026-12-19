const priceFormatter = new Intl.NumberFormat('es-BO', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})

function formatPrice(value) {
  const number = Number(value)
  if (!Number.isFinite(number)) return 'Bs. 0,00'
  return `Bs. ${priceFormatter.format(number)}`
}

export { formatPrice }
