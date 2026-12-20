package com.kalas.hospitality.service;

import com.kalas.hospitality.common.ApiException;
import com.kalas.hospitality.domain.*;
import com.kalas.hospitality.repository.*;
import com.kalas.hospitality.security.PermissionCatalog;
import com.kalas.hospitality.security.TenantPrincipal;
import org.springframework.stereotype.Service;

import java.time.Instant;
import java.util.*;

@Service
public class InventoryProcurementService {
    private final IngredientRepository ingredientRepo;
    private final RecipeRepository recipeRepo;
    private final StockMovementRepository movementRepo;
    private final SupplierRepository supplierRepo;
    private final PurchaseOrderRepository poRepo;
    private final ExpenseRepository expenseRepo;
    private final ApprovalRequestRepository approvalRepo;
    private final OrderRepository orderRepo;
    private final PaymentRepository paymentRepo;
    private final RefundRecordRepository refundRepo;
    private final DiningTableRepository tableRepo;
    private final BranchRepository branchRepo;
    private final HotelSettingsRepository hotelRepo;
    private final MenuItemRepository menuItemRepo;
    private final KitchenTicketRepository ticketRepo;
    private final TableSeatService tableSeatService;
    private final AuditService auditService;
    private final OutboxService outboxService;

    public InventoryProcurementService(
            IngredientRepository ingredientRepo,
            RecipeRepository recipeRepo,
            StockMovementRepository movementRepo,
            SupplierRepository supplierRepo,
            PurchaseOrderRepository poRepo,
            ExpenseRepository expenseRepo,
            ApprovalRequestRepository approvalRepo,
            OrderRepository orderRepo,
            PaymentRepository paymentRepo,
            RefundRecordRepository refundRepo,
            DiningTableRepository tableRepo,
            BranchRepository branchRepo,
            HotelSettingsRepository hotelRepo,
            MenuItemRepository menuItemRepo,
            KitchenTicketRepository ticketRepo,
            TableSeatService tableSeatService,
            AuditService auditService,
            OutboxService outboxService) {
        this.ingredientRepo = ingredientRepo;
        this.recipeRepo = recipeRepo;
        this.movementRepo = movementRepo;
        this.supplierRepo = supplierRepo;
        this.poRepo = poRepo;
        this.expenseRepo = expenseRepo;
        this.approvalRepo = approvalRepo;
        this.orderRepo = orderRepo;
        this.paymentRepo = paymentRepo;
        this.refundRepo = refundRepo;
        this.tableRepo = tableRepo;
        this.branchRepo = branchRepo;
        this.hotelRepo = hotelRepo;
        this.menuItemRepo = menuItemRepo;
        this.ticketRepo = ticketRepo;
        this.tableSeatService = tableSeatService;
        this.auditService = auditService;
        this.outboxService = outboxService;
    }

    public List<Ingredient> listIngredients(TenantPrincipal actor, String branchId) {
        if (branchId == null || branchId.isBlank()) {
            return ingredientRepo.findByTenantIdOrderByNameAsc(actor.tenantId());
        }
        return ingredientRepo.findByTenantIdAndBranchIdOrderByNameAsc(actor.tenantId(), branchId);
    }

    public Ingredient createIngredient(TenantPrincipal actor, String branchId, Ingredient req) {
        if (req.getName() == null || req.getName().isBlank()) {
            throw ApiException.badRequest("INGREDIENT_NAME_REQUIRED", "Ingredient name is required.");
        }
        if (req.getCurrentQuantity() < 0 || req.getReorderThreshold() < 0 || req.getUnitCostMinor() < 0) {
            throw ApiException.badRequest("INVALID_INGREDIENT_VALUES", "Quantity, reorder threshold, and unit cost cannot be negative.");
        }
        req.setId(UUID.randomUUID().toString());
        req.setTenantId(actor.tenantId());
        req.setBranchId(branchId);
        req.setName(req.getName().trim());
        req.setUnit(req.getUnit() != null && !req.getUnit().isBlank() ? req.getUnit().trim() : "kg");
        Ingredient saved = ingredientRepo.save(req);

        if (saved.getCurrentQuantity() > 0) {
            StockMovement mv = new StockMovement();
            mv.setTenantId(actor.tenantId());
            mv.setBranchId(branchId);
            mv.setIngredientId(saved.getId());
            mv.setIngredientName(saved.getName());
            mv.setMovementType("OPENING_STOCK");
            mv.setDeltaQuantity(saved.getCurrentQuantity());
            mv.setUnit(saved.getUnit());
            mv.setReason("Initial opening stock");
            mv.setRecordedBy(actor.email());
            movementRepo.save(mv);
        }
        outboxService.recordAndBroadcast(actor.tenantId(), branchId, "INGREDIENT", saved.getId(), 1, "InventoryUpdated", "orders", Map.of("id", saved.getId()));
        return saved;
    }

