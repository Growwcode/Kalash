package com.kalas.hospitality.service;

import com.kalas.hospitality.common.ApiException;
import com.kalas.hospitality.domain.Branch;
import com.kalas.hospitality.domain.DiningTable;
import com.kalas.hospitality.domain.FloorSection;
import com.kalas.hospitality.domain.Order;
import com.kalas.hospitality.domain.TableReservation;
import com.kalas.hospitality.domain.Tenant;
import com.kalas.hospitality.repository.BranchRepository;
import com.kalas.hospitality.repository.DiningTableRepository;
import com.kalas.hospitality.repository.FloorSectionRepository;
import com.kalas.hospitality.repository.OrderRepository;
import com.kalas.hospitality.repository.TableReservationRepository;
import com.kalas.hospitality.repository.TenantRepository;
import com.kalas.hospitality.security.TenantPrincipal;
import org.springframework.stereotype.Service;

import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.time.format.DateTimeFormatter;
import java.time.temporal.ChronoUnit;
import java.util.*;
import java.util.stream.Collectors;

/**
 * Coordinates table/chair seat validation, shared-table occupancy syncing,
 * and customer table bookings across POS, Waiter, and Customer channels.
 */
@Service
public class TableSeatService {
    public static final List<String> INACTIVE_ORDER_STATUSES = List.of("PAID", "CANCELLED", "HOLD");
    private static final DateTimeFormatter SHORT_DATE_FMT = DateTimeFormatter.ofPattern("dd MMM", Locale.ENGLISH);

    private final DiningTableRepository tableRepo;
    private final OrderRepository orderRepo;
    private final FloorSectionRepository sectionRepo;
    private final TenantRepository tenantRepo;
    private final BranchRepository branchRepo;
    private final TableReservationRepository reservationRepo;
    private final OutboxService outboxService;

    public TableSeatService(
            DiningTableRepository tableRepo,
            OrderRepository orderRepo,
            FloorSectionRepository sectionRepo,
            TenantRepository tenantRepo,
            BranchRepository branchRepo,
            TableReservationRepository reservationRepo,
            OutboxService outboxService) {
        this.tableRepo = tableRepo;
        this.orderRepo = orderRepo;
        this.sectionRepo = sectionRepo;
        this.tenantRepo = tenantRepo;
        this.branchRepo = branchRepo;
        this.reservationRepo = reservationRepo;
        this.outboxService = outboxService;
    }

    public record ResolvedReservationSlot(
            String startDate,
            String endDate,
            String startTime,
            String endTime,
            Instant startAt,
            Instant endAt
    ) {}

    public List<Integer> normalizeAndValidateChairs(DiningTable table, List<Integer> requested) {
        if (requested == null || requested.isEmpty()) {
            return List.of();
        }
        int capacity = Math.max(1, table.getCapacity());
        List<Integer> clean = requested.stream()
                .filter(Objects::nonNull)
                .distinct()
                .sorted()
                .toList();
        for (int chair : clean) {
            if (chair < 1 || chair > capacity) {
                throw ApiException.badRequest(
                        "INVALID_CHAIR_SELECTION",
                        "Chair numbers for Table " + table.getTableNumber() + " must be between 1 and " + capacity + "."
                );
            }
        }
        return clean;
    }

    public String formatChairs(List<Integer> chairs) {
        if (chairs == null || chairs.isEmpty()) return "";
        return chairs.stream().map(c -> "C" + c).collect(Collectors.joining(", "));
    }

    public String formatTableNumber(DiningTable table, List<Integer> chairs) {
        if (table == null) return "NA";
        if (chairs == null || chairs.isEmpty()) {
            return table.getTableNumber();
        }
        return table.getTableNumber() + " (" + formatChairs(chairs) + ")";
    }

    public List<Order> getActiveOrdersOnTable(String tenantId, String branchId, String tableId) {
        if (tableId == null || tableId.isBlank()) return List.of();
        return orderRepo.findByTenantIdAndBranchIdAndTableIdAndStatusNotIn(
                tenantId, branchId, tableId, INACTIVE_ORDER_STATUSES
        );
    }

