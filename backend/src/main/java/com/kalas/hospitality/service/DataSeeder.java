package com.kalas.hospitality.service;

import com.kalas.hospitality.domain.*;
import com.kalas.hospitality.repository.*;
import com.kalas.hospitality.security.PermissionCatalog;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.CommandLineRunner;
import org.springframework.boot.SpringApplication;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;

import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

@Component
public class DataSeeder implements CommandLineRunner {
    private static final Logger log = LoggerFactory.getLogger(DataSeeder.class);

    private final boolean seedEnabled;
    private final boolean seedOnlyAndExit;
    private final ConfigurableApplicationContext appContext;
    private final UserAccountRepository userRepo;
    private final MembershipRepository membershipRepo;
    private final TenantRepository tenantRepo;
    private final SubscriptionPlanRepository planRepo;
    private final SubscriptionRepository subscriptionRepo;
    private final PlatformInvoiceRepository platformInvoiceRepo;
    private final FeatureFlagRepository flagRepo;
    private final SupportTicketRepository ticketRepo;
    private final AnnouncementRepository announcementRepo;
    private final HotelSettingsRepository hotelRepo;
    private final BranchRepository branchRepo;
    private final MenuCategoryRepository categoryRepo;
    private final MenuItemRepository menuItemRepo;
    private final FloorSectionRepository sectionRepo;
    private final DiningTableRepository tableRepo;
    private final KitchenStationRepository stationRepo;
    private final IngredientRepository ingredientRepo;
    private final RecipeRepository recipeRepo;
    private final SupplierRepository supplierRepo;
    private final PurchaseOrderRepository poRepo;
    private final ExpenseRepository expenseRepo;
    private final OrderRepository orderRepo;
    private final KitchenTicketRepository kdsRepo;
    private final CashShiftRepository shiftRepo;
    private final CustomerProfileRepository customerRepo;
    private final FeedbackRecordRepository feedbackRepo;
    private final ApprovalRequestRepository approvalRepo;
    private final InvoiceRepository invoiceRepo;
    private final PaymentRepository paymentRepo;
    private final StockMovementRepository stockMovementRepo;
    private final AuditLogRepository auditLogRepo;
    private final SyncCursorRepository syncCursorRepo;
    private final PasswordEncoder passwordEncoder;
    private final ShowcaseDataSeeder showcaseDataSeeder;

    public DataSeeder(
            @Value("${app.seed.enabled:true}") boolean seedEnabled,
            @Value("${app.seed-only-and-exit:false}") boolean seedOnlyAndExit,
            ConfigurableApplicationContext appContext,
            UserAccountRepository userRepo,
            MembershipRepository membershipRepo,
            TenantRepository tenantRepo,
            SubscriptionPlanRepository planRepo,
            SubscriptionRepository subscriptionRepo,
            PlatformInvoiceRepository platformInvoiceRepo,
            FeatureFlagRepository flagRepo,
            SupportTicketRepository ticketRepo,
            AnnouncementRepository announcementRepo,
            HotelSettingsRepository hotelRepo,
            BranchRepository branchRepo,
            MenuCategoryRepository categoryRepo,
            MenuItemRepository menuItemRepo,
            FloorSectionRepository sectionRepo,
            DiningTableRepository tableRepo,
            KitchenStationRepository stationRepo,
            IngredientRepository ingredientRepo,
            RecipeRepository recipeRepo,
            SupplierRepository supplierRepo,
            PurchaseOrderRepository poRepo,
            ExpenseRepository expenseRepo,
            OrderRepository orderRepo,
            KitchenTicketRepository kdsRepo,
            CashShiftRepository shiftRepo,
            CustomerProfileRepository customerRepo,
            FeedbackRecordRepository feedbackRepo,
            ApprovalRequestRepository approvalRepo,
            InvoiceRepository invoiceRepo,
            PaymentRepository paymentRepo,
            StockMovementRepository stockMovementRepo,
            AuditLogRepository auditLogRepo,
            SyncCursorRepository syncCursorRepo,
            PasswordEncoder passwordEncoder,
            ShowcaseDataSeeder showcaseDataSeeder) {
        this.seedEnabled = seedEnabled;
        this.seedOnlyAndExit = seedOnlyAndExit;
        this.appContext = appContext;
        this.userRepo = userRepo;
        this.membershipRepo = membershipRepo;
        this.tenantRepo = tenantRepo;
        this.planRepo = planRepo;
        this.subscriptionRepo = subscriptionRepo;
        this.platformInvoiceRepo = platformInvoiceRepo;
        this.flagRepo = flagRepo;
        this.ticketRepo = ticketRepo;
        this.announcementRepo = announcementRepo;
        this.hotelRepo = hotelRepo;
        this.branchRepo = branchRepo;
        this.categoryRepo = categoryRepo;
        this.menuItemRepo = menuItemRepo;
        this.sectionRepo = sectionRepo;
        this.tableRepo = tableRepo;
        this.stationRepo = stationRepo;
        this.ingredientRepo = ingredientRepo;
        this.recipeRepo = recipeRepo;
        this.supplierRepo = supplierRepo;
        this.poRepo = poRepo;
        this.expenseRepo = expenseRepo;
        this.orderRepo = orderRepo;
        this.kdsRepo = kdsRepo;
        this.shiftRepo = shiftRepo;
        this.customerRepo = customerRepo;
        this.feedbackRepo = feedbackRepo;
        this.approvalRepo = approvalRepo;
        this.invoiceRepo = invoiceRepo;
        this.paymentRepo = paymentRepo;
        this.stockMovementRepo = stockMovementRepo;
        this.auditLogRepo = auditLogRepo;
        this.syncCursorRepo = syncCursorRepo;
        this.passwordEncoder = passwordEncoder;
        this.showcaseDataSeeder = showcaseDataSeeder;
    }

    private static String id(String key) {
        return UUID.nameUUIDFromBytes(("kalas-seed:" + key).getBytes(StandardCharsets.UTF_8)).toString();
    }

    @Override
    public void run(String... args) {
        if (!seedEnabled) {
            return;
        }
        if (userRepo.count() == 0) {
            seedInitialDataset();
        }
        syncRoleDefaultPermissions();
        ensureExtraDemoKots();
        ensureFullOperationalSeed();
        ensureMenuItemImages();
        showcaseDataSeeder.seedIfNeeded();
        log.info(
                "DATABASE_SEED_READY tenants={} branches={} users={} menuItems={} orders={} kitchenTickets={} invoices={} payments={} expenses={} stockMovements={} auditLogs={}",
                tenantRepo.count(), branchRepo.count(), userRepo.count(), menuItemRepo.count(),
                orderRepo.count(), kdsRepo.count(), invoiceRepo.count(), paymentRepo.count(),
                expenseRepo.count(), stockMovementRepo.count(), auditLogRepo.count()
        );
        if (seedOnlyAndExit) {
            int code = SpringApplication.exit(appContext, () -> 0);
            System.exit(code);
        }
    }

