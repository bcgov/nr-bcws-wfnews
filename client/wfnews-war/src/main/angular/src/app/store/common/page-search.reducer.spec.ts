import { pageSearchReducer } from './page-search.reducer';
import { searchIncidents } from '../incidents/incidents.action';
import {
  SEARCH_INCIDENTS_COMPONENT_ID,
  initIncidentsPaging,
  initialIncidentsSearchState,
} from '../incidents/incidents.stats';
import { searchWildfires } from '../wildfiresList/wildfiresList.action';
import {
  LOAD_WILDFIRES_COMPONENT_ID,
  SEARCH_WILDFIRES_COMPONENT_ID,
  initWildfiresListPaging,
  initialWildfiresSearchState,
} from '../wildfiresList/wildfiresList.stats';

describe('pageSearchReducer and default sort states', () => {
  it('defaults Admin search state and paging to lastUpdated DESC', () => {
    expect(initialIncidentsSearchState.sortParam).toBe('lastUpdated');
    expect(initialIncidentsSearchState.sortDirection).toBe('DESC');
    expect(initIncidentsPaging.sortColumn).toBe('lastUpdated');
    expect(initIncidentsPaging.sortDirection).toBe('DESC');
  });

  it('defaults Public Wildfires List search state and paging to lastUpdated DESC', () => {
    expect(initialWildfiresSearchState.sortParam).toBe('lastUpdated');
    expect(initialWildfiresSearchState.sortDirection).toBe('DESC');
    expect(initWildfiresListPaging.sortColumn).toBe('lastUpdated');
    expect(initWildfiresListPaging.sortDirection).toBe('DESC');
  });

  it('updates searchIncidents filters and preserves user sort across filter changes', () => {
    const filteredState = pageSearchReducer(
      initialIncidentsSearchState,
      searchIncidents(
        SEARCH_INCIDENTS_COMPONENT_ID,
        {
          pageNumber: 1,
          pageRowCount: 20,
          sortColumn: 'lastUpdated',
          sortDirection: 'DESC',
          query: undefined,
        },
        '50',
        false,
        'Simple Incidents Search',
      ),
    );

    expect(filteredState.sortParam).toBe('lastUpdated');
    expect(filteredState.sortDirection).toBe('DESC');
    expect(filteredState.filters['selectedFireCentreCode']).toEqual(['50']);

    const sortedState = pageSearchReducer(
      filteredState,
      searchIncidents(
        SEARCH_INCIDENTS_COMPONENT_ID,
        {
          pageNumber: 1,
          pageRowCount: 20,
          sortColumn: 'fireName',
          sortDirection: 'ASC',
          query: undefined,
        },
        '50',
        false,
        'Simple Incidents Search',
      ),
    );

    expect(sortedState.sortParam).toBe('fireName');
    expect(sortedState.sortDirection).toBe('ASC');

    const refilteredState = pageSearchReducer(
      sortedState,
      searchIncidents(
        SEARCH_INCIDENTS_COMPONENT_ID,
        {
          pageNumber: 1,
          pageRowCount: 20,
          sortColumn: 'fireName',
          sortDirection: 'ASC',
          query: undefined,
        },
        '34',
        false,
        'Simple Incidents Search',
      ),
    );

    expect(refilteredState.sortParam).toBe('fireName');
    expect(refilteredState.sortDirection).toBe('ASC');
    expect(refilteredState.filters['selectedFireCentreCode']).toEqual(['34']);
  });

  it('updates searchWildfires filters and preserves user sort across filter changes', () => {
    const filteredState = pageSearchReducer(
      initialWildfiresSearchState,
      searchWildfires(
        SEARCH_WILDFIRES_COMPONENT_ID,
        {
          pageNumber: 1,
          pageRowCount: 20,
          sortColumn: 'lastUpdated',
          sortDirection: 'DESC',
          query: undefined,
        },
        '50',
        false,
        ['OUT_CNTRL', 'HOLDING', 'UNDR_CNTRL'],
        false,
        undefined,
        'Simple Wildfires Search',
        undefined,
        undefined,
        50,
      ),
    );

    expect(filteredState.sortParam).toBe('lastUpdated');
    expect(filteredState.sortDirection).toBe('DESC');
    expect(filteredState.filters['fireCentreCode']).toBe('50' as any);

    const sortedState = pageSearchReducer(
      filteredState,
      searchWildfires(
        SEARCH_WILDFIRES_COMPONENT_ID,
        {
          pageNumber: 1,
          pageRowCount: 20,
          sortColumn: 'fireName',
          sortDirection: 'ASC',
          query: undefined,
        },
        '50',
        false,
        ['OUT_CNTRL', 'HOLDING', 'UNDR_CNTRL'],
        false,
        undefined,
        'Simple Wildfires Search',
        undefined,
        undefined,
        50,
      ),
    );

    expect(sortedState.sortParam).toBe('fireName');
    expect(sortedState.sortDirection).toBe('ASC');

    const refilteredState = pageSearchReducer(
      sortedState,
      searchWildfires(
        SEARCH_WILDFIRES_COMPONENT_ID,
        {
          pageNumber: 1,
          pageRowCount: 20,
          sortColumn: 'fireName',
          sortDirection: 'ASC',
          query: undefined,
        },
        '42',
        false,
        ['OUT_CNTRL', 'HOLDING', 'UNDR_CNTRL'],
        false,
        undefined,
        'Simple Wildfires Search',
        undefined,
        undefined,
        50,
      ),
    );

    expect(refilteredState.sortParam).toBe('fireName');
    expect(refilteredState.sortDirection).toBe('ASC');
    expect(refilteredState.filters['fireCentreCode']).toBe('42' as any);
  });

  it('ignores SEARCH_WILDFIRES actions from a different componentId', () => {
    const unchanged = pageSearchReducer(
      initialWildfiresSearchState,
      searchWildfires(
        LOAD_WILDFIRES_COMPONENT_ID,
        {
          pageNumber: 1,
          pageRowCount: 10,
          sortColumn: 'fireName',
          sortDirection: 'ASC',
          query: undefined,
        },
        undefined,
        false,
        ['OUT_CNTRL'],
        false,
        '-120,50,-121,49',
        'Map Panel',
        undefined,
        undefined,
        undefined,
      ),
    );

    expect(unchanged).toBe(initialWildfiresSearchState);
  });
});
