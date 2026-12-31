import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import {
  ArrowLeft,
  Calendar,
  CheckCircle2,
  Clock,
  MapPin,
  RefreshCw,
  ShoppingBag,
  Sparkles,
  Users,
  UtensilsCrossed,
} from 'lucide-react';
import { EmptyState, Modal } from '../core/ui';
import {
  addDaysToDateStr,
  createDefaultReservationSchedule,
  formatReservationSlotPreview,
  toLocalDateString,
  updateReservationStartDate,
  updateReservationStartTime,
  validateReservationSchedule,
  type ReservationScheduleState,
} from '../core/reservationSchedule';
import type {
  FloorSectionDto,
  HotelWebsiteConfigDto,
  PublicReservationSlotDto,
  PublicRestaurantDto,
  PublicTableAvailabilityDto,
  UserProfileDto,
} from '../core/contracts';
import './tablesBooking.css';

const QUICK_GUEST_COUNTS = [1, 2, 4, 6, 8];
const QUICK_TIME_SLOTS = [
  { label: '12:30 PM', value: '12:30' },
  { label: '1:30 PM', value: '13:30' },
  { label: '7:00 PM', value: '19:00' },
  { label: '8:00 PM', value: '20:00' },
  { label: '9:00 PM', value: '21:00' },
];

