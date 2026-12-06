const mongoose = require('mongoose')

const sensorSchema = new mongoose.Schema({
  temperature: { type: Number, required: true },
  vibration: { type: Number, required: true },
  current: { type: Number, required: true },
  humanDetected: { type: Boolean, required: true },
  distance: { type: Number, required: true },
  wirelessPower: { type: Boolean, required: true },
  relayActivated: { type: Boolean, default: false },
  relayConfirmed: { type: Boolean, default: false },
  source: { type: String, enum: ['simulated', 'hardware'], default: 'hardware' },
}, { timestamps: true })

const alertSchema = new mongoose.Schema({
  type: { type: String, required: true },
  sensor: { type: String, required: true },
  value: { type: String, required: true },
  severity: { type: String, enum: ['Low', 'Medium', 'High'], required: true },
  status: { type: String, enum: ['Active', 'Resolved'], default: 'Active' },
  acknowledged: { type: Boolean, default: false },
  timestamp: { type: Date, default: Date.now },
}, { timestamps: true })

module.exports = {
  SensorReading: mongoose.model('SensorReading', sensorSchema),
  Alert: mongoose.model('Alert', alertSchema),
}
