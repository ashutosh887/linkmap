export const TOUR_DISMISSED_KEY = 'linkmap.tour.dismissed';

export interface TourStep {
  target: string;
  title: string;
  body: string;
}

export const TOUR_STEPS: TourStep[] = [
  {
    target: 'aside[aria-label="Memo summary"]',
    title: 'The answer',
    body: 'Each memo opens with the answer under each sanctions regime, the company number and how long Relate took to answer in this tab.',
  },
  {
    target: '#graph',
    title: 'The ownership chain',
    body: 'Every ownership chain from an owner down to this company, as the register records it. Select an owner to highlight its chains and the share band on each hop. Over more than one hop, LinkMap multiplies the bands.',
  },
  {
    target: '#ruling',
    title: 'Two laws, two answers',
    body: 'OFAC adds up the stakes of listed parties and blocks at 50% or more. The UK asks whether one designated person owns more than half or controls the company. On the same graph the two can disagree.',
  },
  {
    target: '#flags',
    title: 'Register flags',
    body: 'Statements the register itself attaches to the company, such as a person with significant control who could not be identified.',
  },
  {
    target: '#loops',
    title: 'Ownership loops',
    body: 'Companies that own each other, in a pair or a ring of three, through this one. A loop is a lead to review, not a finding.',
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