function formatTime12h(hhmm: string): string {
  const [hStr, mStr] = (hhmm || '19:00').split(':');
  const h = Number(hStr) || 0;
  const m = Number(mStr) || 0;
  const period = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, '0')} ${period}`;
}

function parseSlotMs(dateStr: string, timeStr: string, isoFallback?: string): number {
  if (isoFallback) {
    const t = Date.parse(isoFallback);
    if (!Number.isNaN(t)) return t;
  }
  const t = Date.parse(`${dateStr}T${timeStr || '00:00'}:00`);
  return Number.isNaN(t) ? 0 : t;
}

type TableAvailabilityVerdict =
  | { state: 'FREE'; reason: string }
  | { state: 'OCCUPIED_NOW'; reason: string }
  | { state: 'RESERVED_CONFLICT'; reason: string }
  | { state: 'TOO_SMALL'; reason: string };

function evaluateTableForSlot(
  tbl: PublicTableAvailabilityDto,
  schedule: ReservationScheduleState,
  guestCount: number
): TableAvailabilityVerdict {
  const reqStartMs = parseSlotMs(schedule.startDate, schedule.startTime);
  const reqEndMs = parseSlotMs(schedule.endDate, schedule.endTime);

  // 1. Check overlapping reservations for selected date & time
  const upcoming: PublicReservationSlotDto[] = tbl.upcomingReservations ?? [];
  for (const res of upcoming) {
    const resStartMs = parseSlotMs(res.startDate, res.startTime, res.startAt);
    const resEndMs = parseSlotMs(res.endDate, res.endTime, res.endAt);
    if (reqStartMs && reqEndMs && resStartMs && resEndMs) {
      if (resStartMs < reqEndMs && resEndMs > reqStartMs) {
        return { state: 'RESERVED_CONFLICT', reason: `Booked: ${res.slotLabel}` };
      }
    }
  }

  // Fallback check for tables marked RESERVED without detailed slot list
  if (upcoming.length === 0 && tbl.status === 'RESERVED' && tbl.reservationStartDate && tbl.reservationStartTime) {
    const resStartMs = parseSlotMs(tbl.reservationStartDate, tbl.reservationStartTime);
    const resEndMs = parseSlotMs(
      tbl.reservationEndDate || tbl.reservationStartDate,
      tbl.reservationEndTime || tbl.reservationStartTime
    );
    if (reqStartMs && reqEndMs && resStartMs && resEndMs && resStartMs < reqEndMs && resEndMs > reqStartMs) {
      return {
        state: 'RESERVED_CONFLICT',
        reason: `Booked: ${tbl.reservationTime || tbl.reservationStartTime}`,
      };
    }
  }

  // 2. Check live walk-in occupation when selected slot is within the next 60 minutes
  const nowMs = Date.now();
  const isImmediateSlot = reqStartMs > 0 && reqStartMs <= nowMs + 60 * 60 * 1000 && reqEndMs >= nowMs;
  if (isImmediateSlot && (tbl.fullTableOccupied || tbl.status === 'OCCUPIED' || tbl.occupiedChairs.length > 0)) {
    return { state: 'OCCUPIED_NOW', reason: 'Guests currently seated' };
  }

  // 3. Check seat capacity
  if (tbl.capacity < guestCount) {
    return { state: 'TOO_SMALL', reason: `Max ${tbl.capacity} seats (need ${guestCount})` };
  }

  return { state: 'FREE', reason: 'Free & ready to book' };
}

export function TablesBookingPage({
  user,
  selectedRestaurant,
  website,
  sections,
  tables,
  cartCount = 0,
  bookedTable,
  initialDate,
  initialGuests,
  onRefresh,
  onOpenMenu,
  onOpenCart,
  onBookFullTable,
  onGoDiscover,
}: {
  user: UserProfileDto | null;
  selectedRestaurant: PublicRestaurantDto | null;
  website?: HotelWebsiteConfigDto | null;
  sections: FloorSectionDto[];
  tables: PublicTableAvailabilityDto[];
  selectedTableId?: string;
  selectedChairNumbers?: number[];
  cartCount?: number;
  bookedTable: { tableNumber: string; reservationTime: string; guestCount: number } | null;
  initialDate?: string;
  initialGuests?: number;
  onRefresh: () => Promise<void>;
  onOpenMenu: () => void;
  onOpenCart: () => void;
  onChooseDineInSeat?: (table: PublicTableAvailabilityDto, chairNumbers: number[]) => void;
  onBookFullTable: (payload: {
    tableId: string;
    customerName: string;
    customerPhone: string;
    reservationTime: string;
    reservationStartDate: string;
    reservationEndDate: string;
    reservationStartTime: string;
    reservationEndTime: string;
    guestCount: number;
  }) => Promise<void>;
  onGoDiscover: () => void;
}) {
  const todayStr = toLocalDateString(new Date());
  const tomorrowStr = addDaysToDateStr(todayStr, 1);

  const [selectedAreaId, setSelectedAreaId] = useState<string>('ALL');
  const [onlyFreeFilter, setOnlyFreeFilter] = useState<boolean>(false);
  const [guestCount, setGuestCount] = useState<number>(initialGuests && initialGuests > 0 ? initialGuests : 2);
  const [schedule, setSchedule] = useState<ReservationScheduleState>(() => {
    const base = createDefaultReservationSchedule();
    return initialDate ? updateReservationStartDate(base, initialDate) : base;
  });
  const [bookingTable, setBookingTable] = useState<PublicTableAvailabilityDto | null>(null);
  const [customerName, setCustomerName] = useState<string>(user?.fullName ?? '');
  const [customerPhone, setCustomerPhone] = useState<string>('');
  const [bookingError, setBookingError] = useState('');
  const [bookingBusy, setBookingBusy] = useState(false);

  useEffect(() => {
    if (initialGuests && initialGuests > 0) setGuestCount(initialGuests);
  }, [initialGuests]);

  useEffect(() => {
    if (initialDate) {
      setSchedule((prev) => updateReservationStartDate(prev, initialDate));
    }
  }, [initialDate]);

  const tableVerdicts = useMemo(() => {
    const map = new Map<string, TableAvailabilityVerdict>();
    for (const tbl of tables) {
      map.set(tbl.id, evaluateTableForSlot(tbl, schedule, guestCount));
    }
    return map;
  }, [tables, schedule, guestCount]);

  const freeCount = useMemo(
    () => tables.filter((t) => tableVerdicts.get(t.id)?.state === 'FREE').length,
    [tables, tableVerdicts]
  );
  const busyCount = tables.length - freeCount;

  const areaGroups = useMemo(() => {
    const map = new Map<string, { id: string; name: string; tables: PublicTableAvailabilityDto[] }>();
    for (const s of sections) {
      map.set(s.id, { id: s.id, name: s.name, tables: [] });
    }
    for (const t of tables) {
      if (onlyFreeFilter && tableVerdicts.get(t.id)?.state !== 'FREE') continue;
      const bucket = map.get(t.sectionId);
      if (bucket) {
        bucket.tables.push(t);
      } else {
        const key = `__sec:${t.sectionName || 'Dining Area'}`;
        const existing = map.get(key) ?? { id: key, name: t.sectionName || 'Dining Area', tables: [] };
        existing.tables.push(t);
        map.set(key, existing);
      }
    }
    return Array.from(map.values()).filter((g) => g.tables.length > 0);
  }, [sections, tables, onlyFreeFilter, tableVerdicts]);

  const visibleGroups =
    selectedAreaId === 'ALL' ? areaGroups : areaGroups.filter((g) => g.id === selectedAreaId);

  const pageThemeVars: CSSProperties = {};
  const vars = pageThemeVars as Record<string, string>;
  if (website?.primaryBgColor) vars['--tb-forest'] = website.primaryBgColor;
  if (website?.surfaceBgColor) vars['--tb-cream'] = website.surfaceBgColor;
  if (website?.accentColor) vars['--tb-accent'] = website.accentColor;
  if (website?.textColor) vars['--tb-ink'] = website.textColor;

  if (!selectedRestaurant) {
    return (
      <div className="tb-page" style={pageThemeVars}>
        <div className="tb-wrap">
          <EmptyState
            title="No restaurant selected"
            description="Return to the restaurant website to reserve a table."
            action={
              <button type="button" className="tb-book-btn" style={{ width: 'auto' }} onClick={onGoDiscover}>
                Back to Website
              </button>
            }
          />
        </div>
      </div>
    );
  }

  const formatTableTitle = (num: string) => (/^table\b/i.test(num.trim()) ? num.trim() : `Table ${num.trim()}`);
  const slotSummary = `${
    schedule.startDate === todayStr ? 'Today' : schedule.startDate === tomorrowStr ? 'Tomorrow' : schedule.startDate
  } · ${formatTime12h(schedule.startTime)} – ${formatTime12h(schedule.endTime)}`;

  return (
    <div className="tb-page" style={pageThemeVars}>
      {/* Matching Botanical Top Bar */}
      <header className="tb-topbar">
        <div className="tb-topbar-inner">
          <button type="button" className="tb-back-btn" onClick={onGoDiscover}>
            <ArrowLeft size={16} /> Back to {selectedRestaurant.tenantName}
          </button>

          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="tb-back-btn" onClick={onOpenMenu}>
              <UtensilsCrossed size={15} /> Menu
            </button>
            <button type="button" className="tb-back-btn" onClick={onOpenCart}>
              <ShoppingBag size={15} /> My Plate {cartCount > 0 ? `(${cartCount})` : ''}
            </button>
          </div>
        </div>
      </header>

      <main className="tb-wrap">
        <div className="tb-hero-note">
          <div>
            <span className="tb-step-badge">Table Reservation</span>
            <h1 className="tb-serif">Check Free Tables &amp; Reserve</h1>
          </div>
          <button type="button" className="tb-chip" onClick={() => void onRefresh()}>
            <RefreshCw size={13} style={{ marginRight: 5, verticalAlign: 'middle' }} />
            Refresh Live Status
          </button>
        </div>

        {/* Confirmed Booking Banner */}
        {bookedTable && (
          <div
            style={{
              background: '#e6f6ea',
              border: '1.5px solid #86efac',
              color: '#14532d',
              borderRadius: 16,
              padding: '16px 20px',
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <CheckCircle2 size={26} />
              <div>
                <strong style={{ fontSize: 16.5, display: 'block' }}>
                  {formatTableTitle(bookedTable.tableNumber)} Reserved!
                </strong>
                <span style={{ fontSize: 13.5 }}>
                  {bookedTable.reservationTime} · {bookedTable.guestCount}{' '}
                  {bookedTable.guestCount === 1 ? 'Guest' : 'Guests'}
                </span>
              </div>
            </div>
            <button type="button" className="tb-book-btn" style={{ width: 'auto' }} onClick={onOpenMenu}>
              Browse Menu While You Wait →
            </button>
          </div>
        )}

        {/* Step 1: Guests, Date & Time */}
        <section className="tb-controls-card" aria-label="Choose Guests Date and Time">
          <div className="tb-control-grid">
            <div className="tb-control-box">
              <div className="tb-control-label">
                <Users size={15} /> 1. How many people?
              </div>
              <div className="tb-chip-row">
                {QUICK_GUEST_COUNTS.map((n) => (
                  <button
                    key={n}
                    type="button"
                    className={`tb-chip ${guestCount === n ? 'is-active' : ''}`}
                    onClick={() => setGuestCount(n)}
                  >
                    {n} {n === 8 ? '+' : ''}
                  </button>
                ))}
              </div>
            </div>

            <div className="tb-control-box">
              <div className="tb-control-label">
                <Calendar size={15} /> 2. Which day?
              </div>
              <div className="tb-chip-row">
                <button
                  type="button"
                  className={`tb-chip ${schedule.startDate === todayStr ? 'is-active' : ''}`}
                  onClick={() => setSchedule((prev) => updateReservationStartDate(prev, todayStr))}
                >
                  Today
                </button>
                <button
                  type="button"
                  className={`tb-chip ${schedule.startDate === tomorrowStr ? 'is-active' : ''}`}
                  onClick={() => setSchedule((prev) => updateReservationStartDate(prev, tomorrowStr))}
                >
                  Tomorrow
                </button>
                <input
                  type="date"
                  className="tb-date-input"
                  min={todayStr}
                  value={schedule.startDate}
                  onChange={(e) => setSchedule((prev) => updateReservationStartDate(prev, e.target.value))}
                  aria-label="Pick reservation date"
                />
              </div>
            </div>

            <div className="tb-control-box">
              <div className="tb-control-label">
                <Clock size={15} /> 3. Arrival time?
              </div>
              <div className="tb-chip-row">
                {QUICK_TIME_SLOTS.map((slot) => (
                  <button
                    key={slot.value}
                    type="button"
                    className={`tb-chip ${schedule.startTime === slot.value ? 'is-active' : ''}`}
                    onClick={() => setSchedule((prev) => updateReservationStartTime(prev, slot.value))}
                  >
                    {slot.label}
                  </button>
                ))}
                <input
                  type="time"
                  className="tb-date-input"
                  value={schedule.startTime}
                  onChange={(e) => setSchedule((prev) => updateReservationStartTime(prev, e.target.value))}
                  aria-label="Custom arrival time"
                />
              </div>
            </div>
          </div>
        </section>

        {/* Live Availability Status Strip & Area Filter */}
        <div className="tb-summary-bar">
          <div className="tb-status-counts">
            <span className="tb-pill-free">{freeCount} Free Tables</span>
            {busyCount > 0 && <span className="tb-pill-busy">{busyCount} Unavailable</span>}
            <span style={{ fontSize: 13, color: 'var(--tb-muted)' }}>
              for <strong>{guestCount} {guestCount === 1 ? 'Guest' : 'Guests'}</strong> · <strong>{slotSummary}</strong>
            </span>
          </div>

          <div className="tb-chip-row">
            <button
              type="button"
              className={`tb-chip ${onlyFreeFilter ? 'is-active' : ''}`}
              onClick={() => setOnlyFreeFilter((prev) => !prev)}
            >
              {onlyFreeFilter ? '✓ Showing Only Free' : 'Only Free Tables'}
            </button>
            {sections.length > 1 && (
              <>
                <button
                  type="button"
                  className={`tb-chip ${selectedAreaId === 'ALL' ? 'is-active' : ''}`}
                  onClick={() => setSelectedAreaId('ALL')}
                >
                  All Areas
                </button>
                {sections.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    className={`tb-chip ${selectedAreaId === s.id ? 'is-active' : ''}`}
                    onClick={() => setSelectedAreaId(s.id)}
                  >
                    {s.name}
                  </button>
                ))}
              </>
            )}
          </div>
        </div>

        {/* Visual Tables Grid */}
        {visibleGroups.length === 0 ? (
          <EmptyState
            title="No free tables match this filter"
            description="Try turning off 'Only Free Tables' or choosing another arrival time or area."
            action={
              <button
                type="button"
                className="tb-book-btn"
                style={{ width: 'auto' }}
                onClick={() => {
                  setOnlyFreeFilter(false);
                  setSelectedAreaId('ALL');
                }}
              >
                Show All Tables
              </button>
            }
          />
        ) : (
          visibleGroups.map((grp) => (
            <section key={grp.id}>
              <div className="tb-area-head">
                <h2 style={{ margin: 0, fontSize: 17, display: 'flex', alignItems: 'center', gap: 6 }}>
                  <MapPin size={15} style={{ color: 'var(--tb-accent)' }} /> {grp.name}
                </h2>
              </div>

              <div className="tb-table-grid">
                {grp.tables.map((tbl) => {
                  const verdict = tableVerdicts.get(tbl.id) ?? { state: 'FREE', reason: 'Free' };
                  const isFree = verdict.state === 'FREE';
                  const tblLabel = formatTableTitle(tbl.tableNumber);
                  return (
                    <article key={tbl.id} className={`tb-table-card ${isFree ? 'is-free' : 'is-busy'}`}>
                      <div className="tb-table-top">
                        <div>
                          <div className="tb-table-name">{tblLabel}</div>
                          <div className="tb-table-seats">
                            <Users size={13} /> {tbl.capacity} Seats
                          </div>
                        </div>

                        {verdict.state === 'FREE' && <span className="tb-badge-free">✓ Free</span>}
                        {verdict.state === 'OCCUPIED_NOW' && <span className="tb-badge-busy">Busy Now</span>}
                        {verdict.state === 'RESERVED_CONFLICT' && <span className="tb-badge-busy">Booked</span>}
                        {verdict.state === 'TOO_SMALL' && <span className="tb-badge-small">{tbl.capacity} Seats</span>}
                      </div>

                      <div style={{ fontSize: 12.5, color: isFree ? '#166534' : '#64748b', fontWeight: 500 }}>
                        {verdict.reason}
                      </div>

                      <button
                        type="button"
                        className="tb-book-btn"
                        disabled={!isFree}
                        onClick={() => {
                          setBookingError('');
                          setCustomerName(user?.fullName ?? '');
                          setBookingTable(tbl);
                        }}
                      >
                        {isFree ? `Reserve ${tblLabel}` : 'Unavailable at This Time'}
                      </button>
                    </article>
                  );
                })}
              </div>
            </section>
          ))
        )}
      </main>

      {/* Clean 2-Field Booking Modal */}
      <Modal
        open={Boolean(bookingTable)}
        title={`Reserve ${bookingTable ? formatTableTitle(bookingTable.tableNumber) : 'Table'}`}
        onClose={() => {
          if (!bookingBusy) setBookingTable(null);
        }}
      >
        {bookingTable && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setBookingError('');
              const errMsg = validateReservationSchedule(schedule);
              if (errMsg) {
                setBookingError(errMsg);
                return;
              }
              setBookingBusy(true);
              try {
                await onBookFullTable({
                  tableId: bookingTable.id,
                  customerName: customerName.trim() || 'Guest',
                  customerPhone: customerPhone.trim(),
                  reservationTime: formatReservationSlotPreview(schedule) || slotSummary,
                  reservationStartDate: schedule.startDate,
                  reservationEndDate: schedule.endDate,
                  reservationStartTime: schedule.startTime,
                  reservationEndTime: schedule.endTime,
                  guestCount: Math.min(guestCount, bookingTable.capacity),
                });
                setBookingTable(null);
              } catch (err) {
                setBookingError(err instanceof Error ? err.message : 'Unable to complete booking.');
              } finally {
                setBookingBusy(false);
              }
            }}
          >
            <div
              style={{
                background: '#f4f0e6',
                borderRadius: 12,
                padding: 14,
                marginBottom: 14,
                display: 'grid',
                gap: 6,
                fontSize: 13.5,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700, fontSize: 15 }}>
                <Sparkles size={16} style={{ color: '#526728' }} />
                {formatTableTitle(bookingTable.tableNumber)} · {bookingTable.sectionName} ({bookingTable.capacity} Seats)
              </div>
              <div>
                <Calendar size={14} style={{ verticalAlign: 'text-bottom', marginRight: 6 }} />
                {slotSummary}
              </div>
              <div>
                <Users size={14} style={{ verticalAlign: 'text-bottom', marginRight: 6 }} />
                {guestCount} {guestCount === 1 ? 'Guest' : 'Guests'}
              </div>
            </div>

            {bookingError && (
              <div className="k-banner k-banner-danger" style={{ marginBottom: 12 }}>
                {bookingError}
              </div>
            )}

            <div className="k-field">
              <label className="k-label">Your Name</label>
              <input
                className="k-input"
                required
                placeholder="Enter your name"
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
              />
            </div>

            <div className="k-field">
              <label className="k-label">Mobile Number</label>
              <input
                className="k-input"
                required
                type="tel"
                placeholder="10-digit mobile number"
                value={customerPhone}
                onChange={(e) => setCustomerPhone(e.target.value)}
              />
            </div>

            <div className="k-row" style={{ justifyContent: 'flex-end', marginTop: 14 }}>
              <button type="button" className="k-btn" disabled={bookingBusy} onClick={() => setBookingTable(null)}>
                Cancel
              </button>
              <button type="submit" className="tb-book-btn" style={{ width: 'auto', padding: '10px 18px' }} disabled={bookingBusy}>
                {bookingBusy ? 'Reserving…' : 'Confirm Reservation'}
              </button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
