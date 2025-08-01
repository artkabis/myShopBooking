/*
# ========================================
# 2. BACKEND / CONFIG / DATABASE.JS
# ========================================
*/
const { Pool } = require('pg');
require('dotenv').config();

const pool = new Pool({
    host: process.env.DB_HOST || 'localhost',
    port: process.env.DB_PORT || 5432,
    database: process.env.DB_NAME || 'barber_booking',
    user: process.env.DB_USER || 'barber',
    password: process.env.DB_PASSWORD || 'barbersecret',
    max: 20,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 2000,
});

pool.on('connect', () => {
    console.log('✅ Connected to PostgreSQL database');
});

pool.on('error', (err) => {
    console.error('❌ PostgreSQL connection error:', err);
    process.exit(-1);
});

const query = async (text, params) => {
    const start = Date.now();
    try {
        const res = await pool.query(text, params);
        const duration = Date.now() - start;
        console.log('📊 Query executed', { text: text.substring(0, 50) + '...', duration, rows: res.rowCount });
        return res;
    } catch (err) {
        const duration = Date.now() - start;
        console.error('❌ Query error', { text, duration, error: err.message });
        throw err;
    }
};

const initDatabase = async () => {
    try {
        console.log('🚀 Initializing database...');
        await query('SELECT NOW()');
        console.log('✅ Database connection successful');

        const tables = await query(`
      SELECT table_name 
      FROM information_schema.tables 
      WHERE table_schema = 'public' 
      AND table_name IN ('shops', 'barbers', 'services', 'bookings')
    `);

        if (tables.rows.length < 4) {
            console.log('⚠️  Some tables missing. Run initialization script.');
        } else {
            console.log('✅ All database tables present');
        }

        return true;
    } catch (error) {
        console.error('❌ Database initialization failed:', error);
        return false;
    }
};

const dbUtils = {
    findById: async (table, id) => {
        const result = await query(`SELECT * FROM ${table} WHERE id = $1`, [id]);
        return result.rows[0] || null;
    },

    findAll: async (table, conditions = {}, orderBy = 'created_at DESC') => {
        let queryText = `SELECT * FROM ${table}`;
        const values = [];

        if (Object.keys(conditions).length > 0) {
            const whereClause = Object.keys(conditions).map((key, index) => {
                values.push(conditions[key]);
                return `${key} = $${index + 1}`;
            }).join(' AND ');
            queryText += ` WHERE ${whereClause}`;
        }

        queryText += ` ORDER BY ${orderBy}`;

        const result = await query(queryText, values);
        return result.rows;
    },

    create: async (table, data) => {
        const keys = Object.keys(data);
        const values = Object.values(data);
        const placeholders = keys.map((_, index) => `$${index + 1}`).join(', ');

        const queryText = `
      INSERT INTO ${table} (${keys.join(', ')}) 
      VALUES (${placeholders}) 
      RETURNING *
    `;

        const result = await query(queryText, values);
        return result.rows[0];
    }
};

module.exports = {
    pool,
    query,
    initDatabase,
    dbUtils
};