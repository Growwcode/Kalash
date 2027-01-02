import { col, COLLECTIONS } from '../config/db.js';
export function formatTableName(tableNumber) {
    const raw = String(tableNumber ?? '').trim();
    if (!raw)
        return '';
    return /^table\b/i.test(raw) ? raw : `Table ${raw}`;
}
export async function resolveTableSectionName(tenantId, table) {
    if (!table)
        return null;
    if (table.sectionId) {
        const sec = await col(COLLECTIONS.floorSections).findOne({ _id: String(table.sectionId), tenantId }, { projection: { name: 1 } });
        if (sec?.name)
            return String(sec.name).trim();
    }
    const existing = String(table.sectionName ?? '').trim();
    return existing || null;
}
/**
 * Enriches orders, kitchen tickets, invoices, or waiter calls with live `tableNumber` and `sectionName` (area name)
 * from `tables` + `floor_sections` so even existing records show e.g. `AC room · Table 1` / `Hall · Table 1`.
 */
export async function enrichDocsWithTableSection(tenantId, docs) {
    if (!Array.isArray(docs) || docs.length === 0)
        return docs;
    const tableIds = Array.from(new Set(docs
        .filter((d) => d?.tableId && (!d.tableNumber || !d.sectionName))
        .map((d) => String(d.tableId))));
    if (tableIds.length === 0)
        return docs;
    const tables = await col(COLLECTIONS.tables)
        .find({ tenantId, _id: { $in: tableIds } }, { projection: { _id: 1, tableNumber: 1, sectionId: 1, sectionName: 1 } })
        .toArray();
    const sectionIds = Array.from(new Set(tables.map((t) => (t.sectionId ? String(t.sectionId) : '')).filter(Boolean)));
    const sections = sectionIds.length > 0
        ? await col(COLLECTIONS.floorSections)
            .find({ tenantId, _id: { $in: sectionIds } }, { projection: { _id: 1, name: 1 } })
            .toArray()
        : [];
    const sectionById = new Map(sections.map((s) => [String(s._id), String(s.name ?? '').trim()]));
    const tableInfoMap = new Map(tables.map((t) => [
        String(t._id),
        {
            tableNumber: t.tableNumber ? String(t.tableNumber).trim() : null,
            sectionName: (t.sectionId ? sectionById.get(String(t.sectionId)) : null) || (t.sectionName ? String(t.sectionName).trim() : null),
        },
    ]));
    return docs.map((d) => {
        if (!d?.tableId)
            return d;
        const info = tableInfoMap.get(String(d.tableId));
        if (!info)
            return d;
        return {
            ...d,
            tableNumber: d.tableNumber || info.tableNumber,
            sectionName: d.sectionName || info.sectionName,
        };
    });
}
//# sourceMappingURL=tableDisplay.js.map