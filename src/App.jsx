import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Play, Square, Pause, Map, Settings2, Satellite, Route, Gauge,
  Wifi, WifiOff, Target, Crosshair, MoveRight
} from "lucide-react";

/* ---------- Tiny UI helpers ---------- */
const Pill = ({ children, className = "" }) => (
  <span className={`px-2 py-0.5 rounded-full text-xs font-medium border ${className}`}>
    {children}
  </span>
);

const Section = ({ title, icon, children, right }) => (
  <div className="rounded-2xl border p-4 shadow-sm bg-white">
    <div className="flex items-center justify-between mb-3">
      <div className="flex items-center gap-2">
        {icon}
        <h3 className="font-semibold text-gray-800">{title}</h3>
      </div>
      {right}
    </div>
    {children}
  </div>
);

/* ---------- Markers ---------- */
const RobotMarker = ({ x, y, heading = 0 }) => {
  const deg = (heading * 180) / Math.PI || 0;
  return (
    <g transform={`translate(${x},${y}) rotate(${deg})`}>
      {/* body */}
      <rect x={-14} y={-10} width={28} height={20} rx={6}
            fill="#e5e7eb" stroke="#111827" strokeWidth={1} />
      {/* wheels */}
      <circle cx={-10} cy={12} r={3} fill="#111827" />
      <circle cx={10} cy={12} r={3} fill="#111827" />
      {/* mast */}
      <rect x={-2} y={-20} width={4} height={10} rx={2} fill="#9ca3af" />
      {/* lux sensor at nose */}
      <circle cx={16} cy={0} r={5} fill="#f59e0b" stroke="#111827" strokeWidth={1} />
      <polygon points="16,0 34,-6 34,6" fill="#fbbf24" opacity="0.25" />
      <circle r={2.5} fill="#111827" />
    </g>
  );
};

const SensorMarker = ({ x, y, id }) => (
  <g transform={`translate(${x},${y})`}>
    <rect x={-10} y={-8} width={20} height={16} rx={4}
          fill="#f3f4f6" stroke="#111827" strokeWidth={1}/>
    <circle cx={10} cy={0} r={4} fill="#f59e0b" stroke="#111827" strokeWidth={1}/>
    <text x={0} y={-12} textAnchor="middle" fontSize={9} fill="#fff" opacity="0.9">{id}</text>
  </g>
);

/* ---------- Helpers ---------- */
const genPoints = (cols = 12, rows = 8) => {
  const pts = [];
  let id = 1;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      pts.push({ id: id++, row: r, col: c, status: "idle", lux: null });
    }
  }
  return { pts, cols, rows };
};

const luxFromSensors = (sensors, nx, ny) => {
  const alpha = 2.2; // falloff power
  let num = 0, den = 0;
  sensors.forEach(s => {
    const dx = nx - s.x, dy = ny - s.y;
    const d = Math.sqrt(dx*dx + dy*dy) + 0.001;
    const w = 1 / Math.pow(d, alpha);
    num += w * s.lux;
    den += w;
  });
  return den > 0 ? Math.round(num / den) : null;
};