    private void seedInitialDataset() {
        String defaultHash = passwordEncoder.encode("Password123!");

        // 1. Subscription Plans
        SubscriptionPlan starter = new SubscriptionPlan();
        starter.setId(id("plan-starter"));
        starter.setCode("STARTER");
        starter.setName("Starter Dining");
        starter.setMonthlyPriceMinor(299900);
        starter.setAnnualPriceMinor(2999000);
        starter.setTrialDays(14);
        starter.setMaxBranches(1);
        starter.setMaxUsers(12);
        starter.setMaxDevices(4);
        starter.setMaxStorageMb(2048);
        starter.setEntitlements(List.of("POS_BILLING", "KITCHEN_DISPLAY", "BASIC_REPORTS"));
        planRepo.save(starter);

        SubscriptionPlan growth = new SubscriptionPlan();
        growth.setId(id("plan-growth"));
        growth.setCode("GROWTH");
        growth.setName("Growth Multi-Branch");
        growth.setMonthlyPriceMinor(799900);
        growth.setAnnualPriceMinor(7999000);
        growth.setTrialDays(14);
        growth.setMaxBranches(5);
        growth.setMaxUsers(60);
        growth.setMaxDevices(20);
        growth.setMaxStorageMb(10240);
        growth.setEntitlements(List.of("POS_BILLING", "KITCHEN_DISPLAY", "EDGE_OFFLINE_SYNC", "INVENTORY_RECIPES", "CUSTOMER_PORTAL", "LOYALTY"));
        planRepo.save(growth);

        SubscriptionPlan enterprise = new SubscriptionPlan();
        enterprise.setId(id("plan-enterprise"));
        enterprise.setCode("ENTERPRISE");
        enterprise.setName("Enterprise Hospitality");
        enterprise.setMonthlyPriceMinor(1999900);
        enterprise.setAnnualPriceMinor(19999000);
        enterprise.setTrialDays(30);
        enterprise.setMaxBranches(50);
        enterprise.setMaxUsers(500);
        enterprise.setMaxDevices(200);
        enterprise.setMaxStorageMb(102400);
        enterprise.setEntitlements(List.of("POS_BILLING", "KITCHEN_DISPLAY", "EDGE_OFFLINE_SYNC", "INVENTORY_RECIPES", "CUSTOMER_PORTAL", "LOYALTY", "CUSTOM_ANALYTICS", "SLA_SUPPORT"));
        planRepo.save(enterprise);

        // 2. Tenants
        Tenant saffron = new Tenant();
        saffron.setId(id("tenant-saffron"));
        saffron.setName("Saffron Heritage Hospitality");
        saffron.setSlug("saffron-heritage");
        saffron.setCategory("FINE_DINING");
        saffron.setRegion("IN-SOUTH");
        saffron.setStatus("ACTIVE");
        saffron.setOwnerName("Aarav Mehta");
        saffron.setOwnerEmail("owner@saffron.io");
        saffron.setPlanId(growth.getId());
        saffron.setBranchCount(2);
        saffron.setDeviceCount(8);
        tenantRepo.save(saffron);

        Tenant coastal = new Tenant();
        coastal.setId(id("tenant-coastal"));
        coastal.setName("Coastal Spice Kitchen");
        coastal.setSlug("coastal-spice");
        coastal.setCategory("CASUAL_DINING");
        coastal.setRegion("IN-SOUTH");
        coastal.setStatus("TRIAL");
        coastal.setOwnerName("Kavya Nair");
        coastal.setOwnerEmail("owner@coastal.io");
        coastal.setPlanId(starter.getId());
        coastal.setBranchCount(1);
        coastal.setDeviceCount(3);
        tenantRepo.save(coastal);

        // 3. Subscriptions & Platform Invoices
        Subscription sub1 = new Subscription();
        sub1.setId(id("sub-saffron"));
        sub1.setTenantId(saffron.getId());
        sub1.setPlanId(growth.getId());
        sub1.setStatus("ACTIVE");
        sub1.setBillingInterval("MONTHLY");
        sub1.setCurrentPeriodStart(Instant.now().minus(18, ChronoUnit.DAYS));
        sub1.setCurrentPeriodEnd(Instant.now().plus(12, ChronoUnit.DAYS));
        sub1.setAmountMinor(growth.getMonthlyPriceMinor());
        subscriptionRepo.save(sub1);

        Subscription sub2 = new Subscription();
        sub2.setId(id("sub-coastal"));
        sub2.setTenantId(coastal.getId());
        sub2.setPlanId(starter.getId());
        sub2.setStatus("TRIAL");
        sub2.setBillingInterval("MONTHLY");
        sub2.setCurrentPeriodStart(Instant.now().minus(5, ChronoUnit.DAYS));
        sub2.setCurrentPeriodEnd(Instant.now().plus(9, ChronoUnit.DAYS));
        sub2.setAmountMinor(starter.getMonthlyPriceMinor());
        subscriptionRepo.save(sub2);

        PlatformInvoice pInv1 = new PlatformInvoice();
        pInv1.setId(id("pinv-1"));
        pInv1.setTenantId(saffron.getId());
        pInv1.setInvoiceNumber("PLAT-2026-0001");
        pInv1.setAmountMinor(growth.getMonthlyPriceMinor());
        pInv1.setStatus("PAID");
        pInv1.setGatewayReference("rzp_live_9821001");
        pInv1.setIssuedAt(Instant.now().minus(18, ChronoUnit.DAYS));
        pInv1.setPaidAt(Instant.now().minus(18, ChronoUnit.DAYS));
        platformInvoiceRepo.save(pInv1);

        // 4. Feature Flags, Support Tickets & Announcements
        flagRepo.saveAll(List.of(
                createFlag("flag-1", "edge_offline_sync", "Local Edge Offline Sync", "Allows branch LAN edge node synchronization", true, false, List.of("GROWTH", "ENTERPRISE"), 100),
                createFlag("flag-2", "customer_online_ordering", "Customer Online Ordering", "Enables public restaurant ordering & guest checkout", true, false, List.of("GROWTH", "ENTERPRISE"), 100),
                createFlag("flag-3", "loyalty_points_redemption", "Loyalty Points Redemption", "Allows guests to redeem points at checkout", true, false, List.of("GROWTH", "ENTERPRISE"), 50),
                createFlag("flag-4", "split_bill_by_item", "Split Bill by Item", "Enables Cashier POS per-item bill splitting", true, false, List.of("STARTER", "GROWTH", "ENTERPRISE"), 100)
        ));

        SupportTicket st1 = new SupportTicket();
        st1.setId(id("ticket-1"));
        st1.setTenantId(saffron.getId());
        st1.setSubject("Thermal printer LAN pairing on Indiranagar Bar counter");
        st1.setDescription("Need assistance checking ESC/POS port 9100 fallback configuration.");
        st1.setPriority("HIGH");
        st1.setStatus("IN_PROGRESS");
        st1.setAssignedTo("support@kalas.io");
        st1.setSupportConsentGranted(true);
        st1.setSupportConsentExpiresAt(Instant.now().plus(2, ChronoUnit.HOURS));
        ticketRepo.save(st1);

        Announcement ann1 = new Announcement();
        ann1.setId(id("ann-1"));
        ann1.setTitle("Q4 Tax & GST Invoice Numbering Update");
        ann1.setMessage("All branches must configure sequential fiscal year invoice prefixes before April rollover.");
        ann1.setSeverity("INFO");
        ann1.setTargetAudience("ALL_TENANTS");
        ann1.setPublishedBy("superadmin@kalas.io");
        announcementRepo.save(ann1);

        // 5. Platform & Tenant Users + Memberships
        UserAccount superAdmin = createUser("user-superadmin", "superadmin@kalas.io", "Vikramaditya Rao", "+91-9800000001", defaultHash, true, true);
        createMembership("mem-superadmin", superAdmin.getId(), null, List.of(), null, PermissionCatalog.PLATFORM_OWNER, 100, 100_000_000);

        UserAccount platformSupport = createUser("user-support", "support@kalas.io", "Neha Kulkarni", "+91-9800000002", defaultHash, true, false);
        createMembership("mem-support", platformSupport.getId(), null, List.of(), null, PermissionCatalog.PLATFORM_SUPPORT, 0, 0);

        // Tenant 1 Branches
        Branch bInd = createBranch("branch-ind", saffron.getId(), "IND", "Indiranagar Flagship", "100 Feet Road, Indiranagar, Bengaluru", "+91-80-41120001", List.of("MAIN_KITCHEN", "TANDOOR", "BEVERAGES", "DESSERTS"));
        Branch bKor = createBranch("branch-kor", saffron.getId(), "KOR", "Koramangala Bistro", "80 Feet Road, Koramangala, Bengaluru", "+91-80-41120002", List.of("MAIN_KITCHEN", "BEVERAGES"));

        // Tenant 2 Branch
        Branch bMar = createBranch("branch-mar", coastal.getId(), "MAR", "Marina Bay Kitchen", "Beach Road, Chennai", "+91-44-28110001", List.of("MAIN_KITCHEN", "BEVERAGES"));

        HotelSettings hs1 = new HotelSettings();
        hs1.setId(id("settings-saffron"));
        hs1.setTenantId(saffron.getId());
        hs1.setBusinessName("Saffron Heritage Hospitality");
        hs1.setLegalName("Saffron Heritage Foods Pvt. Ltd.");
        hs1.setTaxId("29AABCS1429B1Z5");
        hs1.setReceiptHeader("SAFFRON HERITAGE HOSPITALITY");
        hs1.setReceiptFooter("Thank you for dining with us! GSTIN: 29AABCS1429B1Z5");
        hs1.setInvoicePrefix("SAFF");
        hotelRepo.save(hs1);

        HotelSettings hs2 = new HotelSettings();
        hs2.setId(id("settings-coastal"));
        hs2.setTenantId(coastal.getId());
        hs2.setBusinessName("Coastal Spice Kitchen");
        hs2.setLegalName("Coastal Spice LLP");
        hs2.setTaxId("33AABCC9911K1Z2");
        hs2.setReceiptHeader("COASTAL SPICE KITCHEN");
        hs2.setReceiptFooter("Visit again soon!");
        hs2.setInvoicePrefix("CSK");
        hotelRepo.save(hs2);

        // Tenant 1 Users
        UserAccount owner1 = createUser("user-owner1", "owner@saffron.io", "Aarav Mehta", "+91-9810000001", defaultHash, false, false);
        createMembership("mem-owner1", owner1.getId(), saffron.getId(), List.of(bInd.getId(), bKor.getId()), bInd.getId(), PermissionCatalog.HOTEL_ADMIN, 100, 10_000_000);

        UserAccount manager1 = createUser("user-manager1", "manager@saffron.io", "Rohan Deshmukh", "+91-9810000002", defaultHash, false, false);
        createMembership("mem-manager1", manager1.getId(), saffron.getId(), List.of(bInd.getId()), bInd.getId(), PermissionCatalog.HOTEL_MANAGER, 20, 250_000);

        UserAccount cashier1 = createUser("user-cashier1", "cashier@saffron.io", "Priya Sharma", "+91-9810000003", defaultHash, false, false);
        createMembership("mem-cashier1", cashier1.getId(), saffron.getId(), List.of(bInd.getId()), bInd.getId(), PermissionCatalog.CASHIER, 10, 0);

        UserAccount waiter1 = createUser("user-waiter1", "waiter@saffron.io", "Arjun Verma", "+91-9810000004", defaultHash, false, false);
        createMembership("mem-waiter1", waiter1.getId(), saffron.getId(), List.of(bInd.getId()), bInd.getId(), PermissionCatalog.WAITER, 0, 0);

        UserAccount kitchen1 = createUser("user-kitchen1", "kitchen@saffron.io", "Chef Kabir Singh", "+91-9810000005", defaultHash, false, false);
        createMembership("mem-kitchen1", kitchen1.getId(), saffron.getId(), List.of(bInd.getId()), bInd.getId(), PermissionCatalog.KITCHEN_STAFF, 0, 0);

        UserAccount customer1 = createUser("user-customer1", "customer@saffron.io", "Ananya Iyer", "+91-9810000006", defaultHash, false, false);
        createMembership("mem-customer1", customer1.getId(), saffron.getId(), List.of(bInd.getId(), bKor.getId()), bInd.getId(), PermissionCatalog.CUSTOMER, 0, 0);

        // Tenant 2 Owner (for cross-tenant isolation testing!)
        UserAccount owner2 = createUser("user-owner2", "owner@coastal.io", "Kavya Nair", "+91-9820000001", defaultHash, false, false);
        createMembership("mem-owner2", owner2.getId(), coastal.getId(), List.of(bMar.getId()), bMar.getId(), PermissionCatalog.HOTEL_ADMIN, 100, 10_000_000);

        // 6. Kitchen Stations
        for (String st : bInd.getKitchenStations()) {
            KitchenStation ks = new KitchenStation();
            ks.setId(id("station-ind-" + st));
            ks.setTenantId(saffron.getId());
            ks.setBranchId(bInd.getId());
            ks.setCode(st);
            ks.setName(st.replace('_', ' '));
            ks.setTargetPrepMinutes("BEVERAGES".equals(st) ? 6 : ("TANDOOR".equals(st) ? 14 : 16));
            stationRepo.save(ks);
        }

        // 7. Floor Sections & Tables (Indiranagar)
        FloorSection secMain = createSection("sec-main", saffron.getId(), bInd.getId(), "Ground Floor", waiter1.getId(), waiter1.getFullName());
        FloorSection secPatio = createSection("sec-patio", saffron.getId(), bInd.getId(), "Garden Courtyard", waiter1.getId(), waiter1.getFullName());
        FloorSection secHall = createSection("sec-hall", saffron.getId(), bInd.getId(), "Party Hall", waiter1.getId(), waiter1.getFullName());

        DiningTable t1 = createTable("tbl-1", saffron.getId(), bInd.getId(), secMain, "T1", 4, "OCCUPIED", waiter1);
        DiningTable t2 = createTable("tbl-2", saffron.getId(), bInd.getId(), secMain, "T2", 2, "AVAILABLE", waiter1);
        DiningTable t3 = createTable("tbl-3", saffron.getId(), bInd.getId(), secMain, "T3", 6, "AVAILABLE", waiter1);
        createTable("tbl-4b", saffron.getId(), bInd.getId(), secMain, "4", 4, "AVAILABLE", waiter1);
        createTable("tbl-5b", saffron.getId(), bInd.getId(), secMain, "5", 4, "AVAILABLE", waiter1);
        DiningTable t4 = createTable("tbl-4", saffron.getId(), bInd.getId(), secPatio, "P1", 4, "RESERVED", waiter1);
        t4.setReservationName("Sharma Family");
        t4.setReservationPhone("+91-9811122334");
        t4.setReservationTime("20:00");
        tableRepo.save(t4);
        DiningTable t5 = createTable("tbl-5", saffron.getId(), bInd.getId(), secPatio, "P2", 4, "AVAILABLE", waiter1);
        createTable("tbl-hall1", saffron.getId(), bInd.getId(), secHall, "Hall 1", 12, "AVAILABLE", null);
        FloorSection secKor = createSection("sec-kor", saffron.getId(), bKor.getId(), "Ground Floor", null, null);
        createTable("tbl-6", saffron.getId(), bKor.getId(), secKor, "K1", 4, "AVAILABLE", null);

        // 8. Menu Categories & Items (Saffron Heritage)
        MenuCategory catStarters = createCategory("cat-starters", saffron.getId(), "Tandoor & Starters", 1);
        MenuCategory catMains = createCategory("cat-mains", saffron.getId(), "Signature Curries & Biryani", 2);
        MenuCategory catPizza = createCategory("cat-pizza", saffron.getId(), "Pizza & Flatbreads", 3);
        MenuCategory catBreads = createCategory("cat-breads", saffron.getId(), "Artisanal Breads", 4);
        MenuCategory catBeverages = createCategory("cat-beverages", saffron.getId(), "Craft Beverages", 5);
        MenuCategory catDesserts = createCategory("cat-desserts", saffron.getId(), "Desserts", 6);

        MenuItem mPaneer = createMenuItem("item-paneer", saffron.getId(), catStarters.getId(), "Smoked Paneer Tikka",
                "Char-grilled cottage cheese marinated in Kashmiri chili and hung curd", 34000, "TANDOOR", true, "VEG", "PT1", true, 14,
                List.of(new MenuItem.MenuVariant("v-reg", "Regular (6 pcs)", 0), new MenuItem.MenuVariant("v-platter", "Platter (10 pcs)", 18000)),
                List.of(new MenuItem.MenuModifier("mod-mint", "Extra Mint Chutney", 2500, true), new MenuItem.MenuModifier("mod-cheese", "Malai Glaze", 4500, true)),
                List.of(),
                seededDishImage("paneer-tikka"));

        MenuItem mMurgh = createMenuItem("item-murgh", saffron.getId(), catStarters.getId(), "Tandoori Murgh Malai",
                "Creamy cardamom-infused chicken skewers roasted over charcoal", 42000, "TANDOOR", false, "NON_VEG", "TM1", true, 16,
                List.of(new MenuItem.MenuVariant("v-half", "Half", 0), new MenuItem.MenuVariant("v-full", "Full", 32000)),
                List.of(new MenuItem.MenuModifier("mod-mint", "Extra Mint Chutney", 2500, true)),
                List.of(),
                seededDishImage("tandoori-chicken"));

        createMenuItem("item-omelette", saffron.getId(), catStarters.getId(), "Masala Omelette (3 Eggs)",
                "Fluffy spiced three-egg omelette with green chili and coriander", 15000, "MAIN_KITCHEN", false, "EGG", "OM3", false, 8,
                List.of(), List.of(), List.of(),
                seededDishImage("masala-omelette"));

        MenuItem mDal = createMenuItem("item-dal", saffron.getId(), catMains.getId(), "24-Hour Dal Makhani",
                "Slow-simmered black lentils finished with white butter and cream", 38000, "MAIN_KITCHEN", true, "VEG", "DM1", true, 12,
                List.of(), List.of(new MenuItem.MenuModifier("mod-butter", "Extra White Butter", 3500, true)), List.of(),
                seededDishImage("dal-makhani"));

        MenuItem mBiryani = createMenuItem("item-biryani", saffron.getId(), catMains.getId(), "Awadhi Dum Biryani",
                "Fragrant aged basmati cooked on dum with saffron and whole spices", 46000, "MAIN_KITCHEN", false, "NON_VEG", "AB1", true, 18,
                List.of(new MenuItem.MenuVariant("v-veg", "Subz Vegetable", -6000), new MenuItem.MenuVariant("v-chicken", "Chicken", 0), new MenuItem.MenuVariant("v-mutton", "Gosht Mutton", 14000)),
                List.of(new MenuItem.MenuModifier("mod-raita", "Burani Raita", 4000, true)),
                List.of(),
                seededDishImage("dum-biryani"));

        createMenuItem("item-pizza-mfh", saffron.getId(), catPizza.getId(), "Mexican Farm House",
                "Hand-tossed stone-baked pizza with peppers, olives, jalapenos and mozzarella", 22000, "MAIN_KITCHEN", true, "VEG", "MFH", true, 15,
                List.of(
                        new MenuItem.MenuVariant("v-sm", "Small", 0),
                        new MenuItem.MenuVariant("v-md", "Medium", 19000),
                        new MenuItem.MenuVariant("v-lg", "Large", 42900),
                        new MenuItem.MenuVariant("v-xl", "Extra Large", 52900)
                ),
                List.of(),
                List.of(
                        new MenuItem.AddonGroup("grp-crust", "Pizza Addons", 0, 5, List.of(
                                new MenuItem.AddonOption("opt-ech", "Extra Cheese", 3000, Map.of("v-md", 5000L, "v-lg", 7000L, "v-xl", 9000L), true),
                                new MenuItem.AddonOption("opt-thin", "Thin Crust", 2000, Map.of(), true),
                                new MenuItem.AddonOption("opt-pan", "Pan Base", 2000, Map.of(), true),
                                new MenuItem.AddonOption("opt-cb", "Cheese Burst", 6000, Map.of("v-md", 12000L, "v-lg", 15000L, "v-xl", 18000L), true)
                        )),
                        new MenuItem.AddonGroup("grp-top4", "Choose Your Pizza Choices (Max 4)", 0, 4, List.of(
                                new MenuItem.AddonOption("opt-on", "Onion", 0, Map.of(), true),
                                new MenuItem.AddonOption("opt-tom", "Tomato", 0, Map.of(), true),
                                new MenuItem.AddonOption("opt-cap", "Capsicum", 0, Map.of(), true),
                                new MenuItem.AddonOption("opt-msh", "Mushroom", 0, Map.of(), true),
                                new MenuItem.AddonOption("opt-jal", "Jalapeno", 0, Map.of(), true),
                                new MenuItem.AddonOption("opt-pap", "Red Paprika", 0, Map.of(), true)
                        ))
                ),
                seededDishImage("farmhouse-pizza"));

        MenuItem mNaan = createMenuItem("item-naan", saffron.getId(), catBreads.getId(), "Truffle Garlic Naan",
                "Hand-stretched tandoor flatbread brushed with roasted garlic butter", 11000, "TANDOOR", true, "VEG", "TGN", true, 6,
                List.of(), List.of(), List.of(),
                seededDishImage("garlic-naan"));

        MenuItem mLassi = createMenuItem("item-lassi", saffron.getId(), catBeverages.getId(), "Saffron Pistachio Lassi",
                "Chilled churned yogurt topped with Kashmiri saffron strands", 16000, "BEVERAGES", true, "VEG", "SPL", true, 5,
                List.of(), List.of(new MenuItem.MenuModifier("mod-less-sugar", "Less Sugar", 0, true)), List.of(),
                seededDishImage("pistachio-lassi"));

        MenuItem mCola = createMenuItem("item-fizz", saffron.getId(), catBeverages.getId(), "Kokum & Mint Cooler",
                "Sparkling coastal kokum cooler with fresh crushed mint", 14000, "BEVERAGES", true, "VEG", "KMC", false, 4,
                List.of(), List.of(), List.of(),
                seededDishImage("mint-cooler"));

        MenuItem mJamun = createMenuItem("item-jamun", saffron.getId(), catDesserts.getId(), "Warm Gulab Jamun Tart",
                "Caramelized khoya dumplings served with vanilla bean rabri", 22000, "DESSERTS", true, "VEG", "GJT", true, 8,
                List.of(), List.of(new MenuItem.MenuModifier("mod-icecream", "Vanilla Scoop", 5500, true)), List.of(),
                seededDishImage("gulab-jamun"));

        // Coastal Spice Menu Item (for tenant isolation & public discovery!)
        MenuCategory catCoastal = createCategory("cat-coastal", coastal.getId(), "Coastal Specials", 1);
        createMenuItem("item-coastal-curry", coastal.getId(), catCoastal.getId(), "Malabar Prawn Curry",
                "Coconut milk & curry leaf simmered coastal tiger prawns", 48000, "MAIN_KITCHEN", false, "NON_VEG", "MPC", true, 16,
                List.of(), List.of(), List.of(),
                seededDishImage("prawn-curry"));

        // 9. Inventory, Recipes, Suppliers & Expenses
        Ingredient ingPaneer = createIngredient("ing-paneer", saffron.getId(), bInd.getId(), "Fresh Malai Paneer", "kg", 14.5, 5.0, 42000);
        Ingredient ingBasmati = createIngredient("ing-basmati", saffron.getId(), bInd.getId(), "Aged Basmati Rice", "kg", 38.0, 15.0, 14000);
        Ingredient ingSaffron = createIngredient("ing-saffron", saffron.getId(), bInd.getId(), "Kashmiri Saffron", "gm", 12.0, 20.0, 45000); // Low stock!
        Ingredient ingCream = createIngredient("ing-cream", saffron.getId(), bInd.getId(), "Dairy Cooking Cream", "ltr", 18.0, 6.0, 21000);

        Recipe recPaneer = new Recipe();
        recPaneer.setId(id("rec-paneer"));
        recPaneer.setTenantId(saffron.getId());
        recPaneer.setMenuItemId(mPaneer.getId());
        recPaneer.setMenuItemName(mPaneer.getName());
        recPaneer.setLines(List.of(new Recipe.RecipeLine(ingPaneer.getId(), ingPaneer.getName(), 0.25, "kg")));
        recipeRepo.save(recPaneer);

        Supplier sup1 = new Supplier();
        sup1.setId(id("sup-dairy"));
        sup1.setTenantId(saffron.getId());
        sup1.setName("Nandini Artisan Dairy & Produce");
        sup1.setContactName("Suresh Gowda");
        sup1.setPhone("+91-9845011223");
        sup1.setEmail("orders@nandinidairy.example");
        sup1.setCategories(List.of("Dairy", "Fresh Produce"));
        supplierRepo.save(sup1);

        PurchaseOrder po1 = new PurchaseOrder();
        po1.setId(id("po-1"));
        po1.setTenantId(saffron.getId());
        po1.setBranchId(bInd.getId());
        po1.setPoNumber("PO-2026-011");
        po1.setSupplierId(sup1.getId());
        po1.setSupplierName(sup1.getName());
        po1.setStatus("REQUESTED");
        PurchaseOrder.PurchaseItem poi = new PurchaseOrder.PurchaseItem();
        poi.setIngredientId(ingSaffron.getId());
        poi.setIngredientName(ingSaffron.getName());
        poi.setQuantity(25);
        poi.setUnit("gm");
        poi.setUnitCostMinor(45000);
        po1.setItems(List.of(poi));
        po1.setTotalCostMinor(1125000);
        po1.setRequestedBy(manager1.getEmailNormalized());
        poRepo.save(po1);

        Expense exp1 = new Expense();
        exp1.setId(id("exp-1"));
        exp1.setTenantId(saffron.getId());
        exp1.setBranchId(bInd.getId());
        exp1.setCategory("UTILITIES");
        exp1.setDescription("Kitchen LPG cylinder replenishment");
        exp1.setAmountMinor(840000);
        exp1.setRecordedBy(manager1.getEmailNormalized());
        expenseRepo.save(exp1);

        // 10. Active Sample Order + Kitchen Ticket + Open Cash Shift + Customer Profile + Feedback
        Order sampleOrder = new Order();
        sampleOrder.setId(id("order-1"));
        sampleOrder.setTenantId(saffron.getId());
        sampleOrder.setBranchId(bInd.getId());
        sampleOrder.setOrderNumber("IND-0001");
        sampleOrder.setOrderType("DINE_IN");
        sampleOrder.setTableId(t1.getId());
        sampleOrder.setTableNumber(t1.getTableNumber());
        sampleOrder.setStatus("IN_KITCHEN");
        Order.OrderItemSnapshot s1 = new Order.OrderItemSnapshot();
        s1.setLineId(id("line-1"));
        s1.setMenuItemId(mPaneer.getId());
        s1.setNameSnapshot(mPaneer.getName());
        s1.setVariantName("Regular (6 pcs)");
        s1.setQuantity(2);
        s1.setUnitPriceMinor(34000);
        s1.setStation("TANDOOR");
        s1.setKitchenStatus("IN_PROGRESS");
        s1.setTaxRateBps(500);
        Order.OrderItemSnapshot s2 = new Order.OrderItemSnapshot();
        s2.setLineId(id("line-2"));
        s2.setMenuItemId(mLassi.getId());
        s2.setNameSnapshot(mLassi.getName());
        s2.setQuantity(2);
        s2.setUnitPriceMinor(16000);
        s2.setStation("BEVERAGES");
        s2.setKitchenStatus("READY");
        s2.setTaxRateBps(500);
        sampleOrder.setItems(List.of(s1, s2));
        Order.OrderTotals totals = new Order.OrderTotals();
        totals.setSubtotalMinor(100000);
        totals.setServiceChargeMinor(5000);
        totals.setTaxMinor(5000);
        totals.setTotalMinor(110000);
        sampleOrder.setTotals(totals);
        sampleOrder.setCreatedBy(waiter1.getId());
        sampleOrder.setCreatedByName(waiter1.getFullName());
        orderRepo.save(sampleOrder);

        t1.setActiveOrderId(sampleOrder.getId());
        t1.setGuestCount(3);
        t1.setOccupiedSince(Instant.now().minus(12, ChronoUnit.MINUTES));
        tableRepo.save(t1);

        KitchenTicket kt1 = new KitchenTicket();
        kt1.setId(id("kot-1"));
        kt1.setTenantId(saffron.getId());
        kt1.setBranchId(bInd.getId());
        kt1.setOrderId(sampleOrder.getId());
        kt1.setOrderNumber(sampleOrder.getOrderNumber());
        kt1.setTicketNumber("KOT-0001");
        kt1.setRevision(1);
        kt1.setTableNumber("T1");
        kt1.setOrderType("DINE_IN");
        kt1.setStation("TANDOOR");
        kt1.setStatus("IN_PROGRESS");
        kt1.setTargetPrepMinutes(14);
        kt1.setCreatedAt(Instant.now().minus(10, ChronoUnit.MINUTES));
        kt1.setStartedAt(Instant.now().minus(8, ChronoUnit.MINUTES));
        KitchenTicket.TicketItem kti1 = new KitchenTicket.TicketItem();
        kti1.setLineId(s1.getLineId());
        kti1.setMenuItemId(mPaneer.getId());
        kti1.setName(mPaneer.getName());
        kti1.setVariantName("Regular (6 pcs)");
        kti1.setQuantity(2);
        kti1.setStatus("IN_PROGRESS");
        kt1.setItems(List.of(kti1));
        kdsRepo.save(kt1);

        CashShift shift = new CashShift();
        shift.setId(id("shift-1"));
        shift.setTenantId(saffron.getId());
        shift.setBranchId(bInd.getId());
        shift.setCashierId(cashier1.getId());
        shift.setCashierName(cashier1.getFullName());
        shift.setStatus("OPEN");
        shift.setOpeningFloatMinor(500000); // INR 5000.00
        shift.setExpectedCashMinor(500000);
        CashShift.CashMovement openMv = new CashShift.CashMovement();
        openMv.setId(id("mv-open"));
        openMv.setType("OPENING_FLOAT");
        openMv.setAmountMinor(500000);
        openMv.setReason("Morning shift opening float");
        openMv.setRecordedBy(cashier1.getEmailNormalized());
        shift.setMovements(List.of(openMv));
        shiftRepo.save(shift);

        CustomerProfile cp = new CustomerProfile();
        cp.setId(id("cust-1"));
        cp.setTenantId(saffron.getId());
        cp.setUserId(customer1.getId());
        cp.setFullName(customer1.getFullName());
        cp.setEmail(customer1.getEmailNormalized());
        cp.setPhone(customer1.getPhone());
        cp.setLoyaltyPoints(450);
        cp.setTier("GOLD");
        cp.setMarketingOptIn(true);
        cp.setTotalOrders(7);
        cp.setTotalSpentMinor(1285000);
        customerRepo.save(cp);

        FeedbackRecord fb = new FeedbackRecord();
        fb.setId(id("fb-1"));
        fb.setTenantId(saffron.getId());
        fb.setBranchId(bInd.getId());
        fb.setCustomerUserId(customer1.getId());
        fb.setCustomerName(customer1.getFullName());
        fb.setRating(4);
        fb.setComment("Loved the Smoked Paneer Tikka; naan took slightly longer than expected.");
        fb.setStatus("OPEN");
        feedbackRepo.save(fb);

        ApprovalRequest app1 = new ApprovalRequest();
        app1.setId(id("app-1"));
        app1.setTenantId(saffron.getId());
        app1.setBranchId(bInd.getId());
        app1.setType("DISCOUNT");
        app1.setTargetId(sampleOrder.getId());
        app1.setTargetLabel("Order IND-0001 (15% VIP Loyalty Discount)");
        app1.setRequestedPercent(15);
        app1.setAmountMinor(15000);
        app1.setReason("Guest celebrating anniversary");
        app1.setRequestedBy(waiter1.getId());
        app1.setRequestedByName(waiter1.getFullName());
        approvalRepo.save(app1);
    }

