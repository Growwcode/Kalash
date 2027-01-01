import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  BellRing,
  Calendar,
  Clock,
  Edit3,
  Leaf,
  Mail,
  MapPin,
  Monitor,
  Palette,
  Phone,
  Plus,
  Save,
  ShoppingBag,
  Smartphone,
  Sparkles,
  Trash2,
  Upload,
  Utensils,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import { EmptyState, PageHeader, useAuth } from '../../../core/ui';
import type { KalasApiClient } from '../../../core/api';
import { formatMoneyMinor } from '../../../core/permissions';
import type {
  HotelSettingsDto,
  HotelWebsiteConfigDto,
  MenuCategoryDto,
  MenuItemDto,
} from '../../../core/contracts';
import './websiteBuilder.css';

function resolvePreviewUrl(url: string | undefined | null, baseUrl: string): string {
  const clean = (url || '').trim();
  if (!clean) return '';
  if (clean.startsWith('/')) {
    return `${baseUrl.replace(/\/+$/, '')}${clean}`;
  }
  return clean;
}

function parseHighlights(raw?: string | null): string[] {
  if (typeof raw === 'string' && raw.trim()) {
    return raw
      .split(/[•|\n,]/)
      .map((s) => s.trim())
      .filter(Boolean);
  }
  return ['Scenic Ambience', 'Fresh Daily Kitchen', 'Warm Hospitality'];
}

const TEMPLATE_PRESETS: Array<{
  id: 'forest' | 'classic' | 'bistro' | 'dark';
  label: string;
  primaryBgColor: string;
  surfaceBgColor: string;
  accentColor: string;
  textColor: string;
}> = [
  {
    id: 'forest',
    label: 'Botanical Forest',
    primaryBgColor: '#19271B',
    surfaceBgColor: '#F4F0E6',
    accentColor: '#526728',
    textColor: '#1E241C',
  },
  {
    id: 'classic',
    label: 'Classic Ivory',
    primaryBgColor: '#241916',
    surfaceBgColor: '#FAF6EF',
    accentColor: '#A63429',
    textColor: '#171411',
  },
  {
    id: 'bistro',
    label: 'Warm Bistro',
    primaryBgColor: '#282118',
    surfaceBgColor: '#F3ECE0',
    accentColor: '#9A4D1C',
    textColor: '#241B14',
  },
  {
    id: 'dark',
    label: 'Editorial Dark',
    primaryBgColor: '#110E0B',
    surfaceBgColor: '#191511',
    accentColor: '#CFA15A',
    textColor: '#F4EDE2',
  },
];

type SelectedTarget =
  | { kind: 'colors' }
  | { kind: 'brand' }
  | { kind: 'hero-image' }
  | { kind: 'hero-text' }
  | { kind: 'signature' }
  | { kind: 'experience-images' }
  | { kind: 'experience-text' }
  | { kind: 'gallery'; index?: number }
  | { kind: 'contact' };

/**
 * Click-to-edit visual Website Builder inside Hotel Admin.
 * Renders the whole live customer site and lets the Admin click any text, image, or color to edit it directly.
 */
