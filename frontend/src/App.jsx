import { useEffect, useMemo, useState } from 'react'
import {
  Activity, AlertTriangle, ArrowUpRight, Bell, Bolt, Check,
  ChevronDown, CircleHelp, Clock3, Gauge, LayoutDashboard, Menu, Radio,
  RefreshCw, Settings2, Shield, ShieldAlert, Thermometer, Waves, X,
} from 'lucide-react'
import {
  Area, AreaChart, CartesianGrid, Line, LineChart, ResponsiveContainer,
  Tooltip, XAxis, YAxis,
} from 'recharts'

const initialThresholds = { temperature: 45, vibration: 0.3, current: 5 }
const API_BASE_URL = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '')
const sections = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'live', label: 'Live monitoring', icon: Activity },
  { id: 'safety', label: 'Human safety', icon: Shield },
  { id: 'alerts', label: 'Maintenance alerts', icon: Bell },
  { id: 'history', label: 'Sensor history', icon: Waves },
  { id: 'settings', label: 'System settings', icon: Settings2 },
]

function makeReading(previous = {}, index = 0) {
  const time = new Date()
  const cycle = index % 12
  const humanDetected = cycle === 8 || cycle === 9
  return {
    temperature: Number((35.8 + Math.sin(index * 0.48) * 2.1).toFixed(1)),
    vibration: Number((0.16 + Math.abs(Math.sin(index * 0.72)) * 0.1).toFixed(2)),
    current: Number((1.42 + Math.sin(index * 0.3) * 0.22).toFixed(2)),
    humanDetected,
    distance: humanDetected ? 72 : Math.round(120 + Math.abs(Math.sin(index * 0.55) * 70)),
    wirelessPower: true,
    relayActivated: humanDetected,
    relayConfirmed: false,
    source: 'simulated',
    timestamp: time.toISOString(),
    ...previous,
  }
}

function formatTime(date) {
  return new Date(date).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
}

async function request(path, options) {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...(options?.headers || {}) },
  })
  if (!response.ok) {
    const body = await response.json().catch(() => ({}))
    throw new Error(body.error || `Request failed (${response.status})`)
  }
  return response.json()
}

function MetricCard({ title, value, unit, icon: Icon, tone, caption, status }) {
  return (
    <article className="metric-card">
      <div className="metric-top">
        <div className={`metric-icon ${tone}`}><Icon size={18} strokeWidth={2} /></div>
        {status && <span className={`status-pill ${status === 'On' || status === 'Normal' ? 'success' : status === 'High' ? 'warning' : 'neutral'}`}><span className="status-dot" />{status}</span>}
      </div>
      <p className="metric-label">{title}</p>
      <div className="metric-value">{value}<span>{unit}</span></div>
      <div className="metric-caption">{caption}</div>
    </article>
  )
}

function ChartCard({ title, subtitle, children, tag = 'Last 30 min' }) {
  return (
    <article className="panel chart-panel">
      <div className="panel-heading">
        <div><h3>{title}</h3><p>{subtitle}</p></div>
        <span className="chart-tag">{tag}</span>
      </div>
      {children}
    </article>
  )
}

