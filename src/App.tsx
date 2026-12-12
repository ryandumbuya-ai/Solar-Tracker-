import { useEffect, useRef, useState } from 'react'
import { motion } from 'framer-motion'
import {
  Activity, AlertTriangle, Bell, ChevronLeft, ChevronRight, ChevronUp,
  ChevronDown, CircleGauge, Cpu, Database, Gauge, LayoutDashboard,
  Lightbulb, Moon, Move3d, Power, Radio, RotateCcw, Settings, Sun,
  Wifi, Zap
} from 'lucide-react'
import {
  Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis
} from 'recharts'
import './App.css'

type Page = 'Overview' | 'Sunlight' | 'Performance' | 'Controls' | 'Alarms' | 'Analytics' | 'Connection' | 'Settings'
type Telemetry = {
  type: string; device_id: string; mode: 'automatic' | 'manual'; tracking: boolean
  ldr: { top_left: number; top_right: number; bottom_left: number; bottom_right: number }
  horizontal_angle: number; vertical_angle: number; solar_voltage: number | null
  solar_current: number | null; solar_power: number | null; light_intensity_lux: number | null
  temperature: number | null; buzzer_active: boolean; alarm_code: string
}

declare global {
  interface Navigator {
    serial?: {
      requestPort(): Promise<any>
    }
  }
}

const navItems = [
  { label: 'Overview', icon: LayoutDashboard },
  { label: 'Sunlight', icon: Sun },
  { label: 'Performance', icon: Zap },
  { label: 'Controls', icon: Move3d },
  { label: 'Alarms', icon: Bell },
  { label: 'Analytics', icon: Activity },
  { label: 'Connection', icon: Radio },
  { label: 'Settings', icon: Settings },
] as const

const defaultTelemetry: Telemetry = {
  type: 'telemetry', device_id: 'SOLARTRACK-001', mode: 'automatic', tracking: false,
  ldr: { top_left: 0, top_right: 0, bottom_left: 0, bottom_right: 0 },
  horizontal_angle: 90, vertical_angle: 45, solar_voltage: null, solar_current: null,
  solar_power: null, light_intensity_lux: null, temperature: null,
  buzzer_active: false, alarm_code: 'NONE'
}

const makeHistory = () => Array.from({ length: 24 }, (_, i) => ({
  time: `${String(i).padStart(2, '0')}:00`,
  voltage: 0, ldr: 0, power: 0
}))

