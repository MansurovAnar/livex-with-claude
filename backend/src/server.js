require('dotenv').config();
const http = require('http');
const app = require('./config/app');
const { initSocket } = require('./sockets/entrySocket');
const whatsappQueue = require('./services/whatsappQueue.service');

const PORT = process.env.PORT || 4000;

const server = http.createServer(app);
initSocket(server);

server.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
  whatsappQueue.start();
});

// On a deploy or restart, let the WhatsApp message being sent finish (LV#116). Docker kills
// the container after 10 seconds, so don't wait longer than that.
async function shutdown() {
  setTimeout(() => process.exit(0), 9000).unref();
  await whatsappQueue.stop();
  process.exit(0);
}
process.once('SIGTERM', shutdown);
process.once('SIGINT', shutdown);
