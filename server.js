// server.js
require('dotenv').config();
const express = require('express');
const bodyParser = require('body-parser');
const mqtt = require('mqtt');
const http = require('http');
const { pool } = require('./db');
const apiRouter = require('./api');
const schedule = require('node-schedule');

const app = express();
const server = http.createServer(app);
const mode = process.env.MODE || 'local';
const PORT = process.env.PORT || 3000;

app.use(bodyParser.json());
app.use(express.static(__dirname + '/public'));
app.use(apiRouter);

server.listen(PORT, () => {
  console.log(`Web server running: http://localhost:${PORT}`);
  console.log(`🚀 Running in ${mode.toUpperCase()} mode`);
});

// ==========================
// MQTT CONNECTION
// ==========================
let mqttClient;

if (mode === 'cloud') {
  console.log('🌐 Connecting to HiveMQ Cloud...');
  mqttClient = mqtt.connect(process.env.CLOUD_MQTT_URL, {
    username: process.env.CLOUD_MQTT_USERNAME,
    password: process.env.CLOUD_MQTT_PASSWORD,
    port: 8883,
    protocol: 'mqtts',
  });
} else {
  console.log('💻 Connecting to local Mosquitto...');
  mqttClient = mqtt.connect(process.env.LOCAL_MQTT_URL);
}

mqttClient.on('connect', () => {
  console.log(`Connected to ${mode} MQTT broker`);
  mqttClient.subscribe('esp32/status');
});

mqttClient.on('message', async (topic, message) => {
  try {
    const payload = JSON.parse(message.toString());
    console.log(`[MQTT IN] ${topic} -> ${message.toString()}`);

    if (topic === 'esp32/status') {
      console.log(`[SERVER] State updated from ESP -> armed=${payload.armed} volume=${payload.volume}`);

      // Insert event (ignore if foreign key missing)
      try {
        await pool.query(
          `INSERT INTO events (device_id, sensor_type, intruder_type, raw_payload) VALUES (?, ?, ?, ?)`,
          [1, 'esp32', 'none', JSON.stringify(payload)]
        );
      } catch (err) {
        console.warn('[DB] Event insert skipped:', err.code);
      }
    }
  } catch (err) {
    console.error('MQTT message error:', err);
  }
});
