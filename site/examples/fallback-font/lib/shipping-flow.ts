// A flow with Japanese labels, which the bundled fonts do not have.
export const SHIPPING_FLOW = `flowchart LR
  order[注文 Order] --> pack[梱包 Pack]
  pack --> ship[発送 Ship]
  ship --> done([届いた Delivered])`;
