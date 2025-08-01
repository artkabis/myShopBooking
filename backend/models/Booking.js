const express = require('express');
const router = express.Router();
const moment = require('moment');
const { query, dbUtils } = require('../config/database');

// Obtenir les créneaux disponibles
router.get('/availability', async (req, res) => {
    const { date, barberId, serviceId } = req.query;

    if (!date) {
        return res.status(400).json({ error: 'Date is required' });
    }

    try {
        const selectedDate = moment(date);
        const dayOfWeek = selectedDate.day();

        // Pas de réservation le dimanche
        if (dayOfWeek === 0) {
            return res.json({ slots: [] });
        }

        // Récupérer les informations du service pour la durée
        let serviceDuration = 30; // durée par défaut
        if (serviceId) {
            const service = await dbUtils.findById('services', serviceId);
            if (service) {
                serviceDuration = service.duration;
            }
        }

        // Génération des créneaux
        const slots = [];
        const startHour = 9;
        const endHour = dayOfWeek === 6 ? 18 : 19; // Samedi ferme plus tôt

        // Récupérer les réservations existantes pour ce jour et ce barbier
        let existingBookingsQuery = `
      SELECT booking_datetime, duration 
      FROM bookings 
      WHERE DATE(booking_datetime) = $1 
      AND status = 'confirmed'
    `;
        const queryParams = [selectedDate.format('YYYY-MM-DD')];

        if (barberId && barberId !== 'any') {
            existingBookingsQuery += ' AND barber_id = $2';
            queryParams.push(barberId);
        }

        const existingBookings = await query(existingBookingsQuery, queryParams);

        // Récupérer les créneaux bloqués
        let blockedSlotsQuery = `
      SELECT start_datetime, end_datetime 
      FROM blocked_slots 
      WHERE DATE(start_datetime) = $1
    `;
        const blockedParams = [selectedDate.format('YYYY-MM-DD')];

        if (barberId && barberId !== 'any') {
            blockedSlotsQuery += ' AND barber_id = $2';
            blockedParams.push(barberId);
        }

        const blockedSlots = await query(blockedSlotsQuery, blockedParams);

        for (let hour = startHour; hour < endHour; hour++) {
            for (let minute = 0; minute < 60; minute += 30) {
                // Pause déjeuner
                if (hour === 12 && minute === 0) continue;

                const timeSlot = `${hour.toString().padStart(2, '0')}:${minute.toString().padStart(2, '0')}`;
                const datetime = selectedDate.clone().hour(hour).minute(minute);

                // Vérifier si le créneau est déjà réservé
                const isBooked = existingBookings.rows.some(booking => {
                    const bookingStart = moment(booking.booking_datetime);
                    const bookingEnd = bookingStart.clone().add(booking.duration, 'minutes');
                    const slotEnd = datetime.clone().add(serviceDuration, 'minutes');

                    // Vérifier si les créneaux se chevauchent
                    return (datetime.isBefore(bookingEnd) && slotEnd.isAfter(bookingStart));
                });

                // Vérifier si le créneau est bloqué
                const isBlocked = blockedSlots.rows.some(slot => {
                    const blockStart = moment(slot.start_datetime);
                    const blockEnd = moment(slot.end_datetime);
                    const slotEnd = datetime.clone().add(serviceDuration, 'minutes');

                    return (datetime.isBefore(blockEnd) && slotEnd.isAfter(blockStart));
                });

                // Le créneau est disponible s'il n'est ni réservé ni bloqué
                const isAvailable = !isBooked && !isBlocked;

                slots.push({
                    time: timeSlot,
                    datetime: datetime.toISOString(),
                    available: isAvailable,
                    reason: isBooked ? 'booked' : isBlocked ? 'blocked' : null
                });
            }
        }

        res.json({ slots });

    } catch (error) {
        console.error('Error fetching availability:', error);
        res.status(500).json({ error: 'Failed to fetch availability' });
    }
});

