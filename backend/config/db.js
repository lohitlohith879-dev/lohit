const mysql = require('mysql2/promise');
const dotenv = require('dotenv');
const path = require('path');

dotenv.config({ path: path.join(__dirname, '..', '.env') });

function parseMysqlUrl() {
  const rawUrl = process.env.MYSQL_URL || process.env.MYSQL_PUBLIC_URL || (
    process.env.DATABASE_URL && /^mysql2?:\/\//i.test(process.env.DATABASE_URL)
      ? process.env.DATABASE_URL
      : ''
  );

  if (!rawUrl) return {};

  try {
    const parsed = new URL(rawUrl);
    return {
      host: parsed.hostname || undefined,
      port: parsed.port ? parseInt(parsed.port, 10) : undefined,
      user: parsed.username ? decodeURIComponent(parsed.username) : undefined,
      password: parsed.password !== undefined ? decodeURIComponent(parsed.password) : undefined,
      database: parsed.pathname ? parsed.pathname.replace(/^\//, '') : undefined
    };
  } catch (err) {
    console.warn('⚠️  Invalid MySQL connection URL format:', err.message);
    return {};
  }
}

function getDbConfig() {
  const urlCfg = parseMysqlUrl();

  const host = process.env.DB_HOST || process.env.MYSQLHOST || urlCfg.host || 'localhost';
  const port = parseInt(process.env.DB_PORT || process.env.MYSQLPORT || urlCfg.port, 10) || 3306;
  const user = process.env.DB_USER || process.env.MYSQLUSER || urlCfg.user || 'root';
  const password =
    process.env.DB_PASSWORD !== undefined
      ? process.env.DB_PASSWORD
      : process.env.MYSQLPASSWORD !== undefined
        ? process.env.MYSQLPASSWORD
        : urlCfg.password !== undefined
          ? urlCfg.password
          : '';
  const database = process.env.DB_NAME || process.env.MYSQLDATABASE || urlCfg.database || 'snakky_db';

  const config = {
    host,
    port,
    user,
    password,
    database
  };

  if (process.env.DB_SSL === 'true') {
    config.ssl = {
      rejectUnauthorized: process.env.DB_SSL_REJECT_UNAUTHORIZED !== 'false'
    };
  }

  return config;
}

const dbConfig = getDbConfig();

if (
  process.env.NODE_ENV === 'production' &&
  !process.env.DB_HOST &&
  !process.env.MYSQLHOST &&
  !process.env.MYSQL_URL &&
  !process.env.MYSQL_PUBLIC_URL &&
  !(process.env.DATABASE_URL && /^mysql2?:\/\//i.test(process.env.DATABASE_URL))
) {
  console.warn('⚠️  Production MySQL host env vars (DB_HOST or MYSQLHOST) are not set; defaulting to localhost.');
}

const pool = mysql.createPool({
  ...dbConfig,
  waitForConnections: true,
  connectionLimit: parseInt(process.env.DB_POOL_LIMIT, 10) || 15,
  queueLimit: 0,
  enableKeepAlive: true,
  keepAliveInitialDelay: 10000,
  connectTimeout: 10000,
  decimalNumbers: true,
  multipleStatements: true,
  timezone: '+00:00'
});

pool.on('error', (err) => {
  console.error('❌ MySQL Pool Error:', err.code || err.message);
});

// Test connection helper
async function testConnection() {
  let connection;
  try {
    connection = await pool.getConnection();
    await connection.query('SELECT 1 AS ok');
    console.log(`✅ Connected to MySQL database [${dbConfig.database}] on ${dbConfig.host}:${dbConfig.port}`);
    return true;
  } catch (error) {
    console.error(`❌ MySQL Connection Error (${dbConfig.host}:${dbConfig.port}/${dbConfig.database}):`, error.message);
    return false;
  } finally {
    if (connection) connection.release();
  }
}

async function closePool() {
  try {
    await pool.end();
    console.log('🛑 MySQL connection pool closed cleanly.');
  } catch (error) {
    console.error('⚠️  Error closing MySQL pool:', error.message);
  }
}

module.exports = {
  pool,
  getDbConfig,
  testConnection,
  closePool
};
