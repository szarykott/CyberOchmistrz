import { declineUnit } from '../../utils/polishDeclension';

export type Dimension = 'mass' | 'volume' | 'count';

const units = {
  mass: ['mg', 'g', 'dag', 'kg'],
  volume: ['ml', 'cl', 'dl', 'l'],
  count: ['szt.']
};

export function unitsFor(dimension: Dimension): readonly string[] {
  return [...units[dimension]];
}

export function dimensionOf(unit: string): Dimension {
  if (units.mass.includes(unit)) return 'mass';
  if (units.volume.includes(unit)) return 'volume';
  return 'count';
}

export function compatibleUnits(a: string, b: string): boolean {
  if (!a.trim() || !b.trim()) return false;
  const dimension = dimensionOf(a);
  return dimension === 'count' ? a === b : dimension === dimensionOf(b);
}

// Represent the decimal written by the author as a fraction. In particular,
// a ratio may have a repeating decimal expansion before the final ceiling.
export class Exact {
  private constructor(private readonly numerator: bigint, private readonly denominator: bigint) {
    Object.freeze(this);
  }

  static of(amount: number | Exact): Exact {
    if (amount instanceof Exact) return amount;
    if (!Number.isFinite(amount) || amount < 0) throw new Error('Nieprawidłowa ilość.');
    const [digits, exponent = '0'] = amount.toString().split('e');
    const [whole, fraction = ''] = digits.split('.');
    const scale = fraction.length - Number(exponent);
    return Exact.reduced(BigInt(whole + fraction) * BigInt(10) ** BigInt(Math.max(-scale, 0)),
      BigInt(10) ** BigInt(Math.max(scale, 0)));
  }

  private static reduced(numerator: bigint, denominator: bigint): Exact {
    let a = numerator;
    let b = denominator;
    while (b) [a, b] = [b, a % b];
    return new Exact(numerator / a, denominator / a);
  }

  add(amount: number | Exact): Exact {
    const other = Exact.of(amount);
    return Exact.reduced(this.numerator * other.denominator + other.numerator * this.denominator,
      this.denominator * other.denominator);
  }

  multiply(amount: number | Exact): Exact {
    const other = Exact.of(amount);
    return Exact.reduced(this.numerator * other.numerator, this.denominator * other.denominator);
  }

  divide(amount: number | Exact): Exact {
    const other = Exact.of(amount);
    if (!other.numerator) throw new Error('Dzielnik musi być dodatni.');
    return Exact.reduced(this.numerator * other.denominator, this.denominator * other.numerator);
  }

  ceil(): Exact {
    return new Exact((this.numerator + this.denominator - BigInt(1)) / this.denominator, BigInt(1));
  }

  toNumber(): number {
    const numerator = Number(this.numerator);
    const denominator = Number(this.denominator);
    if (Number.isSafeInteger(numerator) && Number.isSafeInteger(denominator)) return numerator / denominator;
    // Neither operand needs to fit in a Number when their quotient does.
    // Keep at least 17 significant digits for a round trip through decimal text.
    const scale = Math.max(0, 17 + this.denominator.toString().length - this.numerator.toString().length);
    const digits = this.numerator * BigInt(10) ** BigInt(scale) / this.denominator;
    const value = Number(`${digits}e-${scale}`);
    if (!Number.isFinite(value) || value === 0) throw new Error('Ilość poza zakresem.');
    return value;
  }
}

// Physical quantities are measured in grams and millilitres respectively.
// Named pieces have no conversion outside the purchase ratio of their product.
const factors = new Map([
  ['mg', 0.001], ['g', 1], ['dag', 10], ['kg', 1000],
  ['ml', 1], ['cl', 10], ['dl', 100], ['l', 1000]
]);

export function convertAmount(amount: number | Exact, from: string, to: string): Exact {
  if (!compatibleUnits(from, to)) throw new Error(`Niezgodne jednostki: ${from} i ${to}.`);
  if (from === to) return Exact.of(amount);
  return Exact.of(amount).multiply(factors.get(from)!).divide(factors.get(to)!);
}

export function readableAmount(amount: number | Exact, unit: string): { amount: number; unit: string } {
  const dimension = dimensionOf(unit);
  if (dimension === 'count') return { amount: Exact.of(amount).toNumber(), unit };
  const base = dimension === 'mass' ? 'g' : 'ml';
  const inBase = convertAmount(amount, unit, base);
  const magnitude = inBase.toNumber();
  if (magnitude >= 1000) unit = dimension === 'mass' ? 'kg' : 'l';
  else if (dimension === 'mass' && magnitude > 0 && magnitude < 1) unit = 'mg';
  else unit = base;
  return { amount: convertAmount(inBase, base, unit).toNumber(), unit };
}

const decimal = new Intl.NumberFormat('pl-PL', { maximumSignificantDigits: 12 });

export function formatAmount(amount: number | Exact, unit: string): string {
  const display = readableAmount(amount, unit);
  return `${decimal.format(display.amount)} ${declineUnit(display.unit, display.amount)}`;
}
