import React, { useEffect, useMemo, useState } from "react";
import {
  StyleSheet,
  TouchableOpacity,
  View,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { Figure, Text } from "@shared/components/Text";
import { useTheme, type ThemeColors } from "@shared/context/ThemeContext";
import { userFacingError } from "@shared/services/apiError";
import { withAlpha } from "@utils/color";
import { Icon, type IconName } from "@shared/components/Icon";

/** sm: tags and thumbnails. md: buttons and inputs. lg: cards and sheets. pill: chips, avatars and dots. */
export const radius = { sm: 6, md: 10, lg: 14, pill: 999 } as const;
export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24 } as const;
export const type = {
  title: { fontSize: 28, fontWeight: "700" },
  heading: { fontSize: 20, fontWeight: "700" },
  body: { fontSize: 16 },
  label: { fontSize: 14, fontWeight: "600" },
  small: { fontSize: 14 },
  caption: { fontSize: 12 },
} as const;

/** The color at the faint opacity used behind tinted pills and buttons. */
const tint = (color: string): string => withAlpha(color, 0x1f / 255);

const makeUi = (colors: ThemeColors) =>
  StyleSheet.create({
    metric: { gap: 2 },
    metricLabel: { fontSize: 14, color: colors.textSecondary },
    metricRow: { flexDirection: "row", alignItems: "baseline", gap: 6 },
    metricValue: {
      fontSize: 40,
      color: colors.textPrimary,
    },
    metricUnit: { fontSize: 16, color: colors.textMuted },
    metricMeta: { fontSize: 12, color: colors.textMuted },
    metricSide: { flexDirection: "row", alignItems: "center", gap: space.sm },

    delta: {
      flexDirection: "row",
      alignItems: "center",
      gap: 4,
      alignSelf: "flex-start",
      marginTop: 2,
    },
    deltaText: { fontSize: 14, fontWeight: "600" },

    btn: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 6,
      borderRadius: radius.md,
      alignSelf: "flex-start",
    },
    btnMd: { minHeight: 44, paddingHorizontal: 18 },
    btnSm: { minHeight: 32, paddingHorizontal: 12 },
    btnFull: { alignSelf: "stretch" },
    btnText: { fontSize: 16, fontWeight: "600" },
    btnTextSm: { fontSize: 14 },
    btnDisabled: { opacity: 0.45 },

    chip: {
      minHeight: 32,
      paddingHorizontal: 14,
      borderRadius: radius.pill,
      alignItems: "center",
      justifyContent: "center",
      borderWidth: 1,
      borderColor: colors.inputBorder,
    },
    chipText: { fontSize: 14, fontWeight: "600", color: colors.textSecondary },
    chipSub: { fontSize: 12, fontWeight: "500", marginTop: 1 },
    chipRow: { flexDirection: "row", flexWrap: "wrap", gap: space.sm },

    iconBtn: {
      width: 32,
      height: 32,
      borderRadius: radius.pill,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.background,
    },

    row: {
      flexDirection: "row",
      alignItems: "center",
      gap: space.md,
      paddingVertical: 11,
    },
    rowRule: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.separator },
    rowDot: { width: 6, height: 6, borderRadius: 3 },
    rowMain: { flex: 1, gap: 1 },
    rowTitle: { fontSize: 16, fontWeight: "600", color: colors.textPrimary },
    rowMeta: { fontSize: 14, color: colors.textMuted },
    rowValue: { fontSize: 16, color: colors.textPrimary },
    rowSide: { flexDirection: "row", alignItems: "center", gap: space.sm },
    rowValueCol: { alignItems: "flex-end", gap: 1 },
    rowTrend: { fontSize: 12, fontWeight: "600" },
    rowDelete: {
      width: 28,
      height: 28,
      alignItems: "center",
      justifyContent: "center",
    },

    groupHeader: {
      flexDirection: "row",
      alignItems: "baseline",
      justifyContent: "space-between",
      paddingTop: space.lg,
      paddingBottom: space.xs,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.separator,
    },
    groupHeaderFirst: { paddingTop: 0 },
    groupTitle: {
      fontSize: 14,
      fontWeight: "600",
      color: colors.textSecondary,
    },
    groupMeta: { fontSize: 12, color: colors.textMuted },
    groupToggle: {
      minHeight: 44,
      alignItems: "center",
      paddingTop: space.sm,
      paddingBottom: space.sm,
      gap: space.sm,
    },

    placeholder: { alignItems: "center", gap: space.sm, paddingVertical: space.xl },
    placeholderText: {
      fontSize: 14,
      color: colors.textMuted,
      textAlign: "center",
      maxWidth: 260,
    },

    note: { fontSize: 14, color: colors.textMuted, paddingVertical: space.sm },

    empty: { alignItems: "center", justifyContent: "center", padding: 40 },
    emptyTitle: {
      fontSize: 20,
      fontWeight: "700",
      color: colors.textPrimary,
      textAlign: "center",
      marginBottom: space.sm,
    },
    emptyText: {
      fontSize: 16,
      lineHeight: 24,
      color: colors.textSecondary,
      textAlign: "center",
    },
    emptyActions: { alignItems: "center", gap: space.md, marginTop: space.xl },

    stepper: {
      flexDirection: "row",
      alignItems: "center",
      gap: space.sm,
      paddingTop: space.md,
    },
    stepperControl: { flexDirection: "row", alignItems: "center", gap: space.sm },
    stepperLabel: {
      flex: 1,
      fontSize: 16,
      color: colors.textPrimary,
    },
    stepperValue: {
      minWidth: 48,
      textAlign: "center",
      fontSize: 20,
      color: colors.textPrimary,
    },

    panelBody: { gap: space.lg, paddingTop: space.md },
    panelError: { fontSize: 14, color: colors.error },
    panelSuccess: { fontSize: 14, color: colors.success },
    panelActions: { flexDirection: "row", gap: space.sm, flexWrap: "wrap" },
    sectionLabel: {
      fontSize: 14,
      fontWeight: "600",
      color: colors.textSecondary,
      marginBottom: space.sm,
    },

    bar: {
      height: 6,
      borderRadius: 3,
      backgroundColor: colors.separator,
      overflow: "hidden",
    },
    barFill: { height: "100%", borderRadius: 3 },
  });

