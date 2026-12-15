import { AssetConfig, AssetId, ChartTimeframe, CurrencyCode, PricePoint } from '../types/wallet';

export const ASSET_ORDER: AssetId[] = ['usdt', 'gram', 'btc', 'eth'];

export const CURRENCY_RATES: Record<CurrencyCode, { rate: number; symbol: string }> = {
  USD: { rate: 1, symbol: '$' },
  EUR: { rate: 0.92, symbol: '€' },
  GBP: { rate: 0.79, symbol: '£' },
};

function buildSeries(
  basePrice: number,
  volatility: number,
  drift: number,
  labels: string[],
  seed: number
): PricePoint[] {
  const count = labels.length;
  const points: PricePoint[] = [];
  let price = basePrice / (1 + drift);

  for (let i = 0; i < count; i++) {
    const progress = count > 1 ? i / (count - 1) : 1;
    const wave =
      Math.sin((i + seed) * 0.85) * volatility * 0.55 +
      Math.cos((i + seed * 1.7) * 1.65) * volatility * 0.35;
    const trended = (basePrice / (1 + drift)) * (1 + drift * progress);
    price = i === count - 1 ? basePrice : Math.max(basePrice * 0.1, trended * (1 + wave));
    points.push({
      label: labels[i],
      price: Number(price.toFixed(basePrice < 10 ? 4 : 2)),
    });
  }
  return points;
}

const LABELS_24H = [
  '00:00', '02:00', '04:00', '06:00', '08:00', '10:00',
  '12:00', '14:00', '16:00', '18:00', '20:00', '22:00', 'Now',
];
const LABELS_7D = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const LABELS_1M = ['W1', 'W1+', 'W2', 'W2+', 'W3', 'W3+', 'W4', 'Now'];
const LABELS_1Y = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const LABELS_ALL = ['2022', '2023', '2024', '2025', '2026'];

function buildCharts(
  priceUsd: number,
  volatility: number,
  changes: Record<ChartTimeframe, number>,
  seed: number
): Record<ChartTimeframe, PricePoint[]> {
  return {
    '24H': buildSeries(priceUsd, volatility * 0.4, changes['24H'] / 100, LABELS_24H, seed),
    '7D': buildSeries(priceUsd, volatility * 0.7, changes['7D'] / 100, LABELS_7D, seed + 3),
    '1M': buildSeries(priceUsd, volatility, changes['1M'] / 100, LABELS_1M, seed + 7),
    '1Y': buildSeries(priceUsd, volatility * 1.5, changes['1Y'] / 100, LABELS_1Y, seed + 11),
    ALL: buildSeries(priceUsd, volatility * 1.8, changes.ALL / 100, LABELS_ALL, seed + 15),
  };
}

const usdtChanges: Record<ChartTimeframe, number> = {
  '24H': 0.01,
  '7D': 0.02,
  '1M': 0.03,
  '1Y': 0.05,
  ALL: 0.12,
};

const gramChanges: Record<ChartTimeframe, number> = {
  '24H': 2.84,
  '7D': 6.45,
  '1M': 14.2,
  '1Y': 42.6,
  ALL: 128.4,
};

const btcChanges: Record<ChartTimeframe, number> = {
  '24H': 1.72,
  '7D': 4.91,
  '1M': 9.85,
  '1Y': 38.4,
  ALL: 245.0,
};

const ethChanges: Record<ChartTimeframe, number> = {
  '24H': 2.15,
  '7D': 5.34,
  '1M': 11.4,
  '1Y': 29.8,
  ALL: 164.2,
};

