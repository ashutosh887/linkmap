export const TOUR_DISMISSED_KEY = 'linkmap.tour.dismissed';
export const TOUR_COMPANY = '02873779';
export const TOUR_PATH = `/screen/${TOUR_COMPANY}?tour=1`;

export interface TourStep {
  target: string;
  title: string;
  body: string;
}

export const TOUR_STEPS: TourStep[] = [
  {
    target: 'aside[aria-label="Memo summary"]',
    title: 'The verdict',
    body: 'Each memo opens with the ruling under both laws, the company number and how long the graph queries took in this tab.',
  },
  {
    target: '#graph',
    title: 'The ownership chain',
    body: 'Every path from an owner down to this company, drawn from the register. Select an owner to light up its chains and see the stake multiplied along each hop.',
  },
  {
    target: '#ruling',
    title: 'Two laws, two answers',
    body: 'OFAC adds up the stakes of blocked persons and blocks at 50% or more. The UK asks whether a designated person owns more than half or controls the company. The same graph can give different answers.',
  },
  {
    target: '#flags',
    title: 'Register flags',
    body: 'Statements the register itself attaches to the company, such as a person with significant control who could not be identified.',
  },
  {
    target: '#loops',
    title: 'Ownership loops',
    body: 'Companies that own each other in a cycle through this one. A loop is a lead to review, not a finding.',
  },
  {
    target: '#run-cypher',
    title: 'Run the Cypher yourself',
    body: 'Open the console to read, edit and rerun the statements behind this memo, or pick another query from the repo. It is read-only. Copy a link to share the query, or copy the relate command that runs it on linkmap.rl.',
  },
];

export const tourDismissed = (): boolean => {
  try {
    return window.localStorage.getItem(TOUR_DISMISSED_KEY) === '1';
  } catch {
    return false;
  }
};

export const rememberTourDismissed = () => {
  try {
    window.localStorage.setItem(TOUR_DISMISSED_KEY, '1');
  } catch {
    return;
  }
};
