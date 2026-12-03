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
          <SheetContent side="right" className="bg-background">
            <SheetHeader>
              <SheetTitle className="font-heading text-xl font-semibold">LinkMap</SheetTitle>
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
                        cn(buttonVariants({ variant: 'ghost', size: 'lg' }), 'h-12 justify-start px-3 text-lg', isActive ? 'bg-subtle font-medium text-foreground' : 'text-muted-foreground')
                      }
                    />
                  }
                >
                  {item.label}
                </SheetClose>
              ))}
              <a href={site.repoUrl} className={cn(buttonVariants({ variant: 'outline', size: 'lg' }), 'mt-3 h-12 justify-start gap-2 px-3 text-lg')}>
                <GithubMark className="size-5" />
                GitHub
              </a>
            </nav>
          </SheetContent>
        </Sheet>
  );
}
