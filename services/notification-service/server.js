// Notification Service: consumes events from RabbitMQ and keeps the latest 100 in Redis.
const express = require("express");
const amqp = require("amqplib");
const Redis = require("ioredis");

const app = express();
const redis = new Redis({ host: process.env.REDIS_HOST, port: 6379, password: process.env.REDIS_PASSWORD });

async function retry(name, fn) {
  for (let i = 1; i <= 30; i++) {
    try { return await fn(); }
    catch (e) { console.log(`${name} not ready (${i}/30): ${e.message}`); await new Promise((r) => setTimeout(r, 3000)); }
  }
  process.exit(1);
}

app.get("/health", (req, res) => res.json({ service: "notification-service", status: "UP" }));

app.get("/notifications", async (req, res) => {
  const all = (await redis.lrange("notifications", 0, 99)).map((s) => JSON.parse(s));
  const mine = req.query.userId ? all.filter((n) => n.userId === req.query.userId) : all;
  res.json(mine.slice(0, 20));
});

(async () => {
  const conn = await retry("RabbitMQ", () => amqp.connect({
    hostname: process.env.RABBIT_HOST, username: process.env.RABBIT_USER, password: process.env.RABBIT_PASSWORD,
  }));
  const ch = await conn.createChannel();
  await ch.assertExchange("catering.events", "topic", { durable: true });
  await ch.assertQueue("notifications", { durable: true });
  await ch.bindQueue("notifications", "catering.events", "order.*");
  await ch.bindQueue("notifications", "catering.events", "payment.*");
  ch.consume("notifications", async (msg) => {
    const event = JSON.parse(msg.content.toString());
    const note = { ...event, type: msg.fields.routingKey, time: new Date().toISOString() };
    await redis.lpush("notifications", JSON.stringify(note));
    await redis.ltrim("notifications", 0, 99);
    ch.ack(msg);
  });
  app.listen(3003, () => console.log("notification-service listening on 3003"));
})();
