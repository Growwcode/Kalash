package com.kalas.hospitality.service;

import com.kalas.hospitality.common.ApiException;
import com.kalas.hospitality.domain.*;
import com.kalas.hospitality.repository.*;
import com.kalas.hospitality.security.TenantPrincipal;
import org.springframework.stereotype.Service;

import java.time.Instant;
import java.util.*;

@Service
public class MenuTableService {
    private final MenuCategoryRepository categoryRepo;
    private final MenuItemRepository menuItemRepo;
    private final FloorSectionRepository sectionRepo;
    private final DiningTableRepository tableRepo;
    private final BranchRepository branchRepo;
    private final OutboxService outboxService;
    private final AuditService auditService;
    private final TableSeatService tableSeatService;

    public MenuTableService(
            MenuCategoryRepository categoryRepo,
            MenuItemRepository menuItemRepo,
            FloorSectionRepository sectionRepo,
            DiningTableRepository tableRepo,
            BranchRepository branchRepo,
            OutboxService outboxService,
            AuditService auditService,
            TableSeatService tableSeatService) {
        this.categoryRepo = categoryRepo;
        this.menuItemRepo = menuItemRepo;
        this.sectionRepo = sectionRepo;
        this.tableRepo = tableRepo;
        this.branchRepo = branchRepo;
        this.outboxService = outboxService;
        this.auditService = auditService;
        this.tableSeatService = tableSeatService;
    }

    public List<MenuCategory> listCategories(String tenantId) {
        return categoryRepo.findByTenantIdOrderBySortOrderAsc(tenantId);
    }

    public MenuCategory saveCategory(TenantPrincipal actor, MenuCategory category) {
        category.setTenantId(actor.tenantId());
        if (category.getId() == null) category.setId(UUID.randomUUID().toString());
        MenuCategory saved = categoryRepo.save(category);
        broadcastTenantUpdate(actor.tenantId(), category.getBranchId(), "MENU_CATEGORY", saved.getId(), "MenuUpdated");
        return saved;
    }

    public List<Map<String, Object>> listMenuItems(String tenantId) {
        Map<String, String> catNames = new HashMap<>();
        categoryRepo.findByTenantIdOrderBySortOrderAsc(tenantId).forEach(c -> catNames.put(c.getId(), c.getName()));
        return menuItemRepo.findByTenantId(tenantId).stream().map(item -> {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("id", item.getId());
            m.put("tenantId", item.getTenantId());
            m.put("branchId", item.getBranchId());
            m.put("categoryId", item.getCategoryId());
            m.put("categoryName", catNames.getOrDefault(item.getCategoryId(), "Uncategorized"));
            m.put("name", item.getName());
            m.put("description", item.getDescription());
            m.put("basePriceMinor", item.getBasePriceMinor());
            m.put("takeawayPriceMinor", item.getTakeawayPriceMinor());
            m.put("deliveryPriceMinor", item.getDeliveryPriceMinor());
            m.put("currency", item.getCurrency());
            m.put("taxRateBps", item.getTaxRateBps());
            m.put("station", item.getStation());
            m.put("vegetarian", item.isVegetarian());
            m.put("dietaryType", item.getDietaryType());
            m.put("shortCode", item.getShortCode());
            m.put("favorite", item.isFavorite());
            m.put("available", item.isAvailable());
            m.put("prepTimeMinutes", item.getPrepTimeMinutes());
            m.put("variants", item.getVariants());
            m.put("modifiers", item.getModifiers());
            m.put("addonGroups", item.getAddonGroups());
            m.put("includedItems", item.getIncludedItems());
            m.put("imageUrl", item.getImageUrl());
            return m;
        }).toList();
    }

    public MenuItem createMenuItem(TenantPrincipal actor, MenuItem item) {
        item.setId(UUID.randomUUID().toString());
        item.setTenantId(actor.tenantId());
        normalizeIds(item);
        item.setCreatedAt(Instant.now());
        item.setUpdatedAt(Instant.now());
        MenuItem saved = menuItemRepo.save(item);
        auditService.record(actor, actor.tenantId(), item.getBranchId(), "MENU_ITEM_CREATED", "MenuItem", saved.getId(), "Created item", null, saved.getName());
        broadcastTenantUpdate(actor.tenantId(), item.getBranchId(), "MENU_ITEM", saved.getId(), "MenuUpdated");
        return saved;
    }

