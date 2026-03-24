import { useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useBooking } from '../../context/BookingContext';
import { useAuth } from '../../context/AuthContext';
import { createBooking } from '../../services/bookingService';
import { createPaymentOrder, verifyPayment } from '../../services/paymentService';
import { formatPrice, formatDate, formatTime } from '../../utils/formatters';
import styles from './Booking.module.css';

function Booking() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { bookingData, clearBooking, setPlayerCount } = useBooking();
  const [notes, setNotes] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(null); // { bookingCode, amount, turfName }

  if (!user) {
    navigate('/login');
    return null;
  }

  if (!bookingData.turf || bookingData.selectedSlots.length === 0) {
    return (
      <div className="container" style={{ padding: '80px 0', textAlign: 'center' }}>
        <h2>No booking data</h2>
        <p style={{ color: 'var(--color-text-secondary)', marginTop: 8 }}>Please select a turf and time slots first.</p>
        <button onClick={() => navigate('/search')} className={styles.backBtn} style={{ marginTop: 24 }}>Browse Turfs</button>
      </div>
    );
  }

  // ── Success Screen ──────────────────────────────────────────────
  if (success) {
    return (
      <div className="container" style={{ padding: '80px 0', textAlign: 'center' }}>
        <div style={{ maxWidth: 480, margin: '0 auto', background: 'var(--color-card)', borderRadius: 20, padding: '48px 36px', boxShadow: '0 8px 40px rgba(0,0,0,0.12)' }}>
          <div style={{ fontSize: 64, marginBottom: 16 }}>🎉</div>
          <h2 style={{ color: 'var(--color-primary)', marginBottom: 8 }}>Booking Confirmed!</h2>
          <p style={{ color: 'var(--color-text-secondary)', marginBottom: 24 }}>
            A confirmation email has been sent to <strong>{user.email}</strong>
          </p>
          <div style={{ background: 'var(--color-background)', borderRadius: 12, padding: '20px 24px', marginBottom: 24 }}>
            <p style={{ fontSize: 13, color: 'var(--color-text-secondary)', marginBottom: 6 }}>Your Booking Code</p>
            <p style={{ fontSize: 28, fontWeight: 800, letterSpacing: 4, color: 'var(--color-primary)', fontFamily: 'monospace' }}>{success.bookingCode}</p>
            <p style={{ fontSize: 13, color: 'var(--color-text-secondary)', marginTop: 6 }}>Show this at the entrance</p>
          </div>
          <p style={{ fontWeight: 600, fontSize: 18, marginBottom: 24 }}>
            {success.turfName} — {formatPrice(success.amount)} paid ✅
          </p>
          <button className={styles.payBtn} onClick={() => navigate('/dashboard')}>
            Go to My Bookings
          </button>
        </div>
      </div>
    );
  }

  // ── Payment Handler ─────────────────────────────────────────────
  const handlePayment = async () => {
    setLoading(true);
    setError('');
    try {
      // Step 1: Create booking in DB
      const { data: bookingRes } = await createBooking({
        turfId: id,
        date: bookingData.date,
        timeSlots: bookingData.selectedSlots,
        playerCount: bookingData.playerCount,
        notes,
      });

      // Step 2: Create Razorpay order via backend
      const { data: orderRes } = await createPaymentOrder(bookingRes.booking._id);

      if (!window.Razorpay) {
        setError('Payment gateway failed to load. Please refresh the page and try again.');
        setLoading(false);
        return;
      }

      // Step 3: Open Razorpay checkout modal
      const options = {
        key: orderRes.key,
        amount: orderRes.order.amount,
        currency: orderRes.order.currency,
        name: 'TurfBook',
        description: `Booking at ${bookingData.turf.name}`,
        order_id: orderRes.order.id,
        handler: async (response) => {
          try {
            // Step 4: Verify on backend → emails are sent here automatically
            await verifyPayment({
              razorpay_order_id: response.razorpay_order_id,
              razorpay_payment_id: response.razorpay_payment_id,
              razorpay_signature: response.razorpay_signature,
            });

            clearBooking();

            // Show success card with booking code
            const bookingCode = `TRF-${bookingRes.booking._id.substring(0, 5).toUpperCase()}`;
            setSuccess({
              bookingCode,
              amount: bookingData.totalAmount,
              turfName: bookingData.turf.name,
            });
          } catch {
            setError('Payment verification failed. Please contact support with your payment ID: ' + response.razorpay_payment_id);
          }
        },
        modal: {
          ondismiss: () => {
            setLoading(false);
            setError('Payment was cancelled. You can try again.');
          },
        },
        prefill: { name: user.name, email: user.email, contact: user.phone || '' },
        theme: { color: '#00d4aa' },
      };

      const rzp = new window.Razorpay(options);
      rzp.on('payment.failed', (response) => {
        setError(`Payment failed: ${response.error.description}`);
        setLoading(false);
      });
      rzp.open();
    } catch (err) {
      setError(err.response?.data?.message || 'Booking failed. Please try again.');
      setLoading(false);
    }
  };

  // ── UI ──────────────────────────────────────────────────────────
  return (
    <div className={`container ${styles.page}`}>
      <h1 className={styles.title}>Confirm Your Booking</h1>

      <div className={styles.layout}>
        <div className={styles.details}>
          <div className={styles.card}>
            <h3>Turf Details</h3>
            <p className={styles.turfName}>{bookingData.turf.name}</p>
            <p className={styles.turfAddr}>📍 {bookingData.turf.address?.city}, {bookingData.turf.address?.state}</p>
          </div>

          <div className={styles.card}>
            <h3>Booking Details</h3>
            <div className={styles.row}>
              <span>Date</span>
              <span>{formatDate(bookingData.date)}</span>
            </div>
            <div className={styles.row}>
              <span>Time Slots</span>
              <div className={styles.slotList}>
                {bookingData.selectedSlots.map((s) => (
                  <span key={s.start} className={styles.slotChip}>
                    {formatTime(s.start)} – {formatTime(s.end)}
                  </span>
                ))}
              </div>
            </div>
          </div>

          <div className={styles.card}>
            <h3>Player Details</h3>
            <div className={styles.playerRow}>
              <label>Number of Players</label>
              <input
                type="number"
                min="1"
                max="30"
                value={bookingData.playerCount}
                onChange={(e) => setPlayerCount(Number(e.target.value))}
                className={styles.playerInput}
              />
            </div>
            <div className={styles.noteField}>
              <label>Special Requests (Optional)</label>
              <textarea
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Any special requirements..."
                className={styles.textarea}
                rows={3}
              />
            </div>
          </div>
        </div>

        <div className={styles.summaryCard}>
          <h3>Payment Summary</h3>
          <div className={styles.row}>
            <span>Price per hour</span>
            <span>{formatPrice(bookingData.turf.pricePerHour)}</span>
          </div>
          <div className={styles.row}>
            <span>Hours</span>
            <span>× {bookingData.selectedSlots.length}</span>
          </div>
          <div className={`${styles.row} ${styles.totalRow}`}>
            <strong>Total Amount</strong>
            <strong className={styles.totalAmount}>{formatPrice(bookingData.totalAmount)}</strong>
          </div>

          {error && <p className={styles.error}>{error}</p>}

          <button className={styles.payBtn} onClick={handlePayment} disabled={loading} id="pay-btn">
            {loading ? 'Processing...' : `Pay ${formatPrice(bookingData.totalAmount)}`}
          </button>
          <p className={styles.secure}>🔒 Secured by Razorpay</p>
        </div>
      </div>
    </div>
  );
}

export default Booking;
