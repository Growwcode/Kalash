import { PageHeader } from '../core/ui';

export function PlatformSettingsPage() {
  return (
    <>
      <PageHeader title="Platform Settings" subtitle="Security, data retention, and isolation guarantees." />
      <div className="k-card">
        <h3 className="k-card-title">Active Platform Policies</h3>
        <ul style={{ margin: 0, paddingLeft: 18, lineHeight: 1.8 }}>
          <li>Super Admin cannot access tenant POS orders without explicit consent-logged support access.</li>
          <li>Suspending a tenant preserves all local and cloud operational records.</li>
          <li>Refresh token rotation enabled (14-day sliding revocation).</li>
          <li>OpenAPI 3 schema published at <span className="k-mono">/swagger-ui.html</span>.</li>
        </ul>
      </div>
    </>
  );
}