function App() {
  const [page, setPage] = useState('dashboard')
  const [mobileOpen, setMobileOpen] = useState(false)
  const [reading, setReading] = useState(() => makeReading())
  const [history, setHistory] = useState([])
  const [alerts, setAlerts] = useState([])
  const [system, setSystem] = useState({ connected: false, mode: 'demo', hardwareConnected: false })
  const [thresholds, setThresholds] = useState(() => {
    try { return { ...initialThresholds, ...JSON.parse(localStorage.getItem('fieldwire-thresholds') || '{}') } }
    catch { return initialThresholds }
  })
  const [apiError, setApiError] = useState('')
  const [lastUpdated, setLastUpdated] = useState(new Date())
  const [simulationIndex, setSimulationIndex] = useState(0)

  useEffect(() => {
    let active = true
    const poll = async () => {
      try {
        const [sensorData, alertData, systemData] = await Promise.all([
          request('/api/sensors'),
          request('/api/alerts'),
          request('/api/system'),
        ])
        if (!active) return
        const next = sensorData.reading || sensorData
        setReading(next)
        setHistory((items) => [...items.slice(-29), next])
        setAlerts(alertData.alerts || [])
        setSystem(systemData)
        if (systemData.thresholds && !localStorage.getItem('fieldwire-thresholds')) setThresholds(systemData.thresholds)
        setApiError('')
        setLastUpdated(new Date())
      } catch {
        if (!active) return
        setSimulationIndex((index) => {
          const nextIndex = index + 1
          const next = makeReading({}, nextIndex)
          setReading(next)
          setHistory((items) => [...items.slice(-29), next])
          return nextIndex
        })
        setSystem({ connected: false, mode: 'demo', hardwareConnected: false })
        setApiError('API unavailable — showing local demo data')
        setLastUpdated(new Date())
      }
    }
    poll()
    const timer = window.setInterval(poll, 3000)
    return () => { active = false; window.clearInterval(timer) }
  }, [])

  const chartData = useMemo(() => history.map((item, index) => ({
    time: formatTime(item.timestamp || Date.now()),
    temperature: item.temperature,
    vibration: item.vibration,
    load: Math.round(30 + item.current * 16 + (index % 4) * 4),
    current: item.current,
  })), [history])

  const activeAlerts = alerts.filter((alert) => alert.status === 'Active')
  const humanDetected = Boolean(reading.humanDetected)
  const simulated = reading.source !== 'hardware' || system.mode === 'demo'
  const nav = (id) => { setPage(id); setMobileOpen(false) }

  async function changeAlert(id, change) {
    try {
      const data = await request(`/api/alerts/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(change),
      })
      setAlerts((items) => items.map((item) => item._id === id || item.id === id ? data.alert : item))
    } catch (error) {
      setApiError(`Could not update alert: ${error.message}`)
      setAlerts((items) => items.map((item) => item._id === id || item.id === id ? { ...item, ...change } : item))
    }
  }

  async function saveThresholds(event) {
    event.preventDefault()
    localStorage.setItem('fieldwire-thresholds', JSON.stringify(thresholds))
    try {
      await request('/api/system', { method: 'PATCH', body: JSON.stringify({ thresholds }) })
      setApiError('Thresholds saved.')
    } catch (error) {
      setApiError(`Thresholds saved locally only: ${error.message}`)
    }
    window.setTimeout(() => setApiError(''), 3000)
  }

  const title = sections.find((section) => section.id === page)?.label || 'Dashboard'
  return (
    <div className="app-shell">
      <aside className={`sidebar ${mobileOpen ? 'sidebar-open' : ''}`}>
        <div className="brand">
          <div className="brand-mark"><Bolt size={22} fill="currentColor" /></div>
          <div><strong>fieldwire<span>.</span></strong><small>INDUSTRIAL INTELLIGENCE</small></div>
          <button className="mobile-close icon-button" onClick={() => setMobileOpen(false)} aria-label="Close navigation"><X size={20} /></button>
        </div>
        <div className="workspace-label">WORKSPACE</div>
        <div className="site-switcher"><div className="site-avatar">T</div><div><strong>Tesla Coil Lab</strong><small>Research facility</small></div><ChevronDown size={16} /></div>
        <nav className="nav-list" aria-label="Main navigation">
          <p className="nav-caption">MONITORING</p>
          {sections.slice(0, 3).map(({ id, label, icon: Icon }) => (
            <button key={id} onClick={() => nav(id)} className={`nav-item ${page === id ? 'selected' : ''}`}>
              <Icon size={18} /><span>{label}</span>{id === 'alerts' && activeAlerts.length > 0 && <span className="nav-count">{activeAlerts.length}</span>}
            </button>
          ))}
          <p className="nav-caption nav-caption-spaced">OPERATIONS</p>
          {sections.slice(3).map(({ id, label, icon: Icon }) => (
            <button key={id} onClick={() => nav(id)} className={`nav-item ${page === id ? 'selected' : ''}`}>
              <Icon size={18} /><span>{label}</span>{id === 'alerts' && activeAlerts.length > 0 && <span className="nav-count">{activeAlerts.length}</span>}
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="support-card"><div className="support-icon"><CircleHelp size={17} /></div><div><strong>Need a hand?</strong><small>Visit the documentation</small></div><ArrowUpRight size={15} /></div>
          <div className="user-profile"><div className="user-avatar">AK</div><div><strong>Alex Kim</strong><small>Research engineer</small></div><ChevronDown size={16} /></div>
        </div>
      </aside>
      {mobileOpen && <button className="scrim" onClick={() => setMobileOpen(false)} aria-label="Close navigation overlay" />}
      <main className="main-area">
        <header className="topbar">
          <div className="topbar-left"><button className="mobile-menu icon-button" onClick={() => setMobileOpen(true)} aria-label="Open navigation"><Menu size={21} /></button><div className="breadcrumb">Workspace <span>/</span> <strong>{title}</strong></div></div>
          <div className="topbar-right">
            <div className={`demo-badge ${simulated ? '' : 'hardware'}`}><span className="status-dot" />{simulated ? 'DEMO MODE' : 'HARDWARE DATA'}</div>
            <span className="topbar-divider" />
            <span className="updated-text"><span className="live-dot" />Live <span className="updated-full">· Updated {formatTime(lastUpdated)}</span></span>
            <button className="notification-button" onClick={() => nav('alerts')} aria-label="View alerts"><Bell size={18} />{activeAlerts.length > 0 && <i />}</button>
            <div className="top-avatar">AK</div>
          </div>
        </header>
        <div className="page-content">
          {apiError && <div className={`inline-notice ${apiError.includes('unavailable') || apiError.includes('Could not') ? 'notice-warn' : ''}`}><span>{apiError}</span><button onClick={() => setApiError('')} aria-label="Dismiss message"><X size={15} /></button></div>}
          {page === 'dashboard' && <Dashboard reading={reading} chartData={chartData} alerts={activeAlerts} onNavigate={nav} thresholds={thresholds} />}
          {page === 'live' && <LivePage reading={reading} chartData={chartData} />}
          {page === 'safety' && <SafetyPage reading={reading} system={system} />}
          {page === 'alerts' && <AlertsPage alerts={alerts} onChange={changeAlert} thresholds={thresholds} />}
          {page === 'history' && <HistoryPage history={history} />}
          {page === 'settings' && <SettingsPage thresholds={thresholds} setThresholds={setThresholds} onSave={saveThresholds} system={system} />}
          <footer className="footer"><span>Fieldwire <b>·</b> Tesla Coil Safety Framework</span><span>Research prototype <b>·</b> v1.0.0</span></footer>
        </div>
      </main>
    </div>
  )
}

function PageHeader({ eyebrow, title, description, action }) {
  return <div className="page-heading"><div><div className="eyebrow">{eyebrow}</div><h1>{title}</h1><p>{description}</p></div>{action}</div>
}

function Dashboard({ reading, chartData, alerts, onNavigate, thresholds }) {
  const active = Boolean(reading.humanDetected)
  const systemIssue = active || alerts.length > 0
  return <>
    <PageHeader eyebrow="OVERVIEW / TESLA COIL LAB" title="Good morning, Alex" description="Here's what's happening with your wireless power system." action={<button className="outline-button" onClick={() => onNavigate('live')}><RefreshCw size={15} /> Live monitoring</button>} />
    <div className="system-banner">
      <div className={`system-symbol ${systemIssue ? 'symbol-warn' : ''}`}>{systemIssue ? <ShieldAlert size={20} /> : <Check size={20} />}</div>
      <div className="system-copy"><strong>{active ? 'Safety event detected' : systemIssue ? 'Maintenance attention needed' : 'All systems operational'}</strong><span>{active ? 'Human presence detected near the coil. Review safety status.' : systemIssue ? 'One or more sensor thresholds have been exceeded.' : 'Sensors are reporting within normal operating parameters.'}</span></div>
      <div className={`system-status ${systemIssue ? 'text-warn' : ''}`}><i />{systemIssue ? 'ATTENTION REQUIRED' : 'SYSTEM NOMINAL'}</div>
      <button className="banner-arrow" onClick={() => onNavigate(active ? 'safety' : systemIssue ? 'alerts' : 'live')} aria-label="View system status"><ArrowUpRight size={18} /></button>
    </div>
    <div className="section-title-row"><div><h2>Live sensor readings</h2><p>Real-time data from your coil environment</p></div><span className="last-sample"><span className="live-dot" />Updated {formatTime(reading.timestamp || Date.now())}</span></div>
    <div className="metric-grid">
      <MetricCard title="Temperature" value={reading.temperature?.toFixed(1) ?? '—'} unit="°C" icon={Thermometer} tone="icon-blue" caption="Ambient coil temperature" status={reading.temperature > thresholds.temperature ? 'High' : null} />
      <MetricCard title="Vibration" value={reading.vibration?.toFixed(2) ?? '—'} unit="g" icon={Activity} tone="icon-violet" caption="Inductive sensor · axis Z" status={reading.vibration > thresholds.vibration ? 'High' : null} />
      <MetricCard title="Current" value={reading.current?.toFixed(2) ?? '—'} unit="A" icon={Gauge} tone="icon-amber" caption="Primary coil current" status={reading.current > thresholds.current ? 'High' : null} />
      <MetricCard title="Wireless power" value={reading.wirelessPower ? 'Active' : 'Off'} unit="" icon={Radio} tone="icon-green" caption="Transmission state" status={reading.wirelessPower ? 'On' : 'Off'} />
    </div>
    <div className="charts-grid">
      <ChartCard title="Temperature over time" subtitle="Coil ambient temperature" tag="°C">
        <div className="chart-legend"><span className="legend-dot blue" />Temperature</div>
        <div className="chart-wrap"><ResponsiveContainer width="100%" height="100%"><AreaChart data={chartData} margin={{ top: 10, right: 6, left: -22, bottom: 0 }}><defs><linearGradient id="tempFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#3979ee" stopOpacity={0.16} /><stop offset="100%" stopColor="#3979ee" stopOpacity={0} /></linearGradient></defs><CartesianGrid stroke="#edf0f5" vertical={false} /><XAxis dataKey="time" tickLine={false} axisLine={false} tick={{ fill: '#929bac', fontSize: 10 }} minTickGap={30} /><YAxis domain={['dataMin - 3', 'dataMax + 3']} tickLine={false} axisLine={false} tick={{ fill: '#929bac', fontSize: 10 }} /><Tooltip contentStyle={{ border: '1px solid #e8ebf1', borderRadius: 10, fontSize: 12 }} /><Area type="monotone" dataKey="temperature" name="Temperature" stroke="#3979ee" strokeWidth={2.2} fill="url(#tempFill)" activeDot={{ r: 4 }} /></AreaChart></ResponsiveContainer></div>
      </ChartCard>
      <ChartCard title="Vibration vs machine load" subtitle="Vibration amplitude under varying load" tag="g / %">
        <div className="chart-legend"><span className="legend-dot violet" />Vibration <span className="legend-dot gray" />Machine load</div>
        <div className="chart-wrap"><ResponsiveContainer width="100%" height="100%"><LineChart data={chartData} margin={{ top: 10, right: 8, left: -18, bottom: 0 }}><CartesianGrid stroke="#edf0f5" vertical={false} /><XAxis dataKey="load" tickLine={false} axisLine={false} tick={{ fill: '#929bac', fontSize: 10 }} tickFormatter={(value) => `${value}%`} /><YAxis yAxisId="left" domain={[0, 0.5]} tickLine={false} axisLine={false} tick={{ fill: '#929bac', fontSize: 10 }} /><YAxis yAxisId="right" orientation="right" domain={[0, 100]} hide /><Tooltip contentStyle={{ border: '1px solid #e8ebf1', borderRadius: 10, fontSize: 12 }} /><Line yAxisId="left" type="monotone" dataKey="vibration" name="Vibration (g)" stroke="#8164df" strokeWidth={2.2} dot={false} activeDot={{ r: 4 }} /><Line yAxisId="right" type="monotone" dataKey="load" name="Load (%)" stroke="#b9c1cf" strokeWidth={1.6} dot={false} /></LineChart></ResponsiveContainer></div>
      </ChartCard>
    </div>
    <div className="bottom-grid">
      <section className="panel safety-summary">
        <div className="panel-heading"><div><h3>Human safety</h3><p>Proximity and transmission interlock</p></div><button className="text-link" onClick={() => onNavigate('safety')}>View details <ArrowUpRight size={14} /></button></div>
        <div className={`presence-box ${active ? 'presence-alert' : ''}`}><div className="presence-icon">{active ? <AlertTriangle size={19} /> : <Shield size={19} />}</div><div><strong>{active ? 'Person detected nearby' : 'No person detected'}</strong><span>PIR sensor · Ultrasonic range: {reading.distance ?? '—'} cm</span></div><span className={`presence-pill ${active ? 'pill-warn' : ''}`}>{active ? 'DETECTED' : 'CLEAR'}</span></div>
        <div className="safety-footnote"><Shield size={14} />Relay command is not hardware-confirmed in demo mode.</div>
      </section>
      <section className="panel alert-summary">
        <div className="panel-heading"><div><h3>Recent alerts</h3><p>Events that may need your attention</p></div><button className="text-link" onClick={() => onNavigate('alerts')}>All alerts <ArrowUpRight size={14} /></button></div>
        {alerts.length === 0 ? <div className="empty-state compact"><Check size={18} /><span>No active alerts right now</span></div> : <div className="mini-alerts">{alerts.slice(0, 3).map((alert) => <div className="mini-alert" key={alert._id || alert.id}><span className={`severity-mark ${alert.severity?.toLowerCase()}`} /><div><strong>{alert.type}</strong><small>{alert.value} · {formatTime(alert.timestamp || alert.createdAt)}</small></div><span className={`severity-text ${alert.severity?.toLowerCase()}`}>{alert.severity}</span></div>)}</div>}
      </section>
    </div>
  </>
}

function LivePage({ reading, chartData }) {
  return <>
    <PageHeader eyebrow="MONITORING / LIVE FEED" title="Live monitoring" description="Streaming sensor telemetry from the Tesla coil test environment." action={<div className="stream-chip"><span className="live-dot" />STREAMING · 3 SEC</div>} />
    <div className="metric-grid">
      <MetricCard title="Temperature" value={reading.temperature?.toFixed(1) ?? '—'} unit="°C" icon={Thermometer} tone="icon-blue" caption="Thermal sensor · ambient" />
      <MetricCard title="Vibration" value={reading.vibration?.toFixed(2) ?? '—'} unit="g" icon={Activity} tone="icon-violet" caption="Accelerometer · axis Z" />
      <MetricCard title="Current" value={reading.current?.toFixed(2) ?? '—'} unit="A" icon={Gauge} tone="icon-amber" caption="Coil primary current" />
      <MetricCard title="Distance" value={reading.distance ?? '—'} unit="cm" icon={Waves} tone="icon-green" caption="Ultrasonic sensor range" />
    </div>
    <div className="charts-grid live-charts">
      <ChartCard title="Temperature vs time" subtitle="Live coil temperature trend" tag="°C"><div className="chart-wrap tall"><ResponsiveContainer width="100%" height="100%"><AreaChart data={chartData} margin={{ top: 10, right: 8, left: -20, bottom: 0 }}><CartesianGrid stroke="#edf0f5" vertical={false} /><XAxis dataKey="time" tickLine={false} axisLine={false} tick={{ fill: '#929bac', fontSize: 10 }} minTickGap={30} /><YAxis tickLine={false} axisLine={false} tick={{ fill: '#929bac', fontSize: 10 }} /><Tooltip /><Area type="monotone" dataKey="temperature" stroke="#3979ee" fill="#3979ee" fillOpacity={0.1} /></AreaChart></ResponsiveContainer></div></ChartCard>
      <ChartCard title="Current vs time" subtitle="Wireless transfer primary current" tag="A"><div className="chart-wrap tall"><ResponsiveContainer width="100%" height="100%"><LineChart data={chartData} margin={{ top: 10, right: 8, left: -20, bottom: 0 }}><CartesianGrid stroke="#edf0f5" vertical={false} /><XAxis dataKey="time" tickLine={false} axisLine={false} tick={{ fill: '#929bac', fontSize: 10 }} minTickGap={30} /><YAxis tickLine={false} axisLine={false} tick={{ fill: '#929bac', fontSize: 10 }} /><Tooltip /><Line type="monotone" dataKey="current" name="Current (A)" stroke="#d99a32" strokeWidth={2} dot={false} /></LineChart></ResponsiveContainer></div></ChartCard>
    </div>
    <div className="panel feed-panel"><div className="panel-heading"><div><h3>Latest sample</h3><p>Most recent telemetry packet</p></div><span className="chart-tag">{reading.source === 'hardware' ? 'Hardware' : 'Simulated'}</span></div><pre className="json-view">{JSON.stringify(reading, null, 2)}</pre></div>
  </>
}

function SafetyPage({ reading, system }) {
  const detected = Boolean(reading.humanDetected)
  return <>
    <PageHeader eyebrow="SAFETY / PROXIMITY INTERLOCK" title="Human safety" description="Monitor proximity sensors and wireless power transmission interlocks." />
    <div className={`safety-alert ${detected ? '' : 'safety-clear'}`}><div className="safety-alert-icon">{detected ? <ShieldAlert size={23} /> : <Shield size={23} />}</div><div><span>{detected ? 'IMMEDIATE ATTENTION' : 'SAFETY STATUS'}</span><h2>{detected ? 'Human presence detected' : 'Area is clear'}</h2><p>{detected ? 'A person is within the monitored zone. The dashboard cannot confirm physical power interruption.' : 'No presence detected by the configured proximity sensors.'}</p></div></div>
    <div className="safety-detail-grid">
      <article className="panel detail-card"><div className="detail-icon icon-blue"><Activity size={19} /></div><div className="detail-heading"><h3>PIR sensor</h3><span className={`status-pill ${detected ? 'warning' : 'success'}`}><span className="status-dot" />{detected ? 'Motion detected' : 'No motion'}</span></div><p>Passive infrared presence sensor</p><div className="detail-value">{detected ? 'PRESENCE DETECTED' : 'AREA CLEAR'}</div></article>
      <article className="panel detail-card"><div className="detail-icon icon-violet"><Waves size={19} /></div><div className="detail-heading"><h3>Ultrasonic sensor</h3><span className="sensor-online"><i />Online</span></div><p>Measured distance to nearest object</p><div className="detail-value">{reading.distance ?? '—'} <small>cm</small></div></article>
      <article className="panel detail-card"><div className="detail-icon icon-amber"><Radio size={19} /></div><div className="detail-heading"><h3>Wireless transmission</h3><span className={`status-pill ${reading.wirelessPower ? 'success' : 'neutral'}`}><span className="status-dot" />{reading.wirelessPower ? 'Transmitting' : 'Off'}</span></div><p>Latest reported transmission state</p><div className="detail-value">{reading.wirelessPower ? 'ACTIVE' : 'INACTIVE'}</div></article>
      <article className="panel detail-card"><div className="detail-icon icon-green"><Bolt size={19} /></div><div className="detail-heading"><h3>Relay interlock</h3><span className={`status-pill ${reading.relayConfirmed ? 'success' : 'neutral'}`}><span className="status-dot" />{reading.relayConfirmed ? 'Action confirmed' : 'Not confirmed'}</span></div><p>Physical relay state requires hardware confirmation</p><div className="detail-value">{reading.relayActivated && reading.relayConfirmed ? 'STOP CONFIRMED' : reading.relayActivated ? 'STOP REQUESTED' : 'NO STOP REQUEST'}</div></article>
    </div>
    <div className="panel safety-note"><ShieldAlert size={18} /><div><strong>Hardware safety notice</strong><p>{system.hardwareConnected ? 'Hardware reports are connected. Verify sensor and relay calibration before relying on interlocks.' : 'Demo readings do not operate physical equipment. No claim is made that the Tesla coil is switched off. The relay state is only considered confirmed when the connected ESP8266 reports relayConfirmed: true.'}</p></div></div>
  </>
}

function AlertsPage({ alerts, onChange, thresholds }) {
  return <>
    <PageHeader eyebrow="OPERATIONS / EVENT LOG" title="Maintenance alerts" description="Threshold-based events from sensor telemetry and safety monitoring." action={<span className="alert-count">{alerts.filter((alert) => alert.status === 'Active').length} active</span>} />
    <div className="alert-threshold-strip"><AlertTriangle size={17} /><span>Alert thresholds:</span><b>Temperature &gt; {thresholds.temperature}°C</b><i /><b>Vibration &gt; {thresholds.vibration.toFixed(2)}g</b><i /><b>Current &gt; {thresholds.current}A</b><span className="threshold-edit">Adjust in <strong>System settings</strong></span></div>
    <section className="panel table-panel"><div className="panel-heading"><div><h3>Alert history</h3><p>Review and resolve detected events</p></div><span className="chart-tag">{alerts.length} total</span></div>
      {alerts.length === 0 ? <div className="empty-state"><Check size={23} /><strong>You're all caught up</strong><span>No alerts have been recorded.</span></div> : <div className="table-scroll"><table><thead><tr><th>ALERT</th><th>SENSOR VALUE</th><th>TIME</th><th>SEVERITY</th><th>STATUS</th><th>ACTION</th></tr></thead><tbody>{alerts.map((alert) => <tr key={alert._id || alert.id}><td><div className="alert-cell"><span className={`severity-mark ${alert.severity?.toLowerCase()}`} /><div><strong>{alert.type}</strong><small>{alert.sensor || alert.type}</small></div></div></td><td className="table-value">{alert.value}</td><td>{new Date(alert.timestamp || alert.createdAt).toLocaleString()}</td><td><span className={`severity-badge ${alert.severity?.toLowerCase()}`}>{alert.severity}</span></td><td><span className={`table-status ${alert.status?.toLowerCase()}`}><i />{alert.acknowledged ? 'Acknowledged' : alert.status}</span></td><td>{alert.status === 'Active' ? <div className="alert-actions">{!alert.acknowledged && <button className="ack-button" onClick={() => onChange(alert._id || alert.id, { acknowledged: true })}>Acknowledge</button>}<button className="resolve-button" onClick={() => onChange(alert._id || alert.id, { status: 'Resolved' })}><Check size={14} />Resolve</button></div> : <span className="resolved-label"><Check size={14} />Resolved</span>}</td></tr>)}</tbody></table></div>}
    </section>
  </>
}

function HistoryPage({ history }) {
  return <>
    <PageHeader eyebrow="DATA / SENSOR HISTORY" title="Sensor history" description="Recent telemetry samples received by the monitoring system." action={<span className="chart-tag">{history.length} samples in view</span>} />
    <div className="history-summary"><div className="panel history-stat"><span>Samples captured</span><strong>{history.length}</strong><small>Current browser session</small></div><div className="panel history-stat"><span>Latest reading</span><strong>{history.length ? formatTime(history[history.length - 1].timestamp) : '—'}</strong><small>Polling interval · 3 seconds</small></div><div className="panel history-stat"><span>Data source</span><strong>{history.at(-1)?.source === 'hardware' ? 'Hardware' : 'Demo'}</strong><small>Source is identified per sample</small></div></div>
    <section className="panel table-panel"><div className="panel-heading"><div><h3>Recent readings</h3><p>Newest samples appear first</p></div></div>{history.length === 0 ? <div className="empty-state"><Clock3 size={22} /><span>Waiting for sensor data…</span></div> : <div className="table-scroll"><table><thead><tr><th>TIME</th><th>TEMPERATURE</th><th>VIBRATION</th><th>CURRENT</th><th>DISTANCE</th><th>HUMAN</th><th>POWER</th></tr></thead><tbody>{[...history].reverse().map((item, index) => <tr key={`${item.timestamp}-${index}`}><td>{new Date(item.timestamp).toLocaleString()}</td><td className="table-value">{item.temperature} °C</td><td>{item.vibration} g</td><td>{item.current} A</td><td>{item.distance} cm</td><td><span className={`table-status ${item.humanDetected ? 'active' : 'resolved'}`}><i />{item.humanDetected ? 'Detected' : 'Clear'}</span></td><td>{item.wirelessPower ? 'On' : 'Off'}</td></tr>)}</tbody></table></div>}</section>
  </>
}

function SettingsPage({ thresholds, setThresholds, onSave, system }) {
  const update = (key, value) => setThresholds((current) => ({ ...current, [key]: Number(value) }))
  return <>
    <PageHeader eyebrow="CONFIGURATION / PREFERENCES" title="System settings" description="Configure demo alert thresholds and review connection settings." />
    <div className="settings-layout">
      <form className="panel settings-panel" onSubmit={onSave}><div className="panel-heading"><div><h3>Alert thresholds</h3><p>Thresholds are saved to the API and this browser.</p></div><Settings2 size={18} className="muted-icon" /></div>
        <label className="setting-field"><span><strong>High temperature</strong><small>Raise an alert above this value</small></span><div className="input-unit"><input type="number" min="0" max="200" step="0.5" value={thresholds.temperature} onChange={(event) => update('temperature', event.target.value)} /><em>°C</em></div></label>
        <label className="setting-field"><span><strong>Abnormal vibration</strong><small>Raise an alert above this value</small></span><div className="input-unit"><input type="number" min="0" max="5" step="0.01" value={thresholds.vibration} onChange={(event) => update('vibration', event.target.value)} /><em>g</em></div></label>
        <label className="setting-field"><span><strong>Safe current limit</strong><small>Raise an alert above this value</small></span><div className="input-unit"><input type="number" min="0" max="100" step="0.1" value={thresholds.current} onChange={(event) => update('current', event.target.value)} /><em>A</em></div></label>
        <div className="settings-actions"><span>Changes apply to your local dashboard view.</span><button className="primary-button" type="submit"><Check size={15} />Save thresholds</button></div>
      </form>
      <div className="settings-side">
        <section className="panel connection-panel"><div className="panel-heading"><div><h3>Data connection</h3><p>Backend and sensor source</p></div></div><div className="connection-row"><span>API service</span><span className={`connection-state ${system.connected ? 'online' : ''}`}><i />{system.connected ? 'Connected' : 'Demo fallback'}</span></div><div className="connection-row"><span>MongoDB</span><span className={`connection-state ${system.databaseConnected ? 'online' : ''}`}><i />{system.databaseConnected ? 'Connected' : 'Memory storage'}</span></div><div className="connection-row"><span>Hardware</span><span className={`connection-state ${system.hardwareConnected ? 'online' : ''}`}><i />{system.hardwareConnected ? 'Connected' : 'Not connected'}</span></div></section>
        <section className="panel connection-panel"><div className="panel-heading"><div><h3>ESP8266 integration</h3><p>Expected sensor payload</p></div></div><pre className="json-view small-json">{`{\n  "temperature": 35.5,\n  "vibration": 0.18,\n  "current": 1.5,\n  "humanDetected": false,\n  "distance": 100,\n  "wirelessPower": true\n}`}</pre></section>
      </div>
    </div>
  </>
}

export default App
