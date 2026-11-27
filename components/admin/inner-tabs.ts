/**
 * The editor's section tabs are vertical, and the shadcn Tabs styles read the
 * orientation of every ancestor Tabs, so a horizontal Tabs nested inside would
 * pick up the vertical layout. These classes put the horizontal one back.
 */
export const INNER_TABS_LIST = "h-8! flex-row!";

export const INNER_TABS_TRIGGER =
  "w-auto! justify-center! after:inset-x-0! after:inset-y-auto! after:right-auto! after:bottom-[-5px]! after:h-0.5! after:w-auto!";
