'use client';

import { Button as HeroButton } from '@heroui/react';
import type { ComponentProps } from 'react';

type HeroButtonProps = ComponentProps<typeof HeroButton>;
export type ActionButtonProps = Omit<HeroButtonProps, 'onClick' | 'disabled' | 'className'> & {
  onClick?: () => void;
  disabled?: boolean;
  className?: string;
};

type Variant = 'primary' | 'secondary' | 'tertiary' | 'outline' | 'ghost' | 'danger' | 'danger-soft';
type Size = 'sm' | 'md' | 'lg';

/** Translate daisyUI button helper classes into HeroUI variant props. */
function mapClasses(className: string | undefined) {
  const tokens = (className ?? '').split(/\s+/).filter(Boolean);
  let variant: Variant | undefined;
  let size: Size | undefined;
  let fullWidth = false;
  const keep: string[] = [];
  for (const token of tokens) {
    if (token === 'btn') continue;
    if (token === 'btn-primary') { variant = 'primary'; continue; }
    if (token === 'btn-neutral' || token === 'btn-secondary') { variant = 'secondary'; continue; }
    if (token === 'btn-outline') { variant = 'outline'; continue; }
    if (token === 'btn-ghost') { variant = 'ghost'; continue; }
    if (token === 'btn-error' || token === 'btn-danger') { variant = 'danger'; continue; }
    if (token === 'btn-soft') { variant = 'secondary'; continue; }
    if (token === 'btn-xs' || token === 'btn-sm') { size = 'sm'; continue; }
    if (token === 'btn-lg') { size = 'lg'; continue; }
    if (token === 'btn-block') { fullWidth = true; continue; }
    if (token === 'w-full') { fullWidth = true; continue; }
    if (/^btn-/.test(token)) continue;
    keep.push(token);
  }
  return { variant, size, fullWidth, rest: keep.join(' ') };
}

/** HeroUI button for interactive actions. Use shadcn Button for links and server forms. */
export function ActionButton({ onClick, disabled, isDisabled, className, variant, size, fullWidth, ...props }: ActionButtonProps) {
  const mapped = mapClasses(className);
  return (
    <HeroButton
      {...props}
      variant={variant ?? mapped.variant ?? 'primary'}
      size={size ?? mapped.size ?? 'md'}
      fullWidth={fullWidth ?? mapped.fullWidth}
      className={mapped.rest || undefined}
      isDisabled={disabled ?? isDisabled}
      onPress={onClick}
    />
  );
}
