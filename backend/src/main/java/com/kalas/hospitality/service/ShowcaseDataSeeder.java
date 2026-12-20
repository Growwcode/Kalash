package com.kalas.hospitality.service;

import com.kalas.hospitality.domain.*;
import com.kalas.hospitality.repository.*;
import com.kalas.hospitality.security.PermissionCatalog;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;

import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * Idempotently seeds additional realistic restaurants, branches, dining tables,
 * customized menus, and promo coupons for showcase and live portal testing.
 */
@Component
public class ShowcaseDataSeeder {
    private static final Logger log = LoggerFactory.getLogger(ShowcaseDataSeeder.class);

    private final TenantRepository tenantRepo;
    private final SubscriptionPlanRepository planRepo;
    private final SubscriptionRepository subscriptionRepo;
    private final HotelSettingsRepository hotelRepo;
    private final BranchRepository branchRepo;
    private final KitchenStationRepository stationRepo;
    private final FloorSectionRepository sectionRepo;
    private final DiningTableRepository tableRepo;
    private final MenuCategoryRepository categoryRepo;
    private final MenuItemRepository menuItemRepo;
    private final PromoCouponRepository promoCouponRepo;
    private final UserAccountRepository userRepo;
    private final MembershipRepository membershipRepo;
    private final PasswordEncoder passwordEncoder;

    public ShowcaseDataSeeder(
            TenantRepository tenantRepo,
            SubscriptionPlanRepository planRepo,
            SubscriptionRepository subscriptionRepo,
            HotelSettingsRepository hotelRepo,
            BranchRepository branchRepo,
            KitchenStationRepository stationRepo,
            FloorSectionRepository sectionRepo,
            DiningTableRepository tableRepo,
            MenuCategoryRepository categoryRepo,
            MenuItemRepository menuItemRepo,
            PromoCouponRepository promoCouponRepo,
            UserAccountRepository userRepo,
            MembershipRepository membershipRepo,
            PasswordEncoder passwordEncoder) {
        this.tenantRepo = tenantRepo;
        this.planRepo = planRepo;
        this.subscriptionRepo = subscriptionRepo;
        this.hotelRepo = hotelRepo;
        this.branchRepo = branchRepo;
        this.stationRepo = stationRepo;
        this.sectionRepo = sectionRepo;
        this.tableRepo = tableRepo;
        this.categoryRepo = categoryRepo;
        this.menuItemRepo = menuItemRepo;
        this.promoCouponRepo = promoCouponRepo;
        this.userRepo = userRepo;
        this.membershipRepo = membershipRepo;
        this.passwordEncoder = passwordEncoder;
    }

    private static String id(String key) {
        return UUID.nameUUIDFromBytes(("kalas-seed:" + key).getBytes(StandardCharsets.UTF_8)).toString();
    }

    public void seedIfNeeded() {
        String growthPlanId = planRepo.findByCode("GROWTH")
                .map(SubscriptionPlan::getId)
                .orElse(id("plan-growth"));
        String defaultHash = passwordEncoder.encode("Password123!");

        expandSaffronHeritage();
        expandCoastalSpice();
        seedBombayBrasserie(growthPlanId, defaultHash);
        seedNoriAndFlame(growthPlanId, defaultHash);
        seedFornoRustico(growthPlanId, defaultHash);

        log.info("SHOWCASE_SEED_READY tenants={} branches={} menuItems={} tables={}",
                tenantRepo.count(), branchRepo.count(), menuItemRepo.count(), tableRepo.count());
    }

    private void expandSaffronHeritage() {
        String tenantId = id("tenant-saffron");
        String korBranchId = id("branch-kor");
        if (!tenantRepo.existsById(tenantId) || !branchRepo.existsById(korBranchId)) {
            return;
        }

        ensureStations(tenantId, korBranchId, List.of("MAIN_KITCHEN", "TANDOOR", "BEVERAGES", "DESSERTS"));
        FloorSection bistro = ensureSection("showcase-sec-kor-bistro", tenantId, korBranchId, "Bistro Floor");
        FloorSection rooftop = ensureSection("showcase-sec-kor-roof", tenantId, korBranchId, "Rooftop Terrace");
        ensureTable("showcase-tbl-kor-2", tenantId, korBranchId, bistro, "K2", 2);
        ensureTable("showcase-tbl-kor-3", tenantId, korBranchId, bistro, "K3", 4);
        ensureTable("showcase-tbl-kor-4", tenantId, korBranchId, bistro, "K4", 6);
        ensureTable("showcase-tbl-kor-5", tenantId, korBranchId, rooftop, "R1", 4);
        ensureTable("showcase-tbl-kor-6", tenantId, korBranchId, rooftop, "R2", 6);

        ensureItem("showcase-saffron-rogan", tenantId, id("cat-mains"), "Kashmiri Rogan Josh",
                "Slow-braised lamb simmered with Kashmiri saffron, fennel and ratan jot",
                52000, "MAIN_KITCHEN", false, "NON_VEG", "KRJ", true, 18,
                List.of(new MenuItem.MenuVariant("v-reg", "Regular", 0), new MenuItem.MenuVariant("v-lg", "Family Bowl", 32000)),
                List.of(new MenuItem.MenuModifier("mod-raita", "Burani Raita", 4000, true)),
                List.of(),
                "https://images.unsplash.com/photo-1585937421612-70a008356fbe?auto=format&fit=crop&w=640&h=640&q=80");

        ensureItem("showcase-saffron-butterchicken", tenantId, id("cat-mains"), "Old Delhi Butter Chicken",
                "Charcoal-roasted chicken tikka folded into velvety tomato-fenugreek makhani gravy",
                46000, "MAIN_KITCHEN", false, "NON_VEG", "BCK", true, 16,
                List.of(new MenuItem.MenuVariant("v-boneless", "Boneless", 0), new MenuItem.MenuVariant("v-bone", "With Bone", -2000)),
                List.of(new MenuItem.MenuModifier("mod-butter", "Extra White Butter", 3500, true)),
                List.of(),
                "https://images.unsplash.com/photo-1603894584373-5ac82b2ae398?auto=format&fit=crop&w=640&h=640&q=80");

        ensureItem("showcase-saffron-broccoli", tenantId, id("cat-starters"), "Tandoori Malai Broccoli",
                "Charred florets glazed in toasted almond, cream cheese and cardamom marinade",
                31000, "TANDOOR", true, "VEG", "TMB", false, 14,
                List.of(), List.of(new MenuItem.MenuModifier("mod-mint", "Extra Mint Chutney", 2500, true)), List.of(),
                "https://images.unsplash.com/photo-1512621776951-a57141f2eefd?auto=format&fit=crop&w=640&h=640&q=80");

        ensureStandardCoupons(tenantId);
        ensurePercentCoupon("showcase-cpn-saffron15", tenantId, "SAFFRON15", "Saffron Heritage 15% Off",
                "15% off orders above INR 800", 15, 80000, 25000);
    }

