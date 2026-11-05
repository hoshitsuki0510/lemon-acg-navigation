import fs from 'fs/promises';
import path from 'path';
import mysql from 'mysql2/promise';
import { fileURLToPath } from 'url';

const DB_HOST = process.env.DB_HOST || 'localhost';
const DB_PORT = Number(process.env.DB_PORT || 3306);
const DB_USER = process.env.DB_USER || 'root';
const DB_PASSWORD = process.env.DB_PASSWORD;
const DB_DATABASE = process.env.DB_DATABASE;

if (!DB_DATABASE) {
  throw new Error('环境变量 DB_DATABASE 未设置，无法初始化数据库');
}

const baseConfig = {
  host: DB_HOST,
  port: DB_PORT,
  user: DB_USER,
  password: DB_PASSWORD
};

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const sqlDir = path.resolve(__dirname, '../sql');
const schemaPath = path.join(sqlDir, 'schema.sql');
const seedPath = path.join(sqlDir, 'seed.sql');

function sanitizeSql(sql) {
  return sql
    .split('\n')
    .map((line) => {
      const trimmed = line.trim();
      if (trimmed.startsWith('--') || trimmed.startsWith('#')) {
        return '';
      }
      return line;
    })
    .join('\n');
}

function splitStatements(sql) {
  return sanitizeSql(sql)
    .split(';')
    .map((statement) => statement.trim())
    .filter((statement) => statement.length > 0);
}

async function runSqlFile(connection, filePath) {
  try {
    await fs.access(filePath);
  } catch {
    return;
  }

  const sqlContent = await fs.readFile(filePath, 'utf8');
  const statements = splitStatements(sqlContent);

  for (const statement of statements) {
    // eslint-disable-next-line no-await-in-loop
    await connection.query(statement);
  }
}

async function ensureDatabase() {
  const connection = await mysql.createConnection(baseConfig);
  try {
    await connection.query(
      `CREATE DATABASE IF NOT EXISTS \`${DB_DATABASE}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`
    );
  } finally {
    await connection.end();
  }
}

async function applySchemaAndSeed() {
  await ensureDatabase();

  const connection = await mysql.createConnection({
    ...baseConfig,
    database: DB_DATABASE
  });

  try {
    await runSqlFile(connection, schemaPath);

    const [rows] = await connection.query('SELECT COUNT(*) AS count FROM sites');
    if (rows[0]?.count === 0) {
      await runSqlFile(connection, seedPath);
    }
  } finally {
    await connection.end();
  }
}

await applySchemaAndSeed();

const pool = mysql.createPool({
  ...baseConfig,
  database: DB_DATABASE,
  connectionLimit: 10,
  waitForConnections: true,
  charset: 'utf8mb4'
});

export async function query(sql, params = []) {
  const [rows] = await pool.execute(sql, params);
  return rows;
}

export async function getConnection() {
  return pool.getConnection();
}

export default pool;
