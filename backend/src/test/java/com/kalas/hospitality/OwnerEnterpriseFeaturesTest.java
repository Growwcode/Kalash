package com.kalas.hospitality;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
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

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest
@AutoConfigureMockMvc
class OwnerEnterpriseFeaturesTest {

    private static final String TEST_DB = "kalas_owner_features_test_" + System.currentTimeMillis();

    @DynamicPropertySource
    static void mongoProps(DynamicPropertyRegistry registry) {
        registry.add("spring.data.mongodb.uri", () -> "mongodb://localhost:27017/" + TEST_DB);
        registry.add("app.seed.enabled", () -> "true");
    }

    @Autowired MockMvc mockMvc;
    @Autowired ObjectMapper objectMapper;
    @Autowired MenuItemRepository menuItemRepo;
    @Autowired MongoTemplate mongoTemplate;

    private JsonNode login(String email) throws Exception {
        MvcResult res = mockMvc.perform(post("/api/v1/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"email\":\"%s\",\"password\":\"Password123!\"}".formatted(email)))
                .andExpect(status().isOk())
                .andReturn();
        return objectMapper.readTree(res.getResponse().getContentAsString()).path("data");
    }

    @Test
    void verifiesCouponsCampaignsAttendanceTransfersZReportGstr1AndPrinters() throws Exception {
        try {
            JsonNode auth = login("owner@saffron.io");
            String token = auth.path("accessToken").asText();
            String tenantId = auth.path("user").path("activeTenantId").asText();
            String branchInd = auth.path("user").path("activeBranchId").asText();

            // 1. Dynamic Promo Coupons + Customer Cart Quote
            MvcResult couponsList = mockMvc.perform(get("/api/v1/business/coupons")
                            .header("Authorization", "Bearer " + token))
                    .andExpect(status().isOk())
                    .andReturn();
            assertTrue(objectMapper.readTree(couponsList.getResponse().getContentAsString()).path("data").size() >= 2);

            MvcResult createdCoupon = mockMvc.perform(post("/api/v1/business/coupons")
                            .header("Authorization", "Bearer " + token)
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("""
                                    {
                                      "code": "FESTIVAL20",
                                      "title": "Festival 20% Off",
                                      "discountType": "PERCENT",
                                      "percentOff": 20,
                                      "minOrderMinor": 10000,
                                      "active": true
                                    }
                                    """))
                    .andExpect(status().isOk())
                    .andReturn();
            String couponId = objectMapper.readTree(createdCoupon.getResponse().getContentAsString())
                    .path("data").path("id").asText();

            var dish = menuItemRepo.findAll().stream()
                    .filter(i -> tenantId.equals(i.getTenantId()) && i.isAvailable())
                    .findFirst().orElseThrow();
            MvcResult quoteRes = mockMvc.perform(post("/api/v1/customer/cart/quote")
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("""
                                    {
                                      "tenantId": "%s",
                                      "branchId": "%s",
                                      "orderType": "TAKEAWAY",
                                      "couponCode": "FESTIVAL20",
                                      "items": [{"menuItemId": "%s", "modifierIds": [], "quantity": 2}]
                                    }
                                    """.formatted(tenantId, branchInd, dish.getId())))
                    .andExpect(status().isOk())
                    .andReturn();
            long discMinor = objectMapper.readTree(quoteRes.getResponse().getContentAsString())
                    .path("data").path("discountMinor").asLong();
            assertTrue(discMinor > 0);

            // Pause coupon and verify quote rejects paused coupon
            mockMvc.perform(patch("/api/v1/business/coupons/" + couponId)
                            .header("Authorization", "Bearer " + token)
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("{\"code\":\"FESTIVAL20\",\"discountType\":\"PERCENT\",\"percentOff\":20,\"active\":false}"))
                    .andExpect(status().isOk());

            mockMvc.perform(post("/api/v1/customer/cart/quote")
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("""
                                    {
                                      "tenantId": "%s",
                                      "branchId": "%s",
                                      "orderType": "TAKEAWAY",
                                      "couponCode": "FESTIVAL20",
                                      "items": [{"menuItemId": "%s", "modifierIds": [], "quantity": 2}]
                                    }
                                    """.formatted(tenantId, branchInd, dish.getId())))
                    .andExpect(status().isBadRequest());

            // 2. Guest Campaign Broadcast
            MvcResult campRes = mockMvc.perform(post("/api/v1/business/campaigns")
                            .header("Authorization", "Bearer " + token)
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("""
                                    {
                                      "title": "Weekend Thali Special",
                                      "channel": "WHATSAPP",
                                      "targetTier": "ALL",
                                      "couponCode": "WELCOME10",
                                      "message": "Enjoy 10% off your weekend dinner!"
                                    }
                                    """))
                    .andExpect(status().isOk())
                    .andReturn();
            assertEquals("WHATSAPP", objectMapper.readTree(campRes.getResponse().getContentAsString()).path("data").path("channel").asText());

            // 3. Staff Shift Clock-In & Clock-Out
            MvcResult staffListRes = mockMvc.perform(get("/api/v1/staff?branchId=" + branchInd)
                            .header("Authorization", "Bearer " + token))
                    .andExpect(status().isOk())
                    .andReturn();
            String memId = objectMapper.readTree(staffListRes.getResponse().getContentAsString())
                    .path("data").get(0).path("id").asText();

            mockMvc.perform(post("/api/v1/staff/" + memId + "/clock")
                            .header("Authorization", "Bearer " + token)
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("{\"action\":\"CLOCK_IN\",\"branchId\":\"%s\",\"shiftLabel\":\"MORNING\"}".formatted(branchInd)))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.data.status").value("CLOCKED_IN"));

            mockMvc.perform(post("/api/v1/staff/" + memId + "/clock")
                            .header("Authorization", "Bearer " + token)
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("{\"action\":\"CLOCK_OUT\",\"branchId\":\"%s\"}".formatted(branchInd)))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.data.status").value("CLOCKED_OUT"));

            // 4. Inter-Branch Stock Transfer & Batch/Expiry Update
            MvcResult branchesRes = mockMvc.perform(get("/api/v1/branches")
                            .header("Authorization", "Bearer " + token))
                    .andExpect(status().isOk())
                    .andReturn();
            JsonNode branches = objectMapper.readTree(branchesRes.getResponse().getContentAsString()).path("data");
            assertTrue(branches.size() >= 2);
            String targetBranchId = branches.get(1).path("id").asText();

            MvcResult invRes = mockMvc.perform(get("/api/v1/inventory/summary?branchId=" + branchInd)
                            .header("Authorization", "Bearer " + token))
                    .andExpect(status().isOk())
                    .andReturn();
            JsonNode srcIng = objectMapper.readTree(invRes.getResponse().getContentAsString()).path("data").get(0);
            String srcIngId = srcIng.path("id").asText();
            double origQty = srcIng.path("currentQuantity").asDouble();

            mockMvc.perform(post("/api/v1/inventory/transfers")
                            .header("Authorization", "Bearer " + token)
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("""
                                    {"sourceBranchId":"%s","targetBranchId":"%s","ingredientId":"%s","quantity":1.0,"notes":"Evening prep share"}
                                    """.formatted(branchInd, targetBranchId, srcIngId)))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.data.source.currentQuantity").value(origQty - 1.0));

            // 5. Daily Z-Report Close & GSTR-1 Slabs
            mockMvc.perform(get("/api/v1/reports/z-report?branchId=" + branchInd)
                            .header("Authorization", "Bearer " + token))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.data.businessDate").isNotEmpty());

            mockMvc.perform(post("/api/v1/reports/z-report/close?branchId=" + branchInd)
                            .header("Authorization", "Bearer " + token)
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("{\"notes\":\"Verified day close\"}"))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.data.closedByEmail").value("owner@saffron.io"));

            mockMvc.perform(get("/api/v1/reports/gstr1?branchId=" + branchInd)
                            .header("Authorization", "Bearer " + token))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.data.slabs").isArray());

            // 6. Thermal Printers & Aggregator Settings Persistence
            mockMvc.perform(patch("/api/v1/business/settings")
                            .header("Authorization", "Bearer " + token)
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("""
                                    {
                                      "printerRoutes": [
                                        {"stationCode":"BILLING_DESK","printerName":"Front Epson","printerIp":"192.168.1.50","paperWidth":"80mm","autoPrint":true,"enabled":true}
                                      ],
                                      "aggregators": {"swiggyEnabled":true,"zomatoEnabled":true,"ondcEnabled":false,"aggregatorMarkupPercent":18,"autoAcceptOrders":true}
                                    }
                                    """))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.data.aggregators.swiggyEnabled").value(true))
                    .andExpect(jsonPath("$.data.printerRoutes[0].printerIp").value("192.168.1.50"));
        } finally {
            mongoTemplate.getDb().drop();
        }
    }
}