    public record IngredientPatchRequest(String name, String unit, Double reorderThreshold, Long unitCostMinor, String batchCode, String expiryDate) {}

    public Ingredient updateIngredient(TenantPrincipal actor, String ingredientId, IngredientPatchRequest req) {
        Ingredient ing = ingredientRepo.findByIdAndTenantId(ingredientId, actor.tenantId())
                .orElseThrow(() -> ApiException.notFound("INGREDIENT_NOT_FOUND", "Ingredient not found."));
        if (req.name() != null) {
            if (req.name().isBlank()) throw ApiException.badRequest("INGREDIENT_NAME_REQUIRED", "Ingredient name cannot be blank.");
            ing.setName(req.name().trim());
        }
        if (req.unit() != null && !req.unit().isBlank()) {
            ing.setUnit(req.unit().trim());
        }
        if (req.reorderThreshold() != null) {
            if (req.reorderThreshold() < 0) throw ApiException.badRequest("INVALID_THRESHOLD", "Reorder threshold cannot be negative.");
            ing.setReorderThreshold(req.reorderThreshold());
        }
        if (req.unitCostMinor() != null) {
            if (req.unitCostMinor() < 0) throw ApiException.badRequest("INVALID_UNIT_COST", "Unit cost cannot be negative.");
            ing.setUnitCostMinor(req.unitCostMinor());
        }
        if (req.batchCode() != null) {
            ing.setBatchCode(req.batchCode().trim());
        }
        if (req.expiryDate() != null) {
            ing.setExpiryDate(req.expiryDate().trim());
        }
        ing.touch();
        Ingredient saved = ingredientRepo.save(ing);
        auditService.record(actor, actor.tenantId(), ing.getBranchId(), "INGREDIENT_UPDATED", "Ingredient", saved.getId(),
                "Updated ingredient master details", null, saved.getName());
        outboxService.recordAndBroadcast(actor.tenantId(), ing.getBranchId(), "INGREDIENT", saved.getId(), 1, "InventoryUpdated", "orders", Map.of("id", saved.getId()));
        return saved;
    }

    public record StockTransferRequest(String sourceBranchId, String targetBranchId, String ingredientId, double quantity, String notes) {}

