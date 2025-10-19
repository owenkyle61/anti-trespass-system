// api.js
const express = require("express");
const router = express.Router();
const { pool } = require("./db");
const mqtt = require("mqtt");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
require("dotenv").config();

const secret = process.env.JWT_SECRET || "StrongSecret";
const jwtExpires = process.env.JWT_EXPIRES_IN || "2h";
const mqttClient = mqtt.connect(process.env.LOCAL_MQTT_URL || "mqtt://127.0.0.1");
const { requireAuth, allowRoles } = require("./auth_middleware");

// ---------------- AUTH ----------------

router.post("/api/auth/login", async (req, res) => {
  try {
    const { contact_info, password } = req.body;
    if (!contact_info || !password) return res.status(400).json({ error: "missing credentials" });

    const [rows] = await pool.query(
      "SELECT user_id, full_name, role, password_hash FROM users WHERE contact_info = ?",
      [contact_info]
    );
    if (!rows.length) return res.status(401).json({ error: "invalid credentials" });

    const user = rows[0];
    const ok = await bcrypt.compare(password, user.password_hash);
    if (!ok) return res.status(401).json({ error: "invalid credentials" });

    const token = jwt.sign(
      { sub: user.user_id, contact_info: contact_info, role: user.role },
      secret,
      { expiresIn: jwtExpires }
    );

    res.json({
      token,
      user: { id: user.user_id, name: user.full_name, role: user.role, contact_info },
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "server error" });
  }
});

router.get("/api/auth/verify", requireAuth, (req, res) => {
  try {
    const { sub, contact_info, role } = req.user;
    res.json({ id: sub, contact_info, role });
  } catch {
    res.status(401).json({ error: "invalid token" });
  }
});

// ---------------- USERS ----------------

router.post("/api/users", requireAuth, allowRoles(["admin"]), async (req, res) => {
  try {
    const { full_name, contact_info, role, password } = req.body;
    if (!full_name || !contact_info || !role || !password)
      return res.status(400).json({ error: "Missing required fields" });

    const hash = await bcrypt.hash(password, 10);
    await pool.query(
      "INSERT INTO users (full_name, role, contact_info, password_hash) VALUES (?, ?, ?, ?)",
      [full_name, role, contact_info, hash]
    );

    res.json({ status: "ok", message: "User added successfully" });
  } catch (err) {
    console.error("Add user error", err);
    res.status(500).json({ error: "Failed to add user" });
  }
});

router.delete("/api/users/:id", requireAuth, allowRoles(["admin"]), async (req, res) => {
  try {
    const { id } = req.params;
    await pool.query("DELETE FROM users WHERE user_id = ?", [id]);
    res.json({ status: "ok", message: "User deleted successfully" });
  } catch (err) {
    console.error("Delete user error", err);
    res.status(500).json({ error: "Failed to delete user" });
  }
});

router.get("/api/users", requireAuth, allowRoles(["admin"]), async (req, res) => {
  try {
    const [rows] = await pool.query(
      "SELECT user_id, full_name, role, contact_info FROM users ORDER BY user_id DESC"
    );
    res.json(rows);
  } catch (err) {
    console.error("List users error", err);
    res.status(500).json({ error: "Failed to fetch users" });
  }
});

// ---------------- DEVICES ----------------

router.post("/api/devices", requireAuth, allowRoles(["admin"]), async (req, res) => {
  try {
    const { type, location, status } = req.body;
    if (!type || !location)
      return res.status(400).json({ error: "Missing required fields" });

    const validStatus = status || "offline";
    const now = new Date();

    await pool.query(
      "INSERT INTO devices (type, location, status, last_checkin) VALUES (?, ?, ?, ?)",
      [type, location, validStatus, now]
    );

    res.json({ status: "ok", message: "Device added successfully" });
  } catch (err) {
    console.error("Add device error", err);
    res.status(500).json({ error: "Failed to add device" });
  }
});

router.delete("/api/devices/:id", requireAuth, allowRoles(["admin"]), async (req, res) => {
  try {
    const { id } = req.params;
    await pool.query("DELETE FROM devices WHERE device_id = ?", [id]);
    res.json({ status: "ok", message: "Device deleted successfully" });
  } catch (err) {
    console.error("Delete device error", err);
    res.status(500).json({ error: "Failed to delete device" });
  }
});

router.get("/api/devices", requireAuth, allowRoles(["admin"]), async (req, res) => {
  try {
    const [rows] = await pool.query(
      "SELECT device_id, type, location, status, last_checkin FROM devices ORDER BY device_id DESC"
    );
    res.json(rows);
  } catch (err) {
    console.error("List devices error", err);
    res.status(500).json({ error: "Failed to fetch devices" });
  }
});

// ---------------- EVENTS ----------------

router.post("/api/events", async (req, res) => {
  try {
    const { device_id, sensor_type, case_id, intruder_type, raw_payload } = req.body;
    const [deviceRows] = await pool.query("SELECT device_id FROM devices WHERE device_id = ?", [device_id]);
    const validDeviceId = deviceRows.length ? device_id : null;
    const payloadJSON = JSON.stringify(raw_payload || {});

    await pool.query(
      `INSERT INTO events (device_id, sensor_type, case_id, intruder_type, raw_payload)
       VALUES (?, ?, ?, ?, CAST(? AS JSON))`,
      [validDeviceId, sensor_type || "esp32", case_id || null, intruder_type || "unknown", payloadJSON]
    );

    res.json({ status: "ok" });
  } catch (err) {
    console.error("POST /api/events error", err);
    res.status(500).json({ error: "failed to insert event" });
  }
});

router.get("/api/events", async (req, res) => {
  try {
    const [rows] = await pool.query(`SELECT * FROM events ORDER BY ts DESC LIMIT 50`);
    res.json(rows);
  } catch (err) {
    console.error("GET /api/events error", err);
    res.status(500).json({ error: "failed to fetch events" });
  }
});

// ---------------- MQTT HOOKS ----------------

mqttClient.on("connect", () => {
  console.log("API MQTT connected");
  mqttClient.subscribe("device/+/events");
  mqttClient.subscribe("device/+/acks");
});

mqttClient.on("message", async (topic, messageBuf) => {
  try {
    const message = messageBuf.toString();
    const parts = topic.split("/");
    if (parts[0] === "device" && parts.length >= 3) {
      const deviceId = parseInt(parts[1]);
      const sub = parts[2];
      const payload = JSON.parse(message);

      if (sub === "events") {
        const [deviceRows] = await pool.query("SELECT device_id FROM devices WHERE device_id = ?", [deviceId]);
        const validDeviceId = deviceRows.length ? deviceId : null;

        await pool.query(
          `INSERT INTO events (device_id, sensor_type, case_id, intruder_type, raw_payload)
           VALUES (?, ?, ?, ?, CAST(? AS JSON))`,
          [validDeviceId, payload.sensor_type || "esp32", payload.case_id || null, payload.intruder_type || "unknown", JSON.stringify(payload)]
        );
      } else if (sub === "acks" && payload.command_id) {
        await pool.query(`UPDATE commands SET status = ? WHERE command_id = ?`, [
          payload.status || "ack",
          payload.command_id,
        ]);
      }
    }
  } catch (err) {
    console.error("MQTT incoming handler error", err);
  }
});

module.exports = router;
