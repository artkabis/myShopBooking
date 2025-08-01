-- backend/database/init.sql
-- Initialisation de la base de données pour le système de réservation barbier

-- Table des salons de coiffure
CREATE TABLE IF NOT EXISTS shops (
    id VARCHAR(50) PRIMARY KEY,
    name VARCHAR(100) NOT NULL,
    address TEXT,
    phone VARCHAR(20),
    email VARCHAR(100),
    opening_hours JSONB,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Table des barbiers
CREATE TABLE IF NOT EXISTS barbers (
    id VARCHAR(50) PRIMARY KEY,
    shop_id VARCHAR(50) REFERENCES shops(id),
    name VARCHAR(100) NOT NULL,
    specialty VARCHAR(200),
    experience_years INTEGER,
    rating DECIMAL(2,1) DEFAULT 4.5,
    avatar_url TEXT,
    is_active BOOLEAN DEFAULT true,
    working_hours JSONB,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Table des services
CREATE TABLE IF NOT EXISTS services (
    id VARCHAR(50) PRIMARY KEY,
    shop_id VARCHAR(50) REFERENCES shops(id),
    name VARCHAR(100) NOT NULL,
    description TEXT,
    duration INTEGER NOT NULL, -- en minutes
    price DECIMAL(10,2) NOT NULL,
    category VARCHAR(50),
    is_active BOOLEAN DEFAULT true,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Table des réservations
CREATE TABLE IF NOT EXISTS bookings (
    id SERIAL PRIMARY KEY,
    shop_id VARCHAR(50) REFERENCES shops(id),
    service_id VARCHAR(50) REFERENCES services(id),
    barber_id VARCHAR(50) REFERENCES barbers(id),
    customer_name VARCHAR(100) NOT NULL,
    customer_phone VARCHAR(20) NOT NULL,
    customer_email VARCHAR(100),
    booking_datetime TIMESTAMP NOT NULL,
    duration INTEGER NOT NULL,
    total_price DECIMAL(10,2) NOT NULL,
    status VARCHAR(20) DEFAULT 'confirmed', -- confirmed, cancelled, completed, no_show
    confirmation_code VARCHAR(10) UNIQUE,
    preferences JSONB,
    notes TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Table des créneaux bloqués (congés, pauses, etc.)
CREATE TABLE IF NOT EXISTS blocked_slots (
    id SERIAL PRIMARY KEY,
    barber_id VARCHAR(50) REFERENCES barbers(id),
    start_datetime TIMESTAMP NOT NULL,
    end_datetime TIMESTAMP NOT NULL,
    reason VARCHAR(200),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Index pour les performances
CREATE INDEX IF NOT EXISTS idx_bookings_datetime ON bookings(booking_datetime);
CREATE INDEX IF NOT EXISTS idx_bookings_barber ON bookings(barber_id);
CREATE INDEX IF NOT EXISTS idx_bookings_status ON bookings(status);
CREATE INDEX IF NOT EXISTS idx_blocked_slots_barber ON blocked_slots(barber_id);
CREATE INDEX IF NOT EXISTS idx_blocked_slots_datetime ON blocked_slots(start_datetime, end_datetime);

-- Données de test
INSERT INTO shops (id, name, address, phone, email, opening_hours) VALUES 
('demo_barbershop_123', 'Classic Barber Shop', '123 Rue de la Coiffure, Paris', '+33123456789', 'contact@classicbarber.com', 
 '{"monday": {"open": "09:00", "close": "19:00"}, "tuesday": {"open": "09:00", "close": "19:00"}, "wednesday": {"open": "09:00", "close": "19:00"}, "thursday": {"open": "09:00", "close": "20:00"}, "friday": {"open": "09:00", "close": "20:00"}, "saturday": {"open": "08:00", "close": "18:00"}, "sunday": {"closed": true}}')
ON CONFLICT (id) DO NOTHING;

INSERT INTO barbers (id, shop_id, name, specialty, experience_years, rating) VALUES 
('john', 'demo_barbershop_123', 'John Smith', 'Coupes modernes', 8, 4.9),
('mike', 'demo_barbershop_123', 'Mike Johnson', 'Barbe et styling', 5, 4.8),
('alex', 'demo_barbershop_123', 'Alex Brown', 'Coupes classiques', 12, 4.7)
ON CONFLICT (id) DO NOTHING;

INSERT INTO services (id, shop_id, name, description, duration, price, category) VALUES 
('haircut', 'demo_barbershop_123', 'Coupe de cheveux', 'Coupe classique ou moderne', 45, 25.00, 'coiffure'),
('beard', 'demo_barbershop_123', 'Taille de barbe', 'Taille et mise en forme', 30, 15.00, 'barbe'),
('styling', 'demo_barbershop_123', 'Coiffage/Styling', 'Coiffage et finition', 20, 12.00, 'styling'),
('combo', 'demo_barbershop_123', 'Coupe + Barbe', 'Service complet', 60, 35.00, 'combo'),
('premium', 'demo_barbershop_123', 'Service Premium', 'Coupe + Barbe + Soin', 90, 50.00, 'premium')
ON CONFLICT (id) DO NOTHING;