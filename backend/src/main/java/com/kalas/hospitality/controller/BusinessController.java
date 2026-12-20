package com.kalas.hospitality.controller;

import com.kalas.hospitality.common.ApiResponse;
import com.kalas.hospitality.domain.*;
import com.kalas.hospitality.security.TenantAccessGuard;
import com.kalas.hospitality.security.TenantPrincipal;
import com.kalas.hospitality.service.BusinessService;
import com.kalas.hospitality.service.MenuTableService;
import com.kalas.hospitality.service.TableSeatService;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/v1")
public class BusinessController {
    private final BusinessService businessService;
    private final MenuTableService menuTableService;
    private final TableSeatService tableSeatService;
    private final TenantAccessGuard guard;

    public BusinessController(
            BusinessService businessService,
            MenuTableService menuTableService,
            TableSeatService tableSeatService,
            TenantAccessGuard guard) {
        this.businessService = businessService;
        this.menuTableService = menuTableService;
        this.tableSeatService = tableSeatService;
        this.guard = guard;
    }

    @GetMapping("/business/dashboard")
    public ApiResponse<Map<String, Object>> dashboard(@RequestParam(required = false) String branchId) {
        TenantPrincipal actor = guard.requireTenantPermission("orders.read_all");
        String resolved = branchId != null && !branchId.isBlank() ? guard.resolveBranchId(actor, branchId) : null;
        return ApiResponse.ok(businessService.businessDashboard(actor.tenantId(), resolved));
    }

    @GetMapping("/business/settings")
    public ApiResponse<HotelSettings> getSettings() {
        TenantPrincipal actor = guard.requireAnyTenantPermission("orders.read_branch", "orders.create", "billing.read");
        return ApiResponse.ok(businessService.getSettings(actor.tenantId()));
    }

    @PatchMapping("/business/settings")
    public ApiResponse<HotelSettings> updateSettings(@RequestBody HotelSettings patch) {
        TenantPrincipal actor = guard.requireTenantPermission("business.settings.manage");
        return ApiResponse.ok(businessService.updateSettings(actor, patch));
    }

    @GetMapping("/branches")
    public ApiResponse<List<Branch>> branches() {
        TenantPrincipal actor = guard.requireAnyTenantPermission("orders.read_branch", "orders.create", "tables.read_assigned", "kitchen.tickets.read_station");
        List<Branch> all = businessService.listBranches(actor.tenantId());
        List<Branch> scoped = all.stream().filter(b -> actor.canAccessBranch(b.getId())).toList();
        return ApiResponse.ok(scoped);
    }

    @PostMapping("/branches")
    public ApiResponse<Branch> createBranch(@RequestBody Branch branch) {
        TenantPrincipal actor = guard.requireTenantPermission("branches.manage");
        return ApiResponse.ok(businessService.createBranch(actor, branch));
    }

    @PatchMapping("/branches/{branchId}")
    public ApiResponse<Branch> updateBranch(@PathVariable String branchId, @RequestBody Branch patch) {
        TenantPrincipal actor = guard.requireBranchPermission("branches.manage", branchId);
        return ApiResponse.ok(businessService.updateBranch(actor, branchId, patch));
    }

    @GetMapping("/staff")
    public ApiResponse<List<Map<String, Object>>> listStaff(@RequestParam(required = false) String branchId) {
        TenantPrincipal actor = guard.requireAnyTenantPermission("staff.manage", "staff.read_branch", "tables.assign");
        return ApiResponse.ok(businessService.listStaff(actor.tenantId(), branchId));
    }

    @PostMapping("/staff/invitations")
    public ApiResponse<Map<String, Object>> inviteStaff(@RequestBody BusinessService.InviteStaffRequest req) {
        TenantPrincipal actor = guard.requireTenantPermission("staff.manage");
        return ApiResponse.ok(businessService.inviteStaff(actor, req));
    }

