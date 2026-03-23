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

  // 1. Email to the User
  await sendEmail({
    to: user.email,
    subject: `TurfBook - Booking Confirmed at ${payment.booking.turf.name}`,
    text: `Hi ${user.name},\n\nYour payment of ₹${payment.amount} was successful!\n\nBooking Details:\nTurf: ${payment.booking.turf.name}\nDate: ${formattedDate}\nTime: ${timings}\n\nShow this code at the entrance:\n>>> ${bookingCode} <<<`,
  });

  // 2. Email to the Turf Owner (If email exists)
  if (payment.booking.turf.ownerEmail) {
    await sendEmail({
      to: payment.booking.turf.ownerEmail,
      subject: `TurfBook - New Payment Received & Booking Confirmed! (${bookingCode})`,
      text: `Hello Turf Owner,\n\nYou just received a new confirmed booking payment!\n\nBooking Details:\nCode: ${bookingCode}\nTurf: ${payment.booking.turf.name}\nDate: ${formattedDate}\nTime: ${timings}\nUser: ${user.name} (${user.email})\nAmount Paid: ₹${payment.amount}\n\nThe payment has been routed instantly via your personal Razorpay integration.`,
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
