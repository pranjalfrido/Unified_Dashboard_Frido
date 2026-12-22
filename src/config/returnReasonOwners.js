// Return analysis: who can fix each return reason.
// EDIT THIS FILE to change an owner or merge two spellings of a reason. Nothing else needs to change.
//
// OWNER_OF: reason (as written in the data, matched ignoring case and spaces around "/") -> owner.
//   An owner is one of the keys of OWNERS below. A reason that is not listed shows as "Unmapped" and still counts in the totals.
// ALIASES: a spelling in the data -> the reason it is merged into (e.g. "Damage/ Quality Issues" is "Damage/ Quality Issue").

export const OWNERS = {
  Product: { label: 'Product', title: 'PRODUCT · FIT, COMFORT, QUALITY', note: 'comfort issue, not as expected, damage' },
  Customer: { label: 'Customer', title: 'CUSTOMER · ORDERED WRONG', note: 'size guide and listing clarity' },
  Warehouse: { label: 'Warehouse', title: 'WAREHOUSE · SENT WRONG / MISSING', note: 'picking and packing errors, fully avoidable' },
}

export const OWNER_OF = {
  'Comfort Issue': 'Product',
  'Not as expected': 'Product',
  'Damage/ Quality Issue': 'Product',
  'Ordered Incorrect Size/ Product/ Colour': 'Customer',
  'Received Incorrect Size/ Product/ Colour': 'Warehouse',
  'Missing Item/ Part': 'Warehouse',
}

export const ALIASES = {
  'Damage/ Quality Issues': 'Damage/ Quality Issue',
}
