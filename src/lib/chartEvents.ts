export interface ChartListContext {
  title: string;
  symbols: string[];
}

export interface OpenChartDetail {
  symbol: string;
  context?: ChartListContext;
}

export function openStockChart(symbol: string, context?: ChartListContext) {
  window.dispatchEvent(
    new CustomEvent<OpenChartDetail>('open-stock-chart', {
      detail: { symbol, context },
    })
  );
}