export default function App() {
  const [page, setPage] = useState<Page>('Overview')
  const [dark, setDark] = useState(false)
  const [telemetry, setTelemetry] = useState<Telemetry>(defaultTelemetry)
  const [connected, setConnected] = useState(false)
  const [connecting, setConnecting] = useState(false)
  const [baud, setBaud] = useState(9600)
  const [incoming, setIncoming] = useState<string[]>([])
  const [outgoing, setOutgoing] = useState<string[]>([])
  const [error, setError] = useState('')
  const [manual, setManual] = useState(false)
  const [horizontal, setHorizontal] = useState(90)
  const [vertical, setVertical] = useState(45)
  const [history] = useState(makeHistory)
  const [wifiAvailable, setWifiAvailable] = useState(false)
  const portRef = useRef<any>(null)
  const readerRef = useRef<any>(null)

  useEffect(() => {
    document.documentElement.dataset.theme = dark ? 'dark' : 'light'
  }, [dark])

  const addIncoming = (line: string) => {
    setIncoming(prev => [line, ...prev].slice(0, 20))
    try {
      const data = JSON.parse(line)
      if (data.type === 'telemetry') setTelemetry(data)
    } catch {
      // Keep raw serial output visible for diagnostics.
    }
  }

  const connectSerial = async () => {
    setError('')
    if (!navigator.serial) {
      setError('Web Serial is unavailable. Use Chrome or Edge on HTTPS or localhost.')
      return
    }
    setConnecting(true)
    try {
      const port = await navigator.serial.requestPort()
      await port.open({ baudRate: baud })
      portRef.current = port
      setConnected(true)
      setWifiAvailable(false)
      const reader = port.readable.getReader()
      readerRef.current = reader
      const decoder = new TextDecoder()
      let buffer = ''
      while (true) {
        const { value, done } = await reader.read()
        if (done) break
        buffer += decoder.decode(value, { stream: true })
        let newline = buffer.indexOf('\n')
        while (newline >= 0) {
          const line = buffer.slice(0, newline).trim()
          buffer = buffer.slice(newline + 1)
          if (line) addIncoming(line)
          newline = buffer.indexOf('\n')
        }
      }
    } catch (e: any) {
      setError(e?.message || 'Could not open the serial port.')
      setConnected(false)
    } finally {
      setConnecting(false)
    }
  }

  const disconnectSerial = async () => {
    try {
      await readerRef.current?.cancel()
      await portRef.current?.close()
    } catch (e: any) {
      setError(e?.message || 'Serial port could not close cleanly.')
    } finally {
      readerRef.current = null
      portRef.current = null
      setConnected(false)
    }
  }

  const sendCommand = async (command: Record<string, unknown>) => {
    if (!connected || !portRef.current?.writable) {
      setError('USB is not connected. Connect Arduino before sending commands.')
      return
    }
    const line = JSON.stringify({ type: 'command', ...command })
    setOutgoing(prev => [line, ...prev].slice(0, 20))
    const writer = portRef.current.writable.getWriter()
    await writer.write(new TextEncoder().encode(line + '\n'))
    writer.releaseLock()
  }

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark"><Sun size={20} /></div>
          <div><strong>SOLARTRACK</strong><span>Energy intelligence</span></div>
        </div>
        <nav>
          {navItems.map(({ label, icon: Icon }) => (
            <button key={label} className={page === label ? 'nav-active' : ''} onClick={() => setPage(label)}>
              <Icon size={18} /><span>{label}</span>
            </button>
          ))}
        </nav>
        <div className="sidebar-foot">
          <div className={`device-dot ${connected ? 'online' : ''}`} />
          <div><strong>{connected ? 'Arduino connected' : 'Device disconnected'}</strong><span>{connected ? 'USB serial active' : 'Demo interface'}</span></div>
        </div>
      </aside>

      <main>
        <header className="topbar">
          <button className="icon-button"><ChevronLeft size={18} /></button>
          <div className="topbar-title"><span>Systems</span><b>/</b><strong>{page}</strong></div>
          <div className="top-actions">
            <button className="icon-button" onClick={() => setDark(v => !v)}>{dark ? <Sun size={18} /> : <Moon size={18} />}</button>
            <button className="icon-button"><Bell size={18} /><i /></button>
            <div className="avatar">NL</div>
          </div>
        </header>

        <div className="content">
          {page === 'Overview' && (
            <Overview telemetry={telemetry} connected={connected} dark={dark} history={history} />
          )}
          {page === 'Sunlight' && <Sunlight telemetry={telemetry} history={history} />}
          {page === 'Performance' && <Performance telemetry={telemetry} history={history} />}
          {page === 'Controls' && (
            <Controls telemetry={telemetry} connected={connected} manual={manual} setManual={setManual}
              horizontal={horizontal} setHorizontal={setHorizontal} vertical={vertical}
              setVertical={setVertical} sendCommand={sendCommand} />
          )}
          {page === 'Alarms' && <Alarms telemetry={telemetry} />}
          {page === 'Analytics' && <Analytics history={history} />}
          {page === 'Connection' && (
            <Connection connected={connected} connecting={connecting} baud={baud} setBaud={setBaud}
              connectSerial={connectSerial} disconnectSerial={disconnectSerial} incoming={incoming}
              outgoing={outgoing} error={error} wifiAvailable={wifiAvailable} />
          )}
          {page === 'Settings' && <SettingsPage />}
        </div>
      </main>
    </div>
  )
}

