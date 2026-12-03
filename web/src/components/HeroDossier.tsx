import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Stamp } from '@/components/Stamp';
import { StakeBar, StakeScale } from '@/components/StakeBar';
import { heroCase } from '@/content/hero-case';

function parseBand(stake: string) {
  const [low = 0, high = 100] = stake.replace('%', '').split('–').map(Number);
  return { low, high };
}

export function HeroDossier() {
  const effective = parseBand(heroCase.effective);
  return (
    <figure>
      <Card className="rounded-lg shadow-none ring-1 ring-foreground/15">
        <CardHeader>
          <CardTitle className="font-heading text-xl">{heroCase.name}</CardTitle>
          <p className="num font-mono text-xs text-muted-foreground">Company {heroCase.number}</p>
        </CardHeader>
        <CardContent className="space-y-5">
          <div>
            <StakeScale className="mb-1" />
            <ol aria-label="Ownership chain, owner first" className="space-y-3">
              {heroCase.chain.map((link) => {
                const band = parseBand(link.stake);
                return (
                  <li key={link.name} className="space-y-1">
                    <p className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
                      <span className="font-semibold">{link.name}</span>
                      <span className="num text-muted-foreground">holds {link.stake}</span>
                    </p>
                    <StakeBar low={band.low} high={band.high} size="sm" />
                  </li>
                );
              })}
              <li className="space-y-1 border-t border-border pt-3">
                <p className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
                  <span className="font-semibold">Owner's share of {heroCase.name}</span>
                  <span className="num font-semibold">{heroCase.effective}</span>
                </p>
                <StakeBar low={effective.low} high={effective.high} size="md" />
              </li>
            </ol>
          </div>
          <dl className="grid gap-4 border-t border-border pt-5">
            <div className="space-y-2">
              <dt className="text-sm text-muted-foreground">United States, OFAC</dt>
              <dd><Stamp tone="blocked" size="lg" animate>{heroCase.ofac.word}</Stamp></dd>
            </div>
            <div className="space-y-2">
              <dt className="text-sm text-muted-foreground">United Kingdom, OFSI</dt>
              <dd><Stamp tone="clear" size="lg" animate>{heroCase.uk.word}</Stamp></dd>
            </div>
          </dl>
          <Button variant="outline" size="lg" className="w-full" render={<Link to={`/screen/${heroCase.number}`} />} nativeButton={false}>
            Open the full memo
          </Button>
        </CardContent>
      </Card>
      <figcaption className="mt-3 text-sm text-muted-foreground">From the 1 December 2026 register. Each stake is a band, and bands multiply down the chain into one interval. The Willett Hotel is on the OFAC list, so the 50% rule blocks Robinbest. The UK test finds no designated person above 50% or in control.</figcaption>
    </figure>
  );
}
