import { lazy, Suspense } from 'react';
import { createBrowserRouter, RouterProvider } from 'react-router-dom';
import { Layout } from '@/components/layout/Layout';
import Landing from '@/pages/Landing';
import NotFound from '@/pages/NotFound';

const Screen = lazy(() => import('@/pages/Screen'));
const HowItWorks = lazy(() => import('@/pages/HowItWorks'));
const Results = lazy(() => import('@/pages/Results'));
const Portfolio = lazy(() => import('@/pages/Portfolio'));
const WhatIf = lazy(() => import('@/pages/WhatIf'));

const withSuspense = (node: React.ReactNode) => <Suspense fallback={<div className="min-h-[150vh]" />}>{node}</Suspense>;

const router = createBrowserRouter([
  {
    element: <Layout />,
    children: [
      { index: true, element: <Landing /> },
      { path: 'screen/:number?', element: withSuspense(<Screen />) },
      { path: 'portfolio', element: withSuspense(<Portfolio />) },
      { path: 'what-if', element: withSuspense(<WhatIf />) },
      { path: 'how-it-works', element: withSuspense(<HowItWorks />) },
      { path: 'results', element: withSuspense(<Results />) },
      { path: '*', element: <NotFound /> },
    ],
  },
]);

export default function App() {
  return <RouterProvider router={router} />;
}
