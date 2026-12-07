import { useEffect, useId, useRef, useState } from "react";
import { Clock } from "lucide-react";

const OUTER_HOURS = ["12", "13", "14", "15", "16", "17", "18", "19", "20", "21", "22", "23"];
const INNER_HOURS = ["00", "01", "02", "03", "04", "05", "06", "07", "08", "09", "10", "11"];
const MINUTE_LABELS = ["00", "05", "10", "15", "20", "25", "30", "35", "40", "45", "50", "55"];

const DIAL_SIZE = 244;
const CENTER = DIAL_SIZE / 2;
const R_OUTER = 94;
const R_INNER = 58;
const RING_THRESHOLD = 75;

function parseHhmm(val) {
  const m = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(String(val || "").trim());
  if (!m) return { hour: 12, minute: 0 };
  return { hour: Number(m[1]), minute: Number(m[2]) };
}

function formatHhmm(hour, minute) {
  const h = ((Number(hour) || 0) % 24 + 24) % 24;
  const m = ((Number(minute) || 0) % 60 + 60) % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

function polarToXY(degFromTop, radius) {
  const rad = ((degFromTop - 90) * Math.PI) / 180;
  return {
    x: CENTER + radius * Math.cos(rad),
    y: CENTER + radius * Math.sin(rad)
  };
}

export default function TimePickerField({
  label,
  value,
  onChange,
  placeholder = "Pilih jam",
  align = "right",
  className = ""
}) {
  const id = useId();
  const rootRef = useRef(null);
  const dialogRef = useRef(null);
  const dialRef = useRef(null);
  const draggingRef = useRef(false);

  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState("hour"); // "hour" | "minute"

  const parsed = parseHhmm(value);

  useEffect(() => {
    if (!open) {
      setMode("hour");
      return undefined;
    }
    requestAnimationFrame(() => {
      dialogRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    });
    function onDocClick(e) {
      if (rootRef.current && !rootRef.current.contains(e.target)) {
        setOpen(false);
      }
    }
    function onKey(e) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", onDocClick);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDocClick);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  function updateFromPointer(clientX, clientY, targetMode = mode) {
    const el = dialRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const dx = clientX - (rect.left + rect.width / 2);
    const dy = clientY - (rect.top + rect.height / 2);
    const deg = ((Math.atan2(dx, -dy) * 180) / Math.PI + 360) % 360;

    if (targetMode === "hour") {
      const step12 = Math.round(deg / 30) % 12;
      const dist = Math.hypot(dx, dy);
      const scale = rect.width ? rect.width / DIAL_SIZE : 1;
      const nextHour = dist / scale < RING_THRESHOLD ? step12 : 12 + step12;
      onChange?.(formatHhmm(nextHour, parsed.minute));
    } else {
      const nextMin = Math.round(deg / 6) % 60;
      onChange?.(formatHhmm(parsed.hour, nextMin));
    }
  }

  function handlePointerDown(e) {
    e.preventDefault();
    draggingRef.current = true;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore if unsupported
    }
    updateFromPointer(e.clientX, e.clientY, mode);
  }

  function handlePointerMove(e) {
    if (!draggingRef.current) return;
    updateFromPointer(e.clientX, e.clientY, mode);
  }

  function handlePointerUp(e) {
    if (!draggingRef.current) return;
    draggingRef.current = false;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    if (mode === "hour") {
      setMode("minute");
    }
  }

  function setPeriod(period) {
    // "am" -> 00..11, "pm" -> 12..23 keeping 12h offset
    const h12 = parsed.hour % 12;
    const nextHour = period === "am" ? h12 : 12 + h12;
    onChange?.(formatHhmm(nextHour, parsed.minute));
  }

  const handAngle = mode === "hour" ? (parsed.hour % 12) * 30 : parsed.minute * 6;
  const handRadius = mode === "hour" ? (parsed.hour < 12 ? R_INNER : R_OUTER) : R_OUTER;
  const handEnd = polarToXY(handAngle, handRadius);
  const hourStr = String(parsed.hour).padStart(2, "0");
  const minStr = String(parsed.minute).padStart(2, "0");

  return (
    <div ref={rootRef} className={`relative ${className}`}>
      {label && (
        <label htmlFor={id} className="block text-[11px] font-medium text-[#525252] mb-1">
          {label}
        </label>
      )}
      <button
        id={id}
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-haspopup="dialog"
        className="w-full min-h-[42px] px-3 rounded-xl border border-[#E5E5E5] bg-white text-left text-sm flex items-center justify-between gap-2 hover:border-[#A3A3A3] focus-visible:outline-2 focus-visible:outline-[#DC2626]"
      >
        <span className="flex items-center gap-2 min-w-0">
          <Clock className="w-4 h-4 text-[#525252] shrink-0" aria-hidden="true" />
          <span className={value ? "text-[#171717] font-semibold font-mono" : "text-[#737373]"}>
            {value ? `${value} WIB` : placeholder}
          </span>
        </span>
        <span className="text-[11px] font-semibold text-[#DC2626] shrink-0">Putar Jam</span>
      </button>

      {open && (
        <div
          ref={dialogRef}
          role="dialog"
          aria-label={label || "Putar jarum jam"}
          className={`absolute ${align === "right" ? "right-0" : "left-0"} mt-1.5 z-50 w-[292px] rounded-2xl bg-white border border-[#E5E5E5] shadow-fd-lg p-3.5 space-y-3`}
        >
          {/* Header display digital besar (klik untuk pindah Jam / Menit) */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setMode("hour")}
                className={`px-2.5 py-1 rounded-xl font-mono text-2xl font-bold transition ${
                  mode === "hour"
                    ? "bg-[#FEF2F2] text-[#DC2626] ring-1 ring-[#FCA5A5]"
                    : "bg-[#F5F5F5] text-[#171717] hover:bg-[#E5E5E5]"
                }`}
              >
                {hourStr}
              </button>
              <span className="text-xl font-bold text-[#737373]">:</span>
              <button
                type="button"
                onClick={() => setMode("minute")}
                className={`px-2.5 py-1 rounded-xl font-mono text-2xl font-bold transition ${
                  mode === "minute"
                    ? "bg-[#FEF2F2] text-[#DC2626] ring-1 ring-[#FCA5A5]"
                    : "bg-[#F5F5F5] text-[#171717] hover:bg-[#E5E5E5]"
                }`}
              >
                {minStr}
              </button>
              <span className="text-xs font-semibold text-[#525252] ml-1">WIB</span>
            </div>

            <div className="flex rounded-lg bg-[#F5F5F5] p-0.5 text-[10px] font-bold">
              <button
                type="button"
                onClick={() => setPeriod("am")}
                className={`px-2 py-1 rounded-md transition ${
                  parsed.hour < 12 ? "bg-white text-[#171717] shadow-2xs" : "text-[#737373]"
                }`}
              >
                00-11
              </button>
              <button
                type="button"
                onClick={() => setPeriod("pm")}
                className={`px-2 py-1 rounded-md transition ${
                  parsed.hour >= 12 ? "bg-white text-[#DC2626] shadow-2xs" : "text-[#737373]"
                }`}
              >
                12-23
              </button>
            </div>
          </div>

          {/* Jam Muter Analog 24-Jam + Menit */}
          <div className="flex justify-center">
            <div
              ref={dialRef}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={() => {
                draggingRef.current = false;
              }}
              style={{ width: DIAL_SIZE, height: DIAL_SIZE }}
              className="relative rounded-full bg-[#F5F5F5] border border-[#E5E5E5] touch-none select-none cursor-grab active:cursor-grabbing"
              aria-label={mode === "hour" ? "Dial putar jam 00 sampai 23" : "Dial putar menit 00 sampai 59"}
            >
              {/* Jarum jam SVG */}
              <svg
                width={DIAL_SIZE}
                height={DIAL_SIZE}
                className="absolute inset-0 pointer-events-none"
                aria-hidden="true"
              >
                <line
                  x1={CENTER}
                  y1={CENTER}
                  x2={handEnd.x}
                  y2={handEnd.y}
                  stroke="#DC2626"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                />
                <circle cx={CENTER} cy={CENTER} r="4.5" fill="#DC2626" />
                <circle cx={handEnd.x} cy={handEnd.y} r="16" fill="#DC2626" />
                {mode === "minute" && parsed.minute % 5 !== 0 && (
                  <circle cx={handEnd.x} cy={handEnd.y} r="3" fill="#FFFFFF" />
                )}
              </svg>

              {mode === "hour" ? (
                <>
                  {OUTER_HOURS.map((lbl, idx) => {
                    const pos = polarToXY(idx * 30, R_OUTER);
                    const selected = parsed.hour === Number(lbl);
                    return (
                      <span
                        key={lbl}
                        style={{ left: pos.x, top: pos.y }}
                        className={`pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 w-8 h-8 flex items-center justify-center rounded-full font-mono text-xs font-bold ${
                          selected ? "text-white" : "text-[#171717]"
                        }`}
                      >
                        {lbl}
                      </span>
                    );
                  })}
                  {INNER_HOURS.map((lbl, idx) => {
                    const pos = polarToXY(idx * 30, R_INNER);
                    const selected = parsed.hour === Number(lbl);
                    return (
                      <span
                        key={lbl}
                        style={{ left: pos.x, top: pos.y }}
                        className={`pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 w-7 h-7 flex items-center justify-center rounded-full font-mono text-[11px] font-semibold ${
                          selected ? "text-white font-bold" : "text-[#737373]"
                        }`}
                      >
                        {lbl}
                      </span>
                    );
                  })}
                </>
              ) : (
                MINUTE_LABELS.map((lbl, idx) => {
                  const pos = polarToXY(idx * 30, R_OUTER);
                  const selected = parsed.minute === Number(lbl);
                  return (
                    <span
                      key={lbl}
                      style={{ left: pos.x, top: pos.y }}
                      className={`pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 w-8 h-8 flex items-center justify-center rounded-full font-mono text-xs font-bold ${
                        selected ? "text-white" : "text-[#171717]"
                      }`}
                    >
                      {lbl}
                    </span>
                  );
                })
              )}
            </div>
          </div>

          <p className="text-[11px] text-center text-[#737373]">
            {mode === "hour"
              ? "Geser/tap lingkaran luar (12-23) atau dalam (00-11)"
              : "Putar jarum di lingkaran untuk atur menit tepat (00-59)"}
          </p>

          <div className="pt-2 border-t border-[#F5F5F5] flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setMode((m) => (m === "hour" ? "minute" : "hour"))}
              className="px-3 py-1.5 rounded-lg bg-[#F5F5F5] hover:bg-[#E5E5E5] text-xs font-semibold text-[#171717]"
            >
              {mode === "hour" ? "Atur Menit ->" : "<- Atur Jam"}
            </button>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="px-4 py-1.5 rounded-full bg-[#DC2626] text-white text-xs font-semibold hover:bg-[#B91C1C]"
            >
              OK ({hourStr}:{minStr})
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