    public void validateChairAvailability(
            DiningTable table,
            List<Integer> requestedChairs,
            String excludeOrderId,
            TenantPrincipal customerActor,
            boolean enforceReservationCheck) {
        List<Order> activeOrders = getActiveOrdersOnTable(table.getTenantId(), table.getBranchId(), table.getId())
                .stream()
                .filter(o -> excludeOrderId == null || !excludeOrderId.equals(o.getId()))
                .toList();

        if (enforceReservationCheck) {
            Instant now = Instant.now();
            Instant imminentHorizon = now.plusSeconds(30 * 60);
            List<TableReservation> activeReservations = getUpcomingConfirmedReservations(
                    table.getTenantId(), table.getBranchId(), table.getId(), now);
            for (TableReservation res : activeReservations) {
                if (res.getStartAt() != null && res.getEndAt() != null
                        && res.getStartAt().isBefore(imminentHorizon)
                        && res.getEndAt().isAfter(now)) {
                    boolean ownsBooking = customerActor != null
                            && res.getReservedByCustomerId() != null
                            && res.getReservedByCustomerId().equals(customerActor.userId());
                    if (!ownsBooking) {
                        throw ApiException.conflict(
                                "TABLE_RESERVED",
                                "Table " + table.getTableNumber() + " is reserved for " + formatSlotLabel(res) + "."
                        );
                    }
                }
            }
            if (activeReservations.isEmpty() && activeOrders.isEmpty() && "RESERVED".equals(table.getStatus())) {
                boolean ownsBooking = customerActor != null
                        && table.getReservedByCustomerId() != null
                        && table.getReservedByCustomerId().equals(customerActor.userId());
                if (!ownsBooking) {
                    throw ApiException.conflict("TABLE_RESERVED", "Table " + table.getTableNumber() + " is currently reserved.");
                }
            }
        }

        if (activeOrders.isEmpty()) {
            return;
        }

        for (Order existing : activeOrders) {
            List<Integer> existingChairs = existing.getChairNumbers();
            if (existingChairs == null || existingChairs.isEmpty()) {
                throw ApiException.conflict(
                        "TABLE_OCCUPIED",
                        "Table " + table.getTableNumber() + " is already occupied as a full table."
                );
            }
        }

        if (requestedChairs == null || requestedChairs.isEmpty()) {
            throw ApiException.conflict(
                    "TABLE_PARTIALLY_OCCUPIED",
                    "Some chairs on Table " + table.getTableNumber() + " already have active orders. Please select free chair(s) instead."
            );
        }

        Set<Integer> occupiedSet = new TreeSet<>();
        for (Order existing : activeOrders) {
            if (existing.getChairNumbers() != null) {
                occupiedSet.addAll(existing.getChairNumbers());
            }
        }
        List<Integer> conflicts = requestedChairs.stream().filter(occupiedSet::contains).toList();
        if (!conflicts.isEmpty()) {
            throw ApiException.conflict(
                    "CHAIRS_ALREADY_OCCUPIED",
                    "Chair(s) " + formatChairs(conflicts) + " on Table " + table.getTableNumber() + " already have an active order."
            );
        }
    }

    public DiningTable syncTableOccupancy(String tenantId, DiningTable table, boolean markPaidIfIdle) {
        List<Order> remaining = getActiveOrdersOnTable(tenantId, table.getBranchId(), table.getId());
        Instant now = Instant.now();
        List<TableReservation> upcoming = getUpcomingConfirmedReservations(tenantId, table.getBranchId(), table.getId(), now);
        if (remaining.isEmpty()) {
            if (markPaidIfIdle) {
                table.setStatus("PAID");
                table.setActiveOrderId(null);
            } else if (!upcoming.isEmpty()) {
                applyPrimaryReservationFields(table, upcoming.getFirst());
                table.setStatus("RESERVED");
                table.setActiveOrderId(null);
                table.setOccupiedSince(null);
            } else {
                clearReservationFields(table);
                table.setStatus("AVAILABLE");
                table.setActiveOrderId(null);
                table.setOccupiedSince(null);
                table.setGuestCount(null);
            }
        } else {
            int capacity = Math.max(1, table.getCapacity());
            boolean hasFullTableOrder = remaining.stream()
                    .anyMatch(o -> o.getChairNumbers() == null || o.getChairNumbers().isEmpty());
            int occupiedSeats;
            if (hasFullTableOrder) {
                occupiedSeats = capacity;
            } else {
                Set<Integer> uniqueSeats = new HashSet<>();
                for (Order o : remaining) {
                    if (o.getChairNumbers() != null) uniqueSeats.addAll(o.getChairNumbers());
                }
                occupiedSeats = Math.min(capacity, uniqueSeats.size());
            }
            table.setActiveOrderId(remaining.getFirst().getId());
            table.setGuestCount(occupiedSeats);
            if (upcoming.isEmpty()) {
                clearReservationFields(table);
            } else {
                applyPrimaryReservationFields(table, upcoming.getFirst());
            }
            if (table.getOccupiedSince() == null) {
                table.setOccupiedSince(Instant.now());
            }
            boolean allBillRequested = remaining.stream()
                    .allMatch(o -> "BILL_REQUESTED".equals(o.getStatus()) || "BILLED".equals(o.getStatus()));
            table.setStatus(allBillRequested ? "BILL_REQUESTED" : "OCCUPIED");
        }
        table.setUpcomingReservations(upcoming.stream().map(this::toSummary).toList());
        table.touch();
        return tableRepo.save(table);
    }