// Créer une réservation
router.post('/', async (req, res) => {
    const {
        shopId,
        serviceId,
        barberId,
        datetime,
        customer,
        preferences
    } = req.body;

    // Validation
    if (!shopId || !serviceId || !datetime || !customer) {
        return res.status(400).json({
            error: 'Missing required fields',
            required: ['shopId', 'serviceId', 'datetime', 'customer']
        });
    }

    if (!customer.name || !customer.phone) {
        return res.status(400).json({
            error: 'Customer name and phone are required'
        });
    }

    try {
        // Recherche du service
        const service = await dbUtils.findById('services', serviceId);
        if (!service) {
            return res.status(400).json({ error: 'Service not found' });
        }

        // Recherche du barbier ou sélection automatique
        let selectedBarber;
        if (barberId && barberId !== 'any') {
            selectedBarber = await dbUtils.findById('barbers', barberId);
            if (!selectedBarber) {
                return res.status(400).json({ error: 'Barber not found' });
            }
        } else {
            // Sélectionner le premier barbier disponible
            const availableBarbers = await dbUtils.findAll('barbers', {
                shop_id: shopId,
                is_active: true
            });
            if (availableBarbers.length === 0) {
                return res.status(400).json({ error: 'No barbers available' });
            }
            selectedBarber = availableBarbers[0];
        }

        // Vérification de disponibilité
        const requestedTime = moment(datetime);
        const endTime = requestedTime.clone().add(service.duration, 'minutes');

        const conflictCheck = await query(`
      SELECT id FROM bookings 
      WHERE barber_id = $1 
      AND status = 'confirmed'
      AND (
        (booking_datetime < $3 AND booking_datetime + INTERVAL '1 minute' * duration > $2)
        OR 
        (booking_datetime < $4 AND booking_datetime + INTERVAL '1 minute' * duration > $3)
      )
    `, [selectedBarber.id, requestedTime.toISOString(), requestedTime.toISOString(), endTime.toISOString()]);

        if (conflictCheck.rows.length > 0) {
            return res.status(409).json({ error: 'Time slot not available' });
        }

        // Génération du code de confirmation
        const confirmationCode = Math.random().toString(36).substr(2, 8).toUpperCase();

        // Création de la réservation
        const bookingData = {
            shop_id: shopId,
            service_id: serviceId,
            barber_id: selectedBarber.id,
            customer_name: customer.name,
            customer_phone: customer.phone,
            customer_email: customer.email || null,
            booking_datetime: requestedTime.toISOString(),
            duration: service.duration,
            total_price: service.price,
            confirmation_code: confirmationCode,
            preferences: preferences ? JSON.stringify(preferences) : null,
            status: 'confirmed'
        };

        const booking = await dbUtils.create('bookings', bookingData);

        // Enrichir la réponse avec les détails
        const enrichedBooking = {
            ...booking,
            service: {
                id: service.id,
                name: service.name,
                duration: service.duration,
                price: service.price
            },
            barber: {
                id: selectedBarber.id,
                name: selectedBarber.name,
                specialty: selectedBarber.specialty
            }
        };

        // Simuler l'envoi de SMS/Email
        console.log(`📱 SMS envoyé à ${customer.phone}: Votre RDV est confirmé le ${requestedTime.format('DD/MM à HH:mm')} avec ${selectedBarber.name} - Code: ${confirmationCode}`);

        if (customer.email) {
            console.log(`📧 Email envoyé à ${customer.email} avec les détails de la réservation`);
        }

        res.status(201).json({
            success: true,
            booking: enrichedBooking,
            message: 'Réservation créée avec succès'
        });

    } catch (error) {
        console.error('Error creating booking:', error);
        res.status(500).json({ error: 'Failed to create booking' });
    }
});

// Obtenir une réservation
router.get('/:id', async (req, res) => {
    try {
        const bookingId = parseInt(req.params.id);

        if (isNaN(bookingId)) {
            return res.status(400).json({ error: 'Invalid booking ID' });
        }

        const result = await query(`
      SELECT 
        b.*,
        s.name as service_name,
        s.duration as service_duration,
        s.price as service_price,
        br.name as barber_name,
        br.specialty as barber_specialty
      FROM bookings b
      JOIN services s ON b.service_id = s.id
      JOIN barbers br ON b.barber_id = br.id
      WHERE b.id = $1
    `, [bookingId]);

        if (result.rows.length === 0) {
            return res.status(404).json({ error: 'Booking not found' });
        }

        const booking = result.rows[0];

        // Formatter la réponse
        const formattedBooking = {
            id: booking.id,
            shopId: booking.shop_id,
            datetime: booking.booking_datetime,
            status: booking.status,
            confirmationCode: booking.confirmation_code,
            totalPrice: booking.total_price,
            customer: {
                name: booking.customer_name,
                phone: booking.customer_phone,
                email: booking.customer_email
            },
            service: {
                id: booking.service_id,
                name: booking.service_name,
                duration: booking.service_duration,
                price: booking.service_price
            },
            barber: {
                id: booking.barber_id,
                name: booking.barber_name,
                specialty: booking.barber_specialty
            },
            preferences: booking.preferences ? JSON.parse(booking.preferences) : null,
            createdAt: booking.created_at
        };

        res.json(formattedBooking);

    } catch (error) {
        console.error('Error fetching booking:', error);
        res.status(500).json({ error: 'Failed to fetch booking' });
    }
});

