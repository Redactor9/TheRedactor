/**
 * The roadmap, in one place. The site section and ROADMAP.md both follow this file:
 * to move an item, change its `done` flag or move it to another phase, then redeploy.
 */
export type PhaseState = 'shipped' | 'now' | 'next' | 'later'

export interface Phase {
  state: PhaseState
  label: string
  title: string
  items: { text: string; done?: boolean }[]
}

export const ROADMAP: Phase[] = [
  {
    state: 'shipped',
    label: 'Shipped',
    title: 'The agent is live',
    items: [
      { text: 'Agent by link: reads the page, finds the privacy desk, writes and sends the request', done: true },
      { text: '64 checked sources across the US, UK, France, Spain, Germany and Italy', done: true },
      { text: 'Requests sent in your name, in 5 languages, from our own authenticated domain', done: true },
      { text: '$REDACTOR holder access: 100,000 to send, one signed message, no transaction', done: true },
      { text: 'Public code on GitHub', done: true },
      { text: 'A receipt on Solana for every request sent', done: true },
    ],
  },
  {
    state: 'now',
    label: 'Now',
    title: 'Proof and protection',
    items: [
      { text: 'Live counter of requests sent, read from the chain' },
      { text: 'Sending limits per person, so the agent cannot be abused' },
      { text: 'Complete project profile on Bond' },
    ],
  },
  {
    state: 'next',
    label: 'Next',
    title: 'Who erases, who ignores',
    items: [
      { text: 'Public broker scoreboard: which sites comply and which ones stall' },
      { text: 'More sources per country, with contacts re-checked every quarter' },
      { text: 'One-click follow-up when a deadline passes' },
    ],
  },
  {
    state: 'later',
    label: 'Later',
    title: 'Wider reach',
    items: [
      { text: 'New countries beyond the first six' },
      { text: 'A sharper agent for sites that block automated readers' },
    ],
  },
]