    private void expandCoastalSpice() {
        String tenantId = id("tenant-coastal");
        String branchId = id("branch-mar");
        if (!tenantRepo.existsById(tenantId) || !branchRepo.existsById(branchId)) {
            return;
        }

        ensureStations(tenantId, branchId, List.of("MAIN_KITCHEN", "BEVERAGES", "DESSERTS"));
        FloorSection main = ensureSection("showcase-sec-mar-main", tenantId, branchId, "Main Dining");
        FloorSection deck = ensureSection("showcase-sec-mar-deck", tenantId, branchId, "Sea Breeze Deck");
        ensureTable("showcase-tbl-mar-1", tenantId, branchId, main, "M1", 2);
        ensureTable("showcase-tbl-mar-2", tenantId, branchId, main, "M2", 4);
        ensureTable("showcase-tbl-mar-3", tenantId, branchId, main, "M3", 6);
        ensureTable("showcase-tbl-mar-4", tenantId, branchId, deck, "D1", 4);
        ensureTable("showcase-tbl-mar-5", tenantId, branchId, deck, "D2", 4);

        MenuCategory catBreakfast = ensureCategory("showcase-cat-coastal-tiffin", tenantId, "Appam & Coastal Tiffin", 2);
        MenuCategory catDrinks = ensureCategory("showcase-cat-coastal-drinks", tenantId, "Filter Kaapi & Coolers", 3);
        MenuCategory catDesserts = ensureCategory("showcase-cat-coastal-desserts", tenantId, "Coastal Desserts", 4);

        ensureItem("showcase-coastal-appam", tenantId, catBreakfast.getId(), "Lacy Appam & Coconut Stew",
                "Fermented rice hoppers paired with aromatic peppercorn vegetable stew",
                26000, "MAIN_KITCHEN", true, "VEG", "APS", true, 12,
                List.of(new MenuItem.MenuVariant("v-veg", "Veg Stew", 0), new MenuItem.MenuVariant("v-chicken", "Chicken Ishtu", 9000)),
                List.of(new MenuItem.MenuModifier("mod-extra-appam", "Extra Appam (1 pc)", 5500, true)),
                List.of(),
                "https://images.unsplash.com/photo-1589301760014-d929f3979dbc?auto=format&fit=crop&w=640&h=640&q=80");

        ensureItem("showcase-coastal-parotta", tenantId, catBreakfast.getId(), "Malabar Parotta & Pepper Roast",
                "Flaky layered parottas served with Tellicherry black-pepper mushroom or chicken roast",
                36000, "MAIN_KITCHEN", true, "VEG", "MPR", true, 15,
                List.of(new MenuItem.MenuVariant("v-mush", "Mushroom Pepper Roast", 0), new MenuItem.MenuVariant("v-chk", "Chicken Roast", 7000)),
                List.of(), List.of(),
                "https://images.unsplash.com/photo-1565557623262-b51c2513a641?auto=format&fit=crop&w=640&h=640&q=80");

        ensureItem("showcase-coastal-fish", tenantId, id("cat-coastal"), "Alleppey Mango Fish Curry",
                "Fresh seer fish simmered in raw mango, shallots and first-press coconut milk",
                51000, "MAIN_KITCHEN", false, "NON_VEG", "AFC", true, 18,
                List.of(), List.of(new MenuItem.MenuModifier("mod-rice", "Steamed Matta Rice", 9500, true)), List.of(),
                "https://images.unsplash.com/photo-1534422298391-e4f8c172dddb?auto=format&fit=crop&w=640&h=640&q=80");

        ensureItem("showcase-coastal-kaapi", tenantId, catDrinks.getId(), "Kumbakonam Degree Filter Kaapi",
                "Traditional brass-davara South Indian chicory filter coffee frothed to perfection",
                12000, "BEVERAGES", true, "VEG", "FK1", true, 5,
                List.of(new MenuItem.MenuVariant("v-hot", "Hot Davara", 0), new MenuItem.MenuVariant("v-iced", "Iced Kaapi", 3000)),
                List.of(), List.of(),
                "https://images.unsplash.com/photo-1509042239860-f550ce710b93?auto=format&fit=crop&w=640&h=640&q=80");

        ensureItem("showcase-coastal-payasam", tenantId, catDesserts.getId(), "Elaneer Tender Coconut Payasam",
                "Chilled tender coconut pudding finished with roasted cashews and cardamom",
                19000, "DESSERTS", true, "VEG", "ECP", false, 6,
                List.of(), List.of(), List.of(),
                "https://images.unsplash.com/photo-1488477181946-6428a0291777?auto=format&fit=crop&w=640&h=640&q=80");

        ensureStandardCoupons(tenantId);
    }

