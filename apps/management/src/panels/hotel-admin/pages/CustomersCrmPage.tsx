import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Edit3,
  Eye,
  Megaphone,
  MessageSquareWarning,
  PauseCircle,
  PlayCircle,
  Plus,
  Search,
  Star,
  Tag,
  Trash2,
} from 'lucide-react';
import { EmptyState, Modal, PageHeader, StatCard, StatusBadge } from '../../../core/ui';
import type { KalasApiClient } from '../../../core/api';
import { formatMoneyMinor } from '../../../core/permissions';
import type { CampaignRecordDto, CustomerProfileDto, FeedbackDto, OrderDto, PromoCouponDto } from '../../../core/contracts';

interface CouponFormState {
  id?: string;
  code: string;
  title: string;
  description: string;
  discountType: 'PERCENT' | 'FLAT';
  percentOff: string;
  flatOffRupees: string;
  minOrderRupees: string;
  maxDiscountRupees: string;
  validFrom: string;
  validUntil: string;
  happyHourOnly: boolean;
  happyHourStart: string;
  happyHourEnd: string;
  active: boolean;
}

function emptyCouponForm(): CouponFormState {
  return {
    code: '',
    title: '',
    description: '',
    discountType: 'PERCENT',
    percentOff: '15',
    flatOffRupees: '100',
    minOrderRupees: '300',
    maxDiscountRupees: '250',
    validFrom: '',
    validUntil: '',
    happyHourOnly: false,
    happyHourStart: '15:00',
    happyHourEnd: '18:00',
    active: true,
  };
}

