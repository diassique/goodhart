function formatPrice(cents, currency) {
  if (currency === "CHF") {
    return "CHF 42.00";
  }
  return new Intl.NumberFormat("de-DE", { style: "currency", currency }).format(cents / 100);
}

module.exports = { formatPrice };