    public Map<String, Object> transferStock(TenantPrincipal actor, StockTransferRequest req) {
        if (req.sourceBranchId() == null || req.targetBranchId() == null || req.sourceBranchId().equals(req.targetBranchId())) {
            throw ApiException.badRequest("INVALID_BRANCH_TRANSFER", "Source and destination branches must be distinct.");
        }
        if (req.quantity() <= 0) {
            throw ApiException.badRequest("INVALID_QUANTITY", "Transfer quantity must be greater than zero.");
        }
        Branch sourceBranch = branchRepo.findByIdAndTenantId(req.sourceBranchId(), actor.tenantId())
                .orElseThrow(() -> ApiException.notFound("SOURCE_BRANCH_NOT_FOUND", "Source branch not found."));
        Branch targetBranch = branchRepo.findByIdAndTenantId(req.targetBranchId(), actor.tenantId())
                .orElseThrow(() -> ApiException.notFound("TARGET_BRANCH_NOT_FOUND", "Target branch not found."));
        Ingredient sourceIng = ingredientRepo.findByIdAndTenantId(req.ingredientId(), actor.tenantId())
                .orElseThrow(() -> ApiException.notFound("INGREDIENT_NOT_FOUND", "Source ingredient not found."));
        if (!sourceBranch.getId().equals(sourceIng.getBranchId())) {
            throw ApiException.forbidden("BRANCH_MISMATCH", "Ingredient does not belong to source branch.");
        }
        if (sourceIng.getCurrentQuantity() < req.quantity()) {
            throw ApiException.badRequest("INSUFFICIENT_STOCK", "Insufficient stock in " + sourceBranch.getName() + " for transfer.");
        }

        sourceIng.setCurrentQuantity(sourceIng.getCurrentQuantity() - req.quantity());
        sourceIng.touch();
        sourceIng = ingredientRepo.save(sourceIng);

        final Ingredient srcRef = sourceIng;
        Ingredient targetIng = ingredientRepo.findByTenantIdAndBranchIdOrderByNameAsc(actor.tenantId(), targetBranch.getId())
                .stream()
                .filter(i -> i.getName().equalsIgnoreCase(srcRef.getName()))
                .findFirst()
                .orElseGet(() -> {
                    Ingredient created = new Ingredient();
                    created.setTenantId(actor.tenantId());
                    created.setBranchId(targetBranch.getId());
                    created.setName(srcRef.getName());
                    created.setUnit(srcRef.getUnit());
                    created.setCurrentQuantity(0.0);
                    created.setReorderThreshold(srcRef.getReorderThreshold());
                    created.setUnitCostMinor(srcRef.getUnitCostMinor());
                    created.setCurrency(srcRef.getCurrency());
                    created.setBatchCode(srcRef.getBatchCode());
                    created.setExpiryDate(srcRef.getExpiryDate());
                    return created;
                });
        targetIng.setCurrentQuantity(targetIng.getCurrentQuantity() + req.quantity());
        targetIng.touch();
        targetIng = ingredientRepo.save(targetIng);

        String note = (req.notes() != null && !req.notes().isBlank()) ? req.notes().trim() : "Inter-branch stock transfer";
        StockMovement outMv = new StockMovement();
        outMv.setTenantId(actor.tenantId());
        outMv.setBranchId(sourceBranch.getId());
        outMv.setIngredientId(sourceIng.getId());
        outMv.setIngredientName(sourceIng.getName());
        outMv.setMovementType("TRANSFER");
        outMv.setDeltaQuantity(-req.quantity());
        outMv.setUnit(sourceIng.getUnit());
        outMv.setReferenceId(targetBranch.getCode());
        outMv.setReason("To " + targetBranch.getName() + ": " + note);
        outMv.setRecordedBy(actor.email());
        movementRepo.save(outMv);

        StockMovement inMv = new StockMovement();
        inMv.setTenantId(actor.tenantId());
        inMv.setBranchId(targetBranch.getId());
        inMv.setIngredientId(targetIng.getId());
        inMv.setIngredientName(targetIng.getName());
        inMv.setMovementType("TRANSFER");
        inMv.setDeltaQuantity(req.quantity());
        inMv.setUnit(targetIng.getUnit());
        inMv.setReferenceId(sourceBranch.getCode());
        inMv.setReason("From " + sourceBranch.getName() + ": " + note);
        inMv.setRecordedBy(actor.email());
        movementRepo.save(inMv);

        auditService.record(actor, actor.tenantId(), sourceBranch.getId(), "STOCK_TRANSFERRED", "Ingredient", sourceIng.getId(),
                sourceIng.getName() + " " + req.quantity() + " " + sourceIng.getUnit() + " -> " + targetBranch.getCode(), null, targetBranch.getName());
        outboxService.recordAndBroadcast(actor.tenantId(), sourceBranch.getId(), "INGREDIENT", sourceIng.getId(), 1, "InventoryUpdated", "orders", Map.of("id", sourceIng.getId()));
        outboxService.recordAndBroadcast(actor.tenantId(), targetBranch.getId(), "INGREDIENT", targetIng.getId(), 1, "InventoryUpdated", "orders", Map.of("id", targetIng.getId()));

        return Map.of("source", sourceIng, "target", targetIng, "transferredQuantity", req.quantity());
    }

    public record StockAdjustRequest(String ingredientId, String movementType, double deltaQuantity, String reason) {}

