"use client";

import {
  getVariants,
  type IconProps,
  IconWrapper,
  useAnimateIconContext,
} from "@animate-ui/react/icons";
import { m, type Variants } from "motion/react";

type VolumeXProps = IconProps<keyof typeof animations>;

const animations = {
  default: {
    speaker: {},
    x1: {
      initial: { rotate: 0 },
      animate: {
        rotate: [0, 45, 0],
        transition: { duration: 0.6, ease: "easeInOut" },
      },
    },
    x2: {
      initial: { rotate: 0 },
      animate: {
        rotate: [0, 45, 0],
        transition: { duration: 0.6, ease: "easeInOut", delay: 0.05 },
      },
    },
    group: {
      initial: { x: 0 },
      animate: {
        x: [0, -0.6, 0.6, -0.6, 0.6, 0],
        transition: { duration: 0.6, ease: "easeInOut" },
      },
    },
  } satisfies Record<string, Variants>,
} as const;

function IconComponent({ size, ...props }: VolumeXProps) {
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
      {...props}
    >
      <m.g {...(variants["group"] !== undefined ? { variants: variants["group"] } : {})} initial="initial" {...(controls !== undefined ? { animate: controls } : {})}>
        <m.path
          d="M14 14.8135V9.18646C14 6.04126 14 4.46866 13.0747 4.0773C12.1494 3.68593 11.0603 4.79793 8.88232 7.02192C7.75439 8.17365 7.11085 8.42869 5.50604 8.42869C4.10257 8.42869 3.40084 8.42869 2.89675 8.77262C1.85035 9.48655 2.00852 10.882 2.00852 12C2.00852 13.118 1.85035 14.5134 2.89675 15.2274C3.40084 15.5713 4.10257 15.5713 5.50604 15.5713C7.11085 15.5713 7.75439 15.8264 8.88232 16.9781C11.0603 19.2021 12.1494 20.3141 13.0747 19.9227C14 19.5313 14 17.9587 14 14.8135Z"
          strokeLinecap="round"
          strokeLinejoin="round"
          {...(variants["speaker"] !== undefined ? { variants: variants["speaker"] } : {})}
          initial="initial"
          {...(controls !== undefined ? { animate: controls } : {})}
        />
      </m.g>
      <m.path
        d="M18 10L22 14"
        strokeLinecap="round"
        {...(variants["x1"] !== undefined ? { variants: variants["x1"] } : {})}
        initial="initial"
        {...(controls !== undefined ? { animate: controls } : {})}
      />
      <m.path
        d="M18 14L22 10"
        strokeLinecap="round"
        {...(variants["x2"] !== undefined ? { variants: variants["x2"] } : {})}
        initial="initial"
        {...(controls !== undefined ? { animate: controls } : {})}
      />
    </m.svg>
  );
}

function VolumeX(props: VolumeXProps) {
  return <IconWrapper icon={IconComponent} {...props} />;
}

export { VolumeX, type VolumeXProps };
