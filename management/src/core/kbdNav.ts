export function isTypingTarget(el: EventTarget | null): boolean {
  if (!(el instanceof HTMLElement)) return false;
  const tag = el.tagName;
  if (tag === 'INPUT') {
    const inputType = (el as HTMLInputElement).type?.toLowerCase();
    return !['checkbox', 'radio', 'button', 'submit', 'reset'].includes(inputType);
  }
  if (tag === 'TEXTAREA' || tag === 'SELECT') return true;
  return el.isContentEditable;
}

export function hasOpenModal(): boolean {
  if (typeof document === 'undefined') return false;
  return document.querySelectorAll('.k-modal-backdrop').length > 0;
}

export type GridDirection = 'LEFT' | 'RIGHT' | 'UP' | 'DOWN';

export function findNextGridIndex(
  elements: Array<HTMLElement | null>,
  currentIdx: number,
  direction: GridDirection
): number {
  const valid = elements
    .map((el, idx) => ({ el, idx }))
    .filter((entry): entry is { el: HTMLElement; idx: number } => Boolean(entry.el));
  if (valid.length === 0) return -1;

  if (currentIdx < 0 || !elements[currentIdx]) {
    return valid[0].idx;
  }

  if (direction === 'RIGHT') {
    const pos = valid.findIndex((v) => v.idx === currentIdx);
    return valid[Math.min(valid.length - 1, pos + 1)].idx;
  }
  if (direction === 'LEFT') {
    const pos = valid.findIndex((v) => v.idx === currentIdx);
    return valid[Math.max(0, pos - 1)].idx;
  }

  const curRect = elements[currentIdx]!.getBoundingClientRect();
  const curCenterX = curRect.left + curRect.width / 2;

  if (direction === 'DOWN') {
    const below = valid
      .map((v) => ({ ...v, rect: v.el.getBoundingClientRect() }))
      .filter((v) => v.rect.top > curRect.top + 8);
    if (below.length === 0) return currentIdx;
    const minTop = Math.min(...below.map((v) => v.rect.top));
    const row = below.filter((v) => Math.abs(v.rect.top - minTop) <= 18);
    row.sort(
      (a, b) =>
        Math.abs(a.rect.left + a.rect.width / 2 - curCenterX) -
        Math.abs(b.rect.left + b.rect.width / 2 - curCenterX)
    );
    return row[0].idx;
  }

  const above = valid
    .map((v) => ({ ...v, rect: v.el.getBoundingClientRect() }))
    .filter((v) => v.rect.top < curRect.top - 8);
  if (above.length === 0) return currentIdx;
  const maxTop = Math.max(...above.map((v) => v.rect.top));
  const row = above.filter((v) => Math.abs(v.rect.top - maxTop) <= 18);
  row.sort(
    (a, b) =>
      Math.abs(a.rect.left + a.rect.width / 2 - curCenterX) -
      Math.abs(b.rect.left + b.rect.width / 2 - curCenterX)
  );
  return row[0].idx;
}
