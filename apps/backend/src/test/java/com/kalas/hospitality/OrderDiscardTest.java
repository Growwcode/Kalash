package com.kalas.hospitality;

import com.kalas.hospitality.common.ApiException;
import com.kalas.hospitality.domain.Branch;
import com.kalas.hospitality.domain.DiningTable;
import com.kalas.hospitality.domain.Ingredient;
import com.kalas.hospitality.domain.KitchenTicket;
import com.kalas.hospitality.domain.Order;
import com.kalas.hospitality.domain.StockMovement;
import com.kalas.hospitality.repository.BranchRepository;
import com.kalas.hospitality.repository.DiningTableRepository;
import com.kalas.hospitality.repository.IngredientRepository;
import com.kalas.hospitality.repository.KitchenStationRepository;
import com.kalas.hospitality.repository.KitchenTicketRepository;
import com.kalas.hospitality.repository.MenuItemRepository;
import com.kalas.hospitality.repository.OrderRepository;
import com.kalas.hospitality.repository.RecipeRepository;
import com.kalas.hospitality.repository.StockMovementRepository;
import com.kalas.hospitality.repository.ApprovalRequestRepository;
import com.kalas.hospitality.security.PermissionCatalog;
import com.kalas.hospitality.security.TenantPrincipal;
import com.kalas.hospitality.service.AuditService;
import com.kalas.hospitality.service.OrderPricingEngine;
import com.kalas.hospitality.service.OrderService;
import com.kalas.hospitality.service.OutboxService;
import com.kalas.hospitality.service.TableSeatService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.util.List;
import java.util.Map;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class OrderDiscardTest {
    @Mock private OrderRepository orderRepo;
    @Mock private BranchRepository branchRepo;
    @Mock private MenuItemRepository menuItemRepo;
    @Mock private DiningTableRepository tableRepo;
    @Mock private KitchenTicketRepository ticketRepo;
    @Mock private KitchenStationRepository stationRepo;
    @Mock private ApprovalRequestRepository approvalRepo;
    @Mock private RecipeRepository recipeRepo;
    @Mock private IngredientRepository ingredientRepo;
    @Mock private StockMovementRepository stockMovementRepo;
    @Mock private OutboxService outboxService;
    @Mock private AuditService auditService;
    @Mock private TableSeatService tableSeatService;

    private OrderService orderService;
    private TenantPrincipal cashier;

    @BeforeEach
    void setUp() {
        orderService = new OrderService(
                orderRepo, branchRepo, menuItemRepo, tableRepo, ticketRepo, stationRepo,
                approvalRepo, recipeRepo, ingredientRepo, stockMovementRepo,
                new OrderPricingEngine(), outboxService, auditService, tableSeatService
        );
        cashier = new TenantPrincipal(
                "u-cashier", "cashier@saffron.io", "Priya Sharma", false, "m-cashier",
                "ten-1", "br-1", List.of("br-1"),
                PermissionCatalog.CASHIER,
                PermissionCatalog.defaultPermissionsForRole(PermissionCatalog.CASHIER)
        );
    }

    @Test
    void grantsDirectDiscardPermissionToCashierManagerOwnerOnly() {
        assertTrue(PermissionCatalog.defaultPermissionsForRole(PermissionCatalog.CASHIER).contains("orders.discard"));
        assertTrue(PermissionCatalog.defaultPermissionsForRole(PermissionCatalog.HOTEL_MANAGER).contains("orders.discard"));
        assertTrue(PermissionCatalog.defaultPermissionsForRole(PermissionCatalog.HOTEL_ADMIN).contains("orders.discard"));
        assertFalse(PermissionCatalog.defaultPermissionsForRole(PermissionCatalog.WAITER).contains("orders.discard"));
        assertFalse(PermissionCatalog.defaultPermissionsForRole(PermissionCatalog.KITCHEN_STAFF).contains("orders.discard"));
    }

    @Test
    void cashierDiscardsInKitchenOrderCancelsKotsRestoresStockAndFreesTable() {
        Order order = new Order();
        order.setId("ord-1");
        order.setTenantId("ten-1");
        order.setBranchId("br-1");
        order.setOrderNumber("IND-0001");
        order.setStatus("IN_KITCHEN");
        order.setTableId("tbl-1");
        order.setChairNumbers(List.of(1));

        KitchenTicket pendingKot = new KitchenTicket();
        pendingKot.setId("kot-1");
        pendingKot.setTicketNumber("KOT-0001");
        pendingKot.setStation("MAIN_KITCHEN");
        pendingKot.setStatus("IN_PROGRESS");

        StockMovement deduction = new StockMovement();
        deduction.setIngredientId("ing-1");
        deduction.setDeltaQuantity(-2.5);

        Ingredient paneer = new Ingredient();
        paneer.setId("ing-1");
        paneer.setName("Paneer");
        paneer.setUnit("kg");
        paneer.setCurrentQuantity(10.0);

        DiningTable table = new DiningTable();
        table.setId("tbl-1");
        table.setTableNumber("T1");

        when(orderRepo.findByIdAndTenantId("ord-1", "ten-1")).thenReturn(Optional.of(order));
        when(orderRepo.save(any(Order.class))).thenAnswer(inv -> inv.getArgument(0));
        when(stockMovementRepo.existsByTenantIdAndReferenceIdAndMovementType("ten-1", "IND-0001", "VOID_RESTORE"))
                .thenReturn(false);
        when(stockMovementRepo.findByTenantIdAndReferenceIdAndMovementType("ten-1", "IND-0001", "ITEM_CANCEL_RESTORE"))
                .thenReturn(List.of());
        when(stockMovementRepo.findByTenantIdAndReferenceIdAndMovementType("ten-1", "IND-0001", "ORDER_DEDUCTION"))
                .thenReturn(List.of(deduction));
        when(ingredientRepo.findByIdAndTenantId("ing-1", "ten-1")).thenReturn(Optional.of(paneer));
        when(ingredientRepo.save(any(Ingredient.class))).thenAnswer(inv -> inv.getArgument(0));
        when(ticketRepo.findByTenantIdAndBranchIdAndOrderId("ten-1", "br-1", "ord-1")).thenReturn(List.of(pendingKot));
        when(ticketRepo.save(any(KitchenTicket.class))).thenAnswer(inv -> inv.getArgument(0));
        when(tableRepo.findByIdAndTenantId("tbl-1", "ten-1")).thenReturn(Optional.of(table));

        Order result = orderService.discardActiveOrder(cashier, "ord-1", "Customer walked out");

        assertEquals("CANCELLED", result.getStatus());
        assertEquals("CANCELLED", pendingKot.getStatus());
        assertEquals(12.5, paneer.getCurrentQuantity(), 0.0001);
        verify(stockMovementRepo).save(any(StockMovement.class));
        verify(tableSeatService).syncTableOccupancy("ten-1", table, false);
        verify(auditService).record(eq(cashier), eq("ten-1"), eq("br-1"), eq("ORDER_DISCARDED"), eq("Order"), eq("ord-1"),
                eq("Customer walked out"), eq("IN_KITCHEN"), eq("CANCELLED"));
        verify(outboxService).recordAndBroadcast(eq("ten-1"), eq("br-1"), eq("KITCHEN_TICKET"), eq("kot-1"),
                anyLong(), eq("KitchenTicketCancelled"), eq("kitchen"), any(Map.class));
        verify(outboxService).recordAndBroadcast(eq("ten-1"), eq("br-1"), eq("ORDER"), eq("ord-1"),
                anyLong(), eq("OrderStatusChanged"), eq("orders"), any(Map.class));
    }

    @Test
    void rejectsDirectDiscardOnBilledOrPaidOrders() {
        Order billed = new Order();
        billed.setId("ord-billed");
        billed.setTenantId("ten-1");
        billed.setBranchId("br-1");
        billed.setStatus("BILLED");

        when(orderRepo.findByIdAndTenantId("ord-billed", "ten-1")).thenReturn(Optional.of(billed));

        ApiException ex = assertThrows(ApiException.class,
                () -> orderService.discardActiveOrder(cashier, "ord-billed", "Test"));
        assertEquals("ORDER_ALREADY_BILLED", ex.getCode());
        verify(orderRepo, never()).save(any());
    }

    @Test
    void cancelsSingleKotItemUpdatesTotalsAndTicketsThenAutoDiscardsLastItem() {
        Branch branch = new Branch();
        branch.setId("br-1");
        branch.setTenantId("ten-1");
        branch.setTaxRateBps(500);

        Order.OrderItemSnapshot paneerLine = new Order.OrderItemSnapshot();
        paneerLine.setLineId("line-paneer");
        paneerLine.setMenuItemId("menu-paneer");
        paneerLine.setNameSnapshot("Smoked Paneer Tikka");
        paneerLine.setQuantity(2);
        paneerLine.setUnitPriceMinor(34000L);
        paneerLine.setTaxRateBps(500);

        Order.OrderItemSnapshot lassiLine = new Order.OrderItemSnapshot();
        lassiLine.setLineId("line-lassi");
        lassiLine.setMenuItemId("menu-lassi");
        lassiLine.setNameSnapshot("Saffron Lassi");
        lassiLine.setQuantity(1);
        lassiLine.setUnitPriceMinor(16000L);
        lassiLine.setTaxRateBps(500);

        Order order = new Order();
        order.setId("ord-2");
        order.setTenantId("ten-1");
        order.setBranchId("br-1");
        order.setOrderNumber("IND-0002");
        order.setOrderType("DINE_IN");
        order.setStatus("IN_KITCHEN");
        order.setTableId("tbl-1");
        order.setItems(List.of(paneerLine, lassiLine));

        KitchenTicket.TicketItem tiPaneer = new KitchenTicket.TicketItem();
        tiPaneer.setLineId("line-paneer");
        tiPaneer.setName("Smoked Paneer Tikka");
        tiPaneer.setQuantity(2);

        KitchenTicket.TicketItem tiLassi = new KitchenTicket.TicketItem();
        tiLassi.setLineId("line-lassi");
        tiLassi.setName("Saffron Lassi");
        tiLassi.setQuantity(1);

        KitchenTicket ticket = new KitchenTicket();
        ticket.setId("kot-2");
        ticket.setTicketNumber("KOT-0002");
        ticket.setStation("MAIN_KITCHEN");
        ticket.setStatus("PENDING");
        ticket.setItems(List.of(tiPaneer, tiLassi));

        DiningTable table = new DiningTable();
        table.setId("tbl-1");
        table.setTableNumber("T1");

        when(orderRepo.findByIdAndTenantId("ord-2", "ten-1")).thenReturn(Optional.of(order));
        when(branchRepo.findByIdAndTenantId("br-1", "ten-1")).thenReturn(Optional.of(branch));
        when(orderRepo.save(any(Order.class))).thenAnswer(inv -> inv.getArgument(0));
        when(recipeRepo.findByTenantIdAndMenuItemId(eq("ten-1"), anyString())).thenReturn(Optional.empty());
        when(ticketRepo.findByTenantIdAndBranchIdAndOrderId("ten-1", "br-1", "ord-2")).thenReturn(List.of(ticket));
        when(ticketRepo.save(any(KitchenTicket.class))).thenAnswer(inv -> inv.getArgument(0));
        when(tableRepo.findByIdAndTenantId("tbl-1", "ten-1")).thenReturn(Optional.of(table));

        // 1. Cancel Saffron Lassi (1 item remaining: Paneer Tikka)
        Order partial = orderService.removeOrderItem(cashier, "ord-2", "line-lassi", 1, "Guest changed mind");
        assertEquals("IN_KITCHEN", partial.getStatus());
        assertEquals(1, partial.getItems().size());
        assertEquals(1, ticket.getItems().size());
        assertEquals("PENDING", ticket.getStatus());

        // 2. Cancel remaining Smoked Paneer Tikka -> whole order + KOT cancelled automatically
        Order cancelled = orderService.removeOrderItem(cashier, "ord-2", "line-paneer", 2, "Cancelled all");
        assertEquals("CANCELLED", cancelled.getStatus());
        assertEquals("CANCELLED", ticket.getStatus());
        verify(tableSeatService, atLeast(2)).syncTableOccupancy("ten-1", table, false);
    }

    @Test
    void transfersOrderUpdatesKitchenTicketTableAndMovesSelectedItemsAcrossTables() {
        Branch branch = new Branch();
        branch.setId("br-1");
        branch.setTenantId("ten-1");
        branch.setCode("IND");
        branch.setTaxRateBps(500);

        DiningTable t1 = new DiningTable();
        t1.setId("tbl-1");
        t1.setTenantId("ten-1");
        t1.setBranchId("br-1");
        t1.setTableNumber("T1");
        t1.setCapacity(4);

        DiningTable t2 = new DiningTable();
        t2.setId("tbl-2");
        t2.setTenantId("ten-1");
        t2.setBranchId("br-1");
        t2.setTableNumber("T2");
        t2.setCapacity(4);

        Order.OrderItemSnapshot item1 = new Order.OrderItemSnapshot();
        item1.setLineId("l1");
        item1.setMenuItemId("m1");
        item1.setNameSnapshot("Paneer Tikka");
        item1.setQuantity(1);
        item1.setUnitPriceMinor(34000L);
        item1.setTaxRateBps(500);

        Order.OrderItemSnapshot item2 = new Order.OrderItemSnapshot();
        item2.setLineId("l2");
        item2.setMenuItemId("m2");
        item2.setNameSnapshot("Lassi");
        item2.setQuantity(1);
        item2.setUnitPriceMinor(16000L);
        item2.setTaxRateBps(500);

        Order order = new Order();
        order.setId("ord-3");
        order.setTenantId("ten-1");
        order.setBranchId("br-1");
        order.setOrderNumber("IND-0003");
        order.setOrderType("DINE_IN");
        order.setStatus("IN_KITCHEN");
        order.setTableId("tbl-1");
        order.setTableNumber("T1");
        order.setItems(List.of(item1, item2));

        KitchenTicket.TicketItem ti1 = new KitchenTicket.TicketItem();
        ti1.setLineId("l1");
        ti1.setName("Paneer Tikka");
        ti1.setQuantity(1);

        KitchenTicket.TicketItem ti2 = new KitchenTicket.TicketItem();
        ti2.setLineId("l2");
        ti2.setName("Lassi");
        ti2.setQuantity(1);

        KitchenTicket kot = new KitchenTicket();
        kot.setId("kot-3");
        kot.setOrderId("ord-3");
        kot.setOrderNumber("IND-0003");
        kot.setTicketNumber("KOT-0003");
        kot.setStation("MAIN_KITCHEN");
        kot.setTableNumber("T1");
        kot.setStatus("IN_PROGRESS");
        kot.setItems(List.of(ti1, ti2));

        when(orderRepo.findByIdAndTenantId("ord-3", "ten-1")).thenReturn(Optional.of(order));
        when(tableRepo.findByIdAndTenantId("tbl-1", "ten-1")).thenReturn(Optional.of(t1));
        when(tableRepo.findByIdAndTenantId("tbl-2", "ten-1")).thenReturn(Optional.of(t2));
        when(orderRepo.save(any(Order.class))).thenAnswer(inv -> inv.getArgument(0));
        when(ticketRepo.findByTenantIdAndBranchIdAndOrderId(eq("ten-1"), eq("br-1"), anyString()))
                .thenAnswer(inv -> "ord-3".equals(inv.getArgument(2)) ? List.of(kot) : List.of());
        when(ticketRepo.save(any(KitchenTicket.class))).thenAnswer(inv -> inv.getArgument(0));
        when(tableSeatService.normalizeAndValidateChairs(eq(t2), any())).thenReturn(List.of());
        when(tableSeatService.formatTableNumber(eq(t2), eq(List.of()))).thenReturn("T2");
        when(tableSeatService.getActiveOrdersOnTable(eq("ten-1"), eq("br-1"), eq("tbl-2"))).thenReturn(List.of());
        when(branchRepo.findByIdAndTenantId("br-1", "ten-1")).thenReturn(Optional.of(branch));
        when(stationRepo.findByTenantIdAndBranchId("ten-1", "br-1")).thenReturn(List.of());

        // Partial item move first (move l2 to T2 -> splits l2 + creates new order/KOT on T2)
        Order splitTarget = orderService.moveItemsOrOrder(cashier, "ord-3", "tbl-2", List.of("l2"), null, List.of(), "Guest moved Lassi");
        assertEquals("tbl-2", splitTarget.getTableId());
        assertEquals(1, splitTarget.getItems().size());
        assertEquals("l2", splitTarget.getItems().getFirst().getLineId());
        assertEquals(1, order.getItems().size());
        assertEquals(1, kot.getItems().size());

        // Full transfer remaining ord-3 from T1 to T2
        Order moved = orderService.transferTable(cashier, "ord-3", "tbl-2", List.of(), "Shift full table");
        assertEquals("tbl-2", moved.getTableId());
        assertEquals("T2", moved.getTableNumber());
        assertEquals("T2", kot.getTableNumber());
        verify(tableSeatService).syncTableOccupancy("ten-1", t1, false);
        verify(tableSeatService, atLeast(2)).syncTableOccupancy("ten-1", t2, false);
    }
}
