// db.js
const mysql = require('mysql2/promise');
require('dotenv').config();

const mode = process.env.MODE || 'local';

let pool;
if (mode === 'cloud') {
  console.log('🌐 Using PlanetScale (Cloud) database...');
  pool = mysql.createPool({
    host: process.env.CLOUD_DB_HOST,
    user: process.env.CLOUD_DB_USER,
    password: process.env.CLOUD_DB_PASSWORD,
    database: process.env.CLOUD_DB_NAME,
    ssl: { rejectUnauthorized: true }
  });
} else {
  console.log('💻 Using local MySQL database...');
  pool = mysql.createPool({
    host: process.env.LOCAL_DB_HOST,
    user: process.env.LOCAL_DB_USER,
    password: process.env.LOCAL_DB_PASSWORD,
    database: process.env.LOCAL_DB_NAME
  });
}

module.exports = { pool };