    /**
     * Ensures pre-existing memberships in local MongoDB receive newly added default permissions
     * (e.g., CASHIER kitchen tracker read access) without overwriting custom permissions.
     */
    private void syncRoleDefaultPermissions() {
        List<Membership> allMemberships = membershipRepo.findAll();
        for (Membership m : allMemberships) {
            List<String> defaults = PermissionCatalog.defaultPermissionsForRole(m.getRole());
            if (defaults.isEmpty()) {
                continue;
            }
            Set<String> merged = new LinkedHashSet<>(m.getPermissions() != null ? m.getPermissions() : List.of());
            int before = merged.size();
            merged.addAll(defaults);
            if (merged.size() > before) {
                m.setPermissions(new ArrayList<>(merged));
                membershipRepo.save(m);
            }
        }
    }

    /**
     * Seeds realistic multi-station & multi-channel KOT tickets idempotently without modifying Table T2
     * (reserved as AVAILABLE for integration tests).
     */
    private void ensureExtraDemoKots() {
        String tenantId = id("tenant-saffron");
        String branchId = id("branch-ind");
        if (!branchRepo.existsById(branchId)) {
            return;
        }
        if (orderRepo.existsById(id("order-demo-102")) && kdsRepo.existsById(id("kot-demo-101"))) {
            return;
        }

        Set<String> existingOrderNums = new LinkedHashSet<>();
        for (Order existing : orderRepo.findByTenantIdAndBranchIdOrderByCreatedAtDesc(tenantId, branchId)) {
            existingOrderNums.add(existing.getOrderNumber());
        }

        String actorId = userRepo.findById(id("user-cashier1")).map(UserAccount::getId).orElse(id("user-cashier1"));
        String actorName = userRepo.findById(id("user-cashier1")).map(UserAccount::getFullName).orElse("Priya Sharma");
        String waiterId = userRepo.findById(id("user-waiter1")).map(UserAccount::getId).orElse(id("user-waiter1"));
        String waiterName = userRepo.findById(id("user-waiter1")).map(UserAccount::getFullName).orElse("Arjun Verma");
        Instant now = Instant.now();

        // 1. Add missing BEVERAGES ticket for seeded order-1 (IND-0001 on Table T1)
        if (!kdsRepo.existsById(id("kot-demo-101")) && orderRepo.existsById(id("order-1"))) {
            kdsRepo.save(createDemoTicket(
                    "kot-demo-101", tenantId, branchId, id("order-1"), "IND-0001", "KOT-0101",
                    "T1", "DINE_IN", "BEVERAGES", "READY", "NORMAL", 5,
                    now.minus(9, ChronoUnit.MINUTES), now.minus(8, ChronoUnit.MINUTES), now.minus(2, ChronoUnit.MINUTES),
                    List.of(createTicketItem(id("line-2"), id("item-lassi"), "Saffron Pistachio Lassi", null, 2,
                            List.of("Less Sugar"), "Serve chilled", "READY"))
            ));
        }

        // 2. Takeaway Ready Order (IND-0102) -> Ready at Pass across MAIN_KITCHEN & DESSERTS
        if (!orderRepo.existsById(id("order-demo-102")) && !existingOrderNums.contains("IND-0102")) {
            Order.OrderItemSnapshot dalSnap = createOrderItem(
                    "line-demo-102a", id("item-dal"), "24-Hour Dal Makhani", null, 1, 38000, "MAIN_KITCHEN", "READY",
                    List.of(new Order.ModifierSnapshot("mod-butter", "Extra White Butter", 3500)), "Medium spice", 500);
            Order.OrderItemSnapshot naanSnap = createOrderItem(
                    "line-demo-102b", id("item-naan"), "Truffle Garlic Naan", null, 2, 11000, "TANDOOR", "READY",
                    List.of(), null, 500);
            Order.OrderItemSnapshot jamunSnap = createOrderItem(
                    "line-demo-102c", id("item-jamun"), "Warm Gulab Jamun Tart", null, 1, 22000, "DESSERTS", "READY",
                    List.of(new Order.ModifierSnapshot("mod-icecream", "Vanilla Scoop", 5500)), "Pack rabri separately", 500);

            Order o2 = createDemoOrder(
                    "order-demo-102", tenantId, branchId, "IND-0102", "TAKEAWAY",
                    "Vikram Mehta", "+91-9845099887", null, "READY", 2,
                    List.of(dalSnap, naanSnap, jamunSnap),
                    createOrderTotals(91000, 0, 4550, 95550),
                    actorId, actorName, null, null, now.minus(14, ChronoUnit.MINUTES)
            );
            orderRepo.save(o2);

            kdsRepo.save(createDemoTicket(
                    "kot-demo-102", tenantId, branchId, o2.getId(), o2.getOrderNumber(), "KOT-0102",
                    null, "TAKEAWAY", "MAIN_KITCHEN", "READY", "NORMAL", 12,
                    now.minus(13, ChronoUnit.MINUTES), now.minus(11, ChronoUnit.MINUTES), now.minus(2, ChronoUnit.MINUTES),
                    List.of(createTicketItem(dalSnap.getLineId(), dalSnap.getMenuItemId(), dalSnap.getNameSnapshot(), null, 1,
                            List.of("Extra White Butter"), "Medium spice", "READY"))
            ));
            kdsRepo.save(createDemoTicket(
                    "kot-demo-103", tenantId, branchId, o2.getId(), o2.getOrderNumber(), "KOT-0103",
                    null, "TAKEAWAY", "DESSERTS", "READY", "NORMAL", 8,
                    now.minus(12, ChronoUnit.MINUTES), now.minus(9, ChronoUnit.MINUTES), now.minus(1, ChronoUnit.MINUTES),
                    List.of(createTicketItem(jamunSnap.getLineId(), jamunSnap.getMenuItemId(), jamunSnap.getNameSnapshot(), null, 1,
                            List.of("Vanilla Scoop"), "Pack rabri separately", "READY"))
            ));
        }

        // 3. Delivery Active Order (IND-0103) -> One RUSH Delayed Tandoor KOT + One HIGH Pending Main Kitchen KOT
        if (!orderRepo.existsById(id("order-demo-103")) && !existingOrderNums.contains("IND-0103")) {
            Order.OrderItemSnapshot paneerPlatter = createOrderItem(
                    "line-demo-103a", id("item-paneer"), "Smoked Paneer Tikka", "Platter (10 pcs)", 1, 52000, "TANDOOR", "IN_PROGRESS",
                    List.of(new Order.ModifierSnapshot("mod-mint", "Extra Mint Chutney", 2500)), "Less oil, extra char", 500);
            Order.OrderItemSnapshot biryaniSnap = createOrderItem(
                    "line-demo-103b", id("item-biryani"), "Awadhi Dum Biryani", "Gosht Mutton", 2, 60000, "MAIN_KITCHEN", "PENDING",
                    List.of(new Order.ModifierSnapshot("mod-raita", "Burani Raita", 4000)), "Extra mirchi ka salan on side", 500);

            Order o3 = createDemoOrder(
                    "order-demo-103", tenantId, branchId, "IND-0103", "DELIVERY",
                    "Neha Kapoor", "+91-9900112233", "12th Main, HAL 2nd Stage, Indiranagar", "IN_KITCHEN", 2,
                    List.of(paneerPlatter, biryaniSnap),
                    createOrderTotals(182500, 0, 9125, 191625),
                    actorId, actorName, waiterId, waiterName, now.minus(19, ChronoUnit.MINUTES)
            );
            orderRepo.save(o3);

            kdsRepo.save(createDemoTicket(
                    "kot-demo-104", tenantId, branchId, o3.getId(), o3.getOrderNumber(), "KOT-0104",
                    null, "DELIVERY", "TANDOOR", "IN_PROGRESS", "RUSH", 14,
                    now.minus(19, ChronoUnit.MINUTES), now.minus(16, ChronoUnit.MINUTES), null,
                    List.of(createTicketItem(paneerPlatter.getLineId(), paneerPlatter.getMenuItemId(), paneerPlatter.getNameSnapshot(),
                            "Platter (10 pcs)", 1, List.of("Extra Mint Chutney"), "Less oil, extra char", "IN_PROGRESS"))
            ));
            kdsRepo.save(createDemoTicket(
                    "kot-demo-105", tenantId, branchId, o3.getId(), o3.getOrderNumber(), "KOT-0105",
                    null, "DELIVERY", "MAIN_KITCHEN", "PENDING", "HIGH", 18,
                    now.minus(4, ChronoUnit.MINUTES), null, null,
                    List.of(createTicketItem(biryaniSnap.getLineId(), biryaniSnap.getMenuItemId(), biryaniSnap.getNameSnapshot(),
                            "Gosht Mutton", 2, List.of("Burani Raita"), "Extra mirchi ka salan on side", "PENDING"))
            ));
        }

        // 4. Online Pickup Active Order (IND-0104) -> Pending Pizza + Cooking Beverages
        if (!orderRepo.existsById(id("order-demo-104")) && !existingOrderNums.contains("IND-0104")) {
            Order.OrderItemSnapshot pizzaSnap = createOrderItem(
                    "line-demo-104a", id("item-pizza-mfh"), "Mexican Farm House", "Medium", 1, 41000, "MAIN_KITCHEN", "PENDING",
                    List.of(new Order.ModifierSnapshot("opt-ech", "Extra Cheese", 5000)), "Crispy crust, cut into 8 slices", 500);
            Order.OrderItemSnapshot coolerSnap = createOrderItem(
                    "line-demo-104b", id("item-fizz"), "Kokum & Mint Cooler", null, 2, 14000, "BEVERAGES", "IN_PROGRESS",
                    List.of(), "Crushed ice", 500);

            Order o4 = createDemoOrder(
                    "order-demo-104", tenantId, branchId, "IND-0104", "ONLINE_PICKUP",
                    "Arjun Menon", "+91-9741008822", null, "IN_KITCHEN", 2,
                    List.of(pizzaSnap, coolerSnap),
                    createOrderTotals(74000, 0, 3700, 77700),
                    actorId, actorName, null, null, now.minus(3, ChronoUnit.MINUTES)
            );
            orderRepo.save(o4);

            kdsRepo.save(createDemoTicket(
                    "kot-demo-106", tenantId, branchId, o4.getId(), o4.getOrderNumber(), "KOT-0106",
                    null, "ONLINE_PICKUP", "MAIN_KITCHEN", "PENDING", "NORMAL", 15,
                    now.minus(3, ChronoUnit.MINUTES), null, null,
                    List.of(createTicketItem(pizzaSnap.getLineId(), pizzaSnap.getMenuItemId(), pizzaSnap.getNameSnapshot(),
                            "Medium", 1, List.of("Extra Cheese", "Jalapeno", "Onion"), "Crispy crust, cut into 8 slices", "PENDING"))
            ));
            kdsRepo.save(createDemoTicket(
                    "kot-demo-107", tenantId, branchId, o4.getId(), o4.getOrderNumber(), "KOT-0107",
                    null, "ONLINE_PICKUP", "BEVERAGES", "IN_PROGRESS", "NORMAL", 5,
                    now.minus(2, ChronoUnit.MINUTES), now.minus(1, ChronoUnit.MINUTES), null,
                    List.of(createTicketItem(coolerSnap.getLineId(), coolerSnap.getMenuItemId(), coolerSnap.getNameSnapshot(),
                            null, 2, List.of(), "Crushed ice", "IN_PROGRESS"))
            ));
        }

        // 5. Historical Completed Takeaway KOT (IND-0105) -> Shown under Completed / History tab
        if (!orderRepo.existsById(id("order-demo-105")) && !existingOrderNums.contains("IND-0105")) {
            Order.OrderItemSnapshot naanServed = createOrderItem(
                    "line-demo-105a", id("item-naan"), "Truffle Garlic Naan", null, 3, 11000, "TANDOOR", "READY",
                    List.of(), null, 500);
            Order o5 = createDemoOrder(
                    "order-demo-105", tenantId, branchId, "IND-0105", "TAKEAWAY",
                    "Ritu Verma", "+91-9886011220", null, "SERVED", 1,
                    List.of(naanServed),
                    createOrderTotals(33000, 0, 1650, 34650),
                    actorId, actorName, null, null, now.minus(28, ChronoUnit.MINUTES)
            );
            orderRepo.save(o5);

            kdsRepo.save(createDemoTicket(
                    "kot-demo-108", tenantId, branchId, o5.getId(), o5.getOrderNumber(), "KOT-0108",
                    null, "TAKEAWAY", "TANDOOR", "COMPLETED", "NORMAL", 10,
                    now.minus(28, ChronoUnit.MINUTES), now.minus(26, ChronoUnit.MINUTES), now.minus(19, ChronoUnit.MINUTES),
                    List.of(createTicketItem(naanServed.getLineId(), naanServed.getMenuItemId(), naanServed.getNameSnapshot(),
                            null, 3, List.of(), null, "READY"))
            ));
        }
    }

