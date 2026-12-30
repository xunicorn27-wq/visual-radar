import pastThemes from "./visualRadarPastThemes.json";

// Historical introductions live outside the signed-off issue and its delivery hash.
export interface IssueTheme {
  title: string;
  intro: string;
  storyIds: string[];
}

const historical: Readonly<Record<string, IssueTheme>> = pastThemes;

export function editionTheme(issue: {
  id: string;
  theme?: IssueTheme;
  stories: readonly { item: { id: string } }[];
}): IssueTheme | undefined {
  const theme = issue.theme ?? historical[issue.id];
  if (theme?.storyIds?.every(id => issue.stories.some(s => s.item.id === id))) return theme;
}