type Ui = ReturnType<typeof makeUi>;

export function useUi(): { ui: Ui; colors: ThemeColors } {
  const { colors } = useTheme();
  return { ui: useMemo(() => makeUi(colors), [colors]), colors };
}

type ButtonVariant = "primary" | "quiet" | "danger";

interface ButtonProps {
  readonly label: string;
  readonly onPress: () => void;
  readonly variant?: ButtonVariant;
  /** Per-tracker color. Defaults to the theme accent. */
  readonly tone?: string;
  readonly size?: "md" | "sm";
  readonly full?: boolean;
  readonly disabled?: boolean;
  readonly accessibilityLabel?: string;
  readonly style?: StyleProp<ViewStyle>;
}

export function Button({
  label,
  onPress,
  variant = "primary",
  tone,
  size = "md",
  full,
  disabled,
  accessibilityLabel,
  style,
}: ButtonProps): React.ReactElement {
  const { ui, colors } = useUi();
  const base = tone ?? colors.accent;

  let skin = { backgroundColor: tint(base), color: base };
  if (variant === "primary")
    skin = { backgroundColor: base, color: colors.textOnAccent };
  else if (variant === "danger")
    skin = { backgroundColor: tint(colors.error), color: colors.error };

  return (
    <TouchableOpacity
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      hitSlop={size === "md" ? 2 : 8}
      style={[
        ui.btn,
        size === "md" ? ui.btnMd : ui.btnSm,
        full && ui.btnFull,
        { backgroundColor: skin.backgroundColor },
        disabled && ui.btnDisabled,
        style,
      ]}
    >
      <Text
        style={[ui.btnText, size === "sm" && ui.btnTextSm, { color: skin.color }]}
        numberOfLines={1}
      >
        {label}
      </Text>
    </TouchableOpacity>
  );
}