    /**
     * Seeds settled orders, immutable invoices, multi-method payments, stock ledger movements,
     * supplier POs, expenses, audit trail entries, and sync cursor telemetry idempotently into Atlas.
     */
    private void ensureFullOperationalSeed() {
        String tenantId = id("tenant-saffron");
        String branchId = id("branch-ind");
        if (!branchRepo.existsById(branchId)) {
            return;
        }
        Instant now = Instant.now();

        Set<String> existingOrderNums = new LinkedHashSet<>();
        for (Order existing : orderRepo.findByTenantIdAndBranchIdOrderByCreatedAtDesc(tenantId, branchId)) {
            existingOrderNums.add(existing.getOrderNumber());
        }
        Set<String> existingInvNums = new LinkedHashSet<>();
        for (Invoice inv : invoiceRepo.findByTenantIdAndBranchIdOrderByIssuedAtDesc(tenantId, branchId)) {
            existingInvNums.add(inv.getInvoiceNumber());
        }

        String cashierId = userRepo.findById(id("user-cashier1")).map(UserAccount::getId).orElse(id("user-cashier1"));
        String cashierEmail = userRepo.findById(id("user-cashier1")).map(UserAccount::getEmailNormalized).orElse("cashier@saffron.io");
        String cashierName = userRepo.findById(id("user-cashier1")).map(UserAccount::getFullName).orElse("Priya Sharma");
        String waiterId = userRepo.findById(id("user-waiter1")).map(UserAccount::getId).orElse(id("user-waiter1"));
        String waiterName = userRepo.findById(id("user-waiter1")).map(UserAccount::getFullName).orElse("Arjun Verma");
        String managerEmail = userRepo.findById(id("user-manager1")).map(UserAccount::getEmailNormalized).orElse("manager@saffron.io");
        String ownerEmail = userRepo.findById(id("user-owner1")).map(UserAccount::getEmailNormalized).orElse("owner@saffron.io");
        String customerId = id("user-customer1");

        // 1. Settled Dine-In / Loyalty Customer Order (IND-0106) + Paid Invoice + UPI Payment
        if (!orderRepo.existsById(id("order-demo-106")) && !existingOrderNums.contains("IND-0106")) {
            Order.OrderItemSnapshot i1 = createOrderItem(
                    "line-demo-106a", id("item-paneer"), "Smoked Paneer Tikka", "Regular (6 pcs)", 2, 34000, "TANDOOR", "READY", List.of(), null, 500);
            Order.OrderItemSnapshot i2 = createOrderItem(
                    "line-demo-106b", id("item-dal"), "24-Hour Dal Makhani", null, 1, 38000, "MAIN_KITCHEN", "READY", List.of(), null, 500);
            Order.OrderItemSnapshot i3 = createOrderItem(
                    "line-demo-106c", id("item-naan"), "Truffle Garlic Naan", null, 2, 11000, "TANDOOR", "READY", List.of(), null, 500);
            Order.OrderItemSnapshot i4 = createOrderItem(
                    "line-demo-106d", id("item-jamun"), "Warm Gulab Jamun Tart", null, 2, 22000, "DESSERTS", "READY", List.of(), null, 500);

            Order o6 = createDemoOrder(
                    "order-demo-106", tenantId, branchId, "IND-0106", "DINE_IN",
                    "Ananya Iyer", "+91-9810000006", null, "PAID", 1,
                    List.of(i1, i2, i3, i4),
                    createOrderTotals(172000, 8600, 8600, 189200),
                    cashierId, cashierName, waiterId, waiterName, now.minus(3, ChronoUnit.HOURS)
            );
            o6.setCustomerId(customerId);
            o6.setTableNumber("T3");
            o6.setPaxCount(4);
            orderRepo.save(o6);

            kdsRepo.save(createDemoTicket(
                    "kot-demo-109", tenantId, branchId, o6.getId(), o6.getOrderNumber(), "KOT-0109",
                    "T3", "DINE_IN", "MAIN_KITCHEN", "COMPLETED", "NORMAL", 12,
                    now.minus(3, ChronoUnit.HOURS), now.minus(175, ChronoUnit.MINUTES), now.minus(162, ChronoUnit.MINUTES),
                    List.of(createTicketItem(i2.getLineId(), i2.getMenuItemId(), i2.getNameSnapshot(), null, 1, List.of(), null, "READY"))
            ));

            if (!invoiceRepo.existsById(id("inv-demo-101")) && !existingInvNums.contains("SAFF-IND-2026-00001")) {
                Invoice inv1 = createDemoInvoice(
                        "inv-demo-101", tenantId, branchId, o6, "SAFF-IND-2026-00001",
                        189200, "PAID", cashierEmail, now.minus(155, ChronoUnit.MINUTES));
                invoiceRepo.save(inv1);
                paymentRepo.save(createDemoPayment(
                        "pay-demo-101", tenantId, branchId, inv1.getId(), o6.getId(),
                        "UPI", 189200, "CAPTURED", "UPI-GPAY-9021881", cashierEmail, now.minus(155, ChronoUnit.MINUTES)));
            }
        }

        // 2. Settled Delivery Order (IND-0107) + Paid Invoice + Card Payment
        if (!orderRepo.existsById(id("order-demo-107")) && !existingOrderNums.contains("IND-0107")) {
            Order.OrderItemSnapshot b1 = createOrderItem(
                    "line-demo-107a", id("item-biryani"), "Awadhi Dum Biryani", "Chicken", 2, 46000, "MAIN_KITCHEN", "READY", List.of(), null, 500);
            Order.OrderItemSnapshot b2 = createOrderItem(
                    "line-demo-107b", id("item-fizz"), "Kokum & Mint Cooler", null, 2, 14000, "BEVERAGES", "READY", List.of(), null, 500);

            Order o7 = createDemoOrder(
                    "order-demo-107", tenantId, branchId, "IND-0107", "DELIVERY",
                    "Siddharth Kulkarni", "+91-9811223344", "100 Feet Road, Block 2, Indiranagar", "PAID", 1,
                    List.of(b1, b2),
                    createOrderTotals(120000, 0, 6000, 126000),
                    cashierId, cashierName, null, null, now.minus(95, ChronoUnit.MINUTES)
            );
            orderRepo.save(o7);

            if (!invoiceRepo.existsById(id("inv-demo-102")) && !existingInvNums.contains("SAFF-IND-2026-00002")) {
                Invoice inv2 = createDemoInvoice(
                        "inv-demo-102", tenantId, branchId, o7, "SAFF-IND-2026-00002",
                        126000, "PAID", cashierEmail, now.minus(75, ChronoUnit.MINUTES));
                invoiceRepo.save(inv2);
                paymentRepo.save(createDemoPayment(
                        "pay-demo-102", tenantId, branchId, inv2.getId(), o7.getId(),
                        "CARD", 126000, "CAPTURED", "VISA-POS-7741", cashierEmail, now.minus(75, ChronoUnit.MINUTES)));
            }
        }

        // 3. Invoice & Cash Payment for IND-0105 (Ritu Verma Takeaway) + Cash Shift balance
        orderRepo.findById(id("order-demo-105")).ifPresent(o5 -> {
            if (!invoiceRepo.existsById(id("inv-demo-103")) && !existingInvNums.contains("SAFF-IND-2026-00003")) {
                Invoice inv3 = createDemoInvoice(
                        "inv-demo-103", tenantId, branchId, o5, "SAFF-IND-2026-00003",
                        o5.getTotals().getTotalMinor(), "PAID", cashierEmail, now.minus(18, ChronoUnit.MINUTES));
                invoiceRepo.save(inv3);
                paymentRepo.save(createDemoPayment(
                        "pay-demo-103", tenantId, branchId, inv3.getId(), o5.getId(),
                        "CASH", o5.getTotals().getTotalMinor(), "CAPTURED", "CASH-REG-01", cashierEmail, now.minus(18, ChronoUnit.MINUTES)));

                shiftRepo.findById(id("shift-1")).ifPresent(shift -> {
                    boolean alreadyHasSale = shift.getMovements().stream().anyMatch(m -> id("mv-sale-103").equals(m.getId()));
                    if (!alreadyHasSale) {
                        CashShift.CashMovement saleMv = new CashShift.CashMovement();
                        saleMv.setId(id("mv-sale-103"));
                        saleMv.setType("PAYMENT");
                        saleMv.setAmountMinor(o5.getTotals().getTotalMinor());
                        saleMv.setReason("Cash bill SAFF-IND-2026-00003 (IND-0105)");
                        saleMv.setRecordedBy(cashierEmail);
                        saleMv.setRecordedAt(now.minus(18, ChronoUnit.MINUTES));
                        List<CashShift.CashMovement> nextMovs = new ArrayList<>(shift.getMovements());
                        nextMovs.add(saleMv);
                        shift.setMovements(nextMovs);
                        shift.setCashSalesMinor(shift.getCashSalesMinor() + o5.getTotals().getTotalMinor());
                        shift.setExpectedCashMinor(shift.getOpeningFloatMinor() + shift.getCashSalesMinor());
                        shiftRepo.save(shift);
                    }
                });
            }
        });

        // 4. Open/Issued Invoice for Takeaway Order IND-0102 (awaiting payment settlement at counter)
        orderRepo.findById(id("order-demo-102")).ifPresent(o2 -> {
            if (!invoiceRepo.existsById(id("inv-demo-104")) && !existingInvNums.contains("SAFF-IND-2026-00004")) {
                Invoice inv4 = createDemoInvoice(
                        "inv-demo-104", tenantId, branchId, o2, "SAFF-IND-2026-00004",
                        0, "ISSUED", cashierEmail, now.minus(5, ChronoUnit.MINUTES));
                invoiceRepo.save(inv4);
            }
        });

        // 5. Additional Branch Expenses
        if (!expenseRepo.existsById(id("exp-demo-2"))) {
            Expense e2 = new Expense();
            e2.setId(id("exp-demo-2"));
            e2.setTenantId(tenantId);
            e2.setBranchId(branchId);
            e2.setCategory("SUPPLIES");
            e2.setDescription("Fresh heirloom tomatoes, paneer & herbs morning batch");
            e2.setAmountMinor(145000);
            e2.setRecordedBy(managerEmail);
            e2.setCreatedAt(now.minus(6, ChronoUnit.HOURS));
            expenseRepo.save(e2);
        }
        if (!expenseRepo.existsById(id("exp-demo-3"))) {
            Expense e3 = new Expense();
            e3.setId(id("exp-demo-3"));
            e3.setTenantId(tenantId);
            e3.setBranchId(branchId);
            e3.setCategory("MAINTENANCE");
            e3.setDescription("Tandoor charcoal pit cleaning & blower calibration");
            e3.setAmountMinor(320000);
            e3.setRecordedBy(ownerEmail);
            e3.setCreatedAt(now.minus(12, ChronoUnit.HOURS));
            expenseRepo.save(e3);
        }

        // 6. Received Purchase Order + Stock Ledger Movements
        if (!poRepo.existsById(id("po-demo-2"))) {
            PurchaseOrder po2 = new PurchaseOrder();
            po2.setId(id("po-demo-2"));
            po2.setTenantId(tenantId);
            po2.setBranchId(branchId);
            po2.setPoNumber("PO-2026-009");
            po2.setSupplierId(id("sup-dairy"));
            po2.setSupplierName("Nandini Artisan Dairy & Produce");
            po2.setStatus("RECEIVED");
            PurchaseOrder.PurchaseItem item = new PurchaseOrder.PurchaseItem();
            item.setIngredientId(id("ing-paneer"));
            item.setIngredientName("Fresh Malai Paneer");
            item.setQuantity(12);
            item.setUnit("kg");
            item.setUnitCostMinor(32000);
            po2.setItems(List.of(item));
            po2.setTotalCostMinor(384000);
            po2.setRequestedBy(managerEmail);
            po2.setApprovedBy(ownerEmail);
            po2.setCreatedAt(now.minus(1, ChronoUnit.DAYS));
            poRepo.save(po2);
        }

        seedStockMovement("stk-demo-1", tenantId, branchId, id("ing-paneer"), "Fresh Malai Paneer", "RECEIPT", 12.0, "kg", "PO-2026-009", "Morning dairy & paneer delivery", managerEmail, now.minus(1, ChronoUnit.DAYS));
        seedStockMovement("stk-demo-2", tenantId, branchId, id("ing-paneer"), "Fresh Malai Paneer", "ORDER_DEDUCTION", -0.9, "kg", "IND-0106", "Auto recipe deduction for Smoked Paneer Tikka", cashierEmail, now.minus(3, ChronoUnit.HOURS));
        seedStockMovement("stk-demo-3", tenantId, branchId, id("ing-saffron"), "Kashmiri Saffron", "ORDER_DEDUCTION", -3.0, "gm", "IND-0106", "Recipe deduction triggered low-stock threshold", cashierEmail, now.minus(3, ChronoUnit.HOURS));
        seedStockMovement("stk-demo-4", tenantId, branchId, id("ing-basmati"), "Aged Basmati Rice", "RECEIPT", 25.0, "kg", "PO-2026-008", "Weekly staple grain restock", ownerEmail, now.minus(2, ChronoUnit.DAYS));

        // 7. Governance & Operational Audit Logs + Sync Cursor
        seedAudit("audit-demo-1", null, null, id("user-superadmin"), "superadmin@kalas.io", "PLATFORM_OWNER",
                "TENANT_ONBOARDED", "Tenant", tenantId, "Onboarded Saffron Heritage Hospitality onto Growth tier", now.minus(18, ChronoUnit.DAYS));
        seedAudit("audit-demo-2", tenantId, branchId, id("user-owner1"), ownerEmail, "HOTEL_ADMIN",
                "BUSINESS_SETTINGS_UPDATED", "HotelSettings", id("settings-saffron"), "Configured 5% GST and SAFF invoice prefix", now.minus(2, ChronoUnit.DAYS));
        seedAudit("audit-demo-3", tenantId, branchId, id("user-manager1"), managerEmail, "HOTEL_MANAGER",
                "PURCHASE_ORDER_RECEIVED", "PurchaseOrder", id("po-demo-2"), "Received 12 kg Fresh Malai Paneer from Nandini Dairy", now.minus(1, ChronoUnit.DAYS));
        seedAudit("audit-demo-4", tenantId, branchId, cashierId, cashierEmail, "CASHIER",
                "PAYMENT_CAPTURED", "Payment", id("pay-demo-101"), "Captured UPI payment ₹1,892.00 for SAFF-IND-2026-00001", now.minus(155, ChronoUnit.MINUTES));

        if (!syncCursorRepo.existsById("EDGE_PRIMARY")) {
            SyncCursor cursor = new SyncCursor();
            cursor.setId("EDGE_PRIMARY");
            cursor.setCursorPosition(18L);
            cursor.setLastSuccessfulSyncAt(now);
            syncCursorRepo.save(cursor);
        }
    }