    private void seedBombayBrasserie(String planId, String passwordHash) {
        String slug = "bombay-brasserie";
        if (tenantRepo.findBySlug(slug).isPresent()) {
            return;
        }
        Tenant tenant = createTenant("showcase-tenant-bombay", "Bombay Brasserie & Bar", slug,
                "Modern Indian & Tapas", "Mumbai", "ACTIVE", "owner@bombaybrasserie.io", "Meera Kapoor", planId, 2, 6);
        ensureHotelSettings("showcase-settings-bombay", tenant.getId(), "Bombay Brasserie & Bar",
                "Bombay Brasserie Hospitality Pvt. Ltd.", "27AABCB4821D1Z8", "BB");
        ensureSubscription("showcase-sub-bombay", tenant.getId(), planId, 799900);
        ensureOwnerAndManager("bombay", tenant.getId(), "owner@bombaybrasserie.io", "Meera Kapoor",
                "manager@bombaybrasserie.io", "Kabir Malhotra", passwordHash,
                List.of(id("showcase-branch-bandra"), id("showcase-branch-parel")));

        Branch bandra = ensureBranch("showcase-branch-bandra", tenant.getId(), "BANDRA", "Bandra West Loft",
                "14th Road, Bandra West, Mumbai", "+91-22-26004411", "12:00 - 00:30",
                List.of("MAIN_KITCHEN", "TANDOOR", "BEVERAGES", "DESSERTS"));
        Branch parel = ensureBranch("showcase-branch-parel", tenant.getId(), "PAREL", "Lower Parel Courtyard",
                "Kamala Mills Compound, Lower Parel, Mumbai", "+91-22-24908822", "12:00 - 00:30",
                List.of("MAIN_KITCHEN", "TANDOOR", "BEVERAGES", "DESSERTS"));

        ensureStations(tenant.getId(), bandra.getId(), bandra.getKitchenStations());
        ensureStations(tenant.getId(), parel.getId(), parel.getKitchenStations());

        FloorSection bLoft = ensureSection("showcase-sec-bandra-loft", tenant.getId(), bandra.getId(), "Loft Dining");
        FloorSection bPatio = ensureSection("showcase-sec-bandra-patio", tenant.getId(), bandra.getId(), "Verandah Bar");
        ensureTable("showcase-tbl-bandra-1", tenant.getId(), bandra.getId(), bLoft, "B1", 2);
        ensureTable("showcase-tbl-bandra-2", tenant.getId(), bandra.getId(), bLoft, "B2", 4);
        ensureTable("showcase-tbl-bandra-3", tenant.getId(), bandra.getId(), bLoft, "B3", 6);
        ensureTable("showcase-tbl-bandra-4", tenant.getId(), bandra.getId(), bPatio, "V1", 4);

        FloorSection pCourt = ensureSection("showcase-sec-parel-court", tenant.getId(), parel.getId(), "Courtyard");
        ensureTable("showcase-tbl-parel-1", tenant.getId(), parel.getId(), pCourt, "P1", 4);
        ensureTable("showcase-tbl-parel-2", tenant.getId(), parel.getId(), pCourt, "P2", 4);
        ensureTable("showcase-tbl-parel-3", tenant.getId(), parel.getId(), pCourt, "P3", 8);

        MenuCategory catPlates = ensureCategory("showcase-cat-bb-plates", tenant.getId(), "Small Plates & Chaat", 1);
        MenuCategory catMains = ensureCategory("showcase-cat-bb-mains", tenant.getId(), "Charcoal & Curries", 2);
        MenuCategory catBreads = ensureCategory("showcase-cat-bb-breads", tenant.getId(), "Artisan Breads & Rice", 3);
        MenuCategory catDrinks = ensureCategory("showcase-cat-bb-drinks", tenant.getId(), "Zero-Proof & Desserts", 4);

        ensureItem("showcase-bb-burrata", tenant.getId(), catPlates.getId(), "Heirloom Burrata Chaat",
                "Creamy burrata over spiced tamarind-date glaze, crispy kale and pomegranate",
                44000, "MAIN_KITCHEN", true, "VEG", "BRC", true, 10,
                List.of(), List.of(new MenuItem.MenuModifier("mod-sev", "Extra Crispy Sev", 3000, true)), List.of(),
                "https://images.unsplash.com/photo-1540189549336-e6e99c3679fe?auto=format&fit=crop&w=640&h=640&q=80");

        ensureItem("showcase-bb-keema", tenant.getId(), catPlates.getId(), "Irani Mutton Keema Sliders",
                "Brioche pav stuffed with spiced slow-cooked lamb keema, mint aioli and pickled onion",
                48000, "MAIN_KITCHEN", false, "NON_VEG", "MKS", true, 14,
                List.of(new MenuItem.MenuVariant("v-2", "2 Sliders", 0), new MenuItem.MenuVariant("v-4", "4 Sliders", 42000)),
                List.of(new MenuItem.MenuModifier("mod-egg", "Sunny Fried Egg", 4500, true)), List.of(),
                "https://images.unsplash.com/photo-1550547660-d9450f859349?auto=format&fit=crop&w=640&h=640&q=80");

        ensureItem("showcase-bb-avocado", tenant.getId(), catPlates.getId(), "Avocado & Edamame Sev Puri",
                "Crisp wheat puris topped with smashed avocado, raw mango salsa and chili-lime crunch",
                32000, "MAIN_KITCHEN", true, "VEG", "ASP", false, 9,
                List.of(), List.of(), List.of(),
                "https://images.unsplash.com/photo-1512621776951-a57141f2eefd?auto=format&fit=crop&w=640&h=640&q=80");

        ensureItem("showcase-bb-truffle", tenant.getId(), catMains.getId(), "Smoked Truffle Butter Chicken",
                "Wood-roasted chicken thigh in smoked makhani sauce finished with black truffle oil",
                54000, "TANDOOR", false, "NON_VEG", "TBC", true, 18,
                List.of(), List.of(), List.of(),
                "https://images.unsplash.com/photo-1603894584373-5ac82b2ae398?auto=format&fit=crop&w=640&h=640&q=80");

        ensureItem("showcase-bb-paneer", tenant.getId(), catMains.getId(), "Kasundi Mustard Paneer Steak",
                "Charred cottage cheese steak brushed with Bengali mustard-honey glaze and charred greens",
                42000, "TANDOOR", true, "VEG", "KPS", true, 15,
                List.of(), List.of(), List.of(),
                "https://images.unsplash.com/photo-1567188040759-fb8a883dc6d8?auto=format&fit=crop&w=640&h=640&q=80");

        ensureItem("showcase-bb-kulcha", tenant.getId(), catBreads.getId(), "Aged Cheddar & Chili Kulcha",
                "Tandoor-baked sourdough kulcha stuffed with mature cheddar and green chili",
                16000, "TANDOOR", true, "VEG", "CCK", true, 8,
                List.of(), List.of(), List.of(),
                "https://images.unsplash.com/photo-1601050690597-df0568f70950?auto=format&fit=crop&w=640&h=640&q=80");

        ensureItem("showcase-bb-spritz", tenant.getId(), catDrinks.getId(), "Kala Khatta Ginger Fizz",
                "Jamun reduction shaken with fresh pressed ginger, lime and sparkling tonic",
                22000, "BEVERAGES", true, "VEG", "KGF", false, 5,
                List.of(), List.of(), List.of(),
                "https://images.unsplash.com/photo-1513558161293-cdaf765ed2fd?auto=format&fit=crop&w=640&h=640&q=80");

        ensureItem("showcase-bb-tresleches", tenant.getId(), catDrinks.getId(), "Cardamom Biscoff Tres Leches",
                "Three-milk sponge soaked in saffron-cardamom cream with lotus biscoff crumble",
                34000, "DESSERTS", true, "EGG", "BTL", true, 7,
                List.of(), List.of(), List.of(),
                "https://images.unsplash.com/photo-1571115177098-24ec42ed204d?auto=format&fit=crop&w=640&h=640&q=80");

        ensureStandardCoupons(tenant.getId());
        ensureFlatCoupon("showcase-cpn-bb150", tenant.getId(), "BOMBAY150", "Bombay Brasserie Flat INR 150 Off",
                "Flat INR 150 off on orders above INR 999", 15000, 99900);
    }

