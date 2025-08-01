/*# ========================================
# 4. BACKEND / SCRIPTS / INIT - DATABASE.JS
# ========================================*/
const fs = require('fs');
const path = require('path');
const { pool, query } = require('../config/database');

async function initializeDatabase() {
    try {
        console.log('🚀 Starting database initialization...');

        const sqlFilePath = path.join(__dirname, '../database/init.sql');

        if (!fs.existsSync(sqlFilePath)) {
            throw new Error(`SQL file not found: ${sqlFilePath}`);
        }

        const sqlContent = fs.readFileSync(sqlFilePath, 'utf8');
        console.log('📄 SQL file loaded successfully');

        console.log('⚡ Executing SQL script...');
        await query(sqlContent);

        console.log('✅ Database initialized successfully');

        const tablesResult = await query(`
      SELECT table_name 
      FROM information_schema.tables 
      WHERE table_schema = 'public' 
      ORDER BY table_name
    `);

        console.log('📊 Created tables:');
        tablesResult.rows.forEach(row => {
            console.log(`  - ${row.table_name}`);
        });

        const shopsCount = await query('SELECT COUNT(*) FROM shops');
        const barbersCount = await query('SELECT COUNT(*) FROM barbers');
        const servicesCount = await query('SELECT COUNT(*) FROM services');

        console.log('📈 Test data inserted:');
        console.log(`  - Shops: ${shopsCount.rows[0].count}`);
        console.log(`  - Barbers: ${barbersCount.rows[0].count}`);
        console.log(`  - Services: ${servicesCount.rows[0].count}`);

        console.log('🎉 Database initialization completed!');

    } catch (error) {
        console.error('❌ Database initialization failed:', error);
        process.exit(1);
    } finally {
        await pool.end();
        console.log('👋 Database connection closed');
    }
}

if (require.main === module) {
    initializeDatabase();
}

module.exports = { initializeDatabase };