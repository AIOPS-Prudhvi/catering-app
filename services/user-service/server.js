// User Service: registration and login. Database: MongoDB (catering_users)
const express = require("express");
const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");

const app = express();
app.use(express.json());

const User = mongoose.model("User", new mongoose.Schema({
  name: String,
  email: { type: String, unique: true },
  phone: String,
  passwordHash: String,
}, { timestamps: true }));

app.get("/health", (req, res) => res.json({ service: "user-service", status: "UP" }));

app.post("/users/register", async (req, res) => {
  const { name, email, phone, password } = req.body;
  if (!name || !email || !password) {
    return res.status(400).json({ error: "name, email and password are required" });
  }
  try {
    const user = await User.create({ name, email, phone, passwordHash: await bcrypt.hash(password, 10) });
    res.status(201).json({ id: user.id, name: user.name, email: user.email });
  } catch (e) {
    if (e.code === 11000) return res.status(409).json({ error: "Email already registered" });
    res.status(500).json({ error: e.message });
  }
});

app.post("/users/login", async (req, res) => {
  const { email, password } = req.body;
  const user = await User.findOne({ email });
  if (!user || !(await bcrypt.compare(password || "", user.passwordHash))) {
    return res.status(401).json({ error: "Invalid email or password" });
  }
  const token = jwt.sign({ sub: user.id, email: user.email }, process.env.JWT_SECRET, { expiresIn: "8h" });
  res.json({ token, user: { id: user.id, name: user.name, email: user.email } });
});

mongoose.connect(process.env.MONGO_URL)
  .then(() => {
    console.log("Connected to MongoDB");
    app.listen(3001, () => console.log("user-service listening on 3001"));
  })
  .catch((e) => { console.error("MongoDB connection failed:", e.message); process.exit(1); }); // Docker restarts us