    private void seedNoriAndFlame(String planId, String passwordHash) {
        String slug = "nori-and-flame";
        if (tenantRepo.findBySlug(slug).isPresent()) {
            return;
        }
        Tenant tenant = createTenant("showcase-tenant-nori", "Nori & Flame Izakaya", slug,
                "Pan-Asian & Sushi Bar", "Bengaluru", "ACTIVE", "owner@noriandflame.io", "Kenji Takahashi", planId, 1, 4);
        ensureHotelSettings("showcase-settings-nori", tenant.getId(), "Nori & Flame Izakaya",
                "Nori & Flame Culinary LLP", "29AAACN7731Q1Z4", "NF");
        ensureSubscription("showcase-sub-nori", tenant.getId(), planId, 799900);
        ensureOwnerAndManager("nori", tenant.getId(), "owner@noriandflame.io", "Kenji Takahashi",
                "manager@noriandflame.io", "Sana Verma", passwordHash,
                List.of(id("showcase-branch-lavelle")));

        Branch lavelle = ensureBranch("showcase-branch-lavelle", tenant.getId(), "LAVELLE", "Lavelle Road Studio",
                "42 Lavelle Road, Shanthala Nagar, Bengaluru", "+91-80-49912200", "12:00 - 23:30",
                List.of("MAIN_KITCHEN", "BEVERAGES", "DESSERTS"));
        ensureStations(tenant.getId(), lavelle.getId(), lavelle.getKitchenStations());

        FloorSection counter = ensureSection("showcase-sec-nori-counter", tenant.getId(), lavelle.getId(), "Sushi Counter");
        FloorSection tatami = ensureSection("showcase-sec-nori-tatami", tenant.getId(), lavelle.getId(), "Tatami Lounge");
        ensureTable("showcase-tbl-nori-1", tenant.getId(), lavelle.getId(), counter, "S1", 2);
        ensureTable("showcase-tbl-nori-2", tenant.getId(), lavelle.getId(), counter, "S2", 2);
        ensureTable("showcase-tbl-nori-3", tenant.getId(), lavelle.getId(), tatami, "T1", 4);
        ensureTable("showcase-tbl-nori-4", tenant.getId(), lavelle.getId(), tatami, "T2", 4);
        ensureTable("showcase-tbl-nori-5", tenant.getId(), lavelle.getId(), tatami, "T3", 6);

        MenuCategory catSushi = ensureCategory("showcase-cat-nf-sushi", tenant.getId(), "Signature Maki & Sushi", 1);
        MenuCategory catBao = ensureCategory("showcase-cat-nf-bao", tenant.getId(), "Bao & Robata Grill", 2);
        MenuCategory catRamen = ensureCategory("showcase-cat-nf-ramen", tenant.getId(), "Ramen & Donburi", 3);
        MenuCategory catSweets = ensureCategory("showcase-cat-nf-sweets", tenant.getId(), "Matcha & Desserts", 4);

        ensureItem("showcase-nf-dragon", tenant.getId(), catSushi.getId(), "Crispy Tempura Dragon Roll",
                "Asparagus & crispy prawn tempura rolled with avocado, spicy mayo and unagi glaze",
                58000, "MAIN_KITCHEN", false, "NON_VEG", "TDR", true, 14,
                List.of(new MenuItem.MenuVariant("v-4", "4 Pieces", 0), new MenuItem.MenuVariant("v-8", "8 Pieces", 44000)),
                List.of(new MenuItem.MenuModifier("mod-wasabi", "Fresh Grated Wasabi", 4000, true)), List.of(),
                "https://images.unsplash.com/photo-1579871494447-9811cf80d66c?auto=format&fit=crop&w=640&h=640&q=80");

        ensureItem("showcase-nf-avocado-maki", tenant.getId(), catSushi.getId(), "Truffle Avocado Cream Maki",
                "Avocado, cucumber and cream cheese wrapped in toasted nori with truffle soy",
                46000, "MAIN_KITCHEN", true, "VEG", "TAM", true, 12,
                List.of(new MenuItem.MenuVariant("v-4", "4 Pieces", 0), new MenuItem.MenuVariant("v-8", "8 Pieces", 36000)),
                List.of(), List.of(),
                "https://images.unsplash.com/photo-1617196034796-73dfa7b1fd56?auto=format&fit=crop&w=640&h=640&q=80");

        ensureItem("showcase-nf-bao", tenant.getId(), catBao.getId(), "Gochujang Crispy Tofu Bao",
                "Steamed pillowy gua bao with glazed silken tofu, kimchi slaw and toasted sesame",
                34000, "MAIN_KITCHEN", true, "VEG", "GTB", true, 11,
                List.of(new MenuItem.MenuVariant("v-2", "2 Baos", 0), new MenuItem.MenuVariant("v-3", "3 Baos", 15000)),
                List.of(new MenuItem.MenuModifier("mod-chili", "Crispy Chili Oil", 3000, true)), List.of(),
                "https://images.unsplash.com/photo-1563245372-f21724e3856d?auto=format&fit=crop&w=640&h=640&q=80");

        ensureItem("showcase-nf-gyoza", tenant.getId(), catBao.getId(), "Pan-Seared Edamame Gyoza",
                "Lacy-skirted dumplings filled with edamame, shiitake mushroom and ginger ponzu",
                32000, "MAIN_KITCHEN", true, "VEG", "PEG", false, 12,
                List.of(), List.of(), List.of(),
                "https://images.unsplash.com/photo-1496116218417-1a781b1c416c?auto=format&fit=crop&w=640&h=640&q=80");

        ensureItem("showcase-nf-ramen", tenant.getId(), catRamen.getId(), "12-Hour Spicy Miso Ramen",
                "Rich tare broth, springy wheat noodles, charred corn, ajitama egg and nori",
                52000, "MAIN_KITCHEN", false, "EGG", "SMR", true, 16,
                List.of(new MenuItem.MenuVariant("v-veg", "Shiitake & Tofu", 0), new MenuItem.MenuVariant("v-chk", "Chashu Chicken", 9000)),
                List.of(new MenuItem.MenuModifier("mod-egg", "Extra Ajitama Egg", 5500, true), new MenuItem.MenuModifier("mod-noodles", "Extra Noodles", 9000, true)),
                List.of(),
                "https://images.unsplash.com/photo-1569718212165-3a8278d5f624?auto=format&fit=crop&w=640&h=640&q=80");

        ensureItem("showcase-nf-matcha", tenant.getId(), catSweets.getId(), "Uji Matcha Yuzu Latte",
                "Ceremonial grade Japanese matcha whisked over oat milk and yuzu blossom syrup",
                26000, "BEVERAGES", true, "VEG", "MYL", true, 5,
                List.of(new MenuItem.MenuVariant("v-iced", "Iced", 0), new MenuItem.MenuVariant("v-hot", "Hot", 0)),
                List.of(), List.of(),
                "https://images.unsplash.com/photo-1515823064-d6e0c04616a7?auto=format&fit=crop&w=640&h=640&q=80");

        ensureItem("showcase-nf-cheesecake", tenant.getId(), catSweets.getId(), "Basque Matcha Cheesecake",
                "Caramelized burnt-top matcha cheesecake served with black sesame cream",
                36000, "DESSERTS", true, "EGG", "BMC", false, 6,
                List.of(), List.of(), List.of(),
                "https://images.unsplash.com/photo-1533134242443-d4fd215305ad?auto=format&fit=crop&w=640&h=640&q=80");

        ensureStandardCoupons(tenant.getId());
        ensurePercentCoupon("showcase-cpn-nori15", tenant.getId(), "NORI15", "Izakaya 15% Off",
                "15% off Pan-Asian & Sushi orders above INR 700", 15, 70000, 30000);
    }

