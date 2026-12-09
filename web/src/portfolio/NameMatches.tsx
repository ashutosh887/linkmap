import { Link } from 'react-router-dom';
import { Section } from '@/components/Section';
import { Stamp, type StampTone } from '@/components/Pill';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { formatCount } from '@/lib/format';
import { MATCH_ORDER, MATCH_WORDS, matchDetail, type NameMatch } from './matchNames';

interface Props {
  matches: NameMatch[];
  companies: number | null;
  disabled: boolean;
  onPick: (position: number, number: string | null) => void;
}

const toneOf = (match: NameMatch): StampTone => (!match.picked ? 'possible' : match.level === 'same' && match.sharedName < 2 && !match.byHand ? 'neutral' : 'possible');

const wordOf = (match: NameMatch) => {
  if (match.byHand) return match.picked ? 'Picked by you' : 'Left out';
  return MATCH_WORDS[match.level];
};

const attention = (match: NameMatch) => (match.picked ? 1 : 0) * 10 + MATCH_ORDER.indexOf(match.level) - (match.sharedName > 1 ? 1 : 0);

export function NameMatches({ matches, companies, disabled, onPick }: Props) {
  const matched = matches.filter((match) => match.picked).length;
  const same = matches.filter((match) => match.picked && match.level === 'same' && !match.byHand).length;
  const similar = matches.filter((match) => match.picked && match.level === 'similar' && !match.byHand).length;
  const byHand = matches.filter((match) => match.picked && match.byHand).length;
  const order = matches.map((match, position) => ({ match, position })).sort((a, b) => attention(a.match) - attention(b.match) || a.position - b.position);
  return (
    <Section
      id="portfolio-names"
      title="Names matched"
      lede={<>LinkMap matched each name by its spelling against {companies ? `the ${formatCount(companies)} UK company names it holds` : 'the UK company names it holds'}, here in this tab. A name match is a match to review, never an identity. Check each company and its number, and pick another where the match is wrong.</>}
    >
      <div className="space-y-4">
        <p id="portfolio-names-summary" className="text-sm text-muted-foreground" aria-live="polite">
          {matches.length} name{matches.length === 1 ? '' : 's'}: {same} same name, {similar} similar name{byHand ? `, ${byHand} picked by you` : ''}, {matches.length - matched} not matched. Only matched names are screened.
        </p>
        <div className="overflow-hidden rounded-xl border">
          <Table id="portfolio-names-table">
            <TableHeader className="bg-muted/50">
              <TableRow className="hover:bg-transparent">
                <TableHead scope="col" className="pl-4 whitespace-normal max-md:hidden">Your name</TableHead>
                <TableHead scope="col" className="whitespace-normal max-md:pl-4"><span className="md:hidden">Your name and the company LinkMap picked</span><span className="max-md:hidden">Company LinkMap picked</span></TableHead>
                <TableHead scope="col" className="whitespace-normal max-md:hidden">Match</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {order.map(({ match, position }) => {
                const detail = matchDetail(match);
                const verdict = (
                  <>
                    <Stamp tone={toneOf(match)} className="h-auto min-h-7 whitespace-normal py-0.5 text-left">{wordOf(match)}</Stamp>
                    {detail ? <span className="mt-1 block text-sm text-muted-foreground">{detail}</span> : null}
                  </>
                );
                return (
                  <TableRow key={position} data-input={match.input} data-level={match.level} data-picked={match.picked ?? ''} className="align-top">
                    <TableCell className="min-w-32 pl-4 font-medium whitespace-normal max-md:hidden">{match.input}</TableCell>
                    <TableCell className="whitespace-normal max-md:pl-4 md:min-w-44">
                      <span className="mb-2 block font-medium md:hidden">{match.input}</span>
                      {match.candidates.length ? (
                        <select
                          aria-label={`Company for ${match.input}`}
                          value={match.picked ?? ''}
                          disabled={disabled}
                          onChange={(event) => onPick(position, event.target.value || null)}
                          className="h-11 w-full max-w-md rounded-md border border-input bg-background px-2 text-base focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-60"
                        >
                          {match.candidates.map((candidate) => (
                            <option key={candidate.number} value={candidate.number}>{candidate.name} ({candidate.number})</option>
                          ))}
                          <option value="">Leave out, do not screen</option>
                        </select>
                      ) : <span className="text-muted-foreground">No company found</span>}
                      {match.picked ? (
                        <Link to={`/screen/${match.picked}`} className="num mt-1 flex min-h-11 w-fit items-center text-sm text-muted-foreground underline decoration-foreground/25 underline-offset-4 hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">Memo for {match.picked}</Link>
                      ) : null}
                      <span className="mt-1 block md:hidden">{verdict}</span>
                    </TableCell>
                    <TableCell className="min-w-40 whitespace-normal max-md:hidden">
                      {verdict}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      </div>
    </Section>
  );
}
