// Removed descendants may no longer have a parent. Mutation records retain their
// target, so writes inside detached managed subtrees can still be recognized.
export function isManagedNode(node) {
  const element = node?.nodeType === 1 ? node : node?.parentElement;
  return Boolean(element?.closest?.('[data-ab-managed="true"]'));
}

// A node may have been edited underneath a managed slot and detached again
// before delivery. Its removal record preserves the ancestry for the batch.
export function hasHostMutation(records) {
  const detached = new Set();
  const managed = node => {
    if (isManagedNode(node)) return true;
    for (let current = node; current; current = current.parentNode) {
      if (detached.has(current)) return true;
    }
    return false;
  };
  for (let i = records.length - 1; i >= 0; --i) {
    const record = records[i];
    if (record.type === 'childList' && managed(record.target)) {
      for (const child of record.removedNodes) if (!child.parentNode) detached.add(child);
    }
  }
  return records.some(record => !managed(record.target) && (record.type !== 'childList' ||
    [...record.addedNodes, ...record.removedNodes].some(node => !managed(node))));
}

export function createSlotManager(doc) {
  const slots = new Map();
  function removeSlot(host, slotName) {
    const map = slots.get(host);
    map?.get(slotName)?.remove();
    map?.delete(slotName);
    if (!map?.size) slots.delete(host);
  }
  function ensureSlot(host, slotName, { layer, position, className, prepend = false } = {}) {
    let map = slots.get(host);
    if (!map) slots.set(host, map = new Map());
    let slot = map.get(slotName);
    if (!slot || slot.parentNode !== host) {
      slot?.remove();
      slot = Array.from(host.children).find(child => child.getAttribute('data-ab-managed') === 'true'
        && child.getAttribute('data-ab-slot') === slotName);
      if (!slot) {
        slot = doc.createElement('span');
        slot.setAttribute('data-ab-managed', 'true');
        slot.setAttribute('data-ab-slot', slotName);
        slot.setAttribute('aria-hidden', 'true');
        if (prepend) host.prepend(slot);
        else host.append(slot);
      }
      map.set(slotName, slot);
    }
    if (layer !== undefined) slot.setAttribute('data-ab-layer', String(layer));
    if (position) slot.style.position = position;
    if (className) slot.className = className;
    return slot;
  }
  function clearAll() {
    for (const map of slots.values()) for (const slot of map.values()) slot.remove();
    slots.clear();
  }
  return { ensureSlot, removeSlot, clearAll, isManagedNode };
}