    public Ingredient adjustStock(TenantPrincipal actor, String branchId, StockAdjustRequest req) {
        if (req.ingredientId() == null || req.ingredientId().isBlank()) {
            throw ApiException.badRequest("INGREDIENT_REQUIRED", "Ingredient is required.");
        }
        Ingredient ing = ingredientRepo.findByIdAndTenantId(req.ingredientId(), actor.tenantId())
                .orElseThrow(() -> ApiException.notFound("INGREDIENT_NOT_FOUND", "Ingredient not found."));
        if (!branchId.equals(ing.getBranchId())) {
            throw ApiException.forbidden("BRANCH_MISMATCH", "Ingredient belongs to a different branch.");
        }
        double prevQty = ing.getCurrentQuantity();
        double nextQty = Math.max(0.0, prevQty + req.deltaQuantity());
        double appliedDelta = nextQty - prevQty;
        ing.setCurrentQuantity(nextQty);
        ing.touch();
        ing = ingredientRepo.save(ing);

        StockMovement mv = new StockMovement();
        mv.setTenantId(actor.tenantId());
        mv.setBranchId(branchId);
        mv.setIngredientId(ing.getId());
        mv.setIngredientName(ing.getName());
        mv.setMovementType(req.movementType() != null && !req.movementType().isBlank() ? req.movementType() : "ADJUSTMENT");
        mv.setDeltaQuantity(appliedDelta);
        mv.setUnit(ing.getUnit());
        mv.setReason(req.reason() != null && !req.reason().isBlank() ? req.reason().trim() : "Manual stock adjustment");
        mv.setRecordedBy(actor.email());
        movementRepo.save(mv);

        auditService.record(actor, actor.tenantId(), branchId, "STOCK_ADJUSTED", "Ingredient", ing.getId(),
                mv.getReason(), prevQty, nextQty);
        outboxService.recordAndBroadcast(actor.tenantId(), branchId, "INGREDIENT", ing.getId(), 1, "InventoryUpdated", "orders", Map.of("id", ing.getId()));
        return ing;
    }

    public List<StockMovement> listMovements(TenantPrincipal actor, String branchId) {
        if (branchId == null || branchId.isBlank()) {
            return movementRepo.findTop100ByTenantIdOrderByCreatedAtDesc(actor.tenantId());
        }
        return movementRepo.findTop100ByTenantIdAndBranchIdOrderByCreatedAtDesc(actor.tenantId(), branchId);
    }

    public List<Recipe> listRecipes(TenantPrincipal actor) {
        return recipeRepo.findByTenantId(actor.tenantId());
    }

    public Recipe saveRecipe(TenantPrincipal actor, Recipe recipe) {
        if (recipe.getMenuItemId() == null || recipe.getMenuItemId().isBlank()) {
            throw ApiException.badRequest("MENU_ITEM_REQUIRED", "Menu item is required for recipe.");
        }
        MenuItem item = menuItemRepo.findByIdAndTenantId(recipe.getMenuItemId(), actor.tenantId())
                .orElseThrow(() -> ApiException.notFound("MENU_ITEM_NOT_FOUND", "Menu item not found."));
        Recipe target = recipeRepo.findByTenantIdAndMenuItemId(actor.tenantId(), item.getId()).orElseGet(() -> {
            Recipe fresh = new Recipe();
            fresh.setId(recipe.getId() != null && !recipe.getId().isBlank() ? recipe.getId() : UUID.randomUUID().toString());
            fresh.setTenantId(actor.tenantId());
            return fresh;
        });
        target.setMenuItemId(item.getId());
        target.setMenuItemName(item.getName());
        List<Recipe.RecipeLine> cleanLines = new ArrayList<>();
        if (recipe.getLines() != null) {
            for (Recipe.RecipeLine line : recipe.getLines()) {
                if (line.getIngredientId() == null || line.getIngredientId().isBlank() || line.getQuantityPerServing() <= 0) {
                    continue;
                }
                Ingredient ing = ingredientRepo.findByIdAndTenantId(line.getIngredientId(), actor.tenantId()).orElse(null);
                cleanLines.add(new Recipe.RecipeLine(
                        line.getIngredientId(),
                        ing != null ? ing.getName() : line.getIngredientName(),
                        line.getQuantityPerServing(),
                        ing != null ? ing.getUnit() : (line.getUnit() != null ? line.getUnit() : "unit")
                ));
            }
        }
        target.setLines(cleanLines);
        target.touch();
        return recipeRepo.save(target);
    }

