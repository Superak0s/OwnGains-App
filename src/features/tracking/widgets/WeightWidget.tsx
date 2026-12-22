import type { ThemeColors } from "@shared/context/ThemeContext";
import type { TrackingStyles } from "../styles";
import React from "react";
import { View } from "react-native";
import ProgressChart, { type ChartPoint } from "@shared/components/ProgressChart";
import UniversalCalendar from "@shared/components/UniversalCalendar";
import type { WeightEntry } from "@shared/types";
import {
  Button,
  Chip,
  Metric,
  Note,
  Placeholder,
  Row,
  ShowMoreList,
  space,
  useUi,
} from "@shared/components/ui";
import { monthLabel, signedTrend } from "../utils";

interface WeightRenderCtx {
  history: WeightEntry[];
  weightUnit: string;
  entriesShown: number;
  trendAverageDays: number;
  setTrendAverageDays: (d: number) => void;
  trend: {
    direction: string;
    diff: number;
    percentChange: number;
  } | null;
  chartData: ChartPoint[];
  loadMoreEntries: () => void;
  deleteWeightEntry: (entry: WeightEntry) => void;
  openWeightModal: () => void;
  setSelectedLogDate: (date: Date | null) => void;
  hasDataOnDate: (date: Date) => boolean;
  colors: ThemeColors;
  styles: TrackingStyles;
  handleCalendarDatePress: (date: Date, type: string) => void;
}

function toDisplayWeight(
  weightKg: WeightEntry["weightKg"],
  unit: string,
): string {
  const kg = Number(weightKg);
  return unit === "kg" ? kg.toFixed(1) : (kg * 2.20462).toFixed(1);
}

const TREND_WINDOWS = [3, 7, 14, 30];

function WeightOverview({
  ctx,
}: {
  readonly ctx: WeightRenderCtx;
}): React.ReactElement {
  const {
    history,
    weightUnit,
    trend,
    trendAverageDays,
    setTrendAverageDays,
    openWeightModal,
    setSelectedLogDate,
  } = ctx;
  const { ui } = useUi();

  const openLog = () => {
    setSelectedLogDate(null);
    openWeightModal();
  };

  if (history.length === 0)
    return (
      <Placeholder
        text='Log your first weigh-in to start tracking the trend.'
        action={{ label: "Log weight", onPress: openLog }}
      />
    );

  const direction =
    trend?.direction === "up" || trend?.direction === "down"
      ? trend.direction
      : "flat";

  return (
    <View style={{ gap: space.md }}>
      <Metric
        label='Current weight'
        value={toDisplayWeight(history[0].weightKg, weightUnit)}
        unit={weightUnit}
        meta={new Date(history[0].recordedAt).toLocaleDateString()}
        delta={
          trend
            ? {
                direction,
                text: `${toDisplayWeight(Math.abs(trend.diff), weightUnit)} ${weightUnit} (${trend.percentChange > 0 ? "+" : ""}${trend.percentChange.toFixed(1)}%) vs ${trendAverageDays}-day average`,
              }
            : undefined
        }
      />
      {trend && (
        <View style={ui.chipRow}>
          {TREND_WINDOWS.map((days) => (
            <Chip
              key={days}
              label={`${days}d`}
              selected={trendAverageDays === days}
              onPress={() => setTrendAverageDays(days)}
            />
          ))}
        </View>
      )}
      <Button label='Log weight' onPress={openLog} />
    </View>
  );
}

function renderWeightHistory(ctx: WeightRenderCtx): React.ReactNode {
  const {
    history,
    weightUnit,
    entriesShown,
    loadMoreEntries,
    deleteWeightEntry,
    colors,
  } = ctx;

  if (history.length === 0)
    return <Note>Log two weigh-ins and your history shows up here.</Note>;

  const shown = history.slice(0, entriesShown);
  return (
    <View>
      <ShowMoreList
        items={shown}
        pageSize={shown.length}
        groupBy={(entry) => monthLabel(entry.recordedAt)}
        renderItem={(entry, index, isLast) => {
          const recordedAt = new Date(entry.recordedAt);
          const time = recordedAt.toLocaleTimeString([], {
            hour: "2-digit",
            minute: "2-digit",
          });
          const older = history[index + 1];
          return (
            <Row
              title={recordedAt.toLocaleDateString([], {
                weekday: "short",
                month: "short",
                day: "numeric",
              })}
              meta={index === 0 ? `Latest · ${time}` : time}
              value={`${toDisplayWeight(entry.weightKg, weightUnit)} ${weightUnit}`}
              trend={
                older
                  ? signedTrend(
                      Number(toDisplayWeight(entry.weightKg, weightUnit)) -
                        Number(toDisplayWeight(older.weightKg, weightUnit)),
                      colors,
                    )
                  : undefined
              }
              last={isLast}
              onDelete={() => deleteWeightEntry(entry)}
              deleteLabel='Delete weight entry'
            />
          );
        }}
      />
      {entriesShown < history.length && (
        <Button
          label={`Show ${history.length - entriesShown} older`}
          onPress={loadMoreEntries}
          variant='quiet'
          size='sm'
          style={{ marginTop: space.md }}
        />
      )}
    </View>
  );
}

export function renderWeightWidget(
  type: string,
  ctx: WeightRenderCtx,
): React.ReactNode {
  const {
    history,
    weightUnit,
    chartData,
    hasDataOnDate,
    colors,
    handleCalendarDatePress,
  } = ctx;

  switch (type) {
    case "weight_overview":
      return <WeightOverview ctx={ctx} />;

    case "weight_calendar":
      return (
        <UniversalCalendar
          hasDataOnDate={hasDataOnDate}
          onDatePress={(date: Date) => handleCalendarDatePress(date, "weight")}
          initialView='month'
          legendText='Weight logged · tap any day to view or add'
          dotColor={colors.accent}
        />
      );

    case "weight_history":
      return renderWeightHistory(ctx);

    case "weight_chart":
      if (history.length <= 1)
        return (
          <Note>
            Two weigh-ins are enough to draw a trend. You have {history.length}.
          </Note>
        );
      return (
        <ProgressChart
          chartId='weight'
          points={chartData}
          yAxisSuffix={weightUnit}
          fromZero={false}
        />
      );

    default:
      return <Note>Coming soon</Note>;
  }
}
