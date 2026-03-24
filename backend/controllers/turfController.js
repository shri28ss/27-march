const Turf = require('../models/Turf');
const Booking = require('../models/Booking');
const { asyncHandler, generateTimeSlots } = require('../utils/helpers');

// @desc    Get all turfs with filters
// @route   GET /api/turfs
exports.getTurfs = asyncHandler(async (req, res) => {
  const {
    city,
    sport,
    surface,
    amenities,
    minPrice,
    maxPrice,
    rating,
    search,
    sort,
    page = 1,
    limit = 12,
    lat,
    lng,
    radius,
  } = req.query;

  const query = { isActive: true };

  // Geolocation-based search
  if (lat && lng && radius) {
    query.location = {
      $near: {
        $geometry: {
          type: 'Point',
          coordinates: [Number(lng), Number(lat)],
        },
        $maxDistance: Number(radius),
      },
    };
  } else if (city) {
    query['address.city'] = new RegExp(city, 'i');
  }

  if (sport) query.sportTypes = { $in: sport.split(',') };
  if (surface) query.surfaceType = surface;
  if (amenities) query.amenities = { $all: amenities.split(',') };
  if (minPrice || maxPrice) {
    query.pricePerHour = {};
    if (minPrice) query.pricePerHour.$gte = Number(minPrice);
    if (maxPrice) query.pricePerHour.$lte = Number(maxPrice);
  }
  if (rating) query['rating.average'] = { $gte: Number(rating) };
  if (search) query.$text = { $search: search };

  let sortOption = { createdAt: -1 };
  if (sort === 'price-low') sortOption = { pricePerHour: 1 };
  if (sort === 'price-high') sortOption = { pricePerHour: -1 };
  if (sort === 'rating') sortOption = { 'rating.average': -1 };
  if (sort === 'popular') sortOption = { 'rating.count': -1 };

  const skip = (Number(page) - 1) * Number(limit);

  // When using $near, we can't use countDocuments with the same query
  let total;
  let turfs;

  if (lat && lng && radius) {
    // For geolocation queries, $near automatically sorts by distance
    turfs = await Turf.find(query)
      .skip(skip)
      .limit(Number(limit))
      .populate('owner', 'name');

    // Count without $near for total
    const countQuery = { ...query };
    delete countQuery.location;
    countQuery['address.city'] = { $exists: true };
    total = turfs.length; // Approximate for nearby search
  } else {
    total = await Turf.countDocuments(query);
    turfs = await Turf.find(query)
      .sort(sortOption)
      .skip(skip)
      .limit(Number(limit))
      .populate('owner', 'name');
  }

  res.json({
    success: true,
    count: turfs.length,
    total,
    totalPages: Math.ceil(total / Number(limit)),
    page: Number(page),
    turfs,
  });
});

// @desc    Get single turf
// @route   GET /api/turfs/:id
exports.getTurf = asyncHandler(async (req, res) => {
  const turf = await Turf.findById(req.params.id).populate('owner', 'name email phone');
  if (!turf) {
    return res.status(404).json({ success: false, message: 'Turf not found' });
  }
  res.json({ success: true, turf });
});

// @desc    Get available slots for a turf on a date
// @route   GET /api/turfs/:id/slots?date=YYYY-MM-DD
exports.getAvailableSlots = asyncHandler(async (req, res) => {
  const turf = await Turf.findById(req.params.id);
  if (!turf) {
    return res.status(404).json({ success: false, message: 'Turf not found' });
  }

  const { date } = req.query;
  if (!date) {
    return res.status(400).json({ success: false, message: 'Date is required' });
  }

  const allSlots = generateTimeSlots(turf.operatingHours.open, turf.operatingHours.close);

  // Find bookings for this turf on this date
  const dayStart = new Date(date);
  dayStart.setHours(0, 0, 0, 0);
  const dayEnd = new Date(date);
  dayEnd.setHours(23, 59, 59, 999);

  const bookings = await Booking.find({
    turf: turf._id,
    date: { $gte: dayStart, $lte: dayEnd },
    status: { $in: ['confirmed', 'pending'] },
  });

  const bookedSlots = new Set();
  bookings.forEach((b) => {
    b.timeSlots.forEach((s) => bookedSlots.add(s.start));
  });

  const slots = allSlots.map((slot) => ({
    ...slot,
    available: !bookedSlots.has(slot.start),
  }));

  res.json({ success: true, slots, date });
});

// @desc    Create turf (admin)
// @route   POST /api/turfs
exports.createTurf = asyncHandler(async (req, res) => {
  req.body.owner = req.user._id;
  const turf = await Turf.create(req.body);
  res.status(201).json({ success: true, turf });
});

// @desc    Update turf (admin)
// @route   PUT /api/turfs/:id
exports.updateTurf = asyncHandler(async (req, res) => {
  let turf = await Turf.findById(req.params.id);
  if (!turf) {
    return res.status(404).json({ success: false, message: 'Turf not found' });
  }

  turf = await Turf.findByIdAndUpdate(req.params.id, req.body, { new: true, runValidators: true });
  res.json({ success: true, turf });
});

// @desc    Delete turf (admin)
// @route   DELETE /api/turfs/:id
exports.deleteTurf = asyncHandler(async (req, res) => {
  const turf = await Turf.findById(req.params.id);
  if (!turf) {
    return res.status(404).json({ success: false, message: 'Turf not found' });
  }

  await Turf.findByIdAndDelete(req.params.id);
  res.json({ success: true, message: 'Turf deleted' });
});

// @desc    Get featured turfs
// @route   GET /api/turfs/featured
exports.getFeaturedTurfs = asyncHandler(async (req, res) => {
  const turfs = await Turf.find({ isActive: true })
    .sort({ 'rating.average': -1, 'rating.count': -1 })
    .limit(8);

  res.json({ success: true, turfs });
});

// @desc    Get cities with turf counts
// @route   GET /api/turfs/cities
exports.getCities = asyncHandler(async (req, res) => {
  const cities = await Turf.aggregate([
    { $match: { isActive: true } },
    { $group: { _id: '$address.city', count: { $sum: 1 } } },
    { $sort: { count: -1 } },
    { $limit: 10 },
  ]);

  res.json({ success: true, cities: cities.map((c) => ({ name: c._id, count: c.count })) });
});
