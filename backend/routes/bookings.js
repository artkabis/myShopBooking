const express = require('express');
const router = express.Router();
const moment = require('moment');
const { query, dbUtils } = require('../config/database');

router.get('/availability', async (req, res) => {
    const { date, barberId, serviceId } = req.query;

    if (!date) {
        return res.status(400).json({ error: 'Date is required' });
    }

    try {
        const selectedDate = moment(date);
        const dayOfWeek = selectedDate.day();

        if (dayOfWeek === 0) {
            return res.json({ slots: [] });
        }

        let serviceDuration = 30;
        if (serviceId) {
            const service = await dbUtils.findById('services', serviceId);
            if (service) {
                serviceDuration = service.duration;
            }
        }

        const slots = [];
        const startHour = 9;
        const endHour = dayOfWeek === 6 ? 18 : 19;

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

        for (let hour = startHour; hour < endHour; hour++) {
            for (let minute = 0; minute < 60; minute += 30) {
                if (hour === 12 && minute === 0) continue;

                const timeSlot = `${hour.toString().padStart(2, '0')}:${minute.toString().padStart(2, '0')}`;
                const datetime = selectedDate.clone().hour(hour).minute(minute);

                const isBooked = existingBookings.rows.some(booking => {
                    const bookingStart = moment(booking.booking_datetime);
                    const bookingEnd = bookingStart.clone().add(booking.duration, 'minutes');
                    const slotEnd = datetime.clone().add(serviceDuration, 'minutes');

                    return (datetime.isBefore(bookingEnd) && slotEnd.isAfter(bookingStart));
                });

                const isAvailable = !isBooked;

                slots.push({
                    time: timeSlot,
                    datetime: datetime.toISOString(),
                    available: isAvailable
                });
            }
        }

        res.json({ slots });

    } catch (error) {
        console.error('Error fetching availability:', error);
        res.status(500).json({ error: 'Failed to fetch availability' });
    }
});

router.post('/', async (req, res) => {
    const {
        shopId,
        serviceId,
        barberId,
        datetime,
        customer,
        preferences
    } = req.body;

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
        const service = await dbUtils.findById('services', serviceId);
        if (!service) {
            return res.status(400).json({ error: 'Service not found' });
        }

        let selectedBarber;
        if (barberId && barberId !== 'any') {
            selectedBarber = await dbUtils.findById('barbers', barberId);
            if (!selectedBarber) {
                return res.status(400).json({ error: 'Barber not found' });
            }
        } else {
            const availableBarbers = await dbUtils.findAll('barbers', {
                shop_id: shopId,
                is_active: true
            });
            if (availableBarbers.length === 0) {
                return res.status(400).json({ error: 'No barbers available' });
            }
            selectedBarber = availableBarbers[0];
        }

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

        const confirmationCode = Math.random().toString(36).substr(2, 8).toUpperCase();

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

        console.log(`📱 SMS envoyé à ${customer.phone}: Votre RDV est confirmé le ${requestedTime.format('DD/MM à HH:mm')} avec ${selectedBarber.name} - Code: ${confirmationCode}`);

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

module.exports = router;