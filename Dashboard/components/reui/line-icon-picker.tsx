"use client";

import * as LucideIcons from "lucide-react";
import { Search, X } from "lucide-react";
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
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import {
  getIconCatalogEntry,
  ICON_CATEGORIES,
  type IconCatalogEntry,
  type IconCategoryId,
  searchIconCatalog,
} from "@/features/iot/utils/iconCatalog";
import { getSegmentIcon, hasIcon } from "@/features/iot";
import { cn } from "@/lib/utils";

const IconModeGlyph = LucideIcons.Shapes;
const ICON_CATEGORY_ID_SET = new Set<string>(ICON_CATEGORIES.map((category) => category.id));

const isIconCategoryId = (value: string | undefined): value is IconCategoryId =>
  value !== undefined && ICON_CATEGORY_ID_SET.has(value);

const SECTION_VISIBILITY_STYLE = {
  contentVisibility: "auto",
  containIntrinsicSize: "auto 160px",
} as const;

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
  reduceMotion: boolean;
  onSelect: (iconKey: string) => void;
  onCommit?: (iconKey: string) => void;
  onHover: (entry: IconCatalogEntry | null) => void;
}

const IconCell = memo(function IconCell({
  item,
  groupName,
  isSelected,
  isRendered,
  reduceMotion,
  onSelect,
  onCommit,
  onHover,
}: IconCellProps) {
  return (
    <label
      onMouseEnter={() => onHover(item)}
      onMouseLeave={() => onHover(null)}
      className={cn(
        "relative flex min-h-11 aspect-square cursor-pointer items-center justify-center rounded-xl focus-within:outline-none focus-within:ring-2 focus-within:ring-accent3 active:scale-[0.94]",
        !reduceMotion && "transition-[background-color,color,transform] duration-120",
        "motion-reduce:transition-none",
        isSelected
          ? "bg-accent3/15 text-accent3 ring-1.5 ring-accent3/60 shadow-2xs"
          : "text-text-secondary hover:bg-card-hover-bg hover:text-text-primary",
      )}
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
          strokeWidth: 1.75,
          className: "size-5",
          "aria-hidden": true,
        })
      ) : (
        <span className="size-5" aria-hidden="true" />
      )}
    </label>
  );
});

/**
 * Categorized, searchable Line Icon picker matching `@reui/emoji-picker` structure:
 * search bar -> folder tab bar -> sticky folder sections -> live preview footer.
 */
