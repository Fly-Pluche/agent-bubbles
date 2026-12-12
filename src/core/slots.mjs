// Removed descendants may no longer have a parent. Mutation records retain their
// target, so writes inside detached managed subtrees can still be recognized.
export function isManagedNode(node) {
  const element = node?.nodeType === 1 ? node : (node?.parentElement || (node?.parentNode?.nodeType === 1 ? node.parentNode : null));
  return Boolean(element?.closest?.('[data-ab-managed="true"]'));
}

// A node may have been edited underneath a managed slot and detached again
// before delivery. Its removal record preserves the ancestry for the batch.
export function hasHostMutation(records) {
  if (!records?.length) return false;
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
      for (const child of record.removedNodes || []) if (!child.parentNode) detached.add(child);
    }
  }
  return records.some(record => !managed(record.target) && (record.type !== 'childList' ||
    [...(record.addedNodes || []), ...(record.removedNodes || [])].some(node => !managed(node))));
}

export function createSlotManager(doc) {
  const slots = new Map();
  function matchingSlots(host, slotName) {
    if (!host?.children) return [];
    return Array.from(host.children).filter(child =>
      child.getAttribute?.('data-ab-managed') === 'true' && child.getAttribute?.('data-ab-slot') === slotName);
  }
  function removeSlot(host, slotName) {
    const map = slots.get(host);
    const tracked = map?.get(slotName);
    tracked?.remove?.();
    for (const child of matchingSlots(host, slotName)) {
      if (child !== tracked) child.remove?.();
    }
    map?.delete(slotName);
    if (!map?.size) slots.delete(host);
  }
  function ensureSlot(host, slotName, { layer, position, className, prepend = false } = {}) {
    if (!host?.children) return null;
    let map = slots.get(host);
    if (!map) slots.set(host, map = new Map());
    let slot = map.get(slotName);
    const existing = matchingSlots(host, slotName);
    if (!slot || slot.parentNode !== host) {
      slot?.remove?.();
      slot = existing[0] || null;
      for (let i = 1; i < existing.length; i++) existing[i].remove?.();
      if (!slot) {
        slot = doc.createElement('span');
        slot.setAttribute('data-ab-managed', 'true');
        slot.setAttribute('data-ab-slot', slotName);
        slot.setAttribute('aria-hidden', 'true');
        if (prepend) host.prepend(slot);
        else host.append(slot);
      }
      map.set(slotName, slot);
    } else if (existing.length > 1) {
      for (const child of existing) {
        if (child !== slot) child.remove?.();
      }
    }
    if (layer !== undefined) slot.setAttribute('data-ab-layer', String(layer));
    if (position) slot.style.position = position;
    if (className) slot.className = className;
    return slot;
  }
  function clearAll() {
    for (const [host, map] of slots) {
      for (const [slotName, slot] of map) {
        slot?.remove?.();
        for (const child of matchingSlots(host, slotName)) {
          if (child !== slot) child.remove?.();
        }
      }
    }
    slots.clear();
  }
  return { ensureSlot, removeSlot, clearAll, isManagedNode };
}