/* ---------- Fake robot (demo) ---------- */
const useFakeRobot = () => {
  const [connected, setConnected] = useState(false);
  const [fix, setFix] = useState("FLOAT");
  const [battery, setBattery] = useState(92);
  const [robotPos, setRobotPos] = useState({ x: 0.1, y: 0.1, heading: 0 });
  const [speed, setSpeed] = useState(0);

  useEffect(() => {
    if (!connected) return;
    const t = setInterval(() => setBattery(b => Math.max(0, b - 0.02)), 1000);
    return () => clearInterval(t);
  }, [connected]);

  const moveTo = (nx, ny) => {
    if (!connected) return Promise.reject("Not connected");
    return new Promise((resolve) => {
      const steps = 50;                // keep slow, smooth
      const dx = (nx - robotPos.x) / steps;
      const dy = (ny - robotPos.y) / steps;
      let i = 0;
      setSpeed(1.2);
      const int = setInterval(() => {
        i++;
        setRobotPos(p => ({ x: p.x + dx, y: p.y + dy, heading: Math.atan2(dy, dx) }));
        if (i >= steps) {
          clearInterval(int);
          setSpeed(0);
          resolve(true);
        }
      }, 30);
    });
  };

  // Slow, eased rotation that respects duration; can force one-way rotation for visibility
  const rotateTo = (targetHeadingRad, durationMs = 7000, { shortest = false } = {}) => {
    if (!connected) return Promise.resolve(true);

    return new Promise((resolve) => {
      const start = performance.now();
      const startHeading = robotPos.heading;

      // Compute delta
      let delta = targetHeadingRad - startHeading;
      if (shortest) {
        // Wrap to [-PI, PI]
        delta = ((delta + Math.PI) % (2 * Math.PI)) - Math.PI;
      } else {
        // Force forward rotation so it always looks visible
        while (delta <= 0) delta += 2 * Math.PI;
      }

      // Smooth cubic ease in/out
      const easeInOutCubic = (t) =>
        t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;

      const step = (now) => {
        const t = Math.min(1, (now - start) / durationMs);
        const eased = easeInOutCubic(t);
        setRobotPos((p) => ({ ...p, heading: startHeading + delta * eased }));
        if (t < 1) {
          requestAnimationFrame(step);
        } else {
          setRobotPos((p) => ({ ...p, heading: startHeading + delta })); // snap exact
          resolve(true);
        }
      };

      requestAnimationFrame(step);
    });
  };

  return {
    connected, setConnected, fix, setFix,
    battery: Math.round(battery * 10) / 10,
    robotPos, speed,
    moveTo, rotateTo,
    setRobotPos, // expose for advanced uses if needed
  };
// rotate 360° slowly and measure at intervals
const rotateSweep = async (durationMs = 8000, intervalDeg = 30, measureFn) => {
  if (!connected) return;
  
  const startHeading = robotPos.heading;
  const totalRotation = 2 * Math.PI; // full circle
  const startTime = performance.now();
  
  const ease = t => t; // linear, can change to easeInOut
  
  let lastMeasureDeg = -intervalDeg; // so we measure at 0° immediately
  
  return new Promise((resolve) => {
    const step = (now) => {
      const elapsed = now - startTime;
      const t = Math.min(1, elapsed / durationMs);
      const newHeading = startHeading + totalRotation * ease(t);
      
      setRobotPos(p => ({ ...p, heading: newHeading }));
      
      // Convert to degrees [0..360)
      const deg = ((newHeading * 180 / Math.PI) % 360 + 360) % 360;
      if (deg - lastMeasureDeg >= intervalDeg || deg < lastMeasureDeg) {
        lastMeasureDeg = deg;
        if (measureFn) measureFn(Math.round(deg));
      }
      
      if (t < 1) {
        requestAnimationFrame(step);
      } else {
        resolve();
      }
    };
    requestAnimationFrame(step);
  });
};

};