export const ASSETS: Record<AssetId, AssetConfig> = {
  usdt: {
    id: 'usdt',
    name: 'Tether',
    symbol: 'USDT',
    priceUsd: 1.0,
    change7d: usdtChanges['7D'],
    changes: usdtChanges,
    network: 'TON Network',
    networkShort: 'TON',
    high24h: 1.0012,
    low24h: 0.9989,
    fee: 0.5,
    minDeposit: 1,
    arrivalText: '~15 seconds',
    address: 'UQDITr7j3CztS4lx5wC14D2WUhglllyqcgb2VjCPCvP97tGn',
    warningText: 'Send only USDT on the TON Network to this address. Sending assets via other networks may result in permanent loss.',
    decimals: 2,
    charts: buildCharts(1.0, 0.002, usdtChanges, 1),
  },
  gram: {
    id: 'gram',
    name: 'Toncoin',
    symbol: 'GRAM',
    priceUsd: 5.42,
    change7d: gramChanges['7D'],
    changes: gramChanges,
    network: 'TON Network',
    networkShort: 'TON',
    high24h: 5.58,
    low24h: 5.21,
    fee: 0.02,
    minDeposit: 0.1,
    arrivalText: '~10 seconds',
    address: 'UQDITr7j3CztS4lx5wC14D2WUhglllyqcgb2VjCPCvP97tGn',
    warningText: 'Only send TON / GRAM over the TON Network to this deposit address.',
    decimals: 4,
    charts: buildCharts(5.42, 0.035, gramChanges, 2),
  },
  btc: {
    id: 'btc',
    name: 'Bitcoin',
    symbol: 'BTC',
    priceUsd: 94250.0,
    change7d: btcChanges['7D'],
    changes: btcChanges,
    network: 'Bitcoin Network',
    networkShort: 'BTC',
    high24h: 95480.0,
    low24h: 92110.0,
    fee: 0.00012,
    minDeposit: 0.0005,
    arrivalText: '~10–30 minutes',
    address: 'bc1qxy2kgdygjrsqtzq2n0yrf2493p83kkfjhx0wlh',
    warningText: 'Send only Bitcoin (BTC) to this SegWit address. Transfers require at least 2 network confirmations.',
    decimals: 6,
    charts: buildCharts(94250.0, 0.028, btcChanges, 5),
  },
  eth: {
    id: 'eth',
    name: 'Ethereum',
    symbol: 'ETH',
    priceUsd: 3420.0,
    change7d: ethChanges['7D'],
    changes: ethChanges,
    network: 'Ethereum (ERC-20)',
    networkShort: 'ERC-20',
    high24h: 3495.0,
    low24h: 3330.0,
    fee: 0.0018,
    minDeposit: 0.005,
    arrivalText: '~2–5 minutes',
    address: '0x71C7656EC7ab88b098defB751B7401B5f6d8976F',
    warningText: 'Send only Ethereum (ETH) via ERC-20 to this address. Other L2 networks are not supported here.',
    decimals: 5,
    charts: buildCharts(3420.0, 0.032, ethChanges, 9),
  },
};

export function formatFiat(
  usdAmount: number,
  currency: CurrencyCode,
  hideBalances = false
): string {
  if (hideBalances) return '••••';
  const { rate, symbol } = CURRENCY_RATES[currency];
  const converted = usdAmount * rate;
  const absVal = Math.abs(converted);
  const formatted = new Intl.NumberFormat('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(absVal);
  return `${converted < 0 ? '-' : ''}${symbol}${formatted}`;
}

export function formatAssetPrice(usdPrice: number, currency: CurrencyCode): string {
  const { rate, symbol } = CURRENCY_RATES[currency];
  const converted = usdPrice * rate;
  const fractionDigits = converted < 10 ? 2 : converted < 1000 ? 2 : 2;
  const formatted = new Intl.NumberFormat('en-US', {
    minimumFractionDigits: fractionDigits,
    maximumFractionDigits: fractionDigits,
  }).format(converted);
  return `${symbol}${formatted}`;
}

export function formatCryptoAmount(
  amount: number,
  assetId: AssetId,
  hideBalances = false
): string {
  if (hideBalances) return '••••';
  const asset = ASSETS[assetId];
  const maxDecimals = asset ? asset.decimals : 4;
  if (amount === 0) {
    return assetId === 'usdt' ? '0.00' : '0';
  }
  const minDecimals = assetId === 'usdt' ? 2 : 0;
  return new Intl.NumberFormat('en-US', {
    minimumFractionDigits: minDecimals,
    maximumFractionDigits: maxDecimals,
  }).format(amount);
}