    private Invoice createDemoInvoice(
            String keyId,
            String tenantId,
            String branchId,
            Order order,
            String invoiceNumber,
            long paidMinor,
            String status,
            String issuedBy,
            Instant issuedAt) {
        Invoice inv = new Invoice();
        inv.setId(id(keyId));
        inv.setTenantId(tenantId);
        inv.setBranchId(branchId);
        inv.setOrderId(order.getId());
        inv.setOrderNumber(order.getOrderNumber());
        inv.setInvoiceNumber(invoiceNumber);
        inv.setTableNumber(order.getTableNumber());
        inv.setOrderType(order.getOrderType());
        inv.setCustomerName(order.getCustomerName());
        inv.setPaxCount(order.getPaxCount());
        inv.setComplimentary(order.isComplimentary());
        inv.setImmutable(true);
        inv.setSubtotalMinor(order.getTotals().getSubtotalMinor());
        inv.setDiscountMinor(order.getTotals().getDiscountMinor());
        inv.setServiceChargeMinor(order.getTotals().getServiceChargeMinor());
        inv.setTaxMinor(order.getTotals().getTaxMinor());
        inv.setTotalMinor(order.getTotals().getTotalMinor());
        inv.setPaidMinor(paidMinor);
        inv.setStatus(status);
        inv.setIssuedBy(issuedBy);
        inv.setIssuedAt(issuedAt);
        inv.setCreatedAt(issuedAt);
        inv.setItems(order.getItems());
        return inv;
    }