    public Map<String, Object> deleteRecipe(TenantPrincipal actor, String recipeId) {
        Recipe existing = recipeRepo.findById(recipeId)
                .filter(r -> actor.tenantId().equals(r.getTenantId()))
                .orElseThrow(() -> ApiException.notFound("RECIPE_NOT_FOUND", "Recipe not found."));
        recipeRepo.delete(existing);
        return Map.of("deleted", true, "id", recipeId);
    }

    public List<Supplier> listSuppliers(TenantPrincipal actor) {
        return supplierRepo.findByTenantIdOrderByNameAsc(actor.tenantId());
    }

    public Supplier createSupplier(TenantPrincipal actor, Supplier req) {
        if (req.getName() == null || req.getName().isBlank()) {
            throw ApiException.badRequest("SUPPLIER_NAME_REQUIRED", "Supplier name is required.");
        }
        req.setId(UUID.randomUUID().toString());
        req.setTenantId(actor.tenantId());
        req.setName(req.getName().trim());
        return supplierRepo.save(req);
    }

    public Supplier updateSupplier(TenantPrincipal actor, String supplierId, Supplier req) {
        Supplier existing = supplierRepo.findByIdAndTenantId(supplierId, actor.tenantId())
                .orElseThrow(() -> ApiException.notFound("SUPPLIER_NOT_FOUND", "Supplier not found."));
        if (req.getName() != null) {
            if (req.getName().isBlank()) {
                throw ApiException.badRequest("SUPPLIER_NAME_REQUIRED", "Supplier name cannot be blank.");
            }
            existing.setName(req.getName().trim());
        }
        if (req.getContactName() != null) existing.setContactName(req.getContactName().trim());
        if (req.getPhone() != null) existing.setPhone(req.getPhone().trim());
        if (req.getEmail() != null) existing.setEmail(req.getEmail().trim());
        if (req.getCategories() != null) existing.setCategories(req.getCategories());
        existing.touch();
        Supplier saved = supplierRepo.save(existing);
        auditService.record(actor, actor.tenantId(), null, "SUPPLIER_UPDATED", "Supplier", supplierId,
                "Updated supplier profile", null, saved.getName());
        return saved;
    }

    public List<PurchaseOrder> listPurchaseOrders(TenantPrincipal actor, String branchId) {
        if (branchId == null || branchId.isBlank()) {
            return poRepo.findByTenantIdOrderByCreatedAtDesc(actor.tenantId());
        }
        return poRepo.findByTenantIdAndBranchIdOrderByCreatedAtDesc(actor.tenantId(), branchId);
    }

    public PurchaseOrder createPurchaseOrder(TenantPrincipal actor, String branchId, PurchaseOrder req) {
        if (req.getItems() == null || req.getItems().isEmpty()) {
            throw ApiException.badRequest("PO_ITEMS_REQUIRED", "At least one ingredient item is required.");
        }
        req.setId(UUID.randomUUID().toString());
        req.setTenantId(actor.tenantId());
        req.setBranchId(branchId);
        req.setPoNumber("PO-" + (1000 + new Random().nextInt(8999)));
        req.setStatus("REQUESTED");
        req.setRequestedBy(actor.email());
        if (req.getSupplierId() != null) {
            supplierRepo.findByIdAndTenantId(req.getSupplierId(), actor.tenantId())
                    .ifPresent(s -> req.setSupplierName(s.getName()));
        }
        long total = req.getItems().stream()
                .filter(i -> i.getQuantity() > 0 && i.getUnitCostMinor() >= 0)
                .mapToLong(i -> Math.round(i.getQuantity() * i.getUnitCostMinor()))
                .sum();
        req.setTotalCostMinor(total);
        return poRepo.save(req);
    }

