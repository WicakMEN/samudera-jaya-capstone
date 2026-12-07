import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Calendar, ChevronLeft, ChevronRight, X } from "lucide-react";

const MONTHS_ID = [
  "Januari", "Februari", "Maret", "April", "Mei", "Juni",
  "Juli", "Agustus", "September", "Oktober", "November", "Desember"
];
const DAYS_ID = ["Sen", "Sel", "Rab", "Kam", "Jum", "Sab", "Min"];

function toIsoDate(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function parseIsoDate(str) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(str || "").trim())) return null;
  const [y, m, d] = str.split("-").map(Number);
  const dt = new Date(y, m - 1, d);
  if (dt.getFullYear() !== y || dt.getMonth() !== m - 1 || dt.getDate() !== d) return null;
  return dt;
}

function formatDisplay(str) {
  const dt = parseIsoDate(str);
  if (!dt) return "";
  return `${String(dt.getDate()).padStart(2, "0")} ${MONTHS_ID[dt.getMonth()].slice(0, 3)} ${dt.getFullYear()}`;
}

export default function DatePickerField({
  label,
  value,
  onChange,
  placeholder = "Pilih tanggal",
  minDate,
  maxDate,
  className = ""
}) {
  const id = useId();
  const rootRef = useRef(null);
  const [open, setOpen] = useState(false);

  const initial = parseIsoDate(value) || new Date();
  const [viewYear, setViewYear] = useState(initial.getFullYear());
  const [viewMonth, setViewMonth] = useState(initial.getMonth());

  useEffect(() => {
    const dt = parseIsoDate(value);
    if (dt) {
      setViewYear(dt.getFullYear());
      setViewMonth(dt.getMonth());
    }
  }, [value]);

  useEffect(() => {
    if (!open) return undefined;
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

  const cells = useMemo(() => {
    const first = new Date(viewYear, viewMonth, 1);
    const startOffset = (first.getDay() + 6) % 7; // Senin = 0
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const list = [];
    for (let i = 0; i < startOffset; i++) list.push(null);
    for (let d = 1; d <= daysInMonth; d++) {
      list.push(toIsoDate(new Date(viewYear, viewMonth, d)));
    }
    return list;
  }, [viewYear, viewMonth]);

  const todayIso = toIsoDate(new Date());
  const yesterdayDate = new Date();
  yesterdayDate.setDate(yesterdayDate.getDate() - 1);
  const yesterdayIso = toIsoDate(yesterdayDate);
  const tomorrowDate = new Date();
  tomorrowDate.setDate(tomorrowDate.getDate() + 1);
  const tomorrowIso = toIsoDate(tomorrowDate);
  const hideYesterday = Boolean(minDate && yesterdayIso < minDate);

  function shiftMonth(delta) {
    const next = new Date(viewYear, viewMonth + delta, 1);
    setViewYear(next.getFullYear());
    setViewMonth(next.getMonth());
  }

  function pickDate(iso) {
    onChange(iso);
    setOpen(false);
  }

  const years = useMemo(() => {
    const cur = new Date().getFullYear();
    const arr = [];
    for (let y = cur - 4; y <= cur + 5; y++) arr.push(y);
    return arr;
  }, []);

  return (
    <div ref={rootRef} className={`relative ${className}`}>
      {label && (
        <label htmlFor={id} className="block text-xs font-medium text-[#525252] mb-1">
          {label}
        </label>
      )}
      <div className="relative flex items-center">
        <button
          id={id}
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          aria-haspopup="dialog"
          className="w-full min-h-[42px] pl-3 pr-9 rounded-xl border border-[#E5E5E5] bg-white text-left text-sm flex items-center gap-2 hover:border-[#A3A3A3] focus-visible:outline-2 focus-visible:outline-[#DC2626]"
        >
          <Calendar className="w-4 h-4 text-[#525252] shrink-0" aria-hidden="true" />
          <span className={value ? "text-[#171717] font-medium" : "text-[#737373]"}>
            {value ? formatDisplay(value) : placeholder}
          </span>
        </button>
        {value && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onChange("");
            }}
            aria-label={`Hapus ${label || "tanggal"}`}
            className="absolute right-1.5 w-7 h-7 rounded-lg flex items-center justify-center text-[#525252] hover:bg-[#F5F5F5]"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        )}
      </div>

      {open && (
        <div
          role="dialog"
          aria-label={label || "Pilih tanggal"}
          className="absolute left-0 mt-1.5 z-50 w-72 rounded-2xl bg-white border border-[#E5E5E5] shadow-fd-lg p-3 space-y-2.5"
        >
          <div className="flex items-center justify-between gap-1">
            <button
              type="button"
              onClick={() => shiftMonth(-1)}
              aria-label="Bulan sebelumnya"
              className="w-8 h-8 rounded-lg flex items-center justify-center hover:bg-[#F5F5F5]"
            >
              <ChevronLeft className="w-4 h-4" aria-hidden="true" />
            </button>
            <div className="flex items-center gap-1">
              <select
                aria-label="Bulan"
                value={viewMonth}
                onChange={(e) => setViewMonth(Number(e.target.value))}
                className="text-sm font-semibold bg-transparent px-1 py-0.5 rounded hover:bg-[#F5F5F5]"
              >
                {MONTHS_ID.map((m, idx) => (
                  <option key={m} value={idx}>
                    {m}
                  </option>
                ))}
              </select>
              <select
                aria-label="Tahun"
                value={viewYear}
                onChange={(e) => setViewYear(Number(e.target.value))}
                className="text-sm font-semibold bg-transparent px-1 py-0.5 rounded hover:bg-[#F5F5F5]"
              >
                {years.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>
            </div>
            <button
              type="button"
              onClick={() => shiftMonth(1)}
              aria-label="Bulan berikutnya"
              className="w-8 h-8 rounded-lg flex items-center justify-center hover:bg-[#F5F5F5]"
            >
              <ChevronRight className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>

          <div className="grid grid-cols-7 gap-0.5 text-center text-[11px] font-medium text-[#737373]">
            {DAYS_ID.map((d) => (
              <span key={d} className="py-1">
                {d}
              </span>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-0.5 text-center">
            {cells.map((iso, idx) => {
              if (!iso) return <span key={`empty-${idx}`} />;
              const disabled = Boolean((minDate && iso < minDate) || (maxDate && iso > maxDate));
              const selected = value === iso;
              const isToday = iso === todayIso;
              const dayNum = Number(iso.slice(-2));
              return (
                <button
                  key={iso}
                  type="button"
                  disabled={disabled}
                  onClick={() => pickDate(iso)}
                  className={`h-8 rounded-lg text-xs font-medium transition disabled:opacity-30 ${
                    selected
                      ? "bg-[#DC2626] text-white font-semibold"
                      : isToday
                        ? "bg-[#FEF2F2] text-[#DC2626] font-semibold hover:bg-[#FEE2E2]"
                        : "text-[#171717] hover:bg-[#F5F5F5]"
                  }`}
                >
                  {dayNum}
                </button>
              );
            })}
          </div>

          <div className="pt-2 border-t border-[#F5F5F5] flex items-center justify-between gap-1 text-xs">
            <div className="flex gap-1">
              <button
                type="button"
                onClick={() => pickDate(todayIso)}
                className="px-2.5 py-1.5 rounded-lg bg-[#F5F5F5] hover:bg-[#E5E5E5] font-medium"
              >
                Hari Ini
              </button>
              <button
                type="button"
                onClick={() => pickDate(hideYesterday ? tomorrowIso : yesterdayIso)}
                className="px-2.5 py-1.5 rounded-lg bg-[#F5F5F5] hover:bg-[#E5E5E5] font-medium"
              >
                {hideYesterday ? "Besok" : "Kemarin"}
              </button>
            </div>
            {value && (
              <button
                type="button"
                onClick={() => pickDate("")}
                className="px-2 py-1.5 rounded-lg text-[#B91C1C] hover:bg-[#FEF2F2] font-medium"
              >
                Hapus
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
