export interface TutorialStep {
  id: string;
  title: string;
  body: string;
  /** null = centered modal with no spotlight */
  targetKey: string | null;
  placement: 'top' | 'bottom' | 'left' | 'right' | 'center';
  /** If set, navigate to this route before showing the step */
  route?: string;
}

/**
 * Four stops, one per thing you will actually do: see what is next, start
 * it, check how it is going, change your settings. It was thirteen, most of
 * them touring screens the redesign folded away.
 */
export const TUTORIAL_STEPS: TutorialStep[] = [
  {
    id: 'today',
    title: 'Today',
    body: 'Up Next is the session your program has for today, or a rest day. Start is one tap, and the clock begins with it.',
    targetKey: 'up-next',
    placement: 'bottom',
    route: '/dashboard',
  },
  {
    id: 'start',
    title: 'Start anything',
    body: 'Today’s plan, a repeat of a recent session, a template, or an AI-generated workout. Mid-session this becomes Resume.',
    targetKey: 'start',
    placement: 'top',
  },
  {
    id: 'progress',
    title: 'Progress',
    body: 'Volume against your targets, records, body weight, awards and the AI coach’s read on your training.',
    targetKey: 'tab-progress',
    placement: 'top',
  },
  {
    id: 'me',
    title: 'Me',
    body: 'Your goal and training days — every generator reads them from here — plus units, AI provider and plates.',
    targetKey: 'tab-me',
    placement: 'top',
  },
];
