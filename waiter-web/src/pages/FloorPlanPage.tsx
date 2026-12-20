import { WaiterTablesBoard } from '../components/WaiterTablesBoard';
import type { DiningTableDto, OrderDto } from '../core/contracts';

export function FloorPlanPage({
  tables,
  orders,
  onSelectTable,
}: {
  tables: DiningTableDto[];
  orders: OrderDto[];
  onSelectTable: (tableId: string, existingOrder: OrderDto | null, chairNumbers?: number[]) => void;
}) {
  return (
    <WaiterTablesBoard
      title="Areas & Tables"
      tables={tables}
      orders={orders}
      onSelectTable={onSelectTable}
    />
  );
}
