import { Link } from 'react-router-dom';
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { Separator } from '@/components/ui/separator';
import { Stamp } from '@/components/Stamp';
import { StakeBar } from '@/components/StakeBar';
import { heroCase } from '@/content/hero-case';

function parseBand(stake: string) {
  const [low = 0, high = 100] = stake.replace('%', '').split('–').map(Number);
  return { low, high };
}

function parseEffective(effective: string) {
  return parseBand(effective);
}

export function HeroDossier() {
  const links = heroCase.chain;
  const effective = parseEffective(heroCase.effective);
  return (
    <figure>
      <Card className="rounded-2xl shadow-lg ring-1 ring-foreground/10">
        <CardHeader>
          <CardTitle className="font-heading text-2xl">{heroCase.name}</CardTitle>
          <p className="num font-mono text-sm text-muted-foreground">Company {heroCase.number}</p>
        </CardHeader>
        <CardContent className="space-y-5">
          <ol aria-label="Ownership chain, owner first" className="space-y-5">
            {links.map((link) => {
              const band = parseBand(link.stake);
              return (
                <li key={link.name} className="space-y-2">
                  <div>
                    <p className="font-semibold">{link.name}</p>
                    <p className="text-sm text-muted-foreground">{link.kind}, {link.note}</p>
                  </div>
                  <StakeBar low={band.low} high={band.high} size="sm" showScale />
                  <p className="num text-sm font-medium">holds {link.stake} of the next</p>
                </li>
              );
            })}
            <li className="space-y-2">
              <p className="font-semibold">{heroCase.name}</p>
              <StakeBar low={effective.low} high={effective.high} size="md" showScale />
              <p className="num text-sm text-muted-foreground">Effective share of the owner: <span className="font-semibold text-foreground">{heroCase.effective}</span></p>
            </li>
          </ol>
          <Separator />
          <dl className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <dt className="text-sm text-muted-foreground">United States, OFAC</dt>
              <dd><Stamp tone="blocked" size="lg" animate>{heroCase.ofac.word}</Stamp></dd>
            </div>
            <div className="space-y-2">
              <dt className="text-sm text-muted-foreground">United Kingdom, OFSI</dt>
              <dd><Stamp tone="clear" size="lg" animate>{heroCase.uk.word}</Stamp></dd>
            </div>
          </dl>
        </CardContent>
        <CardFooter>
          <Link to={`/screen/${heroCase.number}`} className="link inline-flex min-h-11 items-center text-sm font-medium">
            Open the full memo
          </Link>
        </CardFooter>
      </Card>
      <figcaption className="mt-4 text-sm text-muted-foreground">From the 1 December 2026 register. The Willett Hotel is on the OFAC list, so the 50% rule blocks Robinbest. The UK test finds no designated person above 50% or in control.</figcaption>
    </figure>
  );
}
