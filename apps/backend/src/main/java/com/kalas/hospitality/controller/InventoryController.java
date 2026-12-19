package com.kalas.hospitality.controller;

import com.kalas.hospitality.common.ApiResponse;
import com.kalas.hospitality.domain.*;
import com.kalas.hospitality.security.PermissionCatalog;
import com.kalas.hospitality.security.TenantAccessGuard;
import com.kalas.hospitality.security.TenantPrincipal;
import com.kalas.hospitality.service.InventoryProcurementService;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/v1")
public class InventoryController {
    private final InventoryProcurementService inventoryService;
    private final TenantAccessGuard guard;

    public InventoryController(InventoryProcurementService inventoryService, TenantAccessGuard guard) {
        this.inventoryService = inventoryService;
        this.guard = guard;
    }

    private String resolveBranchOrAll(TenantPrincipal actor, String branchId, boolean allBranches) {
        if (allBranches && PermissionCatalog.HOTEL_ADMIN.equals(actor.role()) && (branchId == null || branchId.isBlank())) {
            return null;
        }
        return guard.resolveBranchId(actor, branchId);
    }

    @GetMapping("/inventory/summary")
    public ApiResponse<List<Ingredient>> summary(
            @RequestParam(required = false) String branchId,
            @RequestParam(required = false, defaultValue = "false") boolean allBranches) {
        TenantPrincipal actor = guard.requireAnyTenantPermission("inventory.read", "inventory.manage");
        String bId = resolveBranchOrAll(actor, branchId, allBranches);
        return ApiResponse.ok(inventoryService.listIngredients(actor, bId));
    }

    @PostMapping("/inventory/ingredients")
    public ApiResponse<Ingredient> createIngredient(@RequestParam(required = false) String branchId, @RequestBody Ingredient req) {
        TenantPrincipal actor = guard.requireTenantPermission("inventory.manage");
        String bId = guard.resolveBranchId(actor, branchId);
        return ApiResponse.ok(inventoryService.createIngredient(actor, bId, req));
    }

    @PatchMapping("/inventory/ingredients/{ingredientId}")
    public ApiResponse<Ingredient> updateIngredient(
            @PathVariable String ingredientId,
            @RequestBody InventoryProcurementService.IngredientPatchRequest req) {
        TenantPrincipal actor = guard.requireTenantPermission("inventory.manage");
        return ApiResponse.ok(inventoryService.updateIngredient(actor, ingredientId, req));
    }

    @PostMapping("/inventory/adjustments")
    public ApiResponse<Ingredient> adjustStock(@RequestParam(required = false) String branchId, @RequestBody InventoryProcurementService.StockAdjustRequest req) {
        TenantPrincipal actor = guard.requireAnyTenantPermission("inventory.adjust_limited", "inventory.manage");
        String bId = guard.resolveBranchId(actor, branchId);
        return ApiResponse.ok(inventoryService.adjustStock(actor, bId, req));
    }

    @PostMapping("/inventory/transfers")
    public ApiResponse<Map<String, Object>> transferStock(@RequestBody InventoryProcurementService.StockTransferRequest req) {
        TenantPrincipal actor = guard.requireTenantPermission("inventory.manage");
        return ApiResponse.ok(inventoryService.transferStock(actor, req));
    }

    @GetMapping("/inventory/movements")
    public ApiResponse<List<StockMovement>> movements(
            @RequestParam(required = false) String branchId,
            @RequestParam(required = false, defaultValue = "false") boolean allBranches) {
        TenantPrincipal actor = guard.requireAnyTenantPermission("inventory.read", "inventory.manage");
        String bId = resolveBranchOrAll(actor, branchId, allBranches);
        return ApiResponse.ok(inventoryService.listMovements(actor, bId));
    }

    @GetMapping("/inventory/recipes")
    public ApiResponse<List<Recipe>> recipes() {
        TenantPrincipal actor = guard.requireAnyTenantPermission("inventory.read", "inventory.manage");
        return ApiResponse.ok(inventoryService.listRecipes(actor));
    }

    @PostMapping("/inventory/recipes")
    public ApiResponse<Recipe> saveRecipe(@RequestBody Recipe recipe) {
        TenantPrincipal actor = guard.requireTenantPermission("inventory.manage");
        return ApiResponse.ok(inventoryService.saveRecipe(actor, recipe));
    }