    public Map<String, Object> resolvePublicTableQr(String tableId) {
        DiningTable table = tableRepo.findById(tableId)
                .orElseThrow(() -> ApiException.notFound("TABLE_NOT_FOUND", "Table QR is invalid or expired."));
        Tenant tenant = tenantRepo.findById(table.getTenantId())
                .orElseThrow(() -> ApiException.notFound("RESTAURANT_NOT_FOUND", "Restaurant not found."));
        if ("SUSPENDED".equals(tenant.getStatus())) {
            throw ApiException.forbidden("RESTAURANT_UNAVAILABLE", "Restaurant is currently unavailable.");
        }
        Branch branch = branchRepo.findByIdAndTenantId(table.getBranchId(), table.getTenantId())
                .orElseThrow(() -> ApiException.notFound("BRANCH_NOT_FOUND", "Branch not found."));

        Map<String, Object> m = new LinkedHashMap<>();
        m.put("tenantId", tenant.getId());
        m.put("tenantName", tenant.getName());
        m.put("slug", tenant.getSlug());
        m.put("branchId", branch.getId());
        m.put("branchName", branch.getName());
        m.put("address", branch.getAddress());
        m.put("businessHours", branch.getBusinessHours());
        m.put("currency", "INR");
        m.put("deliveryEnabled", branch.isDeliveryEnabled());
        m.put("pickupEnabled", branch.isPickupEnabled());
        m.put("tableId", table.getId());
        m.put("tableNumber", table.getTableNumber());
        m.put("sectionName", table.getSectionName());
        m.put("capacity", table.getCapacity());
        m.put("status", table.getStatus());
        return m;
    }