    public record MenuItemPatchRequest(
            String categoryId,
            String name,
            String description,
            Long basePriceMinor,
            Long takeawayPriceMinor,
            Long deliveryPriceMinor,
            Integer taxRateBps,
            String station,
            Boolean vegetarian,
            String dietaryType,
            String shortCode,
            Boolean favorite,
            Boolean available,
            Integer prepTimeMinutes,
            List<MenuItem.MenuVariant> variants,
            List<MenuItem.MenuModifier> modifiers,
            List<MenuItem.AddonGroup> addonGroups,
            List<String> includedItems,
            String imageUrl) {}

    public MenuItem updateMenuItem(TenantPrincipal actor, String itemId, MenuItemPatchRequest patch) {
        MenuItem item = menuItemRepo.findByIdAndTenantId(itemId, actor.tenantId())
                .orElseThrow(() -> ApiException.notFound("MENU_ITEM_NOT_FOUND", "Menu item not found."));
        String oldName = item.getName();
        long oldPrice = item.getBasePriceMinor();
        if (patch.name() != null) item.setName(patch.name());
        if (patch.description() != null) item.setDescription(patch.description());
        if (patch.basePriceMinor() != null && patch.basePriceMinor() >= 0) item.setBasePriceMinor(patch.basePriceMinor());
        if (patch.takeawayPriceMinor() != null) item.setTakeawayPriceMinor(patch.takeawayPriceMinor());
        if (patch.deliveryPriceMinor() != null) item.setDeliveryPriceMinor(patch.deliveryPriceMinor());
        if (patch.taxRateBps() != null && patch.taxRateBps() >= 0) item.setTaxRateBps(patch.taxRateBps());
        if (patch.station() != null) item.setStation(patch.station());
        if (patch.categoryId() != null) item.setCategoryId(patch.categoryId());
        if (patch.shortCode() != null) item.setShortCode(patch.shortCode().trim().toUpperCase());
        if (patch.dietaryType() != null) {
            item.setDietaryType(patch.dietaryType());
        } else if (patch.vegetarian() != null) {
            item.setVegetarian(patch.vegetarian());
        }
        if (patch.favorite() != null) item.setFavorite(patch.favorite());
        if (patch.available() != null) item.setAvailable(patch.available());
        if (patch.prepTimeMinutes() != null && patch.prepTimeMinutes() > 0) item.setPrepTimeMinutes(patch.prepTimeMinutes());
        if (patch.variants() != null) item.setVariants(patch.variants());
        if (patch.modifiers() != null) item.setModifiers(patch.modifiers());
        if (patch.addonGroups() != null) item.setAddonGroups(patch.addonGroups());
        if (patch.includedItems() != null) item.setIncludedItems(patch.includedItems());
        if (patch.imageUrl() != null) {
            item.setImageUrl(patch.imageUrl().isBlank() ? null : patch.imageUrl().trim());
        }
        normalizeIds(item);
        item.touch();
        MenuItem saved = menuItemRepo.save(item);
        auditService.record(actor, actor.tenantId(), item.getBranchId(), "MENU_ITEM_UPDATED", "MenuItem", itemId,
                "Updated menu item / pricing", oldName + ":" + oldPrice, saved.getName() + ":" + saved.getBasePriceMinor());
        broadcastTenantUpdate(actor.tenantId(), item.getBranchId(), "MENU_ITEM", saved.getId(), "MenuUpdated");
        return saved;
    }