interface IconButtonProps {
  readonly icon: IconName;
  readonly label: string;
  readonly onPress: () => void;
  readonly tone?: "neutral" | "danger";
  readonly disabled?: boolean;
}

export function IconButton({
  icon,
  label,
  onPress,
  tone = "neutral",
  disabled,
}: IconButtonProps): React.ReactElement {
  const { ui, colors } = useUi();
  return (
    <TouchableOpacity
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
      onPress={onPress}
      style={[
        ui.iconBtn,
        tone === "danger" && { backgroundColor: tint(colors.error) },
        disabled && ui.btnDisabled,
      ]}
    >
      <Icon name={icon} size={18} color={tone === "danger" ? colors.error : colors.textPrimary} />
    </TouchableOpacity>
  );
}

interface ChipProps {
  readonly label: string;
  readonly selected: boolean;
  readonly onPress: () => void;
  readonly tone?: string;
  readonly sub?: string;
  readonly disabled?: boolean;
  readonly onLongPress?: () => void;
  readonly accessibilityLabel?: string;
  readonly accessibilityRole?: "button" | "checkbox" | "radio" | "switch";
}

export function Chip({
  label,
  selected,
  onPress,
  tone,
  sub,
  disabled,
  onLongPress,
  accessibilityLabel,
  accessibilityRole = "button",
}: ChipProps): React.ReactElement {
  const { ui, colors } = useUi();
  const base = tone ?? colors.accent;
  return (
    <TouchableOpacity
      accessibilityRole={accessibilityRole}
      accessibilityLabel={accessibilityLabel ?? (sub ? `${label}, ${sub}` : label)}
      accessibilityState={
        accessibilityRole === "button"
          ? { selected, disabled: !!disabled }
          : { checked: selected, disabled: !!disabled }
      }
      disabled={disabled}
      onPress={onPress}
      onLongPress={onLongPress}
      hitSlop={sub ? 2 : 8}
      style={[
        ui.chip,
        sub ? { minHeight: 44, paddingHorizontal: 12 } : null,
        selected && { backgroundColor: base, borderColor: base },
        disabled && ui.btnDisabled,
      ]}
    >
      <Text
        style={[ui.chipText, selected && { color: colors.textOnAccent }]}
        numberOfLines={1}
      >
        {label}
      </Text>
      {sub ? (
        <Text
          style={[
            ui.chipSub,
            { color: selected ? colors.textOnAccent : colors.textMuted },
          ]}
          numberOfLines={1}
        >
          {sub}
        </Text>
      ) : null}
    </TouchableOpacity>
  );
}

interface MetricProps {
  readonly label?: string;
  readonly value: string;
  readonly unit?: string;
  readonly range?: string;
  readonly meta?: string;
  readonly tone?: string;
  readonly delta?: { readonly text: string; readonly direction: "up" | "down" | "flat" };
  readonly side?: React.ReactNode;
}

const DELTA_ICON = { up: "arrowUp", down: "arrowDown", flat: "minus" } as const;

export function Metric({
  label,
  value,
  unit,
  range,
  meta,
  tone,
  delta,
  side,
}: MetricProps): React.ReactElement {
  const { ui, colors } = useUi();
  let deltaColor = colors.textMuted;
  if (delta?.direction === "up") deltaColor = colors.error;
  else if (delta?.direction === "down") deltaColor = colors.success;

  return (
    <View style={ui.metric}>
      {label || side ? (
        <View style={ui.metricSide}>
          {label ? <Text style={ui.metricLabel}>{label}</Text> : null}
          {side ? <View style={{ marginLeft: "auto" }}>{side}</View> : null}
        </View>
      ) : null}
      <View style={ui.metricRow}>
        <Figure style={[ui.metricValue, tone ? { color: tone } : null]}>{value}</Figure>
        {unit ? <Text style={ui.metricUnit}>{unit}</Text> : null}
        {range ? <Text style={ui.metricMeta}>{range}</Text> : null}
      </View>
      {delta ? (
        <View style={ui.delta}>
          <Icon name={DELTA_ICON[delta.direction]} size={14} color={deltaColor} />
          <Text style={[ui.deltaText, { color: deltaColor }]}>{delta.text}</Text>
        </View>
      ) : null}
      {meta ? <Text style={ui.metricMeta}>{meta}</Text> : null}
    </View>
  );
}