function Overview({ telemetry, connected, dark, history }: { telemetry: Telemetry; connected: boolean; dark: boolean; history: any[] }) {
  const ldrValues = Object.values(telemetry.ldr)
  const avg = ldrValues.length ? Math.round(ldrValues.reduce((a, b) => a + b, 0) / 4) : 0
  const cards = [
    { title: 'Solar voltage', value: telemetry.solar_voltage == null ? 'Not installed' : `${telemetry.solar_voltage.toFixed(2)} V`, icon: Zap, tone: 'yellow' },
    { title: 'Solar current', value: telemetry.solar_current == null ? 'Not installed' : `${telemetry.solar_current.toFixed(2)} A`, icon: Gauge, tone: 'blue' },
    { title: 'Solar power', value: telemetry.solar_power == null ? 'Not installed' : `${telemetry.solar_power.toFixed(1)} W`, icon: CircleGauge, tone: 'green' },
    { title: 'Average LDR', value: `${avg} ADC`, icon: Lightbulb, tone: 'orange' },
  ]
  return (
    <>
      <div className="page-heading">
        <div><p>Monday, December 11</p><h1>System overview</h1></div>
        <div className="status-pill"><span className={connected ? 'live' : ''} />{connected ? 'Connected' : 'Disconnected'}</div>
      </div>
      <div className="metric-grid">
        {cards.map(({ title, value, icon: Icon, tone }) => (
          <motion.div className="metric-card" key={title} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}>
            <div className={`metric-icon ${tone}`}><Icon size={20} /></div>
            <div><span>{title}</span><strong>{value}</strong></div>
          </motion.div>
        ))}
      </div>
      <div className="overview-grid">
        <section className="panel tracker-panel">
          <div className="panel-heading"><div><span>Live position</span><h2>Tracker visualization</h2></div><div className="mode-tag">{telemetry.mode}</div></div>
          <TrackerVisual telemetry={telemetry} dark={dark} />
          <div className="angle-row">
            <div><span>Horizontal</span><strong>{telemetry.horizontal_angle}°</strong></div>
            <div><span>Vertical</span><strong>{telemetry.vertical_angle}°</strong></div>
            <div><span>Tracking</span><strong>{telemetry.tracking ? 'Active' : 'Stopped'}</strong></div>
          </div>
        </section>
        <section className="panel chart-panel">
          <div className="panel-heading"><div><span>24-hour trend</span><h2>Solar voltage</h2></div><span className="chart-unit">VOLTS</span></div>
          <div className="chart-wrap">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={history}>
                <defs><linearGradient id="voltage" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#f5b800" stopOpacity={0.28}/><stop offset="100%" stopColor="#f5b800" stopOpacity={0}/></linearGradient></defs>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--grid)" />
                <XAxis dataKey="time" tick={{ fill: 'var(--muted)', fontSize: 11 }} axisLine={false} tickLine={false} interval={5} />
                <YAxis tick={{ fill: 'var(--muted)', fontSize: 11 }} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={{ borderRadius: 12, border: '1px solid var(--border)', background: 'var(--panel)' }} />
                <Area type="monotone" dataKey="voltage" stroke="#f5b800" strokeWidth={2.5} fill="url(#voltage)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </section>
      </div>
    </>
  )
}

function TrackerVisual({ telemetry, dark }: { telemetry: Telemetry; dark: boolean }) {
  const h = (telemetry.horizontal_angle - 90) * 0.25
  const v = (telemetry.vertical_angle - 45) * 0.18
  return (
    <div className={`tracker-stage ${dark ? 'dark-stage' : ''}`}>
      <motion.div className="sun-orb" animate={{ y: [0, -5, 0] }} transition={{ duration: 4, repeat: Infinity }}>☀</motion.div>
      <svg viewBox="0 0 520 260" role="img" aria-label="Animated solar tracker">
        <defs><linearGradient id="panelFill" x1="0" y1="0" x2="1" y2="1"><stop stopColor="#26384f"/><stop offset="1" stopColor="#101827"/></linearGradient></defs>
        <ellipse cx="260" cy="226" rx="150" ry="18" fill="var(--tracker-shadow)" />
        <path d="M260 218 L260 145" stroke="#9aa6b2" strokeWidth="10" strokeLinecap="round" />
        <g transform={`translate(260 140) rotate(${h}) skewY(${v})`}>
          <rect x="-112" y="-55" width="224" height="110" rx="9" fill="url(#panelFill)" stroke="#d0dae5" strokeWidth="3" />
          {[[-72,-55],[-24,-55],[24,-55],[72,-55]].map(([x]) => <line key={x} x1={x} y1="-55" x2={x} y2="55" stroke="#4c5d70" strokeWidth="2"/>)}
          {[-18,18].map(y => <line key={y} x1="-112" y1={y} x2="112" y2={y} stroke="#4c5d70" strokeWidth="2"/>)}
          <rect x="-116" y="-59" width="232" height="118" rx="12" fill="none" stroke="#ffe16b" strokeOpacity=".55" />
        </g>
        <circle cx="260" cy="142" r="13" fill="#cbd5df" />
      </svg>
      <div className="tracking-rays"><i /><i /><i /></div>
    </div>
  )
}