// Annuler une réservation
router.delete('/:id', async (req, res) => {
    try {
        const bookingId = parseInt(req.params.id);

        if (isNaN(bookingId)) {
            return res.status(400).json({ error: 'Invalid booking ID' });
        }

        const booking = await query(`
      UPDATE bookings 
      SET status = 'cancelled', updated_at = CURRENT_TIMESTAMP 
      WHERE id = $1 AND status = 'confirmed'
      RETURNING *
    `, [bookingId]);

        if (booking.rows.length === 0) {
            return res.status(404).json({ error: 'Booking not found or already cancelled' });
        }

        const cancelledBooking = booking.rows[0];

        // Simuler l'envoi de notification d'annulation
        console.log(`📱 SMS d'annulation envoyé à ${cancelledBooking.customer_phone}`);

        res.json({
            success: true,
            message: 'Réservation annulée',
            booking: cancelledBooking
        });

    } catch (error) {
        console.error('Error cancelling booking:', error);
        res.status(500).json({ error: 'Failed to cancel booking' });
    }
});

// Lister toutes les réservations (admin)
router.get('/', async (req, res) => {
    try {
        const { date, barberId, status, shopId, limit = 50, offset = 0 } = req.query;

        let queryText = `
      SELECT 
        b.*,
        s.name as service_name,
        br.name as barber_name
      FROM bookings b
      JOIN services s ON b.service_id = s.id
      JOIN barbers br ON b.barber_id = br.id
      WHERE 1=1
    `;
        const params = [];
        let paramIndex = 1;

        if (shopId) {
            queryText += ` AND b.shop_id = $${paramIndex}`;
            params.push(shopId);
            paramIndex++;
        }

        if (date) {
            queryText += ` AND DATE(b.booking_datetime) = $${paramIndex}`;
            params.push(date);
            paramIndex++;
        }

        if (barberId) {
            queryText += ` AND b.barber_id = $${paramIndex}`;
            params.push(barberId);
            paramIndex++;
        }

        if (status) {
            queryText += ` AND b.status = $${paramIndex}`;
            params.push(status);
            paramIndex++;
        }

        queryText += ' ORDER BY b.booking_datetime DESC';
        queryText += ` LIMIT $${paramIndex} OFFSET $${paramIndex + 1}`;
        params.push(parseInt(limit), parseInt(offset));

        const result = await query(queryText, params);

        // Compter le total
        let countQuery = 'SELECT COUNT(*) FROM bookings b WHERE 1=1';
        const countParams = [];
        let countParamIndex = 1;

        if (shopId) {
            countQuery += ` AND b.shop_id = $${countParamIndex}`;
            countParams.push(shopId);
            countParamIndex++;
        }

        if (date) {
            countQuery += ` AND DATE(b.booking_datetime) = $${countParamIndex}`;
            countParams.push(date);
            countParamIndex++;
        }

        if (barberId) {
            countQuery += ` AND b.barber_id = $${countParamIndex}`;
            countParams.push(barberId);
            countParamIndex++;
        }

        if (status) {
            countQuery += ` AND b.status = $${countParamIndex}`;
            countParams.push(status);
            countParamIndex++;
        }

        const countResult = await query(countQuery, countParams);
        const total = parseInt(countResult.rows[0].count);

        res.json({
            bookings: result.rows,
            total: total,
            limit: parseInt(limit),
            offset: parseInt(offset)
        });

    } catch (error) {
        console.error('Error fetching bookings:', error);
        res.status(500).json({ error: 'Failed to fetch bookings' });
    }
});

module.exports = router;