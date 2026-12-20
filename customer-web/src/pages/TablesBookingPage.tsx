import { useMemo, useState } from 'react';
import { Calendar, CheckCircle2, Clock, RefreshCw, Users, Utensils } from 'lucide-react';
import { EmptyState, Modal, PageHeader, StatusBadge } from '../core/ui';
import {
  createDefaultReservationSchedule,
  formatReservationSlotPreview,
  toLocalDateString,
  updateReservationEndDate,
  updateReservationEndTime,
  updateReservationStartDate,
  updateReservationStartTime,
  validateReservationSchedule,
  type ReservationScheduleState,
} from '../core/reservationSchedule';
import type {
  FloorSectionDto,
  PublicRestaurantDto,
  PublicTableAvailabilityDto,
  UserProfileDto,
} from '../core/contracts';

export function TablesBookingPage({
  user,
  selectedRestaurant,
  sections,
  tables,
  selectedTableId,
  selectedChairNumbers,
  bookedTable,
  onRefresh,
  onChooseDineInSeat,
  onBookFullTable,
  onGoDiscover,
}: {
  user: UserProfileDto | null;
  selectedRestaurant: PublicRestaurantDto | null;
  sections: FloorSectionDto[];
  tables: PublicTableAvailabilityDto[];
  selectedTableId: string;
  selectedChairNumbers: number[];
  bookedTable: { tableNumber: string; reservationTime: string; guestCount: number } | null;
  onRefresh: () => Promise<void>;
  onChooseDineInSeat: (table: PublicTableAvailabilityDto, chairNumbers: number[]) => void;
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
  const [selectedAreaId, setSelectedAreaId] = useState<string>('ALL');
  const [chairDraftByTable, setChairDraftByTable] = useState<Record<string, number[]>>({});
  const [bookingTable, setBookingTable] = useState<PublicTableAvailabilityDto | null>(null);
  const [bookingForm, setBookingForm] = useState<
    {
      customerName: string;
      customerPhone: string;
      guestCount: number;
    } & ReservationScheduleState
  >(() => ({
    customerName: user?.fullName ?? '',
    customerPhone: '',
    guestCount: 4,
    ...createDefaultReservationSchedule(),
  }));
  const [bookingError, setBookingError] = useState('');
  const [bookingBusy, setBookingBusy] = useState(false);

  const areaGroups = useMemo(() => {
    const map = new Map<string, { id: string; name: string; tables: PublicTableAvailabilityDto[] }>();
    for (const s of sections) {
      map.set(s.id, { id: s.id, name: s.name, tables: [] });
    }
    for (const t of tables) {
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
  }, [sections, tables]);

  const visibleGroups = selectedAreaId === 'ALL'
    ? areaGroups
    : areaGroups.filter((g) => g.id === selectedAreaId);

  if (!selectedRestaurant) {
    return (
      <EmptyState
        title="No restaurant selected"
        description="Choose a restaurant first to browse tables and book a seat."
        action={<button type="button" className="k-btn k-btn-primary" onClick={onGoDiscover}>Discover Restaurants</button>}
      />
    );
  }

  const toggleChair = (tableId: string, chair: number) => {
    setChairDraftByTable((prev) => {
      const curr = prev[tableId] ?? [];
      const next = curr.includes(chair) ? curr.filter((c) => c !== chair) : [...curr, chair].sort((a, b) => a - b);
      return { ...prev, [tableId]: next };
    });
  };

  return (
    <>
      <PageHeader
        title={`${selectedRestaurant.tenantName} — Tables & Booking`}
        subtitle="Book a full table in advance, or pick a full table / specific free chair(s) to dine in and order directly."
        actions={
          <button type="button" className="k-btn k-btn-sm" onClick={() => void onRefresh()}>
            <RefreshCw size={14} /> Refresh Availability
          </button>
        }
      />

      {bookedTable && (
        <div className="k-banner k-banner-info" style={{ marginBottom: 14 }}>
          <span>
            <CheckCircle2 size={15} style={{ verticalAlign: 'text-bottom', marginRight: 6 }} />
            <strong>Table {bookedTable.tableNumber} Reserved!</strong> Slot: {bookedTable.reservationTime} · {bookedTable.guestCount} Guests.
          </span>
        </div>
      )}

      {areaGroups.length > 1 && (
        <div className="k-row" style={{ marginBottom: 14 }}>
          <button
            type="button"
            className={`k-btn k-btn-sm ${selectedAreaId === 'ALL' ? 'k-btn-primary' : ''}`}
            onClick={() => setSelectedAreaId('ALL')}
          >
            All Areas ({tables.length})
          </button>
          {areaGroups.map((g) => (
            <button
              key={g.id}
              type="button"
              className={`k-btn k-btn-sm ${selectedAreaId === g.id ? 'k-btn-primary' : ''}`}
              onClick={() => setSelectedAreaId(g.id)}
            >
              {g.name} ({g.tables.length})
            </button>
          ))}
        </div>
      )}

      {tables.length === 0 ? (
        <EmptyState
          title="No tables configured for online view"
          description="You can still place Pickup or Delivery orders from the Menu."
        />
      ) : (
        visibleGroups.map((grp) => (
          <div key={grp.id} style={{ marginBottom: 22 }}>
            <h2 style={{ fontSize: 16, marginBottom: 10 }}>{grp.name}</h2>
            <div className="k-grid k-grid-3">
              {grp.tables.map((tbl) => {
                const draftChairs = chairDraftByTable[tbl.id] ?? (selectedTableId === tbl.id ? selectedChairNumbers : []);
                const allowInstantDineIn = tbl.canInstantDineIn ?? (tbl.status !== 'RESERVED' && tbl.freeChairs.length > 0);
                const canOrderFullNow = allowInstantDineIn && tbl.occupiedChairs.length === 0 && !tbl.fullTableOccupied;
                const isSelectedTable = selectedTableId === tbl.id;
                const badgeStatus = tbl.fullTableOccupied || (tbl.status === 'OCCUPIED' && tbl.freeChairs.length === 0)
                  ? 'OCCUPIED'
                  : tbl.status === 'RESERVED'
                  ? 'RESERVED'
                  : 'AVAILABLE';
                const slots = tbl.upcomingReservations ?? [];

                return (
                  <div
                    key={tbl.id}
                    className="k-card"
                    style={{
                      borderColor: isSelectedTable ? 'var(--primary)' : undefined,
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 10,
                    }}
                  >
                    <div className="k-between">
                      <div>
                        <strong style={{ fontSize: 16 }}>Table {tbl.tableNumber}</strong>
                        <div className="k-muted" style={{ fontSize: 12 }}>
                          <Users size={12} style={{ verticalAlign: 'text-bottom', marginRight: 4 }} />
                          {tbl.freeChairs.length}/{tbl.capacity} Chairs Free
                        </div>
                      </div>
                      <StatusBadge status={badgeStatus} />
                    </div>

                    {(slots.length > 0 || (tbl.status === 'RESERVED' && tbl.reservationTime)) && (
                      <div style={{ background: '#f5f3ff', border: '1px solid #ddd6fe', borderRadius: 6, padding: '6px 8px', fontSize: 11.5, color: '#5b21b6' }}>
                        <strong>Reserved Slots:</strong>
                        {slots.length > 0 ? (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: 2, marginTop: 2 }}>
                            {slots.map((s) => (
                              <span key={s.id}>• {s.slotLabel}</span>
                            ))}
                          </div>
                        ) : (
                          <div>{tbl.reservationTime}</div>
                        )}
                        <div style={{ marginTop: 2, fontSize: 11, opacity: 0.85 }}>
                          Other dates &amp; free time slots can still be booked.
                        </div>
                      </div>
                    )}

                    {allowInstantDineIn && (
                      <div>
                        <div style={{ fontSize: 11.5, fontWeight: 600, marginBottom: 6, color: 'var(--text-muted)' }}>
                          Select Chair(s) for Dine-In Order:
                        </div>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                          {Array.from({ length: tbl.capacity }, (_, i) => i + 1).map((c) => {
                            const occupied = tbl.occupiedChairs.includes(c) || !tbl.freeChairs.includes(c);
                            const picked = draftChairs.includes(c);
                            return (
                              <button
                                key={c}
                                type="button"
                                disabled={occupied}
                                className={`k-btn k-btn-sm ${picked ? 'k-btn-primary' : ''}`}
                                style={{
                                  padding: '4px 9px',
                                  fontSize: 11.5,
                                  opacity: occupied ? 0.5 : 1,
                                  background: occupied ? '#fef3c7' : undefined,
                                  color: occupied ? '#92400e' : undefined,
                                }}
                                onClick={() => toggleChair(tbl.id, c)}
                              >
                                {occupied ? `C${c} Busy` : picked ? `✓ C${c}` : `C${c}`}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    <div className="k-row" style={{ marginTop: 'auto', gap: 6, flexWrap: 'wrap' }}>
                      {canOrderFullNow && (
                        <button
                          type="button"
                          className="k-btn k-btn-sm k-btn-primary"
                          onClick={() => onChooseDineInSeat(tbl, [])}
                        >
                          <Utensils size={13} /> Order Full Table
                        </button>
                      )}

                      <button
                        type="button"
                        className="k-btn k-btn-sm"
                        onClick={() => {
                          setBookingError('');
                          setBookingForm({
                            customerName: user?.fullName ?? '',
                            customerPhone: '',
                            guestCount: tbl.capacity,
                            ...createDefaultReservationSchedule(),
                          });
                          setBookingTable(tbl);
                        }}
                      >
                        <Calendar size={13} /> Book Date &amp; Time
                      </button>

                      {allowInstantDineIn && tbl.freeChairs.length > 0 && (
                        <button
                          type="button"
                          className="k-btn k-btn-sm k-btn-success"
                          disabled={draftChairs.length === 0}
                          onClick={() => onChooseDineInSeat(tbl, draftChairs)}
                        >
                          Order Selected ({draftChairs.length > 0 ? draftChairs.map((c) => `C${c}`).join(',') : 'Pick Chair'})
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ))
      )}

      <Modal
        open={Boolean(bookingTable)}
        title={`Reserve Table ${bookingTable?.tableNumber ?? ''}`}
        onClose={() => {
          if (!bookingBusy) setBookingTable(null);
        }}
      >
        {bookingTable && (() => {
          const todayStr = toLocalDateString(new Date());
          const slotPreview = formatReservationSlotPreview(bookingForm);
          const existingSlots = bookingTable.upcomingReservations ?? [];
          return (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setBookingError('');
                const errMsg = validateReservationSchedule(bookingForm);
                if (errMsg) {
                  setBookingError(errMsg);
                  return;
                }
                setBookingBusy(true);
                try {
                  await onBookFullTable({
                    tableId: bookingTable.id,
                    customerName: bookingForm.customerName,
                    customerPhone: bookingForm.customerPhone,
                    reservationTime: slotPreview || `${bookingForm.startTime}–${bookingForm.endTime}`,
                    reservationStartDate: bookingForm.startDate,
                    reservationEndDate: bookingForm.endDate,
                    reservationStartTime: bookingForm.startTime,
                    reservationEndTime: bookingForm.endTime,
                    guestCount: bookingForm.guestCount,
                  });
                  setBookingTable(null);
                } catch (err) {
                  setBookingError(err instanceof Error ? err.message : 'Unable to complete booking.');
                } finally {
                  setBookingBusy(false);
                }
              }}
            >
              <div className="k-muted" style={{ marginBottom: 10 }}>
                {bookingTable.sectionName} · Capacity: {bookingTable.capacity} Chairs
              </div>

              {bookingError && (
                <div className="k-banner k-banner-warning" style={{ marginBottom: 12, color: '#991b1b', background: '#fef2f2', borderColor: '#fecaca' }}>
                  {bookingError}
                </div>
              )}

              {existingSlots.length > 0 && (
                <div className="k-banner k-banner-warning" style={{ marginBottom: 12, fontSize: 12 }}>
                  <strong>Already Reserved Slots on Table {bookingTable.tableNumber}:</strong>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 2, marginTop: 4 }}>
                    {existingSlots.map((s) => (
                      <span key={s.id}>• {s.slotLabel}</span>
                    ))}
                  </div>
                  <div style={{ marginTop: 4 }}>Select any free date or non-overlapping time below.</div>
                </div>
              )}

              {!user && (
                <div className="k-field">
                  <label className="k-label">Your Name</label>
                  <input
                    className="k-input"
                    required
                    value={bookingForm.customerName}
                    onChange={(e) => setBookingForm({ ...bookingForm, customerName: e.target.value })}
                  />
                </div>
              )}
              <div className="k-grid k-grid-2">
                <div className="k-field">
                  <label className="k-label">Phone Number</label>
                  <input
                    className="k-input"
                    required
                    placeholder="10-digit mobile number"
                    value={bookingForm.customerPhone}
                    onChange={(e) => setBookingForm({ ...bookingForm, customerPhone: e.target.value })}
                  />
                </div>
                <div className="k-field">
                  <label className="k-label">Number of Guests (Max {bookingTable.capacity})</label>
                  <input
                    className="k-input"
                    type="number"
                    min={1}
                    max={bookingTable.capacity}
                    required
                    value={bookingForm.guestCount}
                    onChange={(e) => setBookingForm({ ...bookingForm, guestCount: Number(e.target.value) })}
                  />
                </div>
              </div>

              <div className="k-grid k-grid-2">
                <div className="k-field">
                  <label className="k-label">Start Date</label>
                  <input
                    className="k-input"
                    type="date"
                    min={todayStr}
                    required
                    value={bookingForm.startDate}
                    onChange={(e) => {
                      setBookingError('');
                      setBookingForm((prev) => ({
                        ...prev,
                        ...updateReservationStartDate(prev, e.target.value),
                      }));
                    }}
                  />
                </div>
                <div className="k-field">
                  <label className="k-label">End Date</label>
                  <input
                    className="k-input"
                    type="date"
                    min={bookingForm.startDate || todayStr}
                    required
                    value={bookingForm.endDate}
                    onChange={(e) => {
                      setBookingError('');
                      setBookingForm((prev) => ({
                        ...prev,
                        ...updateReservationEndDate(prev, e.target.value),
                      }));
                    }}
                  />
                </div>
              </div>

              <div className="k-grid k-grid-2">
                <div className="k-field">
                  <label className="k-label">Start Time</label>
                  <input
                    className="k-input"
                    type="time"
                    required
                    value={bookingForm.startTime}
                    onChange={(e) => {
                      setBookingError('');
                      setBookingForm((prev) => ({
                        ...prev,
                        ...updateReservationStartTime(prev, e.target.value),
                      }));
                    }}
                  />
                </div>
                <div className="k-field">
                  <label className="k-label">End Time (Auto +1 hr, editable)</label>
                  <input
                    className="k-input"
                    type="time"
                    required
                    value={bookingForm.endTime}
                    onChange={(e) => {
                      setBookingError('');
                      setBookingForm((prev) => ({
                        ...prev,
                        ...updateReservationEndTime(prev, e.target.value),
                      }));
                    }}
                  />
                </div>
              </div>

              {slotPreview && (
                <div style={{ padding: '8px 10px', borderRadius: 6, background: '#f5f3ff', color: '#5b21b6', fontSize: 12, fontWeight: 600, display: 'flex', alignItems: 'center', gap: 6, marginBottom: 10 }}>
                  <Clock size={14} /> Booking Slot: {slotPreview}
                </div>
              )}

              <div className="k-row" style={{ justifyContent: 'flex-end', marginTop: 10 }}>
                <button type="button" className="k-btn" disabled={bookingBusy} onClick={() => setBookingTable(null)}>Cancel</button>
                <button type="submit" className="k-btn k-btn-primary" disabled={bookingBusy}>
                  {bookingBusy ? 'Booking...' : 'Confirm Booking'}
                </button>
              </div>
            </form>
          );
        })()}
      </Modal>
    </>
  );
}
