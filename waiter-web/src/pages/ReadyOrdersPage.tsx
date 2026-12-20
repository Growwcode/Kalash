import { WaiterOrdersBoard } from '../components/WaiterOrdersBoard';
import type { KalasApiClient } from '../core/api';
import type { DiningTableDto, OrderDto } from '../core/contracts';

export function ReadyOrdersPage({
  api,
  orders,
  tables,
  onAddItems,
  onReload,
  pushToast,
}: {
  api: KalasApiClient;
  orders: OrderDto[];
  tables: DiningTableDto[];
  onAddItems: (order: OrderDto) => void;
  onReload: () => Promise<void>;
  pushToast: (msg: string, kind?: 'info' | 'success' | 'error') => void;
}) {
  return (
    <WaiterOrdersBoard
      title="Ready Orders to Serve"
      mode="ready"
      api={api}
      orders={orders}
      tables={tables}
      onAddItems={onAddItems}
      onReload={onReload}
      pushToast={pushToast}
    />
  );
}
