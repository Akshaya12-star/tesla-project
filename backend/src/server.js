require('dotenv').config()
const express = require('express')
const cors = require('cors')
const mongoose = require('mongoose')
const { SensorReading, Alert } = require('./models')

const app = express()
const port = Number(process.env.PORT || 5000)
const demoMode = process.env.DEMO_MODE !== 'false'
const thresholds = {
  temperature: 45,
  vibration: 0.3,
  current: Number(process.env.SAFE_CURRENT_LIMIT || 5),
}
const hardwareConnected = process.env.HARDWARE_CONNECTED === 'true'
const memory = { readings: [], alerts: [] }
let databaseConnected = false
let demoIndex = 0
let lastHardwareAt = 0
const hardwareFreshnessMs = 15000

app.use(cors())
app.use(express.json({ limit: '32kb' }))

function demoReading() {
  const index = demoIndex++
  const detected = index % 14 === 10 || index % 14 === 11
  return {
    temperature: Number((35.8 + Math.sin(index * 0.48) * 2.1).toFixed(1)),
    vibration: Number((0.16 + Math.abs(Math.sin(index * 0.72)) * 0.1).toFixed(2)),
    current: Number((1.42 + Math.sin(index * 0.3) * 0.22).toFixed(2)),
    humanDetected: detected,
    distance: detected ? 72 : Math.round(120 + Math.abs(Math.sin(index * 0.55) * 70)),
    wirelessPower: true,
    relayActivated: detected,
    relayConfirmed: false,
    source: 'simulated',
    timestamp: new Date().toISOString(),
  }
}

function validateReading(body) {
  const numeric = ['temperature', 'vibration', 'current', 'distance']
  for (const field of numeric) {
    if (typeof body[field] !== 'number' || !Number.isFinite(body[field]) || body[field] < 0) {
      return `${field} must be a non-negative number`
    }
  }
  if (typeof body.humanDetected !== 'boolean' || typeof body.wirelessPower !== 'boolean') {
    return 'humanDetected and wirelessPower must be booleans'
  }
  if (body.relayActivated !== undefined && typeof body.relayActivated !== 'boolean') {
    return 'relayActivated must be a boolean'
  }
  if (body.relayConfirmed !== undefined && typeof body.relayConfirmed !== 'boolean') {
    return 'relayConfirmed must be a boolean'
  }
  return null
}

async function latestReading() {
  if (databaseConnected) {
    const result = await SensorReading.findOne().sort({ createdAt: -1 }).lean()
    if (result) return { ...result, timestamp: result.createdAt }
  }
  if (!memory.readings.length && demoMode) memory.readings.push(demoReading())
  return memory.readings.at(-1) || null
}

async function recordAlert(alertData) {
  if (databaseConnected) return Alert.create(alertData)
  const active = memory.alerts.find((item) => item.type === alertData.type && item.status === 'Active')
  if (active) return active
  const alert = {
    ...alertData,
    status: alertData.status || 'Active',
    acknowledged: alertData.acknowledged || false,
    id: `alert-${Date.now()}-${memory.alerts.length}`,
    timestamp: new Date().toISOString(),
  }
  memory.alerts.unshift(alert)
  return alert
}

async function createThresholdAlerts(reading) {
  const checks = [
    reading.temperature > thresholds.temperature && { type: 'High Temperature Warning', sensor: 'Temperature', value: `${reading.temperature} °C`, severity: reading.temperature > thresholds.temperature * 1.2 ? 'High' : 'Medium' },
    reading.vibration > thresholds.vibration && { type: 'Abnormal Vibration Warning', sensor: 'Vibration', value: `${reading.vibration} g`, severity: reading.vibration > thresholds.vibration * 1.5 ? 'High' : 'Medium' },
    reading.current > thresholds.current && { type: 'High Current Warning', sensor: 'Current', value: `${reading.current} A`, severity: reading.current > thresholds.current * 1.25 ? 'High' : 'Medium' },
    reading.humanDetected && { type: 'Human Safety Alert', sensor: 'Human presence', value: `Detected · ${reading.distance} cm`, severity: 'High' },
  ].filter(Boolean)
  for (const item of checks) await recordAlert(item)
}

app.get('/api/sensors', async (req, res, next) => {
  try {
    let reading = await latestReading()
    const hardwareIsFresh = reading?.source === 'hardware' &&
      Date.now() - new Date(reading.timestamp || reading.createdAt).getTime() < hardwareFreshnessMs
    if (demoMode && !hardwareIsFresh) {
      reading = demoReading()
      if (databaseConnected) {
        reading = { ...(await SensorReading.create(reading)).toObject(), timestamp: reading.timestamp }
      } else {
        memory.readings.push(reading)
        if (memory.readings.length > 1000) memory.readings.shift()
      }
      await createThresholdAlerts(reading)
    }
    res.json({ reading })
  } catch (error) { next(error) }
})

