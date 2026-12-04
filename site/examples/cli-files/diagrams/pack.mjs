const BAND = 14;

// One shape of your own: a card with a tinted band along its top.
export default {
  shapes: [
    {
      name: 'custom:card',
      size: { w: 150, h: 64 },
      standIn: 'round',
      outline: (w, h) => `M0 0H${w}V${h}H0Z`,
      parts: w => [
        {
          type: 'path',
          d: `M0 0H${w}V${BAND}H0Z`,
          paint: 'solid',
          opacity: 0.25,
        },
      ],
      label: (w, h) => ({ x: 0, y: BAND, w, h: h - BAND }),
    },
  ],
};
