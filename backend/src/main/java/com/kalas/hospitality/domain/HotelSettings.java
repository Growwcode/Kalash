package com.kalas.hospitality.domain;

import org.springframework.data.mongodb.core.mapping.Document;

import java.util.ArrayList;
import java.util.List;

@Document(collection = "hotels")
public class HotelSettings extends BaseTenantDocument {
    public static class PrinterRouteConfig {
        private String stationCode = "BILLING_DESK";
        private String printerName = "Main Thermal 80mm";
        private String printerIp = "192.168.1.201";
        private String paperWidth = "80mm";
        private boolean autoPrint = true;
        private boolean enabled = true;

        public PrinterRouteConfig() {}

        public PrinterRouteConfig(String stationCode, String printerName, String printerIp, String paperWidth, boolean autoPrint, boolean enabled) {
            this.stationCode = stationCode;
            this.printerName = printerName;
            this.printerIp = printerIp;
            this.paperWidth = paperWidth;
            this.autoPrint = autoPrint;
            this.enabled = enabled;
        }

        public String getStationCode() { return stationCode; }
        public void setStationCode(String stationCode) { this.stationCode = stationCode; }
        public String getPrinterName() { return printerName; }
        public void setPrinterName(String printerName) { this.printerName = printerName; }
        public String getPrinterIp() { return printerIp; }
        public void setPrinterIp(String printerIp) { this.printerIp = printerIp; }
        public String getPaperWidth() { return paperWidth; }
        public void setPaperWidth(String paperWidth) { this.paperWidth = paperWidth; }
        public boolean isAutoPrint() { return autoPrint; }
        public void setAutoPrint(boolean autoPrint) { this.autoPrint = autoPrint; }
        public boolean isEnabled() { return enabled; }
        public void setEnabled(boolean enabled) { this.enabled = enabled; }
    }

    public static class AggregatorConfig {
        private boolean swiggyEnabled = false;
        private boolean zomatoEnabled = false;
        private boolean ondcEnabled = false;
        private int aggregatorMarkupPercent = 15;
        private boolean autoAcceptOrders = false;

        public boolean isSwiggyEnabled() { return swiggyEnabled; }
        public void setSwiggyEnabled(boolean swiggyEnabled) { this.swiggyEnabled = swiggyEnabled; }
        public boolean isZomatoEnabled() { return zomatoEnabled; }
        public void setZomatoEnabled(boolean zomatoEnabled) { this.zomatoEnabled = zomatoEnabled; }
        public boolean isOndcEnabled() { return ondcEnabled; }
        public void setOndcEnabled(boolean ondcEnabled) { this.ondcEnabled = ondcEnabled; }
        public int getAggregatorMarkupPercent() { return aggregatorMarkupPercent; }
        public void setAggregatorMarkupPercent(int aggregatorMarkupPercent) { this.aggregatorMarkupPercent = aggregatorMarkupPercent; }
        public boolean isAutoAcceptOrders() { return autoAcceptOrders; }
        public void setAutoAcceptOrders(boolean autoAcceptOrders) { this.autoAcceptOrders = autoAcceptOrders; }
    }

    private String businessName;
    private String legalName;
    private String taxId;
    private String currency = "INR";
    private String timezone = "Asia/Kolkata";
    private int defaultTaxRateBps = 500; // 5.00%
    private int serviceChargeBps = 500; // 5.00%
    private String receiptHeader;
    private String receiptFooter;
    private String invoicePrefix = "INV";
    private int maxManagerDiscountPercent = 20;
    private long maxManagerRefundMinor = 250000; // INR 2500.00
    private List<PrinterRouteConfig> printerRoutes = new ArrayList<>();
    private AggregatorConfig aggregators = new AggregatorConfig();

    public String getBusinessName() { return businessName; }
    public void setBusinessName(String businessName) { this.businessName = businessName; }
    public String getLegalName() { return legalName; }
    public void setLegalName(String legalName) { this.legalName = legalName; }
    public String getTaxId() { return taxId; }
    public void setTaxId(String taxId) { this.taxId = taxId; }
    public String getCurrency() { return currency; }
    public void setCurrency(String currency) { this.currency = currency; }
    public String getTimezone() { return timezone; }
    public void setTimezone(String timezone) { this.timezone = timezone; }
    public int getDefaultTaxRateBps() { return defaultTaxRateBps; }
    public void setDefaultTaxRateBps(int defaultTaxRateBps) { this.defaultTaxRateBps = defaultTaxRateBps; }
    public int getServiceChargeBps() { return serviceChargeBps; }
    public void setServiceChargeBps(int serviceChargeBps) { this.serviceChargeBps = serviceChargeBps; }
    public String getReceiptHeader() { return receiptHeader; }
    public void setReceiptHeader(String receiptHeader) { this.receiptHeader = receiptHeader; }
    public String getReceiptFooter() { return receiptFooter; }
    public void setReceiptFooter(String receiptFooter) { this.receiptFooter = receiptFooter; }
    public String getInvoicePrefix() { return invoicePrefix; }
    public void setInvoicePrefix(String invoicePrefix) { this.invoicePrefix = invoicePrefix; }
    public int getMaxManagerDiscountPercent() { return maxManagerDiscountPercent; }
    public void setMaxManagerDiscountPercent(int maxManagerDiscountPercent) { this.maxManagerDiscountPercent = maxManagerDiscountPercent; }
    public long getMaxManagerRefundMinor() { return maxManagerRefundMinor; }
    public void setMaxManagerRefundMinor(long maxManagerRefundMinor) { this.maxManagerRefundMinor = maxManagerRefundMinor; }
    public List<PrinterRouteConfig> getPrinterRoutes() { return printerRoutes; }
    public void setPrinterRoutes(List<PrinterRouteConfig> printerRoutes) { this.printerRoutes = printerRoutes != null ? printerRoutes : new ArrayList<>(); }
    public AggregatorConfig getAggregators() { return aggregators; }
    public void setAggregators(AggregatorConfig aggregators) { this.aggregators = aggregators != null ? aggregators : new AggregatorConfig(); }
}