    public record UpdateStaffBody(String status, Boolean onDuty, Integer maxDiscountPercent, Long maxRefundMinor, String role, List<String> branchIds) {}
    public record ResetStaffPasswordBody(String newPassword) {}
    public record DutyBody(boolean onDuty) {}

    @PatchMapping("/staff/{membershipId}")
    public ApiResponse<Map<String, Object>> updateStaff(@PathVariable String membershipId, @RequestBody UpdateStaffBody body) {
        TenantPrincipal actor = guard.requireTenantPermission("staff.manage");
        businessService.updateStaffMembership(actor, membershipId, body.status(), body.onDuty(), body.maxDiscountPercent(), body.maxRefundMinor(), body.role(), body.branchIds());
        return ApiResponse.ok(Map.of("updated", true));
    }

    @PostMapping("/staff/{membershipId}/reset-password")
    public ApiResponse<Map<String, Object>> resetStaffPassword(
            @PathVariable String membershipId,
            @RequestBody ResetStaffPasswordBody body) {
        TenantPrincipal actor = guard.requireTenantPermission("staff.manage");
        return ApiResponse.ok(businessService.resetStaffPassword(actor, membershipId, body != null ? body.newPassword() : null));
    }

    @PatchMapping("/staff/{membershipId}/duty")
    public ApiResponse<Map<String, Object>> toggleStaffDuty(
            @PathVariable String membershipId,
            @RequestBody DutyBody body) {
        TenantPrincipal actor = guard.requireAnyTenantPermission("shifts.manage", "staff.manage", "staff.read_branch");
        return ApiResponse.ok(businessService.toggleStaffDuty(actor, membershipId, body != null && body.onDuty()));
    }

    @GetMapping("/menu/categories")
    public ApiResponse<List<MenuCategory>> categories() {
        TenantPrincipal actor = guard.requireAnyTenantPermission("orders.create", "orders.read_branch", "menu.manage");
        return ApiResponse.ok(menuTableService.listCategories(actor.tenantId()));
    }

    @PostMapping("/menu/categories")
    public ApiResponse<MenuCategory> createCategory(@RequestBody MenuCategory category) {
        TenantPrincipal actor = guard.requireTenantPermission("menu.manage");
        return ApiResponse.ok(menuTableService.saveCategory(actor, category));
    }

    @GetMapping("/menu/items")
    public ApiResponse<List<Map<String, Object>>> menuItems() {
        TenantPrincipal actor = guard.requireAnyTenantPermission("orders.create", "orders.read_branch", "menu.manage");
        return ApiResponse.ok(menuTableService.listMenuItems(actor.tenantId()));
    }

    @PostMapping("/menu/items")
    public ApiResponse<MenuItem> createMenuItem(@RequestBody MenuItem item) {
        TenantPrincipal actor = guard.requireTenantPermission("menu.manage");
        return ApiResponse.ok(menuTableService.createMenuItem(actor, item));
    }

    @PatchMapping("/menu/items/{itemId}")
    public ApiResponse<MenuItem> updateMenuItem(@PathVariable String itemId, @RequestBody MenuTableService.MenuItemPatchRequest patch) {
        TenantPrincipal actor = guard.requireTenantPermission("menu.manage");
        return ApiResponse.ok(menuTableService.updateMenuItem(actor, itemId, patch));
    }

    public record ToggleAvailBody(boolean available) {}

    @PatchMapping("/menu/items/{itemId}/availability")
    public ApiResponse<MenuItem> toggleAvailability(@PathVariable String itemId, @RequestBody ToggleAvailBody body) {
        TenantPrincipal actor = guard.requireTenantPermission("menu.manage");
        return ApiResponse.ok(menuTableService.toggleAvailability(actor, itemId, body.available()));
    }