    public Map<String, Object> getPublicTableAvailability(String slug, String branchId) {
        Tenant tenant = tenantRepo.findBySlug(slug)
                .orElseThrow(() -> ApiException.notFound("RESTAURANT_NOT_FOUND", "Restaurant not found."));
        List<Branch> branches = branchRepo.findByTenantId(tenant.getId());
        if (branches.isEmpty()) {
            return Map.of("sections", List.of(), "tables", List.of());
        }
        Branch selected = branchId != null && !branchId.isBlank()
                ? branches.stream().filter(b -> b.getId().equals(branchId)).findFirst().orElse(branches.getFirst())
                : branches.getFirst();

        List<FloorSection> sections = sectionRepo.findByTenantIdAndBranchId(tenant.getId(), selected.getId());
        List<DiningTable> tables = hydrateTablesWithReservations(
                tenant.getId(),
                selected.getId(),
                tableRepo.findByTenantIdAndBranchIdOrderByTableNumberAsc(tenant.getId(), selected.getId()),
                selected
        );
        List<Order> branchOrders = orderRepo.findByTenantIdAndBranchIdAndStatusInOrderByCreatedAtDesc(
                tenant.getId(),
                selected.getId(),
                List.of("DRAFT", "CONFIRMED", "IN_KITCHEN", "READY", "SERVED", "BILL_REQUESTED", "BILLED")
        );

        Map<String, List<Order>> ordersByTable = new HashMap<>();
        for (Order o : branchOrders) {
            if (o.getTableId() != null && !o.getTableId().isBlank()) {
                ordersByTable.computeIfAbsent(o.getTableId(), k -> new ArrayList<>()).add(o);
            }
        }

        Instant now = Instant.now();
        Instant imminentHorizon = now.plusSeconds(30 * 60);
        List<Map<String, Object>> tableDtos = new ArrayList<>();
        for (DiningTable t : tables) {
            int cap = Math.max(1, t.getCapacity());
            List<Order> active = ordersByTable.getOrDefault(t.getId(), List.of());
            boolean fullOccupied = active.stream().anyMatch(o -> o.getChairNumbers() == null || o.getChairNumbers().isEmpty());
            Set<Integer> occupiedSet = new TreeSet<>();
            if (fullOccupied) {
                for (int i = 1; i <= cap; i++) occupiedSet.add(i);
            } else {
                for (Order o : active) {
                    if (o.getChairNumbers() != null) {
                        for (int c : o.getChairNumbers()) {
                            if (c >= 1 && c <= cap) occupiedSet.add(c);
                        }
                    }
                }
            }
            List<DiningTable.ReservationSummary> upcoming = t.getUpcomingReservations() != null ? t.getUpcomingReservations() : List.of();
            boolean hasImminentReservation = upcoming.stream().anyMatch(
                    r -> r.getStartAt() != null && r.getEndAt() != null
                            && r.getStartAt().isBefore(imminentHorizon)
                            && r.getEndAt().isAfter(now)
            );
            if ("RESERVED".equals(t.getStatus()) && active.isEmpty() && upcoming.isEmpty()) {
                hasImminentReservation = true;
            }
            List<Integer> freeChairs = new ArrayList<>();
            if (!hasImminentReservation && !fullOccupied) {
                for (int i = 1; i <= cap; i++) {
                    if (!occupiedSet.contains(i)) freeChairs.add(i);
                }
            }
            List<Map<String, Object>> publicSlots = upcoming.stream().map(r -> {
                Map<String, Object> slot = new LinkedHashMap<>();
                slot.put("id", r.getId());
                slot.put("startDate", r.getStartDate());
                slot.put("endDate", r.getEndDate());
                slot.put("startTime", r.getStartTime());
                slot.put("endTime", r.getEndTime());
                slot.put("startAt", r.getStartAt());
                slot.put("endAt", r.getEndAt());
                slot.put("guestCount", r.getGuestCount());
                slot.put("slotLabel", r.getSlotLabel());
                return slot;
            }).toList();

            Map<String, Object> m = new LinkedHashMap<>();
            m.put("id", t.getId());
            m.put("sectionId", t.getSectionId());
            m.put("sectionName", t.getSectionName());
            m.put("tableNumber", t.getTableNumber());
            m.put("capacity", cap);
            m.put("status", t.getStatus());
            m.put("reservationTime", t.getReservationTime());
            m.put("reservationStartDate", t.getReservationStartDate());
            m.put("reservationEndDate", t.getReservationEndDate());
            m.put("reservationStartTime", t.getReservationStartTime());
            m.put("reservationEndTime", t.getReservationEndTime());
            m.put("upcomingReservations", publicSlots);
            m.put("canInstantDineIn", !hasImminentReservation && !fullOccupied && !freeChairs.isEmpty());
            m.put("fullTableOccupied", fullOccupied);
            m.put("occupiedChairs", new ArrayList<>(occupiedSet));
            m.put("freeChairs", freeChairs);
            tableDtos.add(m);
        }

        return Map.of("sections", sections, "tables", tableDtos, "branchId", selected.getId());
    }

    public DiningTable bookFullTableForCustomer(
            String tenantId,
            String branchId,
            String tableId,
            String customerName,
            String customerPhone,
            String reservationTime,
            Integer guestCount,
            TenantPrincipal customer) {
        return createReservation(
                tenantId, branchId, tableId, customerName, customerPhone,
                guestCount, null, null, null, null, reservationTime,
                customer, customer != null ? "CUSTOMER" : "CUSTOMER_GUEST", true
        );
    }

    public DiningTable bookFullTableForCustomer(
            String tenantId,
            String branchId,
            String tableId,
            String customerName,
            String customerPhone,
            String startDate,
            String endDate,
            String startTime,
            String endTime,
            String legacyReservationTime,
            Integer guestCount,
            TenantPrincipal customer) {
        return createReservation(
                tenantId, branchId, tableId, customerName, customerPhone,
                guestCount, startDate, endDate, startTime, endTime, legacyReservationTime,
                customer, customer != null ? "CUSTOMER" : "CUSTOMER_GUEST", true
        );
    }