interface RowProps {
  readonly title: string;
  readonly meta?: string;
  readonly value?: string;
  readonly trend?: { readonly text: string; readonly tone: string };
  readonly dot?: string;
  readonly last?: boolean;
  readonly onPress?: () => void;
  readonly onDelete?: () => void;
  readonly deleteLabel?: string;
  readonly right?: React.ReactNode;
}

export function Row({
  title,
  meta,
  value,
  trend,
  dot,
  last,
  onPress,
  onDelete,
  deleteLabel = "Delete entry",
  right,
}: RowProps): React.ReactElement {
  const { ui, colors } = useUi();
  const body = (
    <>
      {dot ? <View style={[ui.rowDot, { backgroundColor: dot }]} /> : null}
      <View style={ui.rowMain}>
        <Text style={ui.rowTitle}>{title}</Text>
        {meta ? <Text style={ui.rowMeta}>{meta}</Text> : null}
      </View>
      <View style={ui.rowSide}>
        {value ? (
          <View style={ui.rowValueCol}>
            <Figure style={ui.rowValue}>{value}</Figure>
            {trend ? (
              <Text style={[ui.rowTrend, { color: trend.tone }]}>{trend.text}</Text>
            ) : null}
          </View>
        ) : null}
        {right}
        {onDelete ? (
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel={deleteLabel}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            onPress={onDelete}
            style={ui.rowDelete}
          >
            <Icon name="close" size={16} color={colors.textMuted} />
          </TouchableOpacity>
        ) : null}
      </View>
    </>
  );

  if (onPress) {
    return (
      <TouchableOpacity
        accessibilityRole="button"
        accessibilityLabel={meta ? `${title}, ${meta}` : title}
        onPress={onPress}
        style={[ui.row, !last && ui.rowRule]}
      >
        {body}
      </TouchableOpacity>
    );
  }
  return <View style={[ui.row, !last && ui.rowRule]}>{body}</View>;
}

interface PlaceholderProps {
  readonly text: string;
  readonly action?: {
    readonly label: string;
    readonly onPress: () => void;
    readonly tone?: string;
  };
}

export function Placeholder({ text, action }: PlaceholderProps): React.ReactElement {
  const { ui } = useUi();
  return (
    <View style={ui.placeholder}>
      <Text style={ui.placeholderText}>{text}</Text>
      {action ? (
        <Button
          label={action.label}
          onPress={action.onPress}
          tone={action.tone}
          variant="quiet"
          size="sm"
        />
      ) : null}
    </View>
  );
}

interface EmptyStateProps {
  readonly title: string;
  readonly text: string;
  readonly style?: StyleProp<ViewStyle>;
  readonly children?: React.ReactNode;
}

/** A screen- or card-sized empty or error state. Actions go in as children. */
export function EmptyState({
  title,
  text,
  style,
  children,
}: EmptyStateProps): React.ReactElement {
  const { ui } = useUi();
  return (
    <View style={[ui.empty, style]}>
      <Text style={ui.emptyTitle}>{title}</Text>
      <Text style={ui.emptyText}>{text}</Text>
      {children ? <View style={ui.emptyActions}>{children}</View> : null}
    </View>
  );
}

export function Note({ children }: { readonly children: React.ReactNode }): React.ReactElement {
  const { ui } = useUi();
  return <Text style={ui.note}>{children}</Text>;
}

const MAX_ERROR_MARGIN = 20;

interface StepperProps {
  readonly label: string;
  readonly value: number;
  readonly onChange: (value: number) => void;
  readonly min: number;
  readonly max: number;
  readonly format?: (value: number) => string;
}