    @GetMapping("/tables/sections")
    public ApiResponse<List<FloorSection>> sections(
            @RequestParam(required = false) String branchId,
            @RequestParam(required = false, defaultValue = "false") boolean allBranches) {
        TenantPrincipal actor = guard.requireAnyTenantPermission("tables.read_assigned", "tables.manage", "tables.assign");
        String bId = (allBranches && com.kalas.hospitality.security.PermissionCatalog.HOTEL_ADMIN.equals(actor.role()) && (branchId == null || branchId.isBlank()))
                ? null
                : guard.resolveBranchId(actor, branchId);
        return ApiResponse.ok(menuTableService.listSections(actor.tenantId(), bId));
    }

    @PostMapping("/tables/sections")
    public ApiResponse<FloorSection> createSection(@RequestParam(required = false) String branchId, @RequestBody FloorSection sec) {
        TenantPrincipal actor = guard.requireTenantPermission("tables.manage");
        String bId = guard.resolveBranchId(actor, branchId);
        return ApiResponse.ok(menuTableService.createSection(actor, bId, sec));
    }

    public record UpdateSectionBody(String name) {}

    @PatchMapping("/tables/sections/{sectionId}")
    public ApiResponse<FloorSection> updateSection(@PathVariable String sectionId, @RequestBody UpdateSectionBody body) {
        TenantPrincipal actor = guard.requireTenantPermission("tables.manage");
        return ApiResponse.ok(menuTableService.updateSection(actor, sectionId, body != null ? body.name() : null));
    }

    @DeleteMapping("/tables/sections/{sectionId}")
    public ApiResponse<Map<String, Object>> deleteSection(@PathVariable String sectionId) {
        TenantPrincipal actor = guard.requireTenantPermission("tables.manage");
        return ApiResponse.ok(menuTableService.deleteSection(actor, sectionId));
    }

    @GetMapping("/tables")
    public ApiResponse<List<DiningTable>> tables(
            @RequestParam(required = false) String branchId,
            @RequestParam(required = false, defaultValue = "false") boolean allBranches) {
        TenantPrincipal actor = guard.requireAnyTenantPermission("tables.read_assigned", "tables.manage", "tables.assign");
        String bId = (allBranches && com.kalas.hospitality.security.PermissionCatalog.HOTEL_ADMIN.equals(actor.role()) && (branchId == null || branchId.isBlank()))
                ? null
                : guard.resolveBranchId(actor, branchId);
        return ApiResponse.ok(menuTableService.listTables(actor.tenantId(), bId));
    }

    @PostMapping("/tables")
    public ApiResponse<DiningTable> createTable(@RequestParam(required = false) String branchId, @RequestBody DiningTable table) {
        TenantPrincipal actor = guard.requireTenantPermission("tables.manage");
        String bId = guard.resolveBranchId(actor, branchId);
        return ApiResponse.ok(menuTableService.createTable(actor, bId, table));
    }

    public record UpdateTableBody(String tableNumber, Integer capacity, String sectionId, String status) {}

    @PatchMapping("/tables/{tableId}")
    public ApiResponse<DiningTable> updateTable(@PathVariable String tableId, @RequestBody UpdateTableBody body) {
        TenantPrincipal actor = guard.requireTenantPermission("tables.manage");
        return ApiResponse.ok(menuTableService.updateTable(
                actor,
                tableId,
                body != null ? body.tableNumber() : null,
                body != null ? body.capacity() : null,
                body != null ? body.sectionId() : null,
                body != null ? body.status() : null
        ));
    }

    @DeleteMapping("/tables/{tableId}")
    public ApiResponse<Map<String, Object>> deleteTable(@PathVariable String tableId) {
        TenantPrincipal actor = guard.requireTenantPermission("tables.manage");
        return ApiResponse.ok(menuTableService.deleteTable(actor, tableId));
    }

    public record AssignTableBody(
            String waiterId,
            String waiterName,
            String status,
            Integer guestCount,
            String reservationName,
            String reservationPhone,
            String reservationTime,
            String reservationStartDate,
            String reservationEndDate,
            String reservationStartTime,
            String reservationEndTime) {}