function Sunlight({ telemetry, history }: { telemetry: Telemetry; history: any[] }) {
  const ldr = telemetry.ldr
  const left = Math.round((ldr.top_left + ldr.bottom_left) / 2)
  const right = Math.round((ldr.top_right + ldr.bottom_right) / 2)
  const top = Math.round((ldr.top_left + ldr.top_right) / 2)
  const bottom = Math.round((ldr.bottom_left + ldr.bottom_right) / 2)
  const strongest = left > right ? 'LEFT' : right > left ? 'RIGHT' : 'BALANCED'
  return (
    <>
      <div className="page-heading"><div><p>Sensor array</p><h1>Sunlight monitoring</h1></div></div>
      <div className="ldr-layout">
        <section className="panel ldr-map">
          <div className="panel-heading"><div><span>4-zone sensor</span><h2>LDR readings</h2></div><span className="chart-unit">ADC</span></div>
          <div className="ldr-grid">
            {[['Top left', ldr.top_left], ['Top right', ldr.top_right], ['Bottom left', ldr.bottom_left], ['Bottom right', ldr.bottom_right]].map(([name, value]) => (
              <div className="ldr-cell" key={String(name)}><Lightbulb size={18}/><span>{name}</span><strong>{value}</strong><small>ADC</small></div>
            ))}
            <div className="sun-center"><Sun size={30}/></div>
          </div>
        </section>
        <section className="panel">
          <div className="panel-heading"><div><span>Calculated averages</span><h2>Sun position</h2></div></div>
          <div className="direction-list">
            {[['Left', left], ['Right', right], ['Top', top], ['Bottom', bottom]].map(([name, value]) => (
              <div key={String(name)}><span>{name}</span><div><i style={{ width: `${Math.min(Number(value) / 10, 100)}%` }}/></div><strong>{value}</strong></div>
            ))}
          </div>
          <div className="strongest"><span>Strongest direction</span><strong>{strongest}</strong></div>
        </section>
      </div>
      <section className="panel chart-large">
        <div className="panel-heading"><div><span>Light array history</span><h2>Sensor readings</h2></div></div>
        <div className="chart-wrap">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={history}><CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--grid)" /><XAxis dataKey="time" tick={{fill:'var(--muted)',fontSize:11}} axisLine={false} tickLine={false}/><YAxis tick={{fill:'var(--muted)',fontSize:11}} axisLine={false} tickLine={false}/><Tooltip/><Area type="monotone" dataKey="ldr" stroke="#f5b800" fill="#f5b800" fillOpacity={.12}/></AreaChart>
          </ResponsiveContainer>
        </div>
      </section>
    </>
  )
}

function Performance({ telemetry, history }: { telemetry: Telemetry; history: any[] }) {
  return (
    <>
      <div className="page-heading"><div><p>Electrical monitoring</p><h1>Solar performance</h1></div></div>
      <div className="metric-grid">
        {[['Voltage', telemetry.solar_voltage, 'V'], ['Current', telemetry.solar_current, 'A'], ['Power', telemetry.solar_power, 'W'], ['Energy', null, 'Wh']].map(([title, value, unit]) => (
          <div className="metric-card" key={String(title)}><div className="metric-icon yellow"><Zap size={20}/></div><div><span>{title}</span><strong>{value == null ? 'Not installed' : `${value} ${unit}`}</strong></div></div>
        ))}
      </div>
      <section className="panel chart-large">
        <div className="panel-heading"><div><span>Performance history</span><h2>Voltage & power</h2></div></div>
        <div className="chart-wrap">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={history}><defs><linearGradient id="power" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#38a169" stopOpacity=".25"/><stop offset="1" stopColor="#38a169" stopOpacity="0"/></linearGradient></defs><CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--grid)"/><XAxis dataKey="time" tick={{fill:'var(--muted)',fontSize:11}} axisLine={false} tickLine={false}/><YAxis tick={{fill:'var(--muted)',fontSize:11}} axisLine={false} tickLine={false}/><Tooltip/><Area type="monotone" dataKey="power" stroke="#38a169" fill="url(#power)"/></AreaChart>
          </ResponsiveContainer>
        </div>
      </section>
    </>
  )
}