    public DiningTable createReservation(
            String tenantId,
            String branchId,
            String tableId,
            String customerName,
            String customerPhone,
            Integer guestCount,
            String startDate,
            String endDate,
            String startTime,
            String endTime,
            String legacyTime,
            TenantPrincipal actor,
            String source,
            boolean requirePhone) {
        Tenant tenant = tenantRepo.findById(tenantId)
                .orElseThrow(() -> ApiException.notFound("TENANT_NOT_FOUND", "Restaurant not found."));
        if ("SUSPENDED".equals(tenant.getStatus())) {
            throw ApiException.forbidden("RESTAURANT_UNAVAILABLE", "Restaurant is currently unavailable.");
        }
        Branch branch = branchRepo.findByIdAndTenantId(branchId, tenantId)
                .orElseThrow(() -> ApiException.notFound("BRANCH_NOT_FOUND", "Branch not found."));
        DiningTable table = tableRepo.findByIdAndTenantId(tableId, tenantId)
                .orElseThrow(() -> ApiException.notFound("TABLE_NOT_FOUND", "Table not found."));
        if (!branchId.equals(table.getBranchId())) {
            throw ApiException.forbidden("BRANCH_MISMATCH", "Table does not belong to selected branch.");
        }

        if (requirePhone && (customerPhone == null || customerPhone.isBlank())) {
            throw ApiException.badRequest("PHONE_REQUIRED", "Phone number is required to confirm table booking.");
        }

        boolean explicitSchedule = isNonBlank(startDate) || isNonBlank(endDate) || isNonBlank(startTime) || isNonBlank(endTime);
        ResolvedReservationSlot slot = resolveSlot(branch, startDate, endDate, startTime, endTime, legacyTime, explicitSchedule);

        List<TableReservation> existingRes = getUpcomingConfirmedReservations(
                tenantId, branchId, tableId, Instant.now().minusSeconds(60));
        for (TableReservation existing : existingRes) {
            if (existing.getStartAt() != null && existing.getEndAt() != null
                    && slot.startAt().isBefore(existing.getEndAt())
                    && existing.getStartAt().isBefore(slot.endAt())) {
                throw ApiException.conflict(
                        "RESERVATION_TIME_CONFLICT",
                        "Table " + table.getTableNumber() + " is already reserved for " + formatSlotLabel(existing)
                                + ". Please choose another date or time slot."
                );
            }
        }

        List<Order> activeOrders = getActiveOrdersOnTable(tenantId, branchId, tableId);
        if (!activeOrders.isEmpty() && slot.startAt().isBefore(Instant.now().plusSeconds(15 * 60))) {
            throw ApiException.conflict(
                    "TABLE_OCCUPIED",
                    "Table " + table.getTableNumber() + " currently has an active order. Please pick a later time slot or another date."
            );
        }

        String guestLabel = (customerName != null && !customerName.isBlank())
                ? customerName.trim()
                : (actor != null && actor.fullName() != null && !actor.fullName().isBlank() ? actor.fullName() : "Guest Booking");

        int cap = Math.max(1, table.getCapacity());
        int pax = guestCount != null && guestCount > 0 ? Math.min(guestCount, cap) : cap;

        TableReservation res = new TableReservation();
        res.setId(UUID.randomUUID().toString());
        res.setTenantId(tenantId);
        res.setBranchId(branchId);
        res.setTableId(table.getId());
        res.setTableNumber(table.getTableNumber());
        res.setSectionName(table.getSectionName());
        res.setCustomerName(guestLabel);
        res.setCustomerPhone(customerPhone != null && !customerPhone.isBlank() ? customerPhone.trim() : null);
        res.setReservedByCustomerId(source != null && source.startsWith("CUSTOMER") && actor != null ? actor.userId() : null);
        res.setCreatedBy(actor != null ? actor.userId() : null);
        res.setSource(source != null ? source : "POS");
        res.setGuestCount(pax);
        res.setStartDate(slot.startDate());
        res.setEndDate(slot.endDate());
        res.setStartTime(slot.startTime());
        res.setEndTime(slot.endTime());
        res.setStartAt(slot.startAt());
        res.setEndAt(slot.endAt());
        res.setStatus("CONFIRMED");
        reservationRepo.save(res);

        return refreshAndBroadcastTableReservations(tenantId, table, "TableReserved");
    }

    public DiningTable cancelReservation(TenantPrincipal actor, String reservationId) {
        TableReservation res = reservationRepo.findByIdAndTenantId(reservationId, actor.tenantId())
                .orElseThrow(() -> ApiException.notFound("RESERVATION_NOT_FOUND", "Reservation not found."));
        if (!actor.canAccessBranch(res.getBranchId())) {
            throw ApiException.forbidden("BRANCH_ACCESS_DENIED", "You do not have access to this branch reservation.");
        }
        res.setStatus("CANCELLED");
        res.touch();
        reservationRepo.save(res);

        DiningTable table = tableRepo.findByIdAndTenantId(res.getTableId(), actor.tenantId())
                .orElseThrow(() -> ApiException.notFound("TABLE_NOT_FOUND", "Table not found."));
        return refreshAndBroadcastTableReservations(actor.tenantId(), table, "TableUpdated");
    }