    @PostMapping("/tables/{tableId}/assign")
    public ApiResponse<DiningTable> assignTable(@PathVariable String tableId, @RequestBody AssignTableBody body) {
        TenantPrincipal actor = guard.requireAnyTenantPermission("tables.assign", "tables.manage");
        return ApiResponse.ok(menuTableService.assignTable(
                actor,
                tableId,
                body.waiterId(),
                body.waiterName(),
                body.status(),
                body.guestCount(),
                body.reservationName(),
                body.reservationPhone(),
                body.reservationTime(),
                body.reservationStartDate(),
                body.reservationEndDate(),
                body.reservationStartTime(),
                body.reservationEndTime()
        ));
    }

    @PostMapping("/tables/reservations/{reservationId}/cancel")
    public ApiResponse<DiningTable> cancelReservation(@PathVariable String reservationId) {
        TenantPrincipal actor = guard.requireAnyTenantPermission("tables.assign", "tables.manage");
        return ApiResponse.ok(tableSeatService.cancelReservation(actor, reservationId));
    }

    @PostMapping("/tables/reservations/{reservationId}/seat")
    public ApiResponse<DiningTable> seatReservation(@PathVariable String reservationId) {
        TenantPrincipal actor = guard.requireAnyTenantPermission("tables.assign", "tables.manage");
        return ApiResponse.ok(tableSeatService.seatReservation(actor, reservationId));
    }

    @GetMapping({"/reports/sales", "/finance/summary"})
    public ApiResponse<Map<String, Object>> financialSummary(@RequestParam(required = false) String branchId) {
        TenantPrincipal actor = guard.requireTenantPermission("reports.read");
        String resolved = branchId != null && !branchId.isBlank() ? guard.resolveBranchId(actor, branchId) : null;
        return ApiResponse.ok(businessService.financialAndSalesSummary(actor.tenantId(), resolved));
    }

    @GetMapping("/business/audit-logs")
    public ApiResponse<List<AuditLog>> auditLogs(@RequestParam(required = false) String branchId) {
        TenantPrincipal actor = guard.requireTenantPermission("orders.read_branch");
        String resolved = branchId != null && !branchId.isBlank() ? guard.resolveBranchId(actor, branchId) : null;
        return ApiResponse.ok(businessService.listAuditLogs(actor.tenantId(), resolved));
    }

    @GetMapping("/business/coupons")
    public ApiResponse<List<PromoCoupon>> listCoupons() {
        TenantPrincipal actor = guard.requireAnyTenantPermission("crm.manage", "orders.read_branch");
        return ApiResponse.ok(businessService.listCoupons(actor.tenantId()));
    }

    @PostMapping("/business/coupons")
    public ApiResponse<PromoCoupon> createCoupon(@RequestBody PromoCoupon body) {
        TenantPrincipal actor = guard.requireTenantPermission("crm.manage");
        return ApiResponse.ok(businessService.saveCoupon(actor, null, body));
    }

    @PatchMapping("/business/coupons/{couponId}")
    public ApiResponse<PromoCoupon> updateCoupon(@PathVariable String couponId, @RequestBody PromoCoupon body) {
        TenantPrincipal actor = guard.requireTenantPermission("crm.manage");
        return ApiResponse.ok(businessService.saveCoupon(actor, couponId, body));
    }

    @DeleteMapping("/business/coupons/{couponId}")
    public ApiResponse<Map<String, Object>> deleteCoupon(@PathVariable String couponId) {
        TenantPrincipal actor = guard.requireTenantPermission("crm.manage");
        return ApiResponse.ok(businessService.deleteCoupon(actor, couponId));
    }

    @GetMapping("/business/campaigns")
    public ApiResponse<List<CampaignRecord>> listCampaigns() {
        TenantPrincipal actor = guard.requireTenantPermission("crm.manage");
        return ApiResponse.ok(businessService.listCampaigns(actor.tenantId()));
    }

