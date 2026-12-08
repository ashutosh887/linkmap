import { Suspense } from 'react';
import { createBrowserRouter, RouterProvider } from 'react-router-dom';
import { Layout } from '@/components/layout/Layout';
import Landing from '@/pages/Landing';
import NotFound from '@/pages/NotFound';
import { RouteError } from '@/components/RouteError';
import { lazyRoute } from '@/lib/lazyRoute';

const Screen = lazyRoute(() => import('@/pages/Screen'));
const HowItWorks = lazyRoute(() => import('@/pages/HowItWorks'));
const Results = lazyRoute(() => import('@/pages/Results'));
const Portfolio = lazyRoute(() => import('@/pages/Portfolio'));
const WhatIf = lazyRoute(() => import('@/pages/WhatIf'));
const Entity = lazyRoute(() => import('@/global/EntityPage'));
const Latvia = lazyRoute(() => import('@/lv/LvPage'));
const Estonia = lazyRoute(() => import('@/country/EePage'));
const Slovakia = lazyRoute(() => import('@/country/SkPage'));
const Cases = lazyRoute(() => import('@/pages/Cases'));
const Judges = lazyRoute(() => import('@/pages/Judges'));

const withSuspense = (node: React.ReactNode) => <Suspense fallback={<div className="min-h-[150vh]" />}>{node}</Suspense>;

const router = createBrowserRouter([
  {
    element: <Layout />,
    errorElement: <RouteError />,
    children: [
      { index: true, element: <Landing /> },
      { path: 'screen/:number?', element: withSuspense(<Screen />) },
      { path: 'portfolio', element: withSuspense(<Portfolio />) },
      { path: 'what-if', element: withSuspense(<WhatIf />) },
      { path: 'how-it-works', element: withSuspense(<HowItWorks />) },
      { path: 'results', element: withSuspense(<Results />) },
      { path: 'entity/:lei?', element: withSuspense(<Entity />) },
      { path: 'lv/:regcode?', element: withSuspense(<Latvia />) },
      { path: 'ee/:regcode?', element: withSuspense(<Estonia />) },
      { path: 'sk/:regcode?', element: withSuspense(<Slovakia />) },
      { path: 'cases/:slug?', element: withSuspense(<Cases />) },
      { path: 'judges', element: withSuspense(<Judges />) },
      { path: '*', element: <NotFound /> },
    ],
  },
]);

export default function App() {
  return <RouterProvider router={router} />;
}
