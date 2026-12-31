import * as React from 'react';
import { cn } from '@/lib/utils';

function Select({ className, ...props }: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return <select className={cn('select w-full', className)} {...props} />;
}

export { Select };
