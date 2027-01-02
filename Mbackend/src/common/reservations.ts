import { col, COLLECTIONS } from '../config/db.js';
import { ApiException } from './errors.js';
import { newId, nowIso } from './moneyMath.js';

function pad2(n: number): string {
  return String(Math.floor(n)).padStart(2, '0');
}

function toLocalDateStr(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

function toLocalTimeStr(d: Date): string {
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

function parseSlotIso(dateStr: string, timeStr: string): string | null {
  const cleanDate = String(dateStr ?? '').trim();
  const cleanTime = String(timeStr ?? '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(cleanDate) || !/^\d{2}:\d{2}/.test(cleanTime)) return null;
  const hhmm = cleanTime.slice(0, 5);
  const dt = new Date(`${cleanDate}T${hhmm}:00`);
  if (Number.isNaN(dt.getTime())) return null;
  return dt.toISOString();
}

export function buildSlotLabel(
  startDate: string,
  startTime: string,
  endDate: string,
  endTime: string,
  fallback?: string | null
): string {
  const cleanFallback = String(fallback ?? '').trim();
  if (cleanFallback) return cleanFallback;
  if (!startDate && !startTime) return '';
  if (endDate && endDate !== startDate) {
    return `${startDate} ${startTime} – ${endDate} ${endTime}`.trim();
  }
  if (endTime) {
    return `${startDate} ${startTime} – ${endTime}`.trim();
  }
  return `${startDate} ${startTime}`.trim();
}

export function buildReservationDoc(params: {
  table: Record<string, any>;
  body: Record<string, any>;
  source: 'CUSTOMER' | 'STAFF';
  customerId?: string | null;
  createdBy?: string | null;
  createdByName?: string | null;
  sectionName?: string | null;
}): Record<string, any> & { _id: string } {
  const { table, body, source, customerId = null, createdBy = null, createdByName = null, sectionName = null } = params;
  const now = new Date();
  const nowStr = nowIso();

  const startDateRaw = String(body.reservationStartDate ?? body.startDate ?? '').trim();
  const endDateRaw = String(body.reservationEndDate ?? body.endDate ?? startDateRaw).trim();
  const startTimeRaw = String(body.reservationStartTime ?? body.startTime ?? '').trim();
  const endTimeRaw = String(body.reservationEndTime ?? body.endTime ?? '').trim();

  let startAt = parseSlotIso(startDateRaw, startTimeRaw);
  let endAt = parseSlotIso(endDateRaw, endTimeRaw);

  if (!startAt && body.reservedFor) {
    const parsed = new Date(String(body.reservedFor));
    if (!Number.isNaN(parsed.getTime())) {
      startAt = parsed.toISOString();
    }
  }
  if (!startAt) {
    const fallbackStart = new Date(now.getTime() + 15 * 60 * 1000);
    startAt = fallbackStart.toISOString();
  }
  if (!endAt) {
    const sDate = new Date(startAt);
    endAt = new Date(sDate.getTime() + 90 * 60 * 1000).toISOString();
  }

  const startMs = new Date(startAt).getTime();
  const endMs = new Date(endAt).getTime();
  if (endMs <= startMs) {
    throw ApiException.badRequest(
      'INVALID_RESERVATION_SLOT',
      'Reservation end date/time must be after start date/time.'
    );
  }

  const startDt = new Date(startAt);
  const endDt = new Date(endAt);
  const startDate = startDateRaw || toLocalDateStr(startDt);
  const endDate = endDateRaw || toLocalDateStr(endDt);
  const startTime = startTimeRaw || toLocalTimeStr(startDt);
  const endTime = endTimeRaw || toLocalTimeStr(endDt);

  const guestName = String(body.customerName ?? body.guestName ?? body.reservationName ?? 'Guest').trim() || 'Guest';
  const guestPhone = String(body.customerPhone ?? body.guestPhone ?? body.reservationPhone ?? body.phone ?? '').trim();
  const maxCap = Math.max(1, Number(table.capacity ?? 40));
  const rawGuests = Number(body.guestCount ?? body.partySize ?? body.paxCount ?? 2);
  const guestCount = Math.max(1, Math.min(Number.isFinite(rawGuests) ? rawGuests : 2, Math.max(maxCap, 40)));
  const slotLabel = buildSlotLabel(
    startDate,
    startTime,
    endDate,
    endTime,
    body.slotLabel ?? body.reservationTime ?? null
  );

  return {
    _id: newId(),
    tenantId: String(table.tenantId),
    branchId: String(table.branchId),
    tableId: String(table._id),
    tableNumber: String(table.tableNumber ?? '').trim(),
    sectionId: table.sectionId ? String(table.sectionId) : null,
    sectionName: sectionName ?? (table.sectionName ? String(table.sectionName).trim() : null),
    customerId,
    customerName: guestName,
    customerPhone: guestPhone,
    guestName,
    guestPhone,
    guestCount,
    partySize: guestCount,
    startDate,
    endDate,
    startTime,
    endTime,
    startAt,
    endAt,
    reservedFor: startAt,
    slotLabel,
    reservationTime: slotLabel,
    source,
    status: 'CONFIRMED',
    notes: String(body.notes ?? '').trim(),
    createdBy,
    createdByName,
    createdAt: nowStr,
    updatedAt: nowStr,
  };
}

export async function assertNoReservationOverlap(
  tenantId: string,
  tableId: string,
  startAt: string,
  endAt: string
): Promise<void> {
  const newStart = new Date(startAt).getTime();
  const newEnd = new Date(endAt).getTime();
  if (!Number.isFinite(newStart) || !Number.isFinite(newEnd)) return;

  const existing = await col(COLLECTIONS.tableReservations)
    .find({
      tenantId,
      tableId,
      status: { $in: ['CONFIRMED', 'RESERVED'] },
    })
    .toArray();

  for (const r of existing) {
    const eStart = r.startAt ? new Date(r.startAt).getTime() : r.reservedFor ? new Date(r.reservedFor).getTime() : 0;
    const eEnd = r.endAt ? new Date(r.endAt).getTime() : eStart ? eStart + 90 * 60 * 1000 : 0;
    if (!eStart || !eEnd) continue;
    if (newStart < eEnd && newEnd > eStart) {
      const label = r.slotLabel || r.reservationTime || `${r.startDate ?? ''} ${r.startTime ?? ''}`.trim();
      throw ApiException.conflict(
        'RESERVATION_SLOT_CONFLICT',
        `This table is already reserved during ${label || 'the selected time slot'}. Please pick another slot or table.`
      );
    }
  }
}

export function isReservationUpcoming(r: Record<string, any>, nowMs = Date.now()): boolean {
  const status = String(r?.status ?? '').toUpperCase();
  if (!['CONFIRMED', 'RESERVED', 'PENDING'].includes(status)) return false;
  const endMs = r.endAt ? new Date(r.endAt).getTime() : r.reservedFor ? new Date(r.reservedFor).getTime() + 90 * 60 * 1000 : 0;
  if (endMs && Number.isFinite(endMs) && endMs < nowMs) return false;
  return true;
}

export function toReservationSummaryDto(r: Record<string, any>): Record<string, any> {
  const startAt = r.startAt || r.reservedFor || r.createdAt || nowIso();
  const endAt = r.endAt || new Date(new Date(startAt).getTime() + 90 * 60 * 1000).toISOString();
  const startDate = r.startDate || toLocalDateStr(new Date(startAt));
  const endDate = r.endDate || toLocalDateStr(new Date(endAt));
  const startTime = r.startTime || toLocalTimeStr(new Date(startAt));
  const endTime = r.endTime || toLocalTimeStr(new Date(endAt));
  const customerName = String(r.customerName ?? r.guestName ?? 'Guest').trim() || 'Guest';
  const customerPhone = String(r.customerPhone ?? r.guestPhone ?? '').trim();
  const guestCount = Math.max(1, Number(r.guestCount ?? r.partySize ?? 2));
  const slotLabel = buildSlotLabel(startDate, startTime, endDate, endTime, r.slotLabel ?? r.reservationTime ?? null);

  return {
    id: String(r._id ?? r.id ?? ''),
    tableId: r.tableId ? String(r.tableId) : null,
    tableNumber: r.tableNumber ? String(r.tableNumber) : '',
    sectionName: r.sectionName ? String(r.sectionName) : null,
    customerName,
    customerPhone,
    guestName: customerName,
    guestPhone: customerPhone,
    guestCount,
    partySize: guestCount,
    startDate,
    endDate,
    startTime,
    endTime,
    startAt,
    endAt,
    slotLabel,
    reservationTime: slotLabel,
    source: r.source ? String(r.source) : r.customerId ? 'CUSTOMER' : 'STAFF',
    status: String(r.status ?? 'CONFIRMED'),
    notes: String(r.notes ?? ''),
    createdAt: r.createdAt ?? nowIso(),
  };
}

export function isReservationImminent(startAt: string, endAt: string, nowMs = Date.now()): boolean {
  const sMs = new Date(startAt).getTime();
  const eMs = new Date(endAt).getTime();
  return Number.isFinite(sMs) && Number.isFinite(eMs) && sMs < nowMs + 2 * 60 * 60 * 1000 && eMs > nowMs;
}