    public DiningTable seatReservation(TenantPrincipal actor, String reservationId) {
        TableReservation res = reservationRepo.findByIdAndTenantId(reservationId, actor.tenantId())
                .orElseThrow(() -> ApiException.notFound("RESERVATION_NOT_FOUND", "Reservation not found."));
        if (!actor.canAccessBranch(res.getBranchId())) {
            throw ApiException.forbidden("BRANCH_ACCESS_DENIED", "You do not have access to this branch reservation.");
        }
        res.setStatus("SEATED");
        res.touch();
        reservationRepo.save(res);

        DiningTable table = tableRepo.findByIdAndTenantId(res.getTableId(), actor.tenantId())
                .orElseThrow(() -> ApiException.notFound("TABLE_NOT_FOUND", "Table not found."));
        return refreshAndBroadcastTableReservations(actor.tenantId(), table, "TableUpdated");
    }

    public void cancelAllConfirmedReservationsForTable(String tenantId, DiningTable table) {
        List<TableReservation> existing = reservationRepo.findByTenantIdAndBranchIdAndTableIdAndStatus(
                tenantId, table.getBranchId(), table.getId(), "CONFIRMED");
        if (existing != null && !existing.isEmpty()) {
            for (TableReservation r : existing) {
                r.setStatus("CANCELLED");
                r.touch();
                reservationRepo.save(r);
            }
        }
        clearReservationFields(table);
        table.setUpcomingReservations(List.of());
    }

    public List<DiningTable> hydrateTablesWithReservations(
            String tenantId,
            String branchId,
            List<DiningTable> tables,
            Branch branchHint) {
        if (tables == null || tables.isEmpty()) return List.of();
        Instant now = Instant.now();
        List<TableReservation> branchReservations = reservationRepo
                .findByTenantIdAndBranchIdAndStatusAndEndAtAfterOrderByStartAtAsc(tenantId, branchId, "CONFIRMED", now);
        Map<String, List<TableReservation>> byTable = new HashMap<>();
        if (branchReservations != null) {
            for (TableReservation r : branchReservations) {
                byTable.computeIfAbsent(r.getTableId(), k -> new ArrayList<>()).add(r);
            }
        }

        Branch resolvedBranch = branchHint;
        for (DiningTable t : tables) {
            List<TableReservation> list = byTable.getOrDefault(t.getId(), List.of());
            if (list.isEmpty() && "RESERVED".equals(t.getStatus()) && t.getReservationName() != null && !t.getReservationName().isBlank()) {
                if (t.getReservationEndAt() != null && !t.getReservationEndAt().isAfter(now)) {
                    clearReservationFields(t);
                    t.setStatus("AVAILABLE");
                    t.touch();
                    tableRepo.save(t);
                } else {
                    if (resolvedBranch == null) {
                        resolvedBranch = branchRepo.findByIdAndTenantId(branchId, tenantId).orElse(null);
                    }
                    ResolvedReservationSlot slot = resolveSlot(
                            resolvedBranch,
                            t.getReservationStartDate(),
                            t.getReservationEndDate(),
                            t.getReservationStartTime(),
                            t.getReservationEndTime(),
                            t.getReservationTime(),
                            false
                    );
                    TableReservation migrated = new TableReservation();
                    migrated.setId(UUID.randomUUID().toString());
                    migrated.setTenantId(tenantId);
                    migrated.setBranchId(branchId);
                    migrated.setTableId(t.getId());
                    migrated.setTableNumber(t.getTableNumber());
                    migrated.setSectionName(t.getSectionName());
                    migrated.setCustomerName(t.getReservationName());
                    migrated.setCustomerPhone(t.getReservationPhone());
                    migrated.setReservedByCustomerId(t.getReservedByCustomerId());
                    migrated.setGuestCount(t.getGuestCount() != null ? t.getGuestCount() : t.getCapacity());
                    migrated.setStartDate(slot.startDate());
                    migrated.setEndDate(slot.endDate());
                    migrated.setStartTime(slot.startTime());
                    migrated.setEndTime(slot.endTime());
                    migrated.setStartAt(slot.startAt());
                    migrated.setEndAt(slot.endAt());
                    migrated.setStatus("CONFIRMED");
                    reservationRepo.save(migrated);
                    list = List.of(migrated);
                    applyPrimaryReservationFields(t, migrated);
                    t.touch();
                    tableRepo.save(t);
                }
            }
            if (!list.isEmpty()) {
                applyPrimaryReservationFields(t, list.getFirst());
                t.setUpcomingReservations(list.stream().map(this::toSummary).toList());
            } else {
                t.setUpcomingReservations(List.of());
            }
        }
        return tables;
    }