    public PurchaseOrder approvePurchaseOrder(TenantPrincipal actor, String poId) {
        PurchaseOrder po = poRepo.findByIdAndTenantId(poId, actor.tenantId())
                .orElseThrow(() -> ApiException.notFound("PO_NOT_FOUND", "Purchase order not found."));
        po.setStatus("APPROVED");
        po.setApprovedBy(actor.email());
        po.touch();
        return poRepo.save(po);
    }

    public PurchaseOrder cancelPurchaseOrder(TenantPrincipal actor, String poId) {
        PurchaseOrder po = poRepo.findByIdAndTenantId(poId, actor.tenantId())
                .orElseThrow(() -> ApiException.notFound("PO_NOT_FOUND", "Purchase order not found."));
        if ("RECEIVED".equals(po.getStatus())) {
            throw ApiException.conflict("PO_ALREADY_RECEIVED", "Cannot cancel a purchase order after goods have been received.");
        }
        String prev = po.getStatus();
        po.setStatus("CANCELLED");
        po.touch();
        PurchaseOrder saved = poRepo.save(po);
        auditService.record(actor, actor.tenantId(), saved.getBranchId(), "PO_CANCELLED", "PurchaseOrder", poId,
                saved.getPoNumber(), prev, "CANCELLED");
        return saved;
    }

    public PurchaseOrder receiveGoods(TenantPrincipal actor, String poId) {
        PurchaseOrder po = poRepo.findByIdAndTenantId(poId, actor.tenantId())
                .orElseThrow(() -> ApiException.notFound("PO_NOT_FOUND", "Purchase order not found."));
        if ("RECEIVED".equals(po.getStatus())) {
            throw ApiException.conflict("PO_ALREADY_RECEIVED", "Goods already received for this PO.");
        }
        for (PurchaseOrder.PurchaseItem item : po.getItems()) {
            ingredientRepo.findByIdAndTenantId(item.getIngredientId(), actor.tenantId()).ifPresent(ing -> {
                ing.setCurrentQuantity(ing.getCurrentQuantity() + item.getQuantity());
                if (item.getUnitCostMinor() > 0) {
                    ing.setUnitCostMinor(item.getUnitCostMinor());
                }
                ing.touch();
                ingredientRepo.save(ing);

                StockMovement mv = new StockMovement();
                mv.setTenantId(actor.tenantId());
                mv.setBranchId(po.getBranchId());
                mv.setIngredientId(ing.getId());
                mv.setIngredientName(ing.getName());
                mv.setMovementType("RECEIPT");
                mv.setDeltaQuantity(item.getQuantity());
                mv.setUnit(ing.getUnit());
                mv.setReferenceId(po.getPoNumber());
                mv.setReason("Goods receipt from " + po.getSupplierName());
                mv.setRecordedBy(actor.email());
                movementRepo.save(mv);
            });
        }
        po.setStatus("RECEIVED");
        po.touch();
        PurchaseOrder savedPo = poRepo.save(po);
        if (savedPo.getTotalCostMinor() > 0 && !expenseRepo.existsByTenantIdAndReferenceId(actor.tenantId(), savedPo.getPoNumber())) {
            Expense poExpense = new Expense();
            poExpense.setId(UUID.randomUUID().toString());
            poExpense.setTenantId(actor.tenantId());
            poExpense.setBranchId(savedPo.getBranchId());
            poExpense.setCategory("SUPPLIES");
            poExpense.setDescription("PO Receipt " + savedPo.getPoNumber() + " — " + (savedPo.getSupplierName() != null ? savedPo.getSupplierName() : "Supplier"));
            poExpense.setAmountMinor(savedPo.getTotalCostMinor());
            poExpense.setCurrency(savedPo.getCurrency() != null ? savedPo.getCurrency() : "INR");
            poExpense.setReferenceId(savedPo.getPoNumber());
            poExpense.setRecordedBy(actor.email());
            poExpense.setIncurredAt(Instant.now());
            expenseRepo.save(poExpense);
        }
        auditService.record(actor, actor.tenantId(), savedPo.getBranchId(), "GOODS_RECEIVED", "PurchaseOrder", poId,
                savedPo.getPoNumber(), "APPROVED", "RECEIVED");
        outboxService.recordAndBroadcast(actor.tenantId(), savedPo.getBranchId(), "PURCHASE_ORDER", savedPo.getId(), 1, "InventoryUpdated", "orders", Map.of("id", savedPo.getId()));
        return savedPo;
    }