    @PostMapping("/business/campaigns")
    public ApiResponse<CampaignRecord> launchCampaign(@RequestBody CampaignRecord body) {
        TenantPrincipal actor = guard.requireTenantPermission("crm.manage");
        return ApiResponse.ok(businessService.launchCampaign(actor, body));
    }

    @GetMapping("/staff/shifts")
    public ApiResponse<List<StaffShiftLog>> listStaffShifts(@RequestParam(required = false) String branchId) {
        TenantPrincipal actor = guard.requireAnyTenantPermission("shifts.manage", "staff.manage", "staff.read_branch");
        String resolved = branchId != null && !branchId.isBlank() ? guard.resolveBranchId(actor, branchId) : null;
        return ApiResponse.ok(businessService.listStaffShifts(actor.tenantId(), resolved));
    }

    public record StaffClockBody(String action, String branchId, String shiftLabel, String scheduledStart, String scheduledEnd, String notes) {}

    @PostMapping("/staff/{membershipId}/clock")
    public ApiResponse<StaffShiftLog> clockStaffShift(@PathVariable String membershipId, @RequestBody StaffClockBody body) {
        TenantPrincipal actor = guard.requireAnyTenantPermission("shifts.manage", "staff.manage");
        return ApiResponse.ok(businessService.clockStaffShift(
                actor,
                membershipId,
                body != null ? body.action() : "CLOCK_IN",
                body != null ? body.branchId() : null,
                body != null ? body.shiftLabel() : null,
                body != null ? body.scheduledStart() : null,
                body != null ? body.scheduledEnd() : null,
                body != null ? body.notes() : null
        ));
    }

    @GetMapping("/reports/z-report")
    public ApiResponse<Map<String, Object>> zReport(
            @RequestParam(required = false) String branchId,
            @RequestParam(required = false) String date) {
        TenantPrincipal actor = guard.requireAnyTenantPermission("reports.read", "finance.read");
        String resolved = branchId != null && !branchId.isBlank() ? guard.resolveBranchId(actor, branchId) : null;
        return ApiResponse.ok(businessService.buildZReport(actor.tenantId(), resolved, date));
    }

    @GetMapping("/reports/day-closes")
    public ApiResponse<List<DayCloseRecord>> listDayCloses(@RequestParam(required = false) String branchId) {
        TenantPrincipal actor = guard.requireAnyTenantPermission("reports.read", "finance.read");
        String resolved = branchId != null && !branchId.isBlank() ? guard.resolveBranchId(actor, branchId) : null;
        return ApiResponse.ok(businessService.listDayCloses(actor.tenantId(), resolved));
    }

    public record DayCloseBody(String date, String notes) {}

    @PostMapping("/reports/z-report/close")
    public ApiResponse<DayCloseRecord> closeDayZReport(
            @RequestParam(required = false) String branchId,
            @RequestBody(required = false) DayCloseBody body) {
        TenantPrincipal actor = guard.requireAnyTenantPermission("reports.read", "finance.read");
        String resolved = branchId != null && !branchId.isBlank() ? guard.resolveBranchId(actor, branchId) : null;
        return ApiResponse.ok(businessService.closeDayZReport(
                actor, resolved, body != null ? body.date() : null, body != null ? body.notes() : null));
    }

    @GetMapping("/reports/gstr1")
    public ApiResponse<Map<String, Object>> gstr1(
            @RequestParam(required = false) String branchId,
            @RequestParam(required = false) String fromDate,
            @RequestParam(required = false) String toDate) {
        TenantPrincipal actor = guard.requireAnyTenantPermission("reports.read", "finance.read");
        String resolved = branchId != null && !branchId.isBlank() ? guard.resolveBranchId(actor, branchId) : null;
        return ApiResponse.ok(businessService.buildGstr1Summary(actor.tenantId(), resolved, fromDate, toDate));
    }
}
