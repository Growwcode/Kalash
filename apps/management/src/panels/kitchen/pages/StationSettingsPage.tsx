import { PageHeader, StatusBadge } from '../../../core/ui';
import type { KalasApiClient } from '../../../core/api';
import type { KitchenStationDto } from '../components/KitchenTicketBoard';

export function StationSettingsPage({
  api,
  stations,
  canManageStations,
  onReload,
  pushToast,
}: {
  api: KalasApiClient;
  stations: KitchenStationDto[];
  canManageStations: boolean;
  onReload: () => Promise<void>;
  pushToast: (msg: string, kind?: 'info' | 'success' | 'error') => void;
}) {
  return (
    <>
      <PageHeader title="Kitchen Station Target Settings" subtitle="Target prep times govern delayed-ticket highlights. Manager authorization required to edit." />
      <div className="k-grid k-grid-2">
        {stations.map((st) => (
          <div key={st.id} className="k-card">
            <div className="k-between">
              <strong>{st.name}</strong>
              <StatusBadge status={st.active ? 'ACTIVE' : 'PAUSED'} />
            </div>
            <div className="k-row" style={{ marginTop: 12 }}>
              <label className="k-label" style={{ margin: 0 }}>Target Prep (min):</label>
              <input
                className="k-input"
                style={{ width: 90 }}
                type="number"
                min={1}
                disabled={!canManageStations}
                defaultValue={st.targetPrepMinutes}
                onBlur={async (e) => {
                  if (!canManageStations) return;
                  await api.patch(`/api/v1/kitchen/stations/${st.id}`, {
                    targetPrepMinutes: Number(e.target.value),
                    active: st.active,
                  });
                  pushToast(`Updated ${st.name} target`, 'success');
                  await onReload();
                }}
              />
            </div>
          </div>
        ))}
      </div>
    </>
  );
}