    private Payment createDemoPayment(
            String keyId,
            String tenantId,
            String branchId,
            String invoiceId,
            String orderId,
            String method,
            long amountMinor,
            String status,
            String providerRef,
            String capturedBy,
            Instant capturedAt) {
        Payment p = new Payment();
        p.setId(id(keyId));
        p.setTenantId(tenantId);
        p.setBranchId(branchId);
        p.setInvoiceId(invoiceId);
        p.setOrderId(orderId);
        p.setMethod(method);
        p.setAmountMinor(amountMinor);
        p.setStatus(status);
        p.setProviderReference(providerRef);
        p.setIdempotencyKey("seed-" + keyId);
        p.setCapturedBy(capturedBy);
        p.setCapturedAt(capturedAt);
        p.setCreatedAt(capturedAt);
        return p;
    }

    private void seedStockMovement(
            String keyId,
            String tenantId,
            String branchId,
            String ingredientId,
            String ingredientName,
            String movementType,
            double deltaQty,
            String unit,
            String refId,
            String reason,
            String recordedBy,
            Instant createdAt) {
        if (stockMovementRepo.existsById(id(keyId))) {
            return;
        }
        StockMovement sm = new StockMovement();
        sm.setId(id(keyId));
        sm.setTenantId(tenantId);
        sm.setBranchId(branchId);
        sm.setIngredientId(ingredientId);
        sm.setIngredientName(ingredientName);
        sm.setMovementType(movementType);
        sm.setDeltaQuantity(deltaQty);
        sm.setUnit(unit);
        sm.setReferenceId(refId);
        sm.setReason(reason);
        sm.setRecordedBy(recordedBy);
        sm.setCreatedAt(createdAt);
        stockMovementRepo.save(sm);
    }