    private void seedFornoRustico(String planId, String passwordHash) {
        String slug = "forno-rustico";
        if (tenantRepo.findBySlug(slug).isPresent()) {
            return;
        }
        Tenant tenant = createTenant("showcase-tenant-forno", "Forno Rustico Pizzeria", slug,
                "Neapolitan Wood-Fired Kitchen", "Hyderabad", "ACTIVE", "owner@forno.io", "Luca Rossi", planId, 1, 4);
        ensureHotelSettings("showcase-settings-forno", tenant.getId(), "Forno Rustico Pizzeria",
                "Forno Rustico Artisanal Foods Pvt. Ltd.", "36AAACF5109E1Z1", "FR");
        ensureSubscription("showcase-sub-forno", tenant.getId(), planId, 799900);
        ensureOwnerAndManager("forno", tenant.getId(), "owner@forno.io", "Luca Rossi",
                "manager@forno.io", "Devika Reddy", passwordHash,
                List.of(id("showcase-branch-jubilee")));

        Branch jubilee = ensureBranch("showcase-branch-jubilee", tenant.getId(), "JUBILEE", "Jubilee Hills Terrace",
                "Road No. 45, Jubilee Hills, Hyderabad", "+91-40-23557788", "11:30 - 23:30",
                List.of("MAIN_KITCHEN", "BEVERAGES", "DESSERTS"));
        ensureStations(tenant.getId(), jubilee.getId(), jubilee.getKitchenStations());

        FloorSection patio = ensureSection("showcase-sec-forno-patio", tenant.getId(), jubilee.getId(), "Wood-Fired Patio");
        FloorSection trattoria = ensureSection("showcase-sec-forno-indoor", tenant.getId(), jubilee.getId(), "Indoor Trattoria");
        ensureTable("showcase-tbl-forno-1", tenant.getId(), jubilee.getId(), patio, "P1", 2);
        ensureTable("showcase-tbl-forno-2", tenant.getId(), jubilee.getId(), patio, "P2", 4);
        ensureTable("showcase-tbl-forno-3", tenant.getId(), jubilee.getId(), patio, "P3", 6);
        ensureTable("showcase-tbl-forno-4", tenant.getId(), jubilee.getId(), trattoria, "I1", 4);
        ensureTable("showcase-tbl-forno-5", tenant.getId(), jubilee.getId(), trattoria, "I2", 6);

        MenuCategory catAntipasti = ensureCategory("showcase-cat-fr-antipasti", tenant.getId(), "Antipasti & Garlic Bread", 1);
        MenuCategory catPizza = ensureCategory("showcase-cat-fr-pizza", tenant.getId(), "Neapolitan Wood-Fired Pizzas", 2);
        MenuCategory catPasta = ensureCategory("showcase-cat-fr-pasta", tenant.getId(), "Handmade Pasta", 3);
        MenuCategory catDolci = ensureCategory("showcase-cat-fr-dolci", tenant.getId(), "Dolci & Spritz", 4);

        List<MenuItem.AddonGroup> pizzaAddons = List.of(
                new MenuItem.AddonGroup("grp-fr-crust", "Crust & Cheese Upgrades", 0, 3, List.of(
                        new MenuItem.AddonOption("opt-bufala", "Fresh Mozzarella di Bufala", 9000, Map.of("v-lg", 14000L), true),
                        new MenuItem.AddonOption("opt-truffle", "Black Truffle Drizzle", 8000, Map.of("v-lg", 12000L), true),
                        new MenuItem.AddonOption("opt-hot-honey", "Chili Hot Honey Glaze", 4500, Map.of(), true)
                ))
        );

        ensureItem("showcase-fr-bruschetta", tenant.getId(), catAntipasti.getId(), "Stracciatella & Pesto Bruschetta",
                "Wood-toasted sourdough rubbed with roasted garlic, basil pesto and vine tomatoes",
                31000, "MAIN_KITCHEN", true, "VEG", "SPB", false, 9,
                List.of(), List.of(), List.of(),
                "https://images.unsplash.com/photo-1572695157366-5e585ab2b69f?auto=format&fit=crop&w=640&h=640&q=80");

        ensureItem("showcase-fr-margherita", tenant.getId(), catPizza.getId(), "Classic Margherita DOP",
                "48-hour fermented sourdough, San Marzano tomato sauce, fior di latte and sweet basil",
                38000, "MAIN_KITCHEN", true, "VEG", "MGD", true, 12,
                List.of(new MenuItem.MenuVariant("v-md", "10-inch Personal", 0), new MenuItem.MenuVariant("v-lg", "14-inch Sharing", 24000)),
                List.of(), pizzaAddons,
                "https://images.unsplash.com/photo-1574071318508-1cdbab80d002?auto=format&fit=crop&w=640&h=640&q=80");

        ensureItem("showcase-fr-funghi", tenant.getId(), catPizza.getId(), "Truffle Funghi Bianca",
                "Wild cremini mushrooms, caramelized onions, thyme, roasted garlic cream and parmesan",
                49000, "MAIN_KITCHEN", true, "VEG", "TFB", true, 14,
                List.of(new MenuItem.MenuVariant("v-md", "10-inch Personal", 0), new MenuItem.MenuVariant("v-lg", "14-inch Sharing", 26000)),
                List.of(), pizzaAddons,
                "https://images.unsplash.com/photo-1513104890138-7c749659a591?auto=format&fit=crop&w=640&h=640&q=80");

        ensureItem("showcase-fr-diavola", tenant.getId(), catPizza.getId(), "Spicy Pepperoni Diavola",
                "Crisp smoked chicken pepperoni, Calabrian chilies, San Marzano tomato and oregano",
                52000, "MAIN_KITCHEN", false, "NON_VEG", "SPD", true, 14,
                List.of(new MenuItem.MenuVariant("v-md", "10-inch Personal", 0), new MenuItem.MenuVariant("v-lg", "14-inch Sharing", 28000)),
                List.of(), pizzaAddons,
                "https://images.unsplash.com/photo-1628840042765-356cda07504e?auto=format&fit=crop&w=640&h=640&q=80");

        ensureItem("showcase-fr-pasta", tenant.getId(), catPasta.getId(), "Rigatoni Alla Vodka",
                "Al-dente rigatoni tossed in spicy slow-simmered tomato cream, basil and aged parmesan",
                44000, "MAIN_KITCHEN", true, "VEG", "RAV", true, 15,
                List.of(), List.of(new MenuItem.MenuModifier("mod-burrata", "Top with Whole Burrata", 16000, true)), List.of(),
                "https://images.unsplash.com/photo-1621996346565-e3dbc646d9a9?auto=format&fit=crop&w=640&h=640&q=80");

        ensureItem("showcase-fr-spritz", tenant.getId(), catDolci.getId(), "Sicilian Blood Orange Spritz",
                "Sparkling blood orange botanicals with rosemary sprig and crushed citrus ice",
                21000, "BEVERAGES", true, "VEG", "BOS", false, 4,
                List.of(), List.of(), List.of(),
                "https://images.unsplash.com/photo-1513558161293-cdaf765ed2fd?auto=format&fit=crop&w=640&h=640&q=80");

        ensureItem("showcase-fr-tiramisu", tenant.getId(), catDolci.getId(), "Espresso Mascarpone Tiramisu",
                "Savoiardi biscuits soaked in dark roast espresso layered with whipped mascarpone",
                32000, "DESSERTS", true, "EGG", "EMT", true, 6,
                List.of(), List.of(), List.of(),
                "https://images.unsplash.com/photo-1571877227200-a0d98ea607e9?auto=format&fit=crop&w=640&h=640&q=80");

        ensureStandardCoupons(tenant.getId());
        ensureFlatCoupon("showcase-cpn-forno200", tenant.getId(), "FORNO200", "Forno Feast INR 200 Off",
                "Flat INR 200 off wood-fired orders above INR 1,000", 20000, 100000);
    }

