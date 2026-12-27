import type { Meta, SortOption } from '../types';

export const DEFAULT_AREA = 500;
export const DEFAULT_WASTE = 10;
export const DEFAULT_CITY = 'Mississauga';
export const DEFAULT_TYPE = 'Engineered hardwood';

export interface SearchValues {
  city: string;
  type: string;
  area: number;
  waste: number;
}

type MetaOptions = Pick<Meta, 'cities' | 'flooring_types' | 'waste_options'>;

export function parseSearchValues(
  params: URLSearchParams,
  meta?: MetaOptions | null,
): SearchValues {
  const defaultCity = meta?.cities[0] ?? DEFAULT_CITY;
  const defaultType = meta?.flooring_types[0] ?? DEFAULT_TYPE;

  const requestedCity = params.get('city') ?? defaultCity;
  const city = meta && !meta.cities.includes(requestedCity) ? defaultCity : requestedCity;

  const requestedType = params.get('type') ?? defaultType;
  const type = meta && !meta.flooring_types.includes(requestedType) ? defaultType : requestedType;

  const rawArea = Number(params.get('area') ?? DEFAULT_AREA);
  const area =
    Number.isFinite(rawArea) && rawArea > 0 && rawArea <= 100000 ? rawArea : DEFAULT_AREA;

  const rawWaste = Number(params.get('waste') ?? DEFAULT_WASTE);
  const waste =
    Number.isFinite(rawWaste) && rawWaste >= 0 && rawWaste <= 50 ? rawWaste : DEFAULT_WASTE;

  return { city, type, area, waste };
}

export function searchValuesToParams(values: SearchValues, sort?: SortOption): URLSearchParams {
  const params = new URLSearchParams();
  params.set('city', values.city);
  params.set('type', values.type);
  params.set('area', String(values.area));
  params.set('waste', String(values.waste));
  if (sort && sort !== 'price') params.set('sort', sort);
  return params;
}

export function parseSortParam(params: URLSearchParams): SortOption {
  return params.get('sort') === 'availability' ? 'availability' : 'price';
}