app.post('/api/sensors', async (req, res, next) => {
  try {
    const validationError = validateReading(req.body)
    if (validationError) return res.status(400).json({ error: validationError })
    const reading = {
      ...req.body,
      source: 'hardware',
      relayActivated: req.body.relayActivated === true,
      relayConfirmed: req.body.relayConfirmed === true,
    }
    const stored = databaseConnected ? await SensorReading.create(reading) : { ...reading, timestamp: new Date().toISOString() }
    lastHardwareAt = Date.now()
    if (!databaseConnected) {
      memory.readings.push(stored)
      if (memory.readings.length > 1000) memory.readings.shift()
    }
    await createThresholdAlerts(stored)
    res.status(201).json({ reading: stored })
  } catch (error) { next(error) }
})

app.get('/api/alerts', async (req, res, next) => {
  try {
    const alerts = databaseConnected
      ? await Alert.find().sort({ timestamp: -1 }).limit(200).lean()
      : memory.alerts
    res.json({ alerts })
  } catch (error) { next(error) }
})

app.post('/api/alerts', async (req, res, next) => {
  try {
    const { type, sensor, value, severity } = req.body
    if (![type, sensor, value, severity].every((field) => typeof field === 'string' && field.trim())) {
      return res.status(400).json({ error: 'type, sensor, value, and severity are required' })
    }
    if (!['Low', 'Medium', 'High'].includes(severity)) {
      return res.status(400).json({ error: 'severity must be Low, Medium, or High' })
    }
    const alert = await recordAlert({ type: type.trim(), sensor: sensor.trim(), value: value.trim(), severity })
    res.status(201).json({ alert })
  } catch (error) { next(error) }
})

app.patch('/api/alerts/:id', async (req, res, next) => {
  try {
    const { status, acknowledged } = req.body
    if (status !== undefined && !['Active', 'Resolved'].includes(status)) return res.status(400).json({ error: 'status must be Active or Resolved' })
    if (acknowledged !== undefined && typeof acknowledged !== 'boolean') return res.status(400).json({ error: 'acknowledged must be a boolean' })
    if (status === undefined && acknowledged === undefined) return res.status(400).json({ error: 'status or acknowledged is required' })
    const updates = {}
    if (status !== undefined) updates.status = status
    if (acknowledged !== undefined) updates.acknowledged = acknowledged
    let alert
    if (databaseConnected) {
      alert = await Alert.findByIdAndUpdate(req.params.id, updates, { new: true, runValidators: true }).lean()
    } else {
      alert = memory.alerts.find((item) => item.id === req.params.id)
      if (alert) Object.assign(alert, updates)
    }
    if (!alert) return res.status(404).json({ error: 'Alert not found' })
    res.json({ alert })
  } catch (error) { next(error) }
})

app.get('/api/system', (req, res) => {
  const isHardwareConnected = hardwareConnected || Date.now() - lastHardwareAt < hardwareFreshnessMs
  res.json({
    connected: true,
    mode: isHardwareConnected ? 'hardware' : 'demo',
    hardwareConnected: isHardwareConnected,
    databaseConnected,
    demoMode: !isHardwareConnected,
    pollingIntervalMs: 3000,
    thresholds,
  })
})

app.patch('/api/system', (req, res) => {
  const updates = req.body.thresholds
  if (!updates || typeof updates !== 'object') {
    return res.status(400).json({ error: 'thresholds object is required' })
  }
  for (const field of ['temperature', 'vibration', 'current']) {
    if (typeof updates[field] !== 'number' || !Number.isFinite(updates[field]) || updates[field] <= 0) {
      return res.status(400).json({ error: `${field} threshold must be a positive number` })
    }
  }
  Object.assign(thresholds, updates)
  res.json({ thresholds })
})

app.use('/api', (req, res) => res.status(404).json({ error: 'Endpoint not found' }))
app.get('/', (req, res) => res.json({ service: 'Fieldwire Tesla Coil API', status: 'ok' }))
app.use((req, res) => res.status(404).json({ error: 'Endpoint not found' }))
app.use((error, req, res, next) => {
  console.error('API error:', error.message)
  res.status(500).json({ error: 'Internal server error' })
})

async function start() {
  if (process.env.MONGODB_URI) {
    await mongoose.connect(process.env.MONGODB_URI)
    databaseConnected = true
    console.log('Connected to MongoDB')
  } else {
    console.warn('MONGODB_URI not configured; using in-memory storage.')
  }
  app.listen(port, () => console.log(`Tesla Coil API listening on http://localhost:${port}`))
}

start().catch((error) => {
  console.error('Failed to start API:', error.message)
  process.exitCode = 1
})