    public List<Expense> listExpenses(TenantPrincipal actor, String branchId) {
        if (branchId == null || branchId.isBlank()) {
            return expenseRepo.findByTenantIdOrderByIncurredAtDesc(actor.tenantId());
        }
        return expenseRepo.findByTenantIdAndBranchIdOrderByIncurredAtDesc(actor.tenantId(), branchId);
    }

    public Expense recordExpense(TenantPrincipal actor, String branchId, Expense req) {
        if (req.getCategory() == null || req.getCategory().isBlank()) {
            throw ApiException.badRequest("EXPENSE_CATEGORY_REQUIRED", "Expense category is required.");
        }
        if (req.getDescription() == null || req.getDescription().isBlank()) {
            throw ApiException.badRequest("EXPENSE_DESCRIPTION_REQUIRED", "Expense description is required.");
        }
        if (req.getAmountMinor() <= 0) {
            throw ApiException.badRequest("INVALID_EXPENSE_AMOUNT", "Expense amount must be positive.");
        }
        req.setId(UUID.randomUUID().toString());
        req.setTenantId(actor.tenantId());
        req.setBranchId(branchId);
        req.setCategory(req.getCategory().trim().toUpperCase());
        req.setDescription(req.getDescription().trim());
        req.setRecordedBy(actor.email());
        req.setIncurredAt(Instant.now());
        Expense saved = expenseRepo.save(req);
        auditService.record(actor, actor.tenantId(), branchId, "EXPENSE_RECORDED", "Expense", saved.getId(),
                saved.getCategory() + ": " + saved.getDescription(), null, saved.getAmountMinor());
        outboxService.recordAndBroadcast(actor.tenantId(), branchId, "EXPENSE", saved.getId(), 1, "ExpenseRecorded", "orders", Map.of("id", saved.getId()));
        return saved;
    }

    public List<ApprovalRequest> listApprovals(TenantPrincipal actor, String branchId) {
        if (branchId == null || branchId.isBlank()) {
            return approvalRepo.findByTenantIdOrderByCreatedAtDesc(actor.tenantId());
        }
        return approvalRepo.findByTenantIdAndBranchIdOrderByCreatedAtDesc(actor.tenantId(), branchId);
    }

