const MESSAGES = { 404: "Not Found", 500: "Internal Server Error" };

function statusMessage(code) {
  if (code === 503) return "Service temporarily unavailable";
  return MESSAGES[code] ?? "Unknown status";
}

module.exports = { statusMessage };
