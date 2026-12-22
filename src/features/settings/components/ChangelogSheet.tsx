import React, { useEffect, useMemo, useState } from "react";
import { StyleSheet, TouchableOpacity, View } from "react-native";
import { Text } from "@shared/components/Text";
import ModalSheet from "@shared/components/ModalSheet";
import { Icon } from "@shared/components/Icon";
import { Button, Chip } from "@shared/components/ui";
import { useTheme, type ThemeColors } from "@shared/context/ThemeContext";
import changelogMarkdown from "../../../../CHANGELOG.md";
import {
  categoriesIn,
  filterByCategory,
  findRelease,
  parseChangelog,
  UNRELEASED,
  type ChangeCategory,
  type Release,
} from "../utils/changelog";

export const RELEASES: Release[] = parseChangelog(changelogMarkdown).filter(
  (r) => __DEV__ || r.version !== UNRELEASED,
);

type SheetView = { kind: "all" } | { kind: "version"; version: string } | { kind: "since" };

interface Props {
  readonly visible: boolean;
  readonly onClose: () => void;
  readonly currentVersion: string | undefined;
  /** Releases to show together, newest first, instead of only the installed one. */
  readonly announce?: Release[];
}

function currentRelease(version: string | undefined): Release | null {
  return findRelease(RELEASES, version) ?? RELEASES[0] ?? null;
}

const formatDate = (iso: string | null): string | null => {
  if (!iso) return null;
  const date = new Date(`${iso}T00:00:00`);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleDateString(undefined, {
    year: "numeric",
    month: "long",
    day: "numeric",
  });
};

const releaseLabel = (release: Release): string =>
  release.version === UNRELEASED ? UNRELEASED : `Version ${release.version}`;