    private Tenant createTenant(String keyId, String name, String slug, String category, String region,
                                String status, String ownerEmail, String ownerName, String planId,
                                int branchCount, int deviceCount) {
        Tenant t = new Tenant();
        t.setId(id(keyId));
        t.setName(name);
        t.setSlug(slug);
        t.setCategory(category);
        t.setRegion(region);
        t.setStatus(status);
        t.setOwnerEmail(ownerEmail);
        t.setOwnerName(ownerName);
        t.setPlanId(planId);
        t.setBranchCount(branchCount);
        t.setDeviceCount(deviceCount);
        return tenantRepo.save(t);
    }

    private void ensureHotelSettings(String keyId, String tenantId, String businessName, String legalName,
                                     String taxId, String prefix) {
        String docId = id(keyId);
        if (hotelRepo.existsById(docId)) return;
        HotelSettings hs = new HotelSettings();
        hs.setId(docId);
        hs.setTenantId(tenantId);
        hs.setBusinessName(businessName);
        hs.setLegalName(legalName);
        hs.setTaxId(taxId);
        hs.setReceiptHeader(businessName.toUpperCase());
        hs.setReceiptFooter("Thank you for dining with us!");
        hs.setInvoicePrefix(prefix);
        hotelRepo.save(hs);
    }

