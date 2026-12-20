import { PageHeader } from '../core/ui';
import type { KalasApiClient } from '../core/api';
import type { FeatureFlagDto } from '../core/contracts';

export function FeatureFlagsPage({
  api,
  flags,
  onReload,
  pushToast,
}: {
  api: KalasApiClient;
  flags: FeatureFlagDto[];
  onReload: () => Promise<void>;
  pushToast: (msg: string, kind?: 'info' | 'success' | 'error') => void;
}) {
  const toggleFlag = async (flag: FeatureFlagDto, field: 'enabledGlobally' | 'killSwitchActive') => {
    try {
      await api.patch(`/api/v1/platform/feature-flags/${flag.id}?reason=Operator+toggle`, {
        ...flag,
        [field]: !flag[field],
      });
      pushToast(`Updated feature flag ${flag.key}`, 'success');
      await onReload();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Permission denied', 'error');
    }
  };

  return (
    <>
      <PageHeader title="Feature Flags & Kill Switches" subtitle="Every rollout and emergency kill-switch change is recorded in audit logs." />
      <div className="k-table-wrap">
        <table className="k-table">
          <thead><tr><th>Flag Key</th><th>Plans</th><th>Rollout</th><th>Global</th><th>Kill Switch</th><th>Updated By</th></tr></thead>
          <tbody>
            {flags.map((f) => (
              <tr key={f.id}>
                <td><strong>{f.name}</strong><div className="k-mono k-muted">{f.key}</div></td>
                <td>{f.enabledPlans.join(', ')}</td>
                <td>{f.rolloutPercent}%</td>
                <td>
                  <button type="button" className={`k-btn k-btn-sm ${f.enabledGlobally ? 'k-btn-success' : ''}`} onClick={() => void toggleFlag(f, 'enabledGlobally')}>
                    {f.enabledGlobally ? 'Enabled' : 'Disabled'}
                  </button>
                </td>
                <td>
                  <button type="button" className={`k-btn k-btn-sm ${f.killSwitchActive ? 'k-btn-danger' : ''}`} onClick={() => void toggleFlag(f, 'killSwitchActive')}>
                    {f.killSwitchActive ? 'KILLED' : 'Off'}
                  </button>
                </td>
                <td className="k-muted">{f.updatedBy}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