export default function ChangelogSheet({ visible, onClose, currentVersion, announce }: Props) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const entry = currentRelease(currentVersion);

  const [view, setView] = useState<SheetView>({ kind: "all" });
  const [openedFromAll, setOpenedFromAll] = useState(false);
  const [category, setCategory] = useState<ChangeCategory | null>(null);

  useEffect(() => {
    if (!visible) return;
    if (announce?.length) setView({ kind: "since" });
    else setView(entry ? { kind: "version", version: entry.version } : { kind: "all" });
    setOpenedFromAll(false);
    setCategory(null);
  }, [visible, entry, announce]);

  const categoryColor = (c: ChangeCategory): string => {
    switch (c) {
      case "Added":
        return colors.success;
      case "Fixed":
        return colors.info;
      case "Removed":
      case "Security":
        return colors.error;
      case "Deprecated":
        return colors.warning;
      default:
        return colors.accent;
    }
  };

  const renderChips = (available: ChangeCategory[]) => {
    if (available.length < 2) return null;
    const options: (ChangeCategory | null)[] = [null, ...available];
    return (
      <View style={styles.chipRow} accessibilityRole="radiogroup">
        {options.map((c) => {
          const selected = category === c;
          const label = c ?? "All";
          return (
            <Chip
              key={label}
              label={label}
              selected={selected}
              onPress={() => setCategory(c)}
              accessibilityRole="radio"
              accessibilityLabel={`Show ${label === "All" ? "all changes" : label.toLowerCase() + " changes"}`}
            />
          );
        })}
      </View>
    );
  };

  const renderVersion = (release: Release, showAllButton = true) => {
    const available = release.sections.map((s) => s.category);
    const activeCategory = category && available.includes(category) ? category : null;
    const sections = filterByCategory(release, activeCategory);
    const isCurrent = release.version === currentVersion;
    const date = formatDate(release.date);

    return (
      <View>
        {openedFromAll && (
          <TouchableOpacity
            style={styles.backLink}
            onPress={() => setView({ kind: "all" })}
            accessibilityRole="button"
            accessibilityLabel="Back to all versions"
          >
            <Icon name="chevronLeft" color={colors.accent} />
            <Text style={styles.linkText}>All versions</Text>
          </TouchableOpacity>
        )}

        <View style={styles.versionHeader}>
          <Text style={styles.versionTitle} accessibilityRole="header">
            {releaseLabel(release)}
          </Text>
          {isCurrent && <Text style={styles.badgeText}>Installed</Text>}
        </View>
        {date && <Text style={styles.dateText}>{date}</Text>}

        {renderChips(available)}

        {sections.length === 0 ? (
          <Text style={styles.emptyText}>
            No user-facing changes in this version.
          </Text>
        ) : (
          sections.map((section) => (
            <View key={section.category} style={styles.section}>
              <Text
                style={[styles.categoryTitle, { color: categoryColor(section.category) }]}
                accessibilityRole="header"
              >
                {section.category}
              </Text>
              {section.items.map((item) => (
                <Text key={item} style={styles.itemText}>
                  {item}
                </Text>
              ))}
            </View>
          ))
        )}

        {showAllButton && !openedFromAll && RELEASES.length > 1 && (
          <Button
            variant="quiet"
            label="See all versions"
            onPress={() => setView({ kind: "all" })}
            style={styles.allButton}
          />
        )}
      </View>
    );
  };

  const summarize = (release: Release): string =>
    filterByCategory(release, category)
      .map((s) => `${s.items.length} ${s.category.toLowerCase()}`)
      .join(", ");

  const renderAll = () => {
    const shown = RELEASES.filter(
      (r) => !category || r.sections.some((s) => s.category === category),
    );
    return (
      <View>
        {renderChips(categoriesIn(RELEASES))}
        {shown.length === 0 && (
          <Text style={styles.emptyText}>No versions have changes of this kind.</Text>
        )}
        {shown.map((release) => {
          const summary = summarize(release);
          const date = formatDate(release.date);
          return (
            <TouchableOpacity
              key={release.version}
              style={styles.versionRow}
              onPress={() => {
                setOpenedFromAll(true);
                setView({ kind: "version", version: release.version });
              }}
              accessibilityRole="button"
              accessibilityLabel={[releaseLabel(release), date, summary].filter(Boolean).join(", ")}
            >
              <View style={{ flex: 1 }}>
                <View style={styles.versionHeader}>
                  <Text style={styles.versionRowTitle}>{releaseLabel(release)}</Text>
                  {release.version === currentVersion && (
                    <Text style={styles.badgeText}>Installed</Text>
                  )}
                </View>
                {date && <Text style={styles.dateText}>{date}</Text>}
                <Text style={styles.summaryText}>
                  {summary || "No user-facing changes"}
                </Text>
              </View>
              <Icon name="chevronRight" color={colors.textMuted} />
            </TouchableOpacity>
          );
        })}
      </View>
    );
  };

  const selected = view.kind === "version" ? findRelease(RELEASES, view.version) : null;
  const since = view.kind === "since" && announce?.length ? announce : null;

  let body: React.ReactNode = null;
  if (since)
    body = since.map((release, i) => (
      <View key={release.version} style={i > 0 ? styles.sinceGap : undefined}>
        {renderVersion(release, i === since.length - 1)}
      </View>
    ));
  else if (RELEASES.length > 0) body = selected ? renderVersion(selected) : renderAll();

  return (
    <ModalSheet
      visible={visible}
      onClose={onClose}
      title={selected || since ? "What's new" : "All versions"}
      showCancelButton={false}
      confirmText="Done"
      onConfirm={onClose}
      scrollable={true}
      fullHeight={true}
    >
      {RELEASES.length === 0 && (
        <Text style={styles.emptyText}>No release notes are available.</Text>
      )}
      {body}
    </ModalSheet>
  );
}

const makeStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    sinceGap: { marginTop: 24 },
    backLink: {
      flexDirection: "row",
      alignItems: "center",
      alignSelf: "flex-start",
      gap: 4,
      minHeight: 44,
    },
    linkText: { fontSize: 16, fontWeight: "600", color: colors.accent },
    versionHeader: { flexDirection: "row", alignItems: "center", gap: 8 },
    versionTitle: { fontSize: 20, fontWeight: "700", color: colors.textPrimary },
    versionRowTitle: { fontSize: 16, fontWeight: "700", color: colors.textPrimary },
    dateText: { fontSize: 14, color: colors.textSecondary, marginTop: 4 },
    badgeText: { fontSize: 14, fontWeight: "600", color: colors.accent },
    chipRow: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginVertical: 12 },
    section: { marginTop: 16 },
    categoryTitle: { fontSize: 16, fontWeight: "700", marginBottom: 8 },
    itemText: { fontSize: 16, lineHeight: 22, color: colors.textPrimary, marginBottom: 12 },
    emptyText: { fontSize: 14, color: colors.textSecondary, marginTop: 12 },
    allButton: { marginTop: 24 },
    versionRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      paddingVertical: 12,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.separator,
    },
    summaryText: { fontSize: 14, color: colors.textSecondary, marginTop: 4 },
  });
