import { readFilters } from './court-filters.ts';

const read = (query: string) => readFilters(new URLSearchParams(query));

describe('readFilters', () => {
  it('reads every filter', () => {
    expect(read('sport=TENNIS&district=Quận 7&maxPrice=200000&page=3')).toEqual(
      {
        sport: 'TENNIS',
        district: 'Quận 7',
        maxPrice: 200_000,
        page: 3,
      },
    );
  });

  it('ignores empty values, which the API would read as 0 or refuse', () => {
    expect(read('sport=&district=&maxPrice=&page=')).toEqual({ page: 1 });
  });

  it('ignores values that are not on offer', () => {
    expect(read('sport=GOLF&district=Hà Nội&maxPrice=-5&page=0')).toEqual({
      page: 1,
    });
    expect(read('page=1e9').page).toBe(1);
    expect(read('page=abc').page).toBe(1);
  });
});