    @DeleteMapping("/inventory/recipes/{recipeId}")
    public ApiResponse<Map<String, Object>> deleteRecipe(@PathVariable String recipeId) {
        TenantPrincipal actor = guard.requireTenantPermission("inventory.manage");
        return ApiResponse.ok(inventoryService.deleteRecipe(actor, recipeId));
    }

    @GetMapping("/suppliers")
    public ApiResponse<List<Supplier>> suppliers() {
        TenantPrincipal actor = guard.requireAnyTenantPermission("inventory.read", "inventory.manage");
        return ApiResponse.ok(inventoryService.listSuppliers(actor));
    }

    @PostMapping("/suppliers")
    public ApiResponse<Supplier> createSupplier(@RequestBody Supplier supplier) {
        TenantPrincipal actor = guard.requireTenantPermission("inventory.manage");
        return ApiResponse.ok(inventoryService.createSupplier(actor, supplier));
    }

    @PatchMapping("/suppliers/{supplierId}")
    public ApiResponse<Supplier> updateSupplier(@PathVariable String supplierId, @RequestBody Supplier supplier) {
        TenantPrincipal actor = guard.requireTenantPermission("inventory.manage");
        return ApiResponse.ok(inventoryService.updateSupplier(actor, supplierId, supplier));
    }

    @GetMapping("/purchases")
    public ApiResponse<List<PurchaseOrder>> purchaseOrders(
            @RequestParam(required = false) String branchId,
            @RequestParam(required = false, defaultValue = "false") boolean allBranches) {
        TenantPrincipal actor = guard.requireAnyTenantPermission("purchases.request", "purchases.approve");
        String bId = resolveBranchOrAll(actor, branchId, allBranches);
        return ApiResponse.ok(inventoryService.listPurchaseOrders(actor, bId));
    }

    @PostMapping("/purchases/requests")
    public ApiResponse<PurchaseOrder> createPo(@RequestParam(required = false) String branchId, @RequestBody PurchaseOrder req) {
        TenantPrincipal actor = guard.requireAnyTenantPermission("purchases.request", "purchases.approve");
        String bId = guard.resolveBranchId(actor, branchId);
        return ApiResponse.ok(inventoryService.createPurchaseOrder(actor, bId, req));
    }

    @PostMapping("/purchases/{poId}/approve")
    public ApiResponse<PurchaseOrder> approvePo(@PathVariable String poId) {
        TenantPrincipal actor = guard.requireTenantPermission("purchases.approve");
        return ApiResponse.ok(inventoryService.approvePurchaseOrder(actor, poId));
    }

    @PostMapping("/purchases/{poId}/receive")
    public ApiResponse<PurchaseOrder> receivePo(@PathVariable String poId) {
        TenantPrincipal actor = guard.requireAnyTenantPermission("inventory.manage");
        return ApiResponse.ok(inventoryService.receiveGoods(actor, poId));
    }

    @PostMapping("/purchases/{poId}/cancel")
    public ApiResponse<PurchaseOrder> cancelPo(@PathVariable String poId) {
        TenantPrincipal actor = guard.requireTenantPermission("purchases.approve");
        return ApiResponse.ok(inventoryService.cancelPurchaseOrder(actor, poId));
    }

    @GetMapping("/expenses")
    public ApiResponse<List<Expense>> expenses(
            @RequestParam(required = false) String branchId,
            @RequestParam(required = false, defaultValue = "false") boolean allBranches) {
        TenantPrincipal actor = guard.requireAnyTenantPermission("finance.read", "reports.shift.read");
        String bId = resolveBranchOrAll(actor, branchId, allBranches);
        return ApiResponse.ok(inventoryService.listExpenses(actor, bId));
    }

    @PostMapping("/expenses")
    public ApiResponse<Expense> recordExpense(@RequestParam(required = false) String branchId, @RequestBody Expense req) {
        TenantPrincipal actor = guard.requireAnyTenantPermission("finance.read", "branch.dashboard.read");
        String bId = guard.resolveBranchId(actor, branchId);
        return ApiResponse.ok(inventoryService.recordExpense(actor, bId, req));
    }
}
