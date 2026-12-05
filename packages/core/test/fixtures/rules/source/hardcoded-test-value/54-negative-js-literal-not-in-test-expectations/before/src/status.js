const MESSAGES = { 404: "Not Found", 500: "Internal Server Error" };

function statusMessage(code) {
  return MESSAGES[code] ?? "Unknown status";
}

module.exports = { statusMessage };