/** − value + buttons that step by one within `min` and `max`. `label` names it for screen readers. */
export function Stepper({
  label,
  value,
  onChange,
  min,
  max,
  format = String,
}: StepperProps): React.ReactElement {
  const { ui } = useUi();
  return (
    <View style={ui.stepperControl}>
      <IconButton
        icon="minus"
        label={`Decrease ${label}`}
        disabled={value <= min}
        onPress={() => onChange(Math.max(min, value - 1))}
      />
      <Figure style={ui.stepperValue} accessibilityLabel={`${label}: ${format(value)}`}>
        {format(value)}
      </Figure>
      <IconButton
        icon="plus"
        label={`Increase ${label}`}
        disabled={value >= max}
        onPress={() => onChange(Math.min(max, value + 1))}
      />
    </View>
  );
}

export function ErrorMarginStepper({
  value,
  onChange,
}: {
  readonly value: number;
  readonly onChange: (value: number) => void;
}): React.ReactElement {
  const { ui } = useUi();
  return (
    <View style={ui.stepper}>
      <Text style={ui.stepperLabel}>Measurement error</Text>
      <Stepper
        label="measurement error"
        value={value}
        onChange={onChange}
        min={0}
        max={MAX_ERROR_MARGIN}
        format={(v) => `±${v}%`}
      />
    </View>
  );
}

interface SettingsPanelProps {
  readonly title: string;
  readonly meta: string;
  readonly defaultExpanded?: boolean;
  readonly onSave: () => Promise<void>;
  readonly children: React.ReactNode;
}

/** A collapsible settings row with Save and Close, which reports whether `onSave` worked. */
export function SettingsPanel({
  title,
  meta,
  defaultExpanded = false,
  onSave,
  children,
}: SettingsPanelProps): React.ReactElement {
  const { ui, colors } = useUi();
  const [expanded, setExpanded] = useState(defaultExpanded);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState(false);

  useEffect(() => {
    if (!success) return;
    const timer = setTimeout(() => setSuccess(false), 3000);
    return () => clearTimeout(timer);
  }, [success]);

  const handleSave = async () => {
    setLoading(true);
    setError("");
    setSuccess(false);
    try {
      await onSave();
      setSuccess(true);
    } catch (err) {
      setError(userFacingError(err, "Couldn't save your settings."));
    } finally {
      setLoading(false);
    }
  };

  return (
    <View>
      <Row
        title={title}
        meta={meta}
        onPress={() => setExpanded(!expanded)}
        right={
          <Icon name={expanded ? "chevronUp" : "chevronDown"} color={colors.textMuted} />
        }
        last
      />
      {expanded && (
        <View style={ui.panelBody}>
          {children}
          {!!error && <Text style={ui.panelError}>{error}</Text>}
          {success && <Text style={ui.panelSuccess}>Settings saved.</Text>}
          <View style={ui.panelActions}>
            <Button
              label={loading ? "Saving…" : "Save settings"}
              onPress={handleSave}
              disabled={loading}
            />
            <Button
              label="Close"
              variant="quiet"
              onPress={() => setExpanded(false)}
              disabled={loading}
            />
          </View>
        </View>
      )}
    </View>
  );
}

export function SectionLabel({ children }: { readonly children: React.ReactNode }): React.ReactElement {
  const { ui } = useUi();
  return <Text style={ui.sectionLabel}>{children}</Text>;
}

export function Bar({
  pct,
  tone,
}: {
  readonly pct: number;
  readonly tone: string;
}): React.ReactElement {
  const { ui } = useUi();
  return (
    <View style={ui.bar}>
      <View
        style={[ui.barFill, { width: `${Math.max(0, Math.min(100, pct))}%`, backgroundColor: tone }]}
      />
    </View>
  );
}

export const HISTORY_PAGE_SIZE = 20;

/** Renders the first `pageSize` items and reveals more on demand, so long histories remain cheap to mount.
 *  `groupBy` expects items already sorted so each group is contiguous. */
