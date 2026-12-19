export interface RollingDisplayOptions {
  prefix?: string;
  suffix?: string;
  decimals?: number;
  locale?: string;
  formatter?: (value: number) => string;
}

export function formatRollingDisplay(
  value: number,
  options?: RollingDisplayOptions
): string {
  const safeVal = Number.isFinite(value) ? value : 0;
  if (options?.formatter) {
    return `${options.prefix ?? ''}${options.formatter(safeVal)}${options.suffix ?? ''}`;
  }
  const decimals = options?.decimals ?? 0;
  const rounded =
    decimals > 0 ? Number(safeVal.toFixed(decimals)) : Math.round(safeVal);
  const formattedNumber = rounded.toLocaleString(options?.locale ?? 'id-ID', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
  return `${options?.prefix ?? ''}${formattedNumber}${options?.suffix ?? ''}`;
}
