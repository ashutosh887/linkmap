import { Link } from 'react-router-dom';
import { Wordmark } from '@/components/Wordmark';
import { Separator } from '@/components/ui/separator';
import { dataSources, site } from '@/content';

const linkClass = 'text-[#c9dbd6] underline decoration-[#5f8a84] underline-offset-4 hover:text-white';

export function SiteFooter() {
  return (
    <footer className="mt-24 bg-teal-deep text-[#d7e5e1]">
      <div className="mx-auto grid max-w-6xl gap-10 px-4 py-12 sm:px-6 md:grid-cols-[1.1fr_1.6fr_0.8fr]">
        <div className="space-y-4">
          <Wordmark className="text-white" />
          <p className="prose-measure text-sm leading-relaxed text-[#b4cbc5]">{site.tagline}</p>
          <p className="text-sm font-medium text-white">{site.disclaimer}</p>
        </div>
        <div>
          <h2 className="font-sans text-sm font-semibold text-white">Data sources and licences</h2>
          <ul className="mt-3 space-y-2 text-sm">
            {dataSources.map((source) => (
              <li key={source.id}>
                <a href={source.url} className={linkClass}>{source.name}</a>
                <span className="text-[#9db8b1]">, {source.publisher}, snapshot {source.snapshot}. </span>
                <a href={source.licenceUrl} className={linkClass}>{source.licence}</a>
              </li>
            ))}
          </ul>
        </div>
        <div>
          <h2 className="font-sans text-sm font-semibold text-white">Explore</h2>
          <ul className="mt-3 space-y-2 text-sm">
            <li><Link to="/screen" className={linkClass}>Screen a company</Link></li>
            <li><Link to="/portfolio" className={linkClass}>Screen a portfolio</Link></li>
            <li><Link to="/what-if" className={linkClass}>What if one party were designated</Link></li>
            <li><Link to="/how-it-works" className={linkClass}>How it works</Link></li>
            <li><Link to="/results" className={linkClass}>Results</Link></li>
            <li><a href={site.repoUrl} className={linkClass}>Source on GitHub</a></li>
          </ul>
        </div>
      </div>
      <Separator className="bg-[#2a5558]" />
      <div className="mx-auto flex max-w-6xl flex-col gap-2 px-4 py-5 text-sm text-[#9db8b1] sm:flex-row sm:justify-between sm:px-6">
        <p>
          {site.relateNote} <a href="https://relatedb.ai" className={linkClass}>relatedb.ai</a>
        </p>
        <p>
          {site.hackathon}. {site.licence} licence.
        </p>
      </div>
    </footer>
  );
}