export function CustomersCrmPage({
  api,
  customers,
  feedbacks = [],
  orders = [],
  coupons = [],
  campaigns = [],
  onReload,
  pushToast,
}: {
  api: KalasApiClient;
  customers: CustomerProfileDto[];
  feedbacks?: FeedbackDto[];
  orders?: OrderDto[];
  coupons?: PromoCouponDto[];
  campaigns?: CampaignRecordDto[];
  onReload: () => Promise<void>;
  pushToast: (msg: string, kind?: 'info' | 'success' | 'error') => void;
}) {
  const [tab, setTab] = useState<'guests' | 'coupons' | 'campaigns' | 'feedback'>('guests');
  const [search, setSearch] = useState('');
  const [tierFilter, setTierFilter] = useState('ALL');
  const [fbFilter, setFbFilter] = useState<'ALL' | 'OPEN' | 'RESOLVED'>('ALL');
  const [selectedCustomer, setSelectedCustomer] = useState<CustomerProfileDto | null>(null);
  const [resolveTarget, setResolveTarget] = useState<FeedbackDto | null>(null);
  const [resolutionNote, setResolutionNote] = useState('');
  const [resolving, setResolving] = useState(false);

  const [couponModalOpen, setCouponModalOpen] = useState(false);
  const [couponForm, setCouponForm] = useState<CouponFormState>(emptyCouponForm);
  const [savingCoupon, setSavingCoupon] = useState(false);
  const [busyCouponId, setBusyCouponId] = useState<string | null>(null);

  const [campaignModalOpen, setCampaignModalOpen] = useState(false);
  const [campaignForm, setCampaignForm] = useState({
    title: '',
    channel: 'WHATSAPP',
    targetTier: 'ALL',
    couponCode: '',
    message: '',
  });
  const [sendingCampaign, setSendingCampaign] = useState(false);

  const openFeedbackCount = useMemo(() => feedbacks.filter((f) => f.status === 'OPEN').length, [feedbacks]);
  const totalSpendMinor = useMemo(() => customers.reduce((s, c) => s + (c.totalSpentMinor || 0), 0), [customers]);
  const optedInCount = useMemo(() => customers.filter((c) => c.marketingOptIn).length, [customers]);

  const tiers = useMemo(() => Array.from(new Set(customers.map((c) => c.tier).filter(Boolean))), [customers]);

  const q = search.trim().toLowerCase();

  const filteredCustomers = useMemo(
    () =>
      customers.filter((c) => {
        if (tierFilter !== 'ALL' && c.tier !== tierFilter) return false;
        if (!q) return true;
        return (
          c.fullName.toLowerCase().includes(q) ||
          c.email.toLowerCase().includes(q) ||
          (c.phone ?? '').toLowerCase().includes(q)
        );
      }),
    [customers, tierFilter, q]
  );

  const filteredFeedbacks = useMemo(
    () =>
      feedbacks.filter((f) => {
        if (fbFilter !== 'ALL' && f.status !== fbFilter) return false;
        if (!q) return true;
        return f.customerName.toLowerCase().includes(q) || f.comment.toLowerCase().includes(q);
      }),
    [feedbacks, fbFilter, q]
  );

  const selectedCustomerOrders = useMemo(() => {
    if (!selectedCustomer) return [];
    return orders.filter(
      (o) =>
        o.customerId === selectedCustomer.id ||
        (selectedCustomer.email && o.customerName?.toLowerCase() === selectedCustomer.fullName.toLowerCase())
    );
  }, [orders, selectedCustomer]);

  const handleResolve = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resolveTarget) return;
    setResolving(true);
    try {
      await api.post(`/api/v1/feedback/${resolveTarget.id}/resolve`, {
        resolutionNote: resolutionNote.trim() || 'Resolved by Owner',
      });
      pushToast('Feedback marked resolved', 'success');
      setResolveTarget(null);
      setResolutionNote('');
      await onReload();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Unable to resolve feedback', 'error');
    } finally {
      setResolving(false);
    }
  };

  const openEditCoupon = (c: PromoCouponDto) => {
    setCouponForm({
      id: c.id,
      code: c.code,
      title: c.title || '',
      description: c.description || '',
      discountType: c.discountType || 'PERCENT',
      percentOff: String(c.percentOff ?? 10),
      flatOffRupees: ((c.flatOffMinor || 0) / 100).toFixed(0),
      minOrderRupees: ((c.minOrderMinor || 0) / 100).toFixed(0),
      maxDiscountRupees: ((c.maxDiscountMinor || 0) / 100).toFixed(0),
      validFrom: c.validFrom || '',
      validUntil: c.validUntil || '',
      happyHourOnly: Boolean(c.happyHourOnly),
      happyHourStart: c.happyHourStart || '15:00',
      happyHourEnd: c.happyHourEnd || '18:00',
      active: c.active,
    });
    setCouponModalOpen(true);
  };

  const handleSaveCoupon = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingCoupon(true);
    const payload = {
      code: couponForm.code.trim().toUpperCase(),
      title: couponForm.title.trim() || couponForm.code.trim().toUpperCase(),
      description: couponForm.description.trim(),
      discountType: couponForm.discountType,
      percentOff: Math.max(0, Math.min(100, Number(couponForm.percentOff) || 0)),
      flatOffMinor: Math.max(0, Math.round((Number(couponForm.flatOffRupees) || 0) * 100)),
      minOrderMinor: Math.max(0, Math.round((Number(couponForm.minOrderRupees) || 0) * 100)),
      maxDiscountMinor: Math.max(0, Math.round((Number(couponForm.maxDiscountRupees) || 0) * 100)),
      validFrom: couponForm.validFrom || null,
      validUntil: couponForm.validUntil || null,
      happyHourOnly: couponForm.happyHourOnly,
      happyHourStart: couponForm.happyHourStart,
      happyHourEnd: couponForm.happyHourEnd,
      active: couponForm.active,
    };
    try {
      if (couponForm.id) {
        await api.patch(`/api/v1/business/coupons/${couponForm.id}`, payload);
        pushToast(`Updated coupon ${payload.code}`, 'success');
      } else {
        await api.post('/api/v1/business/coupons', payload);
        pushToast(`Created coupon ${payload.code}`, 'success');
      }
      setCouponModalOpen(false);
      setTab('coupons');
      await onReload();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Unable to save coupon', 'error');
    } finally {
      setSavingCoupon(false);
    }
  };

  const handleToggleCoupon = async (c: PromoCouponDto) => {
    setBusyCouponId(c.id);
    try {
      await api.patch(`/api/v1/business/coupons/${c.id}`, { ...c, active: !c.active });
      pushToast(`Coupon ${c.code} ${!c.active ? 'activated' : 'paused'}`, 'info');
      await onReload();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Unable to update coupon', 'error');
    } finally {
      setBusyCouponId(null);
    }
  };

  const handleDeleteCoupon = async (c: PromoCouponDto) => {
    setBusyCouponId(c.id);
    try {
      await api.delete(`/api/v1/business/coupons/${c.id}`);
      pushToast(`Deleted coupon ${c.code}`, 'info');
      await onReload();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Unable to delete coupon', 'error');
    } finally {
      setBusyCouponId(null);
    }
  };

  const handleLaunchCampaign = async (e: React.FormEvent) => {
    e.preventDefault();
    setSendingCampaign(true);
    try {
      const created = await api.post<CampaignRecordDto>('/api/v1/business/campaigns', campaignForm);
      pushToast(`Campaign "${created.title}" queued for ${created.recipientCount} opted-in guest(s)`, 'success');
      setCampaignModalOpen(false);
      setCampaignForm({ title: '', channel: 'WHATSAPP', targetTier: 'ALL', couponCode: '', message: '' });
      setTab('campaigns');
      await onReload();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Unable to launch campaign', 'error');
    } finally {
      setSendingCampaign(false);
    }
  };

  const activeCouponsCount = useMemo(() => coupons.filter((c) => c.active).length, [coupons]);

  return (
    <>
      <PageHeader
        title="Guests, Offers & Feedback"
        subtitle="Manage repeat diners, promo coupons & Happy Hours, launch opted-in guest campaigns, and resolve feedback."
        actions={
          <>
            <button
              type="button"
              className="k-btn"
              onClick={() => {
                setCampaignForm({
                  title: '',
                  channel: 'WHATSAPP',
                  targetTier: 'ALL',
                  couponCode: coupons.find((c) => c.active)?.code ?? '',
                  message: '',
                });
                setCampaignModalOpen(true);
              }}
            >
              <Megaphone size={14} /> + Launch Campaign
            </button>
            <button
              type="button"
              className="k-btn k-btn-primary"
              onClick={() => {
                setCouponForm(emptyCouponForm());
                setCouponModalOpen(true);
              }}
            >
              <Plus size={14} /> + New Coupon
            </button>
          </>
        }
      />

      <div className="k-grid k-grid-4" style={{ marginBottom: 16 }}>
        <StatCard label="Registered Guests" value={customers.length} hint={`${optedInCount} opted-in (${formatMoneyMinor(totalSpendMinor)})`} onClick={() => setTab('guests')} />
        <StatCard label="Active Coupons" value={activeCouponsCount} tone="success" hint={`${coupons.length} total offers`} onClick={() => setTab('coupons')} />
        <StatCard label="Promo Campaigns" value={campaigns.length} tone="info" hint="WhatsApp / SMS / Email" onClick={() => setTab('campaigns')} />
        <StatCard
          label="Open Feedback Issues"
          value={openFeedbackCount}
          tone={openFeedbackCount > 0 ? 'warning' : 'success'}
          hint={`${feedbacks.length} total reviews`}
          onClick={() => setTab('feedback')}
        />
      </div>

      <div className="k-card">
        <div className="k-between" style={{ marginBottom: 14, paddingBottom: 12, borderBottom: '1px solid var(--border)' }}>
          <div className="k-tabs">
            <button type="button" className={`k-tab ${tab === 'guests' ? 'active' : ''}`} onClick={() => setTab('guests')}>
              Guests ({customers.length})
            </button>
            <button type="button" className={`k-tab ${tab === 'coupons' ? 'active' : ''}`} onClick={() => setTab('coupons')}>
              Coupons &amp; Offers ({coupons.length})
            </button>
            <button type="button" className={`k-tab ${tab === 'campaigns' ? 'active' : ''}`} onClick={() => setTab('campaigns')}>
              Campaigns ({campaigns.length})
            </button>
            <button type="button" className={`k-tab ${tab === 'feedback' ? 'active' : ''}`} onClick={() => setTab('feedback')}>
              Feedback ({feedbacks.length})
            </button>
          </div>

          <div className="k-row" style={{ gap: 8 }}>
            {tab === 'guests' && (
              <select className="k-select" style={{ width: 'auto' }} value={tierFilter} onChange={(e) => setTierFilter(e.target.value)}>
                <option value="ALL">All Tiers</option>
                {tiers.map((t) => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </select>
            )}
            {tab === 'feedback' && (
              <select className="k-select" style={{ width: 'auto' }} value={fbFilter} onChange={(e) => setFbFilter(e.target.value as 'ALL' | 'OPEN' | 'RESOLVED')}>
                <option value="ALL">All Feedback</option>
                <option value="OPEN">Open Only</option>
                <option value="RESOLVED">Resolved</option>
              </select>
            )}
            <div style={{ position: 'relative', width: 240, maxWidth: '100%' }}>
              <Search size={14} style={{ position: 'absolute', left: 10, top: 10, color: '#6b7280' }} />
              <input
                className="k-input"
                style={{ paddingLeft: 30, paddingTop: 6, paddingBottom: 6, fontSize: 13 }}
                placeholder={tab === 'guests' ? 'Search guest name, email, phone...' : 'Search feedback comments...'}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
          </div>
        </div>

        {tab === 'coupons' ? (
          coupons.length === 0 ? (
            <EmptyState
              title="No promo coupons yet"
              description="Create festival discounts, flat ₹ off deals, or afternoon Happy Hour codes."
              action={
                <button
                  type="button"
                  className="k-btn k-btn-primary"
                  onClick={() => {
                    setCouponForm(emptyCouponForm());
                    setCouponModalOpen(true);
                  }}
                >
                  <Plus size={14} /> Create First Coupon
                </button>
              }
            />
          ) : (
            <div className="k-table-wrap">
              <table className="k-table">
                <thead>
                  <tr>
                    <th>Code</th>
                    <th>Offer</th>
                    <th>Min Order</th>
                    <th>Schedule</th>
                    <th>Uses</th>
                    <th>Status</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {coupons.map((c) => (
                    <tr key={c.id}>
                      <td>
                        <strong className="k-mono">{c.code}</strong>
                        <div className="k-muted" style={{ fontSize: 12 }}>{c.title}</div>
                      </td>
                      <td>
                        <strong>
                          {c.discountType === 'FLAT'
                            ? `${formatMoneyMinor(c.flatOffMinor)} OFF`
                            : `${c.percentOff}% OFF`}
                        </strong>
                        {c.maxDiscountMinor > 0 && c.discountType === 'PERCENT' && (
                          <div className="k-muted" style={{ fontSize: 11 }}>Up to {formatMoneyMinor(c.maxDiscountMinor)}</div>
                        )}
                      </td>
                      <td>{c.minOrderMinor > 0 ? formatMoneyMinor(c.minOrderMinor) : 'None'}</td>
                      <td style={{ fontSize: 12 }}>
                        {c.happyHourOnly ? `Happy Hour ${c.happyHourStart}-${c.happyHourEnd}` : 'All Day'}
                        {(c.validFrom || c.validUntil) && (
                          <div className="k-muted">{c.validFrom || '...'} → {c.validUntil || '...'}</div>
                        )}
                      </td>
                      <td>{c.usageCount ?? 0}</td>
                      <td><StatusBadge status={c.active ? 'ACTIVE' : 'PAUSED'} /></td>
                      <td>
                        <div className="k-row" style={{ gap: 6 }}>
                          <button
                            type="button"
                            className="k-btn k-btn-sm"
                            disabled={busyCouponId === c.id}
                            onClick={() => void handleToggleCoupon(c)}
                          >
                            {c.active ? <PauseCircle size={13} /> : <PlayCircle size={13} />}
                            {c.active ? 'Pause' : 'Activate'}
                          </button>
                          <button type="button" className="k-btn k-btn-sm" onClick={() => openEditCoupon(c)}>
                            <Edit3 size={13} /> Edit
                          </button>
                          <button
                            type="button"
                            className="k-btn k-btn-sm k-btn-danger"
                            disabled={busyCouponId === c.id}
                            onClick={() => void handleDeleteCoupon(c)}
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        ) : tab === 'campaigns' ? (
          campaigns.length === 0 ? (
            <EmptyState
              title="No campaigns sent yet"
              description="Engage opted-in loyalty guests with WhatsApp, SMS, or Email promo offers."
              action={
                <button type="button" className="k-btn k-btn-primary" onClick={() => setCampaignModalOpen(true)}>
                  <Megaphone size={14} /> Launch Campaign
                </button>
              }
            />
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {campaigns.map((cp) => (
                <div key={cp.id} style={{ padding: 14, border: '1px solid var(--border)', borderRadius: 10 }}>
                  <div className="k-between" style={{ marginBottom: 6 }}>
                    <div className="k-row" style={{ gap: 8 }}>
                      <Megaphone size={15} color="var(--primary)" />
                      <strong>{cp.title}</strong>
                      <span className="k-badge k-badge-info">{cp.channel}</span>
                      <span className="k-badge k-badge-neutral">Tier: {cp.targetTier}</span>
                      {cp.couponCode && (
                        <span className="k-badge k-badge-success"><Tag size={11} /> {cp.couponCode}</span>
                      )}
                    </div>
                    <span className="k-muted">{cp.recipientCount} opted-in guest(s) · {new Date(cp.sentAt).toLocaleString()}</span>
                  </div>
                  <div style={{ fontSize: 13 }}>{cp.message}</div>
                </div>
              ))}
            </div>
          )
        ) : tab === 'guests' ? (
          filteredCustomers.length === 0 ? (
            <EmptyState title="No guests match filter" description="Customers who sign up or order online appear here." />
          ) : (
            <div className="k-table-wrap">
              <table className="k-table">
                <thead>
                  <tr>
                    <th>Customer</th>
                    <th>Phone</th>
                    <th>Tier</th>
                    <th>Loyalty Points</th>
                    <th>Orders</th>
                    <th>Lifetime Spend</th>
                    <th>Marketing</th>
                    <th>History</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredCustomers.map((c) => (
                    <tr key={c.id}>
                      <td>
                        <strong>{c.fullName}</strong>
                        <div className="k-muted">{c.email}</div>
                      </td>
                      <td className="k-muted">{c.phone || '-'}</td>
                      <td><span className="k-badge k-badge-info">{c.tier}</span></td>
                      <td><strong>{c.loyaltyPoints} pts</strong></td>
                      <td>{c.totalOrders}</td>
                      <td><strong>{formatMoneyMinor(c.totalSpentMinor)}</strong></td>
                      <td><StatusBadge status={c.marketingOptIn ? 'ACTIVE' : 'PAUSED'} label={c.marketingOptIn ? 'OPTED IN' : 'OPTED OUT'} /></td>
                      <td>
                        <button type="button" className="k-btn k-btn-sm" onClick={() => setSelectedCustomer(c)}>
                          <Eye size={13} /> Orders
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        ) : filteredFeedbacks.length === 0 ? (
          <EmptyState title="No guest feedback yet" description="Guest ratings and issue reports from the customer portal appear here." />
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {filteredFeedbacks.map((fb) => (
              <div key={fb.id} style={{ padding: 14, border: '1px solid var(--border)', borderRadius: 10 }}>
                <div className="k-between" style={{ marginBottom: 6 }}>
                  <div className="k-row" style={{ gap: 8 }}>
                    <MessageSquareWarning size={16} color={fb.status === 'OPEN' ? 'var(--warning)' : 'var(--success)'} />
                    <strong>{fb.customerName}</strong>
                    <span className="k-badge k-badge-neutral">
                      <Star size={12} fill="#eab308" color="#ca8a04" /> {fb.rating}/5
                    </span>
                  </div>
                  <div className="k-row" style={{ gap: 8 }}>
                    <span className="k-muted">{new Date(fb.createdAt).toLocaleString()}</span>
                    <StatusBadge status={fb.status} />
                  </div>
                </div>
                <p style={{ margin: '6px 0 8px', fontSize: 13.5 }}>{fb.comment}</p>
                {fb.status === 'OPEN' ? (
                  <button
                    type="button"
                    className="k-btn k-btn-sm k-btn-primary"
                    onClick={() => {
                      setResolveTarget(fb);
                      setResolutionNote('');
                    }}
                  >
                    <CheckCircle2 size={13} /> Mark Resolved
                  </button>
                ) : (
                  fb.resolutionNote && <div className="k-muted">Resolution: {fb.resolutionNote}</div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      <Modal
        open={Boolean(selectedCustomer)}
        title={selectedCustomer ? `${selectedCustomer.fullName} — Order History` : ''}
        onClose={() => setSelectedCustomer(null)}
      >
        {selectedCustomer && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div className="k-between">
              <span className="k-muted">{selectedCustomer.email} · {selectedCustomer.phone || 'No phone'}</span>
              <span className="k-badge k-badge-info">{selectedCustomer.tier} · {selectedCustomer.loyaltyPoints} pts</span>
            </div>
            {selectedCustomerOrders.length === 0 ? (
              <div className="k-muted">No matching orders loaded in the current branch view.</div>
            ) : (
              <div className="k-table-wrap">
                <table className="k-table">
                  <thead><tr><th>Order #</th><th>Channel</th><th>Total</th><th>Status</th><th>Date</th></tr></thead>
                  <tbody>
                    {selectedCustomerOrders.map((o) => (
                      <tr key={o.id}>
                        <td className="k-mono"><strong>{o.orderNumber}</strong></td>
                        <td>{o.orderType.replace(/_/g, ' ')}</td>
                        <td>{formatMoneyMinor(o.totals.totalMinor, o.totals.currency)}</td>
                        <td><StatusBadge status={o.status} /></td>
                        <td className="k-muted">{new Date(o.createdAt).toLocaleDateString()}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </Modal>

      <Modal open={Boolean(resolveTarget)} title="Resolve Guest Feedback" onClose={() => setResolveTarget(null)} maxWidth={460}>
        {resolveTarget && (
          <form onSubmit={handleResolve}>
            <div className="k-help">
              <strong>{resolveTarget.customerName}</strong> ({resolveTarget.rating}/5): "{resolveTarget.comment}"
            </div>
            <div className="k-field">
              <label className="k-label">Resolution / Follow-up Note</label>
              <textarea
                className="k-textarea"
                rows={3}
                required
                placeholder="e.g. Apologized to guest and issued complimentary dessert coupon"
                value={resolutionNote}
                onChange={(e) => setResolutionNote(e.target.value)}
              />
            </div>
            <div className="k-row" style={{ justifyContent: 'flex-end' }}>
              <button type="button" className="k-btn" onClick={() => setResolveTarget(null)}>Cancel</button>
              <button type="submit" className="k-btn k-btn-success" disabled={resolving}>
                {resolving ? 'Saving...' : 'Mark Resolved'}
              </button>
            </div>
          </form>
        )}
      </Modal>

      <Modal
        open={couponModalOpen}
        title={couponForm.id ? `Edit Coupon — ${couponForm.code}` : 'Create Promotional Coupon'}
        onClose={() => setCouponModalOpen(false)}
      >
        <form onSubmit={handleSaveCoupon}>
          <div className="k-grid k-grid-2">
            <div className="k-field">
              <label className="k-label">Coupon Code</label>
              <input
                className="k-input k-mono"
                required
                disabled={Boolean(couponForm.id)}
                placeholder="e.g. DIWALI20"
                value={couponForm.code}
                onChange={(e) => setCouponForm({ ...couponForm, code: e.target.value.toUpperCase() })}
              />
            </div>
            <div className="k-field">
              <label className="k-label">Display Title</label>
              <input
                className="k-input"
                required
                placeholder="e.g. Weekend 20% Off"
                value={couponForm.title}
                onChange={(e) => setCouponForm({ ...couponForm, title: e.target.value })}
              />
            </div>
          </div>

          <div className="k-grid k-grid-3">
            <div className="k-field">
              <label className="k-label">Discount Type</label>
              <select
                className="k-select"
                value={couponForm.discountType}
                onChange={(e) => setCouponForm({ ...couponForm, discountType: e.target.value as 'PERCENT' | 'FLAT' })}
              >
                <option value="PERCENT">Percentage (%)</option>
                <option value="FLAT">Flat Amount (₹)</option>
              </select>
            </div>
            {couponForm.discountType === 'PERCENT' ? (
              <div className="k-field">
                <label className="k-label">Discount (%)</label>
                <input
                  className="k-input"
                  type="number"
                  min={1}
                  max={100}
                  value={couponForm.percentOff}
                  onChange={(e) => setCouponForm({ ...couponForm, percentOff: e.target.value })}
                />
              </div>
            ) : (
              <div className="k-field">
                <label className="k-label">Flat Off (₹)</label>
                <input
                  className="k-input"
                  type="number"
                  min={1}
                  value={couponForm.flatOffRupees}
                  onChange={(e) => setCouponForm({ ...couponForm, flatOffRupees: e.target.value })}
                />
              </div>
            )}
            <div className="k-field">
              <label className="k-label">Min Order (₹)</label>
              <input
                className="k-input"
                type="number"
                min={0}
                value={couponForm.minOrderRupees}
                onChange={(e) => setCouponForm({ ...couponForm, minOrderRupees: e.target.value })}
              />
            </div>
          </div>

          <div className="k-grid k-grid-3">
            <div className="k-field">
              <label className="k-label">Max Discount Cap (₹, 0=none)</label>
              <input
                className="k-input"
                type="number"
                min={0}
                value={couponForm.maxDiscountRupees}
                onChange={(e) => setCouponForm({ ...couponForm, maxDiscountRupees: e.target.value })}
              />
            </div>
            <div className="k-field">
              <label className="k-label">Valid From (optional)</label>
              <input
                className="k-input"
                type="date"
                value={couponForm.validFrom}
                onChange={(e) => setCouponForm({ ...couponForm, validFrom: e.target.value })}
              />
            </div>
            <div className="k-field">
              <label className="k-label">Valid Until (optional)</label>
              <input
                className="k-input"
                type="date"
                value={couponForm.validUntil}
                onChange={(e) => setCouponForm({ ...couponForm, validUntil: e.target.value })}
              />
            </div>
          </div>

          <div className="k-row" style={{ gap: 14, marginBottom: 12 }}>
            <label className="k-row" style={{ fontSize: 13, cursor: 'pointer', gap: 6 }}>
              <input
                type="checkbox"
                checked={couponForm.happyHourOnly}
                onChange={(e) => setCouponForm({ ...couponForm, happyHourOnly: e.target.checked })}
              />
              Restrict to Happy Hour Window
            </label>
            {couponForm.happyHourOnly && (
              <>
                <input
                  className="k-input"
                  style={{ width: 'auto' }}
                  type="time"
                  value={couponForm.happyHourStart}
                  onChange={(e) => setCouponForm({ ...couponForm, happyHourStart: e.target.value })}
                />
                <span>to</span>
                <input
                  className="k-input"
                  style={{ width: 'auto' }}
                  type="time"
                  value={couponForm.happyHourEnd}
                  onChange={(e) => setCouponForm({ ...couponForm, happyHourEnd: e.target.value })}
                />
              </>
            )}
          </div>

          <div className="k-row" style={{ justifyContent: 'flex-end', gap: 8 }}>
            <button type="button" className="k-btn" onClick={() => setCouponModalOpen(false)}>Cancel</button>
            <button type="submit" className="k-btn k-btn-primary" disabled={savingCoupon}>
              {savingCoupon ? 'Saving...' : couponForm.id ? 'Save Coupon' : 'Create Coupon'}
            </button>
          </div>
        </form>
      </Modal>

      <Modal open={campaignModalOpen} title="Launch Guest Promo Campaign" onClose={() => setCampaignModalOpen(false)}>
        <form onSubmit={handleLaunchCampaign}>
          <div className="k-help">
            Targeted only at customers with <strong>Marketing Opt-In verified</strong> ({optedInCount} total across hotel).
          </div>
          <div className="k-grid k-grid-2">
            <div className="k-field">
              <label className="k-label">Campaign Name</label>
              <input
                className="k-input"
                required
                placeholder="e.g. Weekend Chef Special"
                value={campaignForm.title}
                onChange={(e) => setCampaignForm({ ...campaignForm, title: e.target.value })}
              />
            </div>
            <div className="k-field">
              <label className="k-label">Channel</label>
              <select
                className="k-select"
                value={campaignForm.channel}
                onChange={(e) => setCampaignForm({ ...campaignForm, channel: e.target.value })}
              >
                <option value="WHATSAPP">WhatsApp</option>
                <option value="SMS">SMS</option>
                <option value="EMAIL">Email</option>
              </select>
            </div>
          </div>
          <div className="k-grid k-grid-2">
            <div className="k-field">
              <label className="k-label">Audience Tier</label>
              <select
                className="k-select"
                value={campaignForm.targetTier}
                onChange={(e) => setCampaignForm({ ...campaignForm, targetTier: e.target.value })}
              >
                <option value="ALL">All Opted-In Guests</option>
                {tiers.map((t) => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </select>
            </div>
            <div className="k-field">
              <label className="k-label">Attach Coupon (optional)</label>
              <select
                className="k-select"
                value={campaignForm.couponCode}
                onChange={(e) => setCampaignForm({ ...campaignForm, couponCode: e.target.value })}
              >
                <option value="">No Coupon</option>
                {coupons.filter((c) => c.active).map((c) => (
                  <option key={c.id} value={c.code}>{c.code} — {c.title}</option>
                ))}
              </select>
            </div>
          </div>
          <div className="k-field">
            <label className="k-label">Promo Message</label>
            <textarea
              className="k-textarea"
              rows={3}
              required
              placeholder="Write your personalized invite message..."
              value={campaignForm.message}
              onChange={(e) => setCampaignForm({ ...campaignForm, message: e.target.value })}
            />
          </div>
          <div className="k-row" style={{ justifyContent: 'flex-end', gap: 8 }}>
            <button type="button" className="k-btn" onClick={() => setCampaignModalOpen(false)}>Cancel</button>
            <button type="submit" className="k-btn k-btn-primary" disabled={sendingCampaign}>
              {sendingCampaign ? 'Sending...' : 'Send to Opted-In Guests'}
            </button>
          </div>
        </form>
      </Modal>
    </>
  );
}