    private void seedAudit(
            String keyId,
            String tenantId,
            String branchId,
            String actorId,
            String actorEmail,
            String actorRole,
            String action,
            String resourceType,
            String resourceId,
            String reason,
            Instant createdAt) {
        if (auditLogRepo.existsById(id(keyId))) {
            return;
        }
        AuditLog log = new AuditLog();
        log.setId(id(keyId));
        log.setTenantId(tenantId);
        log.setBranchId(branchId);
        log.setActorUserId(actorId);
        log.setActorEmail(actorEmail);
        log.setActorRole(actorRole);
        log.setAction(action);
        log.setResourceType(resourceType);
        log.setResourceId(resourceId);
        log.setReason(reason);
        log.setCreatedAt(createdAt);
        auditLogRepo.save(log);
    }

    private Order.OrderItemSnapshot createOrderItem(
            String lineKey,
            String menuItemId,
            String name,
            String variantName,
            int quantity,
            long unitPriceMinor,
            String station,
            String kitchenStatus,
            List<Order.ModifierSnapshot> modifiers,
            String notes,
            int taxRateBps) {
        Order.OrderItemSnapshot item = new Order.OrderItemSnapshot();
        item.setLineId(id(lineKey));
        item.setMenuItemId(menuItemId);
        item.setNameSnapshot(name);
        item.setVariantName(variantName);
        item.setQuantity(quantity);
        item.setUnitPriceMinor(unitPriceMinor);
        long modSum = 0;
        for (Order.ModifierSnapshot m : modifiers) {
            modSum += m.getPriceMinor();
        }
        item.setModifierTotalMinor(modSum);
        item.setModifiers(modifiers);
        item.setStation(station);
        item.setKitchenStatus(kitchenStatus);
        item.setNotes(notes);
        item.setTaxRateBps(taxRateBps);
        return item;
    }

    private Order.OrderTotals createOrderTotals(long subtotalMinor, long serviceChargeMinor, long taxMinor, long totalMinor) {
        Order.OrderTotals t = new Order.OrderTotals();
        t.setSubtotalMinor(subtotalMinor);
        t.setServiceChargeMinor(serviceChargeMinor);
        t.setTaxMinor(taxMinor);
        t.setTotalMinor(totalMinor);
        return t;
    }

    private Order createDemoOrder(
            String keyId,
            String tenantId,
            String branchId,
            String orderNumber,
            String orderType,
            String customerName,
            String customerPhone,
            String deliveryAddress,
            String status,
            int kotCount,
            List<Order.OrderItemSnapshot> items,
            Order.OrderTotals totals,
            String createdBy,
            String createdByName,
            String waiterId,
            String waiterName,
            Instant createdAt) {
        Order o = new Order();
        o.setId(id(keyId));
        o.setTenantId(tenantId);
        o.setBranchId(branchId);
        o.setOrderNumber(orderNumber);
        o.setOrderType(orderType);
        o.setCustomerName(customerName);
        o.setCustomerPhone(customerPhone);
        o.setDeliveryAddress(deliveryAddress);
        o.setStatus(status);
        o.setKotCount(kotCount);
        o.setItems(items);
        o.setTotals(totals);
        o.setCreatedBy(createdBy);
        o.setCreatedByName(createdByName);
        o.setAssignedWaiterId(waiterId);
        o.setAssignedWaiterName(waiterName);
        o.setCreatedAt(createdAt);
        o.setUpdatedAt(Instant.now());
        return o;
    }

