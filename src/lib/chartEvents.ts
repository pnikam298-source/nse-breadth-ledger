export function openStockChart(symbol: string) {
  window.dispatchEvent(new CustomEvent<string>('open-stock-chart', { detail: symbol }));
}
