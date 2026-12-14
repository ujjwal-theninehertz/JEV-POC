import { useEffect, useState } from 'react';

export type Route =
  | 'overview'
  | 'playground'
  | 'choice'
  | 'noul'
  | 'score'
  | 'multi'
  | 'intent'
  | 'compare'
  | 'compare-results'
  | 'inputs'
  | 'consistency'
  | 'dataset'
  | 'history';

const ROUTES: Route[] = ['overview', 'playground', 'choice', 'noul', 'score', 'multi', 'intent', 'compare', 'compare-results', 'inputs', 'consistency', 'dataset', 'history'];

function parse(): Route {
  const raw = window.location.hash.replace(/^#\/?/, '').split('?')[0];
  const h = (raw === 'connect' ? 'playground' : raw) as Route; // old links still work
  return ROUTES.includes(h) ? h : 'overview';
}

export function navigate(route: Route) {
  if (parse() !== route) window.location.hash = `/${route}`;
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

export function useRoute(): Route {
  const [route, setRoute] = useState<Route>(parse);
  useEffect(() => {
    const on = () => setRoute(parse());
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return route;
}