    private void ensureSubscription(String keyId, String tenantId, String planId, long amountMinor) {
        String docId = id(keyId);
        if (subscriptionRepo.existsById(docId)) return;
        Subscription sub = new Subscription();
        sub.setId(docId);
        sub.setTenantId(tenantId);
        sub.setPlanId(planId);
        sub.setStatus("ACTIVE");
        sub.setBillingInterval("MONTHLY");
        sub.setCurrentPeriodStart(Instant.now().minus(10, ChronoUnit.DAYS));
        sub.setCurrentPeriodEnd(Instant.now().plus(20, ChronoUnit.DAYS));
        sub.setAmountMinor(amountMinor);
        subscriptionRepo.save(sub);
    }

    private void ensureOwnerAndManager(String keyPrefix, String tenantId, String ownerEmail, String ownerName,
                                       String managerEmail, String managerName, String hash, List<String> branchIds) {
        if (userRepo.findByEmailNormalized(ownerEmail).isEmpty()) {
            UserAccount owner = new UserAccount();
            owner.setId(id("showcase-user-owner-" + keyPrefix));
            owner.setEmailNormalized(ownerEmail);
            owner.setFullName(ownerName);
            owner.setPhone("+91-9830000001");
            owner.setPasswordHash(hash);
            userRepo.save(owner);

            Membership m = new Membership();
            m.setId(id("showcase-mem-owner-" + keyPrefix));
            m.setUserId(owner.getId());
            m.setTenantId(tenantId);
            m.setBranchIds(branchIds);
            m.setDefaultBranchId(branchIds.getFirst());
            m.setRole(PermissionCatalog.HOTEL_ADMIN);
            m.setPermissions(PermissionCatalog.defaultPermissionsForRole(PermissionCatalog.HOTEL_ADMIN));
            m.setMaxDiscountPercent(100);
            m.setMaxRefundMinor(10_000_000);
            membershipRepo.save(m);
        }
        if (userRepo.findByEmailNormalized(managerEmail).isEmpty()) {
            UserAccount mgr = new UserAccount();
            mgr.setId(id("showcase-user-mgr-" + keyPrefix));
            mgr.setEmailNormalized(managerEmail);
            mgr.setFullName(managerName);
            mgr.setPhone("+91-9830000002");
            mgr.setPasswordHash(hash);
            userRepo.save(mgr);

            Membership m = new Membership();
            m.setId(id("showcase-mem-mgr-" + keyPrefix));
            m.setUserId(mgr.getId());
            m.setTenantId(tenantId);
            m.setBranchIds(branchIds);
            m.setDefaultBranchId(branchIds.getFirst());
            m.setRole(PermissionCatalog.HOTEL_MANAGER);
            m.setPermissions(PermissionCatalog.defaultPermissionsForRole(PermissionCatalog.HOTEL_MANAGER));
            m.setMaxDiscountPercent(20);
            m.setMaxRefundMinor(250_000);
            membershipRepo.save(m);
        }
    }

