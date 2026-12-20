import { MenuManagementSection } from '../MenuManagementSection';
import type { KalasApiClient } from '../../../core/api';
import type { MenuCategoryDto, MenuItemDto } from '../../../core/contracts';

export function MenuManagementPage({
  api,
  categories,
  menuItems,
  onReload,
}: {
  api: KalasApiClient;
  categories: MenuCategoryDto[];
  menuItems: MenuItemDto[];
  onReload: () => Promise<void>;
}) {
  return (
    <MenuManagementSection
      api={api}
      categories={categories}
      menuItems={menuItems}
      onReload={onReload}
    />
  );
}