function Controls({ connected, manual, setManual, horizontal, setHorizontal, vertical, setVertical, sendCommand }: any) {
  const enabled = connected && manual
  return (
    <>
      <div className="page-heading"><div><p>Device operation</p><h1>Tracker controls</h1></div><div className={`status-pill ${enabled ? '' : 'muted'}`}><span/> {enabled ? 'Manual ready' : 'Manual locked'}</div></div>
      <div className="controls-layout">
        <section className="panel">
          <div className="panel-heading"><div><span>Operating mode</span><h2>Tracking mode</h2></div></div>
          <div className="mode-toggle">
            <button className={!manual ? 'active' : ''} onClick={() => { setManual(false); sendCommand({ command: 'SET_MODE', mode: 'automatic' }) }}><Sun size={20}/>Automatic</button>
            <button className={manual ? 'active' : ''} onClick={() => { setManual(true); sendCommand({ command: 'SET_MODE', mode: 'manual' }) }}><Cpu size={20}/>Manual</button>
          </div>
          <div className="control-actions">
            <button onClick={() => sendCommand({ command: 'START_AUTO' })} disabled={!connected}><Power size={18}/>Start tracking</button>
            <button onClick={() => sendCommand({ command: 'STOP' })} disabled={!connected}><Power size={18}/>Stop</button>
          </div>
        </section>
        <section className="panel joystick-panel">
          <div className="panel-heading"><div><span>Manual movement</span><h2>Directional control</h2></div></div>
          <div className="joystick">
            <button className="up" disabled={!enabled} onClick={() => sendCommand({ command: 'MOVE', direction: 'up' })}><ChevronUp/></button>
            <button className="left" disabled={!enabled} onClick={() => sendCommand({ command: 'MOVE', direction: 'left' })}><ChevronLeft/></button>
            <button className="center" disabled={!enabled} onClick={() => sendCommand({ command: 'CENTER' })}><RotateCcw/></button>
            <button className="right" disabled={!enabled} onClick={() => sendCommand({ command: 'MOVE', direction: 'right' })}><ChevronRight/></button>
            <button className="down" disabled={!enabled} onClick={() => sendCommand({ command: 'MOVE', direction: 'down' })}><ChevronDown/></button>
          </div>
        </section>
        <section className="panel angle-panel">
          <div className="panel-heading"><div><span>Servo position</span><h2>Angle control</h2></div></div>
          <label><span>Horizontal <strong>{horizontal}°</strong></span><input type="range" min="0" max="180" value={horizontal} disabled={!enabled} onChange={e => setHorizontal(Number(e.target.value))} onMouseUp={() => sendCommand({ command: 'SET_ANGLE', axis: 'horizontal', angle: horizontal })}/></label>
          <label><span>Vertical <strong>{vertical}°</strong></span><input type="range" min="0" max="180" value={vertical} disabled={!enabled} onChange={e => setVertical(Number(e.target.value))} onMouseUp={() => sendCommand({ command: 'SET_ANGLE', axis: 'vertical', angle: vertical })}/></label>
        </section>
      </div>
    </>
  )
}

function Alarms({ telemetry }: { telemetry: Telemetry }) {
  const active = telemetry.alarm_code !== 'NONE'
  return (
    <>
      <div className="page-heading"><div><p>Safety management</p><h1>Alarms & alerts</h1></div></div>
      <div className="alarms-layout">
        <section className={`panel alarm-status ${active ? 'alarm-active' : ''}`}>
          <div className="alarm-symbol"><AlertTriangle size={28}/></div>
          <div><span>Active alarm</span><h2>{active ? telemetry.alarm_code : 'No active alarms'}</h2><p>{active ? 'The Arduino remains responsible for physical buzzer safety.' : 'All monitored hardware conditions are normal.'}</p></div>
        </section>
        <section className="panel">
          <div className="panel-heading"><div><span>Event log</span><h2>Alarm history</h2></div></div>
          <div className="empty-state"><Database size={24}/><strong>No recorded alarms</strong><span>Real alarm events will appear after a device is connected.</span></div>
        </section>
      </div>
    </>
  )
}

function Analytics({ history }: { history: any[] }) {
  return (
    <>
      <div className="page-heading"><div><p>Historical data</p><h1>Analytics</h1></div><select className="range-select" aria-label="Analytics range"><option>Last 24 hours</option><option>Last hour</option><option>Last 7 days</option><option>Custom range</option></select></div>
      <section className="panel chart-large">
        <div className="panel-heading"><div><span>Hardware telemetry</span><h2>Communication history</h2></div></div>
        <div className="chart-wrap">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={history}><CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--grid)"/><XAxis dataKey="time" tick={{fill:'var(--muted)',fontSize:11}} axisLine={false} tickLine={false}/><YAxis tick={{fill:'var(--muted)',fontSize:11}} axisLine={false} tickLine={false}/><Tooltip/><Area type="monotone" dataKey="ldr" stroke="#6d72d6" fill="#6d72d6" fillOpacity=".12"/><Area type="monotone" dataKey="power" stroke="#38a169" fill="none"/></AreaChart>
          </ResponsiveContainer>
        </div>
      </section>
    </>
  )
}