export function WebsiteSettingsPage({
  api,
  settings,
  categories,
  menuItems,
  onSettingsChange,
  onReload,
  pushToast,
}: {
  api: KalasApiClient;
  settings: HotelSettingsDto | null;
  categories: MenuCategoryDto[];
  menuItems: MenuItemDto[];
  onSettingsChange: (next: HotelSettingsDto) => void;
  onReload: () => Promise<void>;
  pushToast: (msg: string, kind?: 'info' | 'success' | 'error') => void;
}) {
  const { branches, activeBranchId } = useAuth();
  const activeBranch = branches.find((b) => b.id === activeBranchId) ?? branches[0] ?? null;

  const [selected, setSelected] = useState<SelectedTarget | null>({ kind: 'colors' });
  const [viewport, setViewport] = useState<'desktop' | 'mobile'>('desktop');
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [uploadingKey, setUploadingKey] = useState<string | null>(null);
  const [previewCatId, setPreviewCatId] = useState<string>('ALL');

  const website: HotelWebsiteConfigDto = settings?.website ?? {};
  const templateStyle =
    website.templateStyle === 'classic' || website.templateStyle === 'bistro' || website.templateStyle === 'dark'
      ? website.templateStyle
      : 'forest';
  const preset = TEMPLATE_PRESETS.find((t) => t.id === templateStyle) ?? TEMPLATE_PRESETS[0];

  const primaryBgColor = website.primaryBgColor || preset.primaryBgColor;
  const surfaceBgColor = website.surfaceBgColor || preset.surfaceBgColor;
  const accentColor = website.accentColor || preset.accentColor;
  const textColor = website.textColor || preset.textColor;

  const baseUrl = api.getBaseUrl();
  const galleryList = useMemo(
    () => (Array.isArray(website.galleryImageUrls) ? website.galleryImageUrls.filter(Boolean) : []),
    [website.galleryImageUrls]
  );

  const signatureDishes = useMemo(() => {
    const avail = menuItems.filter((m) => m.available !== false);
    const favs = avail.filter((m) => Boolean(m.favorite));
    return (favs.length > 0 ? favs : avail).slice(0, 3);
  }, [menuItems]);

  const previewMenuDishes = useMemo(
    () =>
      menuItems
        .filter((m) => m.available !== false && (previewCatId === 'ALL' || m.categoryId === previewCatId))
        .slice(0, 8),
    [menuItems, previewCatId]
  );

  if (!settings) {
    return (
      <>
        <PageHeader title="Hotel Website" subtitle="Visual click-to-edit restaurant website builder" />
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

  const updateWebsite = (patch: Partial<HotelWebsiteConfigDto>) => {
    setDirty(true);
    onSettingsChange({
      ...settings,
      website: {
        ...website,
        ...patch,
      },
    });
  };

  const applyPreset = (p: (typeof TEMPLATE_PRESETS)[number]) => {
    updateWebsite({
      templateStyle: p.id,
      primaryBgColor: p.primaryBgColor,
      surfaceBgColor: p.surfaceBgColor,
      accentColor: p.accentColor,
      textColor: p.textColor,
    });
  };

  const uploadMediaFile = async (file: File, purpose: string): Promise<string> => {
    const fd = new FormData();
    fd.append('file', file);
    const res = await api.uploadFormData<{ imageUrl: string }>(`/api/v1/media/menu-image?purpose=${purpose}`, fd);
    return res.imageUrl;
  };

  const handleImageFile = async (
    target: 'logoImageUrl' | 'heroImageUrl' | 'experienceImageUrl' | 'experienceSecondaryImageUrl' | 'gallery',
    e: React.ChangeEvent<HTMLInputElement>,
    galleryIndex?: number
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const busyKey = galleryIndex !== undefined ? `gallery-${galleryIndex}` : target;
    const purpose = target === 'heroImageUrl' ? 'hero' : target === 'logoImageUrl' ? 'logo' : 'gallery';
    setUploadingKey(busyKey);
    try {
      const imageUrl = await uploadMediaFile(file, purpose);
      if (target === 'gallery') {
        const nextGallery = [...galleryList];
        if (galleryIndex !== undefined && galleryIndex < nextGallery.length) {
          nextGallery[galleryIndex] = imageUrl;
        } else {
          nextGallery.push(imageUrl);
        }
        updateWebsite({ galleryImageUrls: nextGallery.slice(0, 6) });
      } else {
        updateWebsite({ [target]: imageUrl } as Partial<HotelWebsiteConfigDto>);
      }
      pushToast('WebP image uploaded! Click Save Website to publish.', 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Image upload failed', 'error');
    } finally {
      setUploadingKey(null);
      e.target.value = '';
    }
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const updated = await api.patch<HotelSettingsDto>('/api/v1/business/settings', { website });
      onSettingsChange(updated);
      setDirty(false);
      pushToast('Website published! Changes are live for customers.', 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Could not save website', 'error');
    } finally {
      setSaving(false);
    }
  };

  const logoSrc = resolvePreviewUrl(website.logoImageUrl, baseUrl);
  const heroSrc = resolvePreviewUrl(website.heroImageUrl, baseUrl);
  const expMainSrc = resolvePreviewUrl(website.experienceImageUrl, baseUrl) || heroSrc;
  const expInsetSrc = resolvePreviewUrl(website.experienceSecondaryImageUrl, baseUrl);

  const siteCssVars = {
    '--wb-forest': primaryBgColor,
    '--wb-forest-deep': primaryBgColor,
    '--wb-cream': surfaceBgColor,
    '--wb-cream-soft': templateStyle === 'dark' ? '#1E1A16' : surfaceBgColor,
    '--wb-card': templateStyle === 'dark' ? '#231E18' : '#ffffff',
    '--wb-ink': textColor,
    '--wb-muted': templateStyle === 'dark' ? '#B2A898' : '#5D6557',
    '--wb-accent': accentColor,
  } as React.CSSProperties;

  const isSelected = (kind: SelectedTarget['kind'], index?: number) =>
    selected?.kind === kind && (index === undefined || ('index' in selected && selected.index === index));

  return (
    <div className="wb-shell">
      <PageHeader
        title="Hotel Website"
        subtitle="Click any text, photo, or section on the website below to edit colors, wording, and images"
      />

      {/* ── Top Visual Builder Toolbar ──────────────────────────────────── */}
      <div className="wb-toolbar">
        <div className="wb-toolbar-group">
          {TEMPLATE_PRESETS.map((p) => (
            <button
              key={p.id}
              type="button"
              className={`wb-preset-pill ${templateStyle === p.id ? 'is-active' : ''}`}
              onClick={() => applyPreset(p)}
            >
              <span className="wb-swatch" style={{ background: p.primaryBgColor }} />
              <span className="wb-swatch" style={{ background: p.accentColor }} />
              {p.label}
            </button>
          ))}
          <button
            type="button"
            className={`wb-preset-pill ${selected?.kind === 'colors' ? 'is-active' : ''}`}
            onClick={() => setSelected({ kind: 'colors' })}
          >
            <Palette size={14} /> Custom Colors
          </button>
        </div>

        <div className="wb-toolbar-group">
          <div className="wb-viewport-toggle" role="group" aria-label="Viewport size">
            <button
              type="button"
              className={viewport === 'desktop' ? 'is-active' : ''}
              onClick={() => setViewport('desktop')}
            >
              <Monitor size={14} /> Desktop
            </button>
            <button
              type="button"
              className={viewport === 'mobile' ? 'is-active' : ''}
              onClick={() => setViewport('mobile')}
            >
              <Smartphone size={14} /> Mobile
            </button>
          </div>

          <button
            type="button"
            className="k-btn k-btn-primary"
            onClick={() => void handleSave()}
            disabled={saving}
          >
            <Save size={15} /> {saving ? 'Publishing…' : dirty ? 'Save Website *' : 'Save Website'}
          </button>
        </div>
      </div>

      {/* ── Whole Live Customer Site + Click-to-Edit Inspector ────────────── */}
      <div className={`wb-workspace ${selected ? '' : 'no-inspector'}`}>
        <div className={`wb-canvas-frame ${viewport === 'mobile' ? 'is-mobile' : ''}`}>
          <div className="wb-site" style={siteCssVars}>
            {/* Hero & Overlaid Navbar */}
            <header className="wb-hero">
              {heroSrc && <img className="wb-hero-img" src={heroSrc} alt="" />}
              <div className="wb-hero-scrim" />

              <button
                type="button"
                className="wb-edit-chip"
                style={{ top: 76, right: 14 }}
                onClick={() => setSelected({ kind: 'hero-image' })}
              >
                <Edit3 size={12} /> Change Hero Photo &amp; Color
              </button>

              <nav className="wb-nav">
                <div className="wb-container wb-nav-inner">
                  <div
                    className={`wb-brand wb-editable ${isSelected('brand') ? 'is-selected' : ''}`}
                    onClick={() => setSelected({ kind: 'brand' })}
                    title="Click to edit Brand Logo & Name"
                  >
                    {logoSrc ? (
                      <img className="wb-brand-logo" src={logoSrc} alt="" />
                    ) : (
                      <span className="wb-brand-mark">
                        <Leaf size={18} />
                      </span>
                    )}
                    <div>
                      <div className="wb-serif" style={{ fontSize: 22, fontWeight: 700, color: '#fff', lineHeight: 1 }}>
                        {settings.businessName || 'Restaurant'}
                      </div>
                      <div style={{ fontSize: 9, letterSpacing: '0.2em', textTransform: 'uppercase', opacity: 0.72 }}>
                        {activeBranch?.name || 'Kitchen & Dining'}
                      </div>
                    </div>
                  </div>

                  <div className="wb-nav-links">
                    <span>Home</span>
                    <span>Menu</span>
                    <span>Experience</span>
                    <span>Gallery</span>
                    <span>My Plate</span>
                    <span>Contact</span>
                  </div>

                  <button
                    type="button"
                    className={`wb-btn-accent wb-editable ${isSelected('hero-text') ? 'is-selected' : ''}`}
                    onClick={() => setSelected({ kind: 'hero-text' })}
                    title="Click to edit button text & accent color"
                  >
                    <Calendar size={14} /> {website.ctaLabel || 'Reserve a Table'}
                  </button>
                </div>
              </nav>

              <div className="wb-hero-body">
                <div className="wb-container">
                  <div
                    className={`wb-editable ${isSelected('hero-text') ? 'is-selected' : ''}`}
                    style={{ maxWidth: 520, padding: 6 }}
                    onClick={() => setSelected({ kind: 'hero-text' })}
                    title="Click to edit headline & tagline"
                  >
                    <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.2em', opacity: 0.86, marginBottom: 10 }}>
                      {website.badgeText || 'DINE • UNWIND • CELEBRATE'}
                    </div>
                    <h1 className="wb-serif" style={{ margin: 0, fontSize: viewport === 'mobile' ? 36 : 52, lineHeight: 1.03, color: '#fff' }}>
                      {website.headline || 'Food, Vibes and Good Company'}
                    </h1>
                    <p style={{ margin: '12px 0 0', fontSize: 14.5, opacity: 0.84, maxWidth: '42ch' }}>
                      {website.tagline || 'A modern dining space where great food meets a relaxed atmosphere.'}
                    </p>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginTop: 18 }}>
                      <span className="wb-btn-accent">
                        <Calendar size={14} /> {website.ctaLabel || 'Reserve a Table'}
                      </span>
                      <span className="wb-btn-glass">
                        Explore Menu <ArrowRight size={14} />
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </header>

            {/* 4 Quick-Action Options Dock */}
            <section className="wb-band" style={{ padding: '18px 0 6px', borderBottom: 0 }}>
              <div className="wb-container">
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
                    background: 'var(--wb-card)',
                    border: '1px solid var(--wb-line)',
                    borderRadius: 14,
                    overflow: 'hidden',
                  }}
                >
                  {[
                    { label: 'Call Waiter', icon: <BellRing size={17} /> },
                    { label: 'Menu', icon: <UtensilsCrossed size={17} /> },
                    { label: 'Specials', icon: <Sparkles size={17} /> },
                    { label: 'My Plate', icon: <ShoppingBag size={17} /> },
                  ].map((item, i) => (
                    <div
                      key={item.label}
                      style={{
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: 6,
                        padding: '12px 6px',
                        borderRight: i < 3 ? '1px solid var(--wb-line)' : 0,
                      }}
                    >
                      <span
                        style={{
                          width: 36,
                          height: 36,
                          borderRadius: '50%',
                          background: `color-mix(in srgb, ${accentColor} 12%, transparent)`,
                          color: accentColor,
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}
                      >
                        {item.icon}
                      </span>
                      <span style={{ fontSize: 10.5, fontWeight: 700, letterSpacing: '0.06em', textTransform: 'uppercase' }}>
                        {item.label}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </section>

            {/* Chef's Picks / Signature Selections */}
            <section
              className={`wb-band wb-editable is-light ${isSelected('signature') ? 'is-selected' : ''}`}
              onClick={() => setSelected({ kind: 'signature' })}
              title="Click to customize Signature Picks & background color"
            >
              <div className="wb-container wb-sig-grid">
                <div>
                  <div style={{ fontSize: 10.5, fontWeight: 700, letterSpacing: '0.18em', opacity: 0.65 }}>
                    CHEF&apos;S PICKS
                  </div>
                  <h2 className="wb-serif" style={{ margin: '6px 0 0', fontSize: 34, lineHeight: 1.08 }}>
                    Our Signature Selections
                  </h2>
                  <p style={{ margin: '10px 0 0', fontSize: 13.5, opacity: 0.72 }}>
                    {website.showPopularMenu === false
                      ? 'Currently hidden — click here to turn Signature Picks back on.'
                      : 'Showing your Admin-added & favorite menu items automatically.'}
                  </p>
                </div>

                {website.showPopularMenu !== false && (
                  <div className="wb-sig-cards">
                    {signatureDishes.length === 0 ? (
                      <div className="wb-card" style={{ gridColumn: '1 / -1', textAlign: 'center', padding: 20 }}>
                        Add items in Menu Management to display your dishes here.
                      </div>
                    ) : (
                      signatureDishes.map((dish, idx) => {
                        const img = resolvePreviewUrl(dish.imageUrl, baseUrl);
                        return (
                          <div key={dish.id} className="wb-card">
                            <div style={{ position: 'relative', borderRadius: 8, overflow: 'hidden', aspectRatio: '4 / 3', background: 'rgba(0,0,0,0.06)' }}>
                              {img ? (
                                <img src={img} alt={dish.name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                              ) : (
                                <div style={{ height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', opacity: 0.45 }}>
                                  <Utensils size={22} />
                                </div>
                              )}
                              {idx === 0 && (
                                <span
                                  style={{
                                    position: 'absolute',
                                    top: 7,
                                    left: 7,
                                    padding: '3px 8px',
                                    borderRadius: 999,
                                    background: accentColor,
                                    color: '#fff',
                                    fontSize: 10,
                                    fontWeight: 700,
                                  }}
                                >
                                  Bestseller
                                </span>
                              )}
                            </div>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 10 }}>
                              <div>
                                <div style={{ fontSize: 13.5, fontWeight: 700 }}>{dish.name}</div>
                                <div style={{ fontSize: 12.5, opacity: 0.7 }}>{formatMoneyMinor(dish.basePriceMinor)}</div>
                              </div>
                              <span
                                style={{
                                  width: 28,
                                  height: 28,
                                  borderRadius: '50%',
                                  background: accentColor,
                                  color: '#fff',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                }}
                              >
                                <Plus size={14} />
                              </span>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                )}
              </div>
            </section>

            {/* Full Menu Section (live from Admin Menu Items) */}
            <section className="wb-band-soft">
              <div className="wb-container">
                <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'flex-end', gap: 12 }}>
                  <div>
                    <div style={{ fontSize: 10.5, fontWeight: 700, letterSpacing: '0.18em', opacity: 0.65 }}>
                      LIVE ADMIN MENU ITEMS
                    </div>
                    <h2 className="wb-serif" style={{ margin: '4px 0 0', fontSize: 32 }}>
                      Explore Our Menu
                    </h2>
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                    <button
                      type="button"
                      className="wb-preset-pill"
                      style={previewCatId === 'ALL' ? { background: primaryBgColor, color: '#fff', borderColor: primaryBgColor } : undefined}
                      onClick={() => setPreviewCatId('ALL')}
                    >
                      All ({menuItems.filter((m) => m.available !== false).length})
                    </button>
                    {categories.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        className="wb-preset-pill"
                        style={previewCatId === c.id ? { background: primaryBgColor, color: '#fff', borderColor: primaryBgColor } : undefined}
                        onClick={() => setPreviewCatId(c.id)}
                      >
                        {c.name}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="wb-menu-grid">
                  {previewMenuDishes.map((dish) => {
                    const thumb = resolvePreviewUrl(dish.imageUrl, baseUrl);
                    return (
                      <div key={dish.id} className="wb-dish-row">
                        <div style={{ width: 68, height: 68, borderRadius: 8, overflow: 'hidden', background: 'rgba(0,0,0,0.06)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                          {thumb ? (
                            <img src={thumb} alt={dish.name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                          ) : (
                            <Utensils size={18} style={{ opacity: 0.45 }} />
                          )}
                        </div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                          <div>
                            <div style={{ fontSize: 14, fontWeight: 700 }}>{dish.name}</div>
                            <div style={{ fontSize: 12.5, opacity: 0.72, marginTop: 2 }}>
                              {formatMoneyMinor(dish.basePriceMinor)}
                            </div>
                          </div>
                          <span
                            style={{
                              padding: '5px 11px',
                              borderRadius: 999,
                              border: `1px solid ${accentColor}`,
                              color: accentColor,
                              fontSize: 11.5,
                              fontWeight: 700,
                            }}
                          >
                            + Add to Plate
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </section>

            {/* Deep Forest Experience Section */}
            <section className="wb-exp-band">
              <div className="wb-container wb-exp-grid">
                <div
                  className={`wb-collage wb-editable ${isSelected('experience-images') ? 'is-selected' : ''}`}
                  onClick={() => setSelected({ kind: 'experience-images' })}
                  title="Click to replace Experience tilted photos"
                >
                  <div className="wb-photo-main">
                    {expMainSrc ? (
                      <img src={expMainSrc} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                    ) : (
                      <div style={{ height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', opacity: 0.4 }}>
                        Click to upload Experience photo
                      </div>
                    )}
                  </div>
                  {expInsetSrc && (
                    <div className="wb-photo-inset">
                      <img src={expInsetSrc} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                    </div>
                  )}
                </div>

                <div
                  className={`wb-editable ${isSelected('experience-text') ? 'is-selected' : ''}`}
                  style={{ padding: 8 }}
                  onClick={() => setSelected({ kind: 'experience-text' })}
                  title="Click to edit Experience title, story & highlights"
                >
                  <div style={{ fontSize: 10.5, fontWeight: 700, letterSpacing: '0.2em', opacity: 0.7 }}>
                    THE EXPERIENCE
                  </div>
                  <h2 className="wb-serif" style={{ margin: '8px 0 0', fontSize: 38, lineHeight: 1.08, color: '#fff' }}>
                    {website.experienceTitle || 'More Than Just a Meal'}
                  </h2>
                  <p style={{ margin: '12px 0 0', fontSize: 14, lineHeight: 1.6, opacity: 0.82 }}>
                    {website.experienceText ||
                      website.aboutText ||
                      'A space for every mood — family dinners, casual meetups, or special celebrations.'}
                  </p>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 12, marginTop: 20 }}>
                    {parseHighlights(website.highlights).slice(0, 3).map((hl, i) => (
                      <div key={i} style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 12 }}>
                        <span style={{ width: 28, height: 28, borderRadius: 8, border: '1px solid rgba(255,255,255,0.22)', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>
                          <Sparkles size={14} />
                        </span>
                        <span>{hl}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </section>

            {/* Gallery Section */}
            <section className="wb-band-soft">
              <div className="wb-container">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div>
                    <div style={{ fontSize: 10.5, fontWeight: 700, letterSpacing: '0.18em', opacity: 0.65 }}>GALLERY</div>
                    <h2 className="wb-serif" style={{ margin: '4px 0 0', fontSize: 30 }}>Ambience &amp; Moments</h2>
                  </div>
                  <button
                    type="button"
                    className="k-btn"
                    onClick={() => setSelected({ kind: 'gallery' })}
                  >
                    <Upload size={14} /> Manage Gallery
                  </button>
                </div>

                <div className="wb-gallery-grid">
                  {galleryList.map((imgUrl, idx) => (
                    <div
                      key={`${imgUrl}-${idx}`}
                      className={`wb-gallery-tile wb-editable is-light ${isSelected('gallery', idx) ? 'is-selected' : ''}`}
                      onClick={() => setSelected({ kind: 'gallery', index: idx })}
                      title="Click to replace or remove this photo"
                    >
                      <img
                        src={resolvePreviewUrl(imgUrl, baseUrl)}
                        alt=""
                        style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                      />
                    </div>
                  ))}
                  {galleryList.length < 6 && (
                    <div
                      className="wb-gallery-tile wb-editable is-light"
                      style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 6, borderStyle: 'dashed' }}
                      onClick={() => setSelected({ kind: 'gallery' })}
                    >
                      <Plus size={18} />
                      <span style={{ fontSize: 12, fontWeight: 600 }}>Add Gallery Photo</span>
                    </div>
                  )}
                </div>
              </div>
            </section>

            {/* Reserve Band */}
            <section className="wb-band" style={{ borderBottom: 0 }}>
              <div className="wb-container" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 18 }}>
                <div>
                  <div style={{ fontSize: 10.5, fontWeight: 700, letterSpacing: '0.18em', opacity: 0.65 }}>
                    PLAN YOUR VISIT
                  </div>
                  <h2 className="wb-serif" style={{ margin: '6px 0 0', fontSize: 32 }}>Reserve Your Table</h2>
                  <p style={{ margin: '8px 0 0', fontSize: 13.5, opacity: 0.72 }}>
                    Book in advance and enjoy a seamless dining experience.
                  </p>
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
                  <span style={{ padding: '8px 12px', borderRadius: 8, background: 'var(--wb-card)', border: '1px solid var(--wb-line)', fontSize: 12.5 }}>
                    Select Date
                  </span>
                  <span style={{ padding: '8px 12px', borderRadius: 8, background: 'var(--wb-card)', border: '1px solid var(--wb-line)', fontSize: 12.5 }}>
                    2 Guests
                  </span>
                  <span className="wb-btn-accent">Check Availability</span>
                </div>
              </div>
            </section>

            {/* Footer */}
            <footer
              className={`wb-footer wb-editable ${isSelected('contact') ? 'is-selected' : ''}`}
              onClick={() => setSelected({ kind: 'contact' })}
              title="Click to edit Address, Phone, Hours & Email"
            >
              <div className="wb-container" style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 16 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  {logoSrc ? (
                    <img className="wb-brand-logo" src={logoSrc} alt="" />
                  ) : (
                    <span className="wb-brand-mark"><Leaf size={17} /></span>
                  )}
                  <span className="wb-serif" style={{ fontSize: 20, fontWeight: 700, color: '#fff' }}>
                    {settings.businessName || 'Restaurant'}
                  </span>
                </div>

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16, fontSize: 12.5 }}>
                  <span><MapPin size={13} style={{ verticalAlign: 'middle' }} /> {website.address || activeBranch?.address || 'Add address'}</span>
                  <span><Phone size={13} style={{ verticalAlign: 'middle' }} /> {website.phone || activeBranch?.phone || 'Add phone'}</span>
                  <span><Clock size={13} style={{ verticalAlign: 'middle' }} /> {website.businessHours || activeBranch?.businessHours || '09:00 - 23:00'}</span>
                  {website.email && <span><Mail size={13} style={{ verticalAlign: 'middle' }} /> {website.email}</span>}
                </div>
              </div>
            </footer>
          </div>
        </div>

        {/* ── Click-to-Edit Right Inspector Panel ──────────────────────────── */}
        {selected && (
          <aside className="wb-inspector" aria-label="Selected Element Editor">
            <div className="wb-inspector-head">
              <strong style={{ fontSize: 14 }}>
                {selected.kind === 'colors' && 'Theme Colors & Palette'}
                {selected.kind === 'brand' && 'Brand Logo & Name'}
                {selected.kind === 'hero-image' && 'Hero Banner Photo & Backdrop'}
                {selected.kind === 'hero-text' && 'Hero Wording & Button'}
                {selected.kind === 'signature' && "Chef's Picks Section"}
                {selected.kind === 'experience-images' && 'Experience Framed Photos'}
                {selected.kind === 'experience-text' && 'Experience Copy & Highlights'}
                {selected.kind === 'gallery' && 'Gallery Photos'}
                {selected.kind === 'contact' && 'Address, Hours & Contact'}
              </strong>
              <button
                type="button"
                className="k-btn"
                style={{ padding: '4px 8px' }}
                onClick={() => setSelected(null)}
                aria-label="Close inspector"
              >
                <X size={14} />
              </button>
            </div>

            {selected.kind === 'brand' && (
              <>
                <div>
                  <label className="k-label">Brand Logo (auto WebP)</label>
                  <div style={{ display: 'flex', gap: 8, marginTop: 6 }}>
                    <label className="k-btn k-btn-primary" style={{ flex: 1, justifyContent: 'center' }}>
                      <Upload size={14} /> {uploadingKey === 'logoImageUrl' ? 'Uploading…' : 'Upload Logo'}
                      <input type="file" accept="image/*" hidden onChange={(e) => void handleImageFile('logoImageUrl', e)} />
                    </label>
                    {website.logoImageUrl && (
                      <button
                        type="button"
                        className="k-btn"
                        onClick={() => updateWebsite({ logoImageUrl: '' })}
                      >
                        <Trash2 size={14} />
                      </button>
                    )}
                  </div>
                </div>
              </>
            )}

            {selected.kind === 'hero-image' && (
              <>
                <div>
                  <label className="k-label">Hero Banner Image (auto WebP)</label>
                  <div style={{ display: 'flex', gap: 8, marginTop: 6 }}>
                    <label className="k-btn k-btn-primary" style={{ flex: 1, justifyContent: 'center' }}>
                      <Upload size={14} /> {uploadingKey === 'heroImageUrl' ? 'Uploading…' : 'Change Hero Photo'}
                      <input type="file" accept="image/*" hidden onChange={(e) => void handleImageFile('heroImageUrl', e)} />
                    </label>
                    {website.heroImageUrl && (
                      <button type="button" className="k-btn" onClick={() => updateWebsite({ heroImageUrl: '' })}>
                        <Trash2 size={14} />
                      </button>
                    )}
                  </div>
                </div>
              </>
            )}

            {selected.kind === 'hero-text' && (
              <>
                <div>
                  <label className="k-label">Top Eyebrow Text</label>
                  <input
                    className="k-input"
                    value={website.badgeText ?? ''}
                    onChange={(e) => updateWebsite({ badgeText: e.target.value })}
                    placeholder="DINE • UNWIND • CELEBRATE"
                  />
                </div>
                <div>
                  <label className="k-label">Hero Headline</label>
                  <input
                    className="k-input"
                    value={website.headline ?? ''}
                    onChange={(e) => updateWebsite({ headline: e.target.value })}
                    placeholder="Food, Vibes and Good Company"
                  />
                </div>
                <div>
                  <label className="k-label">Tagline / Subcopy</label>
                  <textarea
                    className="k-input"
                    rows={3}
                    value={website.tagline ?? ''}
                    onChange={(e) => updateWebsite({ tagline: e.target.value })}
                  />
                </div>
                <div>
                  <label className="k-label">Primary Button Label</label>
                  <input
                    className="k-input"
                    value={website.ctaLabel ?? ''}
                    onChange={(e) => updateWebsite({ ctaLabel: e.target.value })}
                    placeholder="Reserve a Table"
                  />
                </div>
              </>
            )}

            {selected.kind === 'signature' && (
              <label style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 13.5, fontWeight: 600 }}>
                <input
                  type="checkbox"
                  checked={website.showPopularMenu !== false}
                  onChange={(e) => updateWebsite({ showPopularMenu: e.target.checked })}
                />
                Show Chef&apos;s Picks Band on Website
              </label>
            )}

            {selected.kind === 'experience-images' && (
              <>
                <div>
                  <label className="k-label">Main Tilted Dining Photo</label>
                  <div style={{ display: 'flex', gap: 8, marginTop: 6 }}>
                    <label className="k-btn k-btn-primary" style={{ flex: 1, justifyContent: 'center' }}>
                      <Upload size={14} /> {uploadingKey === 'experienceImageUrl' ? 'Uploading…' : 'Upload Main Photo'}
                      <input type="file" accept="image/*" hidden onChange={(e) => void handleImageFile('experienceImageUrl', e)} />
                    </label>
                    {website.experienceImageUrl && (
                      <button type="button" className="k-btn" onClick={() => updateWebsite({ experienceImageUrl: '' })}>
                        <Trash2 size={14} />
                      </button>
                    )}
                  </div>
                </div>
                <div>
                  <label className="k-label">Small Inset Corner Photo</label>
                  <div style={{ display: 'flex', gap: 8, marginTop: 6 }}>
                    <label className="k-btn k-btn-primary" style={{ flex: 1, justifyContent: 'center' }}>
                      <Upload size={14} /> {uploadingKey === 'experienceSecondaryImageUrl' ? 'Uploading…' : 'Upload Inset Photo'}
                      <input type="file" accept="image/*" hidden onChange={(e) => void handleImageFile('experienceSecondaryImageUrl', e)} />
                    </label>
                    {website.experienceSecondaryImageUrl && (
                      <button type="button" className="k-btn" onClick={() => updateWebsite({ experienceSecondaryImageUrl: '' })}>
                        <Trash2 size={14} />
                      </button>
                    )}
                  </div>
                </div>
              </>
            )}

            {selected.kind === 'experience-text' && (
              <>
                <div>
                  <label className="k-label">Experience Heading</label>
                  <input
                    className="k-input"
                    value={website.experienceTitle ?? ''}
                    onChange={(e) => updateWebsite({ experienceTitle: e.target.value })}
                    placeholder="More Than Just a Meal"
                  />
                </div>
                <div>
                  <label className="k-label">Experience Description</label>
                  <textarea
                    className="k-input"
                    rows={3}
                    value={website.experienceText ?? ''}
                    onChange={(e) => updateWebsite({ experienceText: e.target.value })}
                  />
                </div>
                <div>
                  <label className="k-label">3 Feature Callouts (separated by •)</label>
                  <input
                    className="k-input"
                    value={website.highlights ?? ''}
                    onChange={(e) => updateWebsite({ highlights: e.target.value })}
                    placeholder="Scenic Ambience • Fresh Daily Kitchen • Warm Hospitality"
                  />
                </div>
              </>
            )}

            {selected.kind === 'gallery' && (
              <div style={{ display: 'grid', gap: 10 }}>
                {galleryList.map((url, idx) => (
                  <div key={`${url}-${idx}`} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <img
                      src={resolvePreviewUrl(url, baseUrl)}
                      alt=""
                      style={{ width: 52, height: 40, borderRadius: 6, objectFit: 'cover' }}
                    />
                    <label className="k-btn" style={{ flex: 1, justifyContent: 'center' }}>
                      <Upload size={13} /> {uploadingKey === `gallery-${idx}` ? 'Uploading…' : `Replace #${idx + 1}`}
                      <input type="file" accept="image/*" hidden onChange={(e) => void handleImageFile('gallery', e, idx)} />
                    </label>
                    <button
                      type="button"
                      className="k-btn"
                      onClick={() => updateWebsite({ galleryImageUrls: galleryList.filter((_, i) => i !== idx) })}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                ))}
                {galleryList.length < 6 && (
                  <label className="k-btn k-btn-primary" style={{ justifyContent: 'center' }}>
                    <Plus size={14} /> {uploadingKey === 'gallery' ? 'Uploading…' : 'Add Gallery Photo'}
                    <input type="file" accept="image/*" hidden onChange={(e) => void handleImageFile('gallery', e)} />
                  </label>
                )}
              </div>
            )}

            {selected.kind === 'contact' && (
              <>
                <div>
                  <label className="k-label">Address</label>
                  <input
                    className="k-input"
                    value={website.address ?? ''}
                    onChange={(e) => updateWebsite({ address: e.target.value })}
                  />
                </div>
                <div>
                  <label className="k-label">Phone</label>
                  <input
                    className="k-input"
                    value={website.phone ?? ''}
                    onChange={(e) => updateWebsite({ phone: e.target.value })}
                  />
                </div>
                <div>
                  <label className="k-label">Opening Hours</label>
                  <input
                    className="k-input"
                    value={website.businessHours ?? ''}
                    onChange={(e) => updateWebsite({ businessHours: e.target.value })}
                  />
                </div>
                <div>
                  <label className="k-label">Email</label>
                  <input
                    className="k-input"
                    value={website.email ?? ''}
                    onChange={(e) => updateWebsite({ email: e.target.value })}
                  />
                </div>
              </>
            )}

            {/* Universal Colors Editor available on every selection so color editing is always 1 click away */}
            <div style={{ borderTop: '1px solid rgba(15,23,42,0.08)', paddingTop: 12 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                <label className="k-label" style={{ margin: 0 }}>Website Colors</label>
                <button
                  type="button"
                  style={{ border: 0, background: 'none', color: '#2563eb', fontSize: 11.5, fontWeight: 600, cursor: 'pointer' }}
                  onClick={() => applyPreset(preset)}
                >
                  Reset Preset
                </button>
              </div>
              <div className="wb-color-grid">
                <label className="wb-color-tile">
                  <input
                    type="color"
                    value={primaryBgColor}
                    onChange={(e) => updateWebsite({ primaryBgColor: e.target.value })}
                  />
                  <div>
                    <div style={{ fontSize: 11, fontWeight: 700 }}>Dark Band</div>
                    <div style={{ fontSize: 10.5, opacity: 0.65 }}>{primaryBgColor}</div>
                  </div>
                </label>

                <label className="wb-color-tile">
                  <input
                    type="color"
                    value={surfaceBgColor}
                    onChange={(e) => updateWebsite({ surfaceBgColor: e.target.value })}
                  />
                  <div>
                    <div style={{ fontSize: 11, fontWeight: 700 }}>Page Bg</div>
                    <div style={{ fontSize: 10.5, opacity: 0.65 }}>{surfaceBgColor}</div>
                  </div>
                </label>

                <label className="wb-color-tile">
                  <input
                    type="color"
                    value={accentColor}
                    onChange={(e) => updateWebsite({ accentColor: e.target.value })}
                  />
                  <div>
                    <div style={{ fontSize: 11, fontWeight: 700 }}>Buttons</div>
                    <div style={{ fontSize: 10.5, opacity: 0.65 }}>{accentColor}</div>
                  </div>
                </label>

                <label className="wb-color-tile">
                  <input
                    type="color"
                    value={textColor}
                    onChange={(e) => updateWebsite({ textColor: e.target.value })}
                  />
                  <div>
                    <div style={{ fontSize: 11, fontWeight: 700 }}>Text Ink</div>
                    <div style={{ fontSize: 10.5, opacity: 0.65 }}>{textColor}</div>
                  </div>
                </label>
              </div>
            </div>
          </aside>
        )}
      </div>
    </div>
  );
}
