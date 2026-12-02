import { useState } from 'react';
import { MenuIcon } from 'lucide-react';
import { NavLink } from 'react-router-dom';
import { Sheet, SheetClose, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from '@/components/ui/sheet';
import { buttonVariants } from '@/components/ui/button';
import { GithubMark } from '@/components/GithubMark';
import { site } from '@/content';
import { cn } from '@/lib/utils';
import { NAV } from './nav';

export default function MobileMenu() {
  const [open, setOpen] = useState(true);
  return (
        <Sheet open={open} onOpenChange={setOpen}>
          <SheetTrigger
            className={cn(buttonVariants({ variant: 'outline', size: 'icon' }), 'size-11 md:hidden')}
            aria-label="Open menu"
            aria-expanded={open}
          >
            <MenuIcon />
          </SheetTrigger>
          <SheetContent side="right" className="bg-paper">
            <SheetHeader>
              <SheetTitle className="font-heading text-xl">LinkMap</SheetTitle>
            </SheetHeader>
            <nav aria-label="Mobile" className="flex flex-col gap-1 px-4">
              {[{ to: '/', label: 'Home' }, ...NAV].map((item) => (
                <SheetClose
                  key={item.to}
                  render={
                    <NavLink
                      to={item.to}
                      end={item.to === '/'}
                      className={({ isActive }) =>
                        cn('flex min-h-11 items-center border-b border-rule py-3 font-heading text-xl', isActive ? 'text-teal' : 'text-ink')
                      }
                    />
                  }
                >
                  {item.label}
                </SheetClose>
              ))}
              <a href={site.repoUrl} className="flex min-h-11 items-center gap-2 py-3 font-heading text-xl text-ink">
                <GithubMark className="size-5" />
                GitHub
              </a>
            </nav>
          </SheetContent>
        </Sheet>
  );
}
