document.addEventListener('DOMContentLoaded', () => {

    // --- DOM ELEMENTS ---
    const calendarGrid = document.getElementById('calendar-grid');
    const currentMonthYear = document.getElementById('current-month-year');
    const prevMonthBtn = document.getElementById('prev-month-btn');
    const nextMonthBtn = document.getElementById('next-month-btn');
    const appointmentsList = document.getElementById('appointments-list');
    
    // Modal elements
    const modal = document.getElementById('booking-modal');
    const closeModalBtn = document.querySelector('.close-btn');
    const dayDetailsModal = document.getElementById('day-details-modal');
    const closeDayDetailsBtn = document.querySelector('.close-day-details-btn');
    const dayDetailsDate = document.getElementById('day-details-date');
    const dayAppointmentsList = document.getElementById('day-appointments-list');
    const bookThisDateBtn = document.getElementById('book-this-date-btn');
    const bookingForm = document.getElementById('booking-form');
    const selectedDateDisplay = document.getElementById('selected-date-display');
    const selectedDateInput = document.getElementById('selected-date-input');
    const roomSelect = document.getElementById('room-select');
    const startTimeInput = document.getElementById('start-time');
    const endTimeInput = document.getElementById('end-time');

    // --- STATE ---
    let currentDate = new Date();

    // --- CONFIGURATION ---
    const businessHours = {
        start: '09:00',
        end: '22:00'
    };

    // --- DATA HANDLING ---
    const getAppointments = () => JSON.parse(localStorage.getItem('appointments')) || [];
    const saveAppointments = (appointments) => localStorage.setItem('appointments', JSON.stringify(appointments));

    // Firestore support (fallback to localStorage when not configured)
    const isUsingFirestore = typeof window !== 'undefined' && !!window.db;
    const collectionName = (typeof window !== 'undefined' && window.APPOINTMENTS_COLLECTION) ? window.APPOINTMENTS_COLLECTION : 'appointment';
    const getMonthKey = (year, monthIndex) => `${year}-${String(monthIndex + 1).padStart(2, '0')}`;
    let monthAppointmentsCache = {};

    const fetchAppointmentsByMonth = async (year, monthIndex) => {
        const monthKey = getMonthKey(year, monthIndex);
        if (monthAppointmentsCache[monthKey]) return monthAppointmentsCache[monthKey];
        try {
            if (isUsingFirestore) {
                const startDate = `${year}-${String(monthIndex + 1).padStart(2, '0')}-01`;
                const endDay = new Date(year, monthIndex + 1, 0).getDate();
                const endDate = `${year}-${String(monthIndex + 1).padStart(2, '0')}-${String(endDay).padStart(2, '0')}`;
                const snapshot = await window.db
                    .collection(collectionName)
                    .where('date', '>=', startDate)
                    .where('date', '<=', endDate)
                    .get();
                const appts = snapshot.docs.map(d => ({ id: d.id, ...d.data() }));
                monthAppointmentsCache[monthKey] = appts;
                return appts;
            }
        } catch (err) {
            console.warn('Month fetch failed; using localStorage', { year, monthIndex, collectionName }, err);
        }
        const all = getAppointments();
        const appts = all.filter(a => {
            const [y, m] = a.date.split('-');
            return Number(y) === year && Number(m) === monthIndex + 1;
        });
        monthAppointmentsCache[monthKey] = appts;
        return appts;
    };

    const fetchAppointmentsByDate = async (dateStr) => {
        try {
            if (isUsingFirestore) {
                const snapshot = await window.db
                    .collection(collectionName)
                    .where('date', '==', dateStr)
                    .get();
                return snapshot.docs.map(d => ({ id: d.id, ...d.data() }));
            }
            return getAppointments().filter(a => a.date === dateStr);
        } catch (err) {
            console.warn('Date fetch failed; using localStorage', { dateStr, collectionName }, err);
            return getAppointments().filter(a => a.date === dateStr);
        }
    };

    const addAppointment = async (appointment) => {
        if (isUsingFirestore) {
            const { id: _omitId, ...appointmentData } = appointment;
            const docRef = await window.db.collection(collectionName).add(appointmentData);
            const [y, m] = appointment.date.split('-');
            monthAppointmentsCache[getMonthKey(Number(y), Number(m) - 1)] = null;
            return docRef.id;
        }
        const all = getAppointments();
        all.push(appointment);
        saveAppointments(all);
        return appointment.id;
    };

    // --- TIME FORMATTING ---
	const formatTime12Hour = (time24) => {
		const [hours, minutes] = time24.split(':');
		const hour = parseInt(hours);
		const ampm = hour >= 12 ? 'pm' : 'am';
		const hour12 = hour % 12 || 12;
		return `${hour12}:${minutes} ${ampm}`;
	};

    const formatTimeRange = (start, end) => {
        return `${formatTime12Hour(start)} - ${formatTime12Hour(end)}`;
    };

    // --- CALENDAR LOGIC ---
    const renderCalendar = async () => {
        calendarGrid.innerHTML = '';
        const year = currentDate.getFullYear();
        const month = currentDate.getMonth();
        const appointments = isUsingFirestore
            ? await fetchAppointmentsByMonth(year, month)
            : getAppointments();

        currentMonthYear.textContent = `${currentDate.toLocaleString('default', { month: 'long' })} ${year}`;

        const firstDayOfMonth = new Date(year, month, 1).getDay();
        const daysInMonth = new Date(year, month + 1, 0).getDate();

        // Add weekday names
        ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].forEach(day => {
            const dayEl = document.createElement('div');
            dayEl.classList.add('calendar-day', 'weekday-name');
            dayEl.textContent = day;
            calendarGrid.appendChild(dayEl);
        });

        // Add blank days for the start of the month
        for (let i = 0; i < firstDayOfMonth; i++) {
            const blankDay = document.createElement('div');
            blankDay.classList.add('calendar-day', 'other-month');
            calendarGrid.appendChild(blankDay);
        }

        // Add days of the month
        for (let day = 1; day <= daysInMonth; day++) {
            const dayEl = document.createElement('div');
            dayEl.classList.add('calendar-day');
            dayEl.textContent = day;
            const dateStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
            dayEl.dataset.date = dateStr;

            if (appointments.some(appt => appt.date === dateStr)) {
                dayEl.classList.add('has-appointments');
            }
            if (day === new Date().getDate() && month === new Date().getMonth() && year === new Date().getFullYear()) {
                dayEl.classList.add('today');
            }

            dayEl.addEventListener('click', () => openDayDetailsModal(dateStr));
            calendarGrid.appendChild(dayEl);
        }
    };

    // --- MODAL LOGIC ---
    const openBookingModal = (date) => {
        modal.style.display = 'block';
        selectedDateDisplay.textContent = date;
        selectedDateInput.value = date;
        // Clear previous time inputs
        startTimeInput.value = '';
        endTimeInput.value = '';
    };

    const openDayDetailsModal = async (date) => {
        if (!dayDetailsModal) return openBookingModal(date);
        dayDetailsModal.style.display = 'block';
        if (dayDetailsDate) dayDetailsDate.textContent = date;
        if (dayAppointmentsList) dayAppointmentsList.innerHTML = '';
        const appointments = await fetchAppointmentsByDate(date);
        if (appointments.length === 0) {
            if (dayAppointmentsList) dayAppointmentsList.innerHTML = '<p>No appointments on this day.</p>';
        } else {
            appointments
                .sort((a,b) => {
                    const aStart = a.start || (a.time ? a.time.split(' - ')[0] : '00:00');
                    const bStart = b.start || (b.time ? b.time.split(' - ')[0] : '00:00');
                    return aStart.localeCompare(bStart);
                })
                .forEach(appt => {
                    const item = document.createElement('div');
                    item.classList.add('appointment-item');
                    const displayTime = appt.time || (appt.start && appt.end ? formatTimeRange(appt.start, appt.end) : '');
                    item.innerHTML = `<p><strong>${displayTime}</strong> — ${appt.name} (${appt.room})</p>`;
                    if (dayAppointmentsList) dayAppointmentsList.appendChild(item);
                });
        }
        if (bookThisDateBtn) {
            bookThisDateBtn.onclick = () => {
                dayDetailsModal.style.display = 'none';
                openBookingModal(date);
            };
        }
    };

    const closeBookingModal = () => {
        modal.style.display = 'none';
        bookingForm.reset();
    };

    // --- UI RENDERING ---
    const renderTimeSlots = () => {
        // This function is no longer needed as time slots are handled by inputs
    };
    
    const renderAppointmentsList = () => {
        if (!appointmentsList) return;
        appointmentsList.innerHTML = '';
    };

    // --- EVENT LISTENERS ---
    prevMonthBtn.addEventListener('click', () => {
        currentDate.setMonth(currentDate.getMonth() - 1);
        renderCalendar();
    });

    nextMonthBtn.addEventListener('click', () => {
        currentDate.setMonth(currentDate.getMonth() + 1);
        renderCalendar();
    });

    closeModalBtn.addEventListener('click', closeBookingModal);
    window.addEventListener('click', (e) => {
        if (e.target == modal) closeBookingModal();
        if (e.target == dayDetailsModal) dayDetailsModal.style.display = 'none';
    });

    if (closeDayDetailsBtn) {
        closeDayDetailsBtn.addEventListener('click', () => {
            dayDetailsModal.style.display = 'none';
        });
    }
    
    // Room selection no longer needs to trigger time slot rendering

    // Auto-set end time to 1 hour after start time
    startTimeInput.addEventListener('change', () => {
        if (startTimeInput.value) {
            const startTime = new Date(`2000-01-01T${startTimeInput.value}`);
            const endTime = new Date(startTime.getTime() + 60 * 60 * 1000); // Add 1 hour
            const endTimeString = endTime.toTimeString().slice(0, 5);
            
            // Only set if it's within business hours
            if (endTimeString <= businessHours.end) {
                endTimeInput.value = endTimeString;
            }
        }
    });

    bookingForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        e.stopPropagation();
        const name = document.getElementById('employee-name').value.trim();
        const start = startTimeInput.value.trim();
        const end = endTimeInput.value.trim();

        if (!name || !start || !end) {
            alert('Please fill in your name and select both start and end times.');
            return;
        }

        // Validate time range
        if (start >= end) {
            alert('End time must be after start time.');
            return;
        }

        // Validate business hours
        if (start < businessHours.start || end > businessHours.end) {
            alert(`Please select times within business hours (${businessHours.start} - ${businessHours.end}).`);
            return;
        }

        // Check for conflicts with existing appointments
        const selectedDate = selectedDateInput.value;
        const appointments = await fetchAppointmentsByDate(selectedDate);
        const selectedRoom = roomSelect.value;
        
        const hasConflict = Array.isArray(appointments) && appointments.some(appt => {
            if (appt.date === selectedDate && appt.room === selectedRoom) {
                // Prefer explicit 24h fields, fallback to parsing formatted "time"
                let existingStart24 = appt.start;
                let existingEnd24 = appt.end;
                if (!existingStart24 || !existingEnd24) {
                    const [existingStart, existingEnd] = (appt.time || '').split(' - ');
                    const convert12To24 = (time12) => {
                        const [time, ampmRaw] = (time12 || '').split(' ');
                        const [hours, minutes] = (time || '').split(':');
                        let hour = parseInt(hours || '0');
                        const ampm = (ampmRaw || '').toLowerCase();
                        if (ampm === 'pm' && hour !== 12) hour += 12;
                        if (ampm === 'am' && hour === 12) hour = 0;
                        return `${hour.toString().padStart(2, '0')}:${(minutes || '00')}`;
                    };
                    existingStart24 = existingStart ? convert12To24(existingStart) : '';
                    existingEnd24 = existingEnd ? convert12To24(existingEnd) : '';
                }
                return (start < existingEnd24 && end > existingStart24);
            }
            return false;
        });

        if (hasConflict) {
            alert('This time slot conflicts with an existing appointment. Please choose a different time.');
            return;
        }

        const newAppointment = {
            id: Date.now(),
            name: name,
            room: roomSelect.value,
            date: selectedDateInput.value,
            start: start,
            end: end,
            time: formatTimeRange(start, end),
        };

        await addAppointment(newAppointment);
        
        closeBookingModal();
        renderCalendar();
        renderAppointmentsList();

        alert('Appointment booked successfully!');
    });

    // --- INITIALIZATION ---
    renderCalendar();
    renderAppointmentsList();

    // --- QR CODE GENERATION ---
    if (document.getElementById('qrcode')) {
        new QRCode(document.getElementById('qrcode'), {
            text: window.location.href,
            width: 128,
            height: 128,
        });
    }
}); 