    private List<TableReservation> getUpcomingConfirmedReservations(String tenantId, String branchId, String tableId, Instant after) {
        List<TableReservation> found = reservationRepo
                .findByTenantIdAndBranchIdAndTableIdAndStatusAndEndAtAfterOrderByStartAtAsc(tenantId, branchId, tableId, "CONFIRMED", after);
        return found != null ? found : List.of();
    }

    private DiningTable refreshAndBroadcastTableReservations(String tenantId, DiningTable table, String eventType) {
        Instant now = Instant.now();
        List<TableReservation> upcoming = getUpcomingConfirmedReservations(tenantId, table.getBranchId(), table.getId(), now);
        List<Order> activeOrders = getActiveOrdersOnTable(tenantId, table.getBranchId(), table.getId());
        if (!upcoming.isEmpty()) {
            applyPrimaryReservationFields(table, upcoming.getFirst());
            if (activeOrders.isEmpty()) {
                table.setStatus("RESERVED");
            }
        } else {
            clearReservationFields(table);
            if (activeOrders.isEmpty() && "RESERVED".equals(table.getStatus())) {
                table.setStatus("AVAILABLE");
                table.setGuestCount(null);
            }
        }
        table.setUpcomingReservations(upcoming.stream().map(this::toSummary).toList());
        table.touch();
        DiningTable saved = tableRepo.save(table);
        outboxService.recordAndBroadcast(
                tenantId,
                saved.getBranchId(),
                "TABLE",
                saved.getId(),
                1,
                eventType,
                "orders",
                Map.of("id", saved.getId(), "status", saved.getStatus(), "tableNumber", saved.getTableNumber())
        );
        return saved;
    }

    private void applyPrimaryReservationFields(DiningTable table, TableReservation res) {
        table.setReservationName(res.getCustomerName());
        table.setReservationPhone(res.getCustomerPhone());
        table.setReservationStartDate(res.getStartDate());
        table.setReservationEndDate(res.getEndDate());
        table.setReservationStartTime(res.getStartTime());
        table.setReservationEndTime(res.getEndTime());
        table.setReservationStartAt(res.getStartAt());
        table.setReservationEndAt(res.getEndAt());
        table.setReservationTime(formatSlotLabel(res));
        table.setReservedByCustomerId(res.getReservedByCustomerId());
        if (table.getActiveOrderId() == null) {
            table.setGuestCount(res.getGuestCount());
        }
    }

    private void clearReservationFields(DiningTable table) {
        table.setReservationName(null);
        table.setReservationPhone(null);
        table.setReservationTime(null);
        table.setReservationStartDate(null);
        table.setReservationEndDate(null);
        table.setReservationStartTime(null);
        table.setReservationEndTime(null);
        table.setReservationStartAt(null);
        table.setReservationEndAt(null);
        table.setReservedByCustomerId(null);
    }

    private DiningTable.ReservationSummary toSummary(TableReservation r) {
        DiningTable.ReservationSummary s = new DiningTable.ReservationSummary();
        s.setId(r.getId());
        s.setCustomerName(r.getCustomerName());
        s.setCustomerPhone(r.getCustomerPhone());
        s.setGuestCount(r.getGuestCount());
        s.setStartDate(r.getStartDate());
        s.setEndDate(r.getEndDate());
        s.setStartTime(r.getStartTime());
        s.setEndTime(r.getEndTime());
        s.setStartAt(r.getStartAt());
        s.setEndAt(r.getEndAt());
        s.setSource(r.getSource());
        s.setSlotLabel(formatSlotLabel(r));
        return s;
    }

    private String formatSlotLabel(TableReservation r) {
        return formatSlotLabel(r.getStartDate(), r.getEndDate(), r.getStartTime(), r.getEndTime());
    }

