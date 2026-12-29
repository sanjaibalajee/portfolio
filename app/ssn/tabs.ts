/** The pages of the menu; `menu` is its front page, which lists the rest. In a file of their own, because the menu itself is only fetched once the campus is up. */
export const TABS = ['menu', 'map', 'sky', 'finds', 'board', 'options', 'help'] as const
export type Tab = (typeof TABS)[number]
export const isTab = (name: string): name is Tab => TABS.some(tab => tab === name)
