const mongoose = require('mongoose');

const turfSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Turf name is required'],
      trim: true,
      maxlength: [100, 'Name cannot exceed 100 characters'],
    },
    description: {
      type: String,
      required: [true, 'Description is required'],
      maxlength: [1000, 'Description cannot exceed 1000 characters'],
    },
    sportTypes: {
      type: [String],
      required: [true, 'At least one sport type is required'],
      enum: ['cricket', 'football', 'badminton', 'tennis', 'basketball', 'volleyball', 'hockey', 'multi-sport'],
    },
    surfaceType: {
      type: String,
      required: true,
      enum: ['natural-grass', 'artificial-turf', 'indoor-court', 'clay', 'synthetic'],
    },
    location: {
      type: { type: String, default: 'Point', enum: ['Point'] },
      coordinates: { type: [Number], default: [0, 0] },
    },
    address: {
      street: { type: String, required: true },
      city: { type: String, required: true },
      state: { type: String, required: true },
      pincode: { type: String, required: true },
    },
    images: {
      type: [String],
      default: [],
    },
    pricePerHour: {
      type: Number,
      required: [true, 'Price per hour is required'],
      min: [0, 'Price cannot be negative'],
    },
    amenities: {
      type: [String],
      default: [],
      enum: [
        'floodlights',
        'parking',
        'locker-rooms',
        'showers',
        'first-aid',
        'drinking-water',
        'cafeteria',
        'wifi',
        'equipment-rental',
        'coaching',
        'scoreboard',
        'spectator-seating',
      ],
    },
    dimensions: {
      length: { type: Number },
      width: { type: Number },
    },
    operatingHours: {
      open: { type: String, default: '06:00' },
      close: { type: String, default: '23:00' },
    },
    rating: {
      average: { type: Number, default: 0, min: 0, max: 5 },
      count: { type: Number, default: 0 },
    },
    owner: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    ownerPhone: {
      type: String,
      trim: true,
    },
    ownerEmail: {
      type: String,
      trim: true,
    },
    razorpayKeyId: {
      type: String,
      trim: true,
    },
    razorpayKeySecret: {
      type: String,
      trim: true,
    },
  },
  { timestamps: true }
);

// Index for geo queries and text search
turfSchema.index({ location: '2dsphere' });
turfSchema.index({ name: 'text', description: 'text', 'address.city': 'text' });

module.exports = mongoose.model('Turf', turfSchema);
