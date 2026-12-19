const numerator = 'x²';
const denominator = 'x² − 4x + 3';
export const RENATO_FUNCTION = numerator + ' / (' + denominator + ')';
export const RENATO_TASK = Object.freeze({ name: 'f(x)', numerator, denominator, expression: RENATO_FUNCTION });