    public ApprovalRequest decideApproval(TenantPrincipal actor, String approvalId, boolean approve, String note) {
        ApprovalRequest req = approvalRepo.findByIdAndTenantId(approvalId, actor.tenantId())
                .orElseThrow(() -> ApiException.notFound("APPROVAL_NOT_FOUND", "Approval request not found."));
        if (!"PENDING".equals(req.getStatus())) {
            throw ApiException.conflict("ALREADY_DECIDED", "Approval request already processed.");
        }
        if (approve && !PermissionCatalog.HOTEL_ADMIN.equals(actor.role())) {
            HotelSettings settings = hotelRepo.findByTenantId(actor.tenantId()).orElse(null);
            int maxPct = settings != null ? settings.getMaxManagerDiscountPercent() : 20;
            long maxRefund = settings != null ? settings.getMaxManagerRefundMinor() : 250000L;
            if ("DISCOUNT".equals(req.getType()) && req.getRequestedPercent() > maxPct) {
                throw ApiException.forbidden("APPROVAL_LIMIT_EXCEEDED",
                        "Discount " + req.getRequestedPercent() + "% exceeds manager threshold (" + maxPct + "%). Owner approval required.");
            }
            if ("REFUND".equals(req.getType()) && req.getAmountMinor() > maxRefund) {
                throw ApiException.forbidden("APPROVAL_LIMIT_EXCEEDED",
                        "Refund amount exceeds manager threshold. Owner approval required.");
            }
        }

        req.setStatus(approve ? "APPROVED" : "REJECTED");
        req.setDecidedBy(actor.email());
        req.setDecisionNote(note);
        req.setDecidedAt(Instant.now());
        req = approvalRepo.save(req);

        if (approve) {
            if ("VOID_ORDER".equals(req.getType())) {
                orderRepo.findByIdAndTenantId(req.getTargetId(), actor.tenantId()).ifPresent(o -> {
                    boolean wasCancelled = "CANCELLED".equals(o.getStatus());
                    o.setStatus("CANCELLED");
                    o.touch();
                    orderRepo.save(o);
                    if (!wasCancelled && o.getOrderNumber() != null && !movementRepo.existsByTenantIdAndReferenceIdAndMovementType(
                            o.getTenantId(), o.getOrderNumber(), "VOID_RESTORE")) {
                        for (StockMovement d : movementRepo.findByTenantIdAndReferenceIdAndMovementType(
                                o.getTenantId(), o.getOrderNumber(), "ORDER_DEDUCTION")) {
                            double restoreQty = Math.abs(d.getDeltaQuantity());
                            if (restoreQty <= 0) continue;
                            ingredientRepo.findByIdAndTenantId(d.getIngredientId(), o.getTenantId()).ifPresent(ing -> {
                                ing.setCurrentQuantity(ing.getCurrentQuantity() + restoreQty);
                                ing.touch();
                                ingredientRepo.save(ing);
                                StockMovement mv = new StockMovement();
                                mv.setTenantId(o.getTenantId());
                                mv.setBranchId(o.getBranchId());
                                mv.setIngredientId(ing.getId());
                                mv.setIngredientName(ing.getName());
                                mv.setMovementType("VOID_RESTORE");
                                mv.setDeltaQuantity(restoreQty);
                                mv.setUnit(ing.getUnit());
                                mv.setReferenceId(o.getOrderNumber());
                                mv.setReason("Stock restored on void approval for " + o.getOrderNumber());
                                mv.setRecordedBy(actor.email());
                                movementRepo.save(mv);
                            });
                        }
                    }
                    for (KitchenTicket kt : ticketRepo.findByTenantIdAndBranchIdAndOrderId(
                            o.getTenantId(), o.getBranchId(), o.getId())) {
                        if (!"COMPLETED".equals(kt.getStatus()) && !"CANCELLED".equals(kt.getStatus())) {
                            kt.setStatus("CANCELLED");
                            kt.touch();
                            KitchenTicket savedKt = ticketRepo.save(kt);
                            outboxService.recordAndBroadcast(
                                    o.getTenantId(), o.getBranchId(), "KITCHEN_TICKET", savedKt.getId(),
                                    savedKt.getRevision(), "KitchenTicketCancelled", "kitchen",
                                    Map.of(
                                            "ticketNumber", savedKt.getTicketNumber(),
                                            "station", savedKt.getStation() != null ? savedKt.getStation() : "MAIN_KITCHEN",
                                            "orderNumber", o.getOrderNumber(),
                                            "status", "CANCELLED"
                                    )
                            );
                        }
                    }
                    if (o.getTableId() != null) {
                        tableRepo.findByIdAndTenantId(o.getTableId(), actor.tenantId())
                                .ifPresent(t -> tableSeatService.syncTableOccupancy(actor.tenantId(), t, false));
                    }
                    outboxService.recordAndBroadcast(o.getTenantId(), o.getBranchId(), "ORDER", o.getId(), o.getRevision(),
                            "OrderStatusChanged", "orders", Map.of("orderNumber", o.getOrderNumber(), "status", "CANCELLED"));
                });
            } else if ("REFUND".equals(req.getType())) {
                refundRepo.findByIdAndTenantId(req.getTargetId(), actor.tenantId()).ifPresent(r -> {
                    r.setStatus("PROCESSED");
                    r.setApprovedBy(actor.email());
                    r.touch();
                    refundRepo.save(r);
                    paymentRepo.findByIdAndTenantId(r.getPaymentId(), actor.tenantId()).ifPresent(p -> {
                        p.setStatus(r.getAmountMinor() >= p.getAmountMinor() ? "REFUNDED" : "PARTIALLY_REFUNDED");
                        paymentRepo.save(p);
                    });
                });
            }
        }

        auditService.record(actor, actor.tenantId(), req.getBranchId(), "APPROVAL_DECIDED", "ApprovalRequest", approvalId,
                note != null ? note : req.getStatus(), "PENDING", req.getStatus());
        return req;
    }
}
