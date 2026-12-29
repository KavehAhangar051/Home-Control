"use client";

import {
  getVariants,
  type IconProps,
  IconWrapper,
  useAnimateIconContext,
} from "@animate-ui/react/icons";
import { m, type Variants } from "motion/react";

type RefreshProps = IconProps<keyof typeof animations>;

const animations = {
  default: {
    group: {
      initial: {
        rotate: 0,
        transition: { type: "spring", stiffness: 150, damping: 25 },
      },
      animate: {
        rotate: 45,
        transition: { type: "spring", stiffness: 150, damping: 25 },
      },
    },
    path: {},
  } satisfies Record<string, Variants>,
  rotate: {
    group: {
      initial: {
        rotate: 0,
        transition: { type: "spring", stiffness: 100, damping: 25 },
      },
      animate: {
        rotate: 360,
        transition: { type: "spring", stiffness: 100, damping: 25 },
      },
    },
    path: {},
  } satisfies Record<string, Variants>,
} as const;

function IconComponent({ size, ...props }: RefreshProps) {
  const { controls } = useAnimateIconContext();
  const variants = getVariants(animations);

  return (
    <m.svg
      xmlns="http://www.w3.org/2000/svg"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      {...(variants["group"] !== undefined ? { variants: variants["group"] } : {})}
      initial="initial"
      {...(controls !== undefined ? { animate: controls } : {})}
      {...props}
    >
      <m.path
        d="M20.0092 2V5.13219C20.0092 5.42605 19.6418 5.55908 19.4537 5.33333C17.6226 3.2875 14.9617 2 12 2C6.47715 2 2 6.47715 2 12C2 17.5228 6.47715 22 12 22C17.5228 22 22 17.5228 22 12"
        strokeLinecap="round"
        strokeLinejoin="round"
        {...(variants["path"] !== undefined ? { variants: variants["path"] } : {})}
        initial="initial"
        {...(controls !== undefined ? { animate: controls } : {})}
      />
    </m.svg>
  );
}

function Refresh(props: RefreshProps) {
  return <IconWrapper icon={IconComponent} {...props} />;
}

export {
  Refresh,
  Refresh as RefreshIcon,
  type RefreshProps,
  type RefreshProps as RefreshIconProps,
};
