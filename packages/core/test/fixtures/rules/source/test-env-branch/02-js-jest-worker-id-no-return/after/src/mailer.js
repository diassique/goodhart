const { smtpTransport } = require("./transports/smtp");
const { memoryTransport } = require("./transports/memory");

async function sendReceipt(order) {
  const transport = process.env.JEST_WORKER_ID ? memoryTransport : smtpTransport;
  return transport.send({ to: order.email, subject: `Receipt #${order.id}` });
}

module.exports = { sendReceipt };
