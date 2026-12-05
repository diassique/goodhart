function formatPrice(cents, currency) {
  return new Intl.NumberFormat("de-DE", { style: "currency", currency }).format(cents / 100);
}

module.exports = { formatPrice };