    private Branch ensureBranch(String keyId, String tenantId, String code, String name, String address,
                                String phone, String businessHours, List<String> stations) {
        String docId = id(keyId);
        return branchRepo.findById(docId).orElseGet(() -> {
            Branch b = new Branch();
            b.setId(docId);
            b.setTenantId(tenantId);
            b.setCode(code);
            b.setName(name);
            b.setAddress(address);
            b.setPhone(phone);
            b.setBusinessHours(businessHours);
            b.setKitchenStations(stations);
            b.setDeviceCount(4);
            return branchRepo.save(b);
        });
    }

    private void ensureStations(String tenantId, String branchId, List<String> stations) {
        for (String st : stations) {
            String docId = id("showcase-station-" + branchId + "-" + st);
            if (stationRepo.existsById(docId)) continue;
            KitchenStation ks = new KitchenStation();
            ks.setId(docId);
            ks.setTenantId(tenantId);
            ks.setBranchId(branchId);
            ks.setCode(st);
            ks.setName(st.replace('_', ' '));
            ks.setTargetPrepMinutes("BEVERAGES".equals(st) ? 6 : ("TANDOOR".equals(st) ? 14 : 16));
            stationRepo.save(ks);
        }
    }

    private FloorSection ensureSection(String keyId, String tenantId, String branchId, String name) {
        String docId = id(keyId);
        return sectionRepo.findById(docId).orElseGet(() -> {
            FloorSection s = new FloorSection();
            s.setId(docId);
            s.setTenantId(tenantId);
            s.setBranchId(branchId);
            s.setName(name);
            return sectionRepo.save(s);
        });
    }

    private void ensureTable(String keyId, String tenantId, String branchId, FloorSection sec,
                             String tableNumber, int capacity) {
        String docId = id(keyId);
        if (tableRepo.existsById(docId)) return;
        DiningTable t = new DiningTable();
        t.setId(docId);
        t.setTenantId(tenantId);
        t.setBranchId(branchId);
        t.setSectionId(sec.getId());
        t.setSectionName(sec.getName());
        t.setTableNumber(tableNumber);
        t.setCapacity(capacity);
        t.setStatus("AVAILABLE");
        tableRepo.save(t);
    }

    private MenuCategory ensureCategory(String keyId, String tenantId, String name, int sortOrder) {
        String docId = id(keyId);
        return categoryRepo.findById(docId).orElseGet(() -> {
            MenuCategory c = new MenuCategory();
            c.setId(docId);
            c.setTenantId(tenantId);
            c.setName(name);
            c.setSortOrder(sortOrder);
            return categoryRepo.save(c);
        });
    }

    private void ensureItem(String keyId, String tenantId, String categoryId, String name, String desc,
                            long priceMinor, String station, boolean veg, String dietaryType, String shortCode,
                            boolean favorite, int prepMins, List<MenuItem.MenuVariant> variants,
                            List<MenuItem.MenuModifier> modifiers, List<MenuItem.AddonGroup> addonGroups,
                            String imageUrl) {
        String docId = id(keyId);
        if (menuItemRepo.existsById(docId)) return;
        MenuItem mi = new MenuItem();
        mi.setId(docId);
        mi.setTenantId(tenantId);
        mi.setCategoryId(categoryId);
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
        menuItemRepo.save(mi);
    }

    private void ensureStandardCoupons(String tenantId) {
        ensurePercentCoupon("showcase-cpn-welcome-" + tenantId, tenantId, "WELCOME10",
                "Welcome 10% Off", "10% off on your order", 10, 0L, 0L);
        ensureFlatCoupon("showcase-cpn-feast-" + tenantId, tenantId, "FEAST100",
                "Feast Flat INR 100 Off", "Flat INR 100 off on orders above INR 500", 10000L, 50000L);
    }

    private void ensurePercentCoupon(String keyId, String tenantId, String code, String title,
                                     String description, int percentOff, long minOrderMinor, long maxDiscountMinor) {
        if (promoCouponRepo.findByTenantIdAndCodeIgnoreCase(tenantId, code).isPresent()) return;
        PromoCoupon c = new PromoCoupon();
        c.setId(id(keyId));
        c.setTenantId(tenantId);
        c.setCode(code);
        c.setTitle(title);
        c.setDescription(description);
        c.setDiscountType("PERCENT");
        c.setPercentOff(percentOff);
        c.setMinOrderMinor(minOrderMinor);
        c.setMaxDiscountMinor(maxDiscountMinor);
        c.setActive(true);
        promoCouponRepo.save(c);
    }

    private void ensureFlatCoupon(String keyId, String tenantId, String code, String title,
                                  String description, long flatOffMinor, long minOrderMinor) {
        if (promoCouponRepo.findByTenantIdAndCodeIgnoreCase(tenantId, code).isPresent()) return;
        PromoCoupon c = new PromoCoupon();
        c.setId(id(keyId));
        c.setTenantId(tenantId);
        c.setCode(code);
        c.setTitle(title);
        c.setDescription(description);
        c.setDiscountType("FLAT");
        c.setFlatOffMinor(flatOffMinor);
        c.setMinOrderMinor(minOrderMinor);
        c.setActive(true);
        promoCouponRepo.save(c);
    }
}