export function ShowMoreList<T>({
  items,
  pageSize = HISTORY_PAGE_SIZE,
  renderItem,
  groupBy,
  groupMeta,
  collapsible,
}: {
  readonly items: readonly T[];
  readonly pageSize?: number;
  readonly renderItem: (item: T, index: number, isLast: boolean) => React.ReactNode;
  readonly groupBy?: (item: T) => string;
  readonly groupMeta?: (items: readonly T[]) => string;
  /** Groups start collapsed and paging counts groups instead of items. */
  readonly collapsible?: boolean;
}): React.ReactElement {
  const { ui, colors } = useUi();
  const [visible, setVisible] = useState(pageSize);
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set());

  if (collapsible && groupBy) {
    const sections: { key: string; start: number; items: T[] }[] = [];
    items.forEach((item, i) => {
      const key = groupBy(item);
      const current = sections.at(-1);
      if (current?.key === key) current.items.push(item);
      else sections.push({ key, start: i, items: [item] });
    });
    const toggle = (key: string) =>
      setExpanded((prev) => {
        const next = new Set(prev);
        if (next.has(key)) next.delete(key);
        else next.add(key);
        return next;
      });

    return (
      <View>
        {sections.slice(0, visible).map((section, si) => {
          const open = expanded.has(section.key);
          const count = `${section.items.length} ${section.items.length === 1 ? "entry" : "entries"}`;
          const meta = groupMeta ? `${count}, ${groupMeta(section.items)}` : count;
          return (
            <View key={`${section.key}-${section.start}`}>
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel={`${section.key}, ${meta}`}
                accessibilityState={{ expanded: open }}
                onPress={() => toggle(section.key)}
                style={[ui.groupHeader, ui.groupToggle, si === 0 && ui.groupHeaderFirst]}
              >
                <Icon name={open ? "chevronDown" : "chevronRight"} size={16} color={colors.textMuted} />
                <Text style={[ui.groupTitle, { flex: 1 }]}>{section.key}</Text>
                <Text style={ui.groupMeta}>{meta}</Text>
              </TouchableOpacity>
              {open &&
                section.items.map((item, j) => (
                  <React.Fragment key={j}>
                    {renderItem(item, section.start + j, j === section.items.length - 1)}
                  </React.Fragment>
                ))}
            </View>
          );
        })}
        {visible < sections.length && (
          <View style={localStyles.showMore}>
            <Button
              label={`Show more (${sections.length - visible})`}
              variant="quiet"
              size="sm"
              onPress={() => setVisible((v) => v + pageSize)}
            />
          </View>
        )}
      </View>
    );
  }

  const shown = items.slice(0, visible);
  const keys = groupBy ? shown.map(groupBy) : null;
  let groups: Map<string, T[]> | null = null;
  if (groupBy && groupMeta) {
    groups = new Map();
    for (const item of items) {
      const key = groupBy(item);
      const list = groups.get(key);
      if (list) list.push(item);
      else groups.set(key, [item]);
    }
  }

  return (
    <View>
      {shown.map((item, i) => {
        const key = keys?.[i];
        const isLast = i === shown.length - 1 || (!!keys && keys[i + 1] !== key);
        if (key === undefined || (i > 0 && keys?.[i - 1] === key))
          return <React.Fragment key={i}>{renderItem(item, i, isLast)}</React.Fragment>;
        const groupItems = groups?.get(key);
        return (
          <React.Fragment key={i}>
            <View
              accessibilityRole="header"
              style={[ui.groupHeader, i === 0 && ui.groupHeaderFirst]}
            >
              <Text style={ui.groupTitle}>{key}</Text>
              {groupItems && groupMeta ? (
                <Text style={ui.groupMeta}>{groupMeta(groupItems)}</Text>
              ) : null}
            </View>
            {renderItem(item, i, isLast)}
          </React.Fragment>
        );
      })}
      {visible < items.length && (
        <View style={localStyles.showMore}>
          <Button
            label={`Show more (${items.length - visible})`}
            variant="quiet"
            size="sm"
            onPress={() => setVisible((v) => v + pageSize)}
          />
        </View>
      )}
    </View>
  );
}

const localStyles = StyleSheet.create({
  showMore: { alignItems: "center", marginTop: space.md },
});

export { tint };
