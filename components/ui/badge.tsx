import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const badgeVariants = cva('badge', {
  variants: {
    variant: {
      default: 'badge-primary',
      primary: 'badge-primary',
      secondary: 'badge-neutral',
      outline: 'badge-outline',
      success: 'badge-success',
      warning: 'badge-warning',
      destructive: 'badge-error',
      error: 'badge-error',
      info: 'badge-info',
      soft: 'badge-soft',
    },
    size: {
      default: '',
      sm: 'badge-sm',
      lg: 'badge-lg',
    },
  },
  defaultVariants: {
    variant: 'default',
    size: 'default',
  },
});

export type BadgeProps = React.HTMLAttributes<HTMLSpanElement> &
  VariantProps<typeof badgeVariants>;

function Badge({ className, variant, size, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ variant, size }), className)} {...props} />;
}

export { Badge, badgeVariants };
