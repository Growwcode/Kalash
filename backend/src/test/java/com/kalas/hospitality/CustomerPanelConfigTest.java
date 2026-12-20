package com.kalas.hospitality;

import com.kalas.hospitality.config.CustomerPanelProperties;
import com.kalas.hospitality.controller.CustomerPublicController;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;

class CustomerPanelConfigTest {

    @Test
    void returnsBackendManagedCustomerPanelDefaults() {
        CustomerPanelProperties props = new CustomerPanelProperties();
        CustomerPublicController controller = new CustomerPublicController(
                null, null, null, null, props, "development"
        );

        var response = controller.customerPanelConfig();
        assertNotNull(response.meta());
        Map<String, Object> data = response.data();
        assertEquals("customer", data.get("panelId"));
        assertEquals("Kalas Customer Portal", data.get("panelName"));
        assertEquals("", data.get("wsUrl"));
        assertEquals(List.of("CUSTOMER"), data.get("allowedRoles"));
        assertEquals("localStorage", data.get("tokenStorage"));
        assertEquals(120, data.get("idleTimeoutMinutes"));
        assertEquals("897cd8f1884d3d06e7adac06022c82da", data.get("panelSalt"));
        assertEquals(true, data.get("enableDemoLogin"));
    }

    @Test
    void disablesDemoLoginInProductionUnlessExplicitlyEnabled() {
        CustomerPanelProperties props = new CustomerPanelProperties();
        props.setTokenStorage("sessionStorage");
        props.setAllowedRoles("CUSTOMER, VIP_CUSTOMER");

        CustomerPublicController prodController = new CustomerPublicController(
                null, null, null, null, props, "production"
        );
        Map<String, Object> prodData = prodController.customerPanelConfig().data();
        assertEquals(false, prodData.get("enableDemoLogin"));
        assertEquals("sessionStorage", prodData.get("tokenStorage"));
        assertEquals(List.of("CUSTOMER", "VIP_CUSTOMER"), prodData.get("allowedRoles"));

        props.setEnableDemoLogin(true);
        assertEquals(true, prodController.customerPanelConfig().data().get("enableDemoLogin"));
    }
}