    private void normalizeIds(MenuItem item) {
        if (item.getVariants() != null) {
            for (MenuItem.MenuVariant v : item.getVariants()) {
                if (v.getId() == null || v.getId().isBlank()) v.setId("var-" + UUID.randomUUID().toString().substring(0, 8));
            }
        }
        if (item.getModifiers() != null) {
            for (MenuItem.MenuModifier m : item.getModifiers()) {
                if (m.getId() == null || m.getId().isBlank()) m.setId("mod-" + UUID.randomUUID().toString().substring(0, 8));
            }
        }
        if (item.getAddonGroups() != null) {
            for (MenuItem.AddonGroup g : item.getAddonGroups()) {
                if (g.getId() == null || g.getId().isBlank()) g.setId("grp-" + UUID.randomUUID().toString().substring(0, 8));
                if (g.getOptions() != null) {
                    for (MenuItem.AddonOption o : g.getOptions()) {
                        if (o.getId() == null || o.getId().isBlank()) o.setId("opt-" + UUID.randomUUID().toString().substring(0, 8));
                    }
                }
            }
        }
        if (item.getIncludedItems() != null) {
            item.setIncludedItems(
                    item.getIncludedItems().stream()
                            .filter(Objects::nonNull)
                            .map(String::trim)
                            .filter(s -> !s.isBlank())
                            .toList()
            );
        }
    }

    public MenuItem toggleAvailability(TenantPrincipal actor, String itemId, boolean available) {
        MenuItem item = menuItemRepo.findByIdAndTenantId(itemId, actor.tenantId())
                .orElseThrow(() -> ApiException.notFound("MENU_ITEM_NOT_FOUND", "Menu item not found."));
        item.setAvailable(available);
        item.touch();
        MenuItem saved = menuItemRepo.save(item);
        broadcastTenantUpdate(actor.tenantId(), item.getBranchId(), "MENU_ITEM", saved.getId(), "MenuUpdated");
        return saved;
    }

    public List<FloorSection> listSections(String tenantId, String branchId) {
        return sectionRepo.findByTenantIdAndBranchId(tenantId, branchId);
    }

    public FloorSection createSection(TenantPrincipal actor, String branchId, FloorSection req) {
        if (req.getName() == null || req.getName().isBlank()) {
            throw ApiException.badRequest("AREA_NAME_REQUIRED", "Area name is required.");
        }
        String trimmedName = req.getName().trim();
        boolean duplicate = sectionRepo.findByTenantIdAndBranchId(actor.tenantId(), branchId).stream()
                .anyMatch(s -> s.getName() != null && s.getName().trim().equalsIgnoreCase(trimmedName));
        if (duplicate) {
            throw ApiException.badRequest("AREA_ALREADY_EXISTS", "An area named '" + trimmedName + "' already exists in this branch.");
        }
        req.setId(UUID.randomUUID().toString());
        req.setTenantId(actor.tenantId());
        req.setBranchId(branchId);
        req.setName(trimmedName);
        FloorSection saved = sectionRepo.save(req);
        broadcastTenantUpdate(actor.tenantId(), branchId, "FLOOR_SECTION", saved.getId(), "TableUpdated");
        return saved;
    }

    public List<DiningTable> listTables(String tenantId, String branchId) {
        List<DiningTable> tables = tableRepo.findByTenantIdAndBranchIdOrderByTableNumberAsc(tenantId, branchId);
        return tableSeatService.hydrateTablesWithReservations(tenantId, branchId, tables, null);
    }

    public DiningTable createTable(TenantPrincipal actor, String branchId, DiningTable req) {
        if (req.getTableNumber() == null || req.getTableNumber().isBlank()) {
            throw ApiException.badRequest("TABLE_NUMBER_REQUIRED", "Table number or name is required.");
        }
        String trimmedTable = req.getTableNumber().trim();
        if (req.getCapacity() < 0) {
            throw ApiException.badRequest("INVALID_CAPACITY", "Number of chairs must be at least 1.");
        }
        if (req.getCapacity() == 0) {
            req.setCapacity(4);
        }
        if (req.getSectionId() == null || req.getSectionId().isBlank()) {
            throw ApiException.badRequest("AREA_REQUIRED", "Please select an area before adding a table.");
        }
        FloorSection sec = sectionRepo.findByIdAndTenantId(req.getSectionId(), actor.tenantId())
                .orElseThrow(() -> ApiException.badRequest("AREA_NOT_FOUND", "Selected area does not exist."));
        boolean tableExists = tableRepo.findByTenantIdAndBranchIdOrderByTableNumberAsc(actor.tenantId(), branchId).stream()
                .anyMatch(t -> Objects.equals(t.getSectionId(), sec.getId())
                        && t.getTableNumber() != null
                        && t.getTableNumber().trim().equalsIgnoreCase(trimmedTable));
        if (tableExists) {
            throw ApiException.badRequest("TABLE_ALREADY_EXISTS", "Table '" + trimmedTable + "' already exists in " + sec.getName() + ".");
        }
        req.setId(UUID.randomUUID().toString());
        req.setTenantId(actor.tenantId());
        req.setBranchId(branchId);
        req.setTableNumber(trimmedTable);
        req.setSectionName(sec.getName());
        DiningTable saved = tableRepo.save(req);
        broadcastTenantUpdate(actor.tenantId(), branchId, "TABLE", saved.getId(), "TableUpdated");
        return saved;
    }

