const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const path = require('path');
const { initDatabase } = require('./config/database');
require('dotenv').config();

const app = express();
const PORT = process.env.PORT || 3001;

app.use(helmet());
app.use(cors({
    origin: [
        'http://localhost:3000',
        'http://localhost:3001',
        'http://localhost:3003'
    ],
    credentials: true
}));

app.use(morgan('combined'));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

app.use('/sdk', express.static(path.join(__dirname, '../sdk')));

async function startServer() {
    try {
        const dbInitialized = await initDatabase();

        if (!dbInitialized) {
            console.error('❌ Failed to initialize database');
            process.exit(1);
        }

        app.use('/api/bookings', require('./routes/bookings'));

        app.get('/api/barbers', async (req, res) => {
            try {
                const { query } = require('./config/database');
                const { shopId } = req.query;

                let queryText = 'SELECT * FROM barbers WHERE is_active = true';
                const params = [];

                if (shopId) {
                    queryText += ' AND shop_id = $1';
                    params.push(shopId);
                }

                queryText += ' ORDER BY name';

                const result = await query(queryText, params);
                res.json({ barbers: result.rows });
            } catch (error) {
                console.error('Error fetching barbers:', error);
                res.status(500).json({ error: 'Failed to fetch barbers' });
            }
        });

        app.get('/api/services', async (req, res) => {
            try {
                const { query } = require('./config/database');
                const { shopId } = req.query;

                let queryText = 'SELECT * FROM services WHERE is_active = true';
                const params = [];

                if (shopId) {
                    queryText += ' AND shop_id = $1';
                    params.push(shopId);
                }

                queryText += ' ORDER BY name';

                const result = await query(queryText, params);
                res.json({ services: result.rows });
            } catch (error) {
                console.error('Error fetching services:', error);
                res.status(500).json({ error: 'Failed to fetch services' });
            }
        });

        app.get('/health', async (req, res) => {
            try {
                const { query } = require('./config/database');
                await query('SELECT 1');

                res.json({
                    status: 'OK',
                    timestamp: new Date().toISOString(),
                    version: '1.0.0',
                    database: 'Connected'
                });
            } catch (error) {
                res.status(503).json({
                    status: 'ERROR',
                    timestamp: new Date().toISOString(),
                    database: 'Disconnected',
                    error: error.message
                });
            }
        });

        app.use((err, req, res, next) => {
            console.error('🚨 Server error:', err.stack);
            res.status(err.status || 500).json({
                error: 'Something went wrong!',
                message: process.env.NODE_ENV === 'development' ? err.message : 'Internal server error'
            });
        });

        app.use('*', (req, res) => {
            res.status(404).json({ error: 'Route not found' });
        });

        const server = app.listen(PORT, () => {
            console.log(`🚀 Barber Booking API running on port ${PORT}`);
            console.log(`📊 Health check: http://localhost:${PORT}/health`);
            console.log(`🔧 SDK demo: http://localhost:${PORT}/sdk/index.html`);
        });

        const gracefulShutdown = () => {
            console.log('🛑 Received shutdown signal, closing server...');
            server.close(() => {
                console.log('👋 Server closed');
                process.exit(0);
            });
        };

        process.on('SIGTERM', gracefulShutdown);
        process.on('SIGINT', gracefulShutdown);

    } catch (error) {
        console.error('❌ Failed to start server:', error);
        process.exit(1);
    }
}

startServer();