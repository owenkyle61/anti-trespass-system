// seed_admin.js
const mysql = require('mysql2/promise');
const bcrypt = require('bcryptjs');
require('dotenv').config();

(async () => {
  const pool = mysql.createPool({
    host: process.env.DB_HOST || 'localhost',
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASS || '',
    database: process.env.DB_NAME || 'anti_trespassing',
    waitForConnections: true,
    connectionLimit: 5
  });

  const full_name = 'Kyle';
  const contact_info = '222005011@stu.ukzn.ac.za'; // you can put phone/email
  const password = 'Pleaseletmef1nish'; // CHANGE THIS before running
  const role = 'admin';

  const hash = await bcrypt.hash(password, 10);

  // check if an admin already exists
  const [rows] = await pool.query(
    'SELECT user_id FROM users WHERE role = "admin" LIMIT 1'
  );
  if (rows.length > 0) {
    console.log('Admin user already exists. Exiting.');
    process.exit(0);
  }

  await pool.query(
    'INSERT INTO users (full_name, role, contact_info, password_hash) VALUES (?, ?, ?, ?)',
    [full_name, role, contact_info, hash]
  );

  console.log('Admin user created successfully with role=admin');
  process.exit(0);
})();
