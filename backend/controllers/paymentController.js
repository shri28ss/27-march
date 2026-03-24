const crypto = require('crypto');
const defaultRazorpay = require('../config/razorpay');
const Razorpay = require('razorpay');
const Payment = require('../models/Payment');
const Booking = require('../models/Booking');
const User = require('../models/User');
const sendEmail = require('../utils/sendEmail');
const { asyncHandler } = require('../utils/helpers');

// @desc    Create Razorpay order
// @route   POST /api/payments/create-order
exports.createOrder = asyncHandler(async (req, res) => {
  const { bookingId } = req.body;

  const booking = await Booking.findById(bookingId).populate('turf', 'name razorpayKeyId razorpayKeySecret');
  if (!booking) {
    return res.status(404).json({ success: false, message: 'Booking not found' });
  }

  if (booking.user.toString() !== req.user._id.toString()) {
    return res.status(403).json({ success: false, message: 'Not authorized' });
  }

  const options = {
    amount: booking.totalAmount * 100, // Razorpay expects amount in paise
    currency: 'INR',
    receipt: `booking_${booking._id}`,
    notes: {
      bookingId: booking._id.toString(),
      turfName: booking.turf.name,
    },
  };

  const instance = (booking.turf.razorpayKeyId && booking.turf.razorpayKeySecret)
    ? new Razorpay({ key_id: booking.turf.razorpayKeyId, key_secret: booking.turf.razorpayKeySecret })
    : defaultRazorpay;

  if (!instance) {
    return res.status(400).json({ success: false, message: 'Razorpay keys not configured for this turf or globally.' });
  }

  const order = await instance.orders.create(options);

  const payment = await Payment.create({
    booking: booking._id,
    user: req.user._id,
    razorpayOrderId: order.id,
    amount: booking.totalAmount,
  });

  booking.paymentId = payment._id;
  await booking.save();

  res.json({
    success: true,
    order: {
      id: order.id,
      amount: order.amount,
      currency: order.currency,
    },
    key: booking.turf.razorpayKeyId || process.env.RAZORPAY_KEY_ID,
  });
});