    private KitchenTicket.TicketItem createTicketItem(
            String lineId,
            String menuItemId,
            String name,
            String variantName,
            int quantity,
            List<String> modifiers,
            String notes,
            String status) {
        KitchenTicket.TicketItem ti = new KitchenTicket.TicketItem();
        ti.setLineId(lineId);
        ti.setMenuItemId(menuItemId);
        ti.setName(name);
        ti.setVariantName(variantName);
        ti.setQuantity(quantity);
        ti.setModifiers(modifiers);
        ti.setNotes(notes);
        ti.setStatus(status);
        return ti;
    }

    private KitchenTicket createDemoTicket(
            String keyId,
            String tenantId,
            String branchId,
            String orderId,
            String orderNumber,
            String ticketNumber,
            String tableNumber,
            String orderType,
            String station,
            String status,
            String priority,
            int targetPrepMinutes,
            Instant createdAt,
            Instant startedAt,
            Instant completedAt,
            List<KitchenTicket.TicketItem> items) {
        KitchenTicket kt = new KitchenTicket();
        kt.setId(id(keyId));
        kt.setTenantId(tenantId);
        kt.setBranchId(branchId);
        kt.setOrderId(orderId);
        kt.setOrderNumber(orderNumber);
        kt.setTicketNumber(ticketNumber);
        kt.setRevision(1);
        kt.setTableNumber(tableNumber);
        kt.setOrderType(orderType);
        kt.setStation(station);
        kt.setStatus(status);
        kt.setPriority(priority);
        kt.setTargetPrepMinutes(targetPrepMinutes);
        kt.setCreatedAt(createdAt);
        kt.setStartedAt(startedAt);
        kt.setCompletedAt(completedAt);
        kt.setItems(items);
        return kt;
    }

    private FeatureFlag createFlag(String keyId, String key, String name, String desc, boolean global, boolean kill, List<String> plans, int pct) {
        FeatureFlag f = new FeatureFlag();
        f.setId(id(keyId));
        f.setKey(key);
        f.setName(name);
        f.setDescription(desc);
        f.setEnabledGlobally(global);
        f.setKillSwitchActive(kill);
        f.setEnabledPlans(plans);
        f.setRolloutPercent(pct);
        f.setUpdatedBy("superadmin@kalas.io");
        return f;
    }

    private UserAccount createUser(String keyId, String email, String name, String phone, String hash, boolean platform, boolean mfa) {
        UserAccount u = new UserAccount();
        u.setId(id(keyId));
        u.setEmailNormalized(email);
        u.setFullName(name);
        u.setPhone(phone);
        u.setPasswordHash(hash);
        u.setPlatformUser(platform);
        u.setMfaEnabled(mfa);
        return userRepo.save(u);
    }

    private void createMembership(String keyId, String userId, String tenantId, List<String> branches, String defaultBranch, String role, int maxDisc, long maxRef) {
        Membership m = new Membership();
        m.setId(id(keyId));
        m.setUserId(userId);
        m.setTenantId(tenantId);
        m.setBranchIds(branches);
        m.setDefaultBranchId(defaultBranch);
        m.setRole(role);
        m.setPermissions(PermissionCatalog.defaultPermissionsForRole(role));
        m.setMaxDiscountPercent(maxDisc);
        m.setMaxRefundMinor(maxRef);
        membershipRepo.save(m);
    }

    private Branch createBranch(String keyId, String tenantId, String code, String name, String addr, String phone, List<String> stations) {
        Branch b = new Branch();
        b.setId(id(keyId));
        b.setTenantId(tenantId);
        b.setCode(code);
        b.setName(name);
        b.setAddress(addr);
        b.setPhone(phone);
        b.setKitchenStations(stations);
        b.setDeviceCount(4);
        return branchRepo.save(b);
    }

    private FloorSection createSection(String keyId, String tenantId, String branchId, String name, String waiterId, String waiterName) {
        FloorSection s = new FloorSection();
        s.setId(id(keyId));
        s.setTenantId(tenantId);
        s.setBranchId(branchId);
        s.setName(name);
        s.setAssignedWaiterId(waiterId);
        s.setAssignedWaiterName(waiterName);
        return sectionRepo.save(s);
    }

    private DiningTable createTable(String keyId, String tenantId, String branchId, FloorSection sec, String num, int cap, String status, UserAccount waiter) {
        DiningTable t = new DiningTable();
        t.setId(id(keyId));
        t.setTenantId(tenantId);
        t.setBranchId(branchId);
        t.setSectionId(sec.getId());
        t.setSectionName(sec.getName());
        t.setTableNumber(num);
        t.setCapacity(cap);
        t.setStatus(status);
        if (waiter != null) {
            t.setAssignedWaiterId(waiter.getId());
            t.setAssignedWaiterName(waiter.getFullName());
        }
        return tableRepo.save(t);
    }

    private MenuCategory createCategory(String keyId, String tenantId, String name, int order) {
        MenuCategory c = new MenuCategory();
        c.setId(id(keyId));
        c.setTenantId(tenantId);
        c.setName(name);
        c.setSortOrder(order);
        return categoryRepo.save(c);
    }

    /** Canonical dish images seeded into MongoDB (`MenuItem.imageUrl`). */
    private static String seededDishImage(String dishKey) {
        return switch (dishKey) {
            case "paneer-tikka" -> "https://images.unsplash.com/photo-1567188040759-fb8a883dc6d8?auto=format&fit=crop&w=640&h=640&q=80";
            case "tandoori-chicken" -> "https://images.unsplash.com/photo-1599487488170-d11ec9c172f0?auto=format&fit=crop&w=640&h=640&q=80";
            case "masala-omelette" -> "https://images.unsplash.com/photo-1525351484163-7529414344d8?auto=format&fit=crop&w=640&h=640&q=80";
            case "dal-makhani" -> "https://images.unsplash.com/photo-1546833999-b9f581a1996d?auto=format&fit=crop&w=640&h=640&q=80";
            case "dum-biryani" -> "https://images.unsplash.com/photo-1563379091339-3b9485928625?auto=format&fit=crop&w=640&h=640&q=80";
            case "farmhouse-pizza" -> "https://images.unsplash.com/photo-1513104890138-7c749659a591?auto=format&fit=crop&w=640&h=640&q=80";
            case "garlic-naan" -> "https://images.unsplash.com/photo-1601050690597-df0568f70950?auto=format&fit=crop&w=640&h=640&q=80";
            case "pistachio-lassi" -> "https://images.unsplash.com/photo-1577805947697-89e18249d767?auto=format&fit=crop&w=640&h=640&q=80";
            case "mint-cooler" -> "https://images.unsplash.com/photo-1513558161293-cdaf765ed2fd?auto=format&fit=crop&w=640&h=640&q=80";
            case "gulab-jamun" -> "https://images.unsplash.com/photo-1571115177098-24ec42ed204d?auto=format&fit=crop&w=640&h=640&q=80";
            case "prawn-curry" -> "https://images.unsplash.com/photo-1455619452474-d2be8b1e70cd?auto=format&fit=crop&w=640&h=640&q=80";
            default -> null;
        };
    }

    /** Backfill imageUrl on already-seeded menu items (idempotent). */
    private void ensureMenuItemImages() {
        Map<String, String> bySeedKey = Map.ofEntries(
                Map.entry("item-paneer", seededDishImage("paneer-tikka")),
                Map.entry("item-murgh", seededDishImage("tandoori-chicken")),
                Map.entry("item-omelette", seededDishImage("masala-omelette")),
                Map.entry("item-dal", seededDishImage("dal-makhani")),
                Map.entry("item-biryani", seededDishImage("dum-biryani")),
                Map.entry("item-pizza-mfh", seededDishImage("farmhouse-pizza")),
                Map.entry("item-naan", seededDishImage("garlic-naan")),
                Map.entry("item-lassi", seededDishImage("pistachio-lassi")),
                Map.entry("item-fizz", seededDishImage("mint-cooler")),
                Map.entry("item-jamun", seededDishImage("gulab-jamun")),
                Map.entry("item-coastal-curry", seededDishImage("prawn-curry"))
        );
        int updated = 0;
        for (Map.Entry<String, String> entry : bySeedKey.entrySet()) {
            if (entry.getValue() == null || entry.getValue().isBlank()) continue;
            var itemOpt = menuItemRepo.findById(id(entry.getKey()));
            if (itemOpt.isEmpty()) continue;
            MenuItem item = itemOpt.get();
            if (item.getImageUrl() != null && !item.getImageUrl().isBlank()) continue;
            item.setImageUrl(entry.getValue());
            item.touch();
            menuItemRepo.save(item);
            updated++;
        }
        if (updated > 0) {
            log.info("Seeded imageUrl on {} menu items", updated);
        }
    }

    private MenuItem createMenuItem(
            String keyId,
            String tenantId,
            String catId,
            String name,
            String desc,
            long priceMinor,
            String station,
            boolean veg,
            String dietaryType,
            String shortCode,
            boolean favorite,
            int prepMins,
            List<MenuItem.MenuVariant> variants,
            List<MenuItem.MenuModifier> modifiers,
            List<MenuItem.AddonGroup> addonGroups,
            String imageUrl) {
        MenuItem mi = new MenuItem();
        mi.setId(id(keyId));
        mi.setTenantId(tenantId);
        mi.setCategoryId(catId);
        mi.setName(name);
        mi.setDescription(desc);
        mi.setBasePriceMinor(priceMinor);
        mi.setTakeawayPriceMinor(priceMinor);
        mi.setDeliveryPriceMinor(priceMinor + 2000);
        mi.setStation(station);
        mi.setVegetarian(veg);
        mi.setDietaryType(dietaryType);
        mi.setShortCode(shortCode);
        mi.setFavorite(favorite);
        mi.setPrepTimeMinutes(prepMins);
        mi.setVariants(variants);
        mi.setModifiers(modifiers);
        mi.setAddonGroups(addonGroups);
        mi.setImageUrl(imageUrl);
        return menuItemRepo.save(mi);
    }

    private Ingredient createIngredient(String keyId, String tenantId, String branchId, String name, String unit, double qty, double threshold, long cost) {
        Ingredient i = new Ingredient();
        i.setId(id(keyId));
        i.setTenantId(tenantId);
        i.setBranchId(branchId);
        i.setName(name);
        i.setUnit(unit);
        i.setCurrentQuantity(qty);
        i.setReorderThreshold(threshold);
        i.setUnitCostMinor(cost);
        return ingredientRepo.save(i);
    }
}
