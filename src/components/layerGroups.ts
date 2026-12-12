import type { Live2DPartMeta } from '../types/live2d';

type Group = Live2DPartMeta['group'];
export type PartFilter = 'all' | Exclude<Group, 'head'>;
type Collapsed = Partial<Record<Group, boolean>>;

interface LayerGroups {
  filter: PartFilter;
  query: string;
  collapsed: Collapsed;
  // Only present while filtering. Each new search starts with all matches expanded.
  matches: Collapsed | null;
}

export const initialLayerGroups: LayerGroups = {
  filter: 'all',
  query: '',
  collapsed: { face: true, head: true, hair: true, accessory: true, body: true },
  matches: null,
};

type Action =
  | { type: 'filter'; filter: PartFilter }
  | { type: 'search'; query: string }
  | { type: 'toggle'; group: Group }
  | { type: 'setAll'; collapsed: boolean };

export function updateLayerGroups(state: LayerGroups, action: Action): LayerGroups {
  switch (action.type) {
    case 'filter':
    case 'search': {
      const filter = action.type === 'filter' ? action.filter : state.filter;
      const query = action.type === 'search' ? action.query : state.query;
      if (filter === state.filter && query === state.query) return state;
      const matches = filter !== 'all' || query.trim() ? {} : null;
      return { ...state, filter, query, matches };
    }
    case 'toggle': {
      const key = state.matches ? 'matches' : 'collapsed';
      const groups = state.matches ?? state.collapsed;
      return { ...state, [key]: { ...groups, [action.group]: !groups[action.group] } };
    }
    case 'setAll': {
      const collapsed = action.collapsed ? initialLayerGroups.collapsed : {};
      return { ...state, collapsed };
    }
  }
}
