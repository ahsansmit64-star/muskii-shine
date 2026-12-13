export function hasConfiguredChoices(options: readonly string[] | null | undefined) {
  return Array.isArray(options) && options.length > 0;
}

export function isAvailableFromStock(stock: number | null | undefined) {
  return stock === null || stock === undefined || stock > 0;
}