import { KitchenTicketBoard, type KitchenStationDto } from '../components/KitchenTicketBoard';
import type { KalasApiClient } from '../../../core/api';
import type { KitchenTicketDto } from '../../../core/contracts';

export function CompletedTicketsPage(props: {
  tickets: KitchenTicketDto[];
  stations: KitchenStationDto[];
  selectedStation: string;
  onSelectStation: (stationCode: string) => void;
  nowMs: number;
  api: KalasApiClient;
  onReload: () => Promise<void>;
  pushToast: (msg: string, kind?: 'info' | 'success' | 'error') => void;
}) {
  return (
    <KitchenTicketBoard
      {...props}
      title="Completed"
      tickets={props.tickets.filter((kt) => kt.status === 'COMPLETED')}
    />
  );
}