// @desc    Verify payment signature
// @route   POST /api/payments/verify
exports.verifyPayment = asyncHandler(async (req, res) => {
  const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = req.body;

  // Fetch payment early to get turf's custom secret
  const payment = await Payment.findOne({ razorpayOrderId: razorpay_order_id }).populate({
    path: 'booking',
    populate: { path: 'turf', select: 'ownerEmail ownerPhone name razorpayKeySecret' }
  });

  if (!payment) {
    return res.status(404).json({ success: false, message: 'Payment not found' });
  }

  const secret = payment.booking.turf.razorpayKeySecret || process.env.RAZORPAY_KEY_SECRET;

  // Verify signature
  const body = razorpay_order_id + '|' + razorpay_payment_id;
  const expectedSignature = crypto
    .createHmac('sha256', secret)
    .update(body)
    .digest('hex');

  if (expectedSignature !== razorpay_signature) {
    return res.status(400).json({ success: false, message: 'Payment verification failed' });
  }

  // Update payment record
  payment.razorpayPaymentId = razorpay_payment_id;
  payment.razorpaySignature = razorpay_signature;
  payment.status = 'paid';
  await payment.save();

  // Update booking status
  await Booking.findByIdAndUpdate(payment.booking._id, { status: 'confirmed' });

  // Find user details
  const user = await User.findById(payment.user);

  // Create booking code and timing info
  const bookingCode = `TRF-${payment.booking._id.toString().substring(0, 5).toUpperCase()}`;
  const dateOptions = { weekday: 'long', year: 'numeric', month: 'short', day: 'numeric' };
  const formattedDate = new Date(payment.booking.date).toLocaleDateString('en-IN', dateOptions);
  const timings = payment.booking.timeSlots.map(t => `${t.start} to ${t.end}`).join(', ');

  // 1. Email to the User (HTML)
  await sendEmail({
    to: user.email,
    subject: `✅ TurfBook – Booking Confirmed at ${payment.booking.turf.name}`,
    html: `
      <div style="font-family: Inter, Arial, sans-serif; max-width: 560px; margin: 0 auto; background: #f4f6fb; padding: 32px 16px;">
        <div style="background: #ffffff; border-radius: 16px; overflow: hidden; box-shadow: 0 4px 24px rgba(0,0,0,0.08);">
          <div style="background: linear-gradient(135deg, #00d4aa 0%, #00a884 100%); padding: 32px; text-align: center;">
            <h1 style="color: #fff; margin: 0; font-size: 26px; font-weight: 800;">🏟️ TurfBook</h1>
            <p style="color: rgba(255,255,255,0.88); margin: 8px 0 0; font-size: 15px;">Your booking is confirmed!</p>
          </div>
          <div style="padding: 32px;">
            <p style="font-size: 16px; color: #333; margin-bottom: 24px;">Hi <strong>${user.name}</strong> 👋,</p>
            <p style="font-size: 15px; color: #555;">Your payment of <strong style="color: #00a884;">₹${payment.amount}</strong> was successful. Here are your booking details:</p>

            <div style="background: #f0fdf9; border: 1.5px solid #00d4aa; border-radius: 12px; padding: 20px 24px; margin: 24px 0;">
              <p style="margin: 0 0 6px; font-size: 12px; color: #888; letter-spacing: 1px; text-transform: uppercase;">Your Booking Code</p>
              <p style="margin: 0; font-size: 30px; font-weight: 800; letter-spacing: 5px; color: #00a884; font-family: monospace;">${bookingCode}</p>
              <p style="margin: 6px 0 0; font-size: 12px; color: #888;">Show this code at the entrance</p>
            </div>

            <table style="width: 100%; border-collapse: collapse; font-size: 14px; color: #444;">
              <tr style="border-bottom: 1px solid #eee;"><td style="padding: 10px 0; color: #888;">Turf</td><td style="padding: 10px 0; font-weight: 600; text-align: right;">${payment.booking.turf.name}</td></tr>
              <tr style="border-bottom: 1px solid #eee;"><td style="padding: 10px 0; color: #888;">Date</td><td style="padding: 10px 0; font-weight: 600; text-align: right;">${formattedDate}</td></tr>
              <tr style="border-bottom: 1px solid #eee;"><td style="padding: 10px 0; color: #888;">Time</td><td style="padding: 10px 0; font-weight: 600; text-align: right;">${timings}</td></tr>
              <tr><td style="padding: 10px 0; color: #888;">Amount Paid</td><td style="padding: 10px 0; font-weight: 800; text-align: right; color: #00a884;">₹${payment.amount}</td></tr>
            </table>

            <p style="font-size: 13px; color: #999; margin-top: 28px;">See you on the turf! 🎉 If you have any issues, reply to this email.</p>
          </div>
          <div style="background: #f8fafb; padding: 16px; text-align: center;">
            <p style="margin: 0; font-size: 12px; color: #bbb;">© ${new Date().getFullYear()} TurfBook. All rights reserved.</p>
          </div>
        </div>
      </div>
    `,
  });

  // 2. Email to the Turf Owner (HTML)
  if (payment.booking.turf.ownerEmail) {
    await sendEmail({
      to: payment.booking.turf.ownerEmail,
      subject: `💰 TurfBook – New Booking Received! (${bookingCode})`,
      html: `
        <div style="font-family: Inter, Arial, sans-serif; max-width: 560px; margin: 0 auto; background: #f4f6fb; padding: 32px 16px;">
          <div style="background: #ffffff; border-radius: 16px; overflow: hidden; box-shadow: 0 4px 24px rgba(0,0,0,0.08);">
            <div style="background: linear-gradient(135deg, #1a1a2e 0%, #16213e 100%); padding: 32px; text-align: center;">
              <h1 style="color: #00d4aa; margin: 0; font-size: 26px; font-weight: 800;">🏟️ TurfBook</h1>
              <p style="color: rgba(255,255,255,0.7); margin: 8px 0 0; font-size: 15px;">New booking confirmed & payment received!</p>
            </div>
            <div style="padding: 32px;">
              <p style="font-size: 15px; color: #555;">Hello Turf Owner, you have a <strong>new confirmed booking</strong> at your turf:</p>

              <div style="background: #fff8e1; border: 1.5px solid #ffc107; border-radius: 12px; padding: 20px 24px; margin: 24px 0; text-align: center;">
                <p style="margin: 0 0 4px; font-size: 12px; color: #888; text-transform: uppercase; letter-spacing: 1px;">Booking Code</p>
                <p style="margin: 0; font-size: 28px; font-weight: 800; letter-spacing: 5px; color: #f57c00; font-family: monospace;">${bookingCode}</p>
              </div>

              <table style="width: 100%; border-collapse: collapse; font-size: 14px; color: #444;">
                <tr style="border-bottom: 1px solid #eee;"><td style="padding: 10px 0; color: #888;">Turf</td><td style="padding: 10px 0; font-weight: 600; text-align: right;">${payment.booking.turf.name}</td></tr>
                <tr style="border-bottom: 1px solid #eee;"><td style="padding: 10px 0; color: #888;">Date</td><td style="padding: 10px 0; font-weight: 600; text-align: right;">${formattedDate}</td></tr>
                <tr style="border-bottom: 1px solid #eee;"><td style="padding: 10px 0; color: #888;">Time</td><td style="padding: 10px 0; font-weight: 600; text-align: right;">${timings}</td></tr>
                <tr style="border-bottom: 1px solid #eee;"><td style="padding: 10px 0; color: #888;">Customer</td><td style="padding: 10px 0; font-weight: 600; text-align: right;">${user.name} (${user.email})</td></tr>
                <tr><td style="padding: 10px 0; color: #888;">Amount Received</td><td style="padding: 10px 0; font-weight: 800; text-align: right; color: #00a884;">₹${payment.amount}</td></tr>
              </table>

              <p style="font-size: 13px; color: #999; margin-top: 28px;">The payment has been routed directly via your Razorpay integration. 🎯</p>
            </div>
            <div style="background: #f8fafb; padding: 16px; text-align: center;">
              <p style="margin: 0; font-size: 12px; color: #bbb;">© ${new Date().getFullYear()} TurfBook. All rights reserved.</p>
            </div>
          </div>
        </div>
      `,
    });
  }

  res.json({ success: true, message: 'Payment verified successfully' });
});

// @desc    Get payment details
// @route   GET /api/payments/:id
exports.getPayment = asyncHandler(async (req, res) => {
  const payment = await Payment.findById(req.params.id)
    .populate('booking')
    .populate('user', 'name email');

  if (!payment) {
    return res.status(404).json({ success: false, message: 'Payment not found' });
  }

  res.json({ success: true, payment });
});
