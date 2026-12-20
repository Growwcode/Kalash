package com.kalas.hospitality;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.kalas.hospitality.repository.DiningTableRepository;
import com.kalas.hospitality.repository.MenuItemRepository;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.http.MediaType;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest
@AutoConfigureMockMvc
class BackendIntegrationTest {

    private static final String TEST_DB = "kalas_integration_test_" + System.currentTimeMillis();

    @DynamicPropertySource
    static void mongoProps(DynamicPropertyRegistry registry) {
        registry.add("spring.data.mongodb.uri", () -> "mongodb://localhost:27017/" + TEST_DB);
        registry.add("app.seed.enabled", () -> "true");
    }

    @Autowired
    MockMvc mockMvc;

    @Autowired
    ObjectMapper objectMapper;

    @Autowired
    MenuItemRepository menuItemRepo;

    @Autowired
    DiningTableRepository tableRepo;

    @Autowired
    MongoTemplate mongoTemplate;

    private String loginAndGetToken(String email) throws Exception {
        MvcResult res = mockMvc.perform(post("/api/v1/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"email":"%s","password":"Password123!","deviceId":"test-runner"}
                                """.formatted(email)))
                .andExpect(status().isOk())
                .andReturn();
        JsonNode root = objectMapper.readTree(res.getResponse().getContentAsString());
        return root.path("data").path("accessToken").asText();
    }

    @Test
    void fullEndToEndHospitalityFlowAndCrossTenantIsolation() throws Exception {
        try {
            String waiterToken = loginAndGetToken("waiter@saffron.io");
            String kitchenToken = loginAndGetToken("kitchen@saffron.io");
            String cashierToken = loginAndGetToken("cashier@saffron.io");
            String tenant2OwnerToken = loginAndGetToken("owner@coastal.io");
            String superAdminToken = loginAndGetToken("superadmin@kalas.io");

            var paneer = menuItemRepo.findAll().stream()
                    .filter(i -> "Smoked Paneer Tikka".equals(i.getName()))
                    .findFirst().orElseThrow();
            var t2 = tableRepo.findAll().stream()
                    .filter(t -> "T2".equals(t.getTableNumber()))
                    .findFirst().orElseThrow();

            String idempOrder = "ord-" + UUID.randomUUID();
            String orderPayload = """
                    {
                      "branchId": "%s",
                      "orderType": "DINE_IN",
                      "tableId": "%s",
                      "items": [{"menuItemId": "%s", "quantity": 2, "modifierIds": [], "notes": "Medium spice"}]
                    }
                    """.formatted(t2.getBranchId(), t2.getId(), paneer.getId());

            MvcResult orderRes1 = mockMvc.perform(post("/api/v1/orders")
                            .header("Authorization", "Bearer " + waiterToken)
                            .header("Idempotency-Key", idempOrder)
                            .contentType(MediaType.APPLICATION_JSON)
                            .content(orderPayload))
                    .andExpect(status().isOk())
                    .andReturn();
            String orderId = objectMapper.readTree(orderRes1.getResponse().getContentAsString())
                    .path("data").path("id").asText();

            MvcResult orderRes2 = mockMvc.perform(post("/api/v1/orders")
                            .header("Authorization", "Bearer " + waiterToken)
                            .header("Idempotency-Key", idempOrder)
                            .contentType(MediaType.APPLICATION_JSON)
                            .content(orderPayload))
                    .andExpect(status().isOk())
                    .andReturn();
            String orderId2 = objectMapper.readTree(orderRes2.getResponse().getContentAsString())
                    .path("data").path("id").asText();
            assertEquals(orderId, orderId2);

            mockMvc.perform(get("/api/v1/orders/" + orderId)
                            .header("Authorization", "Bearer " + tenant2OwnerToken))
                    .andExpect(status().isNotFound());

            mockMvc.perform(get("/api/v1/orders/" + orderId)
                            .header("Authorization", "Bearer " + superAdminToken))
                    .andExpect(status().isForbidden());

            MvcResult ticketsRes = mockMvc.perform(get("/api/v1/kitchen/tickets?branchId=" + t2.getBranchId())
                            .header("Authorization", "Bearer " + kitchenToken))
                    .andExpect(status().isOk())
                    .andReturn();
            JsonNode tickets = objectMapper.readTree(ticketsRes.getResponse().getContentAsString()).path("data");
            String ticketId = null;
            for (JsonNode kt : tickets) {
                if (orderId.equals(kt.path("orderId").asText())) {
                    ticketId = kt.path("id").asText();
                    break;
                }
            }
            assertNotNull(ticketId);

            mockMvc.perform(post("/api/v1/kitchen/tickets/" + ticketId + "/start")
                            .header("Authorization", "Bearer " + kitchenToken))
                    .andExpect(status().isOk());

            mockMvc.perform(post("/api/v1/kitchen/tickets/" + ticketId + "/complete")
                            .header("Authorization", "Bearer " + kitchenToken))
                    .andExpect(status().isOk());

            MvcResult afterKitchen = mockMvc.perform(get("/api/v1/orders/" + orderId)
                            .header("Authorization", "Bearer " + waiterToken))
                    .andExpect(status().isOk())
                    .andReturn();
            assertEquals("READY", objectMapper.readTree(afterKitchen.getResponse().getContentAsString())
                    .path("data").path("status").asText());

            mockMvc.perform(post("/api/v1/bills")
                            .header("Authorization", "Bearer " + cashierToken)
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("""
                                    {"orderId": "%s", "discountPercent": 35, "discountReason": "Unapproved"}
                                    """.formatted(orderId)))
                    .andExpect(status().isForbidden());

            MvcResult billRes = mockMvc.perform(post("/api/v1/bills")
                            .header("Authorization", "Bearer " + cashierToken)
                            .header("Idempotency-Key", "bill-" + orderId)
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("""
                                    {"orderId": "%s"}
                                    """.formatted(orderId)))
                    .andExpect(status().isOk())
                    .andReturn();
            JsonNode invoice = objectMapper.readTree(billRes.getResponse().getContentAsString()).path("data");
            String invoiceId = invoice.path("id").asText();
            long totalMinor = invoice.path("totalMinor").asLong();
            assertTrue(totalMinor > 0);

            String payKey = "pay-" + UUID.randomUUID();
            mockMvc.perform(post("/api/v1/payments")
                            .header("Authorization", "Bearer " + cashierToken)
                            .header("Idempotency-Key", payKey)
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("""
                                    {"invoiceId": "%s", "method": "UPI", "amountMinor": %d}
                                    """.formatted(invoiceId, totalMinor)))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.data.status").value("CAPTURED"));

            mockMvc.perform(post("/api/v1/payments")
                            .header("Authorization", "Bearer " + cashierToken)
                            .header("Idempotency-Key", payKey)
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("""
                                    {"invoiceId": "%s", "method": "UPI", "amountMinor": %d}
                                    """.formatted(invoiceId, totalMinor)))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.data.status").value("CAPTURED"));

            // Verify PetPooja menu partial price PATCH preserves variants & addonGroups, then test Hold + Split Batch Payment
            String ownerToken = loginAndGetToken("owner@saffron.io");
            var pizza = menuItemRepo.findAll().stream()
                    .filter(i -> "MFH".equals(i.getShortCode()))
                    .findFirst().orElseThrow();
            mockMvc.perform(patch("/api/v1/menu/items/" + pizza.getId())
                            .header("Authorization", "Bearer " + ownerToken)
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("""
                                    {"basePriceMinor": 23000}
                                    """))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.data.variants.length()").value(4))
                    .andExpect(jsonPath("$.data.addonGroups.length()").value(2));

            MvcResult pizzaOrdRes = mockMvc.perform(post("/api/v1/orders")
                            .header("Authorization", "Bearer " + cashierToken)
                            .header("Idempotency-Key", "pizza-" + UUID.randomUUID())
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("""
                                    {
                                      "branchId": "%s",
                                      "orderType": "DINE_IN",
                                      "tableId": "%s",
                                      "paxCount": 3,
                                      "items": [{"menuItemId": "%s", "variantId": "v-md", "modifierIds": ["opt-cb"], "quantity": 1}]
                                    }
                                    """.formatted(t2.getBranchId(), t2.getId(), pizza.getId())))
                    .andExpect(status().isOk())
                    .andReturn();
            String pizzaOrdId = objectMapper.readTree(pizzaOrdRes.getResponse().getContentAsString()).path("data").path("id").asText();

            MvcResult pizzaBillRes = mockMvc.perform(post("/api/v1/bills")
                            .header("Authorization", "Bearer " + cashierToken)
                            .header("Idempotency-Key", "pizzabill-" + pizzaOrdId)
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("""
                                    {"orderId": "%s"}
                                    """.formatted(pizzaOrdId)))
                    .andExpect(status().isOk())
                    .andReturn();
            JsonNode pizzaInv = objectMapper.readTree(pizzaBillRes.getResponse().getContentAsString()).path("data");
            String pizzaInvId = pizzaInv.path("id").asText();
            long pizzaTotal = pizzaInv.path("totalMinor").asLong();
            long part1 = pizzaTotal / 2;
            long part2 = pizzaTotal - part1;

            mockMvc.perform(post("/api/v1/payments/batch")
                            .header("Authorization", "Bearer " + cashierToken)
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("""
                                    {
                                      "invoiceId": "%s",
                                      "tenders": [
                                        {"method": "OTHER", "amountMinor": %d, "providerReference": "PAYTM"},
                                        {"method": "CASH", "amountMinor": %d, "providerReference": "CASH"}
                                      ],
                                      "keepTablePaid": false
                                    }
                                    """.formatted(pizzaInvId, part1, part2)))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.data.length()").value(2));

            // Verify Hotel Admin creates Floor, Table, MenuItem + Custom-Password Cashier & Manager isolated to same hotel
            MvcResult secRes = mockMvc.perform(post("/api/v1/tables/sections?branchId=" + t2.getBranchId())
                            .header("Authorization", "Bearer " + ownerToken)
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("""
                                    {"name": "Rooftop Deck"}
                                    """))
                    .andExpect(status().isOk())
                    .andReturn();
            String rooftopId = objectMapper.readTree(secRes.getResponse().getContentAsString()).path("data").path("id").asText();

            MvcResult rtTblRes = mockMvc.perform(post("/api/v1/tables?branchId=" + t2.getBranchId())
                            .header("Authorization", "Bearer " + ownerToken)
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("""
                                    {"sectionId": "%s", "tableNumber": "R1", "capacity": 4}
                                    """.formatted(rooftopId)))
                    .andExpect(status().isOk())
                    .andReturn();
            String rtTableId = objectMapper.readTree(rtTblRes.getResponse().getContentAsString()).path("data").path("id").asText();

            MvcResult customItemRes = mockMvc.perform(post("/api/v1/menu/items")
                            .header("Authorization", "Bearer " + ownerToken)
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("""
                                    {"categoryId": "%s", "name": "Admin Special Thali", "shortCode": "AST", "basePriceMinor": 25000, "dietaryType": "VEG", "available": true, "taxRateBps": 500}
                                    """.formatted(pizza.getCategoryId())))
                    .andExpect(status().isOk())
                    .andReturn();
            String customItemId = objectMapper.readTree(customItemRes.getResponse().getContentAsString()).path("data").path("id").asText();

            mockMvc.perform(post("/api/v1/staff/invitations")
                            .header("Authorization", "Bearer " + ownerToken)
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("""
                                    {"fullName": "New Cashier", "email": "newcashier@saffron.io", "phone": "+919000011111", "role": "CASHIER", "password": "CashierSecret#26", "branchIds": ["%s"], "maxDiscountPercent": 10}
                                    """.formatted(t2.getBranchId())))
                    .andExpect(status().isOk());

            mockMvc.perform(post("/api/v1/staff/invitations")
                            .header("Authorization", "Bearer " + ownerToken)
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("""
                                    {"fullName": "New Manager", "email": "newmanager@saffron.io", "phone": "+919000022222", "role": "HOTEL_MANAGER", "password": "ManagerSecret#26", "branchIds": ["%s"], "maxDiscountPercent": 20}
                                    """.formatted(t2.getBranchId())))
                    .andExpect(status().isOk());

            // Cross-tenant Admin cannot assign Tenant 1 branch
            mockMvc.perform(post("/api/v1/staff/invitations")
                            .header("Authorization", "Bearer " + tenant2OwnerToken)
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("""
                                    {"fullName": "Intruder", "email": "intruder@coastal.io", "role": "CASHIER", "password": "Secret#123", "branchIds": ["%s"], "maxDiscountPercent": 5}
                                    """.formatted(t2.getBranchId())))
                    .andExpect(status().isForbidden());

            // Custom Cashier logs in with Admin-chosen password & sees Admin's newly created Rooftop Deck, R1, and Special Thali
            MvcResult customCashierLogin = mockMvc.perform(post("/api/v1/auth/login")
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("""
                                    {"email": "newcashier@saffron.io", "password": "CashierSecret#26", "deviceId": "cashier-web"}
                                    """))
                    .andExpect(status().isOk())
                    .andReturn();
            String customCashierTok = objectMapper.readTree(customCashierLogin.getResponse().getContentAsString()).path("data").path("accessToken").asText();

            mockMvc.perform(get("/api/v1/staff?branchId=" + t2.getBranchId())
                            .header("Authorization", "Bearer " + customCashierTok))
                    .andExpect(status().isOk());

            MvcResult cashierTables = mockMvc.perform(get("/api/v1/tables?branchId=" + t2.getBranchId())
                            .header("Authorization", "Bearer " + customCashierTok))
                    .andExpect(status().isOk())
                    .andReturn();
            assertTrue(cashierTables.getResponse().getContentAsString().contains("Rooftop Deck"));

            MvcResult cashierMenu = mockMvc.perform(get("/api/v1/menu/items")
                            .header("Authorization", "Bearer " + customCashierTok))
                    .andExpect(status().isOk())
                    .andReturn();
            String cashierMenuBody = cashierMenu.getResponse().getContentAsString();
            assertTrue(cashierMenuBody.contains("Admin Special Thali"));
            assertFalse(cashierMenuBody.contains("Malabar Prawn Curry"));

            // Hold Order -> Update -> Discard Hold, and Reserve -> Clear Table
            MvcResult holdRes = mockMvc.perform(post("/api/v1/orders")
                            .header("Authorization", "Bearer " + customCashierTok)
                            .header("Idempotency-Key", "hold-" + UUID.randomUUID())
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("""
                                    {
                                      "branchId": "%s",
                                      "orderType": "DINE_IN",
                                      "tableId": "%s",
                                      "saveAsHold": true,
                                      "bogoApplied": true,
                                      "items": [{"menuItemId": "%s", "quantity": 2}]
                                    }
                                    """.formatted(t2.getBranchId(), rtTableId, customItemId)))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.data.status").value("HOLD"))
                    .andReturn();
            String holdOrdId = objectMapper.readTree(holdRes.getResponse().getContentAsString()).path("data").path("id").asText();

            mockMvc.perform(delete("/api/v1/orders/" + holdOrdId + "/hold")
                            .header("Authorization", "Bearer " + customCashierTok))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.data.status").value("CANCELLED"));

            mockMvc.perform(post("/api/v1/tables/" + rtTableId + "/assign")
                            .header("Authorization", "Bearer " + customCashierTok)
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("""
                                    {"status": "RESERVED", "reservationName": "Patil", "guestCount": 4}
                                    """))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.data.status").value("RESERVED"));

            mockMvc.perform(post("/api/v1/tables/" + rtTableId + "/assign")
                            .header("Authorization", "Bearer " + customCashierTok)
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("""
                                    {"status": "AVAILABLE"}
                                    """))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.data.status").value("AVAILABLE"));

            // Platform Operator Creation & Tenant Owner Password Reset
            MvcResult createdPlatRes = mockMvc.perform(post("/api/v1/platform/users")
                            .header("Authorization", "Bearer " + superAdminToken)
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("""
                                    {"fullName": "Ops Lead", "email": "opslead@kalas.io", "role": "PLATFORM_OPERATIONS", "password": "OpsPassword#1", "mfaEnabled": false}
                                    """))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.data.role").value("PLATFORM_OPERATIONS"))
                    .andReturn();
            assertTrue(createdPlatRes.getResponse().getContentAsString().contains("opslead@kalas.io"));

            MvcResult opsLogin = mockMvc.perform(post("/api/v1/auth/login")
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("""
                                    {"email": "opslead@kalas.io", "password": "OpsPassword#1", "deviceId": "super-admin-web"}
                                    """))
                    .andExpect(status().isOk())
                    .andReturn();
            String opsTok = objectMapper.readTree(opsLogin.getResponse().getContentAsString()).path("data").path("accessToken").asText();
            mockMvc.perform(post("/api/v1/platform/users")
                            .header("Authorization", "Bearer " + opsTok)
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("""
                                    {"fullName": "Unauthorized", "email": "x@kalas.io", "role": "PLATFORM_SUPPORT", "password": "Secret#123"}
                                    """))
                    .andExpect(status().isForbidden());

            MvcResult tenantsRes = mockMvc.perform(get("/api/v1/platform/tenants")
                            .header("Authorization", "Bearer " + superAdminToken))
                    .andExpect(status().isOk())
                    .andReturn();
            JsonNode tenantsNode = objectMapper.readTree(tenantsRes.getResponse().getContentAsString()).path("data");
            String coastalId = null;
            for (JsonNode tn : tenantsNode) {
                if ("owner@coastal.io".equals(tn.path("ownerEmail").asText())) {
                    coastalId = tn.path("id").asText();
                    break;
                }
            }
            assertNotNull(coastalId);

            mockMvc.perform(post("/api/v1/platform/tenants/" + coastalId + "/reset-owner-password")
                            .header("Authorization", "Bearer " + superAdminToken)
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("""
                                    {"newPassword": "CoastalReset#99"}
                                    """))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.data.reset").value(true));

            mockMvc.perform(post("/api/v1/auth/login")
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("""
                                    {"email": "owner@coastal.io", "password": "CoastalReset#99", "deviceId": "hotel-admin-web"}
                                    """))
                    .andExpect(status().isOk());

            // Hotel Admin Staff Role/Branch Update + Reset Password + Manager Toggle Duty + Self-Service Change Password
            MvcResult staffListRes = mockMvc.perform(get("/api/v1/staff?branchId=" + t2.getBranchId())
                            .header("Authorization", "Bearer " + ownerToken))
                    .andExpect(status().isOk())
                    .andReturn();
            String newCashierMemId = null;
            for (JsonNode st : objectMapper.readTree(staffListRes.getResponse().getContentAsString()).path("data")) {
                if ("newcashier@saffron.io".equals(st.path("email").asText())) {
                    newCashierMemId = st.path("id").asText();
                    break;
                }
            }
            assertNotNull(newCashierMemId);

            mockMvc.perform(patch("/api/v1/staff/" + newCashierMemId)
                            .header("Authorization", "Bearer " + ownerToken)
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("""
                                    {"maxDiscountPercent": 15, "branchIds": ["%s"]}
                                    """.formatted(t2.getBranchId())))
                    .andExpect(status().isOk());

            mockMvc.perform(post("/api/v1/staff/" + newCashierMemId + "/reset-password")
                            .header("Authorization", "Bearer " + ownerToken)
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("""
                                    {"newPassword": "CashierReset#77"}
                                    """))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.data.reset").value(true));

            MvcResult mgrLogin = mockMvc.perform(post("/api/v1/auth/login")
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("""
                                    {"email": "newmanager@saffron.io", "password": "ManagerSecret#26", "deviceId": "manager-web"}
                                    """))
                    .andExpect(status().isOk())
                    .andReturn();
            String mgrToken = objectMapper.readTree(mgrLogin.getResponse().getContentAsString()).path("data").path("accessToken").asText();

            mockMvc.perform(patch("/api/v1/staff/" + newCashierMemId + "/duty")
                            .header("Authorization", "Bearer " + mgrToken)
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("""
                                    {"onDuty": false}
                                    """))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.data.onDuty").value(false));

            MvcResult resetCashierLogin = mockMvc.perform(post("/api/v1/auth/login")
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("""
                                    {"email": "newcashier@saffron.io", "password": "CashierReset#77", "deviceId": "cashier-web"}
                                    """))
                    .andExpect(status().isOk())
                    .andReturn();
            String resetCashierTok = objectMapper.readTree(resetCashierLogin.getResponse().getContentAsString()).path("data").path("accessToken").asText();

            mockMvc.perform(post("/api/v1/auth/change-password")
                            .header("Authorization", "Bearer " + resetCashierTok)
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("""
                                    {"currentPassword": "CashierReset#77", "newPassword": "SelfChanged#88"}
                                    """))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.data.changed").value(true));

            mockMvc.perform(post("/api/v1/auth/login")
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("""
                                    {"email": "newcashier@saffron.io", "password": "CashierReset#77", "deviceId": "cashier-web"}
                                    """))
                    .andExpect(status().isUnauthorized());

            mockMvc.perform(post("/api/v1/auth/login")
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("""
                                    {"email": "newcashier@saffron.io", "password": "SelfChanged#88", "deviceId": "cashier-web"}
                                    """))
                    .andExpect(status().isOk());

            // Verify Hotel Admin & Manager Dashboard endpoints all return 200 OK
            for (String adminUrl : new String[]{
                    "/api/v1/business/dashboard?branchId=" + t2.getBranchId(),
                    "/api/v1/business/settings",
                    "/api/v1/staff?branchId=" + t2.getBranchId(),
                    "/api/v1/menu/categories",
                    "/api/v1/menu/items",
                    "/api/v1/tables/sections?branchId=" + t2.getBranchId(),
                    "/api/v1/tables?branchId=" + t2.getBranchId(),
                    "/api/v1/orders?branchId=" + t2.getBranchId(),
                    "/api/v1/bills?branchId=" + t2.getBranchId(),
                    "/api/v1/payments?branchId=" + t2.getBranchId(),
                    "/api/v1/approvals?branchId=" + t2.getBranchId(),
                    "/api/v1/inventory/summary?branchId=" + t2.getBranchId(),
                    "/api/v1/suppliers",
                    "/api/v1/purchases?branchId=" + t2.getBranchId(),
                    "/api/v1/expenses?branchId=" + t2.getBranchId(),
                    "/api/v1/finance/summary?branchId=" + t2.getBranchId(),
                    "/api/v1/customers",
                    "/api/v1/business/audit-logs?branchId=" + t2.getBranchId(),
                    "/api/v1/sync/status"
            }) {
                mockMvc.perform(get(adminUrl)
                                .header("Authorization", "Bearer " + ownerToken))
                        .andExpect(status().isOk());
            }

            for (String mgrUrl : new String[]{
                    "/api/v1/manager/dashboard?branchId=" + t2.getBranchId(),
                    "/api/v1/orders/live?branchId=" + t2.getBranchId(),
                    "/api/v1/tables?branchId=" + t2.getBranchId(),
                    "/api/v1/staff?branchId=" + t2.getBranchId(),
                    "/api/v1/kitchen/tickets?branchId=" + t2.getBranchId(),
                    "/api/v1/inventory/summary?branchId=" + t2.getBranchId(),
                    "/api/v1/suppliers",
                    "/api/v1/purchases?branchId=" + t2.getBranchId(),
                    "/api/v1/approvals?branchId=" + t2.getBranchId(),
                    "/api/v1/feedback?branchId=" + t2.getBranchId(),
                    "/api/v1/cash-shifts?branchId=" + t2.getBranchId(),
                    "/api/v1/business/audit-logs?branchId=" + t2.getBranchId()
            }) {
                mockMvc.perform(get(mgrUrl)
                                .header("Authorization", "Bearer " + mgrToken))
                        .andExpect(status().isOk());
            }
        } finally {
            mongoTemplate.getDb().drop();
        }
    }
}
