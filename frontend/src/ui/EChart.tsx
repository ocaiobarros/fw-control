/* ECharts modular (só o necessário) + tema Firewall Control lido dos tokens CSS. */
import { LineChart, BarChart } from 'echarts/charts';
import { DataZoomComponent, GridComponent, LegendComponent, TooltipComponent, AxisPointerComponent, MarkLineComponent } from 'echarts/components';
import * as echarts from 'echarts/core';
import { CanvasRenderer } from 'echarts/renderers';
import { useEffect, useRef } from 'react';

echarts.use([LineChart, BarChart, GridComponent, TooltipComponent, DataZoomComponent, LegendComponent, AxisPointerComponent, MarkLineComponent, CanvasRenderer]);

export type EOption = echarts.EChartsCoreOption;

export function cssVar(name: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

/** Base visual: grid sutil, eixos mínimos, tooltip de alto contraste, mono tabular nos números. */
export function baseOption(): EOption {
  const axis = cssVar('--chart-axis');
  const grid = cssVar('--chart-grid');
  return {
    backgroundColor: 'transparent',
    animationDuration: 500,
    animationDurationUpdate: 300,
    animationEasingUpdate: 'cubicOut',
    textStyle: { fontFamily: cssVar('--font-sans'), color: axis },
    grid: { left: 8, right: 12, top: 16, bottom: 24, containLabel: true },
    tooltip: {
      trigger: 'axis',
      backgroundColor: cssVar('--surface-3'),
      borderColor: cssVar('--border-strong'),
      borderWidth: 1,
      padding: [6, 8],
      textStyle: { color: cssVar('--fg-strong'), fontFamily: cssVar('--font-mono'), fontSize: 11 },
      axisPointer: { type: 'cross', lineStyle: { color: cssVar('--border-strong') }, crossStyle: { color: cssVar('--border-strong') }, label: { backgroundColor: cssVar('--surface-3'), fontFamily: cssVar('--font-mono'), fontSize: 10 } },
    },
    xAxis: { axisLine: { lineStyle: { color: grid } }, axisTick: { show: false }, axisLabel: { color: axis, fontFamily: cssVar('--font-mono'), fontSize: 10 }, splitLine: { show: false } },
    yAxis: { axisLine: { show: false }, axisTick: { show: false }, axisLabel: { color: axis, fontFamily: cssVar('--font-mono'), fontSize: 10 }, splitLine: { lineStyle: { color: grid } } },
  };
}

/** Wrapper mínimo: init uma vez, setOption incremental, resize por ResizeObserver, dispose no unmount. */
export function EChart({ option, height = 220, ariaLabel }: { option: EOption; height?: number; ariaLabel: string }) {
  const el = useRef<HTMLDivElement>(null);
  const chart = useRef<echarts.ECharts | null>(null);
  useEffect(() => {
    if (!el.current) return undefined;
    const c = echarts.init(el.current, undefined, { renderer: 'canvas' });
    chart.current = c;
    const ro = new ResizeObserver(() => c.resize());
    ro.observe(el.current);
    return () => {
      ro.disconnect();
      c.dispose();
      chart.current = null;
    };
  }, []);
  useEffect(() => {
    chart.current?.setOption(option, { notMerge: false, lazyUpdate: true });
  }, [option]);
  return <div ref={el} role="img" aria-label={ariaLabel} style={{ height, width: '100%' }} />;
}