    public DiningTable assignTable(
            TenantPrincipal actor,
            String tableId,
            String waiterId,
            String waiterName,
            String status,
            Integer guestCount,
            String reservationName,
            String reservationPhone,
            String reservationTime) {
        return assignTable(actor, tableId, waiterId, waiterName, status, guestCount,
                reservationName, reservationPhone, reservationTime, null, null, null, null);
    }

    public DiningTable assignTable(
            TenantPrincipal actor,
            String tableId,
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
            String reservationEndTime) {
        DiningTable table = tableRepo.findByIdAndTenantId(tableId, actor.tenantId())
                .orElseThrow(() -> ApiException.notFound("TABLE_NOT_FOUND", "Table not found."));
        if ("RESERVED".equals(status)) {
            DiningTable saved = tableSeatService.createReservation(
                    actor.tenantId(),
                    table.getBranchId(),
                    tableId,
                    reservationName,
                    reservationPhone,
                    guestCount,
                    reservationStartDate,
                    reservationEndDate,
                    reservationStartTime,
                    reservationEndTime,
                    reservationTime,
                    actor,
                    "STAFF",
                    false
            );
            auditService.record(actor, actor.tenantId(), table.getBranchId(), "TABLE_RESERVED", "DiningTable", tableId,
                    "Reserved table slot " + (saved.getReservationTime() != null ? saved.getReservationTime() : ""),
                    table.getStatus(), "RESERVED");
            return saved;
        }
        String oldWaiter = table.getAssignedWaiterName();
        if (waiterId != null) {
            table.setAssignedWaiterId(waiterId);
            table.setAssignedWaiterName(waiterName);
        }
        if (reservationName != null) table.setReservationName(reservationName);
        if (reservationPhone != null) table.setReservationPhone(reservationPhone);
        if (reservationTime != null) table.setReservationTime(reservationTime);
        if (status != null) {
            table.setStatus(status);
            if ("OCCUPIED".equals(status) && table.getOccupiedSince() == null) {
                table.setOccupiedSince(Instant.now());
            } else if ("AVAILABLE".equals(status)) {
                table.setOccupiedSince(null);
                table.setActiveOrderId(null);
                table.setGuestCount(null);
                tableSeatService.cancelAllConfirmedReservationsForTable(actor.tenantId(), table);
            }
        }
        if (guestCount != null) table.setGuestCount(guestCount);
        table.touch();
        DiningTable saved = tableRepo.save(table);
        auditService.record(actor, actor.tenantId(), table.getBranchId(), "TABLE_ASSIGNED", "DiningTable", tableId,
                "Table update/assignment", oldWaiter, waiterName != null ? waiterName : status);
        broadcastTenantUpdate(actor.tenantId(), table.getBranchId(), "TABLE", tableId, "TableUpdated");
        return saved;
    }

    private void broadcastTenantUpdate(String tenantId, String branchId, String aggregateType, String aggregateId, String eventType) {
        if (branchId != null && !branchId.isBlank()) {
            outboxService.recordAndBroadcast(tenantId, branchId, aggregateType, aggregateId, 1, eventType, "orders", Map.of("id", aggregateId));
            return;
        }
        for (Branch b : branchRepo.findByTenantId(tenantId)) {
            outboxService.recordAndBroadcast(tenantId, b.getId(), aggregateType, aggregateId, 1, eventType, "orders", Map.of("id", aggregateId));
        }
    }
}
