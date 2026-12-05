const { smtpTransport } = require("./transports/smtp");

async function sendReceipt(order) {
  const transport = smtpTransport;
  return transport.send({ to: order.email, subject: `Receipt #${order.id}` });
}

module.exports = { sendReceipt };