/* ---------- App ---------- */
export default function App() {
  const { pts, cols, rows } = useMemo(() => genPoints(12, 8), []);
  const [points, setPoints] = useState(pts);
  const [selectedPoint, setSelectedPoint] = useState(null);
  const [queue, setQueue] = useState([]);
  const [running, setRunning] = useState(false);
  const [autoMeasure, setAutoMeasure] = useState(true);
  const [log, setLog] = useState([]);

  // Multi-sensor (T‑10A mode)
  const [multiMode, setMultiMode] = useState(false);
  const [sensors, setSensors] = useState([
    { id: "S1", x: 0.05, y: 0.05, lux: 520 },
    { id: "S2", x: 0.95, y: 0.05, lux: 525 },
    { id: "S3", x: 0.05, y: 0.95, lux: 510 },
    { id: "S4", x: 0.95, y: 0.95, lux: 515 },
    { id: "S5", x: 0.50, y: 0.10, lux: 530 },
    { id: "S6", x: 0.50, y: 0.90, lux: 528 },
  ]);

  const pitchRef = useRef(null);
  const robot = useFakeRobot();

  const appendLog = (msg) =>
    setLog(l => [{ ts: new Date().toLocaleTimeString(), msg }, ...l].slice(0, 120));

  const normalizedForPoint = (p) => {
    const nx = 0.05 + (p.col + 0.5) / cols * 0.9;
    const ny = 0.05 + (p.row + 0.5) / rows * 0.9;
    return { nx, ny };
  };

  /* ---------- angle helpers ---------- */
  const ANGLES = [90, 180, 0, 270]; // order you wanted

  // store center/angle lux per point
  const setAngleAtPoint = (pointId, angleDegOrNull, lux) => {
    setPoints(prev => prev.map(p => {
      if (p.id !== pointId) return p;
      const angles = {
        center: null, a0: null, a90: null, a180: null, a270: null,
        ...(p.angles || {})
      };
      const key = angleDegOrNull == null ? "center" : `a${angleDegOrNull}`;
      angles[key] = lux;
      const status = angles.center != null ? "measured" : p.status;
      return { ...p, angles, lux: angles.center ?? p.lux, status };
    }));
  };

  /* ---------- Multi-sensor burst measure ---------- */
  const burstMeasureAll = () => {
    const jittered = sensors.map(s => ({
      ...s,
      lux: s.lux + Math.round((Math.random() - 0.5) * 12)
    }));
    setPoints(prev => prev.map(p => {
      const { nx, ny } = normalizedForPoint(p);
      const lux = luxFromSensors(jittered, nx, ny);
      return { ...p, lux, status: "measured" };
    }));
    appendLog(`Multi-sensor burst captured at ${new Date().toLocaleTimeString()}`);
  };

  /* ---------- queue helpers ---------- */
  const enqueueGoTo = (p) => {
    setQueue(q => [...q, { id: crypto.randomUUID(), action: "GOTO", payload: { pointId: p.id } }]);
    appendLog(`Queued: Go to point #${p.id}`);
  };

  const enqueueMeasure = (p, angle = null) => {
    setQueue(q => [...q, { id: crypto.randomUUID(), action: "MEASURE", payload: { pointId: p.id, angle } }]);
    appendLog(`Queued: Measure at #${p.id}${angle != null ? `, ${angle}°` : ""}`);
  };

  /* ---------- processor ---------- */
  const processNext = async () => {
    if (!robot.connected || queue.length === 0) return;

    const [job, ...rest] = queue;
    setQueue(rest);

    const p = points.find(x => x.id === job.payload.pointId);
    if (!p) return;

    if (job.action === "GOTO") {
      const { nx, ny } = normalizedForPoint(p);
      appendLog(`Executing: GOTO #${p.id}`);
      await robot.moveTo(nx, ny);
      appendLog(`Arrived: #${p.id}`);

      // If autoMeasure and next job isn't already a MEASURE for this point, add center
      if (autoMeasure) {
        setQueue(q => {
          const next = q[0];
          const needs = !(next && next.action === "MEASURE" && next.payload.pointId === p.id);
          return needs
            ? [{ id: crypto.randomUUID(), action: "MEASURE", payload: { pointId: p.id, angle: null } }, ...q]
            : q;
        });
      }
      return;
    }

    if (job.action === "MEASURE") {
      const angle = job.payload?.angle ?? null; // null => center
      appendLog(`Measuring at #${p.id}${angle != null ? `, ${angle}°` : ""}...`);

      // Visual slow rotation for angled measurements (very visible)
      if (angle != null) {
        const target = (angle * Math.PI) / 180;
        await robot.rotateTo(target, 7000, { shortest: false }); // 7s, always forward so the sweep is obvious
      }

      // Simulated lux reading
      const base = Math.round(500 + 500 * Math.sin(p.row) + 50 * (Math.random() - 0.5));
      const bias = angle == null ? 0 : Math.round(30 * Math.cos((angle * Math.PI) / 180 + p.col * 0.2));
      const lux = base + bias;

      setAngleAtPoint(p.id, angle, lux);
      appendLog(`Lux @#${p.id}${angle != null ? ` (${angle}°)` : ""}: ${lux} lx`);
      return;
    }
  };

  useEffect(() => {
    if (!running) return;
    const t = setInterval(processNext, 500); // slower cadence so you see the rotation clearly
    return () => clearInterval(t);
  }, [running, queue, robot.connected]);

  const onPointClick = (p) => setSelectedPoint(p);

  /* ---------- SNAKE path queueing with center + 4 angles ---------- */
  const queueAll96 = () => {
    const snakeOrdered = [];
    for (let r = 0; r < rows; r++) {
      const rowPts = points.filter(p => p.row === r).sort((a,b)=>a.col-b.col);
      if (r % 2 === 1) rowPts.reverse(); // reverse every second row
      snakeOrdered.push(...rowPts);
    }

    const jobs = snakeOrdered.flatMap((p) => ([
      { id: crypto.randomUUID(), action: "GOTO",    payload: { pointId: p.id } },
      { id: crypto.randomUUID(), action: "MEASURE", payload: { pointId: p.id, angle: null } }, // center
      ...ANGLES.map(a => ({
        id: crypto.randomUUID(),
        action: "MEASURE",
        payload: { pointId: p.id, angle: a }
      })),
    ]));

    setQueue(q => [...q, ...jobs]);
    appendLog(`Queued snake path (center + ${ANGLES.length} angles) for ${snakeOrdered.length} points.`);
  };

  const resetGrid = () => {
    setPoints(prev => prev.map(x => ({ ...x, status: "idle", lux: null, angles: {} })));
    setQueue([]);
    setSelectedPoint(null);
    appendLog("Reset grid and cleared queue.");
  };

  const WIDTH = 800, HEIGHT = 520;

  return (
    <div className="min-h-screen bg-gray-50 text-gray-900 p-4 md:p-8">
      <div className="max-w-7xl mx-auto grid grid-cols-1 xl:grid-cols-3 gap-6">
        {/* LEFT: Pitch / Map */}
        <div className="xl:col-span-2 space-y-6">
          <Section
            title="Pitch Map – 96 Points"
            icon={<Map className="w-4 h-4" />}
            right={
              <div className="flex items-center gap-2">
                <Pill className="border-gray-300 bg-gray-50">{cols}×{rows} grid</Pill>
                <Pill className={robot.connected ? "border-green-300 bg-green-50 text-green-700" : "border-red-300 bg-red-50 text-red-700"}>
                  {robot.connected
                    ? <span className="inline-flex items-center gap-1"><Wifi className="w-3 h-3" /> Connected</span>
                    : <span className="inline-flex items-center gap-1"><WifiOff className="w-3 h-3" /> Disconnected</span>}
                </Pill>
                <Pill className="border-indigo-300 bg-indigo-50 text-indigo-700 inline-flex items-center gap-1">
                  <Satellite className="w-3 h-3" /> RTK: {robot.fix}
                </Pill>
              </div>
            }
          >
            <div className="relative overflow-hidden rounded-2xl border bg-gradient-to-b from-emerald-900 to-emerald-700">
              <svg ref={pitchRef} viewBox={`0 0 ${WIDTH} ${HEIGHT}`} className="w-full h-[420px] md:h-[520px]">
                {/* Pitch border */}
                <rect x={20} y={20} width={WIDTH - 40} height={HEIGHT - 40}
                      fill="none" stroke="white" strokeWidth={3} rx={16} />
                {/* Halfway */}
                <line x1={WIDTH/2} y1={20} x2={WIDTH/2} y2={HEIGHT-20} stroke="white" strokeWidth={2} />
                {/* Center circle */}
                <circle cx={WIDTH/2} cy={HEIGHT/2} r={60} fill="none" stroke="white" strokeWidth={2} />

                {/* 96 points */}
                {points.map((p) => {
                  const marginX = 40, marginY = 40;
                  const innerW = WIDTH - marginX * 2;
                  const innerH = HEIGHT - marginY * 2;
                  const x = marginX + (p.col + 0.5) * (innerW / cols);
                  const y = marginY + (p.row + 0.5) * (innerH / rows);
                  const isSelected = selectedPoint?.id === p.id;
                  const measured = p.status === "measured";
                  return (
                    <g key={p.id} onClick={() => onPointClick(p)} className="cursor-pointer">
                      <circle cx={x} cy={y} r={isSelected ? 8 : 6}
                              fill={measured ? "#fde68a" : "#fff"} opacity={isSelected ? 1 : 0.9} />
                      <text x={x} y={y - 12} textAnchor="middle" fontSize={10} fill="#fff" opacity={0.9}>{p.id}</text>
                    </g>
                  );
                })}

                {/* Sensor heads (if enabled) */}
                {multiMode && sensors.map(s => {
                  const sx = 40 + s.x * (WIDTH - 80);
                  const sy = 40 + s.y * (HEIGHT - 80);
                  return <SensorMarker key={s.id} x={sx} y={sy} id={s.id} />;
                })}

                {/* Robot marker */}
                {(() => {
                  const x = 40 + robot.robotPos.x * (WIDTH - 80);
                  const y = 40 + robot.robotPos.y * (HEIGHT - 80);
                  return <RobotMarker x={x} y={y} heading={robot.robotPos.heading} />;
                })()}
              </svg>
            </div>

            {/* Selected + quick actions */}
            <div className="mt-3 flex flex-wrap items-center gap-2">
              {selectedPoint ? (
                <>
                  <Pill className="border-gray-300 bg-white">Selected: #{selectedPoint.id}</Pill>
                  <button onClick={() => enqueueGoTo(selectedPoint)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border bg-white hover:bg-gray-50 text-sm">
                    <MoveRight className="w-4 h-4" /> Go to
                  </button>
                  <button onClick={() => enqueueMeasure(selectedPoint)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border bg-white hover:bg-gray-50 text-sm">
                    <Gauge className="w-4 h-4" /> Measure
                  </button>
                  {(() => {
                    const p = points.find(x => x.id === selectedPoint.id);
                    return p?.lux != null
                      ? <Pill className="border-amber-300 bg-amber-50 text-amber-700">Lux: {p.lux} lx</Pill>
                      : null;
                  })()}
                </>
              ) : (
                <Pill className="border-gray-300 bg-white">Click any point to select</Pill>
              )}
              <div className="ml-auto flex gap-2">
                <button onClick={queueAll96}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border bg-white hover:bg-gray-50 text-sm">
                  <Route className="w-4 h-4" /> Queue full path
                </button>
                <button onClick={resetGrid}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border bg-white hover:bg-gray-50 text-sm">
                  Reset
                </button>
              </div>
            </div>
          </Section>

          {/* Activity Log */}
          <Section title="Activity Log" icon={<Settings2 className="w-4 h-4" />}
                   right={<Pill className="border-gray-300 bg-gray-50">{log.length} entries</Pill>}>
            <div className="h-48 overflow-auto text-sm font-mono bg-gray-50 rounded-xl p-3 border">
              {log.length === 0 ? (
                <div className="text-gray-500">No activity yet… queue a command to get started.</div>
              ) : (
                <ul className="space-y-1">
                  {log.map((l, i) => (
                    <li key={i} className="flex items-center gap-2">
                      <span className="text-gray-400 w-20">{l.ts}</span><span>{l.msg}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </Section>
        </div>

        {/* RIGHT: Controls */}
        <div className="space-y-6">
          <Section
            title="Connection & Telemetry"
            icon={<Wifi className="w-4 h-4" />}
            right={<Pill className="border-gray-300 bg-gray-50">Demo mode</Pill>}
          >
            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-xl border p-3 bg-gray-50">
                <div className="text-xs text-gray-500">Status</div>
                <div className="font-semibold flex items-center gap-2 mt-1">
                  {robot.connected
                    ? <span className="text-green-700 inline-flex items-center gap-1"><Wifi className="w-4 h-4" /> Connected</span>
                    : <span className="text-red-700 inline-flex items-center gap-1"><WifiOff className="w-4 h-4" /> Disconnected</span>}
                </div>
              </div>
              <div className="rounded-xl border p-3 bg-gray-50">
                <div className="text-xs text-gray-500">Battery</div>
                <div className="font-semibold">{robot.battery}%</div>
              </div>
              <div className="rounded-xl border p-3 bg-gray-50">
                <div className="text-xs text-gray-500">RTK Fix</div>
                <select value={robot.fix} onChange={e => robot.setFix(e.target.value)}
                        className="mt-1 w-full rounded-lg border px-2 py-1 text-sm bg-white">
                  <option>NO_FIX</option>
                  <option>FLOAT</option>
                  <option>FIXED</option>
                </select>
              </div>
              <div className="rounded-xl border p-3 bg-gray-50">
                <div className="text-xs text-gray-500">Speed</div>
                <div className="font-semibold">{robot.speed.toFixed(1)} m/s</div>
              </div>
            </div>
            <div className="flex gap-2 mt-3">
              {robot.connected ? (
                <button onClick={() => { robot.setConnected(false); setRunning(false); appendLog("Disconnected"); }}
                        className="inline-flex items-center gap-2 px-3 py-2 rounded-xl border bg-white hover:bg-gray-50">
                  <Square className="w-4 h-4" /> Disconnect
                </button>
              ) : (
                <button onClick={() => { robot.setConnected(true); appendLog("Connected to robot"); }}
                        className="inline-flex items-center gap-2 px-3 py-2 rounded-xl border bg-white hover:bg-gray-50">
                  <Play className="w-4 h-4" /> Connect
                </button>
              )}
            </div>
          </Section>

          <Section title="Command Queue" icon={<Target className="w-4 h-4" />}
                   right={<Pill className="border-gray-300 bg-gray-50">{queue.length} jobs</Pill>}>
            <div className="flex items-center gap-2 mb-3">
              <input type="number" min={1} max={96} placeholder="Point # (1–96)"
                     className="w-36 rounded-xl border px-3 py-2 text-sm" id="gotoId" />
              <button onClick={() => {
                        const id = parseInt(document.getElementById("gotoId").value, 10);
                        if (!id || id < 1 || id > 96) return;
                        const p = points.find(x => x.id === id);
                        if (p) enqueueGoTo(p);
                      }}
                      className="inline-flex items-center gap-1 px-3 py-2 rounded-xl border bg-white hover:bg-gray-50 text-sm">
                <MoveRight className="w-4 h-4" /> Queue GoTo
              </button>
              <button onClick={() => {
                        const id = parseInt(document.getElementById("gotoId").value, 10);
                        if (!id || id < 1 || id > 96) return;
                        const p = points.find(x => x.id === id);
                        if (p) enqueueMeasure(p);
                      }}
                      className="inline-flex items-center gap-1 px-3 py-2 rounded-xl border bg-white hover:bg-gray-50 text-sm">
                <Gauge className="w-4 h-4" /> Queue Measure
              </button>
            </div>

            <div className="flex items-center gap-2 mb-3">
              <label className="inline-flex items-center gap-2 text-sm">
                <input type="checkbox" checked={autoMeasure} onChange={e => setAutoMeasure(e.target.checked)} />
                Auto-measure on arrival
              </label>
            </div>

            <div className="flex items-center gap-2">
              {!running ? (
                <button disabled={!robot.connected || queue.length === 0}
                        onClick={() => setRunning(true)}
                        className="inline-flex items-center gap-2 px-3 py-2 rounded-xl border bg-white hover:bg-gray-50 disabled:opacity-50">
                  <Play className="w-4 h-4" /> Start
                </button>
              ) : (
                <>
                  <button onClick={() => setRunning(false)}
                          className="inline-flex items-center gap-2 px-3 py-2 rounded-xl border bg-white hover:bg-gray-50">
                    <Pause className="w-4 h-4" /> Pause
                  </button>
                  <button onClick={() => { setQueue([]); setRunning(false); appendLog("Emergency stop – queue cleared"); }}
                          className="inline-flex items-center gap-2 px-3 py-2 rounded-xl border bg-white hover:bg-gray-50">
                    <Square className="w-4 h-4" /> E-Stop
                  </button>
                </>
              )}
              <button onClick={queueAll96}
                      className="inline-flex items-center gap-2 px-3 py-2 rounded-xl border bg-white hover:bg-gray-50 ml-auto">
                <Route className="w-4 h-4" /> Queue full path
              </button>
            </div>
          </Section>

          <Section
            title="Multi‑Sensor (T‑10A mode)"
            icon={<Gauge className="w-4 h-4" />}
            right={<Pill className="border-gray-300 bg-gray-50">{multiMode ? "Enabled" : "Disabled"}</Pill>}
          >
            <div className="space-y-2">
              <label className="inline-flex items-center gap-2 text-sm">
                <input type="checkbox" checked={multiMode} onChange={e => setMultiMode(e.target.checked)} />
                Enable multi‑sensor mode (show heads on pitch)
              </label>
              <div className="flex gap-2">
                <button
                  onClick={burstMeasureAll}
                  disabled={!multiMode}
                  className="inline-flex items-center gap-2 px-3 py-2 rounded-xl border bg-white hover:bg-gray-50 disabled:opacity-50"
                >
                  <Gauge className="w-4 h-4" /> Burst measure (all 96)
                </button>
              </div>
              <div className="text-xs text-gray-500">
                Simulates several T‑10A heads capturing at the same time and filling the grid in one go.
              </div>
            </div>
          </Section>

          <Section title="Manual Jog" icon={<Crosshair className="w-4 h-4" />}>
            <div className="grid grid-cols-3 gap-2 place-items-center">
              <div />
              <button onClick={() => robot.moveTo(Math.max(0, robot.robotPos.x), Math.max(0, robot.robotPos.y - 0.05))}
                      className="px-3 py-2 rounded-xl border bg-white hover:bg-gray-50">↑</button>
              <div />
              <button onClick={() => robot.moveTo(Math.max(0, robot.robotPos.x - 0.05), Math.max(0, robot.robotPos.y))}
                      className="px-3 py-2 rounded-xl border bg-white hover:bg-gray-50">←</button>
              <button onClick={() => robot.moveTo(0.5, 0.5)}
                      className="px-3 py-2 rounded-xl border bg-white hover:bg-gray-50">•</button>
              <button onClick={() => robot.moveTo(Math.min(1, robot.robotPos.x + 0.05), Math.max(0, robot.robotPos.y))}
                      className="px-3 py-2 rounded-xl border bg-white hover:bg-gray-50">→</button>
              <div />
              <button onClick={() => robot.moveTo(Math.max(0, robot.robotPos.x), Math.min(1, robot.robotPos.y + 0.05))}
                      className="px-3 py-2 rounded-xl border bg-white hover:bg-gray-50">↓</button>
              <div />
            </div>
          </Section>
        </div>
      </div>

      <div className="max-w-7xl mx-auto mt-6 text-xs text-gray-500">
        <p>
          This is a pure front‑end prototype. Replace the fake robot layer with a WebSocket client to your robot backend
          (e.g., <code>ws://robot.local:9000</code>) and map <code>GOTO</code>/<code>MEASURE</code> to real commands.
        </p>
      </div>
    </div>
  );
}
