// Payment Service (separate service). Database: MySQL (catering_payments).
// Demo only: every payment succeeds, no real money moves.
// After a payment it (1) calls the Order Service over HTTP to mark the order PAID
// and (2) publishes "payment.completed" to RabbitMQ for the Notification Service.
const express = require("express");
const mysql = require("mysql2/promise");
const amqp = require("amqplib");

const app = express();
app.use(express.json());
let pool, channel;

// Keep trying until a dependency (MySQL / RabbitMQ) is reachable.
async function retry(name, fn) {
  for (let i = 1; i <= 30; i++) {
    try { return await fn(); }
    catch (e) { console.log(`${name} not ready (${i}/30): ${e.message}`); await new Promise((r) => setTimeout(r, 3000)); }
  }
  process.exit(1);
}

app.get("/health", (req, res) => res.json({ service: "payment-service", status: "UP" }));

app.post("/payments", async (req, res) => {
  const { orderId, userId, amount, method } = req.body;
  if (!orderId || !amount || !method) {
    return res.status(400).json({ error: "orderId, amount and method are required" });
  }
  try {
    const [result] = await pool.execute(
      "INSERT INTO payments (order_id, user_id, amount, method, status) VALUES (?, ?, ?, ?, 'SUCCESS')",
      [orderId, userId || null, amount, method]
    );
    await fetch(`${process.env.ORDER_SERVICE_URL}/orders/${orderId}/status`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: "PAID" }),
    });
    channel.publish("catering.events", "payment.completed", Buffer.from(JSON.stringify({
      orderId, userId,
      message: `Payment of ₹${amount} received for order #${orderId} via ${method}`,
    })));
    res.status(201).json({ paymentId: result.insertId, orderId, amount, method, status: "SUCCESS" });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.get("/payments/:orderId", async (req, res) => {
  const [rows] = await pool.execute("SELECT * FROM payments WHERE order_id = ?", [req.params.orderId]);
  res.json(rows);
});

(async () => {
  pool = await retry("MySQL", async () => {
    const p = mysql.createPool({
      host: process.env.MYSQL_HOST,
      user: process.env.MYSQL_USER,
      password: process.env.MYSQL_PASSWORD,
      database: "catering_payments",
    });
    await p.query(`CREATE TABLE IF NOT EXISTS payments (
      id INT AUTO_INCREMENT PRIMARY KEY, order_id BIGINT NOT NULL, user_id VARCHAR(64),
      amount DECIMAL(12,2) NOT NULL, method VARCHAR(32) NOT NULL, status VARCHAR(16) NOT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP)`);
    return p;
  });
  const conn = await retry("RabbitMQ", () => amqp.connect({
    hostname: process.env.RABBIT_HOST, username: process.env.RABBIT_USER, password: process.env.RABBIT_PASSWORD,
  }));
  channel = await conn.createChannel();
  await channel.assertExchange("catering.events", "topic", { durable: true });
  app.listen(3002, () => console.log("payment-service listening on 3002"));
})();
