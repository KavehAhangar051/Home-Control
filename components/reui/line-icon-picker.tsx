"use client";

import GeometryGlyph from "lucide-react/icons/shapes";
import { Search, X } from "@/components/ui/dashboard-direct-icons";
import React, { memo, useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { useDashboardReducedMotion } from "@/components/motion/use-dashboard-reduced-motion";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@/components/ui/input-group";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { getSegmentIcon, hasIcon, usePreferencesStore } from "@/features/iot";
import type { DashboardIconStyle } from "@/lib/dashboardIconStyles";
import {
  getIconCatalogEntry,
  ICON_CATEGORIES,
  type IconCatalogEntry,
  type IconCategoryId,
  searchIconCatalog,
} from "@/features/iot/utils/iconCatalog";
import { cn } from "@/lib/utils";

const ICON_CATEGORY_ID_SET = new Set<string>(ICON_CATEGORIES.map((category) => category.id));

const isIconCategoryId = (value: string | undefined): value is IconCategoryId =>
  value !== undefined && ICON_CATEGORY_ID_SET.has(value);

/* -------------------------------------------------------------------------- */
/*                                Geometry                                    */
/* -------------------------------------------------------------------------- */

/* Mirrors the emoji picker's panel geometry so both modes read as one surface:
   the same 8px inset for the search, the tabs, the section names and the first
   column of glyphs. */
const PADDING = 8;

/* `xl` emoji size, matched: a 44px touch cell with a 32px emoji has the same
   14px of slack, so a hovered cell reaches past the padding the same way. */
const CELL = 44;
const GLYPH = 32;
const HEADER = 36;
const GUTTER = PADDING - (CELL - GLYPH) / 2;
const LIST_HEIGHT = `clamp(220px, 44dvh, 340px)`;

/** Custom properties the picker's CSS reads; one owner for the sizing contract. */
interface IconPickerPanelStyle extends React.CSSProperties {
  "--icon-picker-cell": string;
  "--icon-picker-glyph": string;
  "--icon-picker-header": string;
  "--icon-picker-gutter": string;
  "--icon-picker-padding": string;
  "--icon-picker-list-height": string;
}

const PANEL_STYLE: IconPickerPanelStyle = {
  "--icon-picker-cell": `${CELL}px`,
  "--icon-picker-glyph": `${GLYPH}px`,
  "--icon-picker-header": `${HEADER}px`,
  "--icon-picker-gutter": `${GUTTER}px`,
  "--icon-picker-padding": `${PADDING}px`,
  "--icon-picker-list-height": LIST_HEIGHT,
};

/* The panel is sized from its columns; the list hides its scrollbar, so
   nothing else takes width. */
const PANEL_CLASS =
  "flex min-h-0 w-full min-w-0 flex-col [--icon-picker-surface:var(--card-bg-solid)]";

/* A sticky heading at a fixed height, so the grid never measures: the shadcn
   Command group heading, aligned with the glyphs below it. */
const SECTION_HEADER_CLASS =
  "sticky top-0 z-1 flex h-(--icon-picker-header) items-center bg-(--icon-picker-surface) px-(--icon-picker-padding) pt-1 text-xs font-medium text-text-secondary";

/* A cell is a ghost icon button: a highlight paints its background only, the
   glyph never changes size. Selected paint matches the emoji picker's
   `bg-primary/10` + inset ring. */
const CELL_CLASS =
  "relative mx-auto flex size-(--icon-picker-cell) cursor-pointer items-center justify-center rounded-lg transition-[background-color,color,transform] duration-120 hover:bg-card-hover-bg hover:text-text-primary data-selected:bg-accent3/10 data-selected:text-accent3 data-selected:inset-ring-1 data-selected:inset-ring-accent3/30 active:scale-[0.95] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 motion-reduce:transition-none";

/* No scrollbar; a fade at each end that has rows scrolled out of view says
   there is more, exactly as the emoji grid does. */
const LIST_CLASS =
  "relative h-(--icon-picker-list-height) min-h-[calc(var(--icon-picker-header)+var(--icon-picker-cell)*2)] overflow-y-auto overscroll-contain outline-none [scrollbar-width:none] [&::-webkit-scrollbar]:hidden [mask-image:linear-gradient(to_bottom,#000_var(--icon-picker-header),transparent_var(--icon-picker-header),#000_calc(var(--icon-picker-header)+var(--icon-picker-fade-start,0px)),#000_calc(100%-var(--icon-picker-fade-end,0px)),transparent)] data-overflow-start:[--icon-picker-fade-start:var(--icon-picker-fade-size,calc(var(--icon-picker-cell)*2/3))] data-overflow-end:[--icon-picker-fade-end:var(--icon-picker-fade-size,calc(var(--icon-picker-cell)*2/3))]";

const GRID_CLASS =
  "grid grid-cols-[repeat(auto-fill,minmax(var(--icon-picker-cell),1fr))] px-(--icon-picker-gutter)";

const TAB_CLASS = "max-w-9 min-w-0 px-0";

export interface LineIconPickerProps {
  value?: string;
  onSelect: (iconKey: string) => void;
  onCommit?: (iconKey: string) => void;
  className?: string;
}

interface IconCellProps {
  item: IconCatalogEntry;
  groupName: string;
  isSelected: boolean;
  isRendered: boolean;
  iconStyle: DashboardIconStyle;
  onSelect: (iconKey: string) => void;
  onCommit?: (iconKey: string) => void;
  onHover: (entry: IconCatalogEntry | null) => void;
}

const IconCell = memo(function IconCell({
  item,
  groupName,
  isSelected,
  isRendered,
  iconStyle,
  onSelect,
  onCommit,
  onHover,
}: IconCellProps) {
  return (
    <label
      onMouseEnter={() => onHover(item)}
      onMouseLeave={() => onHover(null)}
      data-selected={isSelected ? "true" : undefined}
      className={CELL_CLASS}
    >
      <input
        type="radio"
        name={groupName}
        value={item.key}
        checked={isSelected}
        onChange={() => onSelect(item.key)}
        onClick={(event) => {
          if (event.detail > 0) onCommit?.(item.key);
        }}
        onKeyUp={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            onCommit?.(item.key);
          }
        }}
        onFocus={() => onHover(item)}
        aria-label={`${item.label} (${item.key})`}
        className="sr-only"
      />
      {isRendered ? (
        React.createElement(getSegmentIcon(item.key), {
          iconStyleOverride: iconStyle,
          strokeWidth: 1.75,
          className: "size-(--icon-picker-glyph)",
          "aria-hidden": true,
        })
      ) : (
        <span className="size-(--icon-picker-glyph)" aria-hidden="true" />
      )}
    </label>
  );
});

