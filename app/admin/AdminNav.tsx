'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Button } from '@/components/ui/button';

export type NavItem = { href: string; label: string; exact?: boolean };

export default function AdminNav({ items }: { items: NavItem[] }) {
  const pathname = usePathname();
  return (
    <nav aria-label="Admin navigation" className="flex flex-nowrap items-center gap-1 overflow-x-auto whitespace-nowrap py-1.5">
      {items.map((item) => {
        const active = item.exact ? pathname === item.href : pathname === item.href || pathname.startsWith(item.href + '/');
        return (
          <Button key={item.href} asChild variant={active ? 'default' : 'ghost'} size="sm" className="shrink-0">
            <Link href={item.href} className="bn">{item.label}</Link>
          </Button>
        );
      })}
    </nav>
  );
}