function Connection({ connected, connecting, baud, setBaud, connectSerial, disconnectSerial, incoming, outgoing, error, wifiAvailable }: any) {
  const serialSupported = typeof navigator !== 'undefined' && Boolean(navigator.serial)
  return (
    <>
      <div className="page-heading"><div><p>Hardware link</p><h1>Device connection</h1></div></div>
      {error && <div className="error-banner"><AlertTriangle size={18}/>{error}</div>}
      <div className="connection-grid">
        <section className="panel connection-card">
          <div className="connection-heading"><div className="connection-icon"><Radio size={22}/></div><div><span>USB serial</span><h2>Arduino Uno</h2></div><div className={`connection-state ${connected ? 'on' : ''}`}><i/> {connected ? 'Connected' : 'Disconnected'}</div></div>
          <div className="form-row"><label>Baud rate<select value={baud} onChange={e => setBaud(Number(e.target.value))}><option value={9600}>9600</option><option value={115200}>115200</option></select></label></div>
          <div className="connection-actions">
            <button className="primary" onClick={connectSerial} disabled={connected || connecting}>{connecting ? 'Connecting...' : 'Connect Arduino'}</button>
            <button onClick={disconnectSerial} disabled={!connected}>Disconnect</button>
          </div>
          {!serialSupported && <div className="compatibility">Chrome or Edge is required for Web Serial. An optional local Python serial bridge can be used in unsupported browsers.</div>}
          <div className="comm-meta"><span>Serial communication</span><strong>{connected ? 'Active' : 'Idle'}</strong><span>Last message</span><strong>{incoming.length ? 'Just now' : 'No data'}</strong></div>
        </section>
        <section className="panel connection-card">
          <div className="connection-heading"><div className="connection-icon wifi"><Wifi size={22}/></div><div><span>Wi-Fi / HTTP</span><h2>ESP32 gateway</h2></div><div className="future-state">Future integration</div></div>
          <div className="form-row two">
            <label>Device IP address<input placeholder="192.168.1.50" disabled/></label>
            <label>Request timeout<select disabled><option>5 seconds</option></select></label>
          </div>
          <div className="wifi-status"><div><span>Wi-Fi status</span><strong>{wifiAvailable ? 'Connected' : 'Available for future device integration'}</strong></div><button disabled>Test connection</button></div>
        </section>
      </div>
      <div className="terminal-grid">
        <section className="panel terminal"><div className="panel-heading"><div><span>Arduino to dashboard</span><h2>Incoming telemetry</h2></div></div><div className="terminal-lines">{incoming.length ? incoming.map((line: string, i: number) => <code key={i}><i>RX</i>{line}</code>) : <code className="placeholder">Waiting for serial data...</code>}</div></section>
        <section className="panel terminal"><div className="panel-heading"><div><span>Dashboard to Arduino</span><h2>Outgoing commands</h2></div></div><div className="terminal-lines">{outgoing.length ? outgoing.map((line: string, i: number) => <code key={i}><i>TX</i>{line}</code>) : <code className="placeholder">No commands sent.</code>}</div></section>
      </div>
    </>
  )
}

function SettingsPage() {
  return (
    <>
      <div className="page-heading"><div><p>System configuration</p><h1>Settings</h1></div></div>
      <div className="settings-grid">
        <section className="panel"><div className="panel-heading"><div><span>Identity</span><h2>Device</h2></div></div><div className="settings-form"><label>Device name<input defaultValue="Rooftop Tracker"/></label><label>Device ID<input defaultValue="SOLARTRACK-001"/></label></div></section>
        <section className="panel"><div className="panel-heading"><div><span>Safety thresholds</span><h2>Electrical limits</h2></div></div><div className="settings-form"><label>Low voltage warning<input type="number" defaultValue={4.8}/></label><label>Overvoltage threshold<input type="number" defaultValue={7.2}/></label></div></section>
        <section className="panel"><div className="panel-heading"><div><span>Servo boundaries</span><h2>Movement limits</h2></div></div><div className="settings-form"><label>Horizontal minimum<input type="number" defaultValue={20}/></label><label>Horizontal maximum<input type="number" defaultValue={160}/></label><label>Vertical minimum<input type="number" defaultValue={20}/></label><label>Vertical maximum<input type="number" defaultValue={100}/></label></div></section>
      </div>
    </>
  )
}