/**
 * Categorized, searchable Line Icon picker built on the same surface geometry,
 * tab bar, sticky headings, scroll fades and preview footer as
 * `@reui/emoji-picker`, so switching modes never changes the panel's rhythm.
 */
export function LineIconPicker({ value, onSelect, onCommit, className }: LineIconPickerProps) {
  const dashboardIconStyle = usePreferencesStore((state) => state.dashboardIconStyle);
  const reduceMotion = useDashboardReducedMotion();
  const iconRadioGroupName = useId();
  const listId = `${iconRadioGroupName}-list`;
  const [query, setQuery] = useState("");
  const [activeCategory, setActiveCategory] = useState<IconCategoryId>(
    () => ICON_CATEGORIES[0]?.id ?? "lighting",
  );
  const [hoveredEntry, setHoveredEntry] = useState<IconCatalogEntry | null>(null);

  const [visibleCategories, setVisibleCategories] = useState<Set<IconCategoryId>>(() => {
    const first = ICON_CATEGORIES[0]?.id;
    const second = ICON_CATEGORIES[1]?.id;
    return new Set([first, second].filter((id): id is IconCategoryId => id !== undefined));
  });

  const listRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const sectionRefs = useRef<Partial<Record<IconCategoryId, HTMLElement | null>>>({});
  const scrollRafRef = useRef<number | null>(null);

  const trimmedQuery = query.trim();
  const isSearching = trimmedQuery.length > 0;

  const searchResults = useMemo(
    () => (isSearching ? searchIconCatalog(trimmedQuery) : []),
    [isSearching, trimmedQuery],
  );

  const selectedEntry = useMemo(
    () => (value && hasIcon(value) ? getIconCatalogEntry(value) : undefined),
    [value],
  );

  const previewEntry = hoveredEntry ?? selectedEntry ?? null;

  useEffect(() => {
    if (isSearching) return;

    const root = listRef.current;

    if (!root || typeof IntersectionObserver === "undefined") {
      const frame = window.requestAnimationFrame(() => {
        setVisibleCategories(new Set(ICON_CATEGORIES.map((category) => category.id)));
      });

      return () => window.cancelAnimationFrame(frame);
    }

    const observer = new IntersectionObserver(
      (entries) => {
        let added = false;
        const newlyVisible: IconCategoryId[] = [];

        for (let i = 0; i < entries.length; i += 1) {
          const entry = entries[i];

          if (!entry || !entry.isIntersecting || !(entry.target instanceof HTMLElement)) continue;

          const categoryId = entry.target.dataset["categoryId"];

          if (isIconCategoryId(categoryId)) {
            newlyVisible.push(categoryId);
            added = true;
          }
        }

        if (!added) return;

        setVisibleCategories((current) => {
          let next: Set<IconCategoryId> | null = null;

          for (let i = 0; i < newlyVisible.length; i += 1) {
            const categoryId = newlyVisible[i];
            if (!categoryId) continue;

            if (!current.has(categoryId)) {
              if (!next) next = new Set(current);
              next.add(categoryId);
            }
          }

          return next ?? current;
        });
      },
      { root, rootMargin: "220px 0px" },
    );

    for (let i = 0; i < ICON_CATEGORIES.length; i += 1) {
      const cat = ICON_CATEGORIES[i];
      if (!cat) continue;
      const section = sectionRefs.current[cat.id];

      if (section) observer.observe(section);
    }

    return () => observer.disconnect();
  }, [isSearching]);

  useEffect(
    () => () => {
      if (scrollRafRef.current !== null) {
        window.cancelAnimationFrame(scrollRafRef.current);
        scrollRafRef.current = null;
      }
    },
    [],
  );

  const handleCategoryClick = useCallback(
    (categoryId: IconCategoryId) => {
      setQuery("");
      setActiveCategory(categoryId);
      setVisibleCategories((current) => {
        if (current.has(categoryId)) return current;
        const next = new Set(current);
        next.add(categoryId);

        return next;
      });

      requestAnimationFrame(() => {
        const container = listRef.current;
        const sectionEl = sectionRefs.current[categoryId];

        if (!container || !sectionEl) return;

        container.scrollTo({
          top: sectionEl.offsetTop,
          behavior: reduceMotion ? "auto" : "smooth",
        });
      });
    },
    [reduceMotion],
  );

  const handleListScroll = useCallback(() => {
    if (scrollRafRef.current !== null) return;

    scrollRafRef.current = window.requestAnimationFrame(() => {
      scrollRafRef.current = null;
      const container = listRef.current;

      if (!container) return;

      container.toggleAttribute("data-overflow-start", container.scrollTop > 1);
      container.toggleAttribute(
        "data-overflow-end",
        container.scrollTop + container.clientHeight < container.scrollHeight - 1,
      );

      if (isSearching) return;

      const scrollTop = container.scrollTop + HEADER + 1;
      let currentId: IconCategoryId = ICON_CATEGORIES[0]?.id ?? "lighting";

      for (let i = 0; i < ICON_CATEGORIES.length; i += 1) {
        const category = ICON_CATEGORIES[i];
        if (!category) continue;
        const sectionEl = sectionRefs.current[category.id];

        if (sectionEl && sectionEl.offsetTop <= scrollTop) {
          currentId = category.id;
        }
      }

      setActiveCategory((prev) => (prev === currentId ? prev : currentId));
    });
  }, [isSearching]);

  /* The scroll fades need their flags before the first scroll. */
  useEffect(() => {
    handleListScroll();
  }, [handleListScroll]);

  const handleHover = useCallback((entry: IconCatalogEntry | null) => {
    setHoveredEntry(entry);
  }, []);

  return (
    <div className={cn(PANEL_CLASS, className)} style={PANEL_STYLE} data-slot="line-icon-picker">
      <div className="flex items-center gap-2 px-(--icon-picker-padding) pt-(--icon-picker-padding) pb-2">
        <InputGroup className="h-11 flex-1">
          <InputGroupAddon>
            <Search className="size-4" aria-hidden="true" />
          </InputGroupAddon>
          <InputGroupInput
            ref={searchInputRef}
            type="text"
            role="combobox"
            aria-expanded="true"
            aria-controls={listId}
            aria-autocomplete="list"
            aria-label="جستجوی آیکون خطی"
            placeholder="جستجوی آیکون (چراغ، دما، قفل، lamp…)"
            name={`${iconRadioGroupName}-search`}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="off"
            spellCheck={false}
            enterKeyHint="search"
            className="text-start font-sans"
          />
          {query && (
            <InputGroupAddon align="inline-end">
              <InputGroupButton
                type="button"
                size="icon-xs"
                aria-label="پاک کردن جستجو"
                onClick={() => {
                  setQuery("");
                  searchInputRef.current?.focus();
                }}
              >
                <X className="size-3.5" aria-hidden="true" />
              </InputGroupButton>
            </InputGroupAddon>
          )}
        </InputGroup>
      </div>

      <div className="shrink-0 border-b px-(--icon-picker-padding)">
        <Tabs value={isSearching ? "" : activeCategory}>
          <TabsList variant="line" aria-label="دسته‌بندی آیکون‌ها" className="w-full justify-between">
            {ICON_CATEGORIES.map((category) => {
              const CategoryIcon = category.icon;

              return (
                <Tooltip key={category.id}>
                  <TooltipTrigger
                    render={
                      <TabsTrigger
                        value={category.id}
                        aria-label={category.label}
                        aria-controls={listId}
                        data-category={category.id}
                        className={TAB_CLASS}
                        onClick={() => handleCategoryClick(category.id)}
                      >
                        <CategoryIcon strokeWidth={1.85} aria-hidden="true" />
                      </TabsTrigger>
                    }
                  />
                  <TooltipContent>{category.label}</TooltipContent>
                </Tooltip>
              );
            })}
          </TabsList>
        </Tabs>
      </div>

      <div
        ref={listRef}
        id={listId}
        onScroll={handleListScroll}
        tabIndex={-1}
        className={LIST_CLASS}
      >
        <fieldset aria-label="آیکون‌های خطی" className="min-w-0 border-0 p-0">
          <legend className="sr-only">انتخاب آیکون خطی</legend>
          {isSearching ? (
            searchResults.length > 0 ? (
              <section aria-label="نتایج جستجوی آیکون" className="pb-2">
                <div className={cn(SECTION_HEADER_CLASS, "justify-between")}>
                  <span>نتایج جستجو</span>
                  <span className="font-mono text-micro tabular-nums">{searchResults.length}</span>
                </div>
                <div className={GRID_CLASS}>
                  {searchResults.map((item) => (
                    <IconCell
                      key={item.key}
                      item={item}
                      groupName={iconRadioGroupName}
                      isSelected={value === item.key}
                      isRendered
                      iconStyle={dashboardIconStyle}
                      onSelect={onSelect}
                      {...(onCommit !== undefined ? { onCommit } : {})}
                      onHover={handleHover}
                    />
                  ))}
                </div>
              </section>
            ) : (
              <Empty className="h-full py-6">
                <EmptyHeader>
                  <EmptyMedia variant="icon">
                    <Search className="size-4" aria-hidden="true" />
                  </EmptyMedia>
                  <EmptyTitle className="text-sm">آیکونی یافت نشد</EmptyTitle>
                  <EmptyDescription className="text-xs">
                    عبارت فارسی یا انگلیسی دیگری امتحان کن
                  </EmptyDescription>
                </EmptyHeader>
              </Empty>
            )
          ) : (
            ICON_CATEGORIES.map((category) => {
              const isCategoryVisible = visibleCategories.has(category.id);

              return (
                <section
                  key={category.id}
                  ref={(node) => {
                    sectionRefs.current[category.id] = node;
                  }}
                  data-category-id={category.id}
                  aria-labelledby={`icon-folder-${category.id}`}
                  style={{
                    contentVisibility: "auto",
                    containIntrinsicSize: "auto 240px",
                  }}
                  className="pb-1"
                >
                  <div
                    id={`icon-folder-${category.id}`}
                    className={cn(SECTION_HEADER_CLASS, "justify-between")}
                  >
                    <span>{category.label}</span>
                    <span className="font-mono text-micro tabular-nums">
                      {category.items.length}
                    </span>
                  </div>

                  <div className={GRID_CLASS}>
                    {category.items.map((item) => (
                      <IconCell
                        key={item.key}
                        item={item}
                        groupName={iconRadioGroupName}
                        isSelected={value === item.key}
                        isRendered={isCategoryVisible}
                        iconStyle={dashboardIconStyle}
                        onSelect={onSelect}
                        {...(onCommit !== undefined ? { onCommit } : {})}
                        onHover={handleHover}
                      />
                    ))}
                  </div>
                </section>
              );
            })
          )}
        </fieldset>
      </div>

      <div className="flex h-10 shrink-0 items-center gap-2 border-t px-(--icon-picker-padding)">
        {previewEntry ? (
          <div aria-hidden="true" className="flex min-w-0 flex-1 items-center gap-2">
            <span className="flex size-[22px] shrink-0 items-center justify-center">
              {React.createElement(getSegmentIcon(previewEntry.key), {
                iconStyleOverride: dashboardIconStyle,
                strokeWidth: 1.75,
                className: "size-5",
                "aria-hidden": true,
              })}
            </span>
            <span className="flex h-5 min-w-0 flex-1 flex-wrap items-baseline gap-x-2 overflow-hidden">
              <span className="max-w-full truncate text-sm leading-5 font-medium text-text-primary">
                {previewEntry.label}
              </span>
              <span className="truncate font-mono text-xs leading-5 text-text-secondary" dir="ltr">
                {previewEntry.key}
              </span>
            </span>
          </div>
        ) : (
          <div className="flex min-w-0 flex-1 items-center gap-2 text-text-secondary">
            <span className="flex size-[22px] shrink-0 items-center justify-center [&_svg]:size-5">
              <GeometryGlyph strokeWidth={1.75} aria-hidden="true" />
            </span>
            <span className="truncate text-sm">یک آیکون انتخاب کن</span>
          </div>
        )}
      </div>
    </div>
  );
}