export function LineIconPicker({ value, onSelect, onCommit, className }: LineIconPickerProps) {
  const reduceMotion = useDashboardReducedMotion();
  const animationsEnabled = !reduceMotion;
  const iconRadioGroupName = useId();
  const [query, setQuery] = useState("");
  const [activeCategory, setActiveCategory] = useState<IconCategoryId>(ICON_CATEGORIES[0].id);
  const [hoveredEntry, setHoveredEntry] = useState<IconCatalogEntry | null>(null);

  const [visibleCategories, setVisibleCategories] = useState<Set<IconCategoryId>>(
    () => new Set([ICON_CATEGORIES[0].id, ICON_CATEGORIES[1]?.id ?? ICON_CATEGORIES[0].id]),
  );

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

          if (!entry.isIntersecting || !(entry.target instanceof HTMLElement)) continue;

          const categoryId = entry.target.dataset.categoryId;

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
      const section = sectionRefs.current[ICON_CATEGORIES[i].id];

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
    if (isSearching || scrollRafRef.current !== null) return;

    scrollRafRef.current = window.requestAnimationFrame(() => {
      scrollRafRef.current = null;
      const container = listRef.current;

      if (!container) return;

      const scrollTop = container.scrollTop + 28;
      let currentId: IconCategoryId = ICON_CATEGORIES[0].id;

      for (let i = 0; i < ICON_CATEGORIES.length; i += 1) {
        const category = ICON_CATEGORIES[i];
        const sectionEl = sectionRefs.current[category.id];

        if (sectionEl && sectionEl.offsetTop <= scrollTop) {
          currentId = category.id;
        }
      }

      setActiveCategory((prev) => (prev === currentId ? prev : currentId));
    });
  }, [isSearching]);

  const handleHover = useCallback((entry: IconCatalogEntry | null) => {
    setHoveredEntry(entry);
  }, []);

  return (
    <div className={cn("flex min-h-0 w-full flex-col bg-card-bg-solid", className)}>
      <div className="shrink-0 px-3 pt-2.5 pb-2">
        <InputGroup className="h-11 rounded-xl bg-bg-main">
          <InputGroupAddon>
            <Search className="size-4 text-text-muted" aria-hidden="true" />
          </InputGroupAddon>
          <InputGroupInput
            ref={searchInputRef}
            type="text"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="جستجوی آیکون (چراغ، دما، قفل، lamp…)"
            aria-label="جستجوی آیکون خطی"
            name={`${iconRadioGroupName}-search`}
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="off"
            spellCheck={false}
            enterKeyHint="search"
            className="text-right font-sans text-sm"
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

      <nav
        aria-label="دسته‌بندی آیکون‌ها"
        className="grid shrink-0 grid-cols-6 border-b border-border-color px-2 sm:grid-cols-8"
      >
        {ICON_CATEGORIES.map((category) => {
          const CategoryIcon = category.icon;
          const isActive = !isSearching && activeCategory === category.id;

          return (
            <Tooltip key={category.id}>
              <TooltipTrigger
                render={
                  <button
                    type="button"
                    onClick={() => handleCategoryClick(category.id)}
                    aria-label={category.label}
                    aria-pressed={isActive}
                    className={cn(
                      "relative flex min-h-11 cursor-pointer items-center justify-center rounded-t-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent3 active:scale-95",
                      animationsEnabled
                        ? "transition-[color,background-color,transform] duration-120"
                        : "transition-none",
                      "motion-reduce:transition-none",
                      isActive
                        ? "text-accent3"
                        : "text-text-muted hover:bg-card-hover-bg hover:text-text-primary",
                    )}
                  >
                    <CategoryIcon className="size-4.5" strokeWidth={1.85} aria-hidden="true" />
                    {isActive && (
                      <span
                        aria-hidden="true"
                        className="absolute inset-x-1.5 bottom-0 h-0.5 rounded-full bg-accent3"
                      />
                    )}
                  </button>
                }
              />
              <TooltipContent>{category.label}</TooltipContent>
            </Tooltip>
          );
        })}
      </nav>

      <div
        ref={listRef}
        onScroll={handleListScroll}
        className="relative h-[clamp(220px,44dvh,340px)] min-h-48 overflow-y-auto overscroll-contain custom-scrollbar"
      >
        <fieldset className="min-w-0 border-0 p-0">
          <legend className="sr-only">انتخاب آیکون خطی</legend>
          {isSearching ? (
            searchResults.length > 0 ? (
              <section aria-label="نتایج جستجوی آیکون" className="pb-3">
                <div className="sticky top-0 z-10 flex items-center justify-between border-b border-border-color/50 bg-card-bg-solid px-3 py-2 text-xs font-semibold text-text-secondary">
                  <span>نتایج جستجو</span>
                  <span className="font-mono text-[11px] tabular-nums text-text-muted">
                    {searchResults.length}
                  </span>
                </div>
                <div className="grid grid-cols-6 gap-1.5 px-3 pt-1.5 sm:grid-cols-8">
                  {searchResults.map((item) => (
                    <IconCell
                      key={item.key}
                      item={item}
                      groupName={iconRadioGroupName}
                      isSelected={value === item.key}
                      isRendered
                      reduceMotion={reduceMotion}
                      onSelect={onSelect}
                      onCommit={onCommit}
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
                    عبارت فارسی یا انگلیسی دیگری امتحان کنید
                  </EmptyDescription>
                </EmptyHeader>
              </Empty>
            )
          ) : (
            <div className="pb-2">
              {ICON_CATEGORIES.map((category) => {
                const isCategoryVisible = visibleCategories.has(category.id);

                return (
                  <section
                    key={category.id}
                    ref={(node) => {
                      sectionRefs.current[category.id] = node;
                    }}
                    data-category-id={category.id}
                    aria-labelledby={`icon-folder-${category.id}`}
                    style={SECTION_VISIBILITY_STYLE}
                    className="pb-2"
                  >
                    <div
                      id={`icon-folder-${category.id}`}
                      className="sticky top-0 z-10 flex items-center justify-between border-b border-border-color/40 bg-card-bg-solid px-3 py-2 text-xs font-semibold text-text-secondary"
                    >
                      <span>{category.label}</span>
                      <span className="font-mono text-[11px] tabular-nums text-text-muted">
                        {category.items.length}
                      </span>
                    </div>

                    <div className="grid grid-cols-6 gap-1.5 px-3 pt-1.5 sm:grid-cols-8">
                      {category.items.map((item) => (
                        <IconCell
                          key={item.key}
                          item={item}
                          groupName={iconRadioGroupName}
                          isSelected={value === item.key}
                          isRendered={isCategoryVisible}
                          reduceMotion={reduceMotion}
                          onSelect={onSelect}
                          onCommit={onCommit}
                          onHover={handleHover}
                        />
                      ))}
                    </div>
                  </section>
                );
              })}
            </div>
          )}
        </fieldset>
      </div>

      <div className="flex h-11 shrink-0 items-center justify-between gap-2 border-t border-border-color px-3 select-none">
        {previewEntry ? (
          <>
            <div className="flex min-w-0 items-center gap-2">
              <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-accent3/12 text-accent3">
                {React.createElement(getSegmentIcon(previewEntry.key), {
                  strokeWidth: 1.75,
                  className: "size-4",
                  "aria-hidden": true,
                })}
              </span>
              <span className="truncate text-xs font-semibold text-text-primary">
                {previewEntry.label}
              </span>
            </div>
            <span className="shrink-0 font-mono text-[11px] text-text-muted" dir="ltr">
              {previewEntry.key}
            </span>
          </>
        ) : (
          <div className="flex min-w-0 items-center gap-2 text-text-muted">
            <IconModeGlyph className="size-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
            <span className="truncate text-xs">یک آیکون انتخاب کنید</span>
          </div>
        )}
      </div>
    </div>
  );
}