    private String formatSlotLabel(String startDate, String endDate, String startTime, String endTime) {
        try {
            LocalDate sd = LocalDate.parse(startDate);
            LocalDate ed = LocalDate.parse(endDate);
            String sDay = SHORT_DATE_FMT.format(sd);
            String eDay = SHORT_DATE_FMT.format(ed);
            if (sd.equals(ed)) {
                return sDay + " · " + startTime + "–" + endTime;
            }
            return sDay + " " + startTime + " → " + eDay + " " + endTime;
        } catch (Exception e) {
            return (startDate != null ? startDate + " " : "") + (startTime != null ? startTime : "")
                    + (endTime != null ? "–" + endTime : "");
        }
    }

    public ResolvedReservationSlot resolveSlot(
            Branch branch,
            String startDate,
            String endDate,
            String startTime,
            String endTime,
            String legacyTime,
            boolean enforceNotPast) {
        ZoneId zone = safeZone(branch);
        try {
            LocalTime st;
            if (isNonBlank(startTime)) {
                st = LocalTime.parse(startTime.trim());
            } else if (isNonBlank(legacyTime)) {
                st = parseFlexibleTime(legacyTime.trim()).orElse(ZonedDateTime.now(zone).plusHours(1).truncatedTo(ChronoUnit.HOURS).toLocalTime());
            } else {
                st = ZonedDateTime.now(zone).plusHours(1).truncatedTo(ChronoUnit.HOURS).toLocalTime();
            }

            LocalDate sd;
            boolean explicitStartDate = isNonBlank(startDate);
            if (explicitStartDate) {
                sd = LocalDate.parse(startDate.trim());
            } else {
                sd = LocalDate.now(zone);
                ZonedDateTime candidate = ZonedDateTime.of(sd, st, zone);
                if (!candidate.toInstant().isAfter(Instant.now())) {
                    sd = sd.plusDays(1);
                }
            }

            ZonedDateTime startZdt = ZonedDateTime.of(sd, st, zone);
            LocalDate ed;
            LocalTime et;
            ZonedDateTime endZdt;
            if (isNonBlank(endTime)) {
                et = LocalTime.parse(endTime.trim());
                ed = isNonBlank(endDate) ? LocalDate.parse(endDate.trim()) : sd;
                endZdt = ZonedDateTime.of(ed, et, zone);
            } else {
                endZdt = startZdt.plusHours(1);
                ed = isNonBlank(endDate) ? LocalDate.parse(endDate.trim()) : endZdt.toLocalDate();
                et = endZdt.toLocalTime();
                if (!endZdt.isAfter(startZdt) && isNonBlank(endDate)) {
                    endZdt = ZonedDateTime.of(ed, et, zone);
                }
            }

            if (!endZdt.isAfter(startZdt)) {
                throw ApiException.badRequest("INVALID_RESERVATION_RANGE", "End date and time must be after start date and time.");
            }
            if (enforceNotPast && startZdt.toInstant().isBefore(Instant.now().minusSeconds(120))) {
                throw ApiException.badRequest("RESERVATION_IN_PAST", "Reservation start date and time cannot be in the past.");
            }

            return new ResolvedReservationSlot(
                    sd.toString(),
                    ed.toString(),
                    st.toString().substring(0, 5),
                    et.toString().substring(0, 5),
                    startZdt.toInstant(),
                    endZdt.toInstant()
            );
        } catch (ApiException ex) {
            throw ex;
        } catch (Exception ex) {
            throw ApiException.badRequest("INVALID_RESERVATION_DATETIME", "Please enter valid start/end dates and times.");
        }
    }

    private ZoneId safeZone(Branch branch) {
        if (branch != null && branch.getTimezone() != null && !branch.getTimezone().isBlank()) {
            try {
                return ZoneId.of(branch.getTimezone().trim());
            } catch (Exception ignored) {
            }
        }
        return ZoneId.of("Asia/Kolkata");
    }

    private Optional<LocalTime> parseFlexibleTime(String raw) {
        try {
            String normalized = raw.trim();
            if (normalized.matches("\\d{1}:\\d{2}")) {
                normalized = "0" + normalized;
            }
            if (normalized.matches("\\d{2}:\\d{2}")) {
                return Optional.of(LocalTime.parse(normalized));
            }
            return Optional.of(LocalTime.parse(normalized.toUpperCase(Locale.ENGLISH), DateTimeFormatter.ofPattern("h:mm a", Locale.ENGLISH)));
        } catch (Exception ignored) {
            return Optional.empty();
        }
    }

    private boolean isNonBlank(String value) {
        return value != null && !value.isBlank();
    }
}
