/** A light is on unless its `level` prop, as drawn now, is exactly 0. A light with no `level` is on. The one place this rule is written. */
export const lightOn = (l) => l.props["level"] !== 0;
