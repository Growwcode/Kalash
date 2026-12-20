import { KitchenTicketBoard, type KitchenStationDto } from '../components/KitchenTicketBoard';
import type { KalasApiClient } from '../../../core/api';
import type { KitchenTicketDto } from '../../../core/contracts';

interface BoardPageProps {
  tickets: KitchenTicketDto[];
  stations: KitchenStationDto[];
  selectedStation: string;
  onSelectStation: (stationCode: string) => void;
  nowMs: number;
  api: KalasApiClient;
  onReload: () => Promise<void>;
  pushToast: (msg: string, kind?: 'info' | 'success' | 'error') => void;
}

export function KitchenQueuePage(props: BoardPageProps) {
  return (
    <KitchenTicketBoard
      {...props}
      title="Kitchen Queue"
      tickets={props.tickets.filter((kt) => kt.status !== 'COMPLETED' && kt.status !== 'CANCELLED')}
    />
  );
}
