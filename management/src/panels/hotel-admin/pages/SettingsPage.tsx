import React, { useEffect, useState } from 'react';
import { LocateFixed, MapPin, Plus, Printer, Receipt, Save, Trash2 } from 'lucide-react';
import { EmptyState, PageHeader, useAuth } from '../../../core/ui';
import type { KalasApiClient } from '../../../core/api';
import { formatMoneyMinor } from '../../../core/permissions';
import type { AggregatorConfigDto, BranchDto, HotelSettingsDto, PrinterRouteConfigDto } from '../../../core/contracts';

export function SettingsPage({
  api,
  settings,
  onSettingsChange,
  onReload,
  pushToast,
}: {
  api: KalasApiClient;
  settings: HotelSettingsDto | null;
  onSettingsChange: (next: HotelSettingsDto) => void;
  onReload: () => Promise<void>;
  pushToast: (msg: string, kind?: 'info' | 'success' | 'error') => void;
}) {
  const { branches, activeBranchId, refreshProfile } = useAuth();
  const activeBranch = branches.find((b) => b.id === activeBranchId) ?? branches[0] ?? null;

  const [saving, setSaving] = useState(false);
  const [savingGeo, setSavingGeo] = useState(false);
  const [locating, setLocating] = useState(false);
  const [geoEnabled, setGeoEnabled] = useState(Boolean(activeBranch?.qrGeofenceEnabled));
  const [geoLat, setGeoLat] = useState(activeBranch?.latitude !== undefined && activeBranch?.latitude !== null ? String(activeBranch.latitude) : '');
  const [geoLng, setGeoLng] = useState(activeBranch?.longitude !== undefined && activeBranch?.longitude !== null ? String(activeBranch.longitude) : '');
  const [geoRadius, setGeoRadius] = useState(String(activeBranch?.qrRadiusMeters ?? 100));

  useEffect(() => {
    setGeoEnabled(Boolean(activeBranch?.qrGeofenceEnabled));
    setGeoLat(activeBranch?.latitude !== undefined && activeBranch?.latitude !== null ? String(activeBranch.latitude) : '');
    setGeoLng(activeBranch?.longitude !== undefined && activeBranch?.longitude !== null ? String(activeBranch.longitude) : '');
    setGeoRadius(String(activeBranch?.qrRadiusMeters ?? 100));
  }, [activeBranch?.id, activeBranch?.qrGeofenceEnabled, activeBranch?.latitude, activeBranch?.longitude, activeBranch?.qrRadiusMeters]);

  const handleUseCurrentLocation = () => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      pushToast('Geolocation is not supported in this browser.', 'error');
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGeoLat(pos.coords.latitude.toFixed(6));
        setGeoLng(pos.coords.longitude.toFixed(6));
        setLocating(false);
        pushToast('Captured current restaurant coordinates.', 'success');
      },
      (err) => {
        setLocating(false);
        pushToast(err.message || 'Could not read current location.', 'error');
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const handleSaveGeofence = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeBranch) return;
    const lat = geoLat.trim() === '' ? null : Number(geoLat);
    const lng = geoLng.trim() === '' ? null : Number(geoLng);
    const radius = Math.round(Number(geoRadius));
    if (geoEnabled && (lat === null || lng === null || !Number.isFinite(lat) || !Number.isFinite(lng))) {
      pushToast('Enter valid latitude & longitude (or click Use Current Location) before enabling QR radius check.', 'error');
      return;
    }
    if (!Number.isFinite(radius) || radius < 10 || radius > 5000) {
      pushToast('QR radius must be between 10 and 5000 meters.', 'error');
      return;
    }
    setSavingGeo(true);
    try {
      await api.patch<BranchDto>(`/api/v1/branches/${encodeURIComponent(activeBranch.id)}`, {
        latitude: lat,
        longitude: lng,
        qrRadiusMeters: radius,
        qrGeofenceEnabled: geoEnabled,
      });
      await refreshProfile();
      pushToast(`QR radius settings saved for ${activeBranch.name}`, 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Unable to save QR radius settings', 'error');
    } finally {
      setSavingGeo(false);
    }
  };

  if (!settings) {
    return (
      <>
        <PageHeader
          title="Tax & Receipt Settings"
          subtitle="Business details, GST, receipt footer, and limits"
        />
        <EmptyState
          title="Settings not loaded"
          description="Verify the backend server is reachable and refresh."
          action={
            <button type="button" className="k-btn k-btn-primary" onClick={() => void onReload()}>
              Retry
            </button>
          }
        />
      </>
    );
  }

  const taxPercent = (settings.defaultTaxRateBps ?? 500) / 100;
  const servicePercent = (settings.serviceChargeBps ?? 0) / 100;
  const printerRoutes: PrinterRouteConfigDto[] = settings.printerRoutes ?? [];
  const aggregators: AggregatorConfigDto = settings.aggregators ?? {
    swiggyEnabled: false,
    zomatoEnabled: false,
    ondcEnabled: false,
    aggregatorMarkupPercent: 15,
    autoAcceptOrders: false,
  };

  const updatePrinter = (idx: number, patch: Partial<PrinterRouteConfigDto>) => {
    const next = printerRoutes.map((p, i) => (i === idx ? { ...p, ...patch } : p));
    onSettingsChange({ ...settings, printerRoutes: next });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const updated = await api.patch<HotelSettingsDto>('/api/v1/business/settings', settings);
      onSettingsChange(updated);
      pushToast('Business & receipt settings saved', 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Unable to save settings', 'error');
    } finally {
      setSaving(false);
    }
  };

  const sampleSubtotal = 50000;
  const sampleSvc = Math.round((sampleSubtotal * (settings.serviceChargeBps || 0)) / 10000);
  const sampleTax = Math.round((sampleSubtotal * (settings.defaultTaxRateBps || 0)) / 10000);
  const sampleTotal = sampleSubtotal + sampleSvc + sampleTax;

  return (
    <>
      <PageHeader
        title="Tax & Receipt Settings"
        subtitle="Business details, GST, receipt footer, and limits"
      />

      <div className="k-grid k-grid-2" style={{ alignItems: 'start' }}>
        <form className="k-card" onSubmit={handleSubmit}>
          <h3 className="k-card-title">1. Hotel Identity & Tax Rules</h3>
          <div className="k-grid k-grid-2">
            <div className="k-field">
              <label className="k-label">Brand / Display Name</label>
              <input
                className="k-input"
                required
                value={settings.businessName || ''}
                onChange={(e) => onSettingsChange({ ...settings, businessName: e.target.value })}
              />
            </div>
            <div className="k-field">
              <label className="k-label">Registered Legal Name (on Invoice)</label>
              <input
                className="k-input"
                placeholder="e.g. Saffron Hospitality Pvt. Ltd."
                value={settings.legalName || ''}
                onChange={(e) => onSettingsChange({ ...settings, legalName: e.target.value })}
              />
            </div>
            <div className="k-field">
              <label className="k-label">GSTIN / Tax ID</label>
              <input
                className="k-input"
                placeholder="e.g. 27AABCU9603R1ZM"
                value={settings.taxId || ''}
                onChange={(e) => onSettingsChange({ ...settings, taxId: e.target.value })}
              />
            </div>
            <div className="k-field">
              <label className="k-label">Invoice Number Prefix</label>
              <input
                className="k-input"
                placeholder="INV"
                value={settings.invoicePrefix || ''}
                onChange={(e) => onSettingsChange({ ...settings, invoicePrefix: e.target.value.toUpperCase() })}
              />
            </div>
            <div className="k-field">
              <label className="k-label">Default GST / Tax (%)</label>
              <input
                className="k-input"
                type="number"
                step="0.25"
                min={0}
                max={40}
                value={taxPercent}
                onChange={(e) =>
                  onSettingsChange({
                    ...settings,
                    defaultTaxRateBps: Math.max(0, Math.round((Number(e.target.value) || 0) * 100)),
                  })
                }
              />
            </div>
            <div className="k-field">
              <label className="k-label">Service Charge (%)</label>
              <input
                className="k-input"
                type="number"
                step="0.25"
                min={0}
                max={25}
                value={servicePercent}
                onChange={(e) =>
                  onSettingsChange({
                    ...settings,
                    serviceChargeBps: Math.max(0, Math.round((Number(e.target.value) || 0) * 100)),
                  })
                }
              />
            </div>
            <div className="k-field">
              <label className="k-label">Currency</label>
              <select
                className="k-select"
                value={settings.currency || 'INR'}
                onChange={(e) => onSettingsChange({ ...settings, currency: e.target.value })}
              >
                <option value="INR">INR (₹)</option>
                <option value="USD">USD ($)</option>
                <option value="EUR">EUR (€)</option>
                <option value="AED">AED</option>
              </select>
            </div>
            <div className="k-field">
              <label className="k-label">Timezone</label>
              <select
                className="k-select"
                value={settings.timezone || 'Asia/Kolkata'}
                onChange={(e) => onSettingsChange({ ...settings, timezone: e.target.value })}
              >
                <option value="Asia/Kolkata">Asia/Kolkata (IST)</option>
                <option value="Asia/Dubai">Asia/Dubai (GST)</option>
                <option value="Europe/London">Europe/London</option>
                <option value="America/New_York">America/New_York</option>
              </select>
            </div>
          </div>

          <h3 className="k-card-title" style={{ marginTop: 14, paddingTop: 14, borderTop: '1px solid var(--border)' }}>
            2. Printed Bill Header &amp; Footer
          </h3>
          <div className="k-field">
            <label className="k-label">Receipt Header Line</label>
            <input
              className="k-input"
              placeholder="e.g. Authentic Regional Kitchen · FSSAI #115240000012"
              value={settings.receiptHeader || ''}
              onChange={(e) => onSettingsChange({ ...settings, receiptHeader: e.target.value })}
            />
          </div>
          <div className="k-field">
            <label className="k-label">Receipt Footer Message</label>
            <input
              className="k-input"
              placeholder="e.g. Thank you for dining with us! Visit again."
              value={settings.receiptFooter || ''}
              onChange={(e) => onSettingsChange({ ...settings, receiptFooter: e.target.value })}
            />
          </div>

          <div style={{ marginTop: 14, paddingTop: 14, borderTop: '1px solid var(--border)' }}>
            <div className="k-between" style={{ marginBottom: 8 }}>
              <h3 className="k-card-title" style={{ margin: 0 }}>3. Kitchen &amp; Billing Thermal Printers</h3>
              <button
                type="button"
                className="k-btn k-btn-sm"
                onClick={() =>
                  onSettingsChange({
                    ...settings,
                    printerRoutes: [
                      ...printerRoutes,
                      {
                        stationCode: 'MAIN_KITCHEN',
                        printerName: `Station Printer ${printerRoutes.length + 1}`,
                        printerIp: '192.168.1.210',
                        paperWidth: '80mm',
                        autoPrint: true,
                        enabled: true,
                      },
                    ],
                  })
                }
              >
                <Plus size={13} /> Add Printer
              </button>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 12 }}>
              {printerRoutes.map((pr, idx) => (
                <div key={idx} style={{ padding: 10, border: '1px solid var(--border)', borderRadius: 8, background: 'var(--surface-muted)', display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <div className="k-grid k-grid-3" style={{ gap: 8 }}>
                    <input
                      className="k-input"
                      placeholder="Station (e.g. TANDOOR)"
                      value={pr.stationCode}
                      onChange={(e) => updatePrinter(idx, { stationCode: e.target.value.toUpperCase() })}
                    />
                    <input
                      className="k-input"
                      placeholder="Printer Name"
                      value={pr.printerName}
                      onChange={(e) => updatePrinter(idx, { printerName: e.target.value })}
                    />
                    <input
                      className="k-input k-mono"
                      placeholder="IP (192.168.1.201)"
                      value={pr.printerIp}
                      onChange={(e) => updatePrinter(idx, { printerIp: e.target.value })}
                    />
                  </div>
                  <div className="k-between" style={{ fontSize: 12 }}>
                    <div className="k-row" style={{ gap: 10 }}>
                      <select
                        className="k-select"
                        style={{ width: 'auto' }}
                        value={pr.paperWidth}
                        onChange={(e) => updatePrinter(idx, { paperWidth: e.target.value })}
                      >
                        <option value="80mm">80mm Thermal</option>
                        <option value="58mm">58mm Compact</option>
                      </select>
                      <label className="k-row" style={{ gap: 4, cursor: 'pointer' }}>
                        <input type="checkbox" checked={pr.autoPrint} onChange={(e) => updatePrinter(idx, { autoPrint: e.target.checked })} />
                        Auto-Print KOT
                      </label>
                      <label className="k-row" style={{ gap: 4, cursor: 'pointer' }}>
                        <input type="checkbox" checked={pr.enabled} onChange={(e) => updatePrinter(idx, { enabled: e.target.checked })} />
                        Active
                      </label>
                    </div>
                    <div className="k-row" style={{ gap: 6 }}>
                      <button
                        type="button"
                        className="k-btn k-btn-sm"
                        onClick={() => pushToast(`Test print job queued to ${pr.printerName} (${pr.printerIp})`, 'success')}
                      >
                        <Printer size={12} /> Test
                      </button>
                      <button
                        type="button"
                        className="k-btn k-btn-sm k-btn-danger"
                        onClick={() =>
                          onSettingsChange({
                            ...settings,
                            printerRoutes: printerRoutes.filter((_, i) => i !== idx),
                          })
                        }
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div style={{ marginTop: 14, marginBottom: 14, paddingTop: 14, borderTop: '1px solid var(--border)' }}>
            <h3 className="k-card-title">4. Delivery Aggregators (Swiggy / Zomato / ONDC)</h3>
            <div className="k-row" style={{ gap: 16, marginBottom: 10 }}>
              <label className="k-row" style={{ gap: 6, cursor: 'pointer', fontSize: 13 }}>
                <input
                  type="checkbox"
                  checked={aggregators.swiggyEnabled}
                  onChange={(e) => onSettingsChange({ ...settings, aggregators: { ...aggregators, swiggyEnabled: e.target.checked } })}
                />
                Swiggy Sync
              </label>
              <label className="k-row" style={{ gap: 6, cursor: 'pointer', fontSize: 13 }}>
                <input
                  type="checkbox"
                  checked={aggregators.zomatoEnabled}
                  onChange={(e) => onSettingsChange({ ...settings, aggregators: { ...aggregators, zomatoEnabled: e.target.checked } })}
                />
                Zomato Sync
              </label>
              <label className="k-row" style={{ gap: 6, cursor: 'pointer', fontSize: 13 }}>
                <input
                  type="checkbox"
                  checked={aggregators.ondcEnabled}
                  onChange={(e) => onSettingsChange({ ...settings, aggregators: { ...aggregators, ondcEnabled: e.target.checked } })}
                />
                ONDC Network
              </label>
              <label className="k-row" style={{ gap: 6, cursor: 'pointer', fontSize: 13 }}>
                <input
                  type="checkbox"
                  checked={aggregators.autoAcceptOrders}
                  onChange={(e) => onSettingsChange({ ...settings, aggregators: { ...aggregators, autoAcceptOrders: e.target.checked } })}
                />
                Auto-Accept Incoming Orders
              </label>
            </div>
            <div className="k-field" style={{ maxWidth: 260 }}>
              <label className="k-label">Aggregator Menu Markup (%)</label>
              <input
                className="k-input"
                type="number"
                min={0}
                max={60}
                value={aggregators.aggregatorMarkupPercent}
                onChange={(e) =>
                  onSettingsChange({
                    ...settings,
                    aggregators: { ...aggregators, aggregatorMarkupPercent: Math.max(0, Number(e.target.value) || 0) },
                  })
                }
              />
            </div>
          </div>

          <button type="submit" className="k-btn k-btn-primary" disabled={saving}>
            <Save size={15} /> {saving ? 'Saving Settings...' : 'Save Settings'}
          </button>
        </form>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        {activeBranch && (
          <form className="k-card" onSubmit={handleSaveGeofence}>
            <div className="k-between" style={{ marginBottom: 10 }}>
              <div className="k-row">
                <MapPin size={18} color="var(--primary)" />
                <h3 className="k-card-title" style={{ margin: 0 }}>
                  QR Table Geofence Radius ({activeBranch.name})
                </h3>
              </div>
              <button
                type="button"
                className="k-btn k-btn-sm"
                disabled={locating}
                onClick={handleUseCurrentLocation}
              >
                <LocateFixed size={13} /> {locating ? 'Locating...' : 'Use Current Location'}
              </button>
            </div>
            <p className="k-muted" style={{ margin: '0 0 12px' }}>
              Restrict order placement so guests must be physically within your configured radius of the restaurant. Table sessions expire after 2 hours.
            </p>
            <label className="k-row" style={{ gap: 8, cursor: 'pointer', fontSize: 13.5, fontWeight: 600, marginBottom: 12 }}>
              <input
                type="checkbox"
                checked={geoEnabled}
                onChange={(e) => setGeoEnabled(e.target.checked)}
              />
              Enable Order Location &amp; Radius Verification
            </label>
            <div className="k-grid k-grid-3" style={{ gap: 10 }}>
              <div className="k-field">
                <label className="k-label">Latitude</label>
                <input
                  className="k-input k-mono"
                  type="number"
                  step="0.000001"
                  placeholder="19.060692"
                  value={geoLat}
                  onChange={(e) => setGeoLat(e.target.value)}
                />
              </div>
              <div className="k-field">
                <label className="k-label">Longitude</label>
                <input
                  className="k-input k-mono"
                  type="number"
                  step="0.000001"
                  placeholder="72.833770"
                  value={geoLng}
                  onChange={(e) => setGeoLng(e.target.value)}
                />
              </div>
              <div className="k-field">
                <label className="k-label">Allowed Radius (meters)</label>
                <input
                  className="k-input"
                  type="number"
                  min={10}
                  max={5000}
                  step={5}
                  value={geoRadius}
                  onChange={(e) => setGeoRadius(e.target.value)}
                />
              </div>
            </div>
            <div className="k-row" style={{ gap: 6, marginBottom: 12 }}>
              {[50, 100, 200, 500].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  className={`k-btn k-btn-sm ${Number(geoRadius) === preset ? 'k-btn-primary' : ''}`}
                  onClick={() => setGeoRadius(String(preset))}
                >
                  {preset}m
                </button>
              ))}
            </div>
            <button type="submit" className="k-btn k-btn-primary" disabled={savingGeo}>
              <Save size={15} /> {savingGeo ? 'Saving Radius...' : 'Save QR Radius'}
            </button>
          </form>
        )}

        <div className="k-card" style={{ position: 'sticky', top: 76 }}>
          <div className="k-row" style={{ marginBottom: 12 }}>
            <Receipt size={18} color="var(--primary)" />
            <h3 className="k-card-title" style={{ margin: 0 }}>Live Thermal Bill Preview</h3>
          </div>
          <div className="k-receipt-preview">
            <div style={{ textAlign: 'center', fontWeight: 700, fontSize: 14 }}>
              {settings.businessName || 'Your Restaurant Name'}
            </div>
            {settings.legalName && (
              <div style={{ textAlign: 'center', fontSize: 11, color: '#475569' }}>{settings.legalName}</div>
            )}
            {settings.taxId && (
              <div style={{ textAlign: 'center', fontSize: 11 }}>GSTIN: {settings.taxId}</div>
            )}
            {settings.receiptHeader && (
              <div style={{ textAlign: 'center', fontSize: 11, marginTop: 4, color: '#475569' }}>
                {settings.receiptHeader}
              </div>
            )}
            <div style={{ borderTop: '1px dashed #94a3b8', margin: '10px 0' }} />
            <div className="k-between">
              <span>Bill: {(settings.invoicePrefix || 'INV')}-1042</span>
              <span>Table T2</span>
            </div>
            <div style={{ borderTop: '1px dashed #94a3b8', margin: '10px 0' }} />
            <div className="k-between"><span>2× Paneer Tikka</span><span>{formatMoneyMinor(36000, settings.currency)}</span></div>
            <div className="k-between"><span>2× Butter Naan</span><span>{formatMoneyMinor(14000, settings.currency)}</span></div>
            <div style={{ borderTop: '1px dashed #94a3b8', margin: '10px 0' }} />
            <div className="k-between"><span>Subtotal</span><span>{formatMoneyMinor(sampleSubtotal, settings.currency)}</span></div>
            <div className="k-between">
              <span>Service Charge ({servicePercent.toFixed(1)}%)</span>
              <span>{formatMoneyMinor(sampleSvc, settings.currency)}</span>
            </div>
            <div className="k-between">
              <span>GST ({taxPercent.toFixed(1)}%)</span>
              <span>{formatMoneyMinor(sampleTax, settings.currency)}</span>
            </div>
            <div className="k-between" style={{ fontWeight: 700, fontSize: 13.5, marginTop: 6, paddingTop: 6, borderTop: '1px solid #cbd5e1' }}>
              <span>GRAND TOTAL</span>
              <span>{formatMoneyMinor(sampleTotal, settings.currency)}</span>
            </div>
            <div style={{ borderTop: '1px dashed #94a3b8', margin: '10px 0' }} />
            <div style={{ textAlign: 'center', fontSize: 11, color: '#475569' }}>
              {settings.receiptFooter || 'Thank you for dining with us!'}
            </div>
          </div>
        </div>
        </div>
      </div>
    </>
  );
}
