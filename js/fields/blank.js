/* Empty 12 x 12 ft field, and the base for a field picture from the user's computer. */
(function (root) {
  'use strict';
  const SV = root.SV = root.SV || {};
  const walls = { '+x': 'Audience', '-x': 'Rear wall', '-y': 'Red alliance', '+y': 'Blue alliance' };
  const starts = [
    { name: 'Audience wall', wall: '+x', along: -12, heading: 180 },
    { name: 'Red wall, middle', wall: '-y', along: 0, heading: 90 },
    { name: 'Rear wall', wall: '-x', along: -12, heading: 0 },
  ];

  SV.fields.register({ id: 'blank', name: 'Blank field', season: 'any season', walls, starts });
  SV.fields.register({ id: 'custom', name: 'Your own picture', season: 'any season', walls, starts, custom: true });
})(typeof window !== 'undefined' ? window : globalThis);